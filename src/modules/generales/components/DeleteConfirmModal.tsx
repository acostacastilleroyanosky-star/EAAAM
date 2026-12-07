import { useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { isSupabaseConfigured } from '../../../services/supabaseClient';

interface DeleteConfirmModalProps {
  open: boolean;
  entityLabel: string;
  recordLabel: string;
  blockingReason: string | null;
  cascadeWarning: string | null;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

export function DeleteConfirmModal({
  open,
  entityLabel,
  recordLabel,
  blockingReason,
  cascadeWarning,
  onClose,
  onConfirm,
}: DeleteConfirmModalProps) {
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={blockingReason ? `No se puede eliminar ${entityLabel}` : `Confirmar eliminación`}
      subtitle="Validación de integridad referencial en catálogos maestros"
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {blockingReason ? 'Entendido' : 'Cancelar'}
          </button>
          {!blockingReason && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirm()}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {deleting ? 'Eliminando...' : 'Eliminar registro'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-xs text-slate-600">
        {blockingReason ? (
          <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Registro con dependencias activas: {recordLabel}</p>
              <p className="leading-relaxed">{blockingReason}</p>
            </div>
          </div>
        ) : (
          <>
            <p className="leading-relaxed text-slate-700">
              ¿Deseas eliminar el siguiente registro de{' '}
              <strong className="font-semibold text-slate-900">{entityLabel}</strong>?
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-medium text-slate-900">
              {recordLabel}
            </div>
            {cascadeWarning && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p className="leading-relaxed">{cascadeWarning}</p>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              {isSupabaseConfigured
                ? 'Esta acción eliminará el registro permanentemente en Supabase.'
                : 'Esta acción actualiza únicamente los datos de demostración en memoria.'}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
