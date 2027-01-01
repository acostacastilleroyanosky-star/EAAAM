import {
  BACKUP_APP_NAME,
  BACKUP_COLLECTIONS,
  BACKUP_SCHEMA_VERSION,
  type BackupBundle,
  type BackupCollectionSpec,
  type BackupDocumentEntry,
  type BackupGroupId,
  type BackupVerificationResult,
  type RestoreCollectionPlan,
  type RestoreMode,
  type RestorePreflightReport,
} from '../types/backup';
import {
  buildAccountingPeriodId,
  extractPeriodIdFromDate,
  isRecordLockingModule,
  type PeriodoCerradoRecord,
} from '../types/periodos';

const COLLECTION_BY_NAME = new Map<string, BackupCollectionSpec>(
  BACKUP_COLLECTIONS.map((spec) => [spec.name, spec])
);

const DOC_ID_SAFE_REGEX = /^[A-Za-z0-9_.-]{1,128}$/;
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

export function getBackupCollectionSpec(name: string): BackupCollectionSpec | undefined {
  return COLLECTION_BY_NAME.get(name);
}

/**
 * Serialización canónica (llaves ordenadas alfabéticamente en profundidad)
 * para garantizar que el hash SHA-256 sea determinista sin importar el orden de propiedades.
 */
export function canonicalizeForHash(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForHash(item));
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const prop = obj[key];
      if (prop !== undefined) {
        sorted[key] = canonicalizeForHash(prop);
      }
    }
    return sorted;
  }
  return value;
}

export async function computeSha256Hex(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Este navegador o entorno no soporta Web Crypto API (SHA-256).');
  }
  const encoded = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function serializeBackupCollections(
  collections: Record<string, BackupDocumentEntry[]>
): string {
  const ordered: Record<string, BackupDocumentEntry[]> = {};
  for (const name of Object.keys(collections).sort()) {
    const entries = [...(collections[name] ?? [])].sort((a, b) => a.id.localeCompare(b.id));
    ordered[name] = entries.map((entry) => ({
      id: entry.id,
      data: canonicalizeForHash(entry.data) as Record<string, unknown>,
    }));
  }
  return JSON.stringify(ordered);
}

export async function buildBackupBundle(input: {
  projectId: string;
  firestoreDatabaseId: string;
  createdBy: string;
  selectedGroups: BackupGroupId[];
  collections: Record<string, BackupDocumentEntry[]>;
  truncatedCollections?: string[];
  createdAt?: string;
}): Promise<BackupBundle> {
  const normalizedCollections: Record<string, BackupDocumentEntry[]> = {};
  const collectionCounts: Record<string, number> = {};
  let totalDocuments = 0;

  for (const spec of BACKUP_COLLECTIONS) {
    if (!(spec.name in input.collections)) continue;
    const rawEntries = input.collections[spec.name] ?? [];
    const sorted = [...rawEntries]
      .filter((entry) => DOC_ID_SAFE_REGEX.test(entry.id) && entry.data && typeof entry.data === 'object')
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((entry) => ({
        id: entry.id,
        data: canonicalizeForHash(entry.data) as Record<string, unknown>,
      }));
    normalizedCollections[spec.name] = sorted;
    collectionCounts[spec.name] = sorted.length;
    totalDocuments += sorted.length;
  }

  const canonicalPayload = serializeBackupCollections(normalizedCollections);
  const sha256 = await computeSha256Hex(canonicalPayload);

  return {
    manifest: {
      format: 'eaaam_firestore_backup',
      schemaVersion: BACKUP_SCHEMA_VERSION,
      appName: BACKUP_APP_NAME,
      projectId: input.projectId,
      firestoreDatabaseId: input.firestoreDatabaseId,
      createdAt: input.createdAt ?? new Date().toISOString(),
      createdBy: input.createdBy.trim() || 'Administrador',
      selectedGroups: Array.from(new Set(input.selectedGroups)),
      collectionCounts,
      totalDocuments,
      truncatedCollections: [...(input.truncatedCollections ?? [])],
      hashAlgorithm: 'SHA-256',
      sha256,
    },
    collections: normalizedCollections,
  };
}

