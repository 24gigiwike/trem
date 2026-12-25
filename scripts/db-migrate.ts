import '../src/server/loadEnv.ts';
import { initDatabase } from '../src/server/migrate.ts';

initDatabase().catch((error) => {
  console.error('Database migration failed:', error);
  process.exitCode = 1;
});
