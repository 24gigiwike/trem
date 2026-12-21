import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './src/server/db.ts';
import { createApiRouter } from './src/server/routes.ts';

const PORT = 3000;

async function startServer() {
  initDatabase();

  const app = express();
  app.set('trust proxy', true);

  app.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Serve public property media only (verification documents are stored privately and never served statically)
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const privateKycDir = path.resolve(process.cwd(), 'private_uploads', 'kyc');
  if (!fs.existsSync(privateKycDir)) {
    fs.mkdirSync(privateKycDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir, { index: false, dotfiles: 'ignore' }));

  // Mount backend API routes
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TREMP server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TREMP server:', err);
  process.exit(1);
});