export async function verifyBackupBundle(
  raw: unknown,
  expectedTarget?: { projectId?: string; firestoreDatabaseId?: string }
): Promise<BackupVerificationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      hashMatched: false,
      expectedHash: null,
      computedHash: null,
      errors: ['El archivo no contiene un objeto JSON de respaldo válido.'],
      warnings,
      bundle: null,
      totalDocuments: 0,
      collectionCount: 0,
    };
  }

  const candidate = raw as Partial<BackupBundle>;
  const manifest = candidate.manifest;
  const collections = candidate.collections;

  if (!manifest || typeof manifest !== 'object') {
    errors.push('Falta el encabezado manifest en el archivo de respaldo.');
  }
  if (!collections || typeof collections !== 'object' || Array.isArray(collections)) {
    errors.push('Falta el bloque collections en el archivo de respaldo.');
  }

  if (errors.length > 0 || !manifest || !collections) {
    return {
      valid: false,
      hashMatched: false,
      expectedHash: null,
      computedHash: null,
      errors,
      warnings,
      bundle: null,
      totalDocuments: 0,
      collectionCount: 0,
    };
  }

  if (manifest.format !== 'eaaam_firestore_backup') {
    errors.push('Formato de respaldo no reconocido (se esperaba eaaam_firestore_backup).');
  }
  if (manifest.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    errors.push(
      `Versión de esquema incompatible (${String(manifest.schemaVersion ?? 'desconocida')}; se esperaba ${BACKUP_SCHEMA_VERSION}).`
    );
  }
  if (manifest.hashAlgorithm !== 'SHA-256') {
    errors.push('Algoritmo de verificación inválido (se esperaba SHA-256).');
  }

  const expectedHash = typeof manifest.sha256 === 'string' ? manifest.sha256.trim().toLowerCase() : null;
  if (!expectedHash || !SHA256_HEX_REGEX.test(expectedHash)) {
    errors.push('El hash SHA-256 del manifiesto está ausente o no tiene un formato válido (64 caracteres hexadecimales).');
  }

  let totalDocuments = 0;
  const collectionNames = Object.keys(collections);

  for (const colName of collectionNames) {
    const spec = COLLECTION_BY_NAME.get(colName);
    if (!spec) {
      errors.push(`Colección desconocida o no permitida en el respaldo: "${colName}".`);
      continue;
    }

    const entries = collections[colName];
    if (!Array.isArray(entries)) {
      errors.push(`La colección "${colName}" debe contener un arreglo de documentos.`);
      continue;
    }

    const seenIds = new Set<string>();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`Documento inválido en "${colName}" (posición ${i}).`);
        break;
      }
      if (typeof entry.id !== 'string' || !DOC_ID_SAFE_REGEX.test(entry.id)) {
        errors.push(`ID de documento inválido en "${colName}" (posición ${i}).`);
        break;
      }
      if (seenIds.has(entry.id)) {
        errors.push(`ID de documento duplicado "${entry.id}" en "${colName}".`);
        break;
      }
      seenIds.add(entry.id);

      if (!entry.data || typeof entry.data !== 'object' || Array.isArray(entry.data)) {
        errors.push(`Campo data inválido para "${colName}/${entry.id}".`);
        break;
      }
      if (spec.singleDocIds && !spec.singleDocIds.includes(entry.id)) {
        warnings.push(
          `El documento "${colName}/${entry.id}" será omitido porque no pertenece a la lista autorizada (${spec.singleDocIds.join(', ')}).`
        );
      }
    }

    const declaredCount = manifest.collectionCounts?.[colName];
    if (typeof declaredCount === 'number' && declaredCount !== entries.length) {
      errors.push(
        `Conteo inconsistente en "${colName}": el manifiesto declara ${declaredCount}, pero hay ${entries.length} documentos.`
      );
    }

    totalDocuments += entries.length;
  }

  if (typeof manifest.totalDocuments === 'number' && manifest.totalDocuments !== totalDocuments) {
    errors.push(
      `Conteo total inconsistente: el manifiesto declara ${manifest.totalDocuments}, pero el archivo contiene ${totalDocuments} documentos.`
    );
  }

  let computedHash: string | null = null;
  let hashMatched = false;

  if (errors.length === 0 && expectedHash) {
    const canonicalPayload = serializeBackupCollections(collections);
    computedHash = await computeSha256Hex(canonicalPayload);
    hashMatched = computedHash === expectedHash;
    if (!hashMatched) {
      errors.push(
        'La firma SHA-256 no coincide: el contenido del archivo fue alterado, truncado o corrompido después de generarse.'
      );
    }
  }

  if (
    expectedTarget?.projectId &&
    manifest.projectId &&
    manifest.projectId !== expectedTarget.projectId
  ) {
    warnings.push(
      `El respaldo proviene del proyecto "${manifest.projectId}" y la app actual apunta a "${expectedTarget.projectId}".`
    );
  }
  if (
    expectedTarget?.firestoreDatabaseId &&
    manifest.firestoreDatabaseId &&
    manifest.firestoreDatabaseId !== expectedTarget.firestoreDatabaseId
  ) {
    warnings.push(
      `El respaldo proviene de la base "${manifest.firestoreDatabaseId}" y la app actual apunta a "${expectedTarget.firestoreDatabaseId}".`
    );
  }
  if (Array.isArray(manifest.truncatedCollections) && manifest.truncatedCollections.length > 0) {
    warnings.push(
      `El respaldo alcanzó el límite máximo de lectura en: ${manifest.truncatedCollections.join(', ')}.`
    );
  }

  const valid = errors.length === 0 && hashMatched;

  return {
    valid,
    hashMatched,
    expectedHash,
    computedHash,
    errors,
    warnings,
    bundle: valid ? (candidate as BackupBundle) : null,
    totalDocuments,
    collectionCount: collectionNames.length,
  };
}

