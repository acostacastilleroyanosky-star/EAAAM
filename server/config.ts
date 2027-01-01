export const SERVER_CONFIG = {
  port: Number(process.env['PORT']) || 3000,
  jsonBodyLimit: '2mb',
  publicCacheTtlMs: 60_000,
  defaultSessionTimeoutMinutes: 60,
  minPasswordLength: 8,
  rateLimits: {
    login: { maxAttempts: 10, windowMs: 5 * 60_000 },
    register: { maxAttempts: 5, windowMs: 15 * 60_000 },
    reset: { maxAttempts: 5, windowMs: 10 * 60_000 },
    api: { maxAttempts: 120, windowMs: 60_000 },
  },
} as const;

export type AuthAttemptAction = 'login' | 'register' | 'reset';
