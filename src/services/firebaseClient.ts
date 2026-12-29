import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
const SECONDARY_APP_NAME = 'admin-user-provisioner';

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        ignoreUndefinedProperties: true,
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 30,
        },
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let cachedSecondaryAuth: Auth | null = null;

export function getSecondaryProvisionerAuth(): Auth {
  if (cachedSecondaryAuth) return cachedSecondaryAuth;
  const secondaryApp =
    getApps().find((a) => a.name === SECONDARY_APP_NAME) ??
    initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  try {
    cachedSecondaryAuth = initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence,
    });
  } catch {
    cachedSecondaryAuth = getAuth(secondaryApp);
  }
  return cachedSecondaryAuth;
}

export const FIREBASE_CONFIG_META = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
} as const;

export const BACKEND_STATUS = {
  configured: Boolean(firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId),
  provider: 'Firebase',
  authReady: true,
  databaseReady: true,
  note: `Conectado a Firebase Firestore (${firebaseConfig.projectId}) con acceso por Google y usuario/contraseña.`,
} as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatReadableFirebaseError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const raw = error.message;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('quota exceeded')) {
        return `Se alcanzó la cuota diaria gratuita de Firestore (${FIREBASE_CONFIG_META.projectId}). Se restablece a medianoche (hora del Pacífico).`;
      }
      if (lower.includes('missing or insufficient permissions') || lower.includes('permission_denied')) {
        return `Permiso denegado en Firestore (${parsed.path ?? 'documento'}) para la operación ${parsed.operationType ?? 'solicitada'}. Verifica tu rol o autorización.`;
      }
      if (
        lower.includes('the client is offline') ||
        lower.includes('could not reach cloud firestore backend') ||
        lower.includes('unavailable')
      ) {
        return 'No hay conexión con Firebase Firestore. Verifica tu acceso a internet e inténtalo nuevamente.';
      }
      return parsed.error;
    }
  } catch {
    // No es JSON estructurado; verificar mensajes directos comunes
  }
  const rawLower = raw.toLowerCase();
  if (
    rawLower.includes('the client is offline') ||
    rawLower.includes('could not reach cloud firestore backend') ||
    rawLower.includes('network-request-failed') ||
    rawLower.includes('unavailable')
  ) {
    return 'No hay conexión con Firebase Firestore. Verifica tu acceso a internet e inténtalo nuevamente.';
  }
  return raw || fallback;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 128);
  return cleaned || createUuid();
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clampStr(value: string | null | undefined, maxLength: number): string {
  return String(value ?? '').trim().slice(0, maxLength);
}

export function clampOptStr(value: string | null | undefined, maxLength: number): string | null {
  if (value == null) return null;
  const trimmed = String(value).trim().slice(0, maxLength);
  return trimmed.length > 0 ? trimmed : null;
}

export function nonNegativeNum(value: number | null | undefined): number {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

let connectionCheckedForUid: string | null = null;

function isTransientOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('unavailable')
  );
}

export async function testConnection() {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const uid = auth.currentUser?.uid;
  if (!uid || connectionCheckedForUid === uid) return;
  connectionCheckedForUid = uid;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isTransientOfflineError(error)) {
      // Un primer intento puede fallar por red intermitente o latencia; reintentamos una vez.
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        connectionCheckedForUid = null;
        return;
      }
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return;
      } catch (retryError) {
        connectionCheckedForUid = null;
        if (isTransientOfflineError(retryError)) {
          console.warn(
            'Cloud Firestore no respondió desde este navegador. Verifica la conexión a internet, VPN o firewall; el cliente se reconectará automáticamente.'
          );
        }
      }
      return;
    }
    connectionCheckedForUid = null;
  }
}
