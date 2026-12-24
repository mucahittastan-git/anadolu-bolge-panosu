import type { FastifyPluginAsync } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  checkEnd, checkStart, dateIst, fmtKm, kmGonderi, kuryeGiris, plateKey, pushAbonelik, shiftDay, type KmRecord, type KuryeDurum,
} from '@tms/shared';
import { schema as s, type Db } from '../db/client.js';
import {
  createCarrierSession, KURYE_COOKIE, KURYE_DAYS, loginBlocked, loginFailed, loginOk, sha, verifyPassword,
} from '../lib/auth.js';
import { HttpError } from '../lib/errors.js';
import { vapid } from '../lib/hatirlat.js';
import { carrierHistory, personOf } from '../lib/km.js';
import { readBoard } from './board.js';

/** Tarayıcıların bildirim sunucuları; sunucu bunların dışında bir adrese istek atmaz */
const PUSH_HOST = /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const GUN = 864e5;

async function durum(db: Db, carrierId: number): Promise<KuryeDurum> {
  const person = personOf(await readBoard(db), carrierId);
  if (!person) throw new HttpError(401, 'Yeniden giriş yapman gerekiyor');
  return { person, records: await carrierHistory(db, carrierId, person.plate), pushKey: (await vapid(db)).publicKey };
}

