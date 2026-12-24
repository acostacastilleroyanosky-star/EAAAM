import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { publicServerCache } from './cache.ts';
import { SERVER_CONFIG, type AuthAttemptAction } from './config.ts';
import { SlidingWindowLimiter, extractClientIp } from './rateLimiter.ts';

const authLimiters: Record<AuthAttemptAction, SlidingWindowLimiter> = {
  login: new SlidingWindowLimiter(
    SERVER_CONFIG.rateLimits.login.maxAttempts,
    SERVER_CONFIG.rateLimits.login.windowMs
  ),
  register: new SlidingWindowLimiter(
    SERVER_CONFIG.rateLimits.register.maxAttempts,
    SERVER_CONFIG.rateLimits.register.windowMs
  ),
  reset: new SlidingWindowLimiter(
    SERVER_CONFIG.rateLimits.reset.maxAttempts,
    SERVER_CONFIG.rateLimits.reset.windowMs
  ),
};

const VALID_ACTIONS = new Set<string>(['login', 'register', 'reset']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const UNIFORM_RESET_MESSAGE =
  'Si el correo electrónico está registrado en el sistema, recibirás un enlace para restablecer tu contraseña en los próximos minutos.';

export function createAuthRouter(): Router {
  const router = Router();

  // Metadatos públicos no sensibles con caché TTL
  router.get('/config/public', (_req, res) => {
    const cacheKey = 'public_app_config';
    const cached = publicServerCache.get<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(cached);
      return;
    }

    const payload = {
      appName: 'Empresa de Acueducto y Alcantarillado Aguas Mariel',
      shortName: 'EAAAM',
      defaultSessionTimeoutMinutes: SERVER_CONFIG.defaultSessionTimeoutMinutes,
      minPasswordLength: SERVER_CONFIG.minPasswordLength,
      generatedAt: new Date().toISOString(),
    };

    publicServerCache.set(cacheKey, payload, SERVER_CONFIG.publicCacheTtlMs);
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(payload);
  });

  // Control de intentos de inicio de sesión, registro y recuperación (sin revelar usuarios)
  router.post('/auth/attempt-guard', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const action = typeof body['action'] === 'string' ? body['action'] : '';
    if (!VALID_ACTIONS.has(action)) {
      res.status(400).json({ error: 'Acción no válida.' });
      return;
    }

    const rawIdentifier = typeof body['identifier'] === 'string' ? body['identifier'].trim().toLowerCase() : '';
    const safeIdentifier = rawIdentifier.slice(0, 120);
    const ip = extractClientIp(req);
    const limiter = authLimiters[action as AuthAttemptAction];

    // Combinar límite por IP y por IP+identificador (hasheado en memoria)
    const ipCheck = limiter.consume(`${action}:ip:${ip}`);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
      res.status(429).json({
        allowed: false,
        retryAfterSeconds: ipCheck.retryAfterSeconds,
        error: `Demasiados intentos recientes. Espera ${ipCheck.retryAfterSeconds} segundos antes de volver a intentarlo.`,
      });
      return;
    }

    if (safeIdentifier) {
      const idCheck = limiter.consume(`${action}:id:${ip}:${safeIdentifier}`);
      if (!idCheck.allowed) {
        res.setHeader('Retry-After', String(idCheck.retryAfterSeconds));
        res.status(429).json({
          allowed: false,
          retryAfterSeconds: idCheck.retryAfterSeconds,
          error: `Demasiados intentos para esta solicitud. Espera ${idCheck.retryAfterSeconds} segundos.`,
        });
        return;
      }
    }

    res.json({
      allowed: true,
      remaining: ipCheck.remaining,
    });
  });

  // Respuesta uniforme anti-enumeración para recuperación de contraseña
  router.post('/auth/reset-notice', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    if (!email || email.length > 200 || !EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const ip = extractClientIp(req);
    const check = authLimiters.reset.consume(`reset:notice:${ip}`);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      res.status(429).json({
        error: `Has solicitado demasiados enlaces recientemente. Espera ${check.retryAfterSeconds} segundos.`,
        retryAfterSeconds: check.retryAfterSeconds,
      });
      return;
    }

    res.json({
      ok: true,
      message: UNIFORM_RESET_MESSAGE,
    });
  });

  // Validación real de sesión e ID token en servidor (no requiere IAM adicional)
  router.get('/auth/session', requireAuth, (req: AuthRequest, res) => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Sesión no válida.' });
      return;
    }

    const firebaseMeta = (user as { firebase?: { sign_in_provider?: string } }).firebase;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      valid: true,
      uid: user.uid,
      email: typeof user.email === 'string' ? user.email : null,
      emailVerified: Boolean(user.email_verified),
      signInProvider: firebaseMeta?.sign_in_provider ?? 'unknown',
      issuedAt: typeof user.iat === 'number' ? new Date(user.iat * 1000).toISOString() : null,
      expiresAt: typeof user.exp === 'number' ? new Date(user.exp * 1000).toISOString() : null,
    });
  });

  return router;
}
