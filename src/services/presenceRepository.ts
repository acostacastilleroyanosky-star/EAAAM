import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { ModuleId, SubmoduleId } from '../types/navigation';
import {
  OperationType,
  auth,
  clampStr,
  db,
  sanitizeDocId,
  type FirestoreErrorInfo,
} from './firebaseClient';

const PRESENCE_COLLECTION = 'presencia_usuarios';

// Tiempo de expiración cliente para considerar una presencia activa (4 minutos; heartbeat cada 2 min)
export const PRESENCE_TTL_MS = 4 * 60 * 1000;
export const PRESENCE_HEARTBEAT_MS = 120 * 1000;

export interface UserPresenceRecord {
  id: string;
  displayName: string;
  roleLabel: string;
  moduleId: ModuleId;
  submoduleId: SubmoduleId | null;
  canWrite: boolean;
  active: boolean;
  enteredMenuAt: string;
  lastSeenAt: string;
}

export function isPresenceFresh(lastSeenAt: string, nowMs = Date.now()): boolean {
  if (!lastSeenAt) return false;
  const parsed = Date.parse(lastSeenAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed <= PRESENCE_TTL_MS;
}

function logSnapshotError(error: unknown, operationType: OperationType, path: string): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Presence Error: ', JSON.stringify(errInfo));
}

function mapPresenceDoc(id: string, raw: Record<string, unknown>): UserPresenceRecord {
  return {
    id: String(raw.id ?? id),
    displayName: String(raw.displayName ?? 'Usuario'),
    roleLabel: String(raw.roleLabel ?? ''),
    moduleId: String(raw.moduleId ?? 'dashboard') as ModuleId,
    submoduleId: raw.submoduleId ? (String(raw.submoduleId) as SubmoduleId) : null,
    canWrite: Boolean(raw.canWrite),
    active: Boolean(raw.active),
    enteredMenuAt: String(raw.enteredMenuAt ?? ''),
    lastSeenAt: String(raw.lastSeenAt ?? ''),
  };
}

export async function publishUserPresence(record: UserPresenceRecord): Promise<void> {
  const cleanId = sanitizeDocId(record.id);
  const payload = {
    id: cleanId,
    displayName: clampStr(record.displayName || 'Usuario EAAAM', 150) || 'Usuario EAAAM',
    roleLabel: clampStr(record.roleLabel ?? '', 100),
    moduleId: clampStr(record.moduleId, 64),
    submoduleId: record.submoduleId ? clampStr(record.submoduleId, 64) : null,
    canWrite: Boolean(record.canWrite),
    active: Boolean(record.active),
    enteredMenuAt: clampStr(record.enteredMenuAt || new Date().toISOString(), 64),
    lastSeenAt: clampStr(record.lastSeenAt || new Date().toISOString(), 64),
  };

  try {
    await setDoc(doc(db, PRESENCE_COLLECTION, cleanId), payload);
  } catch (error) {
    // No bloquear la navegación si falla el latido de presencia
    logSnapshotError(error, OperationType.WRITE, `${PRESENCE_COLLECTION}/${cleanId}`);
  }
}

export async function clearUserPresence(userId: string): Promise<void> {
  if (!userId) return;
  const cleanId = sanitizeDocId(userId);
  try {
    await deleteDoc(doc(db, PRESENCE_COLLECTION, cleanId));
  } catch {
    // Limpieza no bloqueante al cerrar sesión o pestaña
  }
}

export function subscribeUsersPresence(
  onUpdate: (records: UserPresenceRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(collection(db, PRESENCE_COLLECTION), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapPresenceDoc(d.id, d.data()));
      onUpdate(list);
    },
    (error) => {
      logSnapshotError(error, OperationType.LIST, PRESENCE_COLLECTION);
      if (onError) onError(error);
    }
  );
}
