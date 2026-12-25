import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Role, User } from '@tms/shared';
import { schema as s, type Db } from '../db/client.js';

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const SESSION_DAYS = 30;
export const COOKIE = 'tms_oturum';

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const key = Buffer.from(keyB64, 'base64');
  const test = await scrypt(pw, Buffer.from(saltB64, 'base64'), key.length);
  return timingSafeEqual(key, test);
}

export const sha = (t: string) => createHash('sha256').update(t).digest('hex');

export const toUser = (u: typeof s.users.$inferSelect): User => ({
  id: u.id, username: u.username, displayName: u.displayName, role: u.role as Role, active: u.active,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
});

export async function createSession(db: Db, userId: number) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(s.sessions).values({ tokenHash: sha(token), userId, expiresAt });
  await db.update(s.users).set({ lastLoginAt: new Date() }).where(eq(s.users.id, userId));
  return { token, expiresAt };
}

export async function userFromToken(db: Db, token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [row] = await db.select({ u: s.users }).from(s.sessions).innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.tokenHash, sha(token)), gt(s.sessions.expiresAt, new Date()), eq(s.users.active, true)));
  return row ? toUser(row.u) : null;
}

export async function destroySession(db: Db, token: string | undefined) {
  if (token) await db.delete(s.sessions).where(eq(s.sessions.tokenHash, sha(token)));
}

/** Hiç kullanıcı yoksa ortam değişkenlerindeki yöneticiyi oluşturur. */
export async function ensureAdmin(db: Db, username = process.env.ADMIN_USERNAME, password = process.env.ADMIN_PASSWORD, log = console.log) {
  const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM users`)).rows as [{ n: number }];
  if (n > 0) return;
  if (!username || !password) { log('Uyarı: hiç kullanıcı yok. ADMIN_USERNAME ve ADMIN_PASSWORD ortam değişkenlerini ayarlayın.'); return; }
  await db.insert(s.users).values({ username: username.toLocaleLowerCase('tr'), displayName: 'Yönetici', passwordHash: await hashPassword(password), role: 'admin' });
  log(`Yönetici hesabı oluşturuldu: ${username}`);
}

/** Basit giriş denemesi sınırı: 15 dakikada en fazla 10 hatalı deneme */
const attempts = new Map<string, { n: number; until: number }>();
export function loginBlocked(key: string) {
  const a = attempts.get(key);
  return !!a && a.n >= 10 && a.until > Date.now();
}
export function loginFailed(key: string) {
  const a = attempts.get(key);
  if (!a || a.until < Date.now()) attempts.set(key, { n: 1, until: Date.now() + 15 * 60_000 });
  else a.n++;
}
export const loginOk = (key: string) => attempts.delete(key);

/* ---------- Taşımacı oturumu (yalnızca kendi KM girişi) ---------- */
export const KURYE_COOKIE = 'kontak_oturum';
export const KURYE_DAYS = 180;

/** WhatsApp'tan gönderilen bağlantı bu süre içinde açılmalı; açılan telefon oturumunu korur */
export const DAVET_GUN = 7;
const gunSonra = (gun: number) => new Date(Date.now() + gun * 864e5);

export async function createCarrierSession(db: Db, carrierId: number) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(s.carrierSessions).values({ tokenHash: sha(token), carrierId, expiresAt: gunSonra(KURYE_DAYS) });
  return token;
}
export async function carrierFromToken(db: Db, token: string | undefined): Promise<number | null> {
  if (!token) return null;
  const [row] = await db.select({ id: s.carriers.id }).from(s.carrierSessions).innerJoin(s.carriers, eq(s.carriers.id, s.carrierSessions.carrierId))
    .where(and(eq(s.carrierSessions.tokenHash, sha(token)), gt(s.carrierSessions.expiresAt, new Date()), eq(s.carriers.active, true)));
  return row?.id ?? null;
}
/** Uygulamayı kullanan taşımacının oturumu hiç düşmesin: kullandıkça uzar */
export const extendCarrierSession = (db: Db, token: string) =>
  db.update(s.carrierSessions).set({ expiresAt: gunSonra(KURYE_DAYS) }).where(eq(s.carrierSessions.tokenHash, sha(token)));

export async function createCarrierLink(db: Db, carrierId: number, kind: 'davet' | 'kurulum') {
  const kod = randomBytes(32).toString('base64url');
  await db.insert(s.carrierLinks).values({ tokenHash: sha(kod), carrierId, kind, expiresAt: gunSonra(kind === 'davet' ? DAVET_GUN : KURYE_DAYS) });
  return kod;
}
/** Bağlantının sahibi; ana ekran uygulamasının kodu kullanıldıkça uzar */
export async function carrierFromLink(db: Db, kod: string): Promise<number | null> {
  const [row] = await db.select({ id: s.carriers.id, kind: s.carrierLinks.kind }).from(s.carrierLinks).innerJoin(s.carriers, eq(s.carriers.id, s.carrierLinks.carrierId))
    .where(and(eq(s.carrierLinks.tokenHash, sha(kod)), gt(s.carrierLinks.expiresAt, new Date()), eq(s.carriers.active, true)));
  if (row?.kind === 'kurulum') await db.update(s.carrierLinks).set({ expiresAt: gunSonra(KURYE_DAYS) }).where(eq(s.carrierLinks.tokenHash, sha(kod)));
  return row?.id ?? null;
}
