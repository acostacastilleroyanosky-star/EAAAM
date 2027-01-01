import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  writeBatch,
} from 'firebase/firestore';
import {
  BACKUP_COLLECTIONS,
  MAX_BACKUP_DOCS_PER_COLLECTION,
  type BackupBundle,
  type BackupDocumentEntry,
  type BackupGroupId,
  type BackupProgressEvent,
  type RestoreExecutionResult,
  type RestoreMode,
} from '../types/backup';
import {
  buildBackupBundle,
  isBackupDocumentBlockedByClosedPeriod,
  verifyBackupBundle,
} from './backupEngine';
import {
  FIREBASE_CONFIG_META,
  OperationType,
  db,
  formatReadableFirebaseError,
  handleFirestoreError,
  sanitizeDocId,
} from './firebaseClient';
import { fetchPeriodosCerradosDb } from './periodosRepository';

const RESTORE_BATCH_LIMIT = 250;

export async function exportFirestoreBackupDb(input: {
  selectedGroups: BackupGroupId[];
  createdBy: string;
  onProgress?: (event: BackupProgressEvent) => void;
}): Promise<BackupBundle> {
  const groupSet = new Set<BackupGroupId>(input.selectedGroups);
  const targets = BACKUP_COLLECTIONS.filter((spec) => groupSet.has(spec.group));

  if (targets.length === 0) {
    throw new Error('Selecciona al menos un grupo de colecciones para generar el respaldo.');
  }

  const collectionsData: Record<string, BackupDocumentEntry[]> = {};
  const truncatedCollections: string[] = [];
  let processedDocs = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const spec = targets[i];
    input.onProgress?.({
      phase: 'export',
      current: i + 1,
      total: targets.length,
      collectionName: spec.name,
      collectionLabel: spec.label,
      processedDocs,
    });

    if (spec.singleDocIds && spec.singleDocIds.length > 0) {
      const entries: BackupDocumentEntry[] = [];
      for (const docId of spec.singleDocIds) {
        const cleanId = sanitizeDocId(docId);
        try {
          const snap = await getDoc(doc(db, spec.name, cleanId));
          if (snap.exists()) {
            entries.push({
              id: snap.id,
              data: snap.data() as Record<string, unknown>,
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `${spec.name}/${cleanId}`);
        }
      }
      collectionsData[spec.name] = entries;
      processedDocs += entries.length;
      continue;
    }

    try {
      const q = query(collection(db, spec.name), limit(MAX_BACKUP_DOCS_PER_COLLECTION));
      const snap = await getDocs(q);
      const entries: BackupDocumentEntry[] = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      if (snap.docs.length >= MAX_BACKUP_DOCS_PER_COLLECTION) {
        truncatedCollections.push(spec.name);
      }
      collectionsData[spec.name] = entries;
      processedDocs += entries.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, spec.name);
    }
  }

  return buildBackupBundle({
    projectId: FIREBASE_CONFIG_META.projectId,
    firestoreDatabaseId: FIREBASE_CONFIG_META.firestoreDatabaseId,
    createdBy: input.createdBy,
    selectedGroups: input.selectedGroups,
    collections: collectionsData,
    truncatedCollections,
  });
}

export function buildBackupFilename(bundle: BackupBundle): string {
  const safeStamp = bundle.manifest.createdAt
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  const shortHash = bundle.manifest.sha256.slice(0, 8);
  return `EAAAM_Respaldo_${safeStamp}_${shortHash}.json`;
}

export function downloadBackupJsonFile(bundle: BackupBundle): string {
  const filename = buildBackupFilename(bundle);
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export async function restoreFirestoreBackupDb(input: {
  bundle: BackupBundle;
  selectedGroups: BackupGroupId[];
  mode: RestoreMode;
  onProgress?: (event: BackupProgressEvent) => void;
}): Promise<RestoreExecutionResult> {
  const startedAt = Date.now();

  // Re-verificación estricta de firma SHA-256 antes de escribir en Firestore
  const verification = await verifyBackupBundle(input.bundle, FIREBASE_CONFIG_META);
  if (!verification.valid || !verification.bundle) {
    throw new Error(
      verification.errors[0] ||
        'La verificación de integridad SHA-256 falló. Restauración abortada.'
    );
  }

  // Consultar siempre los períodos cerrados actuales en el servidor
  const livePeriodosCerrados = await fetchPeriodosCerradosDb();
  const groupSet = new Set<BackupGroupId>(input.selectedGroups);
  const targets = BACKUP_COLLECTIONS.filter(
    (spec) => groupSet.has(spec.group) && spec.name in verification.bundle!.collections
  );

  let writtenCount = 0;
  let skippedClosedPeriodCount = 0;
  let skippedExistingCount = 0;
  let skippedProtectedCount = 0;
  const failedCollections: Array<{ collection: string; error: string }> = [];

  for (let i = 0; i < targets.length; i += 1) {
    const spec = targets[i];
    const entries = verification.bundle.collections[spec.name] ?? [];

    input.onProgress?.({
      phase: 'restore',
      current: i + 1,
      total: targets.length,
      collectionName: spec.name,
      collectionLabel: spec.label,
      processedDocs: writtenCount,
    });

    if (entries.length === 0) continue;

    if (!spec.restorable) {
      skippedProtectedCount += entries.length;
      continue;
    }

    const allowedEntries: BackupDocumentEntry[] = [];
    for (const entry of entries) {
      if (spec.singleDocIds && !spec.singleDocIds.includes(entry.id)) {
        skippedProtectedCount += 1;
        continue;
      }
      const lockedPeriodId = isBackupDocumentBlockedByClosedPeriod(
        spec,
        entry.data,
        livePeriodosCerrados
      );
      if (lockedPeriodId) {
        skippedClosedPeriodCount += 1;
        continue;
      }
      allowedEntries.push(entry);
    }

    if (allowedEntries.length === 0) continue;

    try {
      let existingIds = new Set<string>();
      if (input.mode === 'missing_only') {
        if (spec.singleDocIds && spec.singleDocIds.length > 0) {
          const checks = await Promise.all(
            spec.singleDocIds.map((docId) => getDoc(doc(db, spec.name, sanitizeDocId(docId))))
          );
          checks.forEach((snap) => {
            if (snap.exists()) existingIds.add(snap.id);
          });
        } else {
          const snap = await getDocs(
            query(collection(db, spec.name), limit(MAX_BACKUP_DOCS_PER_COLLECTION))
          );
          existingIds = new Set(snap.docs.map((d) => d.id));
        }
      }

      const toWrite =
        input.mode === 'missing_only'
          ? allowedEntries.filter((entry) => {
              if (existingIds.has(entry.id)) {
                skippedExistingCount += 1;
                return false;
              }
              return true;
            })
          : allowedEntries;

      if (toWrite.length === 0) continue;

      for (let offset = 0; offset < toWrite.length; offset += RESTORE_BATCH_LIMIT) {
        const chunk = toWrite.slice(offset, offset + RESTORE_BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const entry of chunk) {
          const cleanId = sanitizeDocId(entry.id);
          batch.set(doc(db, spec.name, cleanId), entry.data, { merge: false });
        }
        await batch.commit();
        writtenCount += chunk.length;
      }
    } catch (error) {
      failedCollections.push({
        collection: spec.name,
        error: formatReadableFirebaseError(error, `Error restaurando ${spec.label}.`),
      });
    }
  }

  return {
    writtenCount,
    skippedClosedPeriodCount,
    skippedExistingCount,
    skippedProtectedCount,
    failedCollections,
    durationMs: Date.now() - startedAt,
  };
}
