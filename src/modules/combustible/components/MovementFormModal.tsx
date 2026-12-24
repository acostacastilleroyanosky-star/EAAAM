import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeftRight, Calendar, Fuel, Info, Loader2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  computeCurrentBalancesMap,
  getApplicableFuelPrice,
  round2,
  validateCardMovementChange,
} from '../../../services/combustibleEngine';
import type { FuelMovementRecord, FuelOperationType } from '../../../types/combustible';
import {
  CHOFER_CAJA_ID,
  CHOFER_CAJA_LABEL,
  type GeneralesCatalogState,
} from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface MovementFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialRecord: FuelMovementRecord | null;
  defaultCardId?: string;
  catalogs: GeneralesCatalogState;
  allMovements: FuelMovementRecord[];
  onClose: () => void;
  onSave: (record: FuelMovementRecord) => Promise<void> | void;
}

export function MovementFormModal({
  open,
  mode,
  initialRecord,
  defaultCardId,
  catalogs,
  allMovements,
  onClose,
  onSave,
}: MovementFormModalProps) {
  const [fecha, setFecha] = useState('');
  const [tarjetaId, setTarjetaId] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const [choferId, setChoferId] = useState('');
  const [combustibleId, setCombustibleId] = useState('');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [tipoOperacion, setTipoOperacion] = useState<FuelOperationType>('Consumo');
  const [litros, setLitros] = useState('');
  const [importeCup, setImporteCup] = useState('');
  const [lastEditedAmountField, setLastEditedAmountField] = useState<'litros' | 'importe'>('litros');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [chainError, setChainError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  const currentCardBalances = useMemo(
    () => computeCurrentBalancesMap(catalogs.tarjetas, catalogs.combustible, allMovements),
    [catalogs.tarjetas, catalogs.combustible, allMovements]
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;
    if (!justOpened) return;

    setErrors({});
    setChainError(null);
    setSubmitting(false);

    if (mode === 'edit' && initialRecord) {
      setFecha(initialRecord.fecha);
      setTarjetaId(initialRecord.tarjetaId);
      setVehiculoId(initialRecord.vehiculoId ?? '');
      setChoferId(initialRecord.choferId ?? '');
      setCombustibleId(initialRecord.combustibleId);
      setNumeroComprobante(initialRecord.numeroComprobante);
      setTipoOperacion(initialRecord.tipoOperacion);
      setLitros(String(initialRecord.litros));
      setImporteCup(String(initialRecord.importeCup));
      setLastEditedAmountField('litros');
      setObservaciones(initialRecord.observaciones);
      return;
    }

    const firstCard =
      (defaultCardId ? catalogs.tarjetas.find((t) => t.id === defaultCardId) : undefined) ??
      catalogs.tarjetas.find((t) => t.estado === 'Activa') ??
      catalogs.tarjetas[0];
    const linkedVehicle = firstCard?.vehiculoId
      ? catalogs.vehiculos.find((v) => v.id === firstCard.vehiculoId)
      : undefined;

    setFecha(new Date().toISOString().slice(0, 10));
    setTarjetaId(firstCard?.id ?? '');
    setCombustibleId(firstCard?.combustibleId ?? catalogs.combustible[0]?.id ?? '');
    setVehiculoId(linkedVehicle?.id ?? '');
    setChoferId(linkedVehicle?.choferId ?? '');
    setNumeroComprobante('');
    setTipoOperacion('Consumo');
    setLitros('');
    setImporteCup('');
    setLastEditedAmountField('litros');
    setObservaciones('');
  }, [open, mode, initialRecord, defaultCardId, catalogs.tarjetas, catalogs.vehiculos, catalogs.combustible]);

  const selectedCard = useMemo(
    () => catalogs.tarjetas.find((t) => t.id === tarjetaId),
    [catalogs.tarjetas, tarjetaId]
  );

  const selectedFuel = useMemo(
    () => catalogs.combustible.find((c) => c.id === combustibleId),
    [catalogs.combustible, combustibleId]
  );

  const applicablePriceInfo = useMemo(
    () => getApplicableFuelPrice(selectedFuel, fecha || new Date().toISOString().slice(0, 10)),
    [selectedFuel, fecha]
  );

  // Recalcular importe o litros cuando cambia la fecha o el combustible
  useEffect(() => {
    const price = applicablePriceInfo.precio;
    if (price <= 0) return;

    if (lastEditedAmountField === 'litros') {
      const l = Number(litros);
      if (litros !== '' && !Number.isNaN(l) && l > 0) {
        setImporteCup(String(round2(l * price)));
      }
    } else {
      const imp = Number(importeCup);
      if (importeCup !== '' && !Number.isNaN(imp) && imp > 0) {
        setLitros(String(round2(imp / price)));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicablePriceInfo.precio]);

  const handleCardChange = (nextCardId: string) => {
    setTarjetaId(nextCardId);
    setChainError(null);
    const card = catalogs.tarjetas.find((t) => t.id === nextCardId);
    if (!card) return;

    setCombustibleId(card.combustibleId);
    const vehicle = card.vehiculoId
      ? catalogs.vehiculos.find((v) => v.id === card.vehiculoId)
      : undefined;
    setVehiculoId(vehicle?.id ?? '');
    setChoferId(vehicle?.choferId ?? '');

    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.tarjetaId;
      delete copy.combustibleId;
      return copy;
    });
  };

  const handleVehicleChange = (nextVehicleId: string) => {
    setVehiculoId(nextVehicleId);
    const vehicle = catalogs.vehiculos.find((v) => v.id === nextVehicleId);
    if (vehicle?.choferId) {
      setChoferId(vehicle.choferId);
    }
  };

  const handleLitrosChange = (val: string) => {
    setLitros(val);
    setLastEditedAmountField('litros');
    setChainError(null);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.litros;
      delete copy.importeCup;
      return copy;
    });

    const num = Number(val);
    if (val === '' || Number.isNaN(num) || num <= 0 || applicablePriceInfo.precio <= 0) {
      setImporteCup('');
      return;
    }
    setImporteCup(String(round2(num * applicablePriceInfo.precio)));
  };

  const handleImporteChange = (val: string) => {
    setImporteCup(val);
    setLastEditedAmountField('importe');
    setChainError(null);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.litros;
      delete copy.importeCup;
      return copy;
    });

    const num = Number(val);
    if (val === '' || Number.isNaN(num) || num <= 0 || applicablePriceInfo.precio <= 0) {
      setLitros('');
      return;
    }
    setLitros(String(round2(num / applicablePriceInfo.precio)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors: Record<string, string> = {};

    if (!fecha) nextErrors.fecha = 'La fecha del movimiento es obligatoria.';
    if (!tarjetaId || !selectedCard) nextErrors.tarjetaId = 'Selecciona una tarjeta registrada.';
    if (!combustibleId || !selectedFuel) {
      nextErrors.combustibleId = 'Selecciona un tipo de combustible.';
    }
    if (!numeroComprobante.trim()) {
      nextErrors.numeroComprobante = 'El número de comprobante es obligatorio.';
    }

    const numLitros = Number(litros);
    const numImporte = Number(importeCup);
    if (!litros || Number.isNaN(numLitros) || numLitros <= 0) {
      nextErrors.litros = 'La cantidad de litros debe ser mayor que 0.';
    }
    if (!importeCup || Number.isNaN(numImporte) || numImporte <= 0) {
      nextErrors.importeCup = 'El importe en CUP debe ser mayor que 0.';
    }

    if (selectedCard && combustibleId && selectedCard.combustibleId !== combustibleId) {
      nextErrors.combustibleId =
        'El tipo de combustible debe coincidir con el asignado a la tarjeta seleccionada.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!selectedCard) return;

    const candidate: FuelMovementRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `mov-${Date.now()}`,
      fecha,
      createdAt:
        mode === 'edit' && initialRecord
          ? initialRecord.createdAt
          : new Date().toISOString(),
      tarjetaId,
      vehiculoId: vehiculoId || null,
      choferId: choferId || null,
      combustibleId,
      numeroComprobante: numeroComprobante.trim().toUpperCase(),
      tipoOperacion,
      litros: round2(numLitros),
      precioAplicado: applicablePriceInfo.precio,
      importeCup: round2(numImporte),
      observaciones: observaciones.trim(),
    };

    const nextMovements =
      mode === 'edit'
        ? allMovements.map((m) => (m.id === candidate.id ? candidate : m))
        : [...allMovements, candidate];

    const validation = validateCardMovementChange({
      nextMovements,
      tarjeta: selectedCard,
      fuel: selectedFuel,
      candidateMovement: candidate,
    });

    if (!validation.valid) {
      setChainError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      await onSave(candidate);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCardBalance = selectedCard ? currentCardBalances.get(selectedCard.id) : undefined;

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Registrar movimiento de combustible' : 'Editar movimiento de combustible'}
      subtitle="Vinculado a los catálogos maestros de Generales y al historial de precios por fecha"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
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
            type="submit"
            disabled={submitting}
            form="combustible-movement-form"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {submitting
              ? 'Guardando...'
              : mode === 'create'
                ? 'Registrar movimiento'
                : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="combustible-movement-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Tipo de operación y Fecha */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700">
              Tipo de operación <span className="text-red-600">*</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(['Carga', 'Consumo'] as const).map((op) => {
                const active = tipoOperacion === op;
                return (
                  <button
                    key={op}
                    type="button"
                    onClick={() => {
                      setTipoOperacion(op);
                      setChainError(null);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? op === 'Carga'
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'bg-[#0B5CAD] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {op === 'Carga' ? 'Carga (+ saldo)' : 'Consumo (− saldo)'}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="mov-fecha" className="mb-1.5 block text-xs font-medium text-slate-700">
              Fecha del movimiento <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Calendar
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="mov-fecha"
                type="date"
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value);
                  setChainError(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>
            {errors.fecha && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.fecha}</p>
            )}
          </div>
        </div>

        {/* Selección de tarjeta, vehículo, chofer y combustible */}
        <div className="space-y-3.5 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-semibold text-[#084685]">
            Tarjeta, vehículo y portador energético
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="mov-tarjeta" className="mb-1 block text-xs font-medium text-slate-700">
                Número de tarjeta <span className="text-red-600">*</span>
              </label>
              <select
                id="mov-tarjeta"
                value={tarjetaId}
                onChange={(e) => handleCardChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Selecciona una tarjeta...</option>
                {catalogs.tarjetas.map((t) => {
                  const fuel = catalogs.combustible.find((c) => c.id === t.combustibleId);
                  const veh = t.vehiculoId
                    ? catalogs.vehiculos.find((v) => v.id === t.vehiculoId)
                    : undefined;
                  const bal = currentCardBalances.get(t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.numeroTarjeta} · {fuel?.nombre ?? 'Combustible'} ·{' '}
                      {veh ? veh.matricula : 'Sin vehículo'} · Saldo actual:{' '}
                      {formatMoney(bal?.saldoCup ?? t.saldoInicial)} ({t.estado})
                    </option>
                  );
                })}
              </select>
              {catalogs.tarjetas.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No hay tarjetas registradas en Generales. Registra primero un combustible y una tarjeta para operar movimientos.
                </p>
              )}
              {selectedCardBalance && selectedCard && (
                <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                  Saldo vigente de la tarjeta: {formatMoney(selectedCardBalance.saldoCup)} (
                  {formatNumber(selectedCardBalance.saldoLitros)} L)
                </p>
              )}
              {errors.tarjetaId && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.tarjetaId}</p>
              )}
            </div>

            <div>
              <label htmlFor="mov-combustible" className="mb-1 block text-xs font-medium text-slate-700">
                Tipo de combustible <span className="text-red-600">*</span>
              </label>
              <select
                id="mov-combustible"
                value={combustibleId}
                onChange={(e) => {
                  setCombustibleId(e.target.value);
                  setChainError(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Selecciona...</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {errors.combustibleId && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.combustibleId}</p>
              )}
            </div>

            <div>
              <label htmlFor="mov-comprobante" className="mb-1 block text-xs font-medium text-slate-700">
                Número de comprobante <span className="text-red-600">*</span>
              </label>
              <input
                id="mov-comprobante"
                type="text"
                value={numeroComprobante}
                onChange={(e) => {
                  setNumeroComprobante(e.target.value);
                  setChainError(null);
                }}
                placeholder="Ej. CP-2603-091"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
              {errors.numeroComprobante && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {errors.numeroComprobante}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="mov-vehiculo" className="mb-1 block text-xs font-medium text-slate-700">
                Vehículo o matrícula asociado
              </label>
              <select
                id="mov-vehiculo"
                value={vehiculoId}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Sin vehículo (equipo o reserva)</option>
                {catalogs.vehiculos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.matricula} · {v.marca} {v.modelo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mov-chofer" className="mb-1 block text-xs font-medium text-slate-700">
                Chofer
              </label>
              <select
                id="mov-chofer"
                value={choferId}
                onChange={(e) => setChoferId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Sin chofer asignado</option>
                <option value={CHOFER_CAJA_ID}>{CHOFER_CAJA_LABEL}</option>
                {catalogs.choferes.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.nombreApellidos}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Conversión Litros <-> Importe con precio histórico */}
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#084685]">
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              Cálculo de litros e importe en CUP
            </h3>
            {selectedFuel && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                <Fuel className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                Precio aplicable ({fecha || 'hoy'}): {formatMoney(applicablePriceInfo.precio)}/L
              </span>
            )}
          </div>

          {selectedFuel && (
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
              <span>
                {applicablePriceInfo.isFallback
                  ? `La fecha seleccionada es anterior al historial registrado; se aplica la tarifa más antigua (${formatMoney(applicablePriceInfo.precio)}/L desde ${applicablePriceInfo.fechaDesde}).`
                  : `Tarifa histórica vigente para ${fecha}: ${formatMoney(applicablePriceInfo.precio)}/L (desde ${applicablePriceInfo.fechaDesde}${
                      applicablePriceInfo.fechaHasta
                        ? ` hasta ${applicablePriceInfo.fechaHasta}`
                        : ' · vigente actual'
                    }).`}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="mov-litros" className="mb-1 block text-xs font-medium text-slate-700">
                Cantidad de litros (L) <span className="text-red-600">*</span>
              </label>
              <input
                id="mov-litros"
                type="number"
                step="0.01"
                min="0.01"
                value={litros}
                onChange={(e) => handleLitrosChange(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
              {errors.litros && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.litros}</p>
              )}
            </div>

            <div>
              <label htmlFor="mov-importe" className="mb-1 block text-xs font-medium text-slate-700">
                Importe en CUP ($) <span className="text-red-600">*</span>
              </label>
              <input
                id="mov-importe"
                type="number"
                step="0.01"
                min="0.01"
                value={importeCup}
                onChange={(e) => handleImporteChange(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
              {errors.importeCup && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.importeCup}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="mov-obs" className="mb-1 block text-xs font-medium text-slate-700">
              Observaciones
            </label>
            <textarea
              id="mov-obs"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Destino, servicio atendido o aclaraciones del comprobante..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
        </div>

        {chainError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <p className="leading-relaxed">{chainError}</p>
          </div>
        )}
      </form>
    </Modal>
  );
}
