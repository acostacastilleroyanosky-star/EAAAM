import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createAuthRouter } from './server/authRoutes.ts';
import { SERVER_CONFIG } from './server/config.ts';
import { createApiRateLimitMiddleware } from './server/rateLimiter.ts';
import { applySecurityHeaders } from './server/securityHeaders.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(applySecurityHeaders);
  app.use(express.json({ limit: SERVER_CONFIG.jsonBodyLimit }));

  // Rutas API seguras antes del middleware de Vite / estáticos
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

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta API no encontrada.' });
  });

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

  if (process.env['NODE_ENV'] === 'production' || process.argv.includes('--prod')) {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir) && fs.existsSync(indexHtml)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(SERVER_CONFIG.port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${SERVER_CONFIG.port}`);
  });
}

void startServer();
