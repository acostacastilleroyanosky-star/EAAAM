import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, History, Info, RefreshCw, Zap } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  getNextExpectedReadingDate,
  round2,
  sortReadingsChronologically,
  validateAutolectura,
} from '../../../services/electricidadEngine';
import type { AutolecturaRecord } from '../../../types/electricidad';
import {
  getServicioEstadoMetro,
  getServicioEstadoMetroLabel,
  requiresManualAutolectura,
  type ServicioElectricoRecord,
} from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

export interface AutolecturaSaveMeta {
  updateNumeroMetro?: string;
  clearAjustePendiente?: boolean;
}

interface AutolecturaFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  defaultServicioId?: string;
  initialRecord: AutolecturaRecord | null;
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
  currentUserLabel?: string;
  onClose: () => void;
  onSave: (record: AutolecturaRecord, meta?: AutolecturaSaveMeta) => void;
}

export function AutolecturaFormModal({
  open,
  mode,
  defaultServicioId,
  initialRecord,
  services,
  existingReadings,
  currentUserLabel,
  onClose,
  onSave,
}: AutolecturaFormModalProps) {
  const [servicioId, setServicioId] = useState('');
  const [fecha, setFecha] = useState('');
  const [lecturaPico, setLecturaPico] = useState('');
  const [lecturaDia, setLecturaDia] = useState('');
  const [lecturaMadrugada, setLecturaMadrugada] = useState('');
  const [lecturaReactivo, setLecturaReactivo] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [cambioMetro, setCambioMetro] = useState(false);
  const [nuevoNumeroMetro, setNuevoNumeroMetro] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const comparisonAlertRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errors.previousComparison) {
      comparisonAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errors.previousComparison]);

  const selectableServices = useMemo(
    () => (mode === 'create' ? services.filter((s) => requiresManualAutolectura(s)) : services),
    [mode, services]
  );

  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (mode === 'edit' && initialRecord) {
      const svc = services.find((s) => s.id === initialRecord.servicioId);
      setServicioId(initialRecord.servicioId);
      setFecha(initialRecord.fecha);
      setLecturaPico(String(initialRecord.lecturaPico));
      setLecturaDia(String(initialRecord.lecturaDia));
      setLecturaMadrugada(String(initialRecord.lecturaMadrugada));
      setLecturaReactivo(String(initialRecord.lecturaReactivo));
      setObservaciones(initialRecord.observaciones);
      setCambioMetro(Boolean(initialRecord.cambioMetro));
      setNuevoNumeroMetro(initialRecord.numeroMetro ?? svc?.numeroMetroActivo ?? '');
      return;
    }

    const validDefault =
      defaultServicioId && selectableServices.some((s) => s.id === defaultServicioId)
        ? defaultServicioId
        : undefined;
    const initServId = validDefault || selectableServices[0]?.id || '';
    const initService = services.find((s) => s.id === initServId);
    const nextInfo = getNextExpectedReadingDate(existingReadings, initServId);
    setServicioId(initServId);
    setFecha(nextInfo.nextDate ?? new Date().toISOString().slice(0, 10));
    setLecturaPico('');
    setLecturaDia('');
    setLecturaMadrugada('');
    setLecturaReactivo('');
    setObservaciones('');
    setCambioMetro(false);
    setNuevoNumeroMetro(initService?.numeroMetroActivo ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, defaultServicioId, initialRecord]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === servicioId) ?? null,
    [services, servicioId]
  );

  const expectedNextInfo = useMemo(
    () => getNextExpectedReadingDate(existingReadings, servicioId),
    [existingReadings, servicioId]
  );

  const isDateLocked =
    mode === 'create' &&
    Boolean(servicioId) &&
    expectedNextInfo.hasPriorReadings &&
    Boolean(expectedNextInfo.nextDate);

  useEffect(() => {
    if (!open || mode !== 'create') return;
    if (expectedNextInfo.nextDate && fecha !== expectedNextInfo.nextDate) {
      setFecha(expectedNextInfo.nextDate);
    }
  }, [open, mode, expectedNextInfo.nextDate, fecha]);

  // Última lectura previa registrada del servicio seleccionado (referencia rápida)
  const previousReference = useMemo(() => {
    if (!servicioId) return null;
    const list = sortReadingsChronologically(
      existingReadings.filter(
        (r) =>
          r.servicioId === servicioId &&
          r.id !== initialRecord?.id &&
          (!fecha || r.fecha < fecha)
      )
    );
    return list.length > 0 ? list[list.length - 1] : null;
  }, [servicioId, existingReadings, initialRecord?.id, fecha]);

  const wasReactivatedPending = Boolean(selectedService?.permitirAjusteManualPendiente);
  const allowNonMonotonic = Boolean(cambioMetro || wasReactivatedPending);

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

  const handleKeepPreviousReading = () => {
    if (!previousReference) return;
    setLecturaPico(String(round2(previousReference.lecturaPico)));
    setLecturaDia(String(round2(previousReference.lecturaDia)));
    setLecturaMadrugada(String(round2(previousReference.lecturaMadrugada)));
    setLecturaReactivo(String(round2(previousReference.lecturaReactivo)));
    clearError(
      'lecturaPico',
      'lecturaDia',
      'lecturaMadrugada',
      'lecturaReactivo',
      'previousComparison'
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const effectiveFecha =
      isDateLocked && expectedNextInfo.nextDate ? expectedNextInfo.nextDate : fecha;

    const pico = lecturaPico === '' ? Number.NaN : Number(lecturaPico);
    const dia = lecturaDia === '' ? Number.NaN : Number(lecturaDia);
    const madrugada = lecturaMadrugada === '' ? Number.NaN : Number(lecturaMadrugada);
    const reactivo = lecturaReactivo === '' ? Number.NaN : Number(lecturaReactivo);

    const validation = validateAutolectura({
      candidate: {
        id: mode === 'edit' && initialRecord ? initialRecord.id : undefined,
        servicioId,
        fecha: effectiveFecha,
        lecturaPico: pico,
        lecturaDia: dia,
        lecturaMadrugada: madrugada,
        lecturaReactivo: reactivo,
        cambioMetro,
      },
      services,
      existingReadings,
      allowNonMonotonic,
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
    const cleanNewMetro = nuevoNumeroMetro.trim().toUpperCase();
    const currentMetro = (selectedService?.numeroMetroActivo ?? '').trim().toUpperCase();

    const record: AutolecturaRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `alec-${Date.now()}`,
      servicioId,
      fecha: effectiveFecha,
      createdAt:
        mode === 'edit' && initialRecord
          ? initialRecord.createdAt
          : nowIso,
      lecturaPico: round2(pico),
      lecturaDia: round2(dia),
      lecturaMadrugada: round2(madrugada),
      lecturaReactivo: round2(reactivo),
      observaciones: observaciones.trim(),
      ...(cambioMetro ? { cambioMetro: true } : {}),
      ...(cambioMetro && cleanNewMetro ? { numeroMetro: cleanNewMetro } : {}),
      ...(preservedCreatedBy ? { createdBy: preservedCreatedBy } : {}),
      updatedAt: nowIso,
      updatedBy: actorName,
    };

    const meta: AutolecturaSaveMeta = {
      ...(cambioMetro && cleanNewMetro && cleanNewMetro !== currentMetro
        ? { updateNumeroMetro: cleanNewMetro }
        : {}),
      ...(wasReactivatedPending ? { clearAjustePendiente: true } : {}),
    };

    onSave(record, meta);
  };

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Registrar autolectura eléctrica' : 'Editar autolectura eléctrica'}
      subtitle="Selecciona el servicio eléctrico, la fecha de autolectura y digita las lecturas acumuladas"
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
            form="electricidad-reading-form"
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            {mode === 'create' ? 'Registrar autolectura' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="electricidad-reading-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Datos generales */}
        <div className="space-y-3.5">
          <h3 className="text-xs font-semibold text-[#084685]">
            Datos generales del servicio
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="alec-servicio" className="mb-1 block text-xs font-medium text-slate-700">
                Servicio eléctrico (Generales) <span className="text-red-600">*</span>
              </label>
              <select
                id="alec-servicio"
                value={servicioId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const nextSvc = services.find((s) => s.id === nextId);
                  setServicioId(nextId);
                  setCambioMetro(false);
                  setNuevoNumeroMetro(nextSvc?.numeroMetroActivo ?? '');
                  if (mode === 'create') {
                    const nextInfo = getNextExpectedReadingDate(existingReadings, nextId);
                    setFecha(nextInfo.nextDate ?? new Date().toISOString().slice(0, 10));
                  }
                  clearError('servicioId', 'fecha', 'previousComparison');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Selecciona un servicio eléctrico...</option>
                {selectableServices.map((s) => {
                  const estado = getServicioEstadoMetro(s);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.nombreServicio} · Folio {s.folio} ({s.municipio})
                      {estado !== 'operativo' ? ` [${getServicioEstadoMetroLabel(estado)}]` : ''}
                    </option>
                  );
                })}
              </select>
              {services.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No hay servicios eléctricos registrados en Generales todavía.
                </p>
              )}
              {services.length > 0 && mode === 'create' && selectableServices.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No hay servicios con metro operativo para captura manual (los servicios defectuosos, sin servicio o no metrados no requieren captura manual).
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
              <label htmlFor="alec-fecha" className="mb-1 block text-xs font-medium text-slate-700">
                Fecha de autolectura <span className="text-red-600">*</span>
              </label>
              <input
                id="alec-fecha"
                type="date"
                value={fecha}
                readOnly={isDateLocked}
                disabled={isDateLocked}
                title={
                  isDateLocked
                    ? 'Asignada automáticamente al día siguiente del último registro para mantener la secuencia diaria'
                    : undefined
                }
                onChange={(e) => {
                  if (isDateLocked) return;
                  setFecha(e.target.value);
                  clearError('fecha', 'previousComparison');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-600"
              />
              {errors.fecha && (
                <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {errors.fecha}
                </p>
              )}
            </div>
          </div>

          {wasReactivatedPending && mode === 'create' && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-[11px] text-blue-950">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
              <span>
                <strong>Servicio reactivado:</strong> puedes registrar manualmente esta primera lectura aunque sus valores no coincidan o sean menores que los anteriores. Si se instaló un metro contador nuevo, márcalo debajo.
              </span>
            </div>
          )}

          {previousReference && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-[11px] text-blue-950">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <History className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                Lectura anterior ({previousReference.fecha}):
              </span>
              <span className="font-mono tabular-nums">
                Pico: {formatNumber(previousReference.lecturaPico)} · Día:{' '}
                {formatNumber(previousReference.lecturaDia)} · Madrugada:{' '}
                {formatNumber(previousReference.lecturaMadrugada)} · Reactivo:{' '}
                {formatNumber(previousReference.lecturaReactivo)}
              </span>
            </div>
          )}

          {previousReference && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 space-y-2">
              <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={cambioMetro}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCambioMetro(checked);
                    if (checked) {
                      clearError(
                        'lecturaPico',
                        'lecturaDia',
                        'lecturaMadrugada',
                        'lecturaReactivo',
                        'previousComparison'
                      );
                    }
                  }}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
                <span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <RefreshCw className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                    ¿Se reemplazó con un metro contador nuevo?
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    Permite registrar valores distintos o menores respecto a la lectura anterior e inicia una nueva serie en Bitácora.
                  </span>
                </span>
              </label>

              {cambioMetro && (
                <div className="pl-5">
                  <label
                    htmlFor="alec-nuevo-metro"
                    className="mb-1 block text-[11px] font-medium text-slate-700"
                  >
                    Número del nuevo metro activo (opcional)
                  </label>
                  <input
                    id="alec-nuevo-metro"
                    type="text"
                    maxLength={60}
                    value={nuevoNumeroMetro}
                    onChange={(e) => setNuevoNumeroMetro(e.target.value)}
                    placeholder="Ej. MT-905112"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase text-slate-800 placeholder:normal-case placeholder:font-sans focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Datos de lectura */}
        <div className="space-y-3.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#084685]">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Datos de lectura acumulada del metro
            </h3>

            {previousReference && (
              <button
                type="button"
                onClick={handleKeepPreviousReading}
                title={`Copiar valores registrados el ${previousReference.fecha}`}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-[#0B5CAD] transition-colors hover:border-[#0B5CAD] hover:bg-blue-100"
              >
                <History className="h-3 w-3" aria-hidden="true" />
                Mantener lectura anterior
              </button>
            )}
          </div>

          {errors.previousComparison && (
            <div
              ref={comparisonAlertRef}
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-red-950">
                  No se permite registrar una lectura menor que la lectura anterior
                </p>
                <p className="text-[11px] leading-relaxed text-red-800">
                  {errors.previousComparison}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="alec-pico" className="mb-1 block text-xs font-medium text-slate-700">
                Lectura de pico <span className="text-red-600">*</span>
              </label>
              <input
                id="alec-pico"
                type="number"
                step="0.01"
                min="0"
                value={lecturaPico}
                onChange={(e) => {
                  setLecturaPico(e.target.value);
                  clearError('lecturaPico', 'previousComparison');
                }}
                placeholder="0.00"
                className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                  errors.lecturaPico
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />
              {errors.lecturaPico && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.lecturaPico}</p>
              )}
            </div>

            <div>
              <label htmlFor="alec-dia" className="mb-1 block text-xs font-medium text-slate-700">
                Lectura de día <span className="text-red-600">*</span>
              </label>
              <input
                id="alec-dia"
                type="number"
                step="0.01"
                min="0"
                value={lecturaDia}
                onChange={(e) => {
                  setLecturaDia(e.target.value);
                  clearError('lecturaDia', 'previousComparison');
                }}
                placeholder="0.00"
                className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                  errors.lecturaDia
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />
              {errors.lecturaDia && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.lecturaDia}</p>
              )}
            </div>

            <div>
              <label htmlFor="alec-mad" className="mb-1 block text-xs font-medium text-slate-700">
                Lectura de madrugada <span className="text-red-600">*</span>
              </label>
              <input
                id="alec-mad"
                type="number"
                step="0.01"
                min="0"
                value={lecturaMadrugada}
                onChange={(e) => {
                  setLecturaMadrugada(e.target.value);
                  clearError('lecturaMadrugada', 'previousComparison');
                }}
                placeholder="0.00"
                className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                  errors.lecturaMadrugada
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />
              {errors.lecturaMadrugada && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {errors.lecturaMadrugada}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="alec-reac" className="mb-1 block text-xs font-medium text-slate-700">
                Lectura de reactivo <span className="text-red-600">*</span>
              </label>
              <input
                id="alec-reac"
                type="number"
                step="0.01"
                min="0"
                value={lecturaReactivo}
                onChange={(e) => {
                  setLecturaReactivo(e.target.value);
                  clearError('lecturaReactivo', 'previousComparison');
                }}
                placeholder="0.00"
                className={`w-full rounded-lg border bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:ring-2 focus:outline-none ${
                  errors.lecturaReactivo
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
                }`}
              />
              {errors.lecturaReactivo && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {errors.lecturaReactivo}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="alec-obs" className="mb-1 block text-xs font-medium text-slate-700">
                Observaciones
              </label>
              <textarea
                id="alec-obs"
                rows={2}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Estado del metro contador, horario de toma o incidencias observadas..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
