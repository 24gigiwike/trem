import { cp, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
});

await mkdir('dist/migrations', { recursive: true });
await cp('src/server/migrations', 'dist/migrations', { recursive: true });
console.log('Built Render server bundle and copied PostgreSQL migrations.');
