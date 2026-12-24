import type { FastifyPluginAsync } from 'fastify';
import { randomInt } from 'node:crypto';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { hatirlatmaAyar, shiftDay, todayIst, type KmListe, type KuryeErisim } from '@tms/shared';
import { schema as s } from '../db/client.js';
import { hashPassword } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import { ayarOku, ayarYaz } from '../lib/hatirlat.js';
import { readKm } from '../lib/km.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Yönetim tarafı: KM listesi, fotoğraflar, onay ve taşımacı PIN'leri */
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
    return (await db.execute<{ carrierId: number; pin: boolean; lastSeen: string | null; bildirim: boolean }>(sql`
      SELECT c.id AS "carrierId", p.carrier_id IS NOT NULL AS pin,
        (SELECT to_char(max(x.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM carrier_sessions x WHERE x.carrier_id = c.id) AS "lastSeen",
        EXISTS (SELECT 1 FROM push_subscriptions b WHERE b.carrier_id = c.id) AS bildirim
      FROM carriers c LEFT JOIN carrier_pins p ON p.carrier_id = c.id WHERE c.active ORDER BY c.full_name`)).rows;
  });

  /** Yeni PIN üretir; eski PIN ve açık telefon oturumları geçersiz olur. PIN'ler yalnızca bu yanıtta görünür. */
  app.post('/km/pin', async (req) => {
    yonetici(req.user?.role);
    const { carrierIds } = z.object({ carrierIds: z.array(z.number().int().positive()).min(1).max(300) }).parse(req.body);
    const var_ = await db.select({ id: s.carriers.id }).from(s.carriers).where(inArray(s.carriers.id, carrierIds));
    const pinler = await Promise.all(var_.map(async ({ id }) => {
      const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
      return { carrierId: id, pin, pinHash: await hashPassword(pin) };
    }));
    if (!pinler.length) throw notFound('Taşımacı');
    await db.transaction(async (tx) => {
      for (const { carrierId, pinHash } of pinler) {
        await tx.insert(s.carrierPins).values({ carrierId, pinHash }).onConflictDoUpdate({ target: s.carrierPins.carrierId, set: { pinHash, createdAt: new Date() } });
      }
      await tx.delete(s.carrierSessions).where(inArray(s.carrierSessions.carrierId, pinler.map((p) => p.carrierId)));
    });
    return pinler.map(({ carrierId, pin }) => ({ carrierId, pin }));
  });

  app.get('/km/hatirlatma', () => ayarOku(db));
  app.put('/km/hatirlatma', async (req) => {
    const ayar = hatirlatmaAyar.parse(req.body);
    await ayarYaz(db, ayar);
    return ayar;
  });
};
