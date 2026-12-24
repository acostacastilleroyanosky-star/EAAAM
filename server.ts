import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createAuthRouter } from './src/server/authRoutes.ts';
import { SERVER_CONFIG } from './src/server/config.ts';
import { createApiRateLimitMiddleware } from './src/server/rateLimiter.ts';
import { applySecurityHeaders } from './src/server/securityHeaders.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(applySecurityHeaders);
  app.use(express.json({ limit: SERVER_CONFIG.jsonBodyLimit }));

  // Rutas API seguras antes del middleware de Vite
  app.use(
    '/api',
    createApiRateLimitMiddleware(
      SERVER_CONFIG.rateLimits.api.maxAttempts,
      SERVER_CONFIG.rateLimits.api.windowMs
    )
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api', createAuthRouter());

  // Manejador de errores JSON sin exponer trazas internas
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Formato JSON inválido.' });
      return;
    }
    res.status(500).json({ error: 'Error interno del servidor.' });
  });

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  app.listen(SERVER_CONFIG.port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${SERVER_CONFIG.port}`);
  });
}

void startServer();
