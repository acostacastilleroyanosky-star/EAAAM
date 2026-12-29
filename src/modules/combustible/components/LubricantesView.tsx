import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { buildLubricantesSeedRecords } from '../../../data/lubricantesSeedData';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import {
  buildLubricanteLineKey,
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
  LUBRICANTE_CATEGORIAS,
  LUBRICANTE_MONTHS,
  type LubricanteCategoria,
  type LubricanteConciliacionRecord,
  type LubricanteFirmante,
  type LubricanteMovimientoRecord,
  type LubricanteMovimientoTipo,
  type LubricanteSaldoInicialRecord,
} from '../../../types/lubricantes';
import { formatNumber } from '../../../utils/numberFormat';
import {
  computeLubricantesPeriod,
  exportLubricantesCsv,
  exportLubricantesPdf,
  getMonthLabelEs,
  getPreviousPeriod,
  round2Lub,
  round4Lub,
} from './lubricantesCalculations';
import { MovimientoLubricanteModal, SaldoInicialModal } from './LubricantesModals';

const CATEGORY_CODE_MAP: Record<LubricanteCategoria, string> = {
  GRASAS: '200',
  'ACEITE MOTOR': '220',
  'ACEITE CAJA': '235',
};

interface MatrixRow {
  key: string;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cuentaContable: string;
  inicialCantidad: number;
  inicialPrecio: number;
  inicialImporte: number;
  entradasCantidad: number;
  entradasImporte: number;
  salidasCantidad: number;
  salidasImporte: number;
  finalCantidad: number;
  finalPrecio: number;
  finalImporte: number;
  hasNegativeBalance: boolean;
  saldoRecords: LubricanteSaldoInicialRecord[];
  entradaRecords: LubricanteMovimientoRecord[];
  salidaRecords: LubricanteMovimientoRecord[];
}

