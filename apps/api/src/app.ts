import Fastify, { type FastifyServerOptions } from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import { ZodError } from 'zod';
import type { Db } from './db/client.js';
import { Bus } from './lib/events.js';
import { HttpError } from './lib/errors.js';
import { referenceRoutes } from './routes/reference.js';
import { boardRoutes } from './routes/board.js';
import { exportRoutes } from './routes/export.js';

declare module 'fastify' {
  interface FastifyInstance { db: Db; bus: Bus }
}

export async function buildApp(db: Db, opts: FastifyServerOptions = {}) {
  const app = Fastify({ logger: false, ...opts });
  app.decorate('db', db);
  app.decorate('bus', new Bus());
  app.bus.setMaxListeners(200);

  await app.register(cors, { origin: true });
  await app.register(compress, { global: true, threshold: 2048 });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) return reply.status(400).send({ error: 'Geçersiz istek', issues: err.issues });
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
    const e = err as { code?: string; statusCode?: number; message?: string; cause?: { code?: string } };
    const pgCode = e.code ?? e.cause?.code;
    if (pgCode === '23505') return reply.status(409).send({ error: 'Bu kayıt zaten var (taşımacı bu vardiyada başka bölgede olabilir)' });
    if (pgCode === '23503') return reply.status(400).send({ error: 'İlişkili kayıt bulunamadı' });
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.message });
    app.log.error(err);
    return reply.status(500).send({ error: 'Sunucu hatası' });
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(referenceRoutes, { prefix: '/api' });
  await app.register(boardRoutes, { prefix: '/api' });
  await app.register(exportRoutes, { prefix: '/api' });
  return app;
}
