import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Gauge,
  History,
  Search,
  Settings,
  Zap,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { round2 } from '../../../services/electricidadEngine';
import {
  buildUpdatedEstacionConfigRecord,
  sortEficienciaHistoryChronologically,
  validateOperacionEstacionConfig,
} from '../../../services/operacionesEngine';
import type { ServicioElectricoRecord } from '../../../types/generales';
import {
  getOperacionActividadLabel,
  type OperacionEstacionConfigRecord,
} from '../../../types/operaciones';
import { formatFullAuditDateTime } from '../../../utils/auditFormat';
import { formatNumber } from '../../../utils/numberFormat';

interface StationDraft {
  potenciaKw: string;
  eficienciaMotorPct: string;
  fechaEficiencia: string;
  motivo: string;
}

interface BombasConfigModalProps {
  open: boolean;
  services: ServicioElectricoRecord[];
  configs: OperacionEstacionConfigRecord[];
  currentUserLabel?: string;
  readOnly?: boolean;
  onClose: () => void;
  onSave: (
    updatedRecords: OperacionEstacionConfigRecord[],
    summaryMeta: { totalChanged: number; historyEntriesAdded: number }
  ) => Promise<boolean>;
}

export function BombasConfigModal({
  open,
  services,
  configs,
  currentUserLabel = 'Usuario EAAAM',
  readOnly = false,
  onClose,
  onSave,
}: BombasConfigModalProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todas' | 'configuradas' | 'pendientes'>('todas');
  const [drafts, setDrafts] = useState<Record<string, StationDraft>>({});
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  const configById = useMemo(
    () => new Map(configs.map((c) => [c.servicioId || c.id, c])),
    [configs]
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const todayIso = new Date().toISOString().slice(0, 10);
    const initial: Record<string, StationDraft> = {};
    services.forEach((svc) => {
      const existing = configById.get(svc.id);
      initial[svc.id] = {
        potenciaKw: existing ? String(round2(existing.potenciaKw)) : '',
        eficienciaMotorPct: existing ? String(round2(existing.eficienciaMotorPct)) : '',
        fechaEficiencia: existing?.fechaEficiencia || todayIso,
        motivo: '',
      };
    });
    setDrafts(initial);
    setSearch('');
    setStatusFilter('todas');
    setExpandedHistoryIds(new Set());
    setSubmitting(false);
  }, [open, services, configById]);

  const toggleHistory = (servicioId: string) => {
    setExpandedHistoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(servicioId)) next.delete(servicioId);
      else next.add(servicioId);
      return next;
    });
  };

  const updateDraft = (servicioId: string, patch: Partial<StationDraft>) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    setDrafts((prev) => {
      const current = prev[servicioId] ?? {
        potenciaKw: '',
        eficienciaMotorPct: '',
        fechaEficiencia: todayIso,
        motivo: '',
      };
      return {
        ...prev,
        [servicioId]: { ...current, ...patch },
      };
    });
  };

  const evaluation = useMemo(() => {
    const rowErrors: Record<string, Record<string, string>> = {};
    const changedRecords: OperacionEstacionConfigRecord[] = [];
    let historyEntriesAdded = 0;
    let hasErrors = false;
    let configuradas = 0;
    let conPotencia = 0;
    let conEficiencia = 0;

    services.forEach((svc) => {
      const existing = configById.get(svc.id);
      if (existing) configuradas += 1;
      if (existing && existing.potenciaKw > 0) conPotencia += 1;
      if (existing && existing.eficienciaMotorPct > 0) conEficiencia += 1;

      const draft = drafts[svc.id];
      if (!draft) return;

      const bothBlank =
        draft.potenciaKw.trim() === '' && draft.eficienciaMotorPct.trim() === '';
      // Si la estación nunca se ha configurado y ambos campos siguen vacíos, no exige guardar
      if (!existing && bothBlank) return;

      const parsedPot =
        draft.potenciaKw.trim() === '' ? Number.NaN : Number(draft.potenciaKw);
      const parsedEff =
        draft.eficienciaMotorPct.trim() === ''
          ? Number.NaN
          : Number(draft.eficienciaMotorPct);

      const validation = validateOperacionEstacionConfig({
        potenciaKw: parsedPot,
        eficienciaMotorPct: parsedEff,
        fechaEficiencia: draft.fechaEficiencia,
        motivo: draft.motivo,
      });

      if (!validation.valid) {
        rowErrors[svc.id] = validation.errors;
        hasErrors = true;
        return;
      }

      const built = buildUpdatedEstacionConfigRecord({
        servicioId: svc.id,
        existing,
        potenciaKw: parsedPot,
        eficienciaMotorPct: parsedEff,
        fechaEficiencia: draft.fechaEficiencia,
        motivo: draft.motivo,
        actorName: currentUserLabel,
      });

      if (built.changed) {
        changedRecords.push(built.record);
        if (built.historyEntryAdded) historyEntriesAdded += 1;
      }
    });

    return {
      rowErrors,
      changedRecords,
      historyEntriesAdded,
      hasErrors,
      stats: {
        total: services.length,
        configuradas,
        pendientes: Math.max(0, services.length - configuradas),
        conPotencia,
        conEficiencia,
      },
    };
  }, [services, configById, drafts, currentUserLabel]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      const hasConfig = configById.has(svc.id);
      if (statusFilter === 'configuradas' && !hasConfig) return false;
      if (statusFilter === 'pendientes' && hasConfig) return false;
      if (!q) return true;
      const haystack =
        `${svc.nombreServicio} ${svc.municipio} ${svc.ruta} ${svc.folio} ${svc.actividad ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [services, configById, statusFilter, search]);

  const handleConfirm = async () => {
    if (readOnly) {
      onClose();
      return;
    }
    if (submitting || evaluation.hasErrors) return;
    if (evaluation.changedRecords.length === 0) {
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onSave(evaluation.changedRecords, {
        totalChanged: evaluation.changedRecords.length,
        historyEntriesAdded: evaluation.historyEntriesAdded,
      });
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Configuración técnica de bombas"
      subtitle="Define la potencia nominal (kW) y la eficiencia del motor (%) por estación con histórico fechado de cambios"
      onClose={() => {
        if (!submitting) onClose();
      }}
      maxWidthClass="max-w-4xl"
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {readOnly ? 'Cerrar' : 'Cancelar'}
          </button>
          {!readOnly && (
            <button
              type="button"
              disabled={submitting || evaluation.hasErrors}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting
                ? 'Guardando...'
                : evaluation.changedRecords.length > 0
                  ? `Guardar cambios (${evaluation.changedRecords.length})`
                  : 'Listo'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-[11px] text-blue-950">
          <div className="flex items-start gap-2">
            <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
            <p className="leading-relaxed">
              Cada vez que actualices la <strong>eficiencia del motor (%)</strong>, la{' '}
              <strong>potencia (kW)</strong> o su <strong>fecha de vigencia</strong>, se registrará automáticamente una nueva entrada en el histórico de la estación para conservar la trazabilidad de cambios y facilitar cálculos energéticos posteriores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-blue-200/70 pt-2 font-mono text-[11px] font-medium text-blue-900">
            <span>Estaciones: {evaluation.stats.total}</span>
            <span>Configuradas: {evaluation.stats.configuradas}</span>
            <span>Pendientes: {evaluation.stats.pendientes}</span>
            <span>Con potencia &gt;0 kW: {evaluation.stats.conPotencia}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Buscar estación de bombeo"
              placeholder="Buscar por estación, municipio, ruta o folio..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar estaciones por estado de configuración"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'todas' | 'configuradas' | 'pendientes')
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="todas">Todas ({evaluation.stats.total})</option>
            <option value="configuradas">Configuradas ({evaluation.stats.configuradas})</option>
            <option value="pendientes">Pendientes ({evaluation.stats.pendientes})</option>
          </select>
        </div>

        <div className="max-h-[450px] divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-white">
          {filteredServices.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {services.length === 0
                ? 'No hay estaciones de bombeo o rebombeo configuradas en Generales.'
                : 'No hay estaciones que coincidan con el filtro seleccionado.'}
            </div>
          ) : (
            filteredServices.map((svc) => {
              const existing = configById.get(svc.id);
              const draft = drafts[svc.id] ?? {
                potenciaKw: '',
                eficienciaMotorPct: '',
                fechaEficiencia: new Date().toISOString().slice(0, 10),
                motivo: '',
              };
              const errors = evaluation.rowErrors[svc.id] ?? {};
              const historyList = existing
                ? sortEficienciaHistoryChronologically(existing.historialEficiencia ?? []).reverse()
                : [];
              const historyOpen = expandedHistoryIds.has(svc.id);

              const hasRowChanged =
                !existing
                  ? draft.potenciaKw.trim() !== '' || draft.eficienciaMotorPct.trim() !== ''
                  : String(round2(existing.potenciaKw)) !== draft.potenciaKw.trim() ||
                    String(round2(existing.eficienciaMotorPct)) !== draft.eficienciaMotorPct.trim() ||
                    existing.fechaEficiencia !== draft.fechaEficiencia.trim();

              return (
                <div
                  key={svc.id}
                  className={`space-y-3 px-4 py-3.5 text-xs transition-colors ${
                    Object.keys(errors).length > 0
                      ? 'bg-red-50/40'
                      : hasRowChanged
                        ? 'bg-blue-50/40'
                        : existing
                          ? 'bg-white'
                          : 'bg-amber-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-slate-900">{svc.nombreServicio}</p>
                        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          {getOperacionActividadLabel(svc.actividad)}
                        </span>
                        {existing ? (
                          <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-800">
                            {formatNumber(existing.potenciaKw)} kW · {formatNumber(existing.eficienciaMotorPct)}%
                          </span>
                        ) : (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Sin configurar
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {svc.municipio} · Ruta <span className="font-mono">{svc.ruta}</span> · Folio{' '}
                        <span className="font-mono">{svc.folio}</span>
                        {existing?.fechaEficiencia ? (
                          <>
                            {' '}
                            · Vigente desde{' '}
                            <span className="font-mono text-slate-700">
                              {existing.fechaEficiencia}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    {historyList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleHistory(svc.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <History className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                        Histórico ({historyList.length})
                        {historyOpen ? (
                          <ChevronUp className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`pot-${svc.id}`}
                        className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-700"
                      >
                        <Zap className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                        Potencia (kW)
                      </label>
                      <input
                        id={`pot-${svc.id}`}
                        type="number"
                        step="0.01"
                        min="0"
                        max="100000"
                        disabled={submitting || readOnly}
                        value={draft.potenciaKw}
                        onChange={(e) =>
                          updateDraft(svc.id, { potenciaKw: e.target.value })
                        }
                        placeholder="Ej. 75.00"
                        className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 ${
                          errors.potenciaKw
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-300 focus:border-blue-600'
                        }`}
                      />
                      {errors.potenciaKw && (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-red-600">
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {errors.potenciaKw}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`eff-${svc.id}`}
                        className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-700"
                      >
                        <Gauge className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                        Eficiencia motor (%)
                      </label>
                      <input
                        id={`eff-${svc.id}`}
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        disabled={submitting || readOnly}
                        value={draft.eficienciaMotorPct}
                        onChange={(e) =>
                          updateDraft(svc.id, { eficienciaMotorPct: e.target.value })
                        }
                        placeholder="Ej. 92.50"
                        className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 ${
                          errors.eficienciaMotorPct
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-300 focus:border-blue-600'
                        }`}
                      />
                      {errors.eficienciaMotorPct && (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-red-600">
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {errors.eficienciaMotorPct}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`fch-${svc.id}`}
                        className="mb-1 block text-[11px] font-medium text-slate-700"
                      >
                        Fecha de vigencia
                      </label>
                      <input
                        id={`fch-${svc.id}`}
                        type="date"
                        disabled={submitting || readOnly}
                        value={draft.fechaEficiencia}
                        onChange={(e) =>
                          updateDraft(svc.id, { fechaEficiencia: e.target.value })
                        }
                        className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 ${
                          errors.fechaEficiencia
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-300 focus:border-blue-600'
                        }`}
                      />
                      {errors.fechaEficiencia && (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-red-600">
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {errors.fechaEficiencia}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`mot-${svc.id}`}
                        className="mb-1 block text-[11px] font-medium text-slate-700"
                      >
                        Motivo (opcional)
                      </label>
                      <input
                        id={`mot-${svc.id}`}
                        type="text"
                        maxLength={300}
                        disabled={submitting || readOnly}
                        value={draft.motivo}
                        onChange={(e) =>
                          updateDraft(svc.id, { motivo: e.target.value })
                        }
                        placeholder="Ej. Rebobinado / medición"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600"
                      />
                      {errors.motivo && (
                        <p className="mt-0.5 text-[10px] font-medium text-red-600">
                          {errors.motivo}
                        </p>
                      )}
                    </div>
                  </div>

                  {historyOpen && historyList.length > 0 && (
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/80">
                      <div className="border-b border-slate-200 bg-slate-100/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Histórico de cambios de eficiencia y potencia
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500">
                              <th className="px-3 py-1.5 text-left">Fecha vigencia</th>
                              <th className="px-3 py-1.5 text-right">Eficiencia motor</th>
                              <th className="px-3 py-1.5 text-right">Potencia</th>
                              <th className="px-3 py-1.5 text-left">Motivo</th>
                              <th className="px-3 py-1.5 text-left">Registrado por</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 bg-white">
                            {historyList.map((entry) => (
                              <tr key={entry.id}>
                                <td className="px-3 py-1.5 font-mono font-medium text-slate-900">
                                  {entry.fecha}
                                </td>
                                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-800">
                                  {entry.eficienciaAnteriorPct !== null ? (
                                    <>
                                      <span className="text-slate-400">
                                        {formatNumber(entry.eficienciaAnteriorPct)}% →{' '}
                                      </span>
                                      <span className="font-semibold text-[#084685]">
                                        {formatNumber(entry.eficienciaNuevaPct)}%
                                      </span>
                                    </>
                                  ) : (
                                    <span className="font-semibold text-[#084685]">
                                      {formatNumber(entry.eficienciaNuevaPct)}%
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700">
                                  {entry.potenciaKwAnterior !== null &&
                                  entry.potenciaKwAnterior !== entry.potenciaKwNueva ? (
                                    <>
                                      <span className="text-slate-400">
                                        {formatNumber(entry.potenciaKwAnterior)} →{' '}
                                      </span>
                                      {formatNumber(entry.potenciaKwNueva)} kW
                                    </>
                                  ) : (
                                    `${formatNumber(entry.potenciaKwNueva)} kW`
                                  )}
                                </td>
                                <td className="px-3 py-1.5 text-slate-600">
                                  {entry.motivo || '—'}
                                </td>
                                <td className="px-3 py-1.5 text-[10px] text-slate-500">
                                  <span className="font-medium text-slate-700">
                                    {entry.changedBy || 'Sistema'}
                                  </span>{' '}
                                  · {formatFullAuditDateTime(entry.changedAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
