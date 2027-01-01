import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  FileJson,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import { recordAuditSafely } from '../../../services/auditRepository';
import {
  buildRestorePreflightReport,
  verifyBackupBundle,
} from '../../../services/backupEngine';
import {
  downloadBackupJsonFile,
  exportFirestoreBackupDb,
  restoreFirestoreBackupDb,
} from '../../../services/backupRepository';
import {
  FIREBASE_CONFIG_META,
  formatReadableFirebaseError,
} from '../../../services/firebaseClient';
import {
  BACKUP_GROUPS,
  BACKUP_PROTECTED_EXCLUDED_LABELS,
  type BackupBundle,
  type BackupGroupId,
  type BackupProgressEvent,
  type BackupVerificationResult,
  type RestoreExecutionResult,
  type RestoreMode,
} from '../../../types/backup';
import { formatFullAuditDateTime } from '../../../utils/auditFormat';
import { copyTextToClipboard } from '../../../utils/clipboard';

interface BackupRestorePanelProps {
  currentUserLabel: string;
  onRestoreCompleted: () => Promise<void>;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

const CONFIRM_KEYWORD = 'RESTAURAR';

export function BackupRestorePanel({
  currentUserLabel,
  onRestoreCompleted,
  onNotify,
}: BackupRestorePanelProps) {
  const { periodosCerrados } = useAppData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Estado de exportación
  const [exportGroups, setExportGroups] = useState<BackupGroupId[]>(() =>
    BACKUP_GROUPS.filter((g) => g.defaultSelected).map((g) => g.id)
  );
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<BackupProgressEvent | null>(null);
  const [lastExportMeta, setLastExportMeta] = useState<{
    filename: string;
    totalDocuments: number;
    collectionCount: number;
    createdAt: string;
    sha256: string;
  } | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  // Estado de verificación y restauración
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<BackupVerificationResult | null>(null);
  const [restoreGroups, setRestoreGroups] = useState<BackupGroupId[]>([]);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('missing_only');
  const [confirmText, setConfirmText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreExecutionResult | null>(null);

  const toggleExportGroup = (groupId: BackupGroupId) => {
    setExportGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const toggleRestoreGroup = (groupId: BackupGroupId) => {
    setRestoreGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleExportBackup = async () => {
    if (exporting || restoreGroupsBusy) return;
    if (exportGroups.length === 0) {
      onNotify(
        'Selecciona al menos un grupo',
        'Marca los módulos que deseas incluir en el respaldo JSON.',
        'warning'
      );
      return;
    }

    setExporting(true);
    setProgress(null);
    try {
      const bundle: BackupBundle = await exportFirestoreBackupDb({
        selectedGroups: exportGroups,
        createdBy: currentUserLabel,
        onProgress: setProgress,
      });
      const filename = downloadBackupJsonFile(bundle);

      setLastExportMeta({
        filename,
        totalDocuments: bundle.manifest.totalDocuments,
        collectionCount: Object.keys(bundle.manifest.collectionCounts).length,
        createdAt: bundle.manifest.createdAt,
        sha256: bundle.manifest.sha256,
      });

      recordAuditSafely({
        module: 'usuarios',
        entity: 'Respaldo del sistema',
        recordId: bundle.manifest.sha256.slice(0, 16),
        action: 'IMPORTAR',
        sensitive: true,
        summary: `Exportado respaldo JSON verificado (${bundle.manifest.totalDocuments} docs, SHA-256 ${bundle.manifest.sha256.slice(0, 12)}…)`,
        actorName: currentUserLabel,
        metadata: {
          tipo: 'exportacion_respaldo',
          filename,
          totalDocuments: bundle.manifest.totalDocuments,
          groups: bundle.manifest.selectedGroups,
          sha256: bundle.manifest.sha256,
          truncatedCollections: bundle.manifest.truncatedCollections,
        },
      });

      onNotify(
        'Respaldo generado y verificado',
        `Se descargó ${filename} con ${bundle.manifest.totalDocuments} documentos y firma SHA-256.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al generar respaldo',
        formatReadableFirebaseError(err, 'No se pudo completar la exportación desde Firestore.'),
        'error'
      );
    } finally {
      setExporting(false);
      setProgress(null);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setVerification(null);
    setRestoreResult(null);
    setConfirmText('');
    setVerifying(true);

    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setVerification({
          valid: false,
          hashMatched: false,
          expectedHash: null,
          computedHash: null,
          errors: ['El archivo seleccionado no es un JSON válido.'],
          warnings: [],
          bundle: null,
          totalDocuments: 0,
          collectionCount: 0,
        });
        return;
      }

      const result = await verifyBackupBundle(parsed, FIREBASE_CONFIG_META);
      setVerification(result);

      if (result.valid && result.bundle) {
        const presentGroups = BACKUP_GROUPS.filter((g) => {
          if (g.exportOnly) return false;
          return result.bundle!.manifest.selectedGroups.includes(g.id);
        }).map((g) => g.id);
        setRestoreGroups(presentGroups);
        onNotify(
          'Integridad verificada (SHA-256)',
          `Archivo válido con ${result.totalDocuments} documentos listos para vista previa.`,
          'success'
        );
      } else {
        setRestoreGroups([]);
        onNotify(
          'Verificación de respaldo fallida',
          result.errors[0] || 'El archivo no pasó el control de integridad.',
          'error'
        );
      }
    } catch (err) {
      setVerification({
        valid: false,
        hashMatched: false,
        expectedHash: null,
        computedHash: null,
        errors: [
          formatReadableFirebaseError(err, 'No se pudo leer ni verificar el archivo de respaldo.'),
        ],
        warnings: [],
        bundle: null,
        totalDocuments: 0,
        collectionCount: 0,
      });
    } finally {
      setVerifying(false);
    }
  };

  const resetRestorePanel = () => {
    setSelectedFileName('');
    setVerification(null);
    setRestoreGroups([]);
    setConfirmText('');
    setRestoreResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const preflight = useMemo(() => {
    if (!verification?.valid || !verification.bundle) return null;
    return buildRestorePreflightReport({
      bundle: verification.bundle,
      selectedGroups: restoreGroups,
      mode: restoreMode,
      periodosCerrados,
    });
  }, [verification, restoreGroups, restoreMode, periodosCerrados]);

  const restoreGroupsBusy = restoring || verifying;
  const canSubmitRestore =
    Boolean(verification?.valid && verification.bundle) &&
    Boolean(preflight?.canExecute) &&
    confirmText.trim().toUpperCase() === CONFIRM_KEYWORD &&
    !restoring &&
    !exporting;

  const handleExecuteRestore = async () => {
    if (!canSubmitRestore || !verification?.bundle) return;

    setRestoring(true);
    setRestoreResult(null);
    setProgress(null);

    try {
      const result = await restoreFirestoreBackupDb({
        bundle: verification.bundle,
        selectedGroups: restoreGroups,
        mode: restoreMode,
        onProgress: setProgress,
      });
      setRestoreResult(result);
      setConfirmText('');

      recordAuditSafely({
        module: 'usuarios',
        entity: 'Respaldo del sistema',
        recordId: verification.bundle.manifest.sha256.slice(0, 16),
        action: 'IMPORTAR',
        sensitive: true,
        summary: `Restauración (${restoreMode === 'missing_only' ? 'solo faltantes' : 'sobrescritura'}): ${result.writtenCount} escritos, ${result.skippedExistingCount} existentes, ${result.skippedClosedPeriodCount} bloqueados por cierre`,
        actorName: currentUserLabel,
        metadata: {
          tipo: 'restauracion_respaldo',
          mode: restoreMode,
          writtenCount: result.writtenCount,
          skippedExistingCount: result.skippedExistingCount,
          skippedClosedPeriodCount: result.skippedClosedPeriodCount,
          skippedProtectedCount: result.skippedProtectedCount,
          failedCollections: result.failedCollections.map((f) => f.collection),
        },
      });

      await onRestoreCompleted();

      if (result.failedCollections.length > 0) {
        onNotify(
          'Restauración completada con avisos',
          `Se escribieron ${result.writtenCount} documento(s), pero ${result.failedCollections.length} colección(es) reportaron errores.`,
          'warning'
        );
      } else {
        onNotify(
          'Restauración completada',
          `Se escribieron ${result.writtenCount} documento(s) correctamente desde el respaldo verificado.`,
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'No se pudo restaurar el respaldo',
        formatReadableFirebaseError(err, 'La restauración fue detenida antes de completarse.'),
        'error'
      );
    } finally {
      setRestoring(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          compact
          title="Base activa"
          value="Cloud Firestore"
          meta={FIREBASE_CONFIG_META.projectId}
          icon={DatabaseBackup}
        />
        <KpiCard
          compact
          title="Verificación"
          value="SHA-256"
          meta="Canonicalización determinista JSON"
          icon={ShieldCheck}
        />
        <KpiCard
          compact
          title="Períodos cerrados"
          value={String(periodosCerrados.filter((p) => p.cerrado).length)}
          meta="Protegidos durante restauración"
          icon={Lock}
        />
      </div>

      {/* Bloque 1: Exportación */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Exportar respaldo completo verificado (JSON + SHA-256)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Genera una copia descargable directamente desde Cloud Firestore con manifiesto y firma SHA-256 para comprobar integridad antes de cualquier restauración.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setExportGroups(
                BACKUP_GROUPS.filter((g) => !g.exportOnly).map((g) => g.id)
              )
            }
            className="text-[11px] font-medium text-[#0B5CAD] hover:underline"
          >
            Seleccionar operativos y gobierno
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {BACKUP_GROUPS.map((group) => {
            const checked = exportGroups.includes(group.id);
            return (
              <label
                key={group.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition-colors ${
                  checked
                    ? 'border-[#0B5CAD]/40 bg-blue-50/60 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={exporting || restoring}
                  onChange={() => toggleExportGroup(group.id)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                    <span>{group.label}</span>
                    {group.exportOnly && (
                      <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                        Solo archivo
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{group.description}</p>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-500">
            {progress && progress.phase === 'export' ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0B5CAD]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Leyendo {progress.collectionLabel} ({progress.current}/{progress.total}) ·{' '}
                {progress.processedDocs} docs acumulados…
              </span>
            ) : (
              <span>
                Límite seguro por colección: 10,000 documentos. Se excluyen perfiles de usuario, presencia y bootstrap.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={exporting || restoring || exportGroups.length === 0}
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {exporting ? 'Generando respaldo...' : 'Generar y descargar respaldo'}
          </button>
        </div>

        {lastExportMeta && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Último respaldo descargado: {lastExportMeta.filename}</span>
              </div>
              <span className="text-[11px] text-emerald-800">
                {lastExportMeta.totalDocuments} docs en {lastExportMeta.collectionCount} colecciones ·{' '}
                {formatFullAuditDateTime(lastExportMeta.createdAt)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="break-all rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
                SHA-256: {lastExportMeta.sha256}
              </code>
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(lastExportMeta.sha256).then((ok) => {
                    if (ok) {
                      setCopiedHash(true);
                      window.setTimeout(() => setCopiedHash(false), 1800);
                    }
                  });
                }}
                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/60"
              >
                {copiedHash ? (
                  <Check className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
                {copiedHash ? 'Copiado' : 'Copiar hash'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bloque 2: Verificación y Restauración */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Verificar integridad y restaurar desde respaldo JSON
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              La validación SHA-256 y la inspección de colecciones se ejecutan localmente en tu navegador antes de escribir ningún dato en Firestore.
            </p>
          </div>
          {selectedFileName && (
            <button
              type="button"
              onClick={resetRestorePanel}
              disabled={restoring}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Limpiar selección
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileChange(e)}
            disabled={restoring || exporting}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={restoring || exporting || verifying}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
          >
            {verifying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {verifying ? 'Verificando SHA-256...' : 'Seleccionar archivo de respaldo (.json)'}
          </button>
          <span className="flex items-center gap-1.5 text-xs text-slate-600">
            <FileJson className="h-4 w-4 text-slate-400" aria-hidden="true" />
            {selectedFileName || 'Ningún archivo seleccionado'}
          </span>
        </div>

        {verification && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-2 ${
              verification.valid
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-red-200 bg-red-50 text-red-950'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              {verification.valid ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Firma SHA-256 verificada · Respaldo íntegro</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4 text-red-700" aria-hidden="true" />
                  <span>Respaldo rechazado · Integridad no verificada</span>
                </>
              )}
            </div>

            {verification.bundle && (
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3 text-[11px]">
                <div>
                  <span className="text-slate-600">Origen:</span>{' '}
                  <strong className="font-mono">{verification.bundle.manifest.projectId}</strong>
                </div>
                <div>
                  <span className="text-slate-600">Generado:</span>{' '}
                  <strong>{formatFullAuditDateTime(verification.bundle.manifest.createdAt)}</strong>
                </div>
                <div>
                  <span className="text-slate-600">Total:</span>{' '}
                  <strong>
                    {verification.totalDocuments} docs en {verification.collectionCount} colecciones
                  </strong>
                </div>
              </div>
            )}

            {verification.expectedHash && (
              <p className="break-all font-mono text-[10px] opacity-90">
                SHA-256 esperado: {verification.expectedHash}
                {verification.computedHash && verification.computedHash !== verification.expectedHash
                  ? ` | calculado: ${verification.computedHash}`
                  : ''}
              </p>
            )}

            {verification.errors.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] font-medium text-red-900">
                {verification.errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            )}

            {verification.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-amber-900">
                {verification.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {verification?.valid && verification.bundle && preflight && (
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-800">Modo de restauración</p>
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-xs hover:bg-slate-50">
                    <input
                      type="radio"
                      name="restoreMode"
                      checked={restoreMode === 'missing_only'}
                      onChange={() => setRestoreMode('missing_only')}
                      disabled={restoring}
                      className="mt-0.5 text-[#0B5CAD]"
                    />
                    <div>
                      <span className="font-semibold text-slate-900">
                        Solo crear documentos faltantes (recomendado)
                      </span>
                      <p className="text-[11px] text-slate-500">
                        Conserva intactos los registros existentes en Firestore y repone únicamente los que faltan.
                      </p>
                    </div>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 text-xs hover:bg-amber-50">
                    <input
                      type="radio"
                      name="restoreMode"
                      checked={restoreMode === 'merge_overwrite'}
                      onChange={() => setRestoreMode('merge_overwrite')}
                      disabled={restoring}
                      className="mt-0.5 text-amber-700"
                    />
                    <div>
                      <span className="font-semibold text-amber-950">
                        Crear y sobrescribir existentes
                      </span>
                      <p className="text-[11px] text-amber-900/80">
                        Reemplaza los documentos con el mismo ID (excepto períodos cerrados y colecciones protegidas).
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-800">Grupos a restaurar del archivo</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {BACKUP_GROUPS.filter(
                    (g) => !g.exportOnly && verification.bundle!.manifest.selectedGroups.includes(g.id)
                  ).map((g) => (
                    <label
                      key={g.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-800 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={restoreGroups.includes(g.id)}
                        disabled={restoring}
                        onChange={() => toggleRestoreGroup(g.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD]"
                      />
                      <span className="truncate font-medium">{g.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {preflight.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-950 space-y-1">
                {preflight.warnings.map((w, idx) => (
                  <p key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="overflow-hidden rounded-lg border border-slate-200">
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2">Colección</th>
                      <th className="px-3 py-2 text-right">En respaldo</th>
                      <th className="px-3 py-2 text-right">Bloq. cierre</th>
                      <th className="px-3 py-2 text-right">Elegibles</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preflight.collectionPlans.map((plan) => (
                      <tr key={plan.name} className={plan.restorable ? '' : 'bg-slate-50/70 text-slate-500'}>
                        <td className="px-3 py-1.5">
                          <div className="font-medium text-slate-800">{plan.label}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {plan.name}
                            {plan.skipReason ? ` · ${plan.skipReason}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono">{plan.totalInBackup}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-amber-800">
                          {plan.blockedByClosedPeriod > 0 ? (
                            <span title={`Períodos cerrados: ${plan.blockedPeriods.join(', ')}`}>
                              {plan.blockedByClosedPeriod}
                            </span>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-semibold text-slate-900">
                          {plan.eligibleCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                <span>
                  En selección: <strong>{preflight.totalInSelection}</strong>
                </span>
                <span>
                  Protegidos (omitidos): <strong>{preflight.totalProtectedSkipped}</strong>
                </span>
                <span className="text-amber-900">
                  Bloqueados por cierre: <strong>{preflight.totalBlockedByClosedPeriod}</strong>
                </span>
                <span className="text-emerald-900">
                  Elegibles para escritura: <strong>{preflight.totalEligible}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1 flex-1 max-w-sm">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Para confirmar la restauración, escribe <span className="font-mono text-red-700">{CONFIRM_KEYWORD}</span>
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  disabled={restoring}
                  placeholder={CONFIRM_KEYWORD}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 uppercase"
                />
              </div>

              <button
                type="button"
                disabled={!canSubmitRestore}
                onClick={() => void handleExecuteRestore()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {restoring ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <DatabaseBackup className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {restoring ? 'Restaurando...' : `Ejecutar restauración (${preflight.totalEligible})`}
              </button>
            </div>

            {progress && progress.phase === 'restore' && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B5CAD]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Restaurando {progress.collectionLabel} ({progress.current}/{progress.total}) ·{' '}
                {progress.processedDocs} docs escritos…
              </p>
            )}
          </div>
        )}

        {restoreResult && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-2 ${
              restoreResult.failedCollections.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            <p className="font-semibold">
              Resultado de restauración ({Math.max(0.1, restoreResult.durationMs / 1000).toFixed(1)} s)
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
              <span>
                Escritos: <strong>{restoreResult.writtenCount}</strong>
              </span>
              <span>
                Omitidos (ya existían): <strong>{restoreResult.skippedExistingCount}</strong>
              </span>
              <span>
                Omitidos (período cerrado): <strong>{restoreResult.skippedClosedPeriodCount}</strong>
              </span>
              <span>
                Omitidos (protegidos): <strong>{restoreResult.skippedProtectedCount}</strong>
              </span>
            </div>
            {restoreResult.failedCollections.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-red-900">
                {restoreResult.failedCollections.map((f) => (
                  <li key={f.collection}>
                    <span className="font-mono font-semibold">{f.collection}</span>: {f.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
          <p className="font-semibold text-slate-800">Colecciones excluidas o protegidas automáticamente:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {BACKUP_PROTECTED_EXCLUDED_LABELS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
