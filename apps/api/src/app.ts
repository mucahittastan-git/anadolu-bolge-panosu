import Fastify, { type FastifyServerOptions } from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { User } from '@tms/shared';
import { carrierFromToken, COOKIE, KURYE_COOKIE, userFromToken } from './lib/auth.js';
import { requestContext } from './lib/context.js';
import { authRoutes } from './routes/auth.js';
import { ZodError } from 'zod';
import type { Db } from './db/client.js';
import { Bus } from './lib/events.js';
import { HttpError } from './lib/errors.js';
import { referenceRoutes } from './routes/reference.js';
import { boardRoutes } from './routes/board.js';
import { exportRoutes } from './routes/export.js';
import { kmRoutes } from './routes/km.js';
import { kuryeRoutes } from './routes/kurye.js';

declare module 'fastify' {
  interface FastifyInstance { db: Db; bus: Bus }
  interface FastifyRequest { user: User | null; carrierId: number | null }
}

const PUBLIC = new Set(['/api/health', '/api/auth/login', '/api/auth/logout', '/api/kurye/giris', '/api/kurye/manifest']);
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function buildApp(db: Db, opts: FastifyServerOptions = {}) {
  const app = Fastify({ logger: false, ...opts });
  app.decorate('db', db);
  app.decorate('bus', new Bus());
  app.bus.setMaxListeners(200);

  await app.register(cors, { origin: true, credentials: true });
  await app.register(cookie);
  app.decorateRequest('user', null);
  app.decorateRequest('carrierId', null);

  /* Kimlik ve yetki: tüm /api uçları oturum ister; yazma işlemleri düzenleyici, /users yönetici ister */
  app.addHook('onRequest', async (req, reply) => {
    const url = req.url.split('?')[0]!;
    if (!url.startsWith('/api/') || PUBLIC.has(url)) return;
    // Taşımacının oturumu yalnızca /api/kurye uçlarında geçer; panonun ve listenin hiçbir ucunu açmaz
    if (url.startsWith('/api/kurye/')) {
      req.carrierId = await carrierFromToken(app.db, req.cookies[KURYE_COOKIE]);
      if (!req.carrierId) return reply.status(401).send({ error: 'Yeniden giriş yapman gerekiyor' });
      return;
    }
    req.user = await userFromToken(app.db, req.cookies[COOKIE]);
    if (!req.user) return reply.status(401).send({ error: 'Oturum açmanız gerekiyor' });
    if (url.startsWith('/api/users') && req.user.role !== 'admin') return reply.status(403).send({ error: 'Bu işlem için yönetici yetkisi gerekiyor' });
    if (WRITE.has(req.method) && req.user.role === 'viewer') return reply.status(403).send({ error: 'Hesabınız yalnızca görüntüleme yetkisine sahip' });
    requestContext.enterWith({ user: req.user });
  });
  await app.register(compress, { global: true, threshold: 2048 });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) return reply.status(400).send({ error: 'Geçersiz istek', issues: err.issues });
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
    const e = err as { code?: string; statusCode?: number; message?: string; cause?: { code?: string } };
    const pgCode = e.code ?? e.cause?.code;
    if (pgCode === '23505') return reply.status(409).send({ error: 'Bu kayıt zaten var (örneğin taşımacı bu vardiyada başka bir bölgede)' });
    if (pgCode === '23503') return reply.status(400).send({ error: 'İlişkili kayıt bulunamadı' });
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.message });
    app.log.error(err);
    return reply.status(500).send({ error: 'Sunucu hatası' });
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes, { prefix: '/api' });
  await app.register(referenceRoutes, { prefix: '/api' });
  await app.register(boardRoutes, { prefix: '/api' });
  await app.register(exportRoutes, { prefix: '/api' });
  await app.register(kmRoutes, { prefix: '/api' });
  await app.register(kuryeRoutes, { prefix: '/api/kurye' });

  /* Üretimde arayüzü de aynı sunucudan ver (tek servis) */
  const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
  if (staticDir && existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.method !== 'GET') return reply.status(404).send({ error: 'Bulunamadı' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