export function extractDocumentPeriodId(
  spec: BackupCollectionSpec,
  data: Record<string, unknown>
): string | null {
  if (!spec.periodModule || !spec.periodSource || spec.periodSource === 'none') {
    return null;
  }
  if (spec.periodSource === 'fecha') {
    return extractPeriodIdFromDate(typeof data.fecha === 'string' ? data.fecha : null);
  }
  const year = Number(data.year);
  const month = Number(data.month);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return buildAccountingPeriodId(year, month);
}

export function isBackupDocumentBlockedByClosedPeriod(
  spec: BackupCollectionSpec,
  data: Record<string, unknown>,
  periodosCerrados: readonly PeriodoCerradoRecord[]
): string | null {
  if (!spec.periodModule) return null;
  const periodId = extractDocumentPeriodId(spec, data);
  if (!periodId) return null;
  const lock = periodosCerrados.find((p) => p.id === periodId);
  return isRecordLockingModule(lock, spec.periodModule) ? periodId : null;
}

export function buildRestorePreflightReport(input: {
  bundle: BackupBundle;
  selectedGroups: readonly BackupGroupId[];
  mode: RestoreMode;
  periodosCerrados: readonly PeriodoCerradoRecord[];
}): RestorePreflightReport {
  const groupSet = new Set(input.selectedGroups);
  const collectionPlans: RestoreCollectionPlan[] = [];
  const blockedPeriodSet = new Set<string>();
  const warnings: string[] = [];

  let totalInSelection = 0;
  let totalEligible = 0;
  let totalBlockedByClosedPeriod = 0;
  let totalProtectedSkipped = 0;

  for (const spec of BACKUP_COLLECTIONS) {
    if (!groupSet.has(spec.group)) continue;
    const entries = input.bundle.collections[spec.name];
    if (!entries) continue;

    totalInSelection += entries.length;

    if (!spec.restorable) {
      totalProtectedSkipped += entries.length;
      collectionPlans.push({
        name: spec.name,
        label: spec.label,
        group: spec.group,
        restorable: false,
        totalInBackup: entries.length,
        blockedByClosedPeriod: 0,
        blockedPeriods: [],
        eligibleCount: 0,
        skipReason: spec.note || 'Colección protegida (solo lectura / archivo).',
      });
      continue;
    }

    let blocked = 0;
    let eligible = 0;
    const localBlockedPeriods = new Set<string>();

    for (const entry of entries) {
      if (spec.singleDocIds && !spec.singleDocIds.includes(entry.id)) {
        totalProtectedSkipped += 1;
        continue;
      }
      const lockedPeriodId = isBackupDocumentBlockedByClosedPeriod(
        spec,
        entry.data,
        input.periodosCerrados
      );
      if (lockedPeriodId) {
        blocked += 1;
        localBlockedPeriods.add(lockedPeriodId);
        blockedPeriodSet.add(lockedPeriodId);
      } else {
        eligible += 1;
      }
    }

    totalEligible += eligible;
    totalBlockedByClosedPeriod += blocked;

    collectionPlans.push({
      name: spec.name,
      label: spec.label,
      group: spec.group,
      restorable: true,
      totalInBackup: entries.length,
      blockedByClosedPeriod: blocked,
      blockedPeriods: Array.from(localBlockedPeriods).sort(),
      eligibleCount: eligible,
    });
  }

  if (totalBlockedByClosedPeriod > 0) {
    warnings.push(
      `Se omitirán ${totalBlockedByClosedPeriod} documento(s) pertenecientes a períodos contables cerrados (${Array.from(blockedPeriodSet).sort().join(', ')}). Reabre el período en Usuarios y Roles → Períodos si deseas restaurarlos.`
    );
  }
  if (input.mode === 'merge_overwrite') {
    warnings.push(
      'El modo «Crear y sobrescribir existentes» reemplazará el contenido de los documentos que ya existan en Firestore con los mismos IDs.'
    );
  }

  return {
    canExecute: totalEligible > 0,
    mode: input.mode,
    totalInSelection,
    totalEligible,
    totalBlockedByClosedPeriod,
    totalProtectedSkipped,
    blockedPeriodIds: Array.from(blockedPeriodSet).sort(),
    collectionPlans,
    warnings,
  };
}
