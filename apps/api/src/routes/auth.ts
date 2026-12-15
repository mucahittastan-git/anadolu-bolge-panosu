import type { FastifyPluginAsync } from 'fastify';
import { asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { loginInput, userCreate, userUpdate } from '@tms/shared';
import { schema as s } from '../db/client.js';
import {
  COOKIE, SESSION_DAYS, createSession, destroySession, hashPassword, loginBlocked, loginFailed, loginOk, toUser, verifyPassword,
} from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

export const authRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const secure = process.env.COOKIE_SECURE === 'true';

  app.post('/auth/login', async (req, reply) => {
    const { username, password } = loginInput.parse(req.body);
    const key = `${req.ip}|${username.toLocaleLowerCase('tr')}`;
    if (loginBlocked(key)) throw new HttpError(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.');
    const [u] = await db.select().from(s.users).where(eq(s.users.username, username.toLocaleLowerCase('tr')));
    if (!u || !u.active || !(await verifyPassword(password, u.passwordHash))) {
      loginFailed(key);
      throw new HttpError(401, 'Kullanıcı adı ya da şifre hatalı');
    }
    loginOk(key);
    const { token } = await createSession(db, u.id);
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: SESSION_DAYS * 86400 });
    return toUser(u);
  });

  app.post('/auth/logout', async (req, reply) => {
    await destroySession(db, req.cookies[COOKIE]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', async (req) => req.user);

  /* ---------- Kullanıcı yönetimi (yalnız yönetici) ---------- */
  app.get('/users', async () => (await db.select().from(s.users).orderBy(asc(s.users.id))).map(toUser));

  app.post('/users', async (req, reply) => {
    const b = userCreate.parse(req.body);
    const [exists] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.username, b.username.toLocaleLowerCase('tr')));
    if (exists) throw new HttpError(409, 'Bu kullanıcı adı zaten kullanılıyor');
    const [u] = await db.insert(s.users).values({
      username: b.username.toLocaleLowerCase('tr'), displayName: b.displayName, role: b.role, passwordHash: await hashPassword(b.password),
    }).returning();
    return reply.status(201).send(toUser(u!));
  });

  app.patch('/users/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const b = userUpdate.parse(req.body);
    if (id === req.user!.id && (b.role && b.role !== 'admin' || b.active === false)) throw new HttpError(400, 'Kendi yönetici yetkinizi kaldıramazsınız');
    const { password, ...rest } = b;
    const [u] = await db.update(s.users).set({ ...rest, ...(password ? { passwordHash: await hashPassword(password) } : {}) })
      .where(eq(s.users.id, id)).returning();
    if (!u) throw notFound('Kullanıcı');
    if (password || b.active === false) await db.delete(s.sessions).where(eq(s.sessions.userId, id));
    return toUser(u);
  });

  app.delete('/users/:id', async (req, reply) => {
    const { id } = idParam.parse(req.params);
    if (id === req.user!.id) throw new HttpError(400, 'Kendi hesabınızı silemezsiniz');
    const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> ${id}`)).rows as [{ n: number }];
    if (n === 0) throw new HttpError(400, 'En az bir yönetici kalmalı');
    await db.delete(s.users).where(eq(s.users.id, id));
    return reply.status(204).send();
  });
};
