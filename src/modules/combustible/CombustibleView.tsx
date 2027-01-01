import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ClosedPeriodBanner } from '../../components/ui/ClosedPeriodBanner';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
import {
  getLockedPeriodForDate,
  getLockedPeriodForYearMonth,
} from '../../types/periodos';
import { escapeCsvCell } from '../../utils/exportSanitize';
import {
  computeCardSubmayorPeriod,
  computeCurrentBalancesMap,
  computeFincimexPeriod,
  computeFullCardChain,
  round2,
  validateCardMovementChange,
  validateFincimexChange,
} from '../../services/combustibleEngine';
import {
  deleteFincimexMovementDb,
  deleteFuelMovementDb,
  upsertFincimexMovementDb,
  upsertFuelMovementDb,
} from '../../services/operativosRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import { recordAuditSafely } from '../../services/auditRepository';
import { formatAuditTooltip, formatCompactAuditLabel } from '../../utils/auditFormat';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { TableColumn } from '../../types/domain';
import type {
  ComputedCardMovement,
  FincimexMovementRecord,
  FuelMovementRecord,
} from '../../types/combustible';
import { formatChoferLabel } from '../../types/generales';
import type { SubmoduleId } from '../../types/navigation';
import { FincimexFormModal } from './components/FincimexFormModal';
import { LubricantesView } from './components/LubricantesView';
import { Modelo5073View } from './components/Modelo5073View';
import { MovementDetailModal } from './components/MovementDetailModal';
import { MovementFormModal } from './components/MovementFormModal';
import { ResumenTarjetasView } from './components/ResumenTarjetasView';
import { formatMoney, formatNumber } from '../../utils/numberFormat';

type CombustibleSubId =
  | 'movimientos'
  | 'submayor_tarjeta'
  | 'resumen_tarjetas'
  | 'submayor_cuenta'
  | 'modelo_5073'
  | 'lubricantes';

const SUBTABS: { id: CombustibleSubId; label: string }[] = [
  { id: 'movimientos', label: 'Movimientos' },
  { id: 'submayor_tarjeta', label: 'Submayor de tarjetas' },
  { id: 'resumen_tarjetas', label: 'Resumen' },
  { id: 'submayor_cuenta', label: 'Submayor de cuentas' },
  { id: 'modelo_5073', label: '5073' },
  { id: 'lubricantes', label: 'Lubricantes' },
];

const MONTHS_ES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

interface MovementTableRow extends TableRowData {
  id: string;
}

