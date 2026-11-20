import { AlertTriangle } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type { ComputedGeneratorOperation, GeneratorRecord } from '../../../types/grupoElectrogeno';
import { formatNumber } from '../../../utils/numberFormat';

interface OperationDetailModalProps {
  operation: ComputedGeneratorOperation | null;
  generator: GeneratorRecord;
  onClose: () => void;
  onEdit: (op: ComputedGeneratorOperation) => void;
}

function formatDateTime(iso: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-CU', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function OperationDetailModal({
  operation,
  generator,
  onClose,
  onEdit,
}: OperationDetailModalProps) {
  if (!operation) return null;

  return (
    <Modal
      open={Boolean(operation)}
      title={`Detalle de operación · ${operation.fecha}`}
      subtitle={`GEE IDGEE ${generator.idgee} · ${generator.marca} (${formatNumber(generator.capacidadKva)} kVA)`}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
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
            onClick={() => {
              onClose();
              onEdit(operation);
            }}
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            Editar registro
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {operation.hasTimeMismatchWarning && operation.timeMismatchMessage && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">Diferencia horómetro vs. horario</p>
              <p className="mt-0.5">{operation.timeMismatchMessage}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] text-slate-500">Orden cronológico</p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
              #{operation.ordenCronologico}
              {operation.esPrimerRegistro ? ' (Inicial)' : ''}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Fecha</p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900">{operation.fecha}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Tipo de operación</p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900">
              {operation.tipoOperacion}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Horario</p>
            <p className="mt-0.5 font-mono text-slate-800 tabular-nums">
              {operation.horaInicial || operation.horaFinal
                ? `${operation.horaInicial || '—'} — ${operation.horaFinal || '—'} (${formatNumber(operation.intervaloHorarioHoras)} h)`
                : 'Sin horario (abastecimiento)'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Horómetro</p>
            <p className="mt-0.5 font-mono text-slate-800 tabular-nums">
              {formatNumber(operation.horometroInicial)} → {formatNumber(operation.horometroFinal)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Tiempo trabajado</p>
            <p className="mt-0.5 font-mono font-semibold text-[#1E3A5F] tabular-nums">
              {formatNumber(operation.tiempoTrabajado)} h
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] text-slate-500">Existencia anterior</p>
            <p className="mt-0.5 font-mono text-slate-800 tabular-nums">
              {formatNumber(operation.existenciaAnterior)} L
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Combustible abastecido</p>
            <p className="mt-0.5 font-mono font-semibold text-emerald-700 tabular-nums">
              +{formatNumber(operation.combustibleAbastecido)} L
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Combustible consumido</p>
            <p className="mt-0.5 font-mono font-semibold text-amber-700 tabular-nums">
              -{formatNumber(operation.combustibleConsumido)} L
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Existencia resultante</p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
              {formatNumber(operation.existenciaActual)} L
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              Energía generada (coef. {formatNumber(operation.coeficienteEnergiaAplicado)})
            </p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
              {formatNumber(operation.energiaGenerada)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Índice de consumo (IC)</p>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
              {operation.ic !== null ? `${formatNumber(operation.ic)} L/h` : 'No disponible'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
          <div>
            <p className="text-[11px] text-slate-500">Observaciones</p>
            <p className="mt-1 text-slate-800">
              {operation.observaciones || 'Sin observaciones registradas.'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Firma / Supervisor</p>
            <p className="mt-1 font-medium text-slate-800">
              {operation.firmaSupervisor || 'Pendiente de firma'}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
          <div className="flex flex-wrap justify-between gap-2">
            <span>
              Creado: {formatDateTime(operation.createdAt)} · {operation.createdBy}
            </span>
            <span>
              Actualizado: {formatDateTime(operation.updatedAt)} · {operation.updatedBy}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
