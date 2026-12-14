import { AlertTriangle, ArrowLeft, Check, X } from 'lucide-react';
import { getModuleById, getSubmoduleById } from '../../config/navigation';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { ModuleId, SubmoduleId } from '../../types/navigation';

interface ConcurrentEditorModalProps {
  open: boolean;
  moduleId: ModuleId;
  submoduleId: SubmoduleId | null;
  activeWriters: UserPresenceRecord[];
  onReturnToDashboard: () => void;
  onContinue: () => void;
}

export function ConcurrentEditorModal({
  open,
  moduleId,
  submoduleId,
  activeWriters,
  onReturnToDashboard,
  onContinue,
}: ConcurrentEditorModalProps) {
  if (!open || activeWriters.length === 0) return null;

  const moduleMeta = getModuleById(moduleId);
  const subMeta = getSubmoduleById(moduleId, submoduleId);
  const locationLabel = subMeta ? `${moduleMeta.label} / ${subMeta.label}` : moduleMeta.label;
  const isSingle = activeWriters.length === 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="concurrent-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-emerald-200/90 bg-white/90 p-6 shadow-2xl backdrop-blur-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100/90 text-amber-700">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="concurrent-editor-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Edición concurrente detectada
              </h2>
              <p className="mt-0.5 text-xs font-medium text-slate-600">{locationLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onContinue}
            aria-label="Cerrar aviso"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100/80 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/75 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
            {isSingle
              ? 'Usuario activo con permisos de modificación'
              : 'Usuarios activos con permisos de modificación'}
          </p>
          <ul className="mt-2 space-y-2">
            {activeWriters.map((writer) => (
              <li
                key={writer.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-white/85 px-3 py-2 text-xs shadow-2xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  </span>
                  <span className="truncate font-semibold text-slate-900">
                    {writer.displayName}
                  </span>
                </div>
                {writer.roleLabel && (
                  <span className="shrink-0 text-[11px] font-medium text-slate-500">
                    {writer.roleLabel}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-700">
          En este momento {isSingle ? 'este usuario se encuentra' : 'estos usuarios se encuentran'}{' '}
          trabajando en este mismo apartado con privilegios de escritura. Para evitar posibles
          conflictos o superposición al guardar información compartida, se recomienda esperar unos
          instantes o coordinar previamente antes de realizar modificaciones.
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white/90 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Check className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Entendido, continuar
          </button>
          <button
            type="button"
            onClick={onReturnToDashboard}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#162B49]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Volver al Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
