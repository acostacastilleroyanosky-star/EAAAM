import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRightLeft, Calendar, History, Loader2, Lock, Pencil, Save, Trash2, X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  buildAcumuladoAnteriorKey,
  buildPeriodKey,
  type Modelo5073AcumuladoAnteriorRecord,
  type Modelo5073EntregaRecord,
  type Modelo5073MonthValues,
} from '../../../services/modelo5073Repository';
import {
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS,
  MODELO_5073_MONTHS,
  MODELO_5073_MONTH_KEYS,
  MODELO_5073_SALDOS_ANTERIORES_FIELDS,
  type Modelo5073AcumuladoFila,
  type Modelo5073MonthKey,
  type Modelo5073SaldoAnteriorKey,
} from './modelo5073Config';

type HistoricoTab = 'mes_anterior' | 'anio_anterior';

const SHORT_MONTH_LABELS: Record<Modelo5073MonthKey, string> = {
  m01: 'Ene',
  m02: 'Feb',
  m03: 'Mar',
  m04: 'Abr',
  m05: 'May',
  m06: 'Jun',
  m07: 'Jul',
  m08: 'Ago',
  m09: 'Sep',
  m10: 'Oct',
  m11: 'Nov',
  m12: 'Dic',
};

export interface AutoSaldoStatus {
  saldoAnterior: number | null;
  saldoSource: 'manual' | 'auto' | 'missing';
  sourcePeriodKey: string | null;
}

interface Modelo5073HistoricoModalProps {
  open: boolean;
  readOnly?: boolean;
  isAdmin?: boolean;
  selectedYear: number;
  selectedMonth: number;
  allEntregas: Modelo5073EntregaRecord[];
  acumuladoRecords: Modelo5073AcumuladoAnteriorRecord[];
  resolveAutoStatusForTarget: (
    targetYear: number,
    targetMonth: number
  ) => {
    col041: AutoSaldoStatus;
    col042: AutoSaldoStatus;
    col140: AutoSaldoStatus;
  };
  savingMesAnterior: boolean;
  savingAnioAnterior: boolean;
  movingAcumulado: boolean;
  clearingPeriodKey: string | null;
  onClose: () => void;
  onSaveMesAnterior: (
    targetYear: number,
    targetMonth: number,
    closingLabel: string,
    values: Record<Modelo5073SaldoAnteriorKey, number | null>
  ) => Promise<void>;
  onClearMesAnterior: (
    targetYear: number,
    targetMonth: number,
    closingLabel: string
  ) => Promise<void>;
  onSaveAnioAnterior: (
    referenceYear: number,
    dirtyEntries: {
      year: number;
      fila: Modelo5073AcumuladoFila;
      values: Modelo5073MonthValues;
    }[]
  ) => Promise<void>;
  onMoveAcumuladoMonth: (input: {
    fromYear: number;
    fromMonthKey: Modelo5073MonthKey;
    toYear: number;
    toMonthKey: Modelo5073MonthKey;
    deleteSource: boolean;
  }) => Promise<boolean>;
}

function formatNumInput(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '';
}

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 100000000) return Number.NaN;
  return Math.round(num * 100) / 100;
}

function formatShortPeriod(periodKeyStr: string | null): string {
  if (!periodKeyStr || !/^\d{4}-\d{2}$/.test(periodKeyStr)) return '';
  return `${periodKeyStr.slice(5, 7)}/${periodKeyStr.slice(0, 4)}`;
}

