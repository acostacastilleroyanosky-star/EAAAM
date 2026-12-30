import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Clock24hInput } from '../../../components/ui/Clock24hInput';
import { Modal } from '../../../components/ui/Modal';
import {
  addHoursToClockTime,
  computeGeneratorOperationChain,
  evaluateHorometerVsTimeWarning,
  round2,
  validateOperationCandidate,
} from '../../../services/grupoElectrogenoEngine';
import type {
  GeneratorOperationRecord,
  GeneratorRecord,
  OperationTypeConfig,
} from '../../../types/grupoElectrogeno';
import { mergeDefaultOperationTypes } from '../../../data/grupoElectrogenoDefaults';
import { formatNumber } from '../../../utils/numberFormat';

interface OperationFormModalProps {
  open: boolean;
  generator: GeneratorRecord;
  operationTypes: OperationTypeConfig[];
  existingOperations: GeneratorOperationRecord[];
  editingOperation: GeneratorOperationRecord | null;
  currentUserLabel: string;
  onClose: () => void;
  onSave: (record: GeneratorOperationRecord, isEdit: boolean) => void;
}

export function OperationFormModal({
  open,
  generator,
  operationTypes,
  existingOperations,
  editingOperation,
  currentUserLabel,
  onClose,
  onSave,
}: OperationFormModalProps) {
  const isEdit = Boolean(editingOperation);

  const currentChain = useMemo(
    () => computeGeneratorOperationChain(generator, existingOperations),
    [generator, existingOperations]
  );

  const lastHorometer = useMemo(() => {
    if (currentChain.length === 0) return 0;
    return currentChain[currentChain.length - 1].horometroFinal;
  }, [currentChain]);

  const availableOperationTypes = useMemo(() => {
    const merged = mergeDefaultOperationTypes(operationTypes);
    if (
      editingOperation?.tipoOperacion &&
      !merged.some((t) => t.codigo === editingOperation.tipoOperacion)
    ) {
      return [
        ...merged,
        { codigo: editingOperation.tipoOperacion, descripcion: '', protectedCode: false },
      ];
    }
    return merged;
  }, [operationTypes, editingOperation]);

  const [fecha, setFecha] = useState('');
  const [tipoOperacion, setTipoOperacion] = useState('IA');
  const [horaInicial, setHoraInicial] = useState('');
  const [horaFinal, setHoraFinal] = useState('');
  const [autoSyncHoraFinal, setAutoSyncHoraFinal] = useState(true);
  const [horometroInicial, setHorometroInicial] = useState('0');
  const [horometroFinal, setHorometroFinal] = useState('');
  const [combustibleAbastecido, setCombustibleAbastecido] = useState('');
  const [combustibleConsumido, setCombustibleConsumido] = useState('');
  const [existenciaInicialManual, setExistenciaInicialManual] = useState('');
  const [useCurrentCoef, setUseCurrentCoef] = useState(true);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setSubmitErrors([]);

    if (editingOperation) {
      setFecha(editingOperation.fecha);
      setTipoOperacion(editingOperation.tipoOperacion);
      setHoraInicial(editingOperation.horaInicial);
      setHoraFinal(editingOperation.horaFinal);
      setAutoSyncHoraFinal(false);
      setHorometroInicial(String(editingOperation.horometroInicial));
      setHorometroFinal(String(editingOperation.horometroFinal));
      setCombustibleAbastecido(String(editingOperation.combustibleAbastecido));
      setCombustibleConsumido(String(editingOperation.combustibleConsumido));
      setExistenciaInicialManual(
        editingOperation.existenciaInicialManual !== undefined &&
          editingOperation.existenciaInicialManual !== null
          ? String(editingOperation.existenciaInicialManual)
          : ''
      );
      setUseCurrentCoef(
        editingOperation.coeficienteEnergiaAplicado === generator.parameters.coeficienteEnergia
      );
    } else {
      const today = new Date().toISOString().slice(0, 10);
      setFecha(today);
      setTipoOperacion(availableOperationTypes[0]?.codigo ?? 'IA');
      setHoraInicial('');
      setHoraFinal('');
      setAutoSyncHoraFinal(true);
      setHorometroInicial(String(lastHorometer));
      setHorometroFinal('');
      setCombustibleAbastecido('');
      setCombustibleConsumido('');
      setExistenciaInicialManual('');
      setUseCurrentCoef(true);
    }
  }, [
    open,
    editingOperation,
    generator.parameters.coeficienteEnergia,
    lastHorometer,
    availableOperationTypes,
  ]);

  const parsedAbastValue =
    combustibleAbastecido.trim() === '' ? 0 : Number(combustibleAbastecido);
  const parsedConsValue =
    combustibleConsumido.trim() === '' ? 0 : Number(combustibleConsumido);
  const hasAbastPositive = Number.isFinite(parsedAbastValue) && parsedAbastValue > 0;
  const hasConsPositive = Number.isFinite(parsedConsValue) && parsedConsValue > 0;

  const fuelOperationMode: 'both' | 'abast_only' | 'cons_only' | 'none' =
    hasAbastPositive && hasConsPositive
      ? 'both'
      : hasAbastPositive
      ? 'abast_only'
      : hasConsPositive
      ? 'cons_only'
      : 'none';

  useEffect(() => {
    if (!open) return;
    if (fuelOperationMode === 'both') {
      if (tipoOperacion !== 'IA+Abast') {
        setTipoOperacion('IA+Abast');
      }
    } else if (fuelOperationMode === 'abast_only') {
      if (tipoOperacion !== 'Abast') {
        setTipoOperacion('Abast');
      }
    } else if (fuelOperationMode === 'cons_only') {
      if (tipoOperacion !== 'IA' && tipoOperacion !== 'SC') {
        setTipoOperacion('IA');
      }
    }
  }, [open, fuelOperationMode, tipoOperacion]);

  const selectOperationTypes = useMemo(() => {
    if (fuelOperationMode === 'both') {
      return availableOperationTypes.filter((t) => t.codigo === 'IA+Abast');
    }
    if (fuelOperationMode === 'abast_only') {
      return availableOperationTypes.filter((t) => t.codigo === 'Abast');
    }
    if (fuelOperationMode === 'cons_only') {
      return availableOperationTypes.filter((t) => t.codigo === 'IA' || t.codigo === 'SC');
    }
    return availableOperationTypes;
  }, [availableOperationTypes, fuelOperationMode]);

  const isTipoOperacionLocked =
    fuelOperationMode === 'both' || fuelOperationMode === 'abast_only';

  useEffect(() => {
    if (!open || !autoSyncHoraFinal) return;
    if (!horaInicial.trim()) {
      setHoraFinal('');
      return;
    }
    if (horometroFinal.trim() === '') {
      setHoraFinal('');
      return;
    }
    const hIni = Number(horometroInicial);
    const hFin = Number(horometroFinal);
    if (!Number.isFinite(hIni) || !Number.isFinite(hFin) || hFin < hIni) {
      return;
    }
    const computedEnd = addHoursToClockTime(horaInicial, hFin - hIni);
    if (computedEnd) {
      setHoraFinal(computedEnd);
    }
  }, [open, autoSyncHoraFinal, horaInicial, horometroInicial, horometroFinal]);

  const appliedCoef =
    isEdit && editingOperation && !useCurrentCoef
      ? editingOperation.coeficienteEnergiaAplicado
      : generator.parameters.coeficienteEnergia;

  const candidateId = editingOperation?.id ?? 'preview-candidate';

  const parsedCandidate: GeneratorOperationRecord = useMemo(() => {
    const parseReqNum = (raw: string) => (raw.trim() === '' ? NaN : Number(raw));
    const parseOptNum = (raw: string) => (raw.trim() === '' ? 0 : Number(raw));
    const hIni = parseReqNum(horometroInicial);
    const hFin = parseReqNum(horometroFinal);
    const abast = parseOptNum(combustibleAbastecido);
    const cons = parseOptNum(combustibleConsumido);
    const exIni =
      existenciaInicialManual.trim() === '' ? null : Number(existenciaInicialManual);

    return {
      id: candidateId,
      generatorId: generator.id,
      fecha,
      tipoOperacion,
      horaInicial,
      horaFinal,
      horometroInicial: Number.isFinite(hIni) ? hIni : NaN,
      horometroFinal: Number.isFinite(hFin) ? hFin : NaN,
      combustibleAbastecido: Number.isFinite(abast) ? abast : NaN,
      combustibleConsumido: Number.isFinite(cons) ? cons : NaN,
      existenciaInicialManual:
        exIni !== null && Number.isFinite(exIni) ? exIni : exIni === null ? null : NaN,
      coeficienteEnergiaAplicado: appliedCoef,
      observaciones: editingOperation?.observaciones ?? '',
      firmaSupervisor: editingOperation?.firmaSupervisor ?? '',
      createdAt: editingOperation?.createdAt ?? '',
      createdBy: editingOperation?.createdBy ?? currentUserLabel,
      updatedAt: editingOperation?.updatedAt ?? '',
      updatedBy: currentUserLabel,
    };
  }, [
    appliedCoef,
    candidateId,
    combustibleAbastecido,
    combustibleConsumido,
    currentUserLabel,
    editingOperation?.createdAt,
    editingOperation?.createdBy,
    editingOperation?.firmaSupervisor,
    editingOperation?.observaciones,
    editingOperation?.updatedAt,
    existenciaInicialManual,
    fecha,
    generator.id,
    horaFinal,
    horaInicial,
    horometroFinal,
    horometroInicial,
    tipoOperacion,
  ]);

  const validationPreview = useMemo(
    () =>
      validateOperationCandidate({
        generator,
        existingOperations,
        candidate: parsedCandidate,
        isEdit,
      }),
    [existingOperations, generator, isEdit, parsedCandidate]
  );

  const timeLiveEval = useMemo(
    () =>
      evaluateHorometerVsTimeWarning(
        Number.isFinite(parsedCandidate.horometroInicial) ? parsedCandidate.horometroInicial : 0,
        Number.isFinite(parsedCandidate.horometroFinal) ? parsedCandidate.horometroFinal : 0,
        horaInicial,
        horaFinal
      ),
    [horaFinal, horaInicial, parsedCandidate.horometroFinal, parsedCandidate.horometroInicial]
  );

  const computedPreviewRow = useMemo(
    () => validationPreview.computedChain.find((r) => r.id === candidateId) ?? null,
    [candidateId, validationPreview.computedChain]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validationPreview.valid) {
      setSubmitErrors(validationPreview.errors);
      return;
    }

    const nowIso = new Date().toISOString();
    const finalId =
      editingOperation?.id ??
      `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const finalRecord: GeneratorOperationRecord = {
      ...parsedCandidate,
      id: finalId,
      createdAt: editingOperation?.createdAt || nowIso,
      updatedAt: nowIso,
      existenciaInicialManual: validationPreview.isCandidateFirstChronological
        ? round2(Number(existenciaInicialManual))
        : parsedCandidate.existenciaInicialManual ?? null,
    };

    onSave(finalRecord, isEdit);
  };

  const hasAllNumericInputs =
    horometroFinal.trim() !== '' &&
    (combustibleConsumido.trim() !== '' || combustibleAbastecido.trim() !== '');

  const hasHistoricalCoefDifference =
    isEdit &&
    editingOperation &&
    editingOperation.coeficienteEnergiaAplicado !== generator.parameters.coeficienteEnergia;

  return (
    <Modal
      open={open}
      title={
        isEdit
          ? `Editar operación · IDGEE ${generator.idgee}`
          : `Nueva operación · IDGEE ${generator.idgee}`
      }
      subtitle={`${generator.marca} (${formatNumber(generator.capacidadKva)} kVA) · ${generator.entidadObjetivo}`}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="gee-operation-form"
            disabled={!validationPreview.valid}
            className="rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isEdit ? 'Guardar cambios' : 'Registrar operación'}
          </button>
        </>
      }
    >
      <form id="gee-operation-form" onSubmit={handleSubmit} className="space-y-3">
        {submitErrors.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
            <p className="font-semibold">No se pudo guardar la operación:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {submitErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Campos compactos de dos en dos */}
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-2.5">
          {/* Par 1: Fecha y Tipo de operación */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600">Fecha *</label>
            <input
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Tipo de operación *
            </label>
            <select
              value={tipoOperacion}
              disabled={isTipoOperacionLocked}
              title={
                fuelOperationMode === 'both'
                  ? 'Seleccionado automáticamente: abastecimiento y consumo registrados'
                  : fuelOperationMode === 'abast_only'
                  ? 'Seleccionado automáticamente: solo combustible abastecido registrado'
                  : fuelOperationMode === 'cons_only'
                  ? 'Disponible IA o SC cuando se registra consumo de combustible'
                  : undefined
              }
              onChange={(e) => setTipoOperacion(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-700"
            >
              {selectOperationTypes.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.descripcion ? `${t.codigo} — ${t.descripcion}` : t.codigo}
                </option>
              ))}
            </select>
          </div>

          {/* Par 2: Hora inicial y Hora final (24h, sin AM/PM) */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Hora inicial (24h)
            </label>
            <Clock24hInput
              value={horaInicial}
              onChange={setHoraInicial}
              ariaLabel="Hora inicial en formato 24 horas"
              className="mt-0.5"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Hora final (auto · 24h)
            </label>
            <Clock24hInput
              readOnly
              disabled
              value={horaFinal}
              placeholder="Auto"
              ariaLabel="Hora final calculada en formato 24 horas"
              title="Se completa automáticamente según los horómetros"
              className="mt-0.5"
            />
          </div>

          {/* Par 3: Horómetro inicial y Horómetro final */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Horómetro inicial (h)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              readOnly
              disabled
              value={horometroInicial}
              title="Igual al horómetro final de la operación anterior"
              className="mt-0.5 w-full cursor-not-allowed select-none rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-600 tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Horómetro final (h) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={horometroFinal}
              onChange={(e) => setHorometroFinal(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Par 4: Combustible consumido y Combustible abastecido */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Comb. consumido (L)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00 (opcional)"
              value={combustibleConsumido}
              onChange={(e) => setCombustibleConsumido(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Comb. abastecido (L)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00 (opcional)"
              value={combustibleAbastecido}
              onChange={(e) => setCombustibleAbastecido(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {timeLiveEval.cruzaMedianoche && (
          <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
            <Info className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
            Cruce de medianoche detectado: {horaInicial} → {horaFinal} (
            {formatNumber(timeLiveEval.intervaloHorarioHoras)} h).
          </p>
        )}

        {timeLiveEval.hasTimeMismatchWarning && timeLiveEval.timeMismatchMessage && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <p className="leading-snug">{timeLiveEval.timeMismatchMessage}</p>
          </div>
        )}

        {validationPreview.isCandidateFirstChronological && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5">
            <label className="block text-[11px] font-semibold text-slate-900">
              Existencia inicial física en tanque (L) *
            </label>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Primer registro cronológico del grupo IDGEE {generator.idgee}.
            </p>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              placeholder="Ej. 0.00 o existencia medida"
              value={existenciaInicialManual}
              onChange={(e) => setExistenciaInicialManual(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </div>
        )}

        {hasHistoricalCoefDifference && editingOperation && (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
            <input
              type="checkbox"
              checked={useCurrentCoef}
              onChange={(e) => setUseCurrentCoef(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD]"
            />
            <span>
              Usar coeficiente vigente ({generator.parameters.coeficienteEnergia}) en lugar del
              histórico ({editingOperation.coeficienteEnergiaAplicado})
            </span>
          </label>
        )}

        {/* Resumen calculado en vivo */}
        <div className="grid grid-cols-5 gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
          <div>
            <p className="text-[10px] text-slate-500">Tiempo</p>
            <p className="font-mono text-[11px] font-semibold tabular-nums text-[#0B5CAD]">
              {formatNumber(timeLiveEval.tiempoTrabajado)} h
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Energía</p>
            <p className="font-mono text-[11px] font-semibold tabular-nums text-slate-900">
              {computedPreviewRow ? formatNumber(computedPreviewRow.energiaGenerada) : '0.00'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Exist. ant.</p>
            <p className="font-mono text-[11px] font-semibold tabular-nums text-slate-900">
              {computedPreviewRow ? `${formatNumber(computedPreviewRow.existenciaAnterior)} L` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">Exist. final</p>
            <p
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                computedPreviewRow && computedPreviewRow.existenciaActual < 0
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {computedPreviewRow ? `${formatNumber(computedPreviewRow.existenciaActual)} L` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">IC</p>
            <p className="font-mono text-[11px] font-semibold tabular-nums text-slate-900">
              {computedPreviewRow && computedPreviewRow.ic !== null
                ? `${formatNumber(computedPreviewRow.ic)}`
                : 'N/D'}
            </p>
          </div>
        </div>

        {hasAllNumericInputs &&
          (validationPreview.valid ? (
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Secuencia cronológica de combustible consistente.
            </p>
          ) : (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
              {validationPreview.errors.map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          ))}
      </form>
    </Modal>
  );
}
