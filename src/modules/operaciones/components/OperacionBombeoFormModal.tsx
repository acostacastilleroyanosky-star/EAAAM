import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, AlertCircle, Droplets, History } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { round2 } from '../../../services/electricidadEngine';
import {
  MAX_HORAS_BOMBEO_DIA,
  MIN_HORAS_BOMBEO_DIA,
  getNextExpectedOperacionDate,
  getPreviousOperacionRecord,
  validateOperacionBombeo,
} from '../../../services/operacionesEngine';
import type { ServicioElectricoRecord } from '../../../types/generales';
import {
  getOperacionActividadLabel,
  type OperacionBombeoRecord,
} from '../../../types/operaciones';
import { formatNumber } from '../../../utils/numberFormat';

interface OperacionBombeoFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  defaultServicioId?: string;
  initialRecord: OperacionBombeoRecord | null;
  services: ServicioElectricoRecord[];
  existingRecords: OperacionBombeoRecord[];
  currentUserLabel?: string;
  onClose: () => void;
  onSave: (record: OperacionBombeoRecord) => void;
}

export function OperacionBombeoFormModal({
  open,
  mode,
  defaultServicioId,
  initialRecord,
  services,
  existingRecords,
  currentUserLabel,
  onClose,
  onSave,
}: OperacionBombeoFormModalProps) {
  const [servicioId, setServicioId] = useState('');
  const [fecha, setFecha] = useState('');
  const [horasBombeo, setHorasBombeo] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (mode === 'edit' && initialRecord) {
      setServicioId(initialRecord.servicioId);
      setFecha(initialRecord.fecha);
      setHorasBombeo(String(round2(initialRecord.horasBombeo)));
      setObservaciones(initialRecord.observaciones ?? '');
      return;
    }

    const validDefault =
      defaultServicioId && services.some((s) => s.id === defaultServicioId)
        ? defaultServicioId
        : undefined;
    const initServId = validDefault || services[0]?.id || '';
    const nextInfo = getNextExpectedOperacionDate(existingRecords, initServId);
    setServicioId(initServId);
    setFecha(nextInfo.nextDate ?? new Date().toISOString().slice(0, 10));
    setHorasBombeo('');
    setObservaciones('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, defaultServicioId, initialRecord]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === servicioId) ?? null,
    [services, servicioId]
  );

  const expectedNextInfo = useMemo(
    () => getNextExpectedOperacionDate(existingRecords, servicioId),
    [existingRecords, servicioId]
  );

  const previousReference = useMemo(
    () =>
      getPreviousOperacionRecord(existingRecords, servicioId, {
        excludeId: mode === 'edit' ? initialRecord?.id : undefined,
        beforeDate: fecha || undefined,
      }),
    [existingRecords, servicioId, mode, initialRecord?.id, fecha]
  );

  const parsedHorasPreview = useMemo(() => {
    if (horasBombeo.trim() === '') return null;
    const n = Number(horasBombeo);
    if (!Number.isFinite(n) || n < MIN_HORAS_BOMBEO_DIA || n > MAX_HORAS_BOMBEO_DIA) {
      return null;
    }
    return round2((n / MAX_HORAS_BOMBEO_DIA) * 100);
  }, [horasBombeo]);

  const clearError = (...fields: string[]) => {
    setErrors((prev) => {
      if (!fields.some((f) => Boolean(prev[f]))) return prev;
      const copy = { ...prev };
      fields.forEach((f) => {
        delete copy[f];
      });
      return copy;
    });
  };

  const handleKeepPreviousHours = () => {
    if (!previousReference) return;
    setHorasBombeo(String(round2(previousReference.horasBombeo)));
    clearError('horasBombeo');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const parsedHours = horasBombeo.trim() === '' ? Number.NaN : Number(horasBombeo);
    const trimmedFecha = fecha.trim();
    const trimmedNotes = observaciones.trim();

    const validation = validateOperacionBombeo({
      candidate: {
        id: mode === 'edit' && initialRecord ? initialRecord.id : undefined,
        servicioId,
        fecha: trimmedFecha,
        horasBombeo: parsedHours,
        observaciones: trimmedNotes,
      },
      services,
      existingRecords,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const nowIso = new Date().toISOString();
    const actorName = (currentUserLabel ?? '').trim() || 'Usuario EAAAM';
    const preservedCreatedBy =
      mode === 'edit' && initialRecord?.createdBy
        ? initialRecord.createdBy
        : mode === 'create'
          ? actorName
          : undefined;

    const record: OperacionBombeoRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `opb-${Date.now()}`,
      servicioId,
      fecha: trimmedFecha,
      horasBombeo: round2(parsedHours),
      observaciones: trimmedNotes,
      createdAt:
        mode === 'edit' && initialRecord ? initialRecord.createdAt : nowIso,
      ...(preservedCreatedBy ? { createdBy: preservedCreatedBy } : {}),
      updatedAt: nowIso,
      updatedBy: actorName,
    };

    onSave(record);
  };

  return (
    <Modal
      open={open}
      title={
        mode === 'create'
          ? 'Registrar horas diarias de bombeo'
          : 'Editar registro de bombeo diario'
      }
      subtitle="Selecciona una estación de bombeo o rebombeo de agua y registra el total de horas trabajadas en el día (0 a 24 h)"
      onClose={onClose}
      maxWidthClass="max-w-xl"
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
            form="operaciones-bombeo-form"
            disabled={services.length === 0}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {mode === 'create' ? 'Registrar horas' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="operaciones-bombeo-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-3.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#084685]">
            <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
            Estación y fecha del parte diario
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="opb-servicio" className="mb-1 block text-xs font-medium text-slate-700">
                Estación (Bombeo / Rebombeo) <span className="text-red-600">*</span>
              </label>
              <select
                id="opb-servicio"
                value={servicioId}
                disabled={mode === 'edit'}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setServicioId(nextId);
                  if (mode === 'create') {
                    const nextInfo = getNextExpectedOperacionDate(existingRecords, nextId);
                    setFecha(nextInfo.nextDate ?? new Date().toISOString().slice(0, 10));
                  }
                  clearError('servicioId', 'fecha');
                }}
                className={`w-full rounded-lg border bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 ${
                  errors.servicioId
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              >
                <option value="">Selecciona una estación...</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombreServicio} · Folio {s.folio} ({s.municipio})
                  </option>
                ))}
              </select>
              {selectedService && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Actividad:{' '}
                  <span className="font-medium text-slate-700">
                    {getOperacionActividadLabel(selectedService.actividad)}
                  </span>{' '}
                  · Ruta {selectedService.ruta}
                </p>
              )}
              {services.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No existen servicios clasificados como Estaciones de Bombeo o Estaciones de Rebombeo en Generales.
                </p>
              )}
              {errors.servicioId && (
                <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {errors.servicioId}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="opb-fecha" className="mb-1 block text-xs font-medium text-slate-700">
                Fecha de operación <span className="text-red-600">*</span>
              </label>
              <input
                id="opb-fecha"
                type="date"
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value);
                  clearError('fecha');
                }}
                className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                  errors.fecha
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />
              {mode === 'create' && expectedNextInfo.nextDate && fecha !== expectedNextInfo.nextDate && (
                <button
                  type="button"
                  onClick={() => {
                    setFecha(expectedNextInfo.nextDate ?? fecha);
                    clearError('fecha');
                  }}
                  className="mt-1 text-[10px] font-medium text-[#0B5CAD] hover:underline"
                >
                  Usar sugerida: {expectedNextInfo.nextDate}
                </button>
              )}
              {errors.fecha && (
                <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {errors.fecha}
                </p>
              )}
            </div>
          </div>

          {previousReference && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-[11px] text-blue-950">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <History className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                Último registro ({previousReference.fecha}):
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {formatNumber(previousReference.horasBombeo)} h
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#084685]">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Tiempo total de bombeo diario
            </h3>

            {previousReference && (
              <button
                type="button"
                onClick={handleKeepPreviousHours}
                title={`Copiar horas registradas el ${previousReference.fecha}`}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-[#0B5CAD] transition-colors hover:border-[#0B5CAD] hover:bg-blue-100"
              >
                <History className="h-3 w-3" aria-hidden="true" />
                Mantener horas anteriores
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="opb-horas" className="mb-1 block text-xs font-medium text-slate-700">
                Horas bombeadas en el día <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="opb-horas"
                  type="number"
                  step="0.01"
                  min={MIN_HORAS_BOMBEO_DIA}
                  max={MAX_HORAS_BOMBEO_DIA}
                  value={horasBombeo}
                  onChange={(e) => {
                    setHorasBombeo(e.target.value);
                    clearError('horasBombeo');
                  }}
                  placeholder="Ej. 16.50"
                  className={`w-full rounded-lg border bg-white py-2 pr-10 pl-3 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                    errors.horasBombeo
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                  }`}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-medium text-slate-400">
                  h
                </span>
              </div>
              {errors.horasBombeo ? (
                <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {errors.horasBombeo}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  Rango permitido: 0 a 24 h.{' '}
                  {parsedHorasPreview !== null && (
                    <span className="font-mono font-medium text-slate-700">
                      ({formatNumber(parsedHorasPreview)}% del día)
                    </span>
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600">
              <p className="font-semibold text-slate-800">Nota operativa</p>
              <p className="mt-0.5 leading-relaxed">
                Registra <span className="font-mono font-semibold text-slate-800">0</span> si la estación no bombeó ese día por avería, mantenimiento o falta de fluido eléctrico.
              </p>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="opb-obs" className="text-xs font-medium text-slate-700">
                Observaciones
              </label>
              <span className="font-mono text-[10px] text-slate-400">
                {observaciones.length}/500
              </span>
            </div>
            <textarea
              id="opb-obs"
              rows={3}
              maxLength={500}
              value={observaciones}
              onChange={(e) => {
                setObservaciones(e.target.value);
                clearError('observaciones');
              }}
              placeholder="Interrupciones eléctricas, paradas por mantenimiento, rotación de bombas o incidencias..."
              className={`w-full rounded-lg border bg-white px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                errors.observaciones
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                  : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
              }`}
            />
            {errors.observaciones && (
              <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
                <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                {errors.observaciones}
              </p>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
