import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, Settings, Wrench } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { isMetroRoto, type ServicioElectricoRecord } from '../../../types/generales';

interface MetroConfigModalProps {
  open: boolean;
  services: ServicioElectricoRecord[];
  onClose: () => void;
  onSave: (updates: Array<{ id: string; metroRoto: boolean }>) => Promise<boolean>;
}

export function MetroConfigModal({
  open,
  services,
  onClose,
  onSave,
}: MetroConfigModalProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'operativo' | 'roto'>('todos');
  const [draftBrokenMap, setDraftBrokenMap] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, boolean> = {};
    services.forEach((s) => {
      initial[s.id] = isMetroRoto(s);
    });
    setDraftBrokenMap(initial);
    setSearch('');
    setStatusFilter('todos');
    setSubmitting(false);
  }, [open, services]);

  const changes = useMemo(() => {
    const list: Array<{ id: string; metroRoto: boolean }> = [];
    services.forEach((s) => {
      const nextVal = Boolean(draftBrokenMap[s.id]);
      if (nextVal !== isMetroRoto(s)) {
        list.push({ id: s.id, metroRoto: nextVal });
      }
    });
    return list;
  }, [services, draftBrokenMap]);

  const stats = useMemo(() => {
    let broken = 0;
    services.forEach((s) => {
      if (draftBrokenMap[s.id]) broken += 1;
    });
    return {
      total: services.length,
      broken,
      operational: services.length - broken,
    };
  }, [services, draftBrokenMap]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      const isBroken = Boolean(draftBrokenMap[s.id]);
      if (statusFilter === 'operativo' && isBroken) return false;
      if (statusFilter === 'roto' && !isBroken) return false;
      if (!q) return true;
      const haystack = `${s.nombreServicio} ${s.municipio} ${s.ruta} ${s.folio} ${s.numeroMetroActivo}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [services, draftBrokenMap, statusFilter, search]);

  const handleToggle = (id: string) => {
    setDraftBrokenMap((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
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
      subtitle="Indica qué servicios eléctricos tienen el metro roto para excluirlos de solicitud de lecturas y Alertas informativas"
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950">
          <div className="flex items-center gap-2">
            <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Al marcar un servicio con <strong>metro roto</strong>, el sistema no solicitará nuevas lecturas ni lo mostrará en <strong>Alertas informativas</strong>.
            </span>
          </div>
          <span className="font-mono text-[11px] font-medium text-amber-900">
            {stats.operational} operativos · {stats.broken} rotos
          </span>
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
            onChange={(e) => setStatusFilter(e.target.value as 'todos' | 'operativo' | 'roto')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="todos">Todos ({stats.total})</option>
            <option value="operativo">Metro operativo ({stats.operational})</option>
            <option value="roto">Metro roto ({stats.broken})</option>
          </select>
        </div>

        <div className="max-h-[380px] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
          {filteredServices.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {services.length === 0
                ? 'No hay servicios eléctricos registrados en Generales.'
                : 'No hay servicios que coincidan con el filtro seleccionado.'}
            </div>
          ) : (
            filteredServices.map((s) => {
              const isBroken = Boolean(draftBrokenMap[s.id]);
              return (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                    isBroken ? 'bg-amber-50/50' : 'bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{s.nombreServicio}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {s.municipio} · Ruta <span className="font-mono">{s.ruta}</span> · Folio{' '}
                      <span className="font-mono">{s.folio}</span>
                      {s.numeroMetroActivo ? (
                        <>
                          {' '}· Metro <span className="font-mono">{s.numeroMetroActivo}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isBroken}
                    disabled={submitting}
                    onClick={() => handleToggle(s.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                      isBroken
                        ? 'border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200/70'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70'
                    }`}
                  >
                    {isBroken ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                        Metro roto
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Metro operativo
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
