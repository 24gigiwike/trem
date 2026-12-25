import './src/server/loadEnv.ts';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { ErrorRequestHandler } from 'express';
import { initDatabase } from './src/server/migrate.ts';
import { logSafeError } from './src/server/logging.ts';
import { createApiRouter } from './src/server/routes.ts';

const LOCAL_FRONTEND_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function getAllowedFrontendOrigins(): Set<string> {
  const configuredOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
    throw new Error('FRONTEND_URL must be set to the existing frontend origin in production.');
  }

  const origins = new Set(process.env.NODE_ENV === 'production' ? [] : LOCAL_FRONTEND_ORIGINS);
  for (const configuredOrigin of configuredOrigins) {
    let parsed: URL;
    try {
      parsed = new URL(configuredOrigin);
    } catch {
      throw new Error('FRONTEND_URL must contain valid frontend origin URLs.');
    }
    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash ||
      (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')
    ) {
      throw new Error('FRONTEND_URL entries must be HTTPS origins in production (no paths or credentials).');
    }
    origins.add(parsed.origin);
  }
  return origins;
}

function getListenPort(): number {
  const rawPort = process.env.PORT;
  if (!rawPort && process.env.NODE_ENV === 'production') {
    throw new Error('PORT must be provided by the production service environment.');
  }
  const port = Number(rawPort || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }
  return port;
}

async function startServer() {
  const allowedFrontendOrigins = getAllowedFrontendOrigins();
  const port = getListenPort();
  await initDatabase();

  const app = express();
  app.set('trust proxy', true);

  app.use((req, res, next) => {
    const requestOrigin = req.get('Origin');
    if (!requestOrigin) {
      next();
      return;
    }

    let origin: string;
    try {
      const parsed = new URL(requestOrigin);
      if (parsed.origin !== requestOrigin) throw new Error('Invalid origin.');
      origin = parsed.origin;
    } catch {
      res.status(403).json({ error: 'Origin not allowed.' });
      return;
    }

    if (!allowedFrontendOrigins.has(origin)) {
      res.status(403).json({ error: 'Origin not allowed.' });
      return;
    }

    res.vary('Origin');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Max-Age', '600');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  if (process.env.NODE_ENV !== 'production') {
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    app.use('/uploads', express.static(uploadsDir, { index: false, dotfiles: 'ignore' }));
  }

  // Mount backend API routes
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV === 'production') {
    if (process.env.SERVE_FRONTEND !== 'false') {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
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

  const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    logSafeError('Unhandled HTTP request error.', error);
    if (res.headersSent) {
      next(error);
      return;
    }
    const candidateStatus =
      typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    const status = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599 ? candidateStatus : 500;
    res.status(status).json({ error: status >= 500 ? 'Internal server error.' : 'Invalid request.' });
  };
  app.use(errorHandler);

  app.listen(port, '0.0.0.0', () => {
    console.log(`TREMP API listening on 0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  logSafeError('Failed to start TREMP server.', err);
  process.exit(1);
});