interface CombustibleViewProps {
  activeSubmodule: SubmoduleId | null;
  readOnly?: boolean;
  isAdmin?: boolean;
  currentUserLabel?: string;
  activeWriters?: UserPresenceRecord[];
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CombustibleView({
  activeSubmodule,
  readOnly = false,
  isAdmin = false,
  currentUserLabel = 'Usuario EAAAM',
  activeWriters = [],
  onSelectSubmodule,
  onNotify,
}: CombustibleViewProps) {
  const {
    catalogs,
    fuelMovements,
    setFuelMovements,
    fincimexMovements,
    setFincimexMovements,
    periodosCerrados,
  } = useAppData();

  const currentSub: CombustibleSubId =
    activeSubmodule && SUBTABS.some((t) => t.id === activeSubmodule)
      ? (activeSubmodule as CombustibleSubId)
      : 'movimientos';

  // Mapas de resolución de Generales
  const cardById = useMemo(
    () => new Map(catalogs.tarjetas.map((t) => [t.id, t])),
    [catalogs.tarjetas]
  );
  const vehicleById = useMemo(
    () => new Map(catalogs.vehiculos.map((v) => [v.id, v])),
    [catalogs.vehiculos]
  );
  const driverById = useMemo(
    () => new Map(catalogs.choferes.map((c) => [c.id, c])),
    [catalogs.choferes]
  );
  const fuelById = useMemo(
    () => new Map(catalogs.combustible.map((c) => [c.id, c])),
    [catalogs.combustible]
  );

  // Cadena calculada completa de todos los movimientos por tarjeta
  const computedMovementById = useMemo(() => {
    const map = new Map<string, ComputedCardMovement>();
    for (const card of catalogs.tarjetas) {
      const fuel = fuelById.get(card.combustibleId);
      const chain = computeFullCardChain(card, fuel, fuelMovements);
      for (const item of chain) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [catalogs.tarjetas, fuelById, fuelMovements]);

  const currentBalancesMap = useMemo(
    () => computeCurrentBalancesMap(catalogs.tarjetas, catalogs.combustible, fuelMovements),
    [catalogs.tarjetas, catalogs.combustible, fuelMovements]
  );

  // Años disponibles dinámicamente
  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    fuelMovements.forEach((m) => years.add(m.fecha.slice(0, 4)));
    fincimexMovements.forEach((m) => years.add(m.fecha.slice(0, 4)));
    return Array.from(years).sort().reverse();
  }, [fuelMovements, fincimexMovements]);

  // ==========================================================
  // ESTADO SECCIÓN 1: MOVIMIENTOS
  // ==========================================================
  const [movDesde, setMovDesde] = useState('');
  const [movHasta, setMovHasta] = useState('');
  const [movCardFilter, setMovCardFilter] = useState('todos');
  const [movVehicleFilter, setMovVehicleFilter] = useState('todos');
  const [movFuelFilter, setMovFuelFilter] = useState('todos');
  const [movModalState, setMovModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: FuelMovementRecord | null;
    defaultCardId?: string;
  }>({ open: false, mode: 'create', record: null });
  const [movDetailRecord, setMovDetailRecord] = useState<ComputedCardMovement | null>(null);
  const [movDeleteTarget, setMovDeleteTarget] = useState<FuelMovementRecord | null>(null);
  const [movDeleteError, setMovDeleteError] = useState<string | null>(null);

  const filteredMovements = useMemo(() => {
    return Array.from(computedMovementById.values())
      .filter((m) => {
        if (movDesde && m.fecha < movDesde) return false;
        if (movHasta && m.fecha > movHasta) return false;
        if (movCardFilter !== 'todos' && m.tarjetaId !== movCardFilter) return false;
        if (movVehicleFilter !== 'todos' && (m.vehiculoId ?? '') !== movVehicleFilter) return false;
        if (movFuelFilter !== 'todos' && m.combustibleId !== movFuelFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const d = b.fecha.localeCompare(a.fecha);
        if (d !== 0) return d;
        if (a.hora && b.hora && a.hora !== b.hora) return b.hora.localeCompare(a.hora);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [
    computedMovementById,
    movDesde,
    movHasta,
    movCardFilter,
    movVehicleFilter,
    movFuelFilter,
  ]);

  const movementColumns: TableColumn[] = [
    { key: 'tarjetaNumero', label: 'Tarjeta', mono: true, sortable: true },
    { key: 'matricula', label: 'Matrícula', mono: true, sortable: true },
    { key: 'combustibleNombre', label: 'Combustible', sortable: true },
    { key: 'choferNombre', label: 'Responsable', sortable: true },
    { key: 'fecha', label: 'Fecha', mono: true, sortable: true, sortType: 'date' },
    { key: 'hora', label: 'Hora', mono: true, sortable: true },
    { key: 'numeroComprobante', label: 'No. Comp.', mono: true, sortable: true },
    {
      key: 'saldoInicialCup',
      label: 'Saldo inicial',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'cargaCup',
      label: 'Carga',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'consumoCup',
      label: 'Consumo',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'saldoFinalCup',
      label: 'Existencia final',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    { key: 'fechaCaducidad', label: 'Caducidad TM', mono: true, sortable: true, sortType: 'date' },
    { key: 'observaciones', label: 'Observaciones', sortable: true },
    { key: 'auditSummary', label: 'Auditoría', sortable: false },
  ];

  const movementRows: MovementTableRow[] = useMemo(
    () =>
      filteredMovements.map((m) => {
        const card = cardById.get(m.tarjetaId);
        const vehicle = m.vehiculoId ? vehicleById.get(m.vehiculoId) : undefined;
        const driverLabel = formatChoferLabel(m.choferId, driverById, '—');
        const fuel = fuelById.get(m.combustibleId);
        return {
          id: m.id,
          tarjetaNumero: card?.numeroTarjeta ?? '—',
          matricula: vehicle?.matricula ?? 'Sin vehículo',
          combustibleNombre: fuel?.nombre ?? '—',
          choferNombre: driverLabel,
          fecha: m.fecha,
          hora: m.hora || '—',
          numeroComprobante: m.numeroComprobante,
          saldoInicialCup: m.saldoInicialCup,
          cargaCup: m.cargaCup,
          consumoCup: m.consumoCup,
          saldoFinalCup: m.saldoFinalCup,
          fechaCaducidad: card?.fechaVencimiento ?? '—',
          observaciones: m.observaciones || '—',
          auditSummary: formatCompactAuditLabel(m),
          auditTooltip: formatAuditTooltip(m),
        };
      }),
    [filteredMovements, cardById, vehicleById, driverById, fuelById]
  );

  const handleSaveMovement = async (record: FuelMovementRecord) => {
    if (readOnly) return;
    const isEdit = movModalState.mode === 'edit';
    const nowIso = new Date().toISOString();
    const stampedRecord: FuelMovementRecord = {
      ...record,
      createdAt: record.createdAt || nowIso,
      createdBy: record.createdBy || currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };
    try {
      await upsertFuelMovementDb(stampedRecord, currentUserLabel);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el movimiento.'),
        'error'
      );
      return;
    }
    const cardNum = cardById.get(stampedRecord.tarjetaId)?.numeroTarjeta ?? stampedRecord.tarjetaId;
    recordAuditSafely({
      action: isEdit ? 'EDITAR' : 'CREAR',
      module: 'control_combustible',
      entity: 'Movimiento de tarjeta',
      recordId: stampedRecord.id,
      summary: `${stampedRecord.tipoOperacion} · Tarjeta ${cardNum} · Comp. ${stampedRecord.numeroComprobante} (${formatNumber(stampedRecord.litros)} L)`,
      actorName: currentUserLabel,
      metadata: {
        fecha: stampedRecord.fecha,
        tipoOperacion: stampedRecord.tipoOperacion,
        tarjeta: cardNum,
        numeroComprobante: stampedRecord.numeroComprobante,
        litros: stampedRecord.litros,
        importeCup: stampedRecord.importeCup,
      },
    });
    setFuelMovements((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      map.set(stampedRecord.id, stampedRecord);
      return Array.from(map.values());
    });
    if (currentSub === 'submayor_tarjeta') {
      if (subCardId !== 'all') {
        setSubCardId(stampedRecord.tarjetaId);
      }
      const recordYear = stampedRecord.fecha.slice(0, 4);
      const recordMonth = stampedRecord.fecha.slice(5, 7);
      if (subCardYear !== 'all' && recordYear && subCardYear !== recordYear) {
        setSubCardYear(recordYear);
      }
      if (subCardYear !== 'all' && subCardMonth !== 'all' && recordMonth && subCardMonth !== recordMonth) {
        setSubCardMonth(recordMonth);
      }
    }
    setMovModalState({ open: false, mode: 'create', record: null });
    onNotify(
      isEdit ? 'Movimiento actualizado' : 'Movimiento registrado',
      `${stampedRecord.tipoOperacion} de ${formatNumber(stampedRecord.litros)} L (${formatMoney(stampedRecord.importeCup)}) aplicado correctamente.`,
      'success'
    );
  };

  const handleRequestDeleteMovement = (rawId: string) => {
    const found = fuelMovements.find((m) => m.id === rawId);
    if (!found) return;
    const card = cardById.get(found.tarjetaId);
    if (card) {
      const nextList = fuelMovements.filter((m) => m.id !== found.id);
      const check = validateCardMovementChange({
        nextMovements: nextList,
        tarjeta: card,
        fuel: fuelById.get(card.combustibleId),
      });
      setMovDeleteError(check.valid ? null : check.error);
    } else {
      setMovDeleteError(null);
    }
    setMovDeleteTarget(found);
  };

  const handleConfirmDeleteMovement = async () => {
    if (readOnly || !movDeleteTarget || movDeleteError) return;
    const target = movDeleteTarget;
    try {
      await deleteFuelMovementDb(target.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el movimiento.'),
        'error'
      );
      return;
    }
    const cardNum = cardById.get(target.tarjetaId)?.numeroTarjeta ?? target.tarjetaId;
    recordAuditSafely({
      action: 'ELIMINAR',
      module: 'control_combustible',
      entity: 'Movimiento de tarjeta',
      recordId: target.id,
      summary: `Eliminado ${target.tipoOperacion} · Tarjeta ${cardNum} · Comp. ${target.numeroComprobante}`,
      actorName: currentUserLabel,
      sensitive: true,
      metadata: {
        fecha: target.fecha,
        tarjeta: cardNum,
        numeroComprobante: target.numeroComprobante,
        litros: target.litros,
      },
    });
    setFuelMovements((prev) => prev.filter((m) => m.id !== target.id));
    setMovDeleteTarget(null);
    onNotify(
      'Movimiento eliminado',
      'Los saldos de la tarjeta fueron recalculados cronológicamente.',
      'info'
    );
  };

  const hasMovExternalFilters =
    movDesde !== '' ||
    movHasta !== '' ||
    movCardFilter !== 'todos' ||
    movVehicleFilter !== 'todos' ||
    movFuelFilter !== 'todos';

  const resetMovExternalFilters = () => {
    setMovDesde('');
    setMovHasta('');
    setMovCardFilter('todos');
    setMovVehicleFilter('todos');
    setMovFuelFilter('todos');
  };

  // ==========================================================
  // ESTADO SECCIÓN 2: SUBMAYOR DE TARJETAS
  // ==========================================================
  const [subCardId, setSubCardId] = useState<string>('all');
  const [subCardYear, setSubCardYear] = useState<string>(() => String(new Date().getFullYear()));
  const [subCardMonth, setSubCardMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );

  const sortedSubCards = useMemo(
    () =>
      [...catalogs.tarjetas].sort((a, b) =>
        a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es', { numeric: true })
      ),
    [catalogs.tarjetas]
  );

  const submayorEntries = useMemo(() => {
    if (subCardId !== 'all') {
      const single = cardById.get(subCardId);
      if (!single) return [];
      return [
        {
          card: single,
          submayor: computeCardSubmayorPeriod(
            single,
            fuelById.get(single.combustibleId),
            fuelMovements,
            subCardYear,
            subCardMonth
          ),
        },
      ];
    }

    return sortedSubCards
      .map((card) => ({
        card,
        submayor: computeCardSubmayorPeriod(
          card,
          fuelById.get(card.combustibleId),
          fuelMovements,
          subCardYear,
          subCardMonth
        ),
      }))
      .filter((entry) => entry.submayor.movimientos.length > 0);
  }, [subCardId, cardById, sortedSubCards, fuelById, fuelMovements, subCardYear, subCardMonth]);

  // ==========================================================
  // ESTADO SECCIÓN 3: SUBMAYOR DE CUENTAS FINCIMEX
  // ==========================================================
  const [finFuelFilter, setFinFuelFilter] = useState<string>('todos');
  const filteredAccounts = useMemo(
    () =>
      catalogs.fincimex.filter(
        (c) => finFuelFilter === 'todos' || c.combustibleId === finFuelFilter
      ),
    [catalogs.fincimex, finFuelFilter]
  );

  const [finAccountId, setFinAccountId] = useState<string>(() => catalogs.fincimex[0]?.id ?? '');
  const activeAccount = useMemo(
    () =>
      filteredAccounts.find((a) => a.id === finAccountId) ??
      filteredAccounts[0] ??
      catalogs.fincimex[0],
    [filteredAccounts, finAccountId, catalogs.fincimex]
  );

  const [finYear, setFinYear] = useState<string>(() => String(new Date().getFullYear()));
  const [finMonth, setFinMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [finModalState, setFinModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: FincimexMovementRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [finDeleteTarget, setFinDeleteTarget] = useState<FincimexMovementRecord | null>(null);
  const [finDeleteError, setFinDeleteError] = useState<string | null>(null);

  const finPeriodResult = useMemo(() => {
    if (!activeAccount) return null;
    return computeFincimexPeriod(activeAccount, fincimexMovements, finYear, finMonth);
  }, [activeAccount, fincimexMovements, finYear, finMonth]);

  const lockedMovPeriod = useMemo(
    () =>
      getLockedPeriodForDate(periodosCerrados, 'control_combustible', movDesde) ??
      getLockedPeriodForDate(periodosCerrados, 'control_combustible', movHasta),
    [periodosCerrados, movDesde, movHasta]
  );

  const lockedSubCardPeriod = useMemo(
    () =>
      subCardYear !== 'all' && subCardMonth !== 'all'
        ? getLockedPeriodForYearMonth(
            periodosCerrados,
            'control_combustible',
            Number(subCardYear),
            Number(subCardMonth)
          )
        : null,
    [periodosCerrados, subCardYear, subCardMonth]
  );

  const lockedFinPeriod = useMemo(
    () =>
      finYear !== 'all' && finMonth !== 'all'
        ? getLockedPeriodForYearMonth(
            periodosCerrados,
            'control_combustible',
            Number(finYear),
            Number(finMonth)
          )
        : null,
    [periodosCerrados, finYear, finMonth]
  );

  // Datos de tarjetas del mismo combustible y período para el panel comparativo de conciliación
  const reconciliationCardsSummary = useMemo(() => {
    if (!activeAccount) return null;
    const cardsOfSameFuel = catalogs.tarjetas.filter(
      (t) => t.combustibleId === activeAccount.combustibleId
    );
    const periodMovs = fuelMovements.filter((m) => {
      if (m.combustibleId !== activeAccount.combustibleId) return false;
      if (finYear !== 'all' && !m.fecha.startsWith(finYear)) return false;
      if (finYear !== 'all' && finMonth !== 'all' && m.fecha.slice(5, 7) !== finMonth) {
        return false;
      }
      return true;
    });

    const cargasTarjetasCup = round2(
      periodMovs
        .filter((m) => m.tipoOperacion === 'Carga')
        .reduce((acc, m) => acc + m.importeCup, 0)
    );
    const consumosTarjetasCup = round2(
      periodMovs
        .filter((m) => m.tipoOperacion === 'Consumo')
        .reduce((acc, m) => acc + m.importeCup, 0)
    );
    const saldoTotalTarjetasCup = round2(
      cardsOfSameFuel.reduce(
        (acc, t) => acc + (currentBalancesMap.get(t.id)?.saldoCup ?? t.saldoInicial),
        0
      )
    );

    return {
      cardsCount: cardsOfSameFuel.length,
      cargasTarjetasCup,
      consumosTarjetasCup,
      saldoTotalTarjetasCup,
    };
  }, [activeAccount, catalogs.tarjetas, fuelMovements, finYear, finMonth, currentBalancesMap]);

  const handleSaveFincimex = async (entry: FincimexMovementRecord) => {
    if (readOnly) return;
    const isEdit = finModalState.mode === 'edit';
    const nowIso = new Date().toISOString();
    const stampedEntry: FincimexMovementRecord = {
      ...entry,
      createdAt: entry.createdAt || nowIso,
      createdBy: entry.createdBy || currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };
    try {
      await upsertFincimexMovementDb(stampedEntry, currentUserLabel);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el movimiento FINCIMEX.'),
        'error'
      );
      return;
    }
    recordAuditSafely({
      action: isEdit ? 'EDITAR' : 'CREAR',
      module: 'control_combustible',
      entity: 'Movimiento cuenta FINCIMEX',
      recordId: stampedEntry.id,
      summary: `Doc. ${stampedEntry.documento} · ${stampedEntry.fecha}`,
      actorName: currentUserLabel,
      metadata: {
        fecha: stampedEntry.fecha,
        documento: stampedEntry.documento,
        cuentaId: stampedEntry.cuentaId,
        credito: stampedEntry.credito,
        debito: stampedEntry.debito,
      },
    });
    setFincimexMovements((prev) =>
      isEdit ? prev.map((e) => (e.id === stampedEntry.id ? stampedEntry : e)) : [...prev, stampedEntry]
    );
    setFinModalState({ open: false, mode: 'create', record: null });
    onNotify(
      isEdit ? 'Movimiento FINCIMEX actualizado' : 'Movimiento FINCIMEX registrado',
      `Documento ${stampedEntry.documento} contabilizado en el submayor de cuenta.`,
      'success'
    );
  };

  const handleRequestDeleteFincimex = (entry: FincimexMovementRecord) => {
    const cuenta = catalogs.fincimex.find((c) => c.id === entry.cuentaId);
    if (cuenta) {
      const nextList = fincimexMovements.filter((e) => e.id !== entry.id);
      const check = validateFincimexChange(cuenta, nextList);
      setFinDeleteError(check.valid ? null : check.error);
    } else {
      setFinDeleteError(null);
    }
    setFinDeleteTarget(entry);
  };

  const handleConfirmDeleteFincimex = async () => {
    if (readOnly || !finDeleteTarget || finDeleteError) return;
    const target = finDeleteTarget;
    try {
      await deleteFincimexMovementDb(target.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el registro FINCIMEX.'),
        'error'
      );
      return;
    }
    recordAuditSafely({
      action: 'ELIMINAR',
      module: 'control_combustible',
      entity: 'Movimiento cuenta FINCIMEX',
      recordId: target.id,
      summary: `Eliminado Doc. ${target.documento} (${target.fecha})`,
      actorName: currentUserLabel,
      sensitive: true,
      metadata: { fecha: target.fecha, documento: target.documento, cuentaId: target.cuentaId },
    });
    setFincimexMovements((prev) => prev.filter((e) => e.id !== target.id));
    setFinDeleteTarget(null);
    onNotify('Registro de cuenta eliminado', 'Los saldos de la cuenta fueron recalculados.', 'info');
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Combustible y Lubricantes
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Movimientos diarios, submayores contables, Modelo 5073-09 y gestión mensual de lubricantes
          </p>
        </div>
      </div>

      {/* Pestañas */}
      <div className="no-print workspace-scroll flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {SUBTABS.map((tab) => {
          const active = tab.id === currentSub;
          const tabWriters = activeWriters.filter(
            (w) => w.moduleId === 'control_combustible' && w.submoduleId === tab.id
          );
          const firstWriterName =
            tabWriters.length > 0
              ? tabWriters[0].displayName.trim().split(/\s+/)[0] || tabWriters[0].displayName
              : '';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSubmodule(tab.id)}
              title={
                tabWriters.length > 0
                  ? `Editando aquí: ${tabWriters.map((w) => w.displayName).join(', ')}`
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {tabWriters.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    active
                      ? 'bg-emerald-400/20 text-emerald-200'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>
                    {tabWriters.length > 1 ? `${firstWriterName} +${tabWriters.length - 1}` : firstWriterName}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==========================================================
          SECCIÓN 1: MOVIMIENTOS
         ========================================================== */}
      {currentSub === 'movimientos' && (
        <div className="space-y-4">
          <ClosedPeriodBanner lockedPeriod={lockedMovPeriod} moduleId="control_combustible" compact />
          <DataTable<MovementTableRow>
            columns={movementColumns}
            rows={movementRows}
            rowKey={(r) => r.id}
            sortable
            pageSize={30}
            searchPlaceholder="Buscar por tarjeta, matrícula, responsable, No. Comp., observaciones..."
            primaryActionLabel="Nuevo movimiento"
            hasExternalFilterActive={hasMovExternalFilters}
            onResetExternalFilters={resetMovExternalFilters}
            onPrimaryAction={
              readOnly
                ? undefined
                : () => setMovModalState({ open: true, mode: 'create', record: null })
            }
            onExportAction={() => {
              const exportCols = movementColumns.filter((c) => c.key !== 'auditSummary');
              downloadCsv(
                'eaaam_movimientos_combustible.csv',
                exportCols.map((c) => c.label),
                movementRows.map((r) => exportCols.map((c) => String(r[c.key] ?? '')))
              );
              onNotify(
                'Exportación completada',
                `Se descargaron ${movementRows.length} movimientos en formato CSV.`,
                'success'
              );
            }}
            onViewRow={(row) => {
              const found = computedMovementById.get(row.id);
              if (found) setMovDetailRecord(found);
            }}
            onEditRow={
              readOnly
                ? undefined
                : (row) => {
                    const found = fuelMovements.find((m) => m.id === row.id);
                    if (found) setMovModalState({ open: true, mode: 'edit', record: found });
                  }
            }
            onDeleteRow={
              readOnly ? undefined : (row) => handleRequestDeleteMovement(row.id)
            }
            secondaryFilterSlot={
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="Fecha desde"
                  title="Fecha desde"
                  value={movDesde}
                  onChange={(e) => setMovDesde(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
                <span className="text-xs text-slate-400">a</span>
                <input
                  type="date"
                  aria-label="Fecha hasta"
                  title="Fecha hasta"
                  value={movHasta}
                  onChange={(e) => setMovHasta(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
                <select
                  aria-label="Filtrar por tarjeta"
                  value={movCardFilter}
                  onChange={(e) => setMovCardFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todas las tarjetas</option>
                  {catalogs.tarjetas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.numeroTarjeta}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por matrícula"
                  value={movVehicleFilter}
                  onChange={(e) => setMovVehicleFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todas las matrículas</option>
                  {catalogs.vehiculos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.matricula}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por combustible"
                  value={movFuelFilter}
                  onChange={(e) => setMovFuelFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="todos">Todos los combustibles</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
            }
            renderCell={(colKey, value, row) => {
              if (colKey === 'saldoInicialCup') {
                return (
                  <span className="text-slate-600">{formatMoney(Number(value ?? 0))}</span>
                );
              }
              if (colKey === 'cargaCup') {
                const n = Number(value ?? 0);
                return n > 0 ? (
                  <span className="font-semibold text-emerald-700">{formatMoney(n)}</span>
                ) : (
                  <span className="text-slate-400">—</span>
                );
              }
              if (colKey === 'consumoCup') {
                const n = Number(value ?? 0);
                return n > 0 ? (
                  <span className="font-semibold text-amber-700">{formatMoney(n)}</span>
                ) : (
                  <span className="text-slate-400">—</span>
                );
              }
              if (colKey === 'saldoFinalCup') {
                return (
                  <span className="font-semibold text-slate-900">
                    {formatMoney(Number(value ?? 0))}
                  </span>
                );
              }
              if (colKey === 'observaciones') {
                return (
                  <span className="mx-auto block max-w-[200px] truncate text-center text-slate-600" title={String(value ?? '')}>
                    {value || '—'}
                  </span>
                );
              }
              if (colKey === 'auditSummary') {
                return (
                  <span
                    className="text-[11px] text-slate-500 whitespace-nowrap"
                    title={String(row.auditTooltip ?? '')}
                  >
                    {value || '—'}
                  </span>
                );
              }
              return value ?? '—';
            }}
          />
        </div>
      )}

      {/* ==========================================================
          SECCIÓN 2: SUBMAYOR DE TARJETAS
         ========================================================== */}
      {currentSub === 'submayor_tarjeta' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div>
                <label htmlFor="sub-card-select" className="mr-2 text-xs font-medium text-slate-600">
                  Tarjeta:
                </label>
                <select
                  id="sub-card-select"
                  value={subCardId}
                  onChange={(e) => setSubCardId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <option value="all">Todas (con movimiento en el período)</option>
                  {sortedSubCards.map((t) => {
                    const veh = t.vehiculoId ? vehicleById.get(t.vehiculoId) : undefined;
                    const fuel = fuelById.get(t.combustibleId);
                    return (
                      <option key={t.id} value={t.id}>
                        {t.numeroTarjeta} · {fuel?.nombre ?? 'Comb.'} ·{' '}
                        {veh ? veh.matricula : 'Sin vehículo'}
                      </option>
                    );
                  })}
                </select>
              </div>

              <select
                aria-label="Año del submayor"
                value={subCardYear}
                onChange={(e) => setSubCardYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Mes del submayor"
                value={subCardMonth}
                onChange={(e) => setSubCardMonth(e.target.value)}
                disabled={subCardYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              {subCardId === 'all' && (
                <span className="text-xs text-slate-500">
                  {submayorEntries.length} {submayorEntries.length === 1 ? 'tarjeta' : 'tarjetas'} con movimiento
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submayorEntries.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {subCardId === 'all' ? 'Imprimir / Exportar PDF' : 'Imprimir / PDF'}
              </button>
            </div>
          </div>

          <ClosedPeriodBanner lockedPeriod={lockedSubCardPeriod} moduleId="control_combustible" compact />

          {catalogs.tarjetas.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No hay tarjetas de combustible registradas
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Registra primero un tipo de combustible y una tarjeta en el módulo Generales para consultar su submayor.
              </p>
            </div>
          ) : submayorEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                Sin tarjetas con movimientos en el período seleccionado
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Selecciona otro mes o año, o elige una tarjeta específica para ver su situación de saldo mantenida.
              </p>
            </div>
          ) : (
            <div className="print-area space-y-5">
              {submayorEntries.map(({ card, submayor }) => (
                <div
                  key={card.id}
                  className="submayor-print-sheet overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500">
                          Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)
                        </p>
                        <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                          Submayor de Tarjeta de Combustible · {card.numeroTarjeta}
                        </h2>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums text-slate-700">
                        <p>
                          Período:{' '}
                          {subCardYear === 'all'
                            ? 'Histórico completo'
                            : subCardMonth === 'all'
                              ? `Año ${subCardYear}`
                              : `${MONTHS_ES.find((m) => m.value === subCardMonth)?.label} ${subCardYear}`}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Estado de tarjeta: {card.estado}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/80 pt-2.5 text-xs text-slate-600">
                      <span>
                        <strong className="text-slate-800">Combustible:</strong>{' '}
                        {fuelById.get(card.combustibleId)?.nombre ?? '—'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        <strong className="text-slate-800">Vehículo:</strong>{' '}
                        {card.vehiculoId
                          ? (() => {
                              const v = vehicleById.get(card.vehiculoId);
                              return v ? `${v.matricula} (${v.marca} ${v.modelo})` : '—';
                            })()
                          : 'Sin vehículo asociado'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        <strong className="text-slate-800">Vencimiento:</strong>{' '}
                        <span className="font-mono">{card.fechaVencimiento}</span>
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-center text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                          <th rowSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">
                            Fecha
                          </th>
                          <th rowSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">
                            Comprobante
                          </th>
                          <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center align-middle">
                            Saldo inicial
                          </th>
                          <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center align-middle">
                            Carga
                          </th>
                          <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center align-middle">
                            Consumo
                          </th>
                          <th colSpan={2} className="px-3 py-2 text-center align-middle">
                            Saldo final
                          </th>
                        </tr>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">$</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">L</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">$</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">L</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">$</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">L</th>
                          <th className="border-r border-slate-200 px-3 py-1.5 text-center align-middle">$</th>
                          <th className="px-3 py-1.5 text-center align-middle">L</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {submayor.movimientos.length === 0 ? (
                          <tr className="bg-slate-50/40">
                            <td colSpan={2} className="border-r border-slate-100 px-4 py-4 text-center align-middle text-slate-600">
                              Sin movimientos en el período seleccionado. Situación de saldo mantenida:
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-800">
                              {formatMoney(submayor.saldoInicialCup)}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-600">
                              {formatNumber(submayor.saldoInicialLitros)}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-400">
                              0.00
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-400">
                              0.00
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-400">
                              0.00
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono tabular-nums text-slate-400">
                              0.00
                            </td>
                            <td className="border-r border-slate-100 px-3 py-4 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                              {formatMoney(submayor.saldoFinalCup)}
                            </td>
                            <td className="px-3 py-4 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(submayor.saldoFinalLitros)}
                            </td>
                          </tr>
                        ) : (
                          submayor.movimientos.map((m) => (
                            <tr key={m.id} className="hover:bg-slate-50">
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-700">
                                <div>{m.fecha}</div>
                                {m.hora && (
                                  <div className="text-[10px] text-slate-400">{m.hora}</div>
                                )}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono font-medium text-slate-900">
                                {m.numeroComprobante}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-600">
                                {formatNumber(m.saldoInicialCup)}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-500">
                                {formatNumber(m.saldoInicialLitros)}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                                {m.cargaCup > 0 ? formatNumber(m.cargaCup) : '—'}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                                {m.cargaLitros > 0 ? formatNumber(m.cargaLitros) : '—'}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                                {m.consumoCup > 0 ? formatNumber(m.consumoCup) : '—'}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                                {m.consumoLitros > 0 ? formatNumber(m.consumoLitros) : '—'}
                              </td>
                              <td className="border-r border-slate-100 px-3 py-2.5 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                                {formatNumber(m.saldoFinalCup)}
                              </td>
                              <td className="px-3 py-2.5 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                                {formatNumber(m.saldoFinalLitros)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>

                      <tfoot>
                        <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                          <td colSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">
                            Totales y cierre del período
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                            {formatNumber(submayor.saldoInicialCup)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-600">
                            {formatNumber(submayor.saldoInicialLitros)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                            {formatNumber(submayor.totalCargasCup)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                            {formatNumber(submayor.totalCargasLitros)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                            {formatNumber(submayor.totalConsumosCup)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                            {formatNumber(submayor.totalConsumosLitros)}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                            {formatNumber(submayor.saldoFinalCup)}
                          </td>
                          <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                            {formatNumber(submayor.saldoFinalLitros)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==========================================================
          SECCIÓN 2B: RESUMEN POR TARJETAS (DIESEL / REGULAR / ESPECIAL)
         ========================================================== */}
      {currentSub === 'resumen_tarjetas' && (
        <ResumenTarjetasView
          catalogs={catalogs}
          fuelMovements={fuelMovements}
          availableYears={availableYears}
          onNotify={onNotify}
        />
      )}

      {/* ==========================================================
          SECCIÓN 3: SUBMAYOR DE CUENTAS FINCIMEX
         ========================================================== */}
      {currentSub === 'submayor_cuenta' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filtrar por tipo de combustible"
                value={finFuelFilter}
                onChange={(e) => {
                  setFinFuelFilter(e.target.value);
                  const first = catalogs.fincimex.find(
                    (c) => e.target.value === 'todos' || c.combustibleId === e.target.value
                  );
                  if (first) setFinAccountId(first.id);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los combustibles</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>

              <select
                aria-label="Cuenta FINCIMEX"
                value={activeAccount?.id ?? ''}
                onChange={(e) => setFinAccountId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {filteredAccounts.length === 0 ? (
                  <option value="">Sin cuentas disponibles</option>
                ) : (
                  filteredAccounts.map((acc) => {
                    const fuel = fuelById.get(acc.combustibleId);
                    return (
                      <option key={acc.id} value={acc.id}>
                        {acc.identificacionCuenta} · {fuel?.nombre ?? 'Combustible'}
                      </option>
                    );
                  })
                )}
              </select>

              <select
                aria-label="Año cuenta FINCIMEX"
                value={finYear}
                onChange={(e) => setFinYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Mes cuenta FINCIMEX"
                value={finMonth}
                onChange={(e) => setFinMonth(e.target.value)}
                disabled={finYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!activeAccount || !finPeriodResult}
                onClick={() => {
                  if (!activeAccount || !finPeriodResult) return;
                  downloadCsv(
                    `submayor_fincimex_${activeAccount.identificacionCuenta}.csv`,
                    [
                      'Fecha',
                      'Documento',
                      'Saldo Inicial',
                      'Crédito',
                      'Devoluciones',
                      'Otras Entradas',
                      'Débito',
                      'Enganches POS',
                      'Otras Salidas',
                      'Saldo Final',
                      'Observaciones',
                    ],
                    finPeriodResult.movimientos.map((m) => [
                      m.fecha,
                      m.documento,
                      m.saldoInicial.toFixed(2),
                      m.credito.toFixed(2),
                      m.devoluciones.toFixed(2),
                      m.otrasEntradas.toFixed(2),
                      m.debito.toFixed(2),
                      m.enganchePos.toFixed(2),
                      m.otrasSalidas.toFixed(2),
                      m.saldoFinal.toFixed(2),
                      m.observaciones,
                    ])
                  );
                  onNotify('Submayor FINCIMEX exportado', 'Se generó el CSV de la cuenta.', 'success');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Exportar
              </button>
              <button
                type="button"
                disabled={!activeAccount || !finPeriodResult}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Imprimir
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() =>
                    setFinModalState({ open: true, mode: 'create', record: null })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nuevo movimiento de cuenta
                </button>
              )}
            </div>
          </div>

          <ClosedPeriodBanner lockedPeriod={lockedFinPeriod} moduleId="control_combustible" compact />

          {!activeAccount || !finPeriodResult ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No hay cuentas FINCIMEX disponibles
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Registra primero una cuenta FINCIMEX en el módulo Generales (o cambia el filtro de combustible) para consultar su submayor.
              </p>
            </div>
          ) : (
            <div className="print-area space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  title="Saldo inicial de cuenta"
                  value={formatMoney(finPeriodResult.saldoInicial)}
                  meta={activeAccount.identificacionCuenta}
                  icon={FileSpreadsheet}
                />
                <KpiCard
                  title="Entradas (Créd. + Dev. + Otras)"
                  value={formatMoney(
                    round2(
                      finPeriodResult.totalCreditos +
                        finPeriodResult.totalDevoluciones +
                        finPeriodResult.totalOtrasEntradas
                    )
                  )}
                  meta={`Créditos: ${formatMoney(finPeriodResult.totalCreditos)}`}
                  icon={ArrowUpCircle}
                />
                <KpiCard
                  title="Salidas (Déb. + POS + Otras)"
                  value={formatMoney(
                    round2(
                      finPeriodResult.totalDebitos +
                        finPeriodResult.totalEnganchesPos +
                        finPeriodResult.totalOtrasSalidas
                    )
                  )}
                  meta={`Enganches POS: ${formatMoney(finPeriodResult.totalEnganchesPos)}`}
                  icon={ArrowDownCircle}
                />
                <KpiCard
                  title="Saldo final de cuenta"
                  value={formatMoney(finPeriodResult.saldoFinal)}
                  meta={fuelById.get(activeAccount.combustibleId)?.nombre ?? 'Combustible'}
                  icon={Wallet}
                />
              </div>

              {/* Tabla del submayor financiero */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-xs">
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Submayor Financiero · {activeAccount.identificacionCuenta}
                    </h2>
                    <p className="mt-0.5 text-slate-500">{activeAccount.informacionCuenta}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                    Combustible: {fuelById.get(activeAccount.combustibleId)?.nombre ?? '—'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                        <th className="px-3 py-2.5 text-center align-middle">Fecha</th>
                        <th className="px-3 py-2.5 text-center align-middle">Documento</th>
                        <th className="px-3 py-2.5 text-center align-middle">Saldo ini.</th>
                        <th className="px-3 py-2.5 text-center align-middle">Créditos</th>
                        <th className="px-3 py-2.5 text-center align-middle">Devoluc.</th>
                        <th className="px-3 py-2.5 text-center align-middle">Otras ent.</th>
                        <th className="px-3 py-2.5 text-center align-middle">Débitos</th>
                        <th className="px-3 py-2.5 text-center align-middle">Eng. POS</th>
                        <th className="px-3 py-2.5 text-center align-middle">Otras sal.</th>
                        <th className="px-3 py-2.5 text-center align-middle">Saldo final</th>
                        <th className="no-print px-3 py-2.5 text-center align-middle">Auditoría</th>
                        <th className="no-print px-3 py-2.5 text-center align-middle">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {finPeriodResult.movimientos.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="px-4 py-8 text-center align-middle text-slate-500">
                            Sin movimientos financieros registrados para este período. Saldo
                            mantenido: <span className="font-mono font-semibold text-slate-900">{formatMoney(finPeriodResult.saldoFinal)}</span>
                          </td>
                        </tr>
                      ) : (
                        finPeriodResult.movimientos.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-700">
                              {m.fecha}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono font-medium text-slate-900">
                              {m.documento}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-slate-600">
                              {formatNumber(m.saldoInicial)}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                              {m.credito > 0 ? formatNumber(m.credito) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                              {m.devoluciones > 0 ? formatNumber(m.devoluciones) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                              {m.otrasEntradas > 0 ? formatNumber(m.otrasEntradas) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                              {m.debito > 0 ? formatNumber(m.debito) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                              {m.enganchePos > 0 ? formatNumber(m.enganchePos) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                              {m.otrasSalidas > 0 ? formatNumber(m.otrasSalidas) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(m.saldoFinal)}
                            </td>
                            <td
                              className="no-print px-3 py-2 text-center align-middle whitespace-nowrap text-[11px] text-slate-500"
                              title={formatAuditTooltip(m)}
                            >
                              {formatCompactAuditLabel(m)}
                            </td>
                            <td className="no-print px-3 py-2 text-center align-middle whitespace-nowrap">
                              {readOnly ? (
                                <span className="text-[11px] text-slate-400">Lectura</span>
                              ) : (
                                <div className="inline-flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFinModalState({ open: true, mode: 'edit', record: m })
                                    }
                                    title="Editar movimiento"
                                    aria-label="Editar movimiento"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteFincimex(m)}
                                    title="Eliminar movimiento"
                                    aria-label="Eliminar movimiento"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                        <td colSpan={3} className="px-3 py-2.5 text-center align-middle">
                          Totales del período
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalCreditos)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalDevoluciones)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalOtrasEntradas)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalDebitos)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalEnganchesPos)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalOtrasSalidas)}
                        </td>
                        <td className="px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                          {formatNumber(finPeriodResult.saldoFinal)}
                        </td>
                        <td className="no-print" />
                        <td className="no-print" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Panel comparativo de conciliación (informativo, sin asumir equivalencias no confirmadas) */}
              {reconciliationCardsSummary && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                      <Scale className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
                      Comparativo de conciliación: Cuenta FINCIMEX vs. Tarjetas (
                      {fuelById.get(activeAccount.combustibleId)?.nombre})
                    </h3>
                    <span className="text-[11px] font-medium text-amber-700">
                      Regla de equivalencia automática pendiente de confirmación
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
                      <p className="font-semibold text-slate-900">
                        Cuenta FINCIMEX ({activeAccount.identificacionCuenta})
                      </p>
                      <dl className="mt-2.5 space-y-1.5">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Créditos del período:</dt>
                          <dd className="font-mono font-medium tabular-nums text-slate-900">
                            {formatMoney(finPeriodResult.totalCreditos)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Débitos del período:</dt>
                          <dd className="font-mono font-medium tabular-nums text-slate-900">
                            {formatMoney(finPeriodResult.totalDebitos)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Enganches POS registrados:</dt>
                          <dd className="font-mono font-medium tabular-nums text-slate-900">
                            {formatMoney(finPeriodResult.totalEnganchesPos)}
                          </dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1.5">
                          <dt className="font-semibold text-slate-800">Saldo final en cuenta:</dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatMoney(finPeriodResult.saldoFinal)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
                      <p className="font-semibold text-slate-900">
                        Tarjetas del mismo combustible ({reconciliationCardsSummary.cardsCount} tarjetas)
                      </p>
                      <dl className="mt-2.5 space-y-1.5">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Cargas a tarjetas en el período:</dt>
                          <dd className="font-mono font-medium tabular-nums text-emerald-700">
                            {formatMoney(reconciliationCardsSummary.cargasTarjetasCup)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Consumos en tarjetas en el período:</dt>
                          <dd className="font-mono font-medium tabular-nums text-[#0B5CAD]">
                            {formatMoney(reconciliationCardsSummary.consumosTarjetasCup)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Diferencia Enganches POS vs. Cargas:</dt>
                          <dd className="font-mono font-medium tabular-nums text-slate-900">
                            {formatMoney(
                              round2(
                                finPeriodResult.totalEnganchesPos -
                                  reconciliationCardsSummary.cargasTarjetasCup
                              )
                            )}
                          </dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1.5">
                          <dt className="font-semibold text-slate-800">Saldo actual sumado en tarjetas:</dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatMoney(reconciliationCardsSummary.saldoTotalTarjetasCup)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                    Nota contable: Esta comparativa muestra ambos totales de manera transparente sin
                    asumir automáticamente que un Enganche POS o un Débito equivalga 1:1 a una
                    carga o consumo de tarjeta hasta confirmar la regla contable institucional.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==========================================================
          SECCIÓN 4: MODELO 5073-09 (ONEI)
         ========================================================== */}
      {currentSub === 'modelo_5073' && (
        <Modelo5073View
          readOnly={readOnly}
          isAdmin={isAdmin}
          currentUserLabel={currentUserLabel}
          onNotify={onNotify}
        />
      )}

      {/* ==========================================================
          SECCIÓN 5: GESTIÓN Y CONCILIACIÓN DE LUBRICANTES
         ========================================================== */}
      {currentSub === 'lubricantes' && (
        <LubricantesView
          readOnly={readOnly}
          currentUserLabel={currentUserLabel}
          onNotify={onNotify}
        />
      )}

      {/* Modales de Movimientos */}
      <MovementFormModal
        open={movModalState.open}
        mode={movModalState.mode}
        initialRecord={movModalState.record}
        defaultCardId={movModalState.defaultCardId}
        catalogs={catalogs}
        allMovements={fuelMovements}
        currentUserLabel={currentUserLabel}
        onClose={() => setMovModalState({ open: false, mode: 'create', record: null })}
        onSave={handleSaveMovement}
      />

      <MovementDetailModal
        open={movDetailRecord !== null}
        movement={movDetailRecord}
        catalogs={catalogs}
        onClose={() => setMovDetailRecord(null)}
        onEdit={(mov) => {
          setMovDetailRecord(null);
          const raw = fuelMovements.find((m) => m.id === mov.id) ?? mov;
          setMovModalState({ open: true, mode: 'edit', record: raw });
        }}
      />

      <Modal
        open={movDeleteTarget !== null}
        title={movDeleteError ? 'No se puede eliminar el movimiento' : 'Confirmar eliminación'}
        subtitle="Validación cronológica de saldos de la tarjeta"
        onClose={() => setMovDeleteTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMovDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {movDeleteError ? 'Entendido' : 'Cancelar'}
            </button>
            {!movDeleteError && (
              <button
                type="button"
                onClick={handleConfirmDeleteMovement}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Eliminar movimiento
              </button>
            )}
          </>
        }
      >
        {movDeleteTarget && (
          <div className="space-y-3 text-xs text-slate-600">
            {movDeleteError ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <p className="leading-relaxed">{movDeleteError}</p>
              </div>
            ) : (
              <p className="leading-relaxed text-slate-700">
                ¿Confirmas la eliminación del comprobante{' '}
                <strong className="font-mono text-slate-900">
                  {movDeleteTarget.numeroComprobante}
                </strong>{' '}
                ({movDeleteTarget.tipoOperacion} de {formatNumber(movDeleteTarget.litros)} L ·{' '}
                {formatMoney(movDeleteTarget.importeCup)})? Los saldos posteriores se
                recalcularán automáticamente.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Modales FINCIMEX */}
      <FincimexFormModal
        open={finModalState.open}
        mode={finModalState.mode}
        defaultAccountId={activeAccount?.id ?? ''}
        initialRecord={finModalState.record}
        catalogs={catalogs}
        allEntries={fincimexMovements}
        currentUserLabel={currentUserLabel}
        onClose={() => setFinModalState({ open: false, mode: 'create', record: null })}
        onSave={handleSaveFincimex}
      />

      <Modal
        open={finDeleteTarget !== null}
        title={
          finDeleteError
            ? 'No se puede eliminar el movimiento de cuenta'
            : 'Confirmar eliminación en cuenta FINCIMEX'
        }
        subtitle="Verificación cronológica de saldo en cuenta"
        onClose={() => setFinDeleteTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFinDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {finDeleteError ? 'Entendido' : 'Cancelar'}
            </button>
            {!finDeleteError && (
              <button
                type="button"
                onClick={handleConfirmDeleteFincimex}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Eliminar registro
              </button>
            )}
          </>
        }
      >
        {finDeleteTarget && (
          <div className="space-y-3 text-xs text-slate-600">
            {finDeleteError ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <p className="leading-relaxed">{finDeleteError}</p>
              </div>
            ) : (
              <p className="leading-relaxed text-slate-700">
                ¿Confirmas eliminar el documento{' '}
                <strong className="font-mono text-slate-900">{finDeleteTarget.documento}</strong>{' '}
                del {finDeleteTarget.fecha}?
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