interface LubricantesViewProps {
  readOnly?: boolean;
  currentUserLabel?: string;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

function fmtCell(val: number, hideZero = false): string {
  if (hideZero && Math.abs(val) < 0.0001) return '—';
  return formatNumber(val);
}

export function LubricantesView({
  readOnly = false,
  currentUserLabel = 'Usuario EAAAM',
  onNotify,
}: LubricantesViewProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [showMovementsDetail, setShowMovementsDetail] = useState(false);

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

  // Construir filas unificadas tipo hoja Modelo 5073 (Inicial + Entradas - Salidas = Final)
  const matrixGroups = useMemo(() => {
    const rowsByKey = new Map<string, MatrixRow>();

    const ensureRow = (base: {
      codigo: string;
      descripcion: string;
      categoria: LubricanteCategoria;
      um: string;
      ubicacion: string;
      cuentaContable: string;
    }): MatrixRow => {
      const key = buildLubricanteLineKey(base.codigo, base.ubicacion);
      const found = rowsByKey.get(key);
      if (found) {
        if (!found.descripcion && base.descripcion) found.descripcion = base.descripcion;
        if (!found.cuentaContable && base.cuentaContable) found.cuentaContable = base.cuentaContable;
        return found;
      }
      const created: MatrixRow = {
        key,
        codigo: base.codigo,
        descripcion: base.descripcion,
        categoria: base.categoria,
        um: base.um || 'LTS',
        ubicacion: base.ubicacion,
        cuentaContable: base.cuentaContable,
        inicialCantidad: 0,
        inicialPrecio: 0,
        inicialImporte: 0,
        entradasCantidad: 0,
        entradasImporte: 0,
        salidasCantidad: 0,
        salidasImporte: 0,
        finalCantidad: 0,
        finalPrecio: 0,
        finalImporte: 0,
        hasNegativeBalance: false,
        saldoRecords: [],
        entradaRecords: [],
        salidaRecords: [],
      };
      rowsByKey.set(key, created);
      return created;
    };

    for (const s of computed.saldosIniciales) {
      const row = ensureRow(s);
      row.saldoRecords.push(s);
      row.inicialCantidad = round2Lub(row.inicialCantidad + s.cantidad);
      row.inicialImporte = round2Lub(row.inicialImporte + s.importe);
      if (s.precio > 0) row.inicialPrecio = s.precio;
    }

    for (const e of computed.entradas) {
      const row = ensureRow(e);
      row.entradaRecords.push(e);
      row.entradasCantidad = round2Lub(row.entradasCantidad + e.cantidad);
      row.entradasImporte = round2Lub(row.entradasImporte + e.importe);
    }

    for (const out of computed.salidas) {
      const row = ensureRow(out);
      row.salidaRecords.push(out);
      row.salidasCantidad = round2Lub(row.salidasCantidad + out.cantidad);
      row.salidasImporte = round2Lub(row.salidasImporte + out.importe);
    }

    const allRows = Array.from(rowsByKey.values()).map((row) => {
      const finalCantidad = round2Lub(row.inicialCantidad + row.entradasCantidad - row.salidasCantidad);
      const rawFinalImporte = round2Lub(row.inicialImporte + row.entradasImporte - row.salidasImporte);
      const finalImporte =
        Math.abs(finalCantidad) < 0.0001 && Math.abs(rawFinalImporte) < 0.05 ? 0 : rawFinalImporte;
      const inicialPrecio =
        row.inicialCantidad > 0
          ? round4Lub(row.inicialImporte / row.inicialCantidad)
          : row.inicialPrecio;
      const finalPrecio =
        finalCantidad > 0
          ? round4Lub(Math.max(0, finalImporte) / finalCantidad)
          : row.inicialPrecio;

      return {
        ...row,
        inicialPrecio,
        finalCantidad,
        finalPrecio,
        finalImporte,
        hasNegativeBalance: finalCantidad < -0.0001 || finalImporte < -0.01,
      };
    });

    return LUBRICANTE_CATEGORIAS.map((categoria) => {
      const rows = allRows
        .filter((r) => r.categoria === categoria)
        .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
      const subtotals = {
        inicialCantidad: round2Lub(rows.reduce((acc, r) => acc + r.inicialCantidad, 0)),
        inicialImporte: round2Lub(rows.reduce((acc, r) => acc + r.inicialImporte, 0)),
        entradasCantidad: round2Lub(rows.reduce((acc, r) => acc + r.entradasCantidad, 0)),
        entradasImporte: round2Lub(rows.reduce((acc, r) => acc + r.entradasImporte, 0)),
        salidasCantidad: round2Lub(rows.reduce((acc, r) => acc + r.salidasCantidad, 0)),
        salidasImporte: round2Lub(rows.reduce((acc, r) => acc + r.salidasImporte, 0)),
        finalCantidad: round2Lub(rows.reduce((acc, r) => acc + r.finalCantidad, 0)),
        finalImporte: round2Lub(rows.reduce((acc, r) => acc + r.finalImporte, 0)),
      };
      return {
        codigo: CATEGORY_CODE_MAP[categoria],
        categoria,
        rows,
        subtotals,
      };
    });
  }, [computed]);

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

  const uniqueAccounts = useMemo(() => {
    const set = new Set<string>();
    computed.saldosFinales.forEach((r) => {
      if (r.cuentaContable.trim()) set.add(r.cuentaContable.trim());
    });
    return Array.from(set).join(', ') || '184100';
  }, [computed.saldosFinales]);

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
        movModal.mode === 'edit' ? `${record.tipo} actualizada` : `${record.tipo} registrada`,
        `${record.codigo} (${formatNumber(record.cantidad)} ${record.um}) guardada.`,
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
        onNotify('Renglón eliminado', 'Se actualizó el modelo mensual.', 'info');
      } else {
        await deleteLubricanteMovimientoDb(deleteTarget.record.id);
        onNotify(`${deleteTarget.record.tipo} eliminada`, 'El saldo final se recalculó.', 'info');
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
        `Se copiaron ${payloads.length} renglones desde ${prevMonthLabel} ${prevPeriod.year}.`,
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
        `Aprobaciones y notas de ${monthLabel} ${selectedYear} guardadas.`,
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

  const totalMovRecords =
    computed.saldosIniciales.length + computed.entradas.length + computed.salidas.length;

  return (
    <div className="space-y-4">
      {/* Barra de período y acciones (mismo estilo que Modelo 5073-09) */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B4F8A]">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            <span>Período del modelo</span>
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
            <>
              <button
                type="button"
                onClick={() => setSaldoModal({ open: true, mode: 'create', record: null })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                <span>Saldo inicial</span>
              </button>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Entrada</span>
              </button>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salida</span>
              </button>
              <button
                type="button"
                onClick={() => setSeedConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-[#EAF3FC] px-3 py-2 text-xs font-medium text-[#0B4F8A] hover:bg-blue-100"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Datos semilla</span>
              </button>
            </>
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
                'CSV exportado',
                `Se descargó la conciliación de lubricantes de ${monthLabel} ${selectedYear}.`,
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>CSV</span>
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Imprimir modelo</span>
          </button>
        </div>
      </div>

      {/* Avisos compactos */}
      {canCarryFromPrev && !readOnly && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-[#EAF3FC]/80 px-4 py-2.5 text-xs text-[#0B4F8A]">
          <span className="inline-flex items-center gap-2">
            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
            Este mes aún no tiene saldo inicial, pero <strong>{prevMonthLabel} {prevPeriod.year}</strong> cerró con existencias.
          </span>
          <button
            type="button"
            disabled={carryingPrev}
            onClick={handleCarryFromPrev}
            className="rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-50"
          >
            {carryingPrev ? 'Copiando...' : `Traer saldo final de ${prevMonthLabel}`}
          </button>
        </div>
      )}

      {computed.negativeCount > 0 && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>
            Hay <strong>{computed.negativeCount}</strong> producto(s) con saldo final negativo en {monthLabel} {selectedYear}.
          </span>
        </div>
      )}

      {/* HOJA OFICIAL IMPRIMIBLE — FORMATO SIMILAR AL MODELO 5073-09 */}
      <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-xs print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="workspace-scroll overflow-x-auto">
          <div className="min-w-[1060px] border border-slate-900 bg-white text-slate-900 print:w-full print:min-w-0">
            {/* Encabezado superior estilo ONEI / 5073 */}
            <div className="grid grid-cols-12 border-b border-slate-900 text-[10px] leading-tight">
              <div className="col-span-2 flex flex-col justify-center border-r border-slate-900 p-2">
                <div className="font-display text-lg font-black tracking-wider text-slate-900">
                  EAAAM
                </div>
                <p className="mt-0.5 text-[7.5px] font-bold uppercase tracking-tight text-slate-700">
                  Aguas Mariel
                </p>
                <p className="text-[8px] font-semibold text-slate-600">República de Cuba</p>
              </div>

              <div className="col-span-4 flex flex-col items-center justify-center border-r border-slate-900 p-2 text-center">
                <p className="text-[10.5px] font-bold uppercase tracking-wide">
                  Gestión y Conciliación de Lubricantes
                </p>
                <p className="mt-0.5 text-[8.5px] font-medium text-slate-600">
                  Balance mensual: Saldo Final = Saldo Inicial + Entradas − Salidas
                </p>
              </div>

              <div className="col-span-3 flex flex-col justify-center border-r border-slate-900 p-2 text-center">
                <p className="text-[8.5px] font-bold uppercase">INFORME MENSUAL</p>
                <div className="mt-1.5 flex items-end justify-center gap-3 text-[9px] font-bold">
                  <div className="flex items-end gap-1">
                    <span>MES:</span>
                    <span className="min-w-[68px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {monthLabel.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-end gap-1">
                    <span>AÑO:</span>
                    <span className="min-w-[38px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {selectedYear}
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-1 flex flex-col items-center justify-center border-r border-slate-900 p-1.5 text-center text-[8.5px]">
                <p className="font-bold uppercase">U.M.:</p>
                <p className="mt-0.5 font-medium">LTS / Kg</p>
                <p className="font-medium">CUP ($)</p>
              </div>

              <div className="col-span-2 flex flex-col items-center justify-center p-2 text-center font-bold">
                <p className="text-[10.5px]">ANEXO LUBRICANTES</p>
                <p className="mt-0.5 text-[9px] font-semibold uppercase text-slate-700">
                  PERIODICIDAD: MENSUAL
                </p>
              </div>
            </div>

            {/* Franja Centro informante */}
            <div className="grid grid-cols-12 border-b border-slate-900 bg-slate-50/70 text-[10px] print:bg-white">
              <div className="col-span-8 flex items-center gap-2 border-r border-slate-900 px-2.5 py-1.5">
                <span className="font-bold">Centro informante:</span>
                <span className="font-bold tracking-wide">E.A.A. AGUAS MARIEL</span>
              </div>
              <div className="col-span-4 flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="font-bold">Cuenta contable:</span>
                <span className="font-mono font-bold">{uniqueAccounts}</span>
              </div>
            </div>

            {/* TABLA PRINCIPAL UNIFICADA TIPO 5073 */}
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Cargando conciliación de lubricantes...
              </div>
            ) : (
              <table className="w-full table-fixed border-collapse text-center text-[9.5px] leading-tight">
                <colgroup>
                  <col className="w-[8.5%]" />
                  <col className="w-[18%]" />
                  <col className="w-[4.2%]" />
                  <col className="w-[6.3%]" />
                  <col className="w-[5.5%]" />
                  <col className="w-[5.2%]" />
                  <col className="w-[6.2%]" />
                  <col className="w-[7.2%]" />
                  <col className="w-[5.2%]" />
                  <col className="w-[6.8%]" />
                  <col className="w-[5.2%]" />
                  <col className="w-[6.8%]" />
                  <col className="w-[5.2%]" />
                  <col className="w-[6.2%]" />
                  <col className="w-[7.5%]" />
                </colgroup>

                <thead>
                  <tr className="bg-slate-50 text-[8.5px] font-bold uppercase text-slate-900 print:bg-white">
                    <th
                      colSpan={5}
                      className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle"
                    >
                      IDENTIFICACIÓN DEL PRODUCTO
                    </th>
                    <th
                      colSpan={3}
                      className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle"
                    >
                      SALDO INICIAL
                    </th>
                    <th
                      colSpan={2}
                      className="border-r border-b border-slate-900 bg-emerald-50/70 px-1 py-1.5 text-center align-middle text-emerald-950 print:bg-white"
                    >
                      ENTRADAS (+)
                    </th>
                    <th
                      colSpan={2}
                      className="border-r border-b border-slate-900 bg-amber-50/70 px-1 py-1.5 text-center align-middle text-amber-950 print:bg-white"
                    >
                      SALIDAS (−)
                    </th>
                    <th
                      colSpan={3}
                      className="border-b border-slate-900 bg-[#EAF3FC]/70 px-1 py-1.5 text-center align-middle text-[#0B4F8A] print:bg-white"
                    >
                      SALDO FINAL (=)
                    </th>
                  </tr>

                  <tr className="bg-slate-50 text-[8.5px] font-semibold text-slate-900 print:bg-white">
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Código</th>
                    <th className="border-r border-b border-slate-900 px-1.5 py-1.5 text-center align-middle">Descripción</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">U.M.</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Ubicación</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Cuenta</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Cant.</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Precio</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Importe</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Cant.</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Importe</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Cant.</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Importe</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Cant.</th>
                    <th className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle">Precio</th>
                    <th className="border-b border-slate-900 px-1 py-1.5 text-center align-middle">Importe</th>
                  </tr>

                  {/* Fila de numeración de columnas (estilo oficial 5073) */}
                  <tr className="bg-slate-100 font-mono text-[8px] font-bold text-slate-700 print:bg-white">
                    {Array.from({ length: 15 }, (_, idx) => (
                      <th
                        key={idx + 1}
                        className={`${idx < 14 ? 'border-r' : ''} border-b border-slate-900 px-1 py-0.5 text-center align-middle`}
                      >
                        {idx === 0 ? 'A' : idx === 1 ? 'B' : idx === 2 ? 'C' : idx === 3 ? 'D' : idx === 4 ? 'E' : idx - 4}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {matrixGroups.map((group) => (
                    <tr key={`grp-hdr-${group.codigo}`} className="bg-slate-100/90 font-bold text-slate-900 print:bg-slate-100">
                      <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono">
                        {group.codigo}
                      </td>
                      <td
                        colSpan={14}
                        className="border-b border-slate-900 px-2 py-1 text-left align-middle text-[9px] uppercase tracking-wide"
                      >
                        {group.categoria}
                      </td>
                    </tr>
                  )).map((headerRow, idx) => {
                    const group = matrixGroups[idx];
                    return [
                      headerRow,
                      ...(group.rows.length === 0
                        ? [
                            <tr key={`empty-${group.codigo}`} className="text-slate-400 italic">
                              <td
                                colSpan={15}
                                className="border-b border-slate-300 px-2 py-1.5 text-center align-middle text-[9px]"
                              >
                                Sin existencias ni movimientos de {group.categoria} en {monthLabel} {selectedYear}
                              </td>
                            </tr>,
                          ]
                        : group.rows.map((r) => (
                            <tr
                              key={r.key}
                              className={
                                r.hasNegativeBalance
                                  ? 'bg-red-50/70 text-red-900'
                                  : 'hover:bg-slate-50/80'
                              }
                            >
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono font-semibold text-slate-900">
                                {r.codigo}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1.5 py-1.5 text-center align-middle font-medium text-slate-800">
                                {r.descripcion}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle text-slate-700">
                                {r.um}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle text-slate-600">
                                {r.ubicacion || '—'}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono text-slate-700">
                                {r.cuentaContable || '—'}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums text-slate-800">
                                {fmtCell(r.inicialCantidad)}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums text-slate-600">
                                {fmtCell(r.inicialPrecio, true)}
                              </td>
                              <td className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-medium text-slate-900">
                                {fmtCell(r.inicialImporte)}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-semibold text-emerald-700">
                                {fmtCell(r.entradasCantidad, true)}
                              </td>
                              <td className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle font-mono tabular-nums text-emerald-800">
                                {fmtCell(r.entradasImporte, true)}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-semibold text-amber-700">
                                {fmtCell(r.salidasCantidad, true)}
                              </td>
                              <td className="border-r border-b border-slate-900 px-1 py-1.5 text-center align-middle font-mono tabular-nums text-amber-800">
                                {fmtCell(r.salidasImporte, true)}
                              </td>
                              <td
                                className={`border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-bold ${
                                  r.hasNegativeBalance ? 'text-red-700' : 'text-[#0B4F8A] print:text-slate-900'
                                }`}
                              >
                                {fmtCell(r.finalCantidad)}
                              </td>
                              <td className="border-r border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums text-slate-600">
                                {fmtCell(r.finalPrecio, true)}
                              </td>
                              <td
                                className={`border-b border-slate-300 px-1 py-1.5 text-center align-middle font-mono tabular-nums font-bold ${
                                  r.hasNegativeBalance ? 'text-red-700' : 'text-slate-900'
                                }`}
                              >
                                {fmtCell(r.finalImporte)}
                              </td>
                            </tr>
                          ))),
                      <tr
                        key={`sub-${group.codigo}`}
                        className="bg-slate-50 font-semibold text-slate-800 print:bg-white"
                      >
                        <td
                          colSpan={5}
                          className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle text-[8.5px] uppercase"
                        >
                          Subtotal {group.codigo} — {group.categoria}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums">
                          {fmtCell(group.subtotals.inicialCantidad)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle text-slate-400">
                          —
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums">
                          {fmtCell(group.subtotals.inicialImporte)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums text-emerald-700">
                          {fmtCell(group.subtotals.entradasCantidad)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums text-emerald-800">
                          {fmtCell(group.subtotals.entradasImporte)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums text-amber-700">
                          {fmtCell(group.subtotals.salidasCantidad)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums text-amber-800">
                          {fmtCell(group.subtotals.salidasImporte)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums text-[#0B4F8A] print:text-slate-900">
                          {fmtCell(group.subtotals.finalCantidad)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-1 py-1 text-center align-middle text-slate-400">
                          —
                        </td>
                        <td className="border-b border-slate-900 px-1 py-1 text-center align-middle font-mono tabular-nums">
                          {fmtCell(group.subtotals.finalImporte)}
                        </td>
                      </tr>,
                    ];
                  })}
                </tbody>

                <tfoot>
                  <tr className="bg-slate-200/80 font-bold text-slate-900 print:bg-slate-100">
                    <td
                      colSpan={5}
                      className="border-r border-b border-slate-900 px-2 py-2 text-center align-middle text-[9.5px] uppercase"
                    >
                      SUMA DE CONTROL (TOTAL GENERAL)
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums">
                      {fmtCell(computed.totales.inicialCantidad)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle text-slate-500">
                      —
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums">
                      {fmtCell(computed.totales.inicialImporte)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums text-emerald-800">
                      {fmtCell(computed.totales.entradasCantidad)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums text-emerald-900">
                      {fmtCell(computed.totales.entradasImporte)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums text-amber-800">
                      {fmtCell(computed.totales.salidasCantidad)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums text-amber-900">
                      {fmtCell(computed.totales.salidasImporte)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums text-[#0B4F8A] print:text-slate-900">
                      {fmtCell(computed.totales.finalCantidad)}
                    </td>
                    <td className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle text-slate-500">
                      —
                    </td>
                    <td className="border-b border-slate-900 px-1 py-2 text-center align-middle font-mono tabular-nums">
                      {fmtCell(computed.totales.finalImporte)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}

            {/* RESUMEN COMPACTO POR CATEGORÍA (FILAS 200 / 220 / 235 / TOTAL) */}
            <div className="border-b border-slate-900 p-2.5">
              <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-800">
                Resumen de control físico por categoría (referencia Modelo 5073-09)
              </p>
              <table className="w-full border-collapse border border-slate-900 text-center text-[9px]">
                <thead>
                  <tr className="bg-slate-50 font-bold text-slate-900 print:bg-white">
                    <th className="w-[10%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">FILA</th>
                    <th className="w-[24%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">CATEGORÍA</th>
                    <th className="w-[13%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">Saldo Inicial</th>
                    <th className="w-[13%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">Entradas</th>
                    <th className="w-[13%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">Resumen (Disp.)</th>
                    <th className="w-[13%] border-r border-b border-slate-900 px-2 py-1 text-center align-middle">Consumo (Salidas)</th>
                    <th className="w-[14%] border-b border-slate-900 px-2 py-1 text-center align-middle">Saldo Final</th>
                  </tr>
                </thead>
                <tbody>
                  {computed.resumenMensualCategorias.map((row) => {
                    const isTotal = row.categoria === 'TOTAL';
                    return (
                      <tr
                        key={row.codigo}
                        className={isTotal ? 'bg-slate-100 font-bold text-slate-900' : ''}
                      >
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle font-mono font-semibold">
                          {row.codigo}
                        </td>
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle">
                          {row.categoria}
                        </td>
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle font-mono tabular-nums">
                          {fmtCell(row.saldoInicial)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle font-mono tabular-nums text-emerald-700 print:text-slate-900">
                          {fmtCell(row.entradas)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle font-mono tabular-nums font-semibold text-[#0B4F8A] print:text-slate-900">
                          {fmtCell(row.disponible)}
                        </td>
                        <td className="border-r border-b border-slate-900 px-2 py-1 text-center align-middle font-mono tabular-nums text-amber-700 print:text-slate-900">
                          {fmtCell(row.consumo)}
                        </td>
                        <td className="border-b border-slate-900 px-2 py-1 text-center align-middle font-mono font-bold tabular-nums">
                          {fmtCell(row.saldoFinal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bloque inferior de certificación y firmas (idéntico al espíritu de 5073) */}
            <div className="p-2.5 text-[9px]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-slate-700">
                  Certificamos que los saldos y consumos reflejados corresponden a los registros primarios de lubricantes del período.
                </p>
                {!readOnly && (
                  <div className="no-print flex items-center gap-2">
                    {concFirmantes.length < 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConcFirmantes((prev) => [...prev, { cargo: '', nombre: '' }])
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        + Firma
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingConc}
                      onClick={handleSaveConciliacion}
                      className="inline-flex items-center gap-1 rounded bg-[#0B5CAD] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#084685] disabled:opacity-50"
                    >
                      <Save className="h-3 w-3" aria-hidden="true" />
                      <span>{savingConc ? 'Guardando...' : 'Guardar firmas'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="mb-3">
                {readOnly ? (
                  concObservaciones ? (
                    <p className="text-[9px] text-slate-600">
                      <strong>Observaciones:</strong> {concObservaciones}
                    </p>
                  ) : null
                ) : (
                  <input
                    type="text"
                    maxLength={500}
                    value={concObservaciones}
                    onChange={(e) => setConcObservaciones(e.target.value)}
                    placeholder="Observaciones de conciliación (opcional)..."
                    className="w-full border-b border-dashed border-slate-300 bg-transparent px-1 py-1 text-[9.5px] text-slate-800 focus:border-[#0B5CAD] focus:outline-none print:border-0"
                  />
                )}
              </div>

              <div
                className={`grid gap-4 pt-2 ${
                  concFirmantes.length === 1
                    ? 'grid-cols-1'
                    : concFirmantes.length === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-2'
                }`}
              >
                {concFirmantes.map((f, idx) => (
                  <div key={idx} className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      {readOnly ? (
                        <span className="text-[9.5px] font-bold text-slate-900">
                          {f.nombre || '_________________________'}
                        </span>
                      ) : (
                        <input
                          type="text"
                          maxLength={150}
                          value={f.nombre}
                          onChange={(e) =>
                            setConcFirmantes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, nombre: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Nombre y apellidos"
                          className="w-full max-w-[240px] border-b border-slate-400 bg-transparent px-1 py-0.5 text-center text-[9.5px] font-semibold text-slate-900 focus:border-[#0B5CAD] focus:outline-none"
                        />
                      )}
                      {!readOnly && concFirmantes.length > 1 && (
                        <button
                          type="button"
                          title="Quitar firmante"
                          onClick={() =>
                            setConcFirmantes((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="no-print rounded p-0.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="mt-0.5">
                      {readOnly ? (
                        <span className="text-[8.5px] text-slate-600">{f.cargo || 'Cargo'}</span>
                      ) : (
                        <input
                          type="text"
                          maxLength={120}
                          value={f.cargo}
                          onChange={(e) =>
                            setConcFirmantes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, cargo: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Cargo de aprobación"
                          className="w-full max-w-[240px] bg-transparent px-1 text-center text-[8.5px] text-slate-600 focus:text-slate-900 focus:outline-none"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PANEL PLEGABLE PARA EDITAR O ELIMINAR REGISTROS INDIVIDUALES */}
      <div className="no-print overflow-hidden rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowMovementsDetail((prev) => !prev)}
          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <span>
            Ver / editar registros individuales de {monthLabel} {selectedYear} ({totalMovRecords})
          </span>
          {showMovementsDetail ? (
            <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
        </button>

        {showMovementsDetail && (
          <div className="border-t border-slate-200 p-3">
            {totalMovRecords === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No hay registros individuales en este período.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-center text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Tipo</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Fecha / Doc.</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Código</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Descripción</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Categoría</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Cantidad</th>
                      <th className="border-r border-slate-200 px-2.5 py-2 text-center align-middle">Precio</th>
                      <th className={`px-2.5 py-2 text-center align-middle ${!readOnly ? 'border-r border-slate-200' : ''}`}>
                        Importe ($)
                      </th>
                      {!readOnly && (
                        <th className="px-2 py-2 text-center align-middle">Acciones</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {computed.saldosIniciales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="border-r border-slate-100 px-2 py-1.5 font-semibold text-[#0B4F8A]">
                          Saldo Inicial
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-slate-500">
                          Inicio {String(s.month).padStart(2, '0')}/{s.year}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono font-semibold text-slate-900">
                          {s.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-slate-800">
                          {s.descripcion}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-slate-600">
                          {s.categoria}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono tabular-nums">
                          {formatNumber(s.cantidad)} {s.um}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono tabular-nums">
                          {formatNumber(s.precio)}
                        </td>
                        <td className={`px-2 py-1.5 font-mono font-semibold tabular-nums ${!readOnly ? 'border-r border-slate-100' : ''}`}>
                          {formatNumber(s.importe)}
                        </td>
                        {!readOnly && (
                          <td className="px-2 py-1.5">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Editar"
                                onClick={() =>
                                  setSaldoModal({ open: true, mode: 'edit', record: s })
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0B5CAD]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                onClick={() => setDeleteTarget({ kind: 'saldo', record: s })}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}

                    {[...computed.entradas, ...computed.salidas].map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td
                          className={`border-r border-slate-100 px-2 py-1.5 font-semibold ${
                            m.tipo === 'Entrada' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {m.tipo}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono text-slate-600">
                          {m.fecha} {m.documento ? `· ${m.documento}` : ''}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono font-semibold text-slate-900">
                          {m.codigo}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-slate-800">
                          {m.descripcion}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 text-slate-600">
                          {m.categoria}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono tabular-nums">
                          {m.tipo === 'Entrada' ? '+' : '−'}
                          {formatNumber(m.cantidad)} {m.um}
                        </td>
                        <td className="border-r border-slate-100 px-2 py-1.5 font-mono tabular-nums">
                          {formatNumber(m.precio)}
                        </td>
                        <td className={`px-2 py-1.5 font-mono font-semibold tabular-nums ${!readOnly ? 'border-r border-slate-100' : ''}`}>
                          {formatNumber(m.importe)}
                        </td>
                        {!readOnly && (
                          <td className="px-2 py-1.5">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Editar"
                                onClick={() =>
                                  setMovModal({
                                    open: true,
                                    mode: 'edit',
                                    tipo: m.tipo,
                                    defaultCategoria: m.categoria,
                                    record: m,
                                  })
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0B5CAD]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar"
                                onClick={() => setDeleteTarget({ kind: 'mov', record: m })}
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
                </table>
              </div>
            )}
          </div>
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
        subtitle="El modelo mensual se recalculará automáticamente"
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
            {deleteTarget.record.descripcion} ({formatNumber(deleteTarget.record.cantidad)}{' '}
            {deleteTarget.record.um})?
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
              className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-50"
            >
              {seeding ? 'Cargando...' : 'Cargar datos'}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-700">
          Se cargarán los registros base de <strong>enero a noviembre de {selectedYear}</strong> con
          el cuadre exacto <strong>Saldo Final = Saldo Inicial + Entradas − Salidas</strong>. Si ya
          fueron cargados para este año, se actualizan sin duplicarse.
        </p>
      </Modal>
    </div>
  );
}
