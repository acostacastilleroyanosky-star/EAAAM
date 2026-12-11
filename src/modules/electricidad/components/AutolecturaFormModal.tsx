import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, History, Zap } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  round2,
  sortReadingsChronologically,
  validateAutolectura,
} from '../../../services/electricidadEngine';
import type { AutolecturaRecord } from '../../../types/electricidad';
import type { ServicioElectricoRecord } from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface AutolecturaFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  defaultServicioId?: string;
  initialRecord: AutolecturaRecord | null;
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
  onClose: () => void;
  onSave: (record: AutolecturaRecord) => void;
}

export function AutolecturaFormModal({
  open,
  mode,
  defaultServicioId,
  initialRecord,
  services,
  existingReadings,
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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const comparisonAlertRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errors.previousComparison) {
      comparisonAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errors.previousComparison]);

  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (mode === 'edit' && initialRecord) {
      setServicioId(initialRecord.servicioId);
      setFecha(initialRecord.fecha);
      setLecturaPico(String(initialRecord.lecturaPico));
      setLecturaDia(String(initialRecord.lecturaDia));
      setLecturaMadrugada(String(initialRecord.lecturaMadrugada));
      setLecturaReactivo(String(initialRecord.lecturaReactivo));
      setObservaciones(initialRecord.observaciones);
      return;
    }

    setServicioId(defaultServicioId || services[0]?.id || '');
    setFecha(new Date().toISOString().slice(0, 10));
    setLecturaPico('');
    setLecturaDia('');
    setLecturaMadrugada('');
    setLecturaReactivo('');
    setObservaciones('');
  }, [open, mode, defaultServicioId, initialRecord, services]);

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const pico = lecturaPico === '' ? Number.NaN : Number(lecturaPico);
    const dia = lecturaDia === '' ? Number.NaN : Number(lecturaDia);
    const madrugada = lecturaMadrugada === '' ? Number.NaN : Number(lecturaMadrugada);
    const reactivo = lecturaReactivo === '' ? Number.NaN : Number(lecturaReactivo);

    const validation = validateAutolectura({
      candidate: {
        id: mode === 'edit' && initialRecord ? initialRecord.id : undefined,
        servicioId,
        fecha,
        lecturaPico: pico,
        lecturaDia: dia,
        lecturaMadrugada: madrugada,
        lecturaReactivo: reactivo,
      },
      services,
      existingReadings,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const record: AutolecturaRecord = {
      id: mode === 'edit' && initialRecord ? initialRecord.id : `alec-${Date.now()}`,
      servicioId,
      fecha,
      createdAt:
        mode === 'edit' && initialRecord
          ? initialRecord.createdAt
          : new Date().toISOString(),
      lecturaPico: round2(pico),
      lecturaDia: round2(dia),
      lecturaMadrugada: round2(madrugada),
      lecturaReactivo: round2(reactivo),
      observaciones: observaciones.trim(),
    };

    onSave(record);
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
            className="rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            {mode === 'create' ? 'Registrar autolectura' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="electricidad-reading-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Datos generales */}
        <div className="space-y-3.5">
          <h3 className="text-xs font-semibold text-[#162B49]">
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
                  setServicioId(e.target.value);
                  clearError('servicioId', 'fecha', 'previousComparison');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Selecciona un servicio eléctrico...</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombreServicio} · Folio {s.folio} ({s.municipio})
                  </option>
                ))}
              </select>
              {services.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  No hay servicios eléctricos registrados en Generales todavía.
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
                onChange={(e) => {
                  setFecha(e.target.value);
                  clearError('fecha', 'previousComparison');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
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
        </div>

        {/* Datos de lectura */}
        <div className="space-y-3.5 border-t border-slate-100 pt-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#162B49]">
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Datos de lectura acumulada del metro
          </h3>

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
