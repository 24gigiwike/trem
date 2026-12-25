import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

const envPath = ['.env', '.env.local']
  .map((file) => path.resolve(process.cwd(), file))
  .find((file) => fs.existsSync(file));

if (envPath) {
  dotenv.config({ path: envPath });
}
