import { Pencil } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type { ComputedCardMovement } from '../../../types/combustible';
import {
  CHOFER_CAJA_LABEL,
  isCajaChoferId,
  type GeneralesCatalogState,
} from '../../../types/generales';

import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface MovementDetailModalProps {
  open: boolean;
  movement: ComputedCardMovement | null;
  catalogs: GeneralesCatalogState;
  onClose: () => void;
  onEdit: (movement: ComputedCardMovement) => void;
}

export function MovementDetailModal({
  open,
  movement,
  catalogs,
  onClose,
  onEdit,
}: MovementDetailModalProps) {
  if (!open || !movement) return null;

  const card = catalogs.tarjetas.find((t) => t.id === movement.tarjetaId);
  const fuel = catalogs.combustible.find((c) => c.id === movement.combustibleId);
  const vehicle = movement.vehiculoId
    ? catalogs.vehiculos.find((v) => v.id === movement.vehiculoId)
    : undefined;
  const driver =
    movement.choferId && !isCajaChoferId(movement.choferId)
      ? catalogs.choferes.find((c) => c.id === movement.choferId)
      : undefined;

  return (
    <Modal
      open={open}
      title={`Movimiento · ${movement.numeroComprobante}`}
      subtitle={`${movement.tipoOperacion} registrado el ${movement.fecha}${movement.hora ? ` · ${movement.hora}` : ''}`}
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
            onClick={() => onEdit(movement)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Editar movimiento
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Tipo de operación</dt>
            <dd
              className={`mt-1 text-xs font-semibold ${
                movement.tipoOperacion === 'Carga' ? 'text-emerald-700' : 'text-[#0B5CAD]'
              }`}
            >
              {movement.tipoOperacion}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Fecha, hora y comprobante</dt>
            <dd className="mt-1 font-mono text-xs font-medium tabular-nums text-slate-900">
              {movement.fecha}
              {movement.hora ? ` ${movement.hora}` : ''} · {movement.numeroComprobante}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Tarjeta magnética</dt>
            <dd className="mt-1 font-mono text-xs font-medium text-slate-900">
              {card?.numeroTarjeta ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Combustible</dt>
            <dd className="mt-1 text-xs font-medium text-slate-900">
              {fuel?.nombre ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Vehículo / Matrícula</dt>
            <dd className="mt-1 text-xs font-medium text-slate-900">
              {vehicle ? `${vehicle.matricula} · ${vehicle.marca} ${vehicle.modelo}` : 'Sin vehículo'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Chofer</dt>
            <dd className="mt-1 text-xs font-medium text-slate-900">
              {isCajaChoferId(movement.choferId)
                ? CHOFER_CAJA_LABEL
                : driver?.nombreApellidos ?? 'Sin chofer asignado'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Cantidad y precio aplicado</dt>
            <dd className="mt-1 font-mono text-xs font-medium tabular-nums text-slate-900">
              {formatNumber(movement.litros)} L × {formatMoney(movement.precioAplicado)}/L
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Importe total en CUP</dt>
            <dd className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900">
              {formatMoney(movement.importeCup)}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-medium text-slate-500">Observaciones</dt>
            <dd className="mt-1 text-xs text-slate-700">{movement.observaciones || '—'}</dd>
          </div>
        </dl>

        {/* Impacto contable sobre la tarjeta */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-xs font-semibold text-slate-900">
            Impacto en el saldo cronológico de la tarjeta
          </h3>
          <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-[11px] text-slate-500">Saldo inicial</p>
              <p className="mt-1 font-mono font-medium tabular-nums text-slate-800">
                {formatMoney(movement.saldoInicialCup)}
              </p>
              <p className="font-mono text-[11px] tabular-nums text-slate-500">
                {formatNumber(movement.saldoInicialLitros)} L
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">
                {movement.tipoOperacion === 'Carga' ? 'Carga (+)' : 'Consumo (−)'}
              </p>
              <p
                className={`mt-1 font-mono font-semibold tabular-nums ${
                  movement.tipoOperacion === 'Carga' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {movement.tipoOperacion === 'Carga' ? '+' : '−'}
                {formatMoney(movement.importeCup)}
              </p>
              <p className="font-mono text-[11px] tabular-nums text-slate-500">
                {formatNumber(movement.litros)} L
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Saldo resultante</p>
              <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900">
                {formatMoney(movement.saldoFinalCup)}
              </p>
              <p className="font-mono text-[11px] tabular-nums text-slate-500">
                {formatNumber(movement.saldoFinalLitros)} L
              </p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
