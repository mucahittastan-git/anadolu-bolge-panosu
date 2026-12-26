import * as webpush from 'web-push';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { dateIst, HATIRLATMA_VARSAYILAN, hatirlatmaAyar, izinli, SAKLAMA, shiftDay, veriSorumlusu, type HatirlatmaAyar, type Phase, type VeriSorumlusu } from '@tms/shared';
import { schema as s, type Db } from '../db/client.js';
import { readBoard } from '../routes/board.js';
import { personOf } from './km.js';

/** Sunucu geç uyanırsa bu süreden eski hatırlatma artık gönderilmez */
const GEC_DK = 120;

/** Son okunan ayar: saat gelmeden veritabanı uyandırılmaz */
let bilinen: HatirlatmaAyar | null = null;

export async function ayarOku(db: Db): Promise<HatirlatmaAyar> {
  const [row] = await db.select().from(s.appSettings).where(eq(s.appSettings.key, 'hatirlatma'));
  return (bilinen = hatirlatmaAyar.safeParse(row?.value).data ?? HATIRLATMA_VARSAYILAN);
}
export async function sorumluOku(db: Db): Promise<VeriSorumlusu | null> {
  const [row] = await db.select().from(s.appSettings).where(eq(s.appSettings.key, 'veriSorumlusu'));
  return veriSorumlusu.safeParse(row?.value).data ?? null;
}
export async function sorumluYaz(db: Db, value: VeriSorumlusu) {
  await db.insert(s.appSettings).values({ key: 'veriSorumlusu', value }).onConflictDoUpdate({ target: s.appSettings.key, set: { value } });
}
export async function ayarYaz(db: Db, value: HatirlatmaAyar) {
  bilinen = value;
  await db.insert(s.appSettings).values({ key: 'hatirlatma', value }).onConflictDoUpdate({ target: s.appSettings.key, set: { value } });
}

/** Bildirim anahtarları ilk kullanımda üretilir ve veritabanında kalır; değişirse telefonlardaki abonelikler düşer */
export async function vapid(db: Db): Promise<{ publicKey: string; privateKey: string }> {
  const oku = async () => (await db.select().from(s.appSettings).where(eq(s.appSettings.key, 'vapid')))[0]?.value as { publicKey: string; privateKey: string } | undefined;
  const var_ = await oku();
  if (var_) return var_;
  await db.insert(s.appSettings).values({ key: 'vapid', value: webpush.generateVAPIDKeys() }).onConflictDoNothing();
  return (await oku())!;
}

export interface Bildirim { title: string; body: string; tag: string }
export type Gonder = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, b: Bildirim) => Promise<'ok' | 'yok' | 'hata'>;

async function pushGonderici(db: Db): Promise<Gonder> {
  const k = await vapid(db);
  const subject = process.env.RENDER_EXTERNAL_URL ?? 'https://github.com/mucahittastan-git/anadolu-bolge-panosu';
  return async (sub, b) => {
    try {
      await webpush.sendNotification(sub, JSON.stringify(b), { vapidDetails: { subject, ...k }, TTL: GEC_DK * 60, timeout: 15_000 });
      return 'ok';
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      return code === 404 || code === 410 ? 'yok' : 'hata';
    }
  };
}

const dakika = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** İstanbul'da o günün dakikası; Türkiye bütün yıl UTC+3 */
const an = (date: string, dk: number) => Date.parse(`${date}T00:00:00+03:00`) + dk * 60_000;

/** Şu an bir hatırlatma saatinin içinde miyiz? Ücretsiz veritabanının aylık çalışma süresi boş sorgularla harcanmasın. */
export function saatiGeldi(ayar: HatirlatmaAyar, now: Date): boolean {
  if (!ayar.acik) return false;
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(now).split(':').map(Number);
  const dk = h! * 60 + m!;
  return [ayar.sabah.bas, ayar.sabah.bit, ayar.aksam.bas, ayar.aksam.bit].some((x) => (dk - dakika(x) + 1440) % 1440 <= GEC_DK);
}

const METIN: Record<Phase, Omit<Bildirim, 'tag'>> = {
  start: { title: 'Slotunu başlatmadın', body: 'Kontağı aç, göstergenin fotoğrafını çek ve slotu başlat.' },
  end: { title: 'Slotun hâlâ açık', body: 'İşin bittiyse göstergeyi çek ve slotu kapat.' },
};

