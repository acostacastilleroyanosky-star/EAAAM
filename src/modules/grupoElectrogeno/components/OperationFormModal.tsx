import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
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

  const [fecha, setFecha] = useState('');
  const [tipoOperacion, setTipoOperacion] = useState('IA');
  const [horaInicial, setHoraInicial] = useState('');
  const [horaFinal, setHoraFinal] = useState('');
  const [autoSyncHoraFinal, setAutoSyncHoraFinal] = useState(true);
  const [horometroInicial, setHorometroInicial] = useState('0');
  const [horometroFinal, setHorometroFinal] = useState('0');
  const [combustibleAbastecido, setCombustibleAbastecido] = useState('0');
  const [combustibleConsumido, setCombustibleConsumido] = useState('0');
  const [existenciaInicialManual, setExistenciaInicialManual] = useState('');
  const [useCurrentCoef, setUseCurrentCoef] = useState(true);
  const [observaciones, setObservaciones] = useState('');
  const [firmaSupervisor, setFirmaSupervisor] = useState('');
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
      setObservaciones(editingOperation.observaciones);
      setFirmaSupervisor(editingOperation.firmaSupervisor);
    } else {
      const today = new Date().toISOString().slice(0, 10);
      setFecha(today);
      setTipoOperacion(operationTypes[0]?.codigo ?? 'IA');
      setHoraInicial('');
      setHoraFinal('');
      setAutoSyncHoraFinal(true);
      setHorometroInicial(String(lastHorometer));
      setHorometroFinal(String(lastHorometer));
      setCombustibleAbastecido('0');
      setCombustibleConsumido('0');
      setExistenciaInicialManual('');
      setUseCurrentCoef(true);
      setObservaciones('');
      setFirmaSupervisor('');
    }
  }, [open, editingOperation, generator.parameters.coeficienteEnergia, lastHorometer, operationTypes]);

  useEffect(() => {
    if (!open || !autoSyncHoraFinal) return;
    if (!horaInicial.trim()) {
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
  const nowIso = new Date().toISOString();

  const parsedCandidate: GeneratorOperationRecord = useMemo(() => {
    const hIni = Number(horometroInicial);
    const hFin = Number(horometroFinal);
    const abast = Number(combustibleAbastecido);
    const cons = Number(combustibleConsumido);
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
      existenciaInicialManual: exIni !== null && Number.isFinite(exIni) ? exIni : exIni === null ? null : NaN,
      coeficienteEnergiaAplicado: appliedCoef,
      observaciones: observaciones.trim(),
      firmaSupervisor: firmaSupervisor.trim(),
      createdAt: editingOperation?.createdAt ?? nowIso,
      createdBy: editingOperation?.createdBy ?? currentUserLabel,
      updatedAt: nowIso,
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
    existenciaInicialManual,
    fecha,
    firmaSupervisor,
    generator.id,
    horaFinal,
    horaInicial,
    horometroFinal,
    horometroInicial,
    nowIso,
    observaciones,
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

    const finalId =
      editingOperation?.id ??
      `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const finalRecord: GeneratorOperationRecord = {
      ...parsedCandidate,
      id: finalId,
      existenciaInicialManual: validationPreview.isCandidateFirstChronological
        ? round2(Number(existenciaInicialManual))
        : parsedCandidate.existenciaInicialManual ?? null,
    };

    onSave(finalRecord, isEdit);
  };

  const hasHistoricalCoefDifference =
    isEdit &&
    editingOperation &&
    editingOperation.coeficienteEnergiaAplicado !== generator.parameters.coeficienteEnergia;

  return (
    <Modal
      open={open}
      title={
        isEdit
          ? `Editar operación · GEE IDGEE ${generator.idgee}`
          : `Registrar operación · GEE IDGEE ${generator.idgee}`
      }
      subtitle={`${generator.marca} (${formatNumber(generator.capacidadKva)} kVA) · ${generator.entidadObjetivo}`}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="gee-operation-form"
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            {isEdit ? 'Guardar cambios' : 'Registrar operación'}
          </button>
        </>
      }
    >
      <form id="gee-operation-form" onSubmit={handleSubmit} className="space-y-5">
        {submitErrors.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <p className="font-semibold">No se pudo guardar la operación:</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {submitErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Bloque 1: Fecha, Tipo, Hora inicial y Hora final en un solo renglón */}
        <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
          <h3 className="text-xs font-semibold text-slate-900">1. Datos de arranque y horario</h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Fecha *</label>
              <input
                type="date"
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Tipo de operación *
              </label>
              <select
                value={tipoOperacion}
                onChange={(e) => setTipoOperacion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {operationTypes.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.descripcion ? `${t.codigo} — ${t.descripcion}` : t.codigo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Hora inicial
              </label>
              <input
                type="time"
                value={horaInicial}
                onChange={(e) => setHoraInicial(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Hora final (auto)
              </label>
              <input
                type="time"
                readOnly
                disabled
                value={horaFinal}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600 cursor-not-allowed select-none"
                title="Se completa automáticamente según los horómetros"
              />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            La hora final se calcula automáticamente en relación con los horómetros y la hora inicial.
          </p>
          {timeLiveEval.cruzaMedianoche && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600">
              <Info className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              Cruce de medianoche detectado entre {horaInicial} y {horaFinal} ({formatNumber(timeLiveEval.intervaloHorarioHoras)} h transcurridas).
            </p>
          )}
        </section>

        {/* Bloque 2: Horómetros, Combustible consumido y combustible abastecido en un solo renglón */}
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">2. Horómetros y combustible</h3>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#1E3A5F]">
              Tiempo trabajado: {formatNumber(timeLiveEval.tiempoTrabajado)} h
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Horómetro inicial (h) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={horometroInicial}
                onChange={(e) => setHorometroInicial(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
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
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Combustible consumido (L) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={combustibleConsumido}
                onChange={(e) => setCombustibleConsumido(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Combustible abastecido (L) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={combustibleAbastecido}
                onChange={(e) => setCombustibleAbastecido(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {timeLiveEval.hasTimeMismatchWarning && timeLiveEval.timeMismatchMessage && (
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">Advertencia de consistencia horaria</p>
                <p className="mt-0.5 leading-relaxed">{timeLiveEval.timeMismatchMessage}</p>
              </div>
            </div>
          )}
        </section>

        {/* Bloque 3: Existencia Inicial (si es primer registro) y Balance de Tanque */}
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-xs font-semibold text-slate-900">
            3. Balance de tanque y energía generada
          </h3>

          {validationPreview.isCandidateFirstChronological && (
            <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5">
              <label className="block text-xs font-semibold text-slate-900">
                Existencia inicial de combustible antes de esta operación (L) *
              </label>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Este registro ocupa la primera posición cronológica del grupo IDGEE {generator.idgee}.
                Ingresa la existencia física real disponible al inicio (el sistema no inventa saldos iniciales).
              </p>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="Ej. 0.00 o existencia medida en tanque"
                value={existenciaInicialManual}
                onChange={(e) => setExistenciaInicialManual(e.target.value)}
                className="mt-2 w-full max-w-xs rounded-lg border border-blue-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Combustible abastecido (L) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={combustibleAbastecido}
                onChange={(e) => setCombustibleAbastecido(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Combustible consumido (L) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={combustibleConsumido}
                onChange={(e) => setCombustibleConsumido(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {hasHistoricalCoefDifference && editingOperation && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={useCurrentCoef}
                  onChange={(e) => setUseCurrentCoef(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#1E3A5F]"
                />
                <span>
                  Recalcular energía con el coeficiente vigente ({generator.parameters.coeficienteEnergia}) en lugar del coeficiente histórico guardado ({editingOperation.coeficienteEnergiaAplicado})
                </span>
              </label>
            </div>
          )}

          {/* Vista previa calculada en vivo */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
            <div>
              <p className="text-[11px] text-slate-500">Energía generada</p>
              <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {computedPreviewRow ? formatNumber(computedPreviewRow.energiaGenerada) : '0.00'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Existencia anterior</p>
              <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {computedPreviewRow ? `${formatNumber(computedPreviewRow.existenciaAnterior)} L` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Existencia final</p>
              <p
                className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                  computedPreviewRow && computedPreviewRow.existenciaActual < 0
                    ? 'text-red-700'
                    : 'text-emerald-700'
                }`}
              >
                {computedPreviewRow ? `${formatNumber(computedPreviewRow.existenciaActual)} L` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Índice consumo (IC)</p>
              <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                {computedPreviewRow
                  ? computedPreviewRow.ic !== null
                    ? `${formatNumber(computedPreviewRow.ic)} L/h`
                    : 'No disponible'
                  : '—'}
              </p>
            </div>
          </div>

          {validationPreview.valid ? (
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Secuencia cronológica de combustible consistente (sin existencias negativas).
            </p>
          ) : (
            <div className="mt-2.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
              {validationPreview.errors.map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}
        </section>

        {/* Bloque 4: Observaciones y Firma */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600">Observaciones</label>
            <input
              type="text"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Prueba periódica sin carga, corte de fluido eléctrico, abastecimiento..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Firma / Supervisor
            </label>
            <input
              type="text"
              value={firmaSupervisor}
              onChange={(e) => setFirmaSupervisor(e.target.value)}
              placeholder="Nombre o iniciales"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </section>
      </form>
    </Modal>
  );
}