/** Taşımacının telefonu: yalnızca kendi KM girişi. Oturum denetimi app.ts içindedir. */
export const kuryeRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const secure = process.env.COOKIE_SECURE === 'true';

  app.post('/giris', async (req, reply) => {
    const { plate, pin } = kuryeGiris.parse(req.body);
    const p = plateKey(plate);
    // Adres değiştirerek denemeye karşı plaka başına da sınır var
    const ipKey = `kurye|${req.ip}|${p}`, plakaKey = `kurye|${p}`;
    if (loginBlocked(ipKey) || loginBlocked(plakaKey, 40)) throw new HttpError(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.');
    const rows = await db.select({ id: s.carriers.id, plate: s.carriers.plate, hash: s.carrierPins.pinHash })
      .from(s.carriers).innerJoin(s.carrierPins, eq(s.carrierPins.carrierId, s.carriers.id)).where(eq(s.carriers.active, true));
    const c = p ? rows.find((r) => plateKey(r.plate) === p) : undefined;
    if (!c || !(await verifyPassword(pin, c.hash))) {
      loginFailed(ipKey); loginFailed(plakaKey);
      throw new HttpError(401, 'Plaka ya da PIN hatalı. Doğruysa sorumluna haber ver.');
    }
    loginOk(ipKey); loginOk(plakaKey);
    reply.setCookie(KURYE_COOKIE, await createCarrierSession(db, c.id), { path: '/api/kurye', httpOnly: true, sameSite: 'strict', secure, maxAge: KURYE_DAYS * 86400 });
    return durum(db, c.id);
  });

  app.post('/cikis', async (req, reply) => {
    const { endpoint } = z.object({ endpoint: z.string().optional() }).parse(req.body ?? {});
    await db.delete(s.carrierSessions).where(eq(s.carrierSessions.tokenHash, sha(req.cookies[KURYE_COOKIE]!)));
    if (endpoint) await db.delete(s.pushSubscriptions).where(sql`${s.pushSubscriptions.endpoint} = ${endpoint} AND ${s.pushSubscriptions.carrierId} = ${req.carrierId}`);
    reply.clearCookie(KURYE_COOKIE, { path: '/api/kurye' });
    return { ok: true };
  });

  app.get('/durum', (req) => durum(db, req.carrierId!));

  /** Tek KM girişi. Aynı giriş iki kez gelirse (yanıt telefona ulaşmadıysa) ikincisi bir şey değiştirmez. */
  app.post('/kayit', { bodyLimit: 2_200_000 }, async (req): Promise<KuryeDurum> => {
    const g = kmGonderi.parse(req.body);
    const carrierId = req.carrierId!;
    const at = Date.parse(g.at), now = Date.now();
    const gun = dateIst(new Date(at));
    if (at > now + 10 * 60_000) throw new HttpError(422, 'Telefonunun saati ileri. Saati düzeltip yeniden dene.');
    if (at < now - 14 * GUN) throw new HttpError(422, 'Bu kayıt 14 günden eski. Sorumluna haber ver.');
    if (g.date !== gun && !(g.phase === 'end' && g.date === shiftDay(gun, -1))) throw new HttpError(422, 'Kaydın tarihi ile saati uyuşmuyor.');
    const jpeg = Buffer.from(g.photo.slice(g.photo.indexOf(',') + 1), 'base64');
    if (jpeg.length < 1000 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new HttpError(422, 'Fotoğraf okunamadı. Yeniden çek.');

    const person = personOf(await readBoard(db), carrierId);
    if (!person) throw new HttpError(401, 'Yeniden giriş yapman gerekiyor');
    const degisti = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'km|' + (plateKey(person.plate) || person.who)}))`);
      const all = await carrierHistory(tx, carrierId, person.plate);
      const rec = all.find((r) => r.who === person.who && r.date === g.date);
      const [eskiKm, eskiAt] = g.phase === 'start' ? [rec?.startKm, rec?.startAt] : [rec?.endKm, rec?.endAt];
      if (eskiKm === g.km && eskiAt === g.at) return false;
      if (g.phase === 'start' && rec?.endKm != null) throw new HttpError(422, `Bu slot ${fmtKm(rec.endKm)} km ile kapatılmış, başlangıcı değiştirilemez.`);
      const kural = g.phase === 'start' ? checkStart(all, person.who, person.plate, g.date, g.km)
        : rec ? checkEnd(all, rec, g.km) : { ok: false, error: 'Önce başlangıç KM girilmeli.' };
      if (!kural.ok) throw new HttpError(422, kural.error!);

      const [eski] = await tx.select().from(s.kmRecords).where(sql`${s.kmRecords.carrierId} = ${carrierId} AND ${s.kmRecords.date} = ${g.date}`);
      const sent = new Date(now).toISOString();
      const duzeltildi = g.edited || eskiKm != null;
      const base: Omit<KmRecord, 'id' | 'key' | 'who' | 'date'> = eski?.data ?? { plate: person.plate, startKm: null, endKm: null, source: 'uygulama' };
      const data = g.phase === 'start'
        ? { ...base, izin: false, review: null, startKm: g.km, startAt: g.at, startSentAt: sent, startNote: g.note || undefined, startEdited: duzeltildi, startUnverified: g.unverified, startPlace: g.place }
        : { ...base, review: null, endKm: g.km, endAt: g.at, endSentAt: sent, endNote: g.note || undefined, endEdited: duzeltildi, endUnverified: g.unverified, endPlace: g.place };
      const [row] = await tx.insert(s.kmRecords).values({ carrierId, who: person.who, plateKey: plateKey(data.plate), date: g.date, data })
        .onConflictDoUpdate({ target: [s.kmRecords.carrierId, s.kmRecords.date], set: { data, updatedAt: new Date() } }).returning({ id: s.kmRecords.id });
      await tx.insert(s.kmPhotos).values({ recordId: row!.id, phase: g.phase, jpeg })
        .onConflictDoUpdate({ target: [s.kmPhotos.recordId, s.kmPhotos.phase], set: { jpeg, at: new Date() } });
      return true;
    });
    if (degisti) app.bus.emitChange('km', `${person.fullName} ${g.phase === 'start' ? 'slotu başlattı' : 'slotu bitirdi'}`);
    return durum(db, carrierId);
  });

  app.post('/bildirim', async (req) => {
    const { endpoint, keys } = pushAbonelik.parse(req.body);
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || !PUSH_HOST.test(u.hostname)) throw new HttpError(400, 'Bu tarayıcının bildirimleri desteklenmiyor');
    await db.insert(s.pushSubscriptions).values({ endpoint, keys, carrierId: req.carrierId! })
      .onConflictDoUpdate({ target: s.pushSubscriptions.endpoint, set: { keys, carrierId: req.carrierId! } });
    return { ok: true };
  });
};
