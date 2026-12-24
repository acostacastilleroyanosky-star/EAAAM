import type { User } from 'firebase/auth';

export type AuthAttemptAction = 'login' | 'register' | 'reset';

export interface AttemptGuardResult {
  allowed: boolean;
  error?: string;
  retryAfterSeconds?: number;
}

export interface ServerSessionStatus {
  valid: boolean;
  uid?: string;
  email?: string | null;
  emailVerified?: boolean;
  signInProvider?: string;
  expiresAt?: string | null;
}

const UNIFORM_RESET_FALLBACK =
  'Si el correo electrónico está registrado en el sistema, recibirás un enlace para restablecer tu contraseña en los próximos minutos.';

export async function checkAuthAttemptGuard(
  action: AuthAttemptAction,
  identifier: string
): Promise<AttemptGuardResult> {
  try {
    const res = await fetch('/api/auth/attempt-guard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, identifier }),
    });
    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        retryAfterSeconds?: number;
      };
      return {
        allowed: false,
        error:
          data.error ||
          'Demasiados intentos recientes. Espera unos minutos antes de volver a intentarlo.',
        retryAfterSeconds: data.retryAfterSeconds,
      };
    }
    return { allowed: true };
  } catch {
    // En caso de despliegue puramente estático sin proxy API, continuar con Firebase Auth
    return { allowed: true };
  }
}

export async function requestResetNotice(email: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch('/api/auth/reset-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.error || 'No se pudo procesar la solicitud en este momento.',
      };
    }
    return {
      ok: true,
      message: data.message || UNIFORM_RESET_FALLBACK,
    };
  } catch {
    return { ok: true, message: UNIFORM_RESET_FALLBACK };
  }
}

export async function verifySessionWithServer(user: User): Promise<ServerSessionStatus> {
  try {
    const idToken = await user.getIdToken(false);
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (res.status === 401) {
      return { valid: false };
    }
    if (!res.ok) {
      return { valid: true };
    }
    const data = (await res.json()) as ServerSessionStatus;
    return data;
  } catch {
    // Si el endpoint no está disponible temporalmente, mantener validación por Firebase SDK
    return { valid: true };
  }
}
