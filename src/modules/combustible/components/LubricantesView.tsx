import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Package,
  Pencil,
  Plus,
  Printer,
  Save,
  Scale,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { Modal } from '../../../components/ui/Modal';
import { buildLubricantesSeedRecords } from '../../../data/lubricantesSeedData';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import {
  buildLubricantePeriodKey,
  deleteLubricanteMovimientoDb,
  deleteLubricanteSaldoInicialDb,
  subscribeLubricantesConciliacionesDb,
  subscribeLubricantesMovimientosDb,
  subscribeLubricantesSaldosDb,
  upsertLubricanteConciliacionDb,
  upsertLubricanteMovimientoDb,
  upsertLubricanteSaldoInicialDb,
  upsertLubricanteSaldosBatchDb,
  upsertLubricantesSeedBatchDb,
} from '../../../services/lubricantesRepository';
import {
  DEFAULT_LUBRICANTE_FIRMANTES,
  LUBRICANTE_MONTHS,
  type LubricanteCategoria,
  type LubricanteConciliacionRecord,
  type LubricanteFirmante,
  type LubricanteMovimientoRecord,
  type LubricanteMovimientoTipo,
  type LubricanteSaldoInicialRecord,
} from '../../../types/lubricantes';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';
import {
  computeLubricantesPeriod,
  exportLubricantesCsv,
  exportLubricantesPdf,
  getMonthLabelEs,
  getPreviousPeriod,
} from './lubricantesCalculations';
import { MovimientoLubricanteModal, SaldoInicialModal } from './LubricantesModals';

type SectionTab = 'todo' | 'inicial' | 'entradas' | 'salidas' | 'final';

const SECTION_TABS: readonly { id: SectionTab; label: string }[] = [
  { id: 'todo', label: 'Todo el flujo' },
  { id: 'inicial', label: 'Saldo inicial' },
  { id: 'entradas', label: 'Entradas' },
  { id: 'salidas', label: 'Salidas' },
  { id: 'final', label: 'Saldo final' },
];

const CATEGORY_STYLES: Record<
  LubricanteCategoria,
  { badge: string; headerBg: string; headerText: string; subtotalBg: string }
> = {
  GRASAS: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    headerBg: 'bg-amber-50/80',
    headerText: 'text-amber-900',
    subtotalBg: 'bg-amber-50/50',
  },
  'ACEITE MOTOR': {
    badge: 'bg-sky-50 text-sky-800 border-sky-200',
    headerBg: 'bg-sky-50/80',
    headerText: 'text-sky-900',
    subtotalBg: 'bg-sky-50/50',
  },
  'ACEITE CAJA': {
    badge: 'bg-violet-50 text-violet-800 border-violet-200',
    headerBg: 'bg-violet-50/80',
    headerText: 'text-violet-900',
    subtotalBg: 'bg-violet-50/50',
  },
};

