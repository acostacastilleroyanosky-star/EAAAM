import { History, Pencil } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type { ComputedAutolectura } from '../../../types/electricidad';
import type { ServicioElectricoRecord } from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface AutolecturaDetailModalProps {
  open: boolean;
  reading: ComputedAutolectura | null;
  service: ServicioElectricoRecord | undefined;
  onClose: () => void;
  onEdit: (reading: ComputedAutolectura) => void;
  onGoToHistory: (servicioId: string) => void;
}

function formatDelta(val: number | null) {
  if (val === null) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${formatNumber(val)}`;
}

export function AutolecturaDetailModal({
  open,
  reading,
  service,
  onClose,
  onEdit,
  onGoToHistory,
}: AutolecturaDetailModalProps) {
  if (!open || !reading) return null;

  return (
    <Modal
      open={open}
      title={service?.nombreServicio ?? 'Autolectura eléctrica'}
      subtitle={`Lectura registrada el ${reading.fecha} · Folio ${service?.folio ?? '—'}`}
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
            onClick={() => onGoToHistory(reading.servicioId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Ver historial del servicio
          </button>
          <button
            type="button"
            onClick={() => onEdit(reading)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Editar lectura
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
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
          <div>
            <dt className="text-[11px] text-slate-500">Tarifa / Metro</dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">
              {service
                ? service.numeroMetroActivo
                  ? `${service.tarifa} · ${service.numeroMetroActivo}`
                  : service.tarifa
                : '—'}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-3">
            <dt className="text-[11px] text-slate-500">Observaciones</dt>
            <dd className="mt-1 text-slate-700">{reading.observaciones || '—'}</dd>
          </div>
        </dl>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-900">
            Valores del metro y variación respecto a la lectura anterior
            {reading.variation.previousFecha ? ` (${reading.variation.previousFecha})` : ''}
          </div>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-2 text-left">Registro</th>
                <th className="px-4 py-2 text-right">Lectura acumulada</th>
                <th className="px-4 py-2 text-right">Variación acumulada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700">Pico</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                  {formatNumber(reading.lecturaPico)}
                </td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                  {reading.variation.hasPrevious ? formatDelta(reading.variation.deltaPico) : 'Primera lectura'}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700">Día</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                  {formatNumber(reading.lecturaDia)}
                </td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                  {reading.variation.hasPrevious ? formatDelta(reading.variation.deltaDia) : 'Primera lectura'}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700">Madrugada</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                  {formatNumber(reading.lecturaMadrugada)}
                </td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                  {reading.variation.hasPrevious ? formatDelta(reading.variation.deltaMadrugada) : 'Primera lectura'}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700">Reactivo</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">
                  {formatNumber(reading.lecturaReactivo)}
                </td>
                <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                  {reading.variation.hasPrevious ? formatDelta(reading.variation.deltaReactivo) : 'Primera lectura'}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
            Nota: Las variaciones mostradas corresponden a diferencias directas entre lecturas
            acumuladas del medidor, no a consumo facturado.
          </p>
        </div>
      </div>
    </Modal>
  );
}