function getPrevPeriod(year: number, month: number): { year: number; month: number } {
  if (month <= 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function getNextPeriod(year: number, month: number): { year: number; month: number } {
  if (month >= 12) return { year: year + 1, month: 1 };
  return { year, month: month + 1 };
}

function getMonthLabel(month: number): string {
  const mStr = String(month).padStart(2, '0');
  return MODELO_5073_MONTHS.find((m) => m.value === mStr)?.label ?? mStr;
}

function formatPeriodLabel(year: number, month: number): string {
  return `${getMonthLabel(month)} ${year}`;
}

function buildEmptyMonthDraft(): Record<Modelo5073MonthKey, string> {
  return {
    m01: '',
    m02: '',
    m03: '',
    m04: '',
    m05: '',
    m06: '',
    m07: '',
    m08: '',
    m09: '',
    m10: '',
    m11: '',
    m12: '',
  };
}

export function Modelo5073HistoricoModal({
  open,
  readOnly = false,
  isAdmin = false,
  selectedYear,
  selectedMonth,
  allEntregas,
  acumuladoRecords,
  resolveAutoStatusForTarget,
  savingMesAnterior,
  savingAnioAnterior,
  movingAcumulado,
  clearingPeriodKey,
  onClose,
  onSaveMesAnterior,
  onClearMesAnterior,
  onSaveAnioAnterior,
  onMoveAcumuladoMonth,
}: Modelo5073HistoricoModalProps) {
  const [activeTab, setActiveTab] = useState<HistoricoTab>('mes_anterior');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [movePanelOpen, setMovePanelOpen] = useState(false);
  const [moveFromYear, setMoveFromYear] = useState<number>(selectedYear - 1);
  const [moveFromMonthKey, setMoveFromMonthKey] = useState<Modelo5073MonthKey>('m01');
  const [moveToYear, setMoveToYear] = useState<number>(selectedYear);
  const [moveToMonthKey, setMoveToMonthKey] = useState<Modelo5073MonthKey>('m01');
  const [moveDeleteSource, setMoveDeleteSource] = useState(true);

  // Selector genérico del mes de cierre cuyos saldos finales se registran
  const defaultClosing = useMemo(
    () => getPrevPeriod(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );
  const [closingYear, setClosingYear] = useState<number>(defaultClosing.year);
  const [closingMonth, setClosingMonth] = useState<number>(defaultClosing.month);

  // Estado de Pestaña 1: Saldos finales de cierre
  const [draftSaldos, setDraftSaldos] = useState<Record<Modelo5073SaldoAnteriorKey, string>>({
    saldoAnteriorGasolinaMilesL: '',
    saldoAnterior042Col11: '',
    saldoAnterior140Col6: '',
    saldoAnteriorDieselMilesL: '',
    saldoAnterior220Col6: '',
    saldoAnterior970Col6: '',
  });

  // Estado de Pestaña 2: Año de referencia (Columna 15)
  const [refYear, setRefYear] = useState<number>(selectedYear - 1);
  const [draftMatrix, setDraftMatrix] = useState<
    Record<Modelo5073AcumuladoFila, Record<Modelo5073MonthKey, string>>
  >(() => {
    const init = {} as Record<Modelo5073AcumuladoFila, Record<Modelo5073MonthKey, string>>;
    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      init[row.fila] = buildEmptyMonthDraft();
    }
    return init;
  });

  const entregasByKey = useMemo(
    () => new Map(allEntregas.map((e) => [e.id, e])),
    [allEntregas]
  );

  const acumuladoByKey = useMemo(
    () => new Map(acumuladoRecords.map((r) => [r.id, r])),
    [acumuladoRecords]
  );

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const maxY = Math.max(selectedYear + 1, currentYear + 2);
    const minY = Math.min(2020, selectedYear - 6);
    const years: number[] = [];
    for (let y = maxY; y >= minY; y -= 1) {
      years.push(y);
    }
    return years;
  }, [selectedYear]);

  // El cierre de (closingYear, closingMonth) se guarda como saldo inicial de (targetYear, targetMonth)
  const targetPeriod = useMemo(
    () => getNextPeriod(closingYear, closingMonth),
    [closingYear, closingMonth]
  );
  const targetPeriodKey = useMemo(
    () => buildPeriodKey(targetPeriod.year, targetPeriod.month),
    [targetPeriod]
  );
  const targetEntrega = entregasByKey.get(targetPeriodKey) ?? null;
  const isTargetClosed = targetEntrega?.cerrado === true;
  const isTargetLockedForUser = isTargetClosed && !isAdmin;

  const closingLabel = useMemo(
    () => formatPeriodLabel(closingYear, closingMonth),
    [closingYear, closingMonth]
  );
  const targetLabel = useMemo(
    () => formatPeriodLabel(targetPeriod.year, targetPeriod.month),
    [targetPeriod]
  );

  const autoStatuses = useMemo(
    () => resolveAutoStatusForTarget(targetPeriod.year, targetPeriod.month),
    [resolveAutoStatusForTarget, targetPeriod]
  );

  // Lista genérica de todos los meses de cierre que tienen al menos un saldo manual registrado
  const registeredClosingEntries = useMemo(() => {
    return allEntregas
      .filter((e) =>
        MODELO_5073_SALDOS_ANTERIORES_FIELDS.some(
          (f) => typeof e[f.key] === 'number' && Number.isFinite(e[f.key])
        )
      )
      .map((e) => {
        const closing = getPrevPeriod(e.year, e.month);
        const filledItems = MODELO_5073_SALDOS_ANTERIORES_FIELDS.filter(
          (f) => typeof e[f.key] === 'number' && Number.isFinite(e[f.key])
        ).map((f) => ({
          label: `${f.fila} C${f.columna}`,
          value: (e[f.key] as number).toFixed(2),
        }));
        return {
          targetRecord: e,
          closingYear: closing.year,
          closingMonth: closing.month,
          closingLabel: formatPeriodLabel(closing.year, closing.month),
          targetLabel: formatPeriodLabel(e.year, e.month),
          filledItems,
        };
      })
      .sort((a, b) => b.targetRecord.id.localeCompare(a.targetRecord.id));
  }, [allEntregas]);

  // Al abrir el modal, iniciar selectores con el mes anterior / año anterior al período visible
  useEffect(() => {
    if (!open) return;
    const prev = getPrevPeriod(selectedYear, selectedMonth);
    setClosingYear(prev.year);
    setClosingMonth(prev.month);
    setRefYear(selectedYear - 1);
    setValidationError(null);
  }, [open, selectedYear, selectedMonth]);

  // Sincronizar los 6 campos cuando el usuario cambia el mes/año de cierre o se actualiza Firestore
  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setDraftSaldos({
      saldoAnteriorGasolinaMilesL: formatNumInput(targetEntrega?.saldoAnteriorGasolinaMilesL),
      saldoAnterior042Col11: formatNumInput(targetEntrega?.saldoAnterior042Col11),
      saldoAnterior140Col6: formatNumInput(targetEntrega?.saldoAnterior140Col6),
      saldoAnteriorDieselMilesL: formatNumInput(targetEntrega?.saldoAnteriorDieselMilesL),
      saldoAnterior220Col6: formatNumInput(targetEntrega?.saldoAnterior220Col6),
      saldoAnterior970Col6: formatNumInput(targetEntrega?.saldoAnterior970Col6),
    });
  }, [open, targetPeriodKey, targetEntrega]);

  // Sincronizar matriz de acumulado cuando cambia el año de referencia o llegan cambios de Firestore
  useEffect(() => {
    if (!open) return;
    const next = {} as Record<Modelo5073AcumuladoFila, Record<Modelo5073MonthKey, string>>;
    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      const rec = acumuladoByKey.get(buildAcumuladoAnteriorKey(refYear, row.fila));
      const mDraft = buildEmptyMonthDraft();
      if (rec) {
        for (const mk of MODELO_5073_MONTH_KEYS) {
          mDraft[mk] = formatNumInput(rec[mk]);
        }
      }
      next[row.fila] = mDraft;
    }
    setDraftMatrix(next);
    setValidationError(null);
  }, [open, refYear, acumuladoByKey]);

  const dirtyFilasSet = useMemo(() => {
    const dirty = new Set<Modelo5073AcumuladoFila>();
    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      const rec = acumuladoByKey.get(buildAcumuladoAnteriorKey(refYear, row.fila));
      const rowDraft = draftMatrix[row.fila];
      if (!rowDraft) continue;
      for (const mk of MODELO_5073_MONTH_KEYS) {
        const savedStr = formatNumInput(rec?.[mk]);
        const currentParsed = parseOptionalNumber(rowDraft[mk]);
        const normalizedCurrent =
          currentParsed === null || Number.isNaN(currentParsed)
            ? rowDraft[mk].trim()
            : formatNumInput(currentParsed);
        if (normalizedCurrent !== savedStr) {
          dirty.add(row.fila);
          break;
        }
      }
    }
    return dirty;
  }, [acumuladoByKey, refYear, draftMatrix]);

  const handleSubmitMesAnterior = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || isTargetLockedForUser) return;
    setValidationError(null);

    const parsed = {} as Record<Modelo5073SaldoAnteriorKey, number | null>;
    for (const field of MODELO_5073_SALDOS_ANTERIORES_FIELDS) {
      const num = parseOptionalNumber(draftSaldos[field.key]);
      if (Number.isNaN(num)) {
        setValidationError(
          `El valor de fila ${field.fila} (Col. ${field.columna}) debe ser un número válido mayor o igual a 0.`
        );
        return;
      }
      parsed[field.key] = num;
    }
    await onSaveMesAnterior(targetPeriod.year, targetPeriod.month, closingLabel, parsed);
  };

  const handleSubmitAnioAnterior = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setValidationError(null);

    const dirtyEntries: {
      year: number;
      fila: Modelo5073AcumuladoFila;
      values: Modelo5073MonthValues;
    }[] = [];

    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      if (!dirtyFilasSet.has(row.fila)) continue;
      const values = {} as Modelo5073MonthValues;
      const rowDraft = draftMatrix[row.fila];
      for (const mk of MODELO_5073_MONTH_KEYS) {
        const num = parseOptionalNumber(rowDraft[mk]);
        if (Number.isNaN(num)) {
          setValidationError(
            `Valor inválido en fila ${row.fila}, mes ${SHORT_MONTH_LABELS[mk]}. Usa un número mayor o igual a 0.`
          );
          return;
        }
        values[mk] = num;
      }
      dirtyEntries.push({ year: refYear, fila: row.fila, values });
    }

    if (dirtyEntries.length === 0) {
      onClose();
      return;
    }
    await onSaveAnioAnterior(refYear, dirtyEntries);
  };

  const saving = activeTab === 'mes_anterior' ? savingMesAnterior : savingAnioAnterior;

  const getAutoStatusForField = (key: Modelo5073SaldoAnteriorKey): AutoSaldoStatus | null => {
    if (key === 'saldoAnteriorGasolinaMilesL') return autoStatuses.col041;
    if (key === 'saldoAnterior042Col11') return autoStatuses.col042;
    if (key === 'saldoAnteriorDieselMilesL') return autoStatuses.col140;
    return null;
  };

  return (
    <Modal
      open={open}
      title="Datos históricos del Modelo 5073-09"
      subtitle="Define libremente el mes de cierre inicial y el año de referencia para los acumulados"
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {activeTab === 'anio_anterior' && dirtyFilasSet.size > 0 ? (
              <span className="font-medium text-[#0B4F8A]">
                {dirtyFilasSet.size}{' '}
                {dirtyFilasSet.size === 1 ? 'fila modificada' : 'filas modificadas'} sin guardar
              </span>
            ) : (
              <span>
                {activeTab === 'mes_anterior'
                  ? `Cierre de ${closingLabel} → base inicial de ${targetLabel}`
                  : `Año de referencia: ${refYear} (alimenta Columna 15 en ${refYear + 1})`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cerrar
            </button>
            {!readOnly && (
              <button
                type="submit"
                form={
                  activeTab === 'mes_anterior'
                    ? 'm5073-historico-mes-form'
                    : 'm5073-historico-anio-form'
                }
                disabled={
                  saving ||
                  (activeTab === 'mes_anterior' && isTargetLockedForUser) ||
                  (activeTab === 'anio_anterior' && dirtyFilasSet.size === 0)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {saving
                  ? 'Guardando...'
                  : activeTab === 'mes_anterior'
                    ? `Guardar cierre ${closingLabel}`
                    : `Guardar acumulado ${refYear}`}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Pestañas */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('mes_anterior');
              setValidationError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'mes_anterior'
                ? 'border-[#0B5CAD] bg-[#EAF3FC] text-[#0B4F8A]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Saldos de cierre (Mes anterior)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('anio_anterior');
              setValidationError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'anio_anterior'
                ? 'border-[#0B5CAD] bg-[#EAF3FC] text-[#0B4F8A]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Acumulado por mes (Año anterior)
          </button>
        </div>

        {validationError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {validationError}
          </div>
        )}

        {/* TAB 1: Saldos finales de cierre (cualquier mes/año) */}
        {activeTab === 'mes_anterior' && (
          <form
            id="m5073-historico-mes-form"
            onSubmit={(e) => void handleSubmitMesAnterior(e)}
            className="space-y-4"
          >
            {/* Selector genérico de mes/año de cierre */}
            <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-[#EAF3FC]/70 p-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-0.5 text-xs text-[#0B4F8A]">
                <p className="font-semibold">
                  ¿A qué mes corresponden estos saldos finales de cierre?
                </p>
                <p className="text-[11px] text-slate-600">
                  Se guardarán como punto de partida para iniciar{' '}
                  <strong className="text-[#0B4F8A]">{targetLabel}</strong>. En las filas{' '}
                  <strong>041 (Col. 11)</strong> y <strong>140 (Col. 11)</strong>, los meses
                  posteriores encadenarán automáticamente el Saldo Final si quedan vacíos.
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="m5073-closing-month"
                    className="text-[11px] font-semibold text-[#0B4F8A]"
                  >
                    Mes:
                  </label>
                  <select
                    id="m5073-closing-month"
                    value={String(closingMonth).padStart(2, '0')}
                    onChange={(e) => setClosingMonth(Number(e.target.value))}
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                  >
                    {MODELO_5073_MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="m5073-closing-year"
                    className="text-[11px] font-semibold text-[#0B4F8A]"
                  >
                    Año:
                  </label>
                  <select
                    id="m5073-closing-year"
                    value={closingYear}
                    onChange={(e) => setClosingYear(Number(e.target.value))}
                    className="rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {isTargetClosed && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-[11px] text-emerald-900">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <p>
                  El período <strong>{targetLabel}</strong> se encuentra <strong>cerrado</strong>.{' '}
                  {isAdmin
                    ? 'Como administrador puedes actualizar estos saldos si es necesario, o reabrir el mes desde el modelo.'
                    : 'Solo un administrador puede modificar los saldos base de un período cerrado.'}
                </p>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-semibold text-slate-700">
                    <th className="border-b border-r border-slate-200 px-3 py-2">Fila</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2">Producto</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2">Columna</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2">U.M.</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2">Origen</th>
                    <th className="border-b border-slate-200 px-3 py-2">
                      Cierre {closingLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {MODELO_5073_SALDOS_ANTERIORES_FIELDS.map((field) => {
                    const autoStatus = getAutoStatusForField(field.key);
                    const savedManual = targetEntrega?.[field.key];
                    const hasManual =
                      typeof savedManual === 'number' && Number.isFinite(savedManual);
                    const statusText =
                      field.autoChained && autoStatus
                        ? autoStatus.saldoSource === 'manual'
                          ? 'Manual'
                          : autoStatus.saldoSource === 'auto'
                            ? `Auto · ${formatShortPeriod(autoStatus.sourcePeriodKey)}`
                            : 'Sin definir'
                        : hasManual
                          ? 'Manual'
                          : 'Sin definir';
                    const statusClass =
                      statusText === 'Manual'
                        ? 'text-[#0B4F8A]'
                        : statusText.startsWith('Auto')
                          ? 'text-emerald-700'
                          : 'text-amber-700';

                    return (
                      <tr key={field.key} className="hover:bg-[#EAF3FC]/30">
                        <td className="border-b border-r border-slate-200 px-3 py-2 font-mono font-semibold text-slate-900">
                          {field.fila}
                        </td>
                        <td className="border-b border-r border-slate-200 px-3 py-2 text-slate-800">
                          {field.producto}
                        </td>
                        <td className="border-b border-r border-slate-200 px-3 py-2 text-slate-700">
                          <span className="font-mono font-semibold">Col. {field.columna}</span> ·{' '}
                          {field.columnaLabel}
                        </td>
                        <td className="border-b border-r border-slate-200 px-3 py-2 text-slate-600">
                          {field.um}
                        </td>
                        <td
                          className={`border-b border-r border-slate-200 px-3 py-2 text-[11px] font-semibold ${statusClass}`}
                        >
                          {statusText}
                        </td>
                        <td className="border-b border-slate-200 px-3 py-2">
                          <div className="relative mx-auto flex w-40 items-center">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={readOnly || isTargetLockedForUser || savingMesAnterior}
                              value={draftSaldos[field.key]}
                              onChange={(e) =>
                                setDraftSaldos((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              placeholder={
                                field.autoChained &&
                                autoStatus?.saldoSource === 'auto' &&
                                autoStatus.saldoAnterior !== null
                                  ? `Auto: ${autoStatus.saldoAnterior.toFixed(2)}`
                                  : '0.00'
                              }
                              aria-label={`Fila ${field.fila} Columna ${field.columna} cierre ${closingLabel}`}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-7 text-center font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                            />
                            {!readOnly &&
                              !isTargetLockedForUser &&
                              draftSaldos[field.key] !== '' &&
                              !savingMesAnterior && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftSaldos((prev) => ({
                                    ...prev,
                                    [field.key]: '',
                                  }))
                                }
                                title={
                                  field.autoChained
                                    ? 'Vaciar para heredar del mes anterior'
                                    : 'Limpiar valor'
                                }
                                aria-label={`Limpiar fila ${field.fila} columna ${field.columna}`}
                                className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Historial de saldos de cierre registrados */}
            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                <span>
                  Saldos de cierre registrados ({registeredClosingEntries.length})
                </span>
              </div>

              {registeredClosingEntries.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-center text-[11px] text-slate-500">
                  Aún no hay saldos de cierre registrados. Selecciona arriba el mes y año con los
                  que deseas iniciar y guarda tus valores.
                </p>
              ) : (
                <ul className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50">
                  {registeredClosingEntries.map((entry) => {
                    const isCurrent = entry.targetRecord.id === targetPeriodKey;
                    const isClearing = clearingPeriodKey === entry.targetRecord.id;
                    return (
                      <li
                        key={entry.targetRecord.id}
                        className={`flex flex-col gap-1.5 px-3 py-2 text-[11px] sm:flex-row sm:items-center sm:justify-between ${
                          isCurrent ? 'bg-[#EAF3FC]/60' : ''
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#0B4F8A]">
                              Cierre {entry.closingLabel}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="font-medium text-slate-700">
                              Base para {entry.targetLabel}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[10.5px] text-slate-600">
                            {entry.filledItems.map((it) => `${it.label}: ${it.value}`).join(' · ')}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setClosingYear(entry.closingYear);
                              setClosingMonth(entry.closingMonth);
                            }}
                            title={`Editar cierre ${entry.closingLabel}`}
                            aria-label={`Editar cierre ${entry.closingLabel}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10.5px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                            Editar
                          </button>
                          {!readOnly && !(entry.targetRecord.cerrado === true && !isAdmin) && (
                            <button
                              type="button"
                              disabled={isClearing}
                              onClick={() =>
                                void onClearMesAnterior(
                                  entry.targetRecord.year,
                                  entry.targetRecord.month,
                                  entry.closingLabel
                                )
                              }
                              title={`Quitar saldos manuales de cierre ${entry.closingLabel}`}
                              aria-label={`Quitar saldos de cierre ${entry.closingLabel}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                            >
                              {isClearing ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </form>
        )}

        {/* TAB 2: Año anterior (Columna 15) */}
        {activeTab === 'anio_anterior' && (
          <form
            id="m5073-historico-anio-form"
            onSubmit={(e) => void handleSubmitAnioAnterior(e)}
            className="space-y-3"
          >
            <div className="flex flex-col gap-2.5 rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-3.5 py-2.5 text-xs text-[#0B4F8A] lg:flex-row lg:items-center lg:justify-between">
              <p>
                Selecciona cualquier año y registra el <strong>Consumo Acumulado</strong> de cada
                mes. Al consultar el Modelo 5073 en <strong>{refYear + 1}</strong>, la{' '}
                <strong>Columna 15 (Año Anterior)</strong> mostrará automáticamente el valor del
                mes correspondiente.
              </p>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <label
                  htmlFor="m5073-ref-year"
                  className="whitespace-nowrap text-xs font-semibold text-[#0B4F8A]"
                >
                  Año de los datos:
                </label>
                <select
                  id="m5073-ref-year"
                  value={refYear}
                  onChange={(e) => setRefYear(Number(e.target.value))}
                  className="rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const opening = !movePanelOpen;
                      setMovePanelOpen(opening);
                      if (opening) {
                        setMoveFromYear(refYear);
                        setMoveToYear(refYear + 1);
                        setMoveFromMonthKey('m01');
                        setMoveToMonthKey('m01');
                        setMoveDeleteSource(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0B4F8A] hover:bg-blue-50"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Mover / copiar mes
                  </button>
                )}
              </div>
            </div>

            {movePanelOpen && !readOnly && (() => {
              const sourceCount = MODELO_5073_ACUMULADO_ANTERIOR_FILAS.reduce((acc, rowMeta) => {
                const rec = acumuladoByKey.get(
                  buildAcumuladoAnteriorKey(moveFromYear, rowMeta.fila)
                );
                return acc + (typeof rec?.[moveFromMonthKey] === 'number' ? 1 : 0);
              }, 0);
              const samePeriod =
                moveFromYear === moveToYear && moveFromMonthKey === moveToMonthKey;
              return (
                <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-900">
                      Mover o copiar un mes completo entre años
                    </span>
                    <button
                      type="button"
                      onClick={() => setMovePanelOpen(false)}
                      aria-label="Cerrar panel de mover mes"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-amber-700 hover:bg-amber-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-700">Origen:</span>
                      <select
                        aria-label="Mes de origen"
                        value={moveFromMonthKey}
                        onChange={(e) => setMoveFromMonthKey(e.target.value as Modelo5073MonthKey)}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
                      >
                        {MODELO_5073_MONTH_KEYS.map((mk) => (
                          <option key={mk} value={mk}>
                            {SHORT_MONTH_LABELS[mk]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Año de origen"
                        value={moveFromYear}
                        onChange={(e) => setMoveFromYear(Number(e.target.value))}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 font-mono text-xs font-medium text-slate-900"
                      >
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                      <span
                        className={`text-[10.5px] font-semibold ${
                          sourceCount > 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        ({sourceCount > 0 ? `${sourceCount} filas con datos` : 'sin datos'})
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-700">Destino:</span>
                      <select
                        aria-label="Mes de destino"
                        value={moveToMonthKey}
                        onChange={(e) => setMoveToMonthKey(e.target.value as Modelo5073MonthKey)}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
                      >
                        {MODELO_5073_MONTH_KEYS.map((mk) => (
                          <option key={mk} value={mk}>
                            {SHORT_MONTH_LABELS[mk]}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Año de destino"
                        value={moveToYear}
                        onChange={(e) => setMoveToYear(Number(e.target.value))}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-1 font-mono text-xs font-medium text-slate-900"
                      >
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={moveDeleteSource}
                        onChange={(e) => setMoveDeleteSource(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                      />
                      Borrar del origen después de mover
                    </label>

                    <button
                      type="button"
                      disabled={movingAcumulado || sourceCount === 0 || samePeriod}
                      onClick={async () => {
                        const ok = await onMoveAcumuladoMonth({
                          fromYear: moveFromYear,
                          fromMonthKey: moveFromMonthKey,
                          toYear: moveToYear,
                          toMonthKey: moveToMonthKey,
                          deleteSource: moveDeleteSource,
                        });
                        if (ok) {
                          setRefYear(moveToYear);
                          setMovePanelOpen(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#084685] disabled:opacity-50"
                    >
                      {movingAcumulado ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {moveDeleteSource ? 'Mover valores' : 'Copiar valores'}
                    </button>
                  </div>
                </div>
              );
            })()}

            <div className="workspace-scroll overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-50 font-semibold text-slate-700">
                    <th className="sticky left-0 z-10 min-w-[52px] border-b border-r border-slate-200 bg-slate-50 px-2 py-2">
                      Fila
                    </th>
                    <th className="sticky left-[52px] z-10 min-w-[170px] border-b border-r border-slate-200 bg-slate-50 px-2 py-2">
                      Producto
                    </th>
                    <th className="min-w-[58px] border-b border-r border-slate-200 px-2 py-2">
                      U.M.
                    </th>
                    {MODELO_5073_MONTH_KEYS.map((mk, idx) => (
                      <th
                        key={mk}
                        className={`min-w-[78px] border-b border-slate-200 px-1.5 py-2 ${
                          idx < 11 ? 'border-r' : ''
                        }`}
                      >
                        {SHORT_MONTH_LABELS[mk]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MODELO_5073_ACUMULADO_ANTERIOR_FILAS.map((row) => {
                    const isDirty = dirtyFilasSet.has(row.fila);
                    const rowDraft = draftMatrix[row.fila] ?? buildEmptyMonthDraft();
                    return (
                      <tr
                        key={row.fila}
                        className={isDirty ? 'bg-[#EAF3FC]/45' : 'hover:bg-slate-50/70'}
                      >
                        <td
                          className={`sticky left-0 z-10 border-b border-r border-slate-200 px-2 py-1.5 font-mono font-semibold text-slate-900 ${
                            isDirty ? 'bg-[#EAF3FC]' : 'bg-white'
                          }`}
                        >
                          {row.fila}
                        </td>
                        <td
                          className={`sticky left-[52px] z-10 border-b border-r border-slate-200 px-2 py-1.5 text-[10.5px] leading-tight text-slate-800 ${
                            isDirty ? 'bg-[#EAF3FC]' : 'bg-white'
                          }`}
                        >
                          {row.producto}
                        </td>
                        <td className="border-b border-r border-slate-200 px-1.5 py-1.5 text-[10.5px] text-slate-600">
                          {row.um}
                        </td>
                        {MODELO_5073_MONTH_KEYS.map((mk, idx) => (
                          <td
                            key={mk}
                            className={`border-b border-slate-200 px-1 py-1 ${
                              idx < 11 ? 'border-r' : ''
                            }`}
                          >
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={readOnly || savingAnioAnterior}
                              value={rowDraft[mk]}
                              onChange={(e) =>
                                setDraftMatrix((prev) => ({
                                  ...prev,
                                  [row.fila]: {
                                    ...prev[row.fila],
                                    [mk]: e.target.value,
                                  },
                                }))
                              }
                              placeholder="—"
                              aria-label={`Fila ${row.fila} ${SHORT_MONTH_LABELS[mk]} ${refYear}`}
                              className="w-[70px] rounded border border-slate-300 bg-white px-1.5 py-1 text-center font-mono text-[11px] text-slate-900 placeholder:text-slate-300 focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD]/25 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-[#0B4F8A]">
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-2 py-2 text-center align-middle font-mono">
                      Σ
                    </td>
                    <td className="sticky left-[52px] z-10 border-r border-slate-200 bg-slate-100 px-2 py-2 text-center align-middle text-[10.5px] uppercase tracking-tight">
                      Suma de control
                    </td>
                    <td className="border-r border-slate-200 px-1.5 py-2 text-center align-middle text-[10.5px] text-slate-500">
                      —
                    </td>
                    {MODELO_5073_MONTH_KEYS.map((mk, idx) => {
                      let sum = 0;
                      let count = 0;
                      for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
                        const raw = draftMatrix[row.fila]?.[mk] ?? '';
                        const parsed = parseOptionalNumber(raw);
                        if (parsed !== null && !Number.isNaN(parsed)) {
                          sum += parsed;
                          count += 1;
                        }
                      }
                      const total = Math.round((sum + Number.EPSILON) * 100) / 100;
                      return (
                        <td
                          key={mk}
                          title={
                            count > 0
                              ? `Total ${SHORT_MONTH_LABELS[mk]} ${refYear} (${count} ${count === 1 ? 'fila con dato' : 'filas con datos'}): ${total.toFixed(2)}`
                              : `Sin datos registrados en ${SHORT_MONTH_LABELS[mk]} ${refYear}`
                          }
                          className={`px-1.5 py-2 text-center align-middle font-mono text-[11px] tabular-nums ${
                            idx < 11 ? 'border-r border-slate-200' : ''
                          } ${count > 0 ? 'text-[#0B4F8A]' : 'text-slate-400'}`}
                        >
                          {count > 0 ? total.toFixed(2) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