interface LubricantesViewProps {
  readOnly?: boolean;
  currentUserLabel?: string;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function LubricantesView({
  readOnly = false,
  currentUserLabel = 'Usuario EAAAM',
  onNotify,
}: LubricantesViewProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [activeSection, setActiveSection] = useState<SectionTab>('todo');

  const [allSaldos, setAllSaldos] = useState<LubricanteSaldoInicialRecord[]>([]);
  const [allMovimientos, setAllMovimientos] = useState<LubricanteMovimientoRecord[]>([]);
  const [allConciliaciones, setAllConciliaciones] = useState<LubricanteConciliacionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let loadedSaldos = false;
    let loadedMovs = false;
    const markDone = () => {
      if (loadedSaldos && loadedMovs) setLoading(false);
    };

    const unsubSaldos = subscribeLubricantesSaldosDb(
      (rows) => {
        setAllSaldos(rows);
        loadedSaldos = true;
        markDone();
      },
      (err) => {
        loadedSaldos = true;
        markDone();
        onNotify(
          'Error cargando saldos de lubricantes',
          formatReadableFirebaseError(err, 'No se pudieron leer los saldos iniciales.'),
          'error'
        );
      }
    );

    const unsubMovs = subscribeLubricantesMovimientosDb(
      (rows) => {
        setAllMovimientos(rows);
        loadedMovs = true;
        markDone();
      },
      (err) => {
        loadedMovs = true;
        markDone();
        onNotify(
          'Error cargando movimientos de lubricantes',
          formatReadableFirebaseError(err, 'No se pudieron leer las entradas y salidas.'),
          'error'
        );
      }
    );

    const unsubConc = subscribeLubricantesConciliacionesDb(
      (rows) => setAllConciliaciones(rows),
      (err) =>
        onNotify(
          'Error cargando conciliaciones',
          formatReadableFirebaseError(err, 'No se pudieron leer las aprobaciones del período.'),
          'error'
        )
    );

    return () => {
      unsubSaldos();
      unsubMovs();
      unsubConc();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), now.getFullYear() - 1, selectedYear]);
    allSaldos.forEach((s) => years.add(s.year));
    allMovimientos.forEach((m) => years.add(m.year));
    return Array.from(years).sort((a, b) => b - a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSaldos, allMovimientos, selectedYear]);

  const computed = useMemo(
    () => computeLubricantesPeriod(allSaldos, allMovimientos, selectedYear, selectedMonth),
    [allSaldos, allMovimientos, selectedYear, selectedMonth]
  );

  const prevPeriod = useMemo(
    () => getPreviousPeriod(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const prevComputed = useMemo(
    () => computeLubricantesPeriod(allSaldos, allMovimientos, prevPeriod.year, prevPeriod.month),
    [allSaldos, allMovimientos, prevPeriod.year, prevPeriod.month]
  );

  const canCarryFromPrev =
    computed.saldosIniciales.length === 0 &&
    prevComputed.saldosFinales.some((r) => r.finalCantidad > 0);

  const periodKey = buildLubricantePeriodKey(selectedYear, selectedMonth);
  const savedConciliacion = useMemo(
    () => allConciliaciones.find((c) => c.id === periodKey) ?? null,
    [allConciliaciones, periodKey]
  );

  // Estado local del formulario de conciliación (se guarda solo al pulsar "Guardar conciliación")
  const [concObservaciones, setConcObservaciones] = useState('');
  const [concFirmantes, setConcFirmantes] = useState<LubricanteFirmante[]>(() =>
    DEFAULT_LUBRICANTE_FIRMANTES.map((f) => ({ ...f }))
  );
  const [savingConc, setSavingConc] = useState(false);

  useEffect(() => {
    if (savedConciliacion) {
      setConcObservaciones(savedConciliacion.observaciones);
      setConcFirmantes(
        savedConciliacion.firmantes.length > 0
          ? savedConciliacion.firmantes.map((f) => ({ ...f }))
          : DEFAULT_LUBRICANTE_FIRMANTES.map((f) => ({ ...f }))
      );
    } else {
      setConcObservaciones('');
      setConcFirmantes(DEFAULT_LUBRICANTE_FIRMANTES.map((f) => ({ ...f })));
    }
  }, [savedConciliacion, periodKey]);

  // Modales
  const [saldoModal, setSaldoModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: LubricanteSaldoInicialRecord | null;
  }>({ open: false, mode: 'create', record: null });

  const [movModal, setMovModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    tipo: LubricanteMovimientoTipo;
    defaultCategoria: LubricanteCategoria;
    record: LubricanteMovimientoRecord | null;
  }>({
    open: false,
    mode: 'create',
    tipo: 'Entrada',
    defaultCategoria: 'ACEITE MOTOR',
    record: null,
  });

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'saldo'; record: LubricanteSaldoInicialRecord }
    | { kind: 'mov'; record: LubricanteMovimientoRecord }
    | null
  >(null);

  const [carryingPrev, setCarryingPrev] = useState(false);
  const [seedConfirmOpen, setSeedConfirmOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const monthLabel = getMonthLabelEs(selectedMonth);
  const prevMonthLabel = getMonthLabelEs(prevPeriod.month);

  const handleConfirmLoadSeed = async () => {
    if (readOnly) return;
    setSeeding(true);
    try {
      const { saldos, movimientos } = buildLubricantesSeedRecords(selectedYear, currentUserLabel);
      await upsertLubricantesSeedBatchDb(saldos, movimientos);
      setSeedConfirmOpen(false);
      onNotify(
        'Datos semilla cargados',
        `Se guardaron ${saldos.length} saldos iniciales y ${movimientos.length} movimientos (enero–noviembre ${selectedYear}).`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al cargar datos semilla',
        formatReadableFirebaseError(err, 'No se pudieron guardar los datos semilla en Firestore.'),
        'error'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveSaldo = async (record: LubricanteSaldoInicialRecord) => {
    if (readOnly) return;
    try {
      await upsertLubricanteSaldoInicialDb(record);
      setSaldoModal({ open: false, mode: 'create', record: null });
      onNotify(
        saldoModal.mode === 'edit' ? 'Saldo inicial actualizado' : 'Producto agregado',
        `${record.codigo} · ${record.descripcion} guardado en ${monthLabel} ${selectedYear}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar saldo inicial',
        formatReadableFirebaseError(err, 'No se pudo guardar el renglón.'),
        'error'
      );
    }
  };

  const handleSaveMovimiento = async (record: LubricanteMovimientoRecord) => {
    if (readOnly) return;
    try {
      await upsertLubricanteMovimientoDb(record);
      setMovModal((prev) => ({ ...prev, open: false, record: null }));
      onNotify(
        movModal.mode === 'edit'
          ? `${record.tipo} actualizada`
          : `${record.tipo} registrada`,
        `${record.codigo} (${formatNumber(record.cantidad)} ${record.um} · ${formatMoney(record.importe)}) guardada.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar movimiento',
        formatReadableFirebaseError(err, 'No se pudo registrar el movimiento.'),
        'error'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (readOnly || !deleteTarget) return;
    try {
      if (deleteTarget.kind === 'saldo') {
        await deleteLubricanteSaldoInicialDb(deleteTarget.record.id);
        onNotify('Renglón eliminado', 'Se actualizó el saldo inicial y el saldo final.', 'info');
      } else {
        await deleteLubricanteMovimientoDb(deleteTarget.record.id);
        onNotify(
          `${deleteTarget.record.tipo} eliminada`,
          'El inventario final se recalculó automáticamente.',
          'info'
        );
      }
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        'Error al eliminar',
        formatReadableFirebaseError(err, 'No se pudo eliminar el registro.'),
        'error'
      );
    }
  };

  const handleCarryFromPrev = async () => {
    if (readOnly || !canCarryFromPrev) return;
    setCarryingPrev(true);
    try {
      const carryItems = prevComputed.saldosFinales.filter((r) => r.finalCantidad > 0);
      const nowIso = new Date().toISOString();
      const monthStr = String(selectedMonth).padStart(2, '0');
      const payloads: LubricanteSaldoInicialRecord[] = carryItems.map((r, idx) => ({
        id: `lub_si_${selectedYear}_${monthStr}_${Date.now()}_${idx}`,
        year: selectedYear,
        month: selectedMonth,
        codigo: r.codigo,
        descripcion: r.descripcion,
        categoria: r.categoria,
        um: r.um,
        ubicacion: r.ubicacion,
        cantidad: r.finalCantidad,
        precio: r.finalPrecio,
        importe: Math.max(0, r.finalImporte),
        cuentaContable: r.cuentaContable,
        observaciones: `Arrastre desde saldo final de ${prevMonthLabel} ${prevPeriod.year}`,
        updatedAt: nowIso,
        updatedBy: currentUserLabel,
      }));
      await upsertLubricanteSaldosBatchDb(payloads);
      onNotify(
        'Saldo inicial arrastrado',
        `Se copiaron ${payloads.length} renglones desde el saldo final de ${prevMonthLabel} ${prevPeriod.year}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al arrastrar saldos',
        formatReadableFirebaseError(err, 'No se pudieron copiar los saldos del mes anterior.'),
        'error'
      );
    } finally {
      setCarryingPrev(false);
    }
  };

  const handleSaveConciliacion = async () => {
    if (readOnly) return;
    setSavingConc(true);
    try {
      await upsertLubricanteConciliacionDb({
        id: periodKey,
        year: selectedYear,
        month: selectedMonth,
        observaciones: concObservaciones,
        firmantes: concFirmantes.filter((f) => f.cargo.trim() || f.nombre.trim()),
        updatedAt: new Date().toISOString(),
        updatedBy: currentUserLabel,
      });
      onNotify(
        'Conciliación guardada',
        `Aprobaciones y notas de ${monthLabel} ${selectedYear} guardadas correctamente.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar conciliación',
        formatReadableFirebaseError(err, 'No se pudo guardar la conciliación.'),
        'error'
      );
    } finally {
      setSavingConc(false);
    }
  };

  const showInicial = activeSection === 'todo' || activeSection === 'inicial';
  const showEntradas = activeSection === 'todo' || activeSection === 'entradas';
  const showSalidas = activeSection === 'todo' || activeSection === 'salidas';
  const showFinal = activeSection === 'todo' || activeSection === 'final';

  return (
    <div className="space-y-4">
      {/* Barra superior de período y exportaciones */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B4F8A]">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            <span>Gestión y Conciliación de Lubricantes</span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="lub-mes" className="text-xs font-medium text-slate-600">
              Mes:
            </label>
            <select
              id="lub-mes"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {LUBRICANTE_MONTHS.map((m) => (
                <option key={m.value} value={m.num}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="lub-anio" className="text-xs font-medium text-slate-600">
              Año:
            </label>
            <select
              id="lub-anio"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={() => setSeedConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-[#EAF3FC] px-3 py-1.5 text-xs font-medium text-[#0B4F8A] hover:bg-blue-100"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cargar datos semilla</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              exportLubricantesCsv({
                year: selectedYear,
                month: selectedMonth,
                computed,
                conciliacion: savedConciliacion,
              });
              onNotify(
                'Excel (CSV) exportado',
                `Se descargó la conciliación de lubricantes de ${monthLabel} ${selectedYear}.`,
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportLubricantesPdf({
                year: selectedYear,
                month: selectedMonth,
                computed,
                conciliacion: savedConciliacion,
              });
              onNotify(
                'PDF generado',
                `Se descargó el informe PDF de lubricantes de ${monthLabel} ${selectedYear}.`,
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Área imprimible */}
      <div className="print-area space-y-4">
        {/* Encabezado oficial (solo visible al imprimir) */}
        <div className="hidden border-b border-slate-300 pb-2 print:block">
          <p className="text-[11px] font-semibold text-slate-600">
            Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Gestión y Conciliación de Lubricantes — {monthLabel} {selectedYear}
          </h2>
        </div>

        {/* KPIs Dashboard del mes */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Saldo inicial"
            value={formatMoney(computed.totales.inicialImporte)}
            meta={`${formatNumber(computed.totales.inicialCantidad)} unid. · ${computed.saldosIniciales.length} renglón(es)`}
            icon={Package}
            compact
          />
          <KpiCard
            title="Entradas (compras)"
            value={formatMoney(computed.totales.entradasImporte)}
            meta={`+${formatNumber(computed.totales.entradasCantidad)} unid. · ${computed.entradas.length} registro(s)`}
            icon={ArrowDownCircle}
            compact
          />
          <KpiCard
            title="Salidas (consumo)"
            value={formatMoney(computed.totales.salidasImporte)}
            meta={`−${formatNumber(computed.totales.salidasCantidad)} unid. · ${computed.salidas.length} registro(s)`}
            icon={ArrowUpCircle}
            compact
          />
          <KpiCard
            title="Saldo final"
            value={formatMoney(computed.totales.finalImporte)}
            meta={`${formatNumber(computed.totales.finalCantidad)} unid. · ${computed.saldosFinales.length} renglón(es)`}
            icon={Scale}
            compact
          />
        </div>

        {/* Avisos inteligentes: arrastre mensual y saldos negativos */}
        {canCarryFromPrev && !readOnly && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
            <div className="flex items-center gap-2">
              <Copy className="h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
              <span>
                Este mes aún no tiene saldo inicial registrado, pero{' '}
                <strong>
                  {prevMonthLabel} {prevPeriod.year}
                </strong>{' '}
                cerró con{' '}
                <strong>
                  {prevComputed.saldosFinales.filter((r) => r.finalCantidad > 0).length} producto(s)
                </strong>{' '}
                en existencia.
              </span>
            </div>
            <button
              type="button"
              onClick={handleCarryFromPrev}
              disabled={carryingPrev}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B4F8A] disabled:opacity-50"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{carryingPrev ? 'Copiando...' : 'Traer saldo final del mes anterior'}</span>
            </button>
          </div>
        )}

        {computed.negativeCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <span>
              Atención: hay <strong>{computed.negativeCount}</strong> producto(s) con saldo final negativo en{' '}
              {monthLabel} {selectedYear}. Revisa las entradas o salidas antes de cerrar la conciliación.
            </span>
          </div>
        )}

        {/* Navegador de secciones */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {SECTION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeSection === tab.id
                    ? 'bg-[#EAF3FC] font-semibold text-[#0B4F8A]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="hidden items-center gap-1.5 font-mono text-[11px] text-slate-500 sm:flex">
            <span>Inicial</span>
            <span>+</span>
            <span className="text-emerald-700">Entradas</span>
            <span>−</span>
            <span className="text-amber-700">Salidas</span>
            <span>=</span>
            <span className="font-semibold text-slate-900">Final</span>
          </div>
        </div>

        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Cargando inventario y conciliación de lubricantes...
          </div>
        )}

        {/* ======================================================
            1. SALDO INICIAL
           ====================================================== */}
        {!loading && showInicial && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#0B4F8A]">
                  1. Saldo Inicial — {monthLabel} {selectedYear}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Existencias al inicio del mes por código, ubicación y cuenta contable
                </p>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setSaldoModal({ open: true, mode: 'create', record: null })}
                  className="no-print inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B4F8A]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar saldo inicial</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Código</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Descripción</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Categoría</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">UM</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Ubicación</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Cantidad</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Precio ($)</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Importe ($)</th>
                    <th className={`px-3 py-2.5 text-center align-middle ${!readOnly ? 'border-r border-slate-200' : ''}`}>
                      Cuenta Contable
                    </th>
                    {!readOnly && (
                      <th className="no-print px-2 py-2.5 text-center align-middle">Acciones</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computed.saldosIniciales.length === 0 ? (
                    <tr>
                      <td
                        colSpan={readOnly ? 9 : 10}
                        className="px-4 py-6 text-center align-middle text-xs text-slate-500"
                      >
                        No hay renglones de saldo inicial registrados en {monthLabel} {selectedYear}.
                      </td>
                    </tr>
                  ) : (
                    computed.saldosIniciales.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-semibold text-slate-900">
                          {row.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-800">
                          {row.descripcion}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-2 text-center align-middle">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${CATEGORY_STYLES[row.categoria].badge}`}
                          >
                            {row.categoria}
                          </span>
                        </td>
                        <td className="border-r border-slate-100 px-2 py-2 text-center align-middle font-medium text-slate-700">
                          {row.um}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-600">
                          {row.ubicacion || '—'}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-slate-800">
                          {formatNumber(row.cantidad)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-slate-600">
                          {formatNumber(row.precio)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                          {formatNumber(row.importe)}
                        </td>
                        <td
                          className={`px-3 py-2 text-center align-middle font-mono text-slate-700 ${
                            !readOnly ? 'border-r border-slate-100' : ''
                          }`}
                        >
                          {row.cuentaContable || '—'}
                        </td>
                        {!readOnly && (
                          <td className="no-print px-2 py-2 text-center align-middle">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                title="Editar"
                                onClick={() =>
                                  setSaldoModal({ open: true, mode: 'edit', record: row })
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0B5CAD]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                onClick={() => setDeleteTarget({ kind: 'saldo', record: row })}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                    <td
                      colSpan={5}
                      className="border-r border-slate-200 px-3 py-2.5 text-center align-middle text-[11px]"
                    >
                      TOTAL SALDO INICIAL
                    </td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                      {formatNumber(computed.totales.inicialCantidad)}
                    </td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle text-slate-400">
                      —
                    </td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-[#0B4F8A]">
                      {formatMoney(computed.totales.inicialImporte)}
                    </td>
                    <td colSpan={readOnly ? 1 : 2} className="px-3 py-2.5 text-center align-middle text-slate-400">
                      —
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {/* ======================================================
            2. ENTRADAS (COMPRAS)
           ====================================================== */}
        {!loading && showEntradas && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-emerald-50/70 px-4 py-3">
              <div>
                <h2 className="font-display text-sm font-bold text-emerald-900">
                  2. Entradas (Compras) — {monthLabel} {selectedYear}
                </h2>
                <p className="text-[11px] text-emerald-800/80">
                  Ingresos de stock registrados en el período con número de factura o recepción
                </p>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() =>
                    setMovModal({
                      open: true,
                      mode: 'create',
                      tipo: 'Entrada',
                      defaultCategoria: 'ACEITE MOTOR',
                      record: null,
                    })
                  }
                  className="no-print inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Registrar entrada</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Fecha</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Doc. / Factura</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Código</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Descripción</th>
                    <th className="border-r border-slate-200 px-2 py-2.5 text-center align-middle">UM</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Ubicación</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Cantidad</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Precio ($)</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Importe ($)</th>
                    <th className="border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">Cuenta</th>
                    <th className={`px-2.5 py-2.5 text-center align-middle ${!readOnly ? 'border-r border-slate-200' : ''}`}>
                      Proveedor
                    </th>
                    {!readOnly && (
                      <th className="no-print px-2 py-2.5 text-center align-middle">Acciones</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computed.entradas.length === 0 ? (
                    <tr>
                      <td
                        colSpan={readOnly ? 11 : 12}
                        className="px-4 py-6 text-center align-middle text-xs text-slate-500"
                      >
                        Sin entradas registradas en {monthLabel} {selectedYear}.
                      </td>
                    </tr>
                  ) : (
                    computed.entradas.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono text-slate-700 whitespace-nowrap">
                          {row.fecha}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-medium text-slate-800">
                          {row.documento || '—'}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold text-slate-900">
                          {row.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-800">
                          {row.descripcion}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-2 text-center align-middle font-medium text-slate-700">
                          {row.um}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle text-slate-600">
                          {row.ubicacion || '—'}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold tabular-nums text-emerald-700">
                          +{formatNumber(row.cantidad)}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono tabular-nums text-slate-600">
                          {formatNumber(row.precio)}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold tabular-nums text-emerald-800">
                          {formatNumber(row.importe)}
                        </td>
                        <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono text-slate-700">
                          {row.cuentaContable || '—'}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-center align-middle text-slate-600 ${
                            !readOnly ? 'border-r border-slate-100' : ''
                          }`}
                        >
                          {row.contraparte || '—'}
                        </td>
                        {!readOnly && (
                          <td className="no-print px-2 py-2 text-center align-middle">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                title="Editar"
                                onClick={() =>
                                  setMovModal({
                                    open: true,
                                    mode: 'edit',
                                    tipo: 'Entrada',
                                    defaultCategoria: row.categoria,
                                    record: row,
                                  })
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-700"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                onClick={() => setDeleteTarget({ kind: 'mov', record: row })}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-emerald-200 bg-emerald-50/60 font-bold text-emerald-950">
                    <td
                      colSpan={6}
                      className="border-r border-emerald-200 px-3 py-2.5 text-center align-middle text-[11px]"
                    >
                      TOTAL ENTRADAS DEL MES
                    </td>
                    <td className="border-r border-emerald-200 px-2.5 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-800">
                      +{formatNumber(computed.totales.entradasCantidad)}
                    </td>
                    <td className="border-r border-emerald-200 px-2.5 py-2.5 text-center align-middle text-slate-400">
                      —
                    </td>
                    <td className="border-r border-emerald-200 px-2.5 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-800">
                      {formatMoney(computed.totales.entradasImporte)}
                    </td>
                    <td colSpan={readOnly ? 2 : 3} className="px-3 py-2.5 text-center align-middle text-slate-400">
                      —
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {/* ======================================================
            3. SALIDAS (CONSUMO) AGRUPADAS POR CATEGORÍA
           ====================================================== */}
        {!loading && showSalidas && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-amber-50/70 px-4 py-3">
              <div>
                <h2 className="font-display text-sm font-bold text-amber-900">
                  3. Salidas (Consumo) por Categoría — {monthLabel} {selectedYear}
                </h2>
                <p className="text-[11px] text-amber-800/80">
                  Agrupadas en GRASAS, ACEITE MOTOR y ACEITE CAJA con subtotales automáticos
                </p>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() =>
                    setMovModal({
                      open: true,
                      mode: 'create',
                      tipo: 'Salida',
                      defaultCategoria: 'ACEITE MOTOR',
                      record: null,
                    })
                  }
                  className="no-print inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Registrar salida</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200">
              {computed.salidasPorCategoria.map((group) => {
                const st = CATEGORY_STYLES[group.categoria];
                return (
                  <div key={group.categoria}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 ${st.headerBg}`}>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold tracking-wide ${st.headerText}`}>
                          {group.categoria}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">
                          ({group.movimientos.length} {group.movimientos.length === 1 ? 'salida' : 'salidas'})
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-800">
                          Subtotal: {formatNumber(group.totalCantidad)} unid. ·{' '}
                          {formatMoney(group.totalImporte)}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setMovModal({
                                open: true,
                                mode: 'create',
                                tipo: 'Salida',
                                defaultCategoria: group.categoria,
                                record: null,
                              })
                            }
                            className="no-print inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>Agregar</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {group.movimientos.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-center text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold text-slate-600">
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Fecha</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Vale / Doc.</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Código</th>
                              <th className="border-r border-slate-200 px-3 py-2 text-center align-middle">Descripción</th>
                              <th className="border-r border-slate-200 px-2 py-2 text-center align-middle">UM</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Ubicación</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Cantidad</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Precio ($)</th>
                              <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Importe ($)</th>
                              <th className={`px-2.5 py-2 text-center align-middle ${!readOnly ? 'border-r border-slate-200' : ''}`}>
                                Destino / Equipo
                              </th>
                              {!readOnly && (
                                <th className="no-print px-2 py-2 text-center align-middle">Acciones</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.movimientos.map((row) => (
                              <tr key={row.id} className="hover:bg-slate-50">
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono text-slate-700 whitespace-nowrap">
                                  {row.fecha}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-medium text-slate-800">
                                  {row.documento || '—'}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold text-slate-900">
                                  {row.codigo}
                                </td>
                                <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-800">
                                  {row.descripcion}
                                </td>
                                <td className="border-r border-slate-100 px-2 py-2 text-center align-middle font-medium text-slate-700">
                                  {row.um}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle text-slate-600">
                                  {row.ubicacion || '—'}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold tabular-nums text-amber-700">
                                  −{formatNumber(row.cantidad)}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono tabular-nums text-slate-600">
                                  {formatNumber(row.precio)}
                                </td>
                                <td className="border-r border-slate-100 px-2.5 py-2 text-center align-middle font-mono font-semibold tabular-nums text-amber-800">
                                  {formatNumber(row.importe)}
                                </td>
                                <td
                                  className={`px-2.5 py-2 text-center align-middle text-slate-600 ${
                                    !readOnly ? 'border-r border-slate-100' : ''
                                  }`}
                                >
                                  {row.contraparte || '—'}
                                </td>
                                {!readOnly && (
                                  <td className="no-print px-2 py-2 text-center align-middle">
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        title="Editar"
                                        onClick={() =>
                                          setMovModal({
                                            open: true,
                                            mode: 'edit',
                                            tipo: 'Salida',
                                            defaultCategoria: row.categoria,
                                            record: row,
                                          })
                                        }
                                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-amber-700"
                                      >
                                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Eliminar"
                                        onClick={() => setDeleteTarget({ kind: 'mov', record: row })}
                                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className={`border-t border-slate-200 font-semibold text-slate-800 ${st.subtotalBg}`}>
                              <td colSpan={6} className="border-r border-slate-200 px-3 py-2 text-center align-middle text-[11px]">
                                SUBTOTAL {group.categoria}
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2 text-center align-middle font-mono tabular-nums">
                                −{formatNumber(group.totalCantidad)}
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2 text-center align-middle text-slate-400">
                                —
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2 text-center align-middle font-mono tabular-nums">
                                {formatMoney(group.totalImporte)}
                              </td>
                              <td colSpan={readOnly ? 1 : 2} className="px-3 py-2 text-center align-middle text-slate-400">
                                —
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Total general de salidas */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100/70 px-4 py-2.5 text-xs font-bold text-amber-950">
                <span>TOTAL GENERAL DE SALIDAS DEL MES</span>
                <span className="font-mono tabular-nums">
                  −{formatNumber(computed.totales.salidasCantidad)} unid. ·{' '}
                  {formatMoney(computed.totales.salidasImporte)}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* ======================================================
            4. SALDO FINAL (CÁLCULO AUTOMÁTICO EN TIEMPO REAL)
           ====================================================== */}
        {!loading && showFinal && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
              <div>
                <h2 className="font-display text-sm font-bold">
                  4. Saldo Final — {monthLabel} {selectedYear}
                </h2>
                <p className="text-[11px] text-slate-300">
                  Cálculo automático en tiempo real: Saldo Inicial + Entradas − Salidas
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{computed.saldosFinales.length} renglón(es)</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Código</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Descripción</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">UM</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Ubicación</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Cantidad</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Precio ($)</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Importe ($)</th>
                    <th className="px-3 py-2.5 text-center align-middle">Cuenta Contable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computed.saldosFinales.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center align-middle text-xs text-slate-500">
                        Sin datos para calcular el saldo final en {monthLabel} {selectedYear}.
                      </td>
                    </tr>
                  ) : (
                    computed.saldosFinales.map((row) => (
                      <tr
                        key={row.key}
                        title={`Cálculo: Inicial ${formatNumber(row.inicialCantidad)} + Entradas ${formatNumber(row.entradasCantidad)} − Salidas ${formatNumber(row.salidasCantidad)} = ${formatNumber(row.finalCantidad)} ${row.um}`}
                        className={row.hasNegativeBalance ? 'bg-red-50/70' : 'hover:bg-slate-50'}
                      >
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-semibold text-slate-900">
                          {row.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-800">
                          {row.descripcion}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-2 text-center align-middle font-medium text-slate-700">
                          {row.um}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-600">
                          {row.ubicacion || '—'}
                        </td>
                        <td
                          className={`border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-bold tabular-nums ${
                            row.hasNegativeBalance ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          {formatNumber(row.finalCantidad)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-slate-600">
                          {formatNumber(row.finalPrecio)}
                        </td>
                        <td
                          className={`border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-bold tabular-nums ${
                            row.hasNegativeBalance ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          {formatNumber(row.finalImporte)}
                        </td>
                        <td className="px-3 py-2 text-center align-middle font-mono text-slate-700">
                          {row.cuentaContable || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                    <td colSpan={4} className="border-r border-slate-300 px-3 py-2.5 text-center align-middle text-[11px]">
                      TOTAL SALDO FINAL
                    </td>
                    <td className="border-r border-slate-300 px-3 py-2.5 text-center align-middle font-mono tabular-nums">
                      {formatNumber(computed.totales.finalCantidad)}
                    </td>
                    <td className="border-r border-slate-300 px-3 py-2.5 text-center align-middle text-slate-400">
                      —
                    </td>
                    <td className="border-r border-slate-300 px-3 py-2.5 text-center align-middle font-mono tabular-nums text-[#0B4F8A]">
                      {formatMoney(computed.totales.finalImporte)}
                    </td>
                    <td className="px-3 py-2.5 text-center align-middle text-slate-400">—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {/* ======================================================
            RESUMEN MENSUAL POR CATEGORÍA (200 / 220 / 235 / TOTAL)
           ====================================================== */}
        {!loading && (activeSection === 'todo' || activeSection === 'final') && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-[#EAF3FC] px-4 py-3">
              <h2 className="font-display text-sm font-bold text-[#0B4F8A]">
                Resumen Mensual por Categoría — {monthLabel} {selectedYear}
              </h2>
              <p className="text-[11px] text-slate-600">
                Consolidado por código de producto (200 GRASAS · 220 ACEITE MOTOR · 235 ACEITE CAJA)
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Código</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Categoría</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Saldo Inicial</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Entradas</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Resumen (Disponible)</th>
                    <th className="border-r border-slate-200 px-3 py-2.5 text-center align-middle">Consumo (Salidas)</th>
                    <th className="px-3 py-2.5 text-center align-middle">Saldo Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computed.resumenMensualCategorias.map((row) => {
                    const isTotal = row.categoria === 'TOTAL';
                    return (
                      <tr
                        key={row.codigo}
                        className={isTotal ? 'border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900' : 'hover:bg-slate-50'}
                      >
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono font-semibold text-slate-900">
                          {row.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle text-slate-800">
                          {row.categoria}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-slate-700">
                          {formatNumber(row.saldoInicial)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-emerald-700">
                          {formatNumber(row.entradas)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-[#0B4F8A]">
                          {formatNumber(row.disponible)}
                        </td>
                        <td className="border-r border-slate-100 px-3 py-2 text-center align-middle font-mono tabular-nums text-amber-700">
                          {formatNumber(row.consumo)}
                        </td>
                        <td className="px-3 py-2 text-center align-middle font-mono font-bold tabular-nums text-slate-900">
                          {formatNumber(row.saldoFinal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ======================================================
            5. SECCIÓN DE CONCILIACIÓN Y APROBACIONES
           ====================================================== */}
        {!loading && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#0B4F8A]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    5. Conciliación y Aprobaciones — {monthLabel} {selectedYear}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Nombres, cargos de aprobación y observaciones de cierre mensual
                  </p>
                </div>
              </div>
              {!readOnly && (
                <div className="no-print flex items-center gap-2">
                  {concFirmantes.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConcFirmantes((prev) => [...prev, { cargo: '', nombre: '' }])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Agregar firma</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveConciliacion}
                    disabled={savingConc}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B4F8A] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingConc ? 'Guardando...' : 'Guardar conciliación'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-4 p-4">
              <div>
                <label
                  htmlFor="lub-conc-obs"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Observaciones de conciliación
                </label>
                {readOnly ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {concObservaciones || 'Sin observaciones registradas.'}
                  </p>
                ) : (
                  <textarea
                    id="lub-conc-obs"
                    rows={2}
                    maxLength={500}
                    value={concObservaciones}
                    onChange={(e) => setConcObservaciones(e.target.value)}
                    placeholder="Notas de cuadre contable, diferencias aclaradas o referencias de acta..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none print:border-0 print:bg-transparent print:px-0"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {concFirmantes.map((firmante, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 print:border-slate-300 print:bg-white"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#0B4F8A]">
                        Aprobación {idx + 1}
                      </span>
                      {!readOnly && concFirmantes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setConcFirmantes((prev) => prev.filter((_, i) => i !== idx))
                          }
                          title="Quitar firmante"
                          className="no-print rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`lub-cargo-${idx}`}
                          className="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Cargo
                        </label>
                        {readOnly ? (
                          <p className="text-xs font-medium text-slate-800">
                            {firmante.cargo || '—'}
                          </p>
                        ) : (
                          <input
                            id={`lub-cargo-${idx}`}
                            type="text"
                            maxLength={120}
                            value={firmante.cargo}
                            onChange={(e) =>
                              setConcFirmantes((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, cargo: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ej. Esp. Principal Economía"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none print:border-0 print:px-0"
                          />
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor={`lub-nombre-${idx}`}
                          className="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Nombre y apellidos
                        </label>
                        {readOnly ? (
                          <p className="text-xs font-semibold text-slate-900">
                            {firmante.nombre || '—'}
                          </p>
                        ) : (
                          <input
                            id={`lub-nombre-${idx}`}
                            type="text"
                            maxLength={150}
                            value={firmante.nombre}
                            onChange={(e) =>
                              setConcFirmantes((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, nombre: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Nombre del responsable"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none print:border-0 print:px-0"
                          />
                        )}
                      </div>
                    </div>
                    <div className="mt-5 border-t border-dashed border-slate-300 pt-1 text-center text-[10px] text-slate-400">
                      Firma
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Modales */}
      <SaldoInicialModal
        open={saldoModal.open}
        mode={saldoModal.mode}
        year={selectedYear}
        month={selectedMonth}
        currentUserLabel={currentUserLabel}
        initialRecord={saldoModal.record}
        onClose={() => setSaldoModal({ open: false, mode: 'create', record: null })}
        onSave={handleSaveSaldo}
      />

      <MovimientoLubricanteModal
        open={movModal.open}
        mode={movModal.mode}
        tipo={movModal.tipo}
        defaultCategoria={movModal.defaultCategoria}
        year={selectedYear}
        month={selectedMonth}
        currentUserLabel={currentUserLabel}
        initialRecord={movModal.record}
        productosDisponibles={computed.productosDisponibles}
        onClose={() => setMovModal((prev) => ({ ...prev, open: false, record: null }))}
        onSave={handleSaveMovimiento}
      />

      <Modal
        open={deleteTarget !== null}
        title={
          deleteTarget?.kind === 'saldo'
            ? 'Eliminar renglón de saldo inicial'
            : `Eliminar ${deleteTarget?.record.tipo.toLowerCase() ?? 'movimiento'}`
        }
        subtitle="El saldo final se recalculará automáticamente"
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              Eliminar
            </button>
          </>
        }
      >
        {deleteTarget && (
          <p className="text-xs leading-relaxed text-slate-700">
            ¿Confirmas eliminar{' '}
            <strong className="font-mono text-slate-900">{deleteTarget.record.codigo}</strong> —{' '}
            {deleteTarget.record.descripcion} (
            {formatNumber(deleteTarget.record.cantidad)} {deleteTarget.record.um} ·{' '}
            {formatMoney(deleteTarget.record.importe)})?
          </p>
        )}
      </Modal>
      <Modal
        open={seedConfirmOpen}
        title={`Cargar datos semilla (${selectedYear})`}
        subtitle="Enero a noviembre · Carga segura sin duplicados"
        onClose={() => !seeding && setSeedConfirmOpen(false)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              disabled={seeding}
              onClick={() => setSeedConfirmOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={handleConfirmLoadSeed}
              className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B4F8A] disabled:opacity-50"
            >
              {seeding ? 'Cargando...' : 'Cargar datos en Firestore'}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-700">
          Se cargarán los registros base de <strong>enero a noviembre de {selectedYear}</strong>{' '}
          (saldos iniciales, entradas de mayo y julio, y consumos mensuales exactos para cuadrar{' '}
          <strong>Saldo Final = Saldo Inicial + Entradas − Salidas</strong>). Si ya fueron cargados
          antes para este año, se actualizarán los mismos registros sin duplicarlos.
        </p>
      </Modal>
    </div>
  );
}
