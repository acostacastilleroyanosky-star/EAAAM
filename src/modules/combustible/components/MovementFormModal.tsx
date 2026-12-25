import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  computeFullCardChain,
  getApplicableFuelPrice,
  round2,
  validateCardMovementChange,
} from '../../../services/combustibleEngine';
import type { FuelMovementRecord, FuelOperationType } from '../../../types/combustible';
import {
  CHOFER_CAJA_ID,
  CHOFER_CAJA_LABEL,
  type GeneralesCatalogState,
  type TarjetaCombustibleRecord,
  type VehiculoRecord,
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

function normalizePlate(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function parsePositiveAmount(raw: string): number {
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function findCardByInput(
  raw: string,
  tarjetas: TarjetaCombustibleRecord[]
): TarjetaCombustibleRecord | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const exact = tarjetas.find((t) => String(t.numeroTarjeta).trim() === trimmed);
  if (exact) return exact;

  if (/^\d+$/.test(trimmed)) {
    const padded = trimmed.padStart(4, '0');
    const byPadded = tarjetas.find((t) => {
      const num = String(t.numeroTarjeta).trim();
      return num === padded || (/^\d+$/.test(num) && num.padStart(4, '0') === padded);
    });
    if (byPadded) return byPadded;

    const targetNum = Number(trimmed);
    const numMatches = tarjetas.filter((t) => {
      const num = String(t.numeroTarjeta).trim();
      return /^\d+$/.test(num) && Number(num) === targetNum;
    });
    if (numMatches.length === 1) return numMatches[0];
  }

  return undefined;
}

function findVehicleByInput(
  raw: string,
  vehiculos: VehiculoRecord[]
): VehiculoRecord | undefined {
  const norm = normalizePlate(raw);
  if (!norm) return undefined;
  return vehiculos.find((v) => normalizePlate(v.matricula) === norm);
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
  const [tarjetaInput, setTarjetaInput] = useState('');
  const [matriculaInput, setMatriculaInput] = useState('');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [cargaCup, setCargaCup] = useState('');
  const [abastecimientoCup, setAbastecimientoCup] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [chainError, setChainError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const wasOpenRef = useRef(false);
  const submittingRef = useRef(false);

  const sortedCards = useMemo(
    () =>
      [...catalogs.tarjetas].sort((a, b) =>
        a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es', { numeric: true })
      ),
    [catalogs.tarjetas]
  );

  const sortedVehicles = useMemo(
    () =>
      [...catalogs.vehiculos].sort((a, b) =>
        a.matricula.localeCompare(b.matricula, 'es')
      ),
    [catalogs.vehiculos]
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
    submittingRef.current = false;

    if (mode === 'edit' && initialRecord) {
      const card = catalogs.tarjetas.find((t) => t.id === initialRecord.tarjetaId);
      const veh = initialRecord.vehiculoId
        ? catalogs.vehiculos.find((v) => v.id === initialRecord.vehiculoId)
        : undefined;
      setTarjetaInput(card?.numeroTarjeta ?? '');
      setMatriculaInput(veh?.matricula ?? '');
      setFecha(initialRecord.fecha);
      setHora(initialRecord.hora ?? '');
      setNumeroComprobante(initialRecord.numeroComprobante);
      if (initialRecord.tipoOperacion === 'Carga') {
        setCargaCup(String(initialRecord.importeCup));
        setAbastecimientoCup('');
      } else {
        setCargaCup('');
        setAbastecimientoCup(String(initialRecord.importeCup));
      }
      setObservaciones(initialRecord.observaciones);
      return;
    }

    const defaultCard = defaultCardId
      ? catalogs.tarjetas.find((t) => t.id === defaultCardId)
      : undefined;
    const linkedVehicle = defaultCard?.vehiculoId
      ? catalogs.vehiculos.find((v) => v.id === defaultCard.vehiculoId)
      : undefined;

    setTarjetaInput(defaultCard?.numeroTarjeta ?? '');
    setMatriculaInput(linkedVehicle?.matricula ?? '');
    setFecha(new Date().toISOString().slice(0, 10));
    setHora('');
    setNumeroComprobante('');
    setCargaCup('');
    setAbastecimientoCup('');
    setObservaciones('');
  }, [open, mode, initialRecord, defaultCardId, catalogs.tarjetas, catalogs.vehiculos]);

  const matchedCard = useMemo(
    () => findCardByInput(tarjetaInput, catalogs.tarjetas),
    [tarjetaInput, catalogs.tarjetas]
  );

  const matchedVehicle = useMemo(() => {
    const byInput = findVehicleByInput(matriculaInput, catalogs.vehiculos);
    if (byInput) return byInput;
    if (!matriculaInput.trim() && matchedCard?.vehiculoId) {
      return catalogs.vehiculos.find((v) => v.id === matchedCard.vehiculoId);
    }
    return undefined;
  }, [matriculaInput, matchedCard, catalogs.vehiculos]);

  const matchedFuel = useMemo(
    () =>
      matchedCard
        ? catalogs.combustible.find((c) => c.id === matchedCard.combustibleId)
        : undefined,
    [matchedCard, catalogs.combustible]
  );

  const responsableInfo = useMemo(() => {
    // En edición preservamos el chofer original si coincide el vehículo
    const candidateDriverId =
      mode === 'edit' &&
      initialRecord &&
      matchedVehicle?.id === (initialRecord.vehiculoId ?? undefined) &&
      initialRecord.choferId
        ? initialRecord.choferId
        : matchedVehicle?.choferId ?? null;

    if (!candidateDriverId) {
      return { id: null as string | null, label: '' };
    }
    if (candidateDriverId === CHOFER_CAJA_ID) {
      return { id: CHOFER_CAJA_ID, label: CHOFER_CAJA_LABEL };
    }
    const driver = catalogs.choferes.find((ch) => ch.id === candidateDriverId);
    return {
      id: driver?.id ?? null,
      label: driver?.nombreApellidos ?? '',
    };
  }, [mode, initialRecord, matchedVehicle, catalogs.choferes]);

  const applicablePriceInfo = useMemo(
    () => getApplicableFuelPrice(matchedFuel, fecha || new Date().toISOString().slice(0, 10)),
    [matchedFuel, fecha]
  );

  const cardBalanceSnapshot = useMemo(() => {
    if (!matchedCard) {
      return { saldoInicialCup: 0, lastDate: null as string | null };
    }
    const chain = computeFullCardChain(matchedCard, matchedFuel, allMovements);
    if (mode === 'edit' && initialRecord && matchedCard.id === initialRecord.tarjetaId) {
      const targetStep = chain.find((step) => step.id === initialRecord.id);
      if (targetStep) {
        return {
          saldoInicialCup: targetStep.saldoInicialCup,
          lastDate: null,
        };
      }
    }
    const lastStep = chain.length > 0 ? chain[chain.length - 1] : null;
    return {
      saldoInicialCup: lastStep ? lastStep.saldoFinalCup : round2(matchedCard.saldoInicial),
      lastDate: lastStep ? lastStep.fecha : null,
    };
  }, [matchedCard, matchedFuel, allMovements, mode, initialRecord]);

  const cargaValue = parsePositiveAmount(cargaCup);
  const abastecimientoValue = parsePositiveAmount(abastecimientoCup);
  const saldoFinalCup = round2(
    cardBalanceSnapshot.saldoInicialCup + cargaValue - abastecimientoValue
  );

  const activeAmountCup = cargaValue > 0 ? cargaValue : abastecimientoValue;
  const activeLitros =
    activeAmountCup > 0 && applicablePriceInfo.precio > 0
      ? round2(activeAmountCup / applicablePriceInfo.precio)
      : 0;

  const handleTarjetaInputChange = (val: string) => {
    setTarjetaInput(val);
    setChainError(null);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.tarjeta;
      return copy;
    });

    const card = findCardByInput(val, catalogs.tarjetas);
    if (card?.vehiculoId) {
      const veh = catalogs.vehiculos.find((v) => v.id === card.vehiculoId);
      if (veh) {
        setMatriculaInput(veh.matricula);
      }
    } else if (!val.trim()) {
      setMatriculaInput('');
    }
  };

  const handleMatriculaInputChange = (val: string) => {
    setMatriculaInput(val);
    setChainError(null);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.matricula;
      return copy;
    });
  };

  const handleCargaChange = (val: string) => {
    setCargaCup(val);
    setChainError(null);
    if (parsePositiveAmount(val) > 0 && abastecimientoCup !== '') {
      setAbastecimientoCup('');
    }
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.operacion;
      return copy;
    });
  };

  const handleAbastecimientoChange = (val: string) => {
    setAbastecimientoCup(val);
    setChainError(null);
    if (parsePositiveAmount(val) > 0 && cargaCup !== '') {
      setCargaCup('');
    }
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.operacion;
      return copy;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const nextErrors: Record<string, string> = {};
    if (!tarjetaInput.trim()) {
      nextErrors.tarjeta = 'Teclea el número de tarjeta.';
    } else if (!matchedCard) {
      nextErrors.tarjeta = `La tarjeta "${tarjetaInput.trim()}" no está registrada en Generales → Tarjetas.`;
    }
    if (matchedCard && !matchedFuel) {
      nextErrors.tarjeta = 'La tarjeta no tiene un tipo de combustible válido asociado.';
    }
    if (!fecha) {
      nextErrors.fecha = 'La fecha es obligatoria.';
    }
    if (!numeroComprobante.trim()) {
      nextErrors.numeroComprobante = 'El número de comprobante es obligatorio.';
    }

    if (cargaValue > 0 && abastecimientoValue > 0) {
      nextErrors.operacion = 'Llena solo Carga o solo Abastecimiento, no ambos a la vez.';
    } else if (cargaValue <= 0 && abastecimientoValue <= 0) {
      nextErrors.operacion = 'Ingresa un importe mayor que 0 en Carga o en Abastecimiento.';
    }

    if (matriculaInput.trim() && !matchedVehicle) {
      nextErrors.matricula = `La matrícula "${matriculaInput.trim()}" no existe en Generales → Vehículos.`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!matchedCard || !matchedFuel) return;

    const isCarga = cargaValue > 0;
    const tipoOperacion: FuelOperationType = isCarga ? 'Carga' : 'Consumo';
    const importeFinal = round2(isCarga ? cargaValue : abastecimientoValue);
    const precioAplicado = applicablePriceInfo.precio;
    const litrosFinal = precioAplicado > 0 ? round2(importeFinal / precioAplicado) : 0;

    const candidate: FuelMovementRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `mov-${Date.now()}`,
      fecha,
      hora: hora.trim(),
      createdAt:
        mode === 'edit' && initialRecord
          ? initialRecord.createdAt
          : new Date().toISOString(),
      tarjetaId: matchedCard.id,
      vehiculoId: matchedVehicle?.id ?? null,
      choferId: responsableInfo.id,
      combustibleId: matchedFuel.id,
      numeroComprobante: numeroComprobante.trim().toUpperCase(),
      tipoOperacion,
      litros: litrosFinal,
      precioAplicado,
      importeCup: importeFinal,
      observaciones: observaciones.trim(),
    };

    const nextMovements =
      mode === 'edit'
        ? allMovements.map((m) => (m.id === candidate.id ? candidate : m))
        : [...allMovements, candidate];

    const validation = validateCardMovementChange({
      nextMovements,
      tarjeta: matchedCard,
      fuel: matchedFuel,
      candidateMovement: candidate,
    });

    if (!validation.valid) {
      setChainError(validation.error);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSave(candidate);
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  return (
    <Modal
      open={open}
      title={
        mode === 'create'
          ? 'Registrar movimiento de combustible'
          : 'Editar movimiento de combustible'
      }
      subtitle="Formulario por comprobante · Combustible, responsable y saldos automáticos"
      onClose={onClose}
      maxWidthClass="max-w-xl"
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
      <form
        id="combustible-movement-form"
        onSubmit={handleSubmit}
        className="space-y-3"
        noValidate
      >
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="divide-y divide-slate-200">
            {/* Tarjeta */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-tarjeta-input" className="text-xs font-semibold text-slate-700">
                Tarjeta <span className="text-red-600">*</span>
              </label>
              <div>
                <input
                  id="mov-tarjeta-input"
                  list="eaaam-tarjetas-list"
                  type="text"
                  autoComplete="off"
                  value={tarjetaInput}
                  onChange={(e) => handleTarjetaInputChange(e.target.value)}
                  placeholder="Teclea o elige el número (ej. 0602)"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
                <datalist id="eaaam-tarjetas-list">
                  {sortedCards.map((t) => {
                    const fuel = catalogs.combustible.find((c) => c.id === t.combustibleId);
                    const veh = t.vehiculoId
                      ? catalogs.vehiculos.find((v) => v.id === t.vehiculoId)
                      : undefined;
                    return (
                      <option key={t.id} value={t.numeroTarjeta}>
                        {`${fuel?.nombre ?? ''}${veh ? ` · ${veh.matricula}` : ''}`}
                      </option>
                    );
                  })}
                </datalist>
                {errors.tarjeta && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">{errors.tarjeta}</p>
                )}
              </div>
            </div>

            {/* Matrícula */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-matricula-input" className="text-xs font-semibold text-slate-700">
                Matrícula
              </label>
              <div>
                <input
                  id="mov-matricula-input"
                  list="eaaam-matriculas-list"
                  type="text"
                  autoComplete="off"
                  value={matriculaInput}
                  onChange={(e) => handleMatriculaInputChange(e.target.value)}
                  placeholder="Teclea la matrícula (ej. B-250905)"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
                <datalist id="eaaam-matriculas-list">
                  {sortedVehicles.map((v) => (
                    <option key={v.id} value={v.matricula}>
                      {`${v.marca} ${v.modelo}`}
                    </option>
                  ))}
                </datalist>
                {errors.matricula && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">{errors.matricula}</p>
                )}
              </div>
            </div>

            {/* Combustible (auto) */}
            <div className="grid grid-cols-1 items-center gap-1.5 bg-slate-50/70 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-combustible-auto" className="text-xs font-semibold text-slate-600">
                Combustible
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="mov-combustible-auto"
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={matchedFuel?.nombre ?? ''}
                  placeholder="Automático según la tarjeta"
                  className="w-full cursor-not-allowed rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700"
                />
                {matchedFuel && applicablePriceInfo.precio > 0 && (
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                    {formatMoney(applicablePriceInfo.precio)}/L
                  </span>
                )}
              </div>
            </div>

            {/* Responsable (auto) */}
            <div className="grid grid-cols-1 items-center gap-1.5 bg-slate-50/70 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-responsable-auto" className="text-xs font-semibold text-slate-600">
                Responsable
              </label>
              <input
                id="mov-responsable-auto"
                type="text"
                readOnly
                tabIndex={-1}
                value={responsableInfo.label}
                placeholder="Automático según la matrícula"
                className="w-full cursor-not-allowed rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700"
              />
            </div>

            {/* Fecha */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-fecha" className="text-xs font-semibold text-slate-700">
                Fecha <span className="text-red-600">*</span>
              </label>
              <div>
                <input
                  id="mov-fecha"
                  type="date"
                  value={fecha}
                  onChange={(e) => {
                    setFecha(e.target.value);
                    setChainError(null);
                    setErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.fecha;
                      return copy;
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
                {errors.fecha && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">{errors.fecha}</p>
                )}
              </div>
            </div>

            {/* Hora */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-hora" className="text-xs font-semibold text-slate-700">
                Hora
              </label>
              <input
                id="mov-hora"
                type="time"
                value={hora}
                onChange={(e) => {
                  setHora(e.target.value);
                  setChainError(null);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
              />
            </div>

            {/* No. Comp. */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-comprobante" className="text-xs font-semibold text-slate-700">
                No. Comp. <span className="text-red-600">*</span>
              </label>
              <div>
                <input
                  id="mov-comprobante"
                  type="text"
                  value={numeroComprobante}
                  onChange={(e) => {
                    setNumeroComprobante(e.target.value);
                    setChainError(null);
                    setErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.numeroComprobante;
                      return copy;
                    });
                  }}
                  placeholder="Ej. 41074"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
                {errors.numeroComprobante && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {errors.numeroComprobante}
                  </p>
                )}
              </div>
            </div>

            {/* Saldo Inicial (no editable) */}
            <div className="grid grid-cols-1 items-center gap-1.5 bg-slate-50/70 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-saldo-inicial" className="text-xs font-semibold text-slate-600">
                Saldo Inicial
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="mov-saldo-inicial"
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={matchedCard ? cardBalanceSnapshot.saldoInicialCup.toFixed(2) : '0.00'}
                  className="w-full cursor-not-allowed rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-700"
                />
                <span className="shrink-0 font-mono text-[11px] text-slate-500">CUP</span>
              </div>
            </div>

            {/* Carga */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-carga" className="text-xs font-semibold text-emerald-800">
                Carga (+)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="mov-carga"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cargaCup}
                  onChange={(e) => handleCargaChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-right font-mono text-xs tabular-nums text-emerald-800 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                />
                <span className="w-20 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-500">
                  {cargaValue > 0 && applicablePriceInfo.precio > 0
                    ? `${formatNumber(activeLitros)} L`
                    : 'CUP'}
                </span>
              </div>
            </div>

            {/* Abastecimiento */}
            <div className="grid grid-cols-1 items-center gap-1.5 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-abastecimiento" className="text-xs font-semibold text-[#0B4F8A]">
                Abastecimiento (−)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="mov-abastecimiento"
                  type="number"
                  step="0.01"
                  min="0"
                  value={abastecimientoCup}
                  onChange={(e) => handleAbastecimientoChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
                <span className="w-20 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-500">
                  {abastecimientoValue > 0 && applicablePriceInfo.precio > 0
                    ? `${formatNumber(activeLitros)} L`
                    : 'CUP'}
                </span>
              </div>
            </div>

            {errors.operacion && (
              <div className="bg-red-50/70 px-4 py-2 text-[11px] font-medium text-red-700">
                {errors.operacion}
              </div>
            )}

            {/* Saldo Final (auto) */}
            <div className="grid grid-cols-1 items-center gap-1.5 bg-[#EAF3FC]/70 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-saldo-final" className="text-xs font-bold text-[#084685]">
                Saldo Final
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="mov-saldo-final"
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={matchedCard ? saldoFinalCup.toFixed(2) : '0.00'}
                  className={`w-full cursor-not-allowed rounded-md border px-3 py-1.5 text-right font-mono text-xs font-bold tabular-nums ${
                    saldoFinalCup < -0.009
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-[#0B5CAD]/25 bg-white text-[#084685]'
                  }`}
                />
                <span className="w-20 shrink-0 text-right font-mono text-[11px] font-medium text-slate-600">
                  CUP
                </span>
              </div>
            </div>

            {/* Fecha Caducidad TM (auto) */}
            <div className="grid grid-cols-1 items-center gap-1.5 bg-slate-50/70 px-4 py-2.5 sm:grid-cols-[155px_1fr] sm:gap-3">
              <label htmlFor="mov-caducidad" className="text-xs font-semibold text-slate-600">
                Fecha Caducidad TM
              </label>
              <input
                id="mov-caducidad"
                type="text"
                readOnly
                tabIndex={-1}
                value={matchedCard?.fechaVencimiento ?? ''}
                placeholder="Automático según la tarjeta"
                className="w-full cursor-not-allowed rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 font-mono text-xs text-slate-700"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="mov-obs" className="mb-1 block text-xs font-medium text-slate-600">
            Observaciones (opcional)
          </label>
          <textarea
            id="mov-obs"
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Aclaraciones del comprobante..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
          />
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
