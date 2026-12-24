import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida: falta token de autenticación.', code: 'TOKEN_MISSING' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    res.status(401).json({ error: 'Token de autenticación no válido.', code: 'TOKEN_INVALID' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: string }).code)
        : '';
    if (code === 'auth/id-token-expired') {
      res.status(401).json({ error: 'La sesión ha expirado. Inicia sesión nuevamente.', code: 'TOKEN_EXPIRED' });
      return;
    }
    res.status(401).json({ error: 'Token de autenticación inválido.', code: 'TOKEN_INVALID' });
  }
};
