import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import type { AuditActionType, AuditEventRecord, AuditModuleId, LogAuditEventInput } from '../types/audit';
import { extractFirstName } from '../utils/auditFormat';
import {
  OperationType,
  auth,
  clampOptStr,
  clampStr,
  createUuid,
  db,
  handleFirestoreError,
} from './firebaseClient';

const COL_AUDITORIA = 'auditoria_eventos';

export function resolveCurrentActorName(preferredName?: string | null): string {
  const cleanPreferred = (preferredName ?? '').trim();
  if (cleanPreferred) return cleanPreferred;
  const authName = (auth.currentUser?.displayName ?? '').trim();
  if (authName) return authName;
  const authEmail = (auth.currentUser?.email ?? '').trim();
  if (authEmail) return authEmail;
  return 'Usuario EAAAM';
}

export async function logAuditEventDb(input: LogAuditEventInput): Promise<AuditEventRecord | null> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid) return null;

  const id = createUuid();
  const actorName = clampStr(resolveCurrentActorName(input.actorName), 150) || 'Usuario EAAAM';
  const actorFirstName = clampStr(extractFirstName(actorName), 60) || 'Usuario';
  const createdAt = new Date().toISOString();

  let serializedMetadata: string | null = null;
  if (typeof input.metadata === 'string') {
    serializedMetadata = clampOptStr(input.metadata, 600);
  } else if (input.metadata && typeof input.metadata === 'object') {
    try {
      serializedMetadata = clampOptStr(JSON.stringify(input.metadata), 600);
    } catch {
      serializedMetadata = null;
    }
  }

  const payload: AuditEventRecord = {
    id,
    createdAt,
    actorUid: clampStr(currentUser.uid, 128),
    actorName,
    actorFirstName,
    module: input.module,
    entity: clampStr(input.entity, 80) || 'Registro',
    recordId: clampStr(input.recordId, 150),
    action: input.action,
    summary: clampStr(input.summary, 400) || `${input.action} en ${input.entity}`,
    sensitive: Boolean(input.sensitive),
    ...(serializedMetadata ? { metadata: serializedMetadata } : {}),
  };

  try {
    await setDoc(doc(db, COL_AUDITORIA, id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_AUDITORIA}/${id}`);
  }
}

/**
 * Registra el evento en auditoria_eventos en segundo plano sin bloquear ni revertir
 * la operación principal de guardado/eliminación ante una eventual falla de red o permisos.
 */
export function recordAuditSafely(input: LogAuditEventInput): void {
  void logAuditEventDb(input).catch((err) => {
    console.warn('No se pudo registrar el evento en auditoría:', err);
  });
}

export async function fetchAuditEventsDb(maxLimit = 500): Promise<AuditEventRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, COL_AUDITORIA), orderBy('createdAt', 'desc'), limit(maxLimit))
    );
    return snap.docs.map((d) => {
      const r = d.data();
      const actorName = String(r.actorName ?? 'Usuario EAAAM');
      return {
        id: String(r.id ?? d.id),
        createdAt: String(r.createdAt ?? ''),
        actorUid: String(r.actorUid ?? ''),
        actorName,
        actorFirstName: String(r.actorFirstName ?? extractFirstName(actorName)),
        module: r.module as AuditModuleId,
        entity: String(r.entity ?? ''),
        recordId: String(r.recordId ?? ''),
        action: r.action as AuditActionType,
        summary: String(r.summary ?? ''),
        sensitive: Boolean(r.sensitive),
        metadata: r.metadata ? String(r.metadata) : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_AUDITORIA);
  }
}
