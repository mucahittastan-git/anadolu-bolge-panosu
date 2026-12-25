import type { FastifyPluginAsync } from 'fastify';
import { and, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { hatirlatmaAyar, shiftDay, todayIst, veriSorumlusu, type KmListe, type KuryeErisim } from '@tms/shared';
import { schema as s } from '../db/client.js';
import { createCarrierLink } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import { ayarOku, ayarYaz, sorumluOku, sorumluYaz } from '../lib/hatirlat.js';
import { readKm } from '../lib/km.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Yönetim tarafı: KM listesi, fotoğraflar, onay ve taşımacı bağlantıları */
export const kmRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const yonetici = (role?: string) => { if (role !== 'admin') throw new HttpError(403, 'Bu işlem için yönetici yetkisi gerekiyor'); };

  /**
   * Varsayılan olarak son 62 gün; hepsi=1 bütün geçmiş. sonra verilirse yalnızca o andan beri değişenler:
   * açık duran liste her KM'de baştan indirilmez.
   */
  app.get('/km', async (req): Promise<KmListe> => {
    const { hepsi, sonra } = z.object({ hepsi: z.literal('1').optional(), sonra: z.iso.datetime().optional() }).parse(req.query);
    // Aynı anda yazılan kayıt kaçmasın diye bir dakikalık pay
    const at = new Date(Date.now() - 60_000).toISOString();
    const rows = await readKm(db, sonra ? gte(s.kmRecords.updatedAt, new Date(sonra)) : hepsi ? undefined : gte(s.kmRecords.date, shiftDay(todayIst(), -62)));
    return { at, records: rows.map(({ carrierId: _, ...r }) => r) };
  });

  app.get('/km/:id/foto/:phase', async (req, reply) => {
    const { id, phase } = idParam.extend({ phase: z.enum(['start', 'end']) }).parse(req.params);
    const [f] = await db.select({ jpeg: s.kmPhotos.jpeg }).from(s.kmPhotos).where(and(eq(s.kmPhotos.recordId, id), eq(s.kmPhotos.phase, phase)));
    if (!f) throw notFound('Fotoğraf');
    return reply.type('image/jpeg').header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(f.jpeg);
  });

  app.patch('/km/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const { review } = z.object({ review: z.enum(['onay', 'itiraz']).nullable() }).parse(req.body);
    const [r] = await db.update(s.kmRecords).set({ data: sql`${s.kmRecords.data} || ${JSON.stringify({ review })}::jsonb`, updatedAt: new Date() })
      .where(eq(s.kmRecords.id, id)).returning({ id: s.kmRecords.id });
    if (!r) throw notFound('Kayıt');
    app.bus.emitChange('km', 'KM kontrolü');
    return { ok: true };
  });

  /* ---------- Taşımacı girişleri ---------- */
  app.get('/km/erisim', async (req): Promise<KuryeErisim[]> => {
    yonetici(req.user?.role);
    return (await db.execute<{ carrierId: number; oturum: number; lastSeen: string | null; davet: boolean; bildirim: boolean; kvkk: boolean }>(sql`
      SELECT c.id AS "carrierId",
        (SELECT count(*)::int FROM carrier_sessions x WHERE x.carrier_id = c.id AND x.expires_at > now()) AS oturum,
        (SELECT to_char(max(x.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM carrier_sessions x WHERE x.carrier_id = c.id) AS "lastSeen",
        EXISTS (SELECT 1 FROM carrier_links l WHERE l.carrier_id = c.id AND l.kind = 'davet' AND l.expires_at > now()) AS davet,
        EXISTS (SELECT 1 FROM push_subscriptions b WHERE b.carrier_id = c.id) AS bildirim,
        EXISTS (SELECT 1 FROM carrier_consents o WHERE o.carrier_id = c.id AND o.kind = 'aydinlatma') AS kvkk
      FROM carriers c WHERE c.active ORDER BY c.full_name`)).rows;
  });

  /** Kişisel giriş bağlantısı üretir. Kod yalnızca bu yanıtta görünür; önce gönderilen bağlantı da çalışmaya devam eder. */
  app.post('/km/erisim/:id', async (req) => {
    yonetici(req.user?.role);
    const { id } = idParam.parse(req.params);
    const [c] = await db.select({ id: s.carriers.id }).from(s.carriers).where(and(eq(s.carriers.id, id), eq(s.carriers.active, true)));
    if (!c) throw notFound('Taşımacı');
    return { kod: await createCarrierLink(db, id, 'davet') };
  });

  /** Kayıp telefon ya da yanlış kişiye giden bağlantı: bütün bağlantılar, oturumlar ve bildirimler kapanır */
  app.delete('/km/erisim/:id', async (req, reply) => {
    yonetici(req.user?.role);
    const { id } = idParam.parse(req.params);
    await db.transaction(async (tx) => {
      await tx.delete(s.carrierLinks).where(eq(s.carrierLinks.carrierId, id));
      await tx.delete(s.carrierSessions).where(eq(s.carrierSessions.carrierId, id));
      await tx.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.carrierId, id));
    });
    return reply.status(204).send();
  });

  app.get('/km/veri-sorumlusu', async () => ({ deger: await sorumluOku(db) }));
  app.put('/km/veri-sorumlusu', async (req) => {
    yonetici(req.user?.role);
    const deger = veriSorumlusu.parse(req.body);
    await sorumluYaz(db, deger);
    return { deger };
  });

  app.get('/km/hatirlatma', () => ayarOku(db));
  app.put('/km/hatirlatma', async (req) => {
    const ayar = hatirlatmaAyar.parse(req.body);
    await ayarYaz(db, ayar);
    return ayar;
  });
};
