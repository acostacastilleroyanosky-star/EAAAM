import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  PowerOff,
  RefreshCw,
  Search,
  Settings,
  Wrench,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  SERVICIO_ELECTRICO_ESTADOS_METRO,
  getServicioEstadoMetro,
  isAutoMaintainedEstadoMetro,
  type ServicioElectricoEstadoMetro,
  type ServicioElectricoRecord,
} from '../../../types/generales';

export interface MetroConfigUpdateItem {
  id: string;
  estadoMetro: ServicioElectricoEstadoMetro;
  previousEstado: ServicioElectricoEstadoMetro;
  permitirAjusteManualPendiente: boolean;
  numeroMetroActivo?: string;
  replacedMeter?: boolean;
}

interface MetroConfigModalProps {
  open: boolean;
  services: ServicioElectricoRecord[];
  onClose: () => void;
  onSave: (updates: MetroConfigUpdateItem[]) => Promise<boolean>;
}

const ESTADO_STYLES: Record<
  ServicioElectricoEstadoMetro,
  {
    rowBg: string;
    selectCls: string;
  }
> = {
  operativo: {
    rowBg: 'bg-white hover:bg-slate-50/70',
    selectCls: 'border-emerald-200 bg-emerald-50 text-emerald-900 focus:border-emerald-500',
  },
  defectuoso: {
    rowBg: 'bg-amber-50/50',
    selectCls: 'border-amber-300 bg-amber-100 text-amber-950 focus:border-amber-500',
  },
  no_metrado: {
    rowBg: 'bg-slate-50/70',
    selectCls: 'border-slate-300 bg-slate-100 text-slate-800 focus:border-slate-500',
  },
  sin_servicio: {
    rowBg: 'bg-rose-50/40',
    selectCls: 'border-rose-300 bg-rose-100 text-rose-950 focus:border-rose-500',
  },
};

function renderEstadoIcon(estado: ServicioElectricoEstadoMetro) {
  switch (estado) {
    case 'operativo':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />;
    case 'defectuoso':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />;
    case 'no_metrado':
      return <Ban className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />;
    case 'sin_servicio':
      return <PowerOff className="h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden="true" />;
  }
}