/** Saati gelen ve KM'si eksik olan taşımacılara birer kez bildirim gönderir. Gönderilen sayısını döndürür. */
export async function hatirlat(db: Db, now = new Date(), gonder?: Gonder): Promise<number> {
  const ayar = await ayarOku(db);
  if (!ayar.acik) return 0;
  const subs = await db.select().from(s.pushSubscriptions);
  if (!subs.length) return 0;
  const bugun = dateIst(now), dun = shiftDay(bugun, -1);
  const board = await readBoard(db);
  const kayitlar = await db.select({ c: s.kmRecords.carrierId, date: s.kmRecords.date, data: s.kmRecords.data }).from(s.kmRecords).where(gte(s.kmRecords.date, dun));
  let n = 0;
  for (const carrierId of new Set(subs.map((x) => x.carrierId))) {
    const p = personOf(board, carrierId);
    if (!p?.shift || !board.carriers.find((c) => c.id === carrierId)!.active) continue;
    const { bas, bit } = ayar[p.shift];
    for (const date of [dun, bugun]) {
      if (!ayar.pazar && new Date(date + 'T12:00:00Z').getUTCDay() === 0) continue;
      const rec = kayitlar.find((r) => r.c === carrierId && r.date === date)?.data;
      if (rec?.izin) continue;
      const bitDk = dakika(bit) + (dakika(bit) <= dakika(bas) ? 1440 : 0);
      const eksik: [Phase, number, boolean][] = [
        ['start', an(date, dakika(bas)), rec?.startKm == null && !izinli(p.shift, date)],
        ['end', an(date, bitDk), rec?.startKm != null && rec.endKm == null],
      ];
      for (const [phase, saat, gerek] of eksik) {
        if (!gerek || now.getTime() < saat || now.getTime() > saat + GEC_DK * 60_000) continue;
        const yeni = await db.insert(s.remindersSent).values({ carrierId, date, phase }).onConflictDoNothing().returning();
        if (!yeni.length) continue;
        gonder ??= await pushGonderici(db);
        const sonuc = await Promise.all(subs.filter((x) => x.carrierId === carrierId).map(async (x) => {
          const r = await gonder!({ endpoint: x.endpoint, keys: x.keys }, { ...METIN[phase], tag: `${date}-${phase}` });
          if (r === 'yok') await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpoint, x.endpoint));
          return r;
        }));
        if (sonuc.includes('ok')) n++;
        // Geçici hata: sonraki turda yeniden denensin
        else if (sonuc.includes('hata')) await db.delete(s.remindersSent).where(and(eq(s.remindersSent.carrierId, carrierId), eq(s.remindersSent.date, date), eq(s.remindersSent.phase, phase)));
      }
    }
  }
  return n;
}

/** Hatırlatma turu; saat dışındaysa veritabanına hiç gidilmez */
export async function tur(db: Db, now = new Date()) {
  if (saatiGeldi(bilinen ?? await ayarOku(db), now)) await hatirlat(db, now);
}

/** Süresi dolan fotoğraflar, konumlar, kayıtlar ve oturumlar; süreler aydınlatma metninde yazanlardır */
export async function bakim(db: Db) {
  await db.delete(s.kmPhotos).where(lt(s.kmPhotos.at, sql`now() - make_interval(days => ${SAKLAMA.fotoGun})`));
  const bugun = dateIst(new Date());
  await db.update(s.kmRecords).set({ data: sql`${s.kmRecords.data} - 'startPlace' - 'endPlace'` })
    .where(and(lt(s.kmRecords.date, shiftDay(bugun, -SAKLAMA.konumGun)), sql`${s.kmRecords.data} ?| ARRAY['startPlace', 'endPlace']`));
  await db.delete(s.kmRecords).where(lt(s.kmRecords.date, shiftDay(bugun, -365 * SAKLAMA.kayitYil)));
  await db.delete(s.carrierSessions).where(lt(s.carrierSessions.expiresAt, sql`now()`));
  await db.delete(s.carrierLinks).where(lt(s.carrierLinks.expiresAt, sql`now()`));
}
