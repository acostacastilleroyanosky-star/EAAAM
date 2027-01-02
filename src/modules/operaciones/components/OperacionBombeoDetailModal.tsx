import { History, Pencil } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { round2 } from '../../../services/electricidadEngine';
import type { ServicioElectricoRecord } from '../../../types/generales';
import {
  getOperacionActividadLabel,
  type OperacionBombeoRecord,
} from '../../../types/operaciones';
import { formatFullAuditDateTime } from '../../../utils/auditFormat';
import { formatNumber } from '../../../utils/numberFormat';

interface OperacionBombeoDetailModalProps {
  open: boolean;
  record: OperacionBombeoRecord | null;
  service: ServicioElectricoRecord | undefined;
  readOnly?: boolean;
  onClose: () => void;
  onEdit: (record: OperacionBombeoRecord) => void;
  onFilterStation: (servicioId: string) => void;
}

export function OperacionBombeoDetailModal({
  open,
  record,
  service,
  readOnly = false,
  onClose,
  onEdit,
  onFilterStation,
}: OperacionBombeoDetailModalProps) {
  if (!open || !record) return null;

  const pctDia = round2((record.horasBombeo / 24) * 100);
  const actividadLabel = service
    ? getOperacionActividadLabel(service.actividad)
    : 'Estación';

  return (
    <Modal
      open={open}
      title={service?.nombreServicio ?? 'Registro de bombeo diario'}
      subtitle={`Operación del ${record.fecha} · Folio ${service?.folio ?? '—'}`}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => onFilterStation(record.servicioId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Ver historial de la estación
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => onEdit(record)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Editar registro
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
          <div>
            <p className="text-[11px] font-medium text-blue-900/80">Total de horas bombeadas</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#084685]">
              {formatNumber(record.horasBombeo)} <span className="text-sm font-semibold">h</span>
            </p>
          </div>
          <div className="flex flex-col justify-center">
            <p className="text-[11px] font-medium text-blue-900/80">Disponibilidad diaria (base 24 h)</p>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-blue-200/80">
                <div
                  className="h-full rounded-full bg-[#0B5CAD]"
                  style={{ width: `${Math.min(100, Math.max(0, pctDia))}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#084685]">
                {formatNumber(pctDia)}%
              </span>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[11px] text-slate-500">Actividad</dt>
            <dd className="mt-1 font-medium text-slate-900">{actividadLabel}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Municipio</dt>
            <dd className="mt-1 font-medium text-slate-900">{service?.municipio ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Ruta / Folio</dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">
              {service ? `${service.ruta} / ${service.folio}` : '—'}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-3">
            <dt className="text-[11px] text-slate-500">Observaciones</dt>
            <dd className="mt-1 whitespace-pre-wrap text-slate-700">
              {record.observaciones || 'Sin observaciones registradas.'}
            </dd>
          </div>
        </dl>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-600">
          <p className="font-semibold text-slate-800">Trazabilidad de auditoría</p>
          <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Creado por: </span>
              <span className="font-medium text-slate-800">{record.createdBy || 'Sistema'}</span>
              <span className="block font-mono text-[10px] text-slate-500">
                {formatFullAuditDateTime(record.createdAt)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Última edición: </span>
              <span className="font-medium text-slate-800">
                {record.updatedBy || record.createdBy || 'Sistema'}
              </span>
              <span className="block font-mono text-[10px] text-slate-500">
                {formatFullAuditDateTime(record.updatedAt || record.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