export function MetroConfigModal({
  open,
  services,
  onClose,
  onSave,
}: MetroConfigModalProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | ServicioElectricoEstadoMetro>('todos');
  const [draftStateMap, setDraftStateMap] = useState<Record<string, ServicioElectricoEstadoMetro>>({});
  const [draftReplacedMap, setDraftReplacedMap] = useState<Record<string, boolean>>({});
  const [draftMetroNumMap, setDraftMetroNumMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialStates: Record<string, ServicioElectricoEstadoMetro> = {};
    const initialMetroNums: Record<string, string> = {};
    services.forEach((s) => {
      initialStates[s.id] = getServicioEstadoMetro(s);
      initialMetroNums[s.id] = s.numeroMetroActivo ?? '';
    });
    setDraftStateMap(initialStates);
    setDraftReplacedMap({});
    setDraftMetroNumMap(initialMetroNums);
    setSearch('');
    setStatusFilter('todos');
    setSubmitting(false);
  }, [open, services]);

  const changes = useMemo<MetroConfigUpdateItem[]>(() => {
    const list: MetroConfigUpdateItem[] = [];
    services.forEach((s) => {
      const previousEstado = getServicioEstadoMetro(s);
      const nextEstado = draftStateMap[s.id] ?? previousEstado;
      const replacedMeter = Boolean(draftReplacedMap[s.id]);
      const nextMetroNum = (draftMetroNumMap[s.id] ?? s.numeroMetroActivo ?? '').trim().toUpperCase();
      const metroChanged = replacedMeter && nextMetroNum !== (s.numeroMetroActivo ?? '').trim().toUpperCase();

      if (nextEstado !== previousEstado || metroChanged || replacedMeter) {
        const reactivatedFromAuto =
          isAutoMaintainedEstadoMetro(previousEstado) && nextEstado === 'operativo';
        list.push({
          id: s.id,
          estadoMetro: nextEstado,
          previousEstado,
          permitirAjusteManualPendiente:
            nextEstado === 'operativo'
              ? reactivatedFromAuto || replacedMeter || Boolean(s.permitirAjusteManualPendiente)
              : false,
          ...(metroChanged ? { numeroMetroActivo: nextMetroNum } : {}),
          ...(replacedMeter ? { replacedMeter: true } : {}),
        });
      }
    });
    return list;
  }, [services, draftStateMap, draftReplacedMap, draftMetroNumMap]);

  const stats = useMemo(() => {
    const counts: Record<ServicioElectricoEstadoMetro, number> = {
      operativo: 0,
      defectuoso: 0,
      no_metrado: 0,
      sin_servicio: 0,
    };
    services.forEach((s) => {
      const st = draftStateMap[s.id] ?? getServicioEstadoMetro(s);
      counts[st] += 1;
    });
    return {
      total: services.length,
      ...counts,
    };
  }, [services, draftStateMap]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const st = draftStateMap[s.id] ?? getServicioEstadoMetro(s);
      if (statusFilter !== 'todos' && st !== statusFilter) return false;
      if (!q) return true;
      const haystack =
        `${s.nombreServicio} ${s.municipio} ${s.ruta} ${s.folio} ${s.numeroMetroActivo}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [services, draftStateMap, statusFilter, search]);

  const handleStateChange = (id: string, nextEstado: ServicioElectricoEstadoMetro) => {
    setDraftStateMap((prev) => ({
      ...prev,
      [id]: nextEstado,
    }));
    if (nextEstado !== 'operativo') {
      setDraftReplacedMap((prev) => {
        if (!prev[id]) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
  };

  const handleConfirm = async () => {
    if (submitting) return;
    if (changes.length === 0) {
      onClose();
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onSave(changes);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Configuración de metros contadores"
      subtitle="Define el estado operativo de cada servicio eléctrico y el comportamiento de sus autolecturas diarias"
      onClose={() => {
        if (!submitting) onClose();
      }}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting
              ? 'Guardando...'
              : changes.length > 0
                ? `Guardar cambios (${changes.length})`
                : 'Listo'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-[11px] text-blue-950">
          <div className="flex items-start gap-2">
            <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
            <div className="space-y-1">
              <p>
                <strong>Metro defectuoso</strong> y <strong>Sin servicio</strong>: el sistema conserva y registra automáticamente cada día la última lectura registrada. Al volver a <strong>Metro operativo</strong> podrás reanudar la captura manual aunque los valores no coincidan con los anteriores o reemplazar el metro.
              </p>
              <p>
                <strong>No metrado</strong>: no exige autolecturas diarias ni se incluye en alertas o pendientes.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-blue-200/70 pt-2 font-mono text-[11px] font-medium text-blue-900">
            <span>Operativos: {stats.operativo}</span>
            <span>Defectuosos: {stats.defectuoso}</span>
            <span>No metrados: {stats.no_metrado}</span>
            <span>Sin servicio: {stats.sin_servicio}</span>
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
              aria-label="Buscar servicio eléctrico"
              placeholder="Buscar por servicio, municipio, folio o número de metro..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por estado del metro"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'todos' | ServicioElectricoEstadoMetro)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="todos">Todos ({stats.total})</option>
            <option value="operativo">Metro operativo ({stats.operativo})</option>
            <option value="defectuoso">Metro defectuoso ({stats.defectuoso})</option>
            <option value="no_metrado">No metrado ({stats.no_metrado})</option>
            <option value="sin_servicio">Sin servicio ({stats.sin_servicio})</option>
          </select>
        </div>

        <div className="max-h-[390px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {filteredServices.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {services.length === 0
                ? 'No hay servicios eléctricos registrados en Generales.'
                : 'No hay servicios que coincidan con el filtro seleccionado.'}
            </div>
          ) : (
            filteredServices.map((s) => {
              const originalEstado = getServicioEstadoMetro(s);
              const draftEstado = draftStateMap[s.id] ?? originalEstado;
              const style = ESTADO_STYLES[draftEstado];
              const isReactivatedToOperativo =
                isAutoMaintainedEstadoMetro(originalEstado) && draftEstado === 'operativo';
              const isReplaced = Boolean(draftReplacedMap[s.id]);

              return (
                <div
                  key={s.id}
                  className={`space-y-2.5 px-4 py-3 text-xs transition-colors ${style.rowBg}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{s.nombreServicio}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {s.municipio} · Ruta <span className="font-mono">{s.ruta}</span> · Folio{' '}
                        <span className="font-mono">{s.folio}</span>
                        {s.numeroMetroActivo ? (
                          <>
                            {' '}
                            · Metro <span className="font-mono">{s.numeroMetroActivo}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {renderEstadoIcon(draftEstado)}
                      <select
                        aria-label={`Estado del metro para ${s.nombreServicio}`}
                        disabled={submitting}
                        value={draftEstado}
                        onChange={(e) =>
                          handleStateChange(s.id, e.target.value as ServicioElectricoEstadoMetro)
                        }
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium focus:outline-none disabled:opacity-60 ${style.selectCls}`}
                      >
                        {SERVICIO_ELECTRICO_ESTADOS_METRO.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isReactivatedToOperativo && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/80 p-3 text-[11px] text-blue-950 space-y-2">
                      <div className="flex items-start gap-2">
                        <RefreshCw
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5CAD]"
                          aria-hidden="true"
                        />
                        <p>
                          Al pasar a <strong>Metro operativo</strong> podrás registrar lecturas manuales aunque no coincidan con las anteriores.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 pl-5">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={isReplaced}
                            disabled={submitting}
                            onChange={(e) =>
                              setDraftReplacedMap((prev) => ({
                                ...prev,
                                [s.id]: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                          />
                          ¿Se reemplazó con un metro nuevo?
                        </label>
                        {isReplaced && (
                          <input
                            type="text"
                            aria-label={`Nuevo número de metro para ${s.nombreServicio}`}
                            value={draftMetroNumMap[s.id] ?? ''}
                            disabled={submitting}
                            maxLength={60}
                            onChange={(e) =>
                              setDraftMetroNumMap((prev) => ({
                                ...prev,
                                [s.id]: e.target.value,
                              }))
                            }
                            placeholder="Nuevo No. de Metro (opcional)"
                            className="min-w-[180px] flex-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 font-mono text-[11px] uppercase text-slate-900 placeholder:normal-case placeholder:font-sans focus:border-blue-600 focus:outline-none"
                          />
                        )}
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
