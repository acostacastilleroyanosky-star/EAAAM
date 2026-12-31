import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  buildAutolecturasImportPreview,
  type ImportConflictMode,
} from '../../../services/electricidadImport';
import type { AutolecturaRecord } from '../../../types/electricidad';
import {
  getServicioEstadoMetro,
  getServicioEstadoMetroLabel,
  type ServicioElectricoRecord,
} from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface AutolecturasImportModalProps {
  open: boolean;
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
  onClose: () => void;
  onViewServiceReadings?: (servicioId: string) => void;
  onConfirmImport: (
    recordsToSave: AutolecturaRecord[],
    summary: { created: number; updated: number; serviceName: string; servicioId: string }
  ) => Promise<void>;
}

export function AutolecturasImportModal({
  open,
  services,
  existingReadings,
  onClose,
  onViewServiceReadings,
  onConfirmImport,
}: AutolecturasImportModalProps) {
  const [servicioId, setServicioId] = useState('');
  const [rawText, setRawText] = useState('');
  const [conflictMode, setConflictMode] = useState<ImportConflictMode>('skip');
  const [observaciones, setObservaciones] = useState('Importación CSV / Excel');
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setServicioId(services[0]?.id || '');
    setRawText('');
    setConflictMode('skip');
    setObservaciones('Importación CSV / Excel');
    setSubmitting(false);
  }, [open, services]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === servicioId) ?? null,
    [services, servicioId]
  );

  const existingServiceStats = useMemo(() => {
    if (!servicioId) return null;
    const dates = existingReadings
      .filter((r) => r.servicioId === servicioId)
      .map((r) => r.fecha)
      .sort();
    if (dates.length === 0) return null;
    return {
      count: dates.length,
      minFecha: dates[0],
      maxFecha: dates[dates.length - 1],
    };
  }, [existingReadings, servicioId]);

  const preview = useMemo(() => {
    if (!rawText.trim()) return null;
    return buildAutolecturasImportPreview({
      rawText,
      servicioId,
      existingReadings,
      conflictMode,
      defaultObservaciones: observaciones.trim() || 'Importación CSV / Excel',
    });
  }, [rawText, servicioId, existingReadings, conflictMode, observaciones]);

  const recordsToSave = useMemo(() => {
    if (!preview) return [];
    return [...preview.newRecords, ...preview.updateRecords];
  }, [preview]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result ?? ''));
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleSubmit = async () => {
    if (!selectedService || recordsToSave.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onConfirmImport(recordsToSave, {
        created: preview?.newRecords.length ?? 0,
        updated: preview?.updateRecords.length ?? 0,
        serviceName: selectedService.nombreServicio,
        servicioId: selectedService.id,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Importar autolecturas desde CSV / Excel"
      subtitle="Carga masiva por servicio eléctrico con validación de fechas, columnas horarias y prevención de duplicados"
      onClose={() => {
        if (!submitting) onClose();
      }}
      maxWidthClass="max-w-3xl"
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
            type="button"
            disabled={!selectedService || recordsToSave.length === 0 || submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting
              ? 'Guardando en Firestore...'
              : `Guardar ${recordsToSave.length} lecturas en Firestore`}
          </button>
        </>
      }
    >
      <div className="space-y-4">

        {/* Selector de servicio y modo de conflicto */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="imp-servicio"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Servicio eléctrico destino (Generales) <span className="text-red-600">*</span>
            </label>
            <select
              id="imp-servicio"
              value={servicioId}
              disabled={submitting}
              onChange={(e) => setServicioId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Selecciona un servicio...</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombreServicio} · Folio {s.folio} ({s.municipio})
                </option>
              ))}
            </select>
            {services.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-700">
                Registra primero los servicios eléctricos en Generales.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="imp-conflict"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Si una fecha ya existe en este servicio
            </label>
            <select
              id="imp-conflict"
              value={conflictMode}
              disabled={submitting}
              onChange={(e) => setConflictMode(e.target.value as ImportConflictMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="skip">Solo completar faltantes (omitir fechas ya guardadas)</option>
              <option value="update">Actualizar fechas existentes y agregar faltantes</option>
            </select>
          </div>
        </div>

        {selectedService && getServicioEstadoMetro(selectedService) !== 'operativo' && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              <strong>{getServicioEstadoMetroLabel(getServicioEstadoMetro(selectedService))}:</strong>{' '}
              {getServicioEstadoMetro(selectedService) === 'no_metrado'
                ? 'este servicio no requiere autolecturas diarias ni aparece en Alertas informativas (úsalos solo para historial previo).'
                : 'este servicio mantiene automáticamente la última lectura diaria registrada (úsalos solo si estás cargando historial previo).'}
            </span>
          </div>
        )}

        {selectedService && existingServiceStats && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-950">
            <span>
              <strong>{selectedService.nombreServicio}</strong> ya tiene{' '}
              <strong className="font-mono">{existingServiceStats.count}</strong> lecturas guardadas
              (del <span className="font-mono">{existingServiceStats.minFecha}</span> al{' '}
              <span className="font-mono">{existingServiceStats.maxFecha}</span>).
            </span>
            {onViewServiceReadings && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => onViewServiceReadings(selectedService.id)}
                className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0B5CAD] hover:bg-blue-50"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                Ver lecturas registradas
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="imp-obs"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Observación predeterminada (si el archivo no incluye columna)
            </label>
            <input
              id="imp-obs"
              type="text"
              value={observaciones}
              disabled={submitting}
              onChange={(e) => setObservaciones(e.target.value)}
              maxLength={200}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              Seleccionar archivo .csv o .txt
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                disabled={submitting}
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        {/* Área de texto */}
        <div>
          <label
            htmlFor="imp-raw"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Datos CSV o pegados desde Excel (Fecha, Lectura_PICO, Lectura_DIA, Lectura_MAD, Lectura_REACT)
          </label>
          <textarea
            id="imp-raw"
            rows={5}
            value={rawText}
            disabled={submitting}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Fecha,Lectura_PICO,Lectura_DIA,Lectura_MAD,Lectura_REACT\n01-01-26,367.00,852.00,602.00,763.00`}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
          />
        </div>

        {/* Vista previa */}
        {preview && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Resumen de análisis previo
              </span>
              {preview.validRows.length > 0 && (
                <span className="font-mono text-[11px] text-slate-600">
                  Rango: {preview.validRows[0].fecha} →{' '}
                  {preview.validRows[preview.validRows.length - 1].fecha}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono text-[11px] sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <span className="block text-[10px] text-slate-500">Válidas</span>
                <strong className="text-slate-900">{preview.validRows.length}</strong>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                <span className="block text-[10px] text-emerald-700">Nuevas a insertar</span>
                <strong className="text-emerald-900">{preview.newRecords.length}</strong>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-2">
                <span className="block text-[10px] text-blue-700">
                  {conflictMode === 'update' ? 'A actualizar' : 'Ya guardadas (omit.)'}
                </span>
                <strong className="text-blue-900">
                  {conflictMode === 'update'
                    ? preview.updateRecords.length
                    : preview.skippedExistingCount}
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <span className="block text-[10px] text-slate-500">Vacías omitidas</span>
                <strong className="text-slate-700">{preview.skippedEmptyCount}</strong>
              </div>
            </div>

            {conflictMode === 'skip' &&
              preview.newRecords.length === 0 &&
              preview.skippedExistingCount > 0 && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-[11px] text-blue-900">
                  Todas las fechas válidas de este archivo ya están guardadas para{' '}
                  <strong>{selectedService?.nombreServicio}</strong>. Si deseas sobrescribirlas,
                  cambia la opción superior a <em>&ldquo;Actualizar fechas existentes&rdquo;</em>; si
                  solo quieres consultarlas, pulsa <strong>Ver lecturas registradas</strong>.
                </div>
              )}

            {preview.validRows.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5">Fecha</th>
                      <th className="px-2.5 py-1.5 text-right">Pico</th>
                      <th className="px-2.5 py-1.5 text-right">Día</th>
                      <th className="px-2.5 py-1.5 text-right">Madrugada</th>
                      <th className="px-2.5 py-1.5 text-right">Reactivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {preview.validRows.slice(0, 6).map((row) => (
                      <tr key={row.fecha}>
                        <td className="px-2.5 py-1 text-slate-800">{row.fecha}</td>
                        <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaPico)}</td>
                        <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaDia)}</td>
                        <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaMadrugada)}</td>
                        <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaReactivo)}</td>
                      </tr>
                    ))}
                    {preview.validRows.length > 9 && (
                      <tr>
                        <td colSpan={5} className="px-2.5 py-1 text-center font-sans text-slate-400">
                          ... {preview.validRows.length - 9} filas intermedias ...
                        </td>
                      </tr>
                    )}
                    {preview.validRows.length > 6 &&
                      preview.validRows.slice(-3).map((row) => (
                        <tr key={row.fecha}>
                          <td className="px-2.5 py-1 text-slate-800">{row.fecha}</td>
                          <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaPico)}</td>
                          <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaDia)}</td>
                          <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaMadrugada)}</td>
                          <td className="px-2.5 py-1 text-right">{formatNumber(row.lecturaReactivo)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {preview.invalidRows.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-900 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                  Filas con error ({preview.invalidRows.length}) — serán omitidas:
                </p>
                {preview.invalidRows.slice(0, 5).map((inv) => (
                  <p key={inv.lineNumber}>
                    Línea {inv.lineNumber}: {inv.reason}
                  </p>
                ))}
              </div>
            )}

            {preview.warnings.length > 0 && (
              <div className="max-h-24 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  Advertencias ({preview.warnings.length}):
                </p>
                {preview.warnings.slice(0, 5).map((w) => (
                  <p key={w}>• {w}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
