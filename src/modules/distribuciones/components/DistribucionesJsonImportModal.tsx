import { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileJson, Upload } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  previewDistribucionesJsonImport,
  type DistribucionesImportJsonPayload,
  type DistribucionesImportPreview,
} from '../../../services/distribucionesImport';
import type { DistribucionesPersistedState } from '../../../types/distribuciones';
import type { GeneralesCatalogState } from '../../../types/generales';

interface DistribucionesJsonImportModalProps {
  open: boolean;
  currentState: DistribucionesPersistedState;
  catalogs: GeneralesCatalogState;
  currentUserLabel: string;
  onClose: () => void;
  onConfirmImport: (preview: DistribucionesImportPreview) => void;
}

export function DistribucionesJsonImportModal({
  open,
  currentState,
  catalogs,
  currentUserLabel,
  onClose,
  onConfirmImport,
}: DistribucionesJsonImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DistribucionesImportPreview | null>(null);

  const reset = () => {
    setRawText('');
    setParseError(null);
    setPreview(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const MAX_JSON_BYTES = 5 * 1024 * 1024;

  const analyzeJson = (text: string) => {
    setRawText(text);
    setParseError(null);
    setPreview(null);
    if (!text.trim()) return;

    if (text.length > MAX_JSON_BYTES) {
      setParseError('El archivo JSON excede el tamaño máximo permitido (5 MB).');
      return;
    }

    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setParseError('El respaldo JSON debe ser un objeto con la propiedad "sheets".');
        return;
      }
      const maybeSheets = (parsed as { sheets?: unknown }).sheets;
      if (!maybeSheets || typeof maybeSheets !== 'object' || Array.isArray(maybeSheets)) {
        setParseError('Falta el objeto "sheets" requerido (Planes, Asignaciones, Distribuciones).');
        return;
      }
      const result = previewDistribucionesJsonImport({
        payload: parsed as DistribucionesImportJsonPayload,
        currentState,
        catalogs,
        importedBy: currentUserLabel,
      });
      setPreview(result);
    } catch {
      setParseError('El contenido no es un JSON válido. Verifica la estructura exportada.');
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_JSON_BYTES) {
      setParseError('El archivo seleccionado excede el tamaño máximo permitido (5 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      analyzeJson(String(reader.result ?? ''));
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <Modal
      open={open}
      title="Importar respaldo JSON · Distribuciones 2026"
      subtitle="Prepara e inspecciona registros provenientes de Excel preservando tarjetas como texto e ignorando hojas de resumen"
      onClose={handleClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={
              !preview ||
              (preview.newPlans.length === 0 &&
                preview.newAssignments.length === 0 &&
                preview.newDistributions.length === 0 &&
                preview.newDetails.length === 0)
            }
            onClick={() => {
              if (!preview) return;
              onConfirmImport(preview);
              handleClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Importar registros válidos
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-800">Esquema esperado para migración futura:</p>
          <p className="mt-1 leading-relaxed">
            Objeto JSON con <code className="font-mono text-[#0B5CAD]">sheets.Planes</code>,{' '}
            <code className="font-mono text-[#0B5CAD]">sheets.Asignaciones</code> y{' '}
            <code className="font-mono text-[#0B5CAD]">sheets.Distribuciones</code>. Las hojas derivadas (
            <code className="font-mono">RESUMEN</code>, <code className="font-mono">Control</code>,{' '}
            <code className="font-mono">Control (Asignaciones)</code>,{' '}
            <code className="font-mono">RESUMEN DE CARGAS Y ABAST</code>) se omiten automáticamente para evitar duplicaciones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <FileJson className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            Seleccionar archivo .json
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
          </label>
          <span className="text-[11px] text-slate-500">o pega el contenido JSON debajo</span>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => analyzeJson(e.target.value)}
          placeholder='{ "sourceWorkbook": "Distribuciones 2026.xlsx", "sheets": { "Planes": [], "Asignaciones": [], "Distribuciones": [] } }'
          className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
        />

        {parseError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            {parseError}
          </div>
        )}

        {preview && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Resultado de validación previa
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono text-[11px]">
              <div className="rounded bg-slate-50 p-2">
                Planes nuevos: <strong>{preview.newPlans.length}</strong>
              </div>
              <div className="rounded bg-slate-50 p-2">
                Asignaciones: <strong>{preview.newAssignments.length}</strong>
              </div>
              <div className="rounded bg-slate-50 p-2">
                Distribuciones: <strong>{preview.newDistributions.length}</strong>
              </div>
              <div className="rounded bg-slate-50 p-2">
                Detalles: <strong>{preview.newDetails.length}</strong>
              </div>
            </div>
            <p className="text-[11px] text-slate-600">
              Duplicados omitidos: <strong>{preview.skippedDuplicatesCount}</strong>
              {preview.ignoredDerivedSheets.length > 0 &&
                ` · Hojas de resumen ignoradas: ${preview.ignoredDerivedSheets.join(', ')}`}
            </p>
            {preview.warnings.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  Alertas de relaciones o datos incompletos ({preview.warnings.length}):
                </p>
                {preview.warnings.map((w) => (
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
