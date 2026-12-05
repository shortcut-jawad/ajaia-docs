import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { seedDemoContent } from './seed.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = process.env.DATABASE_FILE || path.join(root, 'data', 'ajaia-docs.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

if (process.env.NODE_ENV === 'production' && !process.env.COOKIE_SECRET) {
  console.warn('COOKIE_SECRET is not set; using an insecure default.');
}

const db = openDb(dbFile);
seedDemoContent(db);

const app = createApp({
  db,
  cookieSecret: process.env.COOKIE_SECRET || 'dev-only-secret',
  clientDist: path.join(root, 'client', 'dist'),
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => console.log(`Ajaia Docs listening on http://localhost:${port} (db: ${dbFile})`));
