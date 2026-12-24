import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  CreditCard,
  Download,
  FileSpreadsheet,
  Fuel,
  Pencil,
  Plus,
  Printer,
  Scale,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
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
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { TableColumn } from '../../types/domain';
import type {
  ComputedCardMovement,
  FincimexMovementRecord,
  FuelMovementRecord,
} from '../../types/combustible';
import { formatChoferLabel } from '../../types/generales';
import type { SubmoduleId } from '../../types/navigation';
import {
  EntityDistributionCard,
  FuelDistributionChart,
  MonthlyBehaviorChart,
} from './components/CombustibleCharts';
import { FincimexFormModal } from './components/FincimexFormModal';
import { Modelo5073View } from './components/Modelo5073View';
import { MovementDetailModal } from './components/MovementDetailModal';
import { MovementFormModal } from './components/MovementFormModal';
import { SubmayorCsvImportModal } from './components/SubmayorCsvImportModal';
import { formatMoney, formatNumber } from '../../utils/numberFormat';

type CombustibleSubId =
  | 'movimientos'
  | 'submayor_tarjeta'
  | 'submayor_cuenta'
  | 'resumen'
  | 'modelo_5073';

const SUBTABS: { id: CombustibleSubId; label: string }[] = [
  { id: 'movimientos', label: 'Movimientos' },
  { id: 'submayor_tarjeta', label: 'Submayor de tarjetas' },
  { id: 'submayor_cuenta', label: 'Submayor de cuentas' },
  { id: 'resumen', label: 'Resumen de combustible' },
  { id: 'modelo_5073', label: '5073' },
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
  const [csvImportOpen, setCsvImportOpen] = useState(false);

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

  const movTotals = useMemo(() => {
    const cargas = filteredMovements.filter((m) => m.tipoOperacion === 'Carga');
    const consumos = filteredMovements.filter((m) => m.tipoOperacion === 'Consumo');
    const totalGlobalCup = Array.from(currentBalancesMap.values()).reduce(
      (acc, b) => acc + b.saldoCup,
      0
    );
    const totalGlobalLitros = Array.from(currentBalancesMap.values()).reduce(
      (acc, b) => acc + b.saldoLitros,
      0
    );

    return {
      cargasLitros: round2(cargas.reduce((a, m) => a + m.litros, 0)),
      cargasCup: round2(cargas.reduce((a, m) => a + m.importeCup, 0)),
      consumosLitros: round2(consumos.reduce((a, m) => a + m.litros, 0)),
      consumosCup: round2(consumos.reduce((a, m) => a + m.importeCup, 0)),
      totalOperaciones: filteredMovements.length,
      totalGlobalCup: round2(totalGlobalCup),
      totalGlobalLitros: round2(totalGlobalLitros),
    };
  }, [filteredMovements, currentBalancesMap]);

  const movementColumns: TableColumn[] = [
    { key: 'fecha', label: 'Fecha', mono: true, sortable: true, sortType: 'date' },
    { key: 'numeroComprobante', label: 'Comprobante', mono: true, sortable: true },
    { key: 'tarjetaNumero', label: 'Tarjeta', mono: true, sortable: true },
    { key: 'matricula', label: 'Vehículo', mono: true, sortable: true },
    { key: 'choferNombre', label: 'Chofer', sortable: true },
    { key: 'combustibleNombre', label: 'Combustible', sortable: true },
    { key: 'tipoOperacion', label: 'Operación', sortable: true },
    {
      key: 'litros',
      label: 'Litros (L)',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'precioAplicado',
      label: 'Precio ($/L)',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'importeCup',
      label: 'Importe (CUP)',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'saldoFinalCup',
      label: 'Saldo tarjeta ($)',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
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
          fecha: m.fecha,
          numeroComprobante: m.numeroComprobante,
          tarjetaNumero: card?.numeroTarjeta ?? '—',
          matricula: vehicle?.matricula ?? 'Sin vehículo',
          choferNombre: driverLabel,
          combustibleNombre: fuel?.nombre ?? '—',
          tipoOperacion: m.tipoOperacion,
          litros: m.litros,
          precioAplicado: m.precioAplicado,
          importeCup: m.importeCup,
          saldoFinalCup: m.saldoFinalCup,
        };
      }),
    [filteredMovements, cardById, vehicleById, driverById, fuelById]
  );

  const handleSaveMovement = async (record: FuelMovementRecord) => {
    if (readOnly) return;
    const isEdit = movModalState.mode === 'edit';
    try {
      await upsertFuelMovementDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el movimiento.'),
        'error'
      );
      return;
    }
    setFuelMovements((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      map.set(record.id, record);
      return Array.from(map.values());
    });
    if (currentSub === 'submayor_tarjeta') {
      setSubCardId(record.tarjetaId);
      const recordYear = record.fecha.slice(0, 4);
      const recordMonth = record.fecha.slice(5, 7);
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
      `${record.tipoOperacion} de ${formatNumber(record.litros)} L (${formatMoney(record.importeCup)}) aplicado correctamente.`,
      'success'
    );
  };

  const handleCsvImported = (
    savedRecords: FuelMovementRecord[],
    sourceFileName: string,
    skippedCount: number
  ) => {
    setFuelMovements((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const rec of savedRecords) {
        map.set(rec.id, rec);
      }
      return Array.from(map.values());
    });

    if (savedRecords.length > 0 && currentSub === 'submayor_tarjeta') {
      const first = savedRecords[0];
      setSubCardId((curr) => curr || first.tarjetaId);
      const year = first.fecha.slice(0, 4);
      const month = first.fecha.slice(5, 7);
      if (/^\d{4}$/.test(year)) setSubCardYear(year);
      if (/^\d{2}$/.test(month)) setSubCardMonth(month);
    }

    onNotify(
      'Importación completada',
      `Se registraron ${savedRecords.length} movimiento${savedRecords.length === 1 ? '' : 's'} desde ${sourceFileName}${
        skippedCount > 0 ? ` (${skippedCount} omitidos/duplicados)` : ''
      }.`,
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
    try {
      await deleteFuelMovementDb(movDeleteTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el movimiento.'),
        'error'
      );
      return;
    }
    setFuelMovements((prev) => prev.filter((m) => m.id !== movDeleteTarget.id));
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
  const [subCardId, setSubCardId] = useState<string>(() => catalogs.tarjetas[0]?.id ?? '');
  const [subCardYear, setSubCardYear] = useState<string>(() => String(new Date().getFullYear()));
  const [subCardMonth, setSubCardMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );

  const activeSubCard = useMemo(
    () => cardById.get(subCardId) ?? catalogs.tarjetas[0],
    [cardById, subCardId, catalogs.tarjetas]
  );

  const cardSubmayor = useMemo(() => {
    if (!activeSubCard) return null;
    return computeCardSubmayorPeriod(
      activeSubCard,
      fuelById.get(activeSubCard.combustibleId),
      fuelMovements,
      subCardYear,
      subCardMonth
    );
  }, [activeSubCard, fuelById, fuelMovements, subCardYear, subCardMonth]);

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
    try {
      await upsertFincimexMovementDb(entry);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el movimiento FINCIMEX.'),
        'error'
      );
      return;
    }
    setFincimexMovements((prev) =>
      isEdit ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry]
    );
    setFinModalState({ open: false, mode: 'create', record: null });
    onNotify(
      isEdit ? 'Movimiento FINCIMEX actualizado' : 'Movimiento FINCIMEX registrado',
      `Documento ${entry.documento} contabilizado en el submayor de cuenta.`,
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
    try {
      await deleteFincimexMovementDb(finDeleteTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el registro FINCIMEX.'),
        'error'
      );
      return;
    }
    setFincimexMovements((prev) => prev.filter((e) => e.id !== finDeleteTarget.id));
    setFinDeleteTarget(null);
    onNotify('Registro de cuenta eliminado', 'Los saldos de la cuenta fueron recalculados.', 'info');
  };

  // ==========================================================
  // ESTADO SECCIÓN 4: RESUMEN DE COMBUSTIBLE
  // ==========================================================
  const [resYear, setResYear] = useState<string>(() => String(new Date().getFullYear()));
  const [resMonth, setResMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [resFuelId, setResFuelId] = useState<string>('todos');

  const resumenData = useMemo(() => {
    const movs = fuelMovements.filter((m) => {
      if (resFuelId !== 'todos' && m.combustibleId !== resFuelId) return false;
      if (resYear !== 'all' && !m.fecha.startsWith(resYear)) return false;
      if (resYear !== 'all' && resMonth !== 'all' && m.fecha.slice(5, 7) !== resMonth) {
        return false;
      }
      return true;
    });

    const filteredCards = catalogs.tarjetas.filter(
      (t) => resFuelId === 'todos' || t.combustibleId === resFuelId
    );

    const totalLitrosCargados = round2(
      movs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
    );
    const totalLitrosConsumidos = round2(
      movs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.litros, 0)
    );
    const totalCargasCup = round2(
      movs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.importeCup, 0)
    );
    const totalConsumosCup = round2(
      movs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.importeCup, 0)
    );
    const saldoDisponibleCup = round2(
      filteredCards.reduce(
        (acc, t) => acc + (currentBalancesMap.get(t.id)?.saldoCup ?? t.saldoInicial),
        0
      )
    );
    const saldoDisponibleLitros = round2(
      filteredCards.reduce(
        (acc, t) => acc + (currentBalancesMap.get(t.id)?.saldoLitros ?? 0),
        0
      )
    );

    // Serie mensual
    const monthMap = new Map<
      string,
      {
        monthKey: string;
        label: string;
        cargasLitros: number;
        consumosLitros: number;
        cargasCup: number;
        consumosCup: number;
      }
    >();
    for (const m of movs) {
      const monthKey = m.fecha.slice(0, 7);
      const monthNum = m.fecha.slice(5, 7);
      const monthName = MONTHS_ES.find((mo) => mo.value === monthNum)?.label.slice(0, 3) ?? monthNum;
      const existing = monthMap.get(monthKey) ?? {
        monthKey,
        label: `${monthName} ${m.fecha.slice(2, 4)}`,
        cargasLitros: 0,
        consumosLitros: 0,
        cargasCup: 0,
        consumosCup: 0,
      };
      if (m.tipoOperacion === 'Carga') {
        existing.cargasLitros = round2(existing.cargasLitros + m.litros);
        existing.cargasCup = round2(existing.cargasCup + m.importeCup);
      } else {
        existing.consumosLitros = round2(existing.consumosLitros + m.litros);
        existing.consumosCup = round2(existing.consumosCup + m.importeCup);
      }
      monthMap.set(monthKey, existing);
    }
    const monthlySeries = Array.from(monthMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );

    // Por combustible
    const fuelBreakdown = catalogs.combustible
      .filter((c) => resFuelId === 'todos' || c.id === resFuelId)
      .map((c) => {
        const fMovs = movs.filter((m) => m.combustibleId === c.id);
        const fCards = catalogs.tarjetas.filter((t) => t.combustibleId === c.id);
        const dispCup = round2(
          fCards.reduce((a, t) => a + (currentBalancesMap.get(t.id)?.saldoCup ?? t.saldoInicial), 0)
        );
        const dispLitros = round2(
          fCards.reduce((a, t) => a + (currentBalancesMap.get(t.id)?.saldoLitros ?? 0), 0)
        );
        return {
          id: c.id,
          nombre: c.nombre,
          cargasLitros: round2(
            fMovs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
          ),
          consumosLitros: round2(
            fMovs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.litros, 0)
          ),
          importeCup: round2(fMovs.reduce((a, m) => a + m.importeCup, 0)),
          saldoDisponibleCup: dispCup,
          saldoDisponibleLitros: dispLitros,
        };
      });

    // Por vehículo
    const vehicleBreakdown = catalogs.vehiculos
      .map((v) => {
        const vMovs = movs.filter((m) => m.vehiculoId === v.id);
        return {
          id: v.id,
          title: v.matricula,
          subtitle: `${v.marca} ${v.modelo} · ${v.area}`,
          litrosCargados: round2(
            vMovs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
          ),
          litrosConsumidos: round2(
            vMovs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.litros, 0)
          ),
          importeCup: round2(vMovs.reduce((a, m) => a + m.importeCup, 0)),
        };
      })
      .filter((v) => v.litrosCargados > 0 || v.litrosConsumidos > 0)
      .sort((a, b) => b.litrosConsumidos - a.litrosConsumidos);

    // Por tarjeta
    const cardBreakdown = filteredCards.map((t) => {
      const tMovs = movs.filter((m) => m.tarjetaId === t.id);
      const vehicle = t.vehiculoId ? vehicleById.get(t.vehiculoId) : undefined;
      const fuel = fuelById.get(t.combustibleId);
      const bal = currentBalancesMap.get(t.id);
      return {
        id: t.id,
        title: t.numeroTarjeta,
        subtitle: `${fuel?.nombre ?? 'Combustible'} · ${vehicle?.matricula ?? 'Sin vehículo'}`,
        litrosCargados: round2(
          tMovs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
        ),
        litrosConsumidos: round2(
          tMovs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.litros, 0)
        ),
        importeCup: round2(tMovs.reduce((a, m) => a + m.importeCup, 0)),
        saldoCup: bal?.saldoCup ?? t.saldoInicial,
      };
    });

    return {
      totalLitrosCargados,
      totalLitrosConsumidos,
      totalCargasCup,
      totalConsumosCup,
      saldoDisponibleCup,
      saldoDisponibleLitros,
      monthlySeries,
      fuelBreakdown,
      vehicleBreakdown,
      cardBreakdown,
      movementsCount: movs.length,
    };
  }, [
    fuelMovements,
    catalogs.tarjetas,
    catalogs.combustible,
    catalogs.vehiculos,
    resYear,
    resMonth,
    resFuelId,
    currentBalancesMap,
    vehicleById,
    fuelById,
  ]);

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Control de Combustible
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Registro de movimientos, submayores contables de tarjetas y cuentas FINCIMEX, y consolidados por portador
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Cargas (filtro actual)"
              value={`${formatNumber(movTotals.cargasLitros)} L`}
              meta={`Importe: ${formatMoney(movTotals.cargasCup)}`}
              icon={ArrowUpCircle}
            />
            <KpiCard
              title="Consumos (filtro actual)"
              value={`${formatNumber(movTotals.consumosLitros)} L`}
              meta={`Importe: ${formatMoney(movTotals.consumosCup)}`}
              icon={ArrowDownCircle}
            />
            <KpiCard
              title="Operaciones visibles"
              value={String(movTotals.totalOperaciones)}
              meta={`De ${fuelMovements.length} movimientos totales`}
              icon={Fuel}
            />
            <KpiCard
              title="Saldo disponible en tarjetas"
              value={formatMoney(movTotals.totalGlobalCup)}
              meta={`${formatNumber(movTotals.totalGlobalLitros)} L equivalentes`}
              icon={Wallet}
            />
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B5CAD]/30 bg-[#EAF3FC] px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] hover:bg-blue-100"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Importar CSV (Dic. 2026)
              </button>
            </div>
          )}

          <DataTable<MovementTableRow>
            columns={movementColumns}
            rows={movementRows}
            rowKey={(r) => r.id}
            sortable
            pageSize={30}
            searchPlaceholder="Buscar por comprobante, tarjeta, matrícula, chofer..."
            filterLabel="Operación"
            filterKey="tipoOperacion"
            filterOptions={['Carga', 'Consumo']}
            primaryActionLabel="Nuevo movimiento"
            hasExternalFilterActive={hasMovExternalFilters}
            onResetExternalFilters={resetMovExternalFilters}
            onPrimaryAction={
              readOnly
                ? undefined
                : () => setMovModalState({ open: true, mode: 'create', record: null })
            }
            onExportAction={() => {
              downloadCsv(
                'eaaam_movimientos_combustible.csv',
                movementColumns.map((c) => c.label),
                movementRows.map((r) => movementColumns.map((c) => String(r[c.key] ?? '')))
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
            renderCell={(colKey, value) => {
              if (colKey === 'tipoOperacion') {
                return (
                  <span
                    className={`font-semibold ${
                      value === 'Carga' ? 'text-emerald-700' : 'text-[#0B5CAD]'
                    }`}
                  >
                    {value}
                  </span>
                );
              }
              if (colKey === 'litros') {
                return `${formatNumber(Number(value ?? 0))} L`;
              }
              if (colKey === 'precioAplicado' || colKey === 'importeCup' || colKey === 'saldoFinalCup') {
                return formatMoney(Number(value ?? 0));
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
                  value={activeSubCard?.id ?? ''}
                  onChange={(e) => setSubCardId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  {catalogs.tarjetas.length === 0 ? (
                    <option value="">Sin tarjetas registradas</option>
                  ) : (
                    catalogs.tarjetas.map((t) => {
                      const veh = t.vehiculoId ? vehicleById.get(t.vehiculoId) : undefined;
                      const fuel = fuelById.get(t.combustibleId);
                      return (
                        <option key={t.id} value={t.id}>
                          {t.numeroTarjeta} · {fuel?.nombre ?? 'Comb.'} ·{' '}
                          {veh ? veh.matricula : 'Sin vehículo'}
                        </option>
                      );
                    })
                  )}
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
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!activeSubCard || !cardSubmayor}
                onClick={() => {
                  if (!activeSubCard || !cardSubmayor) return;
                  downloadCsv(
                    `submayor_tarjeta_${activeSubCard.numeroTarjeta}.csv`,
                    [
                      'Fecha',
                      'Comprobante',
                      'Operación',
                      'Saldo Inicial ($)',
                      'Saldo Inicial (L)',
                      'Carga ($)',
                      'Carga (L)',
                      'Consumo ($)',
                      'Consumo (L)',
                      'Saldo Final ($)',
                      'Saldo Final (L)',
                    ],
                    cardSubmayor.movimientos.map((m) => [
                      m.fecha,
                      m.numeroComprobante,
                      m.tipoOperacion,
                      m.saldoInicialCup.toFixed(2),
                      m.saldoInicialLitros.toFixed(2),
                      m.cargaCup.toFixed(2),
                      m.cargaLitros.toFixed(2),
                      m.consumoCup.toFixed(2),
                      m.consumoLitros.toFixed(2),
                      m.saldoFinalCup.toFixed(2),
                      m.saldoFinalLitros.toFixed(2),
                    ])
                  );
                  onNotify('Submayor exportado', 'Se generó el archivo CSV del submayor.', 'success');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Exportar CSV
              </button>
              <button
                type="button"
                disabled={!activeSubCard || !cardSubmayor}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Imprimir submayor
              </button>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => setCsvImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B5CAD]/30 bg-[#EAF3FC] px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] hover:bg-blue-100"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Importar CSV (Dic. 2026)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMovModalState({
                        open: true,
                        mode: 'create',
                        record: null,
                        defaultCardId: activeSubCard?.id,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Registrar operación
                  </button>
                </>
              )}
            </div>
          </div>

          {!activeSubCard || !cardSubmayor ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No hay tarjetas de combustible registradas
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Registra primero un tipo de combustible y una tarjeta en el módulo Generales para consultar su submayor.
              </p>
            </div>
          ) : (
            <div className="print-area space-y-4">
              {/* Resumen de saldos del período */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  title="Saldo inicial del período"
                  value={formatMoney(cardSubmayor.saldoInicialCup)}
                  meta={`${formatNumber(cardSubmayor.saldoInicialLitros)} L`}
                  icon={CreditCard}
                />
                <KpiCard
                  title="Cargas del período"
                  value={formatMoney(cardSubmayor.totalCargasCup)}
                  meta={`${formatNumber(cardSubmayor.totalCargasLitros)} L incorporados`}
                  icon={ArrowUpCircle}
                />
                <KpiCard
                  title="Consumos del período"
                  value={formatMoney(cardSubmayor.totalConsumosCup)}
                  meta={`${formatNumber(cardSubmayor.totalConsumosLitros)} L consumidos`}
                  icon={ArrowDownCircle}
                />
                <KpiCard
                  title="Saldo final del período"
                  value={formatMoney(cardSubmayor.saldoFinalCup)}
                  meta={`${formatNumber(cardSubmayor.saldoFinalLitros)} L disponibles`}
                  icon={Wallet}
                />
              </div>

              {/* Documento contable del submayor */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)
                      </p>
                      <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                        Submayor de Tarjeta de Combustible · {activeSubCard.numeroTarjeta}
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
                        Estado de tarjeta: {activeSubCard.estado}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/80 pt-2.5 text-xs text-slate-600">
                    <span>
                      <strong className="text-slate-800">Combustible:</strong>{' '}
                      {fuelById.get(activeSubCard.combustibleId)?.nombre ?? '—'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span>
                      <strong className="text-slate-800">Vehículo:</strong>{' '}
                      {activeSubCard.vehiculoId
                        ? (() => {
                            const v = vehicleById.get(activeSubCard.vehiculoId);
                            return v ? `${v.matricula} (${v.marca} ${v.modelo})` : '—';
                          })()
                        : 'Sin vehículo asociado'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span>
                      <strong className="text-slate-800">Vencimiento:</strong>{' '}
                      <span className="font-mono">{activeSubCard.fechaVencimiento}</span>
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                        <th rowSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center">
                          Fecha
                        </th>
                        <th rowSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center">
                          Comprobante
                        </th>
                        <th rowSpan={2} className="border-r border-slate-200 px-3 py-2.5 text-center">
                          Operación
                        </th>
                        <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center">
                          Saldo inicial
                        </th>
                        <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center">
                          Carga
                        </th>
                        <th colSpan={2} className="border-r border-slate-200 px-3 py-2 text-center">
                          Consumo
                        </th>
                        <th colSpan={2} className="px-3 py-2 text-center">
                          Saldo final
                        </th>
                        <th rowSpan={2} className="no-print border-l border-slate-200 px-3 py-2.5 text-center">
                          Acciones
                        </th>
                      </tr>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">$</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">L</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">$</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">L</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">$</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">L</th>
                        <th className="border-r border-slate-200 px-3 py-1.5 text-right">$</th>
                        <th className="px-3 py-1.5 text-right">L</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {cardSubmayor.movimientos.length === 0 ? (
                        <tr className="bg-slate-50/40">
                          <td colSpan={3} className="border-r border-slate-100 px-4 py-4 text-slate-600">
                            Sin movimientos en el período seleccionado. Situación de saldo mantenida:
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-800">
                            {formatMoney(cardSubmayor.saldoInicialCup)}
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-600">
                            {formatNumber(cardSubmayor.saldoInicialLitros)}
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-400">
                            0.00
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-400">
                            0.00
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-400">
                            0.00
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono tabular-nums text-slate-400">
                            0.00
                          </td>
                          <td className="border-r border-slate-100 px-3 py-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatMoney(cardSubmayor.saldoFinalCup)}
                          </td>
                          <td className="px-3 py-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatNumber(cardSubmayor.saldoFinalLitros)}
                          </td>
                          <td className="no-print border-l border-slate-100" />
                        </tr>
                      ) : (
                        cardSubmayor.movimientos.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="border-r border-slate-100 px-3 py-2.5 text-center font-mono tabular-nums text-slate-700">
                              {m.fecha}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-center font-mono font-medium text-slate-900">
                              {m.numeroComprobante}
                            </td>
                            <td
                              className={`border-r border-slate-100 px-3 py-2.5 text-center font-semibold ${
                                m.tipoOperacion === 'Carga' ? 'text-emerald-700' : 'text-[#0B5CAD]'
                              }`}
                            >
                              {m.tipoOperacion}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatNumber(m.saldoInicialCup)}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                              {formatNumber(m.saldoInicialLitros)}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {m.cargaCup > 0 ? formatNumber(m.cargaCup) : '—'}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {m.cargaLitros > 0 ? formatNumber(m.cargaLitros) : '—'}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {m.consumoCup > 0 ? formatNumber(m.consumoCup) : '—'}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {m.consumoLitros > 0 ? formatNumber(m.consumoLitros) : '—'}
                            </td>
                            <td className="border-r border-slate-100 px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(m.saldoFinalCup)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(m.saldoFinalLitros)}
                            </td>
                            <td className="no-print border-l border-slate-100 px-3 py-2 text-center whitespace-nowrap">
                              {readOnly ? (
                                <span className="text-[11px] text-slate-400">Lectura</span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const raw = fuelMovements.find((x) => x.id === m.id) ?? m;
                                      setMovModalState({ open: true, mode: 'edit', record: raw });
                                    }}
                                    title="Editar operación"
                                    aria-label="Editar operación"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRequestDeleteMovement(m.id)}
                                    title="Eliminar operación"
                                    aria-label="Eliminar operación"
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
                        <td colSpan={3} className="border-r border-slate-200 px-3 py-2.5 text-right">
                          Totales y cierre del período
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(cardSubmayor.saldoInicialCup)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                          {formatNumber(cardSubmayor.saldoInicialLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatNumber(cardSubmayor.totalCargasCup)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatNumber(cardSubmayor.totalCargasLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {formatNumber(cardSubmayor.totalConsumosCup)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {formatNumber(cardSubmayor.totalConsumosLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(cardSubmayor.saldoFinalCup)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(cardSubmayor.saldoFinalLitros)}
                        </td>
                        <td className="no-print border-l border-slate-200" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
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
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                        <th className="px-3 py-2.5 text-left">Fecha</th>
                        <th className="px-3 py-2.5 text-left">Documento</th>
                        <th className="px-3 py-2.5 text-right">Saldo ini.</th>
                        <th className="px-3 py-2.5 text-right">Créditos</th>
                        <th className="px-3 py-2.5 text-right">Devoluc.</th>
                        <th className="px-3 py-2.5 text-right">Otras ent.</th>
                        <th className="px-3 py-2.5 text-right">Débitos</th>
                        <th className="px-3 py-2.5 text-right">Eng. POS</th>
                        <th className="px-3 py-2.5 text-right">Otras sal.</th>
                        <th className="px-3 py-2.5 text-right">Saldo final</th>
                        <th className="no-print px-3 py-2.5 text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {finPeriodResult.movimientos.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                            Sin movimientos financieros registrados para este período. Saldo
                            mantenido: <span className="font-mono font-semibold text-slate-900">{formatMoney(finPeriodResult.saldoFinal)}</span>
                          </td>
                        </tr>
                      ) : (
                        finPeriodResult.movimientos.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                              {m.fecha}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-medium text-slate-900">
                              {m.documento}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatNumber(m.saldoInicial)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {m.credito > 0 ? formatNumber(m.credito) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {m.devoluciones > 0 ? formatNumber(m.devoluciones) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {m.otrasEntradas > 0 ? formatNumber(m.otrasEntradas) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {m.debito > 0 ? formatNumber(m.debito) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {m.enganchePos > 0 ? formatNumber(m.enganchePos) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {m.otrasSalidas > 0 ? formatNumber(m.otrasSalidas) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(m.saldoFinal)}
                            </td>
                            <td className="no-print px-3 py-2 text-center whitespace-nowrap">
                              {readOnly ? (
                                <span className="text-[11px] text-slate-400">Lectura</span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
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
                        <td colSpan={3} className="px-3 py-2.5 text-right">
                          Totales del período
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalCreditos)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalDevoluciones)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatNumber(finPeriodResult.totalOtrasEntradas)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalDebitos)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalEnganchesPos)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {formatNumber(finPeriodResult.totalOtrasSalidas)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(finPeriodResult.saldoFinal)}
                        </td>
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
          SECCIÓN 4: RESUMEN DE COMBUSTIBLE
         ========================================================== */}
      {currentSub === 'resumen' && (
        <div className="space-y-4">
          {/* Filtros de período y combustible */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Año resumen"
                value={resYear}
                onChange={(e) => setResYear(e.target.value)}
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
                aria-label="Mes resumen"
                value={resMonth}
                onChange={(e) => setResMonth(e.target.value)}
                disabled={resYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Combustible resumen"
                value={resFuelId}
                onChange={(e) => setResFuelId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los combustibles</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>

            <span className="font-mono text-xs tabular-nums text-slate-600">
              {resumenData.movementsCount} movimientos incluidos en el cálculo
            </span>
          </div>

          {/* KPIs consolidados */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Total litros cargados"
              value={`${formatNumber(resumenData.totalLitrosCargados)} L`}
              meta={`Importe: ${formatMoney(resumenData.totalCargasCup)}`}
              icon={ArrowUpCircle}
            />
            <KpiCard
              title="Total litros consumidos"
              value={`${formatNumber(resumenData.totalLitrosConsumidos)} L`}
              meta={`Importe: ${formatMoney(resumenData.totalConsumosCup)}`}
              icon={ArrowDownCircle}
            />
            <KpiCard
              title="Saldo disponible en tarjetas"
              value={formatMoney(resumenData.saldoDisponibleCup)}
              meta={`${formatNumber(resumenData.saldoDisponibleLitros)} L disponibles`}
              icon={Wallet}
            />
            <KpiCard
              title="Total importes en CUP"
              value={formatMoney(round2(resumenData.totalCargasCup + resumenData.totalConsumosCup))}
              meta={`Cargas + consumos del período`}
              icon={Fuel}
            />
          </div>

          {/* Gráficos principales */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <MonthlyBehaviorChart data={resumenData.monthlySeries} />
            <FuelDistributionChart items={resumenData.fuelBreakdown} />
          </div>

          {/* Distribuciones por vehículo y por tarjeta */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <EntityDistributionCard
              title="Distribución por vehículos"
              subtitle="Litros operados e importes según vehículo vinculado en los movimientos"
              items={resumenData.vehicleBreakdown}
            />
            <EntityDistributionCard
              title="Distribución por tarjetas"
              subtitle="Cargas, consumos y saldo vigente de cada tarjeta de combustible"
              items={resumenData.cardBreakdown}
              showBalance
            />
          </div>
        </div>
      )}

      {/* ==========================================================
          SECCIÓN 5: MODELO 5073-09 (ONEI)
         ========================================================== */}
      {currentSub === 'modelo_5073' && (
        <Modelo5073View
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

      <SubmayorCsvImportModal
        open={csvImportOpen}
        readOnly={readOnly}
        catalogs={catalogs}
        existingMovements={fuelMovements}
        onClose={() => setCsvImportOpen(false)}
        onImported={handleCsvImported}
        onNotify={onNotify}
      />
    </div>
  );
}
