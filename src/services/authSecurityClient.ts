import type { User } from 'firebase/auth';

export type AuthAttemptAction = 'login' | 'register' | 'reset';

export interface AttemptGuardResult {
  allowed: boolean;
  error?: string;
  retryAfterSeconds?: number;
}

export interface ServerSessionStatus {
  valid: boolean;
  serverVerified?: boolean;
  reason?: string;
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

async function querySessionEndpoint(idToken: string): Promise<Response> {
  return fetch('/api/auth/session', {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  });
}

export async function verifySessionWithServer(user: User): Promise<ServerSessionStatus> {
  try {
    const initialToken = await user.getIdToken(false);
    let res = await querySessionEndpoint(initialToken);

    if (res.status === 401 || res.status === 403) {
      try {
        const refreshedToken = await user.getIdToken(true);
        res = await querySessionEndpoint(refreshedToken);
      } catch {
        return { valid: false, serverVerified: true, reason: 'token_refresh_failed' };
      }
      if (res.status === 401 || res.status === 403) {
        return { valid: false, serverVerified: true, reason: 'unauthorized' };
      }
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as Partial<ServerSessionStatus>;
      if (typeof data.valid === 'boolean') {
        return { ...data, valid: data.valid, serverVerified: true };
      }
    }

    if (res.status === 404 || !contentType.includes('application/json')) {
      // Despliegue estático sin backend Express /api
      return { valid: true, serverVerified: false, reason: 'static_mode' };
    }

    if (res.status === 429) {
      return { valid: true, serverVerified: false, reason: 'rate_limited' };
    }

    if (res.status >= 500) {
      console.warn(`Validación de sesión en servidor devolvió HTTP ${res.status}.`);
      return { valid: true, serverVerified: false, reason: 'server_unavailable' };
    }

    return { valid: true, serverVerified: false };
  } catch {
    // Error de red temporal; mantener validación por Firebase Auth SDK
    return { valid: true, serverVerified: false, reason: 'network_error' };
  }
}
