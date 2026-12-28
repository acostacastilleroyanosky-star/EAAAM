import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, History, Loader2, Save, X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  buildAcumuladoAnteriorKey,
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
  selectedYear: number;
  selectedMonth: number;
  selectedMonthLabel: string;
  currentEntrega: Modelo5073EntregaRecord | null;
  acumuladoRecords: Modelo5073AcumuladoAnteriorRecord[];
  autoStatus041Col11: AutoSaldoStatus;
  autoStatus140Col11: AutoSaldoStatus;
  savingMesAnterior: boolean;
  savingAnioAnterior: boolean;
  onClose: () => void;
  onSaveMesAnterior: (values: Record<Modelo5073SaldoAnteriorKey, number | null>) => Promise<void>;
  onSaveAnioAnterior: (
    referenceYear: number,
    dirtyEntries: {
      year: number;
      fila: Modelo5073AcumuladoFila;
      values: Modelo5073MonthValues;
    }[]
  ) => Promise<void>;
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

function getPrevMonthLabel(year: number, month: number): string {
  const prevYear = month <= 1 ? year - 1 : year;
  const prevMonth = month <= 1 ? 12 : month - 1;
  const prevMonthStr = String(prevMonth).padStart(2, '0');
  const label = MODELO_5073_MONTHS.find((m) => m.value === prevMonthStr)?.label ?? prevMonthStr;
  return `${label} ${prevYear}`;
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
  selectedYear,
  selectedMonth,
  selectedMonthLabel,
  currentEntrega,
  acumuladoRecords,
  autoStatus041Col11,
  autoStatus140Col11,
  savingMesAnterior,
  savingAnioAnterior,
  onClose,
  onSaveMesAnterior,
  onSaveAnioAnterior,
}: Modelo5073HistoricoModalProps) {
  const [activeTab, setActiveTab] = useState<HistoricoTab>('mes_anterior');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Estado de Pestaña 1: Mes anterior
  const [draftSaldos, setDraftSaldos] = useState<Record<Modelo5073SaldoAnteriorKey, string>>({
    saldoAnteriorGasolinaMilesL: '',
    saldoAnterior042Col11: '',
    saldoAnterior140Col6: '',
    saldoAnteriorDieselMilesL: '',
    saldoAnterior220Col6: '',
    saldoAnterior970Col6: '',
  });

  // Estado de Pestaña 2: Año anterior (Columna 15)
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

  const acumuladoByKey = useMemo(
    () => new Map(acumuladoRecords.map((r) => [r.id, r])),
    [acumuladoRecords]
  );

  const refYearOptions = useMemo(() => {
    const years: number[] = [];
    const maxY = selectedYear;
    const minY = Math.min(2020, selectedYear - 6);
    for (let y = maxY; y >= minY; y -= 1) {
      years.push(y);
    }
    return years;
  }, [selectedYear]);

  // Reinicializar borradores al abrir o cambiar período
  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setDraftSaldos({
      saldoAnteriorGasolinaMilesL: formatNumInput(currentEntrega?.saldoAnteriorGasolinaMilesL),
      saldoAnterior042Col11: formatNumInput(currentEntrega?.saldoAnterior042Col11),
      saldoAnterior140Col6: formatNumInput(currentEntrega?.saldoAnterior140Col6),
      saldoAnteriorDieselMilesL: formatNumInput(currentEntrega?.saldoAnteriorDieselMilesL),
      saldoAnterior220Col6: formatNumInput(currentEntrega?.saldoAnterior220Col6),
      saldoAnterior970Col6: formatNumInput(currentEntrega?.saldoAnterior970Col6),
    });
  }, [open, currentEntrega]);

  useEffect(() => {
    if (!open) return;
    setRefYear(selectedYear - 1);
  }, [open, selectedYear]);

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
          currentParsed === null || Number.isNaN(currentParsed) ? rowDraft[mk].trim() : formatNumInput(currentParsed);
        if (normalizedCurrent !== savedStr) {
          dirty.add(row.fila);
          break;
        }
      }
    }
    return dirty;
  }, [acumuladoByKey, refYear, draftMatrix]);

  const prevMonthLabel = useMemo(
    () => getPrevMonthLabel(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const handleSubmitMesAnterior = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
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
    await onSaveMesAnterior(parsed);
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
    if (key === 'saldoAnteriorGasolinaMilesL') return autoStatus041Col11;
    if (key === 'saldoAnteriorDieselMilesL') return autoStatus140Col11;
    return null;
  };

  return (
    <Modal
      open={open}
      title="Datos históricos del Modelo 5073-09"
      subtitle={`Valores finales del mes anterior y consumos acumulados por mes del año anterior`}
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
                  ? `Período activo: ${selectedMonthLabel} ${selectedYear}`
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
                disabled={saving || (activeTab === 'anio_anterior' && dirtyFilasSet.size === 0)}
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
                    ? 'Guardar saldos del mes anterior'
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
            Mes anterior (Saldos finales)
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
            Año anterior (Col. 15 — Acumulado)
          </button>
        </div>

        {validationError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {validationError}
          </div>
        )}

        {/* TAB 1: Mes anterior */}
        {activeTab === 'mes_anterior' && (
          <form
            id="m5073-historico-mes-form"
            onSubmit={(e) => void handleSubmitMesAnterior(e)}
            className="space-y-3"
          >
            <div className="rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-3.5 py-2.5 text-xs text-[#0B4F8A]">
              Registra los valores finales de <strong>{prevMonthLabel}</strong> para usarlos como
              base de <strong>{selectedMonthLabel} {selectedYear}</strong>. En las filas{' '}
              <strong>041 (Col. 11)</strong> y <strong>140 (Col. 11)</strong>, si dejas el campo
              vacío, el sistema hereda automáticamente el Saldo Final calculado del mes anterior.
            </div>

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
                      Valor final ({prevMonthLabel})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {MODELO_5073_SALDOS_ANTERIORES_FIELDS.map((field) => {
                    const autoStatus = getAutoStatusForField(field.key);
                    const savedManual = currentEntrega?.[field.key];
                    const hasManual =
                      typeof savedManual === 'number' && Number.isFinite(savedManual);
                    const statusText = field.autoChained && autoStatus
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
                              disabled={readOnly || savingMesAnterior}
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
                              aria-label={`Fila ${field.fila} Columna ${field.columna} ${field.producto}`}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-7 text-center font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                            />
                            {!readOnly && draftSaldos[field.key] !== '' && !savingMesAnterior && (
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
          </form>
        )}

        {/* TAB 2: Año anterior (Columna 15) */}
        {activeTab === 'anio_anterior' && (
          <form
            id="m5073-historico-anio-form"
            onSubmit={(e) => void handleSubmitAnioAnterior(e)}
            className="space-y-3"
          >
            <div className="flex flex-col gap-2.5 rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-3.5 py-2.5 text-xs text-[#0B4F8A] sm:flex-row sm:items-center sm:justify-between">
              <p>
                Ingresa el <strong>Consumo Acumulado</strong> de cada mes para el año seleccionado.
                Al consultar el Modelo 5073 en <strong>{refYear + 1}</strong>, la{' '}
                <strong>Columna 15 (Año Anterior)</strong> mostrará automáticamente el valor del
                mes correspondiente.
              </p>
              <div className="flex shrink-0 items-center gap-2">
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
                  {refYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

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
              </table>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
