import { createDb } from './db/client.js';
import { migrate } from './db/migrate.js';
import { buildApp } from './app.js';
import { ensureAdmin } from './lib/auth.js';

const port = Number(process.env.PORT ?? 3001);
await migrate();
const { db } = createDb();
await ensureAdmin(db);
const app = await buildApp(db, { logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true });
await app.listen({ port, host: '0.0.0.0' });
