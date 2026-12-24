import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import { upsertFuelMovementsBatchDb } from '../../../services/operativosRepository';
import {
  DEFAULT_DECEMBER_CSV_NAME,
  DEFAULT_DECEMBER_CSV_URL,
  buildFuelMovementRecordsFromCsvRows,
  parseSubmayorCsv,
  revalidateSubmayorCsvRows,
  type SubmayorCsvRow,
} from '../../../services/submayorCsvImport';
import type { FuelMovementRecord } from '../../../types/combustible';
import type { GeneralesCatalogState } from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

type FilterMode = 'all' | 'issues' | 'ready' | 'errors';

interface SubmayorCsvImportModalProps {
  open: boolean;
  readOnly?: boolean;
  catalogs: GeneralesCatalogState;
  existingMovements: FuelMovementRecord[];
  onClose: () => void;
  onImported: (savedRecords: FuelMovementRecord[], sourceFileName: string, skippedCount: number) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

export function SubmayorCsvImportModal({
  open,
  readOnly = false,
  catalogs,
  existingMovements,
  onClose,
  onImported,
  onNotify,
}: SubmayorCsvImportModalProps) {
  const [rows, setRows] = useState<SubmayorCsvRow[]>([]);
  const [sourceFileName, setSourceFileName] = useState<string>(DEFAULT_DECEMBER_CSV_NAME);
  const [loadingFile, setLoadingFile] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [cardFilter, setCardFilter] = useState<string>('all');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const loadCsvText = useCallback(
    (text: string, fileName: string) => {
      const result = parseSubmayorCsv(text, catalogs, existingMovements);
      setSourceFileName(fileName);
      setParseError(result.error);
      setRows(result.rows);
      setCardFilter('all');
      setFilterMode('all');
    },
    [catalogs, existingMovements]
  );

  const loadDefaultDecemberCsv = useCallback(async () => {
    setLoadingFile(true);
    setParseError(null);
    try {
      const res = await fetch(DEFAULT_DECEMBER_CSV_URL, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`No se pudo cargar ${DEFAULT_DECEMBER_CSV_NAME} (${res.status}).`);
      }
      const text = await res.text();
      loadCsvText(text, DEFAULT_DECEMBER_CSV_NAME);
    } catch (err) {
      setRows([]);
      setParseError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el archivo adjunto mov_diciembre.csv.'
      );
    } finally {
      setLoadingFile(false);
    }
  }, [loadCsvText]);

  useEffect(() => {
    if (!open) return;
    void loadDefaultDecemberCsv();
    // Load once when opening the modal so manual edits aren't wiped by background snapshots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleLocalFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setLoadingFile(true);
    setParseError(null);
    try {
      const text = await file.text();
      loadCsvText(text, file.name);
    } catch {
      setParseError('No se pudo leer el archivo seleccionado.');
    } finally {
      setLoadingFile(false);
    }
  };

  const updateRowField = (
    rowKey: string,
    patch: Partial<Pick<SubmayorCsvRow, 'fecha' | 'numeroComprobante' | 'selected'>>
  ) => {
    setRows((prev) => {
      const next = prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r));
      if (patch.fecha !== undefined || patch.numeroComprobante !== undefined) {
        // When fixing an error field like date, auto-enable selection once it becomes valid.
        const revalidated = revalidateSubmayorCsvRows(next, catalogs, existingMovements, true);
        return revalidated.map((r) => {
          if (r.rowKey !== rowKey) return r;
          const prevRow = prev.find((p) => p.rowKey === rowKey);
          const hadError = prevRow?.issues.some((i) => i.severity === 'error') ?? false;
          const hasError = r.issues.some((i) => i.severity === 'error');
          if (hadError && !hasError && !r.isDuplicateExisting) {
            return { ...r, selected: true };
          }
          return r;
        });
      }
      return next;
    });
  };

  const summary = useMemo(() => {
    let selectedCount = 0;
    let errorCount = 0;
    let warningOnlyCount = 0;
    let duplicateCount = 0;
    let unmatchedCardCount = 0;
    let selectedCup = 0;
    let selectedLitros = 0;

    for (const r of rows) {
      const hasErr = r.issues.some((i) => i.severity === 'error');
      const hasWarn = r.issues.some((i) => i.severity === 'warning');
      if (hasErr) errorCount += 1;
      else if (hasWarn) warningOnlyCount += 1;
      if (r.isDuplicateExisting) duplicateCount += 1;
      if (!r.tarjetaId) unmatchedCardCount += 1;
      if (r.selected && !hasErr && !r.isDuplicateExisting) {
        selectedCount += 1;
        selectedCup += r.importeCup;
        selectedLitros += r.litros;
      }
    }

    return {
      total: rows.length,
      selectedCount,
      errorCount,
      warningOnlyCount,
      duplicateCount,
      unmatchedCardCount,
      selectedCup,
      selectedLitros,
    };
  }, [rows]);

  const uniqueCards = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) {
      if (!map.has(r.tarjetaRaw)) {
        map.set(
          r.tarjetaRaw,
          r.tarjetaNumero ? `${r.tarjetaRaw} (✓)` : `${r.tarjetaRaw} (No hallada)`
        );
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const visibleRows = useMemo(() => {
    return rows.filter((r) => {
      if (cardFilter !== 'all' && r.tarjetaRaw !== cardFilter) return false;
      const hasErr = r.issues.some((i) => i.severity === 'error');
      const hasWarn = r.issues.some((i) => i.severity === 'warning');
      if (filterMode === 'errors') return hasErr;
      if (filterMode === 'issues') return hasErr || hasWarn;
      if (filterMode === 'ready') return !hasErr && !r.isDuplicateExisting;
      return true;
    });
  }, [rows, filterMode, cardFilter]);

  const allVisibleSelectableChecked = useMemo(() => {
    const selectable = visibleRows.filter(
      (r) => !r.isDuplicateExisting && !r.issues.some((i) => i.severity === 'error')
    );
    return selectable.length > 0 && selectable.every((r) => r.selected);
  }, [visibleRows]);

  const handleToggleAllVisible = () => {
    const targetKeys = new Set(
      visibleRows
        .filter((r) => !r.isDuplicateExisting && !r.issues.some((i) => i.severity === 'error'))
        .map((r) => r.rowKey)
    );
    const nextVal = !allVisibleSelectableChecked;
    setRows((prev) =>
      prev.map((r) => (targetKeys.has(r.rowKey) ? { ...r, selected: nextVal } : r))
    );
  };

  const handleConfirmImport = async () => {
    if (readOnly || submittingRef.current) return;
    const recordsToSave = buildFuelMovementRecordsFromCsvRows(rows, sourceFileName);
    if (recordsToSave.length === 0) {
      onNotify(
        'Sin registros válidos',
        'No hay filas seleccionadas válidas para registrar en Submayor de tarjetas.',
        'warning'
      );
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const saved = await upsertFuelMovementsBatchDb(recordsToSave);
      const skippedCount = rows.length - saved.length;
      onImported(saved, sourceFileName, skippedCount);
      onClose();
    } catch (err) {
      onNotify(
        'Error al importar movimientos',
        formatReadableFirebaseError(err, 'No se pudieron guardar los movimientos en Firebase.'),
        'error'
      );
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const unmatchedCardNumbers = useMemo(() => {
    return [...new Set(rows.filter((r) => !r.tarjetaId).map((r) => r.tarjetaRaw))].sort();
  }, [rows]);

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Importar movimientos a Submayor de tarjetas"
      subtitle={`Archivo actual: ${sourceFileName} · Previsualiza, corrige fechas o comprobantes y registra en bloque en movimientos de combustible`}
      maxWidthClass="max-w-7xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Seleccionados:{' '}
            <strong className="font-semibold text-slate-900">{summary.selectedCount}</strong> de{' '}
            {summary.total} ·{' '}
            <span className="font-mono text-slate-800">{formatMoney(summary.selectedCup)}</span> ·{' '}
            <span className="font-mono text-slate-800">{formatNumber(summary.selectedLitros)} L</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={readOnly || saving || loadingFile || summary.selectedCount === 0}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {saving
                ? 'Registrando...'
                : `Registrar ${summary.selectedCount} movimiento${summary.selectedCount === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Source file bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#EAF3FC]/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
            <span>
              Origen: <strong className="font-mono text-slate-900">{sourceFileName}</strong>
              {rows.length > 0 && ` (${rows.length} filas leídas)`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingFile || saving}
              onClick={() => void loadDefaultDecemberCsv()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFile ? 'animate-spin' : ''}`} />
              Recargar dic. 2026
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleLocalFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={loadingFile || saving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#0B5CAD]/30 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-blue-50 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Cargar otro CSV
            </button>
          </div>
        </div>

        {/* Summary KPI strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">Total filas CSV</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">
              {summary.total}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2">
            <div className="text-[11px] text-emerald-700">Listas / marcadas</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-emerald-900">
              {summary.selectedCount}
            </div>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2">
            <div className="text-[11px] text-red-700">Con error (corregir)</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-red-900">
              {summary.errorCount}
            </div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2">
            <div className="text-[11px] text-amber-800">Con alertas</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-amber-950">
              {summary.warningOnlyCount}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-600">Duplicadas omitidas</div>
            <div className="mt-0.5 text-base font-semibold tabular-nums text-slate-800">
              {summary.duplicateCount}
            </div>
          </div>
        </div>

        {/* Anomaly banners */}
        {parseError && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <p>{parseError}</p>
          </div>
        )}

        {summary.errorCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/80 p-3 text-xs text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">
                Se detectaron {summary.errorCount} fila{summary.errorCount === 1 ? '' : 's'} con
                errores bloqueantes que no se importarán hasta corregirse.
              </p>
              {rows.some((r) => r.issues.some((i) => i.code === 'OLD_DATE' || i.code === 'INVALID_DATE')) && (
                <p>
                  Revisa las fechas marcadas en rojo (por ejemplo, si existe{' '}
                  <strong className="font-mono">1900-01-03</strong> en una fila importada desde
                  Excel) y edita la fecha directamente en la tabla.
                </p>
              )}
              {unmatchedCardNumbers.length > 0 && (
                <p>
                  Tarjetas no encontradas en Generales → Tarjetas:{' '}
                  <strong className="font-mono">{unmatchedCardNumbers.join(', ')}</strong>.
                  Regístralas primero o se omitirán en esta importación.
                </p>
              )}
            </div>
          </div>
        )}

        {summary.warningOnlyCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <p>
              Las filas con alerta (comprobante vacío, comprobante repetido en el CSV o responsable
              en blanco) sí pueden importarse. El sistema calcula los litros automáticamente usando
              el precio vigente de cada combustible en la fecha indicada.
            </p>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="csv-filter-mode" className="text-xs font-medium text-slate-600">
              Mostrar:
            </label>
            <select
              id="csv-filter-mode"
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as FilterMode)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              <option value="all">Todas las filas ({rows.length})</option>
              <option value="issues">Solo con errores o alertas</option>
              <option value="errors">Solo errores bloqueantes ({summary.errorCount})</option>
              <option value="ready">Solo listas para importar</option>
            </select>

            <label htmlFor="csv-card-filter" className="ml-1 text-xs font-medium text-slate-600">
              Tarjeta:
            </label>
            <select
              id="csv-card-filter"
              value={cardFilter}
              onChange={(e) => setCardFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              <option value="all">Todas ({uniqueCards.length})</option>
              {uniqueCards.map(([raw, label]) => (
                <option key={raw} value={raw}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <span className="text-[11px] text-slate-500">
            Mostrando {visibleRows.length} de {rows.length} filas
          </span>
        </div>

        {/* Preview & inline edit table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-9 px-2.5 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todas las filas visibles válidas"
                    checked={allVisibleSelectableChecked}
                    onChange={handleToggleAllVisible}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD]"
                  />
                </th>
                <th className="px-2 py-2 text-left">Fila</th>
                <th className="px-2.5 py-2 text-left">Tarjeta</th>
                <th className="px-2.5 py-2 text-left">Combustible</th>
                <th className="px-2.5 py-2 text-left">Fecha (editable)</th>
                <th className="px-2.5 py-2 text-left">No. Comp. (editable)</th>
                <th className="px-2.5 py-2 text-left">Operación</th>
                <th className="px-2.5 py-2 text-right">Importe (CUP)</th>
                <th className="px-2.5 py-2 text-right">Litros calc.</th>
                <th className="px-2.5 py-2 text-left">Chofer / Resp.</th>
                <th className="min-w-[210px] px-2.5 py-2 text-left">Estado / Alertas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingFile ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-slate-500">
                    Leyendo archivo CSV...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-slate-500">
                    No hay filas que coincidan con el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const hasError = row.issues.some((i) => i.severity === 'error');
                  const hasDateError = row.issues.some(
                    (i) => i.code === 'OLD_DATE' || i.code === 'INVALID_DATE'
                  );
                  const hasWarning = row.issues.some((i) => i.severity === 'warning');
                  const disabledSelect = hasError || row.isDuplicateExisting;

                  return (
                    <tr
                      key={row.rowKey}
                      className={
                        hasError
                          ? 'bg-red-50/50'
                          : row.isDuplicateExisting
                            ? 'bg-slate-50/80 text-slate-500'
                            : hasWarning
                              ? 'bg-amber-50/30'
                              : 'hover:bg-slate-50/60'
                      }
                    >
                      <td className="px-2.5 py-2 text-center align-top">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar fila ${row.csvLine}`}
                          checked={row.selected && !disabledSelect}
                          disabled={disabledSelect}
                          onChange={(e) =>
                            updateRowField(row.rowKey, { selected: e.target.checked })
                          }
                          className="mt-1 h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] disabled:opacity-40"
                        />
                      </td>
                      <td className="px-2 py-2 align-top font-mono text-[11px] text-slate-500">
                        {row.csvLine}
                      </td>
                      <td className="px-2.5 py-2 align-top">
                        <div className="font-mono font-semibold text-slate-900">
                          {row.tarjetaRaw}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {row.vehiculoMatricula ?? (row.matriculaRaw || '—')}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 align-top text-slate-800">
                        <div>{row.combustibleNombre ?? row.combustibleRaw}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {row.precioAplicado > 0
                            ? `${formatNumber(row.precioAplicado)} $/L`
                            : 'Sin precio'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 align-top">
                        <input
                          type="date"
                          aria-label={`Fecha fila ${row.csvLine}`}
                          value={/^\d{4}-\d{2}-\d{2}$/.test(row.fecha) ? row.fecha : ''}
                          onChange={(e) =>
                            updateRowField(row.rowKey, { fecha: e.target.value })
                          }
                          className={`rounded border px-1.5 py-1 font-mono text-[11px] ${
                            hasDateError
                              ? 'border-red-400 bg-red-50 text-red-900 focus:border-red-600'
                              : 'border-slate-300 bg-white text-slate-800'
                          }`}
                        />
                      </td>
                      <td className="px-2.5 py-2 align-top">
                        <input
                          type="text"
                          aria-label={`Comprobante fila ${row.csvLine}`}
                          placeholder="Sin comp."
                          value={row.numeroComprobante}
                          onChange={(e) =>
                            updateRowField(row.rowKey, { numeroComprobante: e.target.value })
                          }
                          className={`w-24 rounded border px-1.5 py-1 font-mono text-[11px] ${
                            !row.numeroComprobante.trim()
                              ? 'border-amber-300 bg-amber-50/50 text-slate-800'
                              : 'border-slate-300 bg-white text-slate-800'
                          }`}
                        />
                      </td>
                      <td className="px-2.5 py-2 align-top font-medium">
                        <span
                          className={
                            row.tipoOperacion === 'Carga' ? 'text-emerald-700' : 'text-slate-800'
                          }
                        >
                          {row.tipoOperacion}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-right align-top font-mono tabular-nums text-slate-900">
                        {formatNumber(row.importeCup)}
                      </td>
                      <td className="px-2.5 py-2 text-right align-top font-mono tabular-nums text-slate-700">
                        {formatNumber(row.litros)}
                      </td>
                      <td className="px-2.5 py-2 align-top text-slate-700">
                        <div>{row.choferNombre ?? (row.responsableRaw || '—')}</div>
                        {row.responsableRaw && row.choferNombre && row.responsableRaw !== row.choferNombre && (
                          <div className="text-[10px] text-slate-400">CSV: {row.responsableRaw}</div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 align-top">
                        {row.issues.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Lista
                          </span>
                        ) : (
                          <ul className="space-y-0.5 text-[11px] leading-snug">
                            {row.issues.map((issue, idx) => (
                              <li
                                key={`${row.rowKey}-${issue.code}-${idx}`}
                                className={
                                  issue.severity === 'error' ? 'text-red-700 font-medium' : 'text-amber-800'
                                }
                              >
                                {issue.severity === 'error' ? 'Error: ' : 'Alerta: '}
                                {issue.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
