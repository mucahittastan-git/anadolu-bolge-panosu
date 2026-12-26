import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { dateIst, HATIRLATMA_VARSAYILAN, shiftDay, type Board, type KmGonderi, type KmRecord, type KuryeDurum } from '@tms/shared';
import { createDb, schema as s, type Db } from '../src/db/client.js';
import { migrate } from '../src/db/migrate.js';
import { resetAll, seedBoard, seedGeo } from '../src/db/seed.js';
import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/lib/auth.js';
import { ayarYaz, bakim, hatirlat, saatiGeldi, type Bildirim } from '../src/lib/hatirlat.js';

const URL = process.env.TEST_DATABASE_URL ?? 'postgres://tms:tms@localhost:5432/tms_test';
let app: FastifyInstance, db: Db, pool: { end(): Promise<void> };
let admin = '', board: Board;

const cookieOf = (res: { cookies: unknown }, name: string) => {
  const c = (res.cookies as { name: string; value: string }[]).find((x) => x.name === name)!;
  return `${c.name}=${c.value}`;
};
const call = (o: InjectOptions, cookie: string) => app.inject({ ...o, headers: { cookie } });

beforeAll(async () => {
  await migrate(URL, () => {});
  const c = createDb(URL);
  db = c.db; pool = c.pool;
  await resetAll(db);
  await seedGeo(db);
  await seedBoard(db);
  await db.execute(sql`TRUNCATE users RESTART IDENTITY CASCADE`);
  await ensureAdmin(db, 'yonetici', 'gizli-sifre-123', () => {});
  app = await buildApp(db);
  admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'yonetici', password: 'gizli-sifre-123' } }), 'tms_oturum');
  board = (await call({ url: '/api/board' }, admin)).json<Board>();
});
afterAll(async () => { await app?.close(); await pool?.end(); });

const foto = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3000, 7)]).toString('base64')}`;
/** Panodaki n. plakalı taşımacı (istenen vardiyada) */
const tasimaci = (shift: 'sabah' | 'aksam', n = 0) => {
  const ids = board.carriers.filter((c) => c.plate && board.assignments.find((a) => a.carrierId === c.id)?.shift === shift);
  return ids[n]!;
};
const davet = async (id: number) => (await call({ method: 'POST', url: `/api/km/erisim/${id}` }, admin)).json<{ kod: string }>().kod;
const giris = (kod: string, cookie = '', kurulum = false) => call({ method: 'POST', url: '/api/kurye/giris', payload: { kod, kurulum } }, cookie);
async function gir(carrierId: number) {
  const kod = await davet(carrierId);
  const res = await giris(kod);
  expect(res.statusCode).toBe(200);
  return { cookie: cookieOf(res, 'kontak_oturum'), kod };
}
const simdi = Date.now();
const kayit = (g: Partial<KmGonderi>): KmGonderi => {
  const at = g.at ?? new Date(simdi).toISOString();
  return { date: dateIst(new Date(at)), phase: 'start', km: 1000, at, photo: foto, ...g };
};
const gonder = (cookie: string, g: Partial<KmGonderi>) => call({ method: 'POST', url: '/api/kurye/kayit', payload: kayit(g) }, cookie);
const liste = async () => (await call({ url: '/api/km' }, admin)).json<{ records: KmRecord[] }>().records;

describe('taşımacı girişi', () => {
  it('geçersiz ve süresi dolmuş bağlantı reddedilir', async () => {
    expect((await giris('x'.repeat(43))).statusCode).toBe(401);
    expect((await giris('kisa')).statusCode).toBe(400);
    const kod = await davet(tasimaci('sabah', 5).id);
    await db.execute(sql`UPDATE carrier_links SET expires_at = now() - interval '1 minute'`);
    expect((await giris(kod)).statusCode).toBe(401);
  });
  it('taşımacı oturumu listeyi, panoyu ve fotoğrafları açmaz; yönetici oturumu da taşımacı ucunu açmaz', async () => {
    const c = tasimaci('sabah', 0);
    const { cookie } = await gir(c.id);
    for (const url of ['/api/km', '/api/board', '/api/km/1/foto/start', '/api/km/erisim', '/api/users', '/api/events']) expect((await call({ url }, cookie)).statusCode).toBe(401);
    expect((await call({ url: '/api/kurye/durum' }, cookie)).json<KuryeDurum>().person).toMatchObject({ id: c.id, shift: 'sabah' });
    expect((await call({ url: '/api/kurye/durum' }, admin)).statusCode).toBe(401);
  });
  it('bağlantıya ikinci kez dokunmak yeni oturum açmaz; yeni bağlantı eskisini bozmaz', async () => {
    const c = tasimaci('sabah', 1);
    const ilk = await gir(c.id);
    expect((await giris(ilk.kod, ilk.cookie)).cookies).toHaveLength(0);
    await davet(c.id);
    expect((await giris(ilk.kod)).statusCode).toBe(200);
    expect((await call({ url: '/api/kurye/durum' }, ilk.cookie)).statusCode).toBe(200);
  });
  it('girişi kapatınca oturum, bağlantı ve ana ekran kodu birlikte geçersiz olur', async () => {
    const c = tasimaci('sabah', 6);
    const { cookie, kod } = await gir(c.id);
    const { kurulum } = (await giris(kod, cookie, true)).json<KuryeDurum>();
    const iphone = await giris(kurulum!);
    expect(iphone.json<KuryeDurum>().person.id).toBe(c.id);
    expect((await call({ method: 'DELETE', url: `/api/km/erisim/${c.id}` }, admin)).statusCode).toBe(204);
    for (const k of [kod, kurulum!]) expect((await giris(k)).statusCode).toBe(401);
    for (const k of [cookie, cookieOf(iphone, 'kontak_oturum')]) expect((await call({ url: '/api/kurye/durum' }, k)).statusCode).toBe(401);
  });
  it('çıkış yapınca ana ekrandaki kod da silinir', async () => {
    const { cookie, kod } = await gir(tasimaci('sabah', 6).id);
    const { kurulum } = (await giris(kod, cookie, true)).json<KuryeDurum>();
    expect((await call({ method: 'POST', url: '/api/kurye/cikis', payload: { kod: kurulum } }, cookie)).statusCode).toBe(200);
    expect((await giris(kurulum!)).statusCode).toBe(401);
  });
  it('kullanılan oturum uzar', async () => {
    const c = tasimaci('sabah', 6);
    const { cookie } = await gir(c.id);
    await db.execute(sql`UPDATE carrier_sessions SET expires_at = now() + interval '2 days' WHERE carrier_id = ${c.id}`);
    await call({ url: '/api/kurye/durum' }, cookie);
    const [row] = (await db.execute<{ gun: number }>(sql`SELECT min(extract(day FROM expires_at - now()))::int AS gun FROM carrier_sessions WHERE carrier_id = ${c.id} AND expires_at > now() + interval '3 days'`)).rows;
    expect(row!.gun).toBeGreaterThan(170);
  });
  it('ana ekran bildirimi kişisel kodla açılır', async () => {
    const m = (await app.inject({ url: `/api/kurye/manifest?k=${'a'.repeat(43)}` }));
    expect(m.headers['content-type']).toMatch(/manifest\+json/);
    expect(m.json()).toMatchObject({ name: 'Kontak', scope: '/kurye', start_url: `/kurye?k=${'a'.repeat(43)}` });
    expect((await app.inject({ url: '/api/kurye/manifest?k=%22x' })).statusCode).toBe(400);
  });
  it('bağlantı üretmek yönetici ister', async () => {
    await call({ method: 'POST', url: '/api/users', payload: { username: 'duzenleyici', displayName: 'Düzen', password: 'uzun-sifre-1', role: 'editor' } }, admin);
    const ed = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'duzenleyici', password: 'uzun-sifre-1' } }), 'tms_oturum');
    expect((await call({ method: 'POST', url: '/api/km/erisim/1' }, ed)).statusCode).toBe(403);
    expect((await call({ method: 'DELETE', url: '/api/km/erisim/1' }, ed)).statusCode).toBe(403);
    expect((await call({ url: '/api/km' }, ed)).statusCode).toBe(200);
  });
});

describe('KM kaydı', () => {
  it('giriş, konumu ve fotoğrafıyla listeye düşer; onaylanabilir', async () => {
    const c = tasimaci('sabah', 2);
    const { cookie } = await gir(c.id);
    const yer = { lat: 41.09, lng: 29.09, acc: 12 };
    const res = await gonder(cookie, { km: 90297, place: yer });
    expect(res.statusCode).toBe(200);
    expect(res.json<KuryeDurum>().records).toHaveLength(1);
    let r = (await liste()).find((x) => x.plate === c.plate)!;
    expect(r).toMatchObject({ startKm: 90297, endKm: null, startPlace: yer, source: 'uygulama' });
    const f = await call({ url: '/api' + r.startPhoto }, admin);
    expect(f.headers['content-type']).toBe('image/jpeg');
    expect(f.rawPayload.length).toBe(3003);
    await call({ method: 'PATCH', url: `/api/km/${r.id}`, payload: { review: 'onay' } }, admin);
    expect((await gonder(cookie, { phase: 'end', km: 90397 })).statusCode).toBe(200);
    r = (await liste()).find((x) => x.plate === c.plate)!;
    expect(r).toMatchObject({ startKm: 90297, endKm: 90397, review: null });   // kayıt değişince yeniden kontrol edilir
    expect((await gonder(cookie, { km: 90300 })).statusCode).toBe(422);        // kapanan slotun başlangıcı değişmez
  });

  it('kurallar sunucuda da geçerli: az KM, başka araç, başlangıçsız bitiş', async () => {
    const c = tasimaci('sabah', 3);
    const { cookie } = await gir(c.id);
    expect((await gonder(cookie, { phase: 'end', km: 5000 })).json<{ error: string }>().error).toMatch(/başlangıç/);
    const dun = new Date(simdi - 864e5).toISOString();
    expect((await gonder(cookie, { km: 5000, at: dun })).statusCode).toBe(200);
    for (const km of [4999, 176079]) {
      const r = await gonder(cookie, { km });
      expect(r.statusCode).toBe(422);
      expect(r.json<{ error: string }>().error).toMatch(/bu araca ait değil/);
    }
    expect((await gonder(cookie, { km: 5100 })).statusCode).toBe(200);
  });

  it('internetsiz girilen kayıt sırayla sonradan gelir; aynı giriş iki kez gelirse tek kayıt olur', async () => {
    const c = tasimaci('sabah', 4);
    const { cookie } = await gir(c.id);
    const t = (saat: number) => new Date(simdi - saat * 36e5).toISOString();
    const ilk = { km: 700, at: t(72) };
    expect((await gonder(cookie, ilk)).statusCode).toBe(200);
    expect((await gonder(cookie, ilk)).statusCode).toBe(200);
    expect((await gonder(cookie, { phase: 'end', km: 780, at: t(72) })).statusCode).toBe(200);
    expect((await gonder(cookie, { km: 800, at: t(48) })).statusCode).toBe(200);
    const kendi = (await liste()).filter((r) => r.plate === c.plate);
    expect(kendi).toHaveLength(2);
    expect(kendi[0]).toMatchObject({ startKm: 700, startAt: ilk.at, startEdited: false });
    expect(Date.parse(kendi[0]!.startSentAt!)).toBeGreaterThan(Date.parse(ilk.at) + 71 * 36e5);
  });

  it('ileri tarihli, çok eski ve tarihi saatine uymayan kayıt alınmaz', async () => {
    const c = tasimaci('sabah', 4);
    const { cookie } = await gir(c.id);
    expect((await gonder(cookie, { km: 900, at: new Date(simdi + 36e5).toISOString() })).statusCode).toBe(422);
    expect((await gonder(cookie, { km: 900, at: new Date(simdi - 20 * 864e5).toISOString() })).statusCode).toBe(422);
    expect((await gonder(cookie, { km: 900, date: shiftDay(dateIst(new Date(simdi)), -3) })).statusCode).toBe(422);
    expect((await gonder(cookie, { km: 900, photo: 'data:image/jpeg;base64,AAAA' })).statusCode).toBe(422);
  });

  it('aynı aracı kullanan diğer taşımacının yalnızca tarihi ve KM\'si görünür', async () => {
    const a = tasimaci('sabah', 2), b = tasimaci('aksam', 0);
    // Aynı aracın iki taşımacıda kayıtlı olması panoda engellidir; araç devrini veritabanında canlandırıyoruz
    await db.update(s.carriers).set({ plate: null }).where(eq(s.carriers.id, a.id));
    await db.update(s.carriers).set({ plate: a.plate }).where(eq(s.carriers.id, b.id));
    const { cookie } = await gir(b.id);
    const { records } = (await call({ url: '/api/kurye/durum' }, cookie)).json<KuryeDurum>();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ endKm: 90397 });
    expect(JSON.stringify(records)).not.toContain(a.fullName.toLocaleUpperCase('tr-TR'));
    expect(records[0]!.startPlace).toBeUndefined();
    await db.update(s.carriers).set({ plate: b.plate }).where(eq(s.carriers.id, b.id));
    await db.update(s.carriers).set({ plate: a.plate }).where(eq(s.carriers.id, a.id));
  });

  it('liste yalnızca değişenleri verebilir', async () => {
    const sonra = new Date(Date.now() + 1000).toISOString();
    expect((await call({ url: `/api/km?sonra=${sonra}` }, admin)).json<{ records: KmRecord[] }>().records).toHaveLength(0);
    const hepsi = (await call({ url: '/api/km?hepsi=1' }, admin)).json<{ at: string; records: KmRecord[] }>();
    expect(hepsi.records.length).toBeGreaterThan(0);
    expect((await call({ url: `/api/km?sonra=${hepsi.at}` }, admin)).json<{ records: KmRecord[] }>().records.length).toBeGreaterThan(0);
  });

  it('süresi dolan fotoğraf silinir, kayıt kalır', async () => {
    await db.execute(sql`UPDATE km_photos SET at = now() - interval '31 days' WHERE phase = 'end'`);
    await bakim(db);
    const r = (await liste()).find((x) => x.endKm === 90397)!;
    expect(r.startPhoto).toBeTruthy();
    expect(r.endPhoto).toBeUndefined();
  });
});

describe('hatırlatma', () => {
  // 2026-12-23 çarşamba; saatler İstanbul
  const saat = (gun: string, hhmm: string) => new Date(`${gun}T${hhmm}:00+03:00`);
  let c: Board['carriers'][number], gelen: Bildirim[] = [];
  const send = async (_: unknown, b: Bildirim) => { gelen.push(b); return 'ok' as const; };

  beforeAll(async () => {
    c = tasimaci('aksam', 1);
    await db.execute(sql`TRUNCATE km_records, push_subscriptions, reminders_sent CASCADE`);
    await ayarYaz(db, HATIRLATMA_VARSAYILAN);
    const { cookie } = await gir(c.id);
    const abone = (endpoint: string) => call({ method: 'POST', url: '/api/kurye/bildirim', payload: { endpoint, keys: { p256dh: 'x', auth: 'y' } } }, cookie);
    expect((await abone('https://169.254.169.254/x')).statusCode).toBe(400);
    expect((await abone('https://web.push.apple.com/abc')).statusCode).toBe(200);
  });

  it('slotu başlatmayana saati gelince bir kez gider, erken ya da çok geç gitmez', async () => {
    expect(await hatirlat(db, saat('2026-12-23', '18:59'), send)).toBe(0);
    expect(await hatirlat(db, saat('2026-12-23', '19:01'), send)).toBe(1);
    expect(await hatirlat(db, saat('2026-12-23', '19:06'), send)).toBe(0);
    expect(await hatirlat(db, saat('2026-12-24', '21:30'), send)).toBe(0);
    expect(gelen.map((x) => x.title)).toEqual(['Slotunu başlatmadın']);
  });
  it('hatırlatma saati dışında veritabanına gidilmez', () => {
    const v = HATIRLATMA_VARSAYILAN;
    expect(['10:00', '11:59', '00:30', '02:00'].map((x) => saatiGeldi(v, saat('2026-12-23', x)))).toEqual([true, true, true, true]);
    expect(['09:59', '12:30', '18:00', '03:00'].map((x) => saatiGeldi(v, saat('2026-12-23', x)))).toEqual([false, false, false, false]);
    expect(saatiGeldi({ ...v, acik: false }, saat('2026-12-23', '10:00'))).toBe(false);
  });
  it('gece yarısından sonra biten akşam slotu açık kaldıysa ertesi gün hatırlatılır', async () => {
    gelen = [];
    await db.insert(s.kmRecords).values({ carrierId: c.id, who: 'X', plateKey: 'X', date: '2026-12-22', data: { plate: 'X', startKm: 10, endKm: null, source: 'uygulama' } });
    expect(await hatirlat(db, saat('2026-12-23', '00:20'), send)).toBe(0);
    expect(await hatirlat(db, saat('2026-12-23', '00:35'), send)).toBe(1);
    expect(gelen.map((x) => x.title)).toEqual(['Slotun hâlâ açık']);
  });
  it('izinli pazartesi slot başlatma hatırlatması gitmez', async () => {
    expect(await hatirlat(db, saat('2026-12-28', '19:10'), send)).toBe(0);
    expect(await hatirlat(db, saat('2027-01-11', '19:10'), send)).toBe(1);
  });
  it('pazar günü ve kapalıyken gitmez; geçici hatada yeniden denenir, düşen abonelik silinir', async () => {
    expect(await hatirlat(db, saat('2026-12-20', '19:10'), send)).toBe(0);
    await ayarYaz(db, { ...HATIRLATMA_VARSAYILAN, acik: false });
    expect(await hatirlat(db, saat('2026-12-25', '19:10'), send)).toBe(0);
    await ayarYaz(db, HATIRLATMA_VARSAYILAN);
    expect(await hatirlat(db, saat('2026-12-25', '19:10'), async () => 'hata')).toBe(0);
    expect(await hatirlat(db, saat('2026-12-25', '19:15'), send)).toBe(1);
    expect(await hatirlat(db, saat('2026-12-26', '19:15'), async () => 'yok')).toBe(0);
    expect(await db.select().from(s.pushSubscriptions)).toHaveLength(0);
  });
});

describe('KVKK', () => {
  const firma = { unvan: 'Örnek Lojistik Ltd. Şti.', iletisim: 'kvkk@ornek.com', adres: '' };
  it('firma bilgisi yöneticiden gelir, taşımacının metnine düşer; yarım bilgi kaydedilmez', async () => {
    const { cookie } = await gir(tasimaci('sabah', 7).id);
    const durum = async () => (await call({ url: '/api/kurye/durum' }, cookie)).json<KuryeDurum>().sorumlu;
    expect(await durum()).toBeNull();
    const yaz = (payload: object) => call({ method: 'PUT', url: '/api/km/veri-sorumlusu', payload }, admin);
    expect((await yaz({ ...firma, iletisim: 'yok' })).statusCode).toBe(400);
    expect((await yaz(firma)).statusCode).toBe(200);
    expect(await durum()).toEqual(firma);
    await db.execute(sql`DELETE FROM app_settings WHERE key = 'veriSorumlusu'`);
  });
  it('okuma ve rıza kaydı bir kez yazılır, geri alma ayrı satırdır', async () => {
    const c = tasimaci('sabah', 7);
    const { cookie } = await gir(c.id);
    const onay = (tur: string, izin: boolean, at: string) => call({ method: 'POST', url: '/api/kurye/onay', payload: { tur, izin, surum: '2|X', at } }, cookie);
    for (let i = 0; i < 2; i++) expect((await onay('konum', true, '2026-12-25T10:00:00.000Z')).statusCode).toBe(200);
    await onay('konum', false, '2026-12-25T11:00:00.000Z');
    const rows = (await db.select().from(s.carrierConsents).where(eq(s.carrierConsents.carrierId, c.id))).map((x) => x.granted);
    expect(rows).toEqual([true, false]);
  });
  it('konum 90 gün, kayıt 1 yıl sonra silinir', async () => {
    await db.execute(sql`TRUNCATE km_records CASCADE`);
    const bugun = dateIst(new Date()), yer = { lat: 41, lng: 29, acc: 5 };
    const ekle = (gun: number) => db.insert(s.kmRecords).values({ who: 'X', plateKey: 'X', date: shiftDay(bugun, -gun), data: { plate: 'X', startKm: 1, endKm: null, source: 'uygulama', startPlace: yer } });
    await ekle(89); await ekle(91); await ekle(366);
    await bakim(db);
    const rows = await db.select().from(s.kmRecords).orderBy(s.kmRecords.date);
    expect(rows.map((r) => [r.date, r.data.startPlace, r.data.startKm])).toEqual([[shiftDay(bugun, -91), undefined, 1], [shiftDay(bugun, -89), yer, 1]]);
  });
});

describe('Akşam ekibi geçişi', () => {
  it('eski ekiple kurulmuş panoyu yeni başlangıç verisine getirir, ikinci kez ve elle değişmiş panoda bir şey yapmaz', async () => {
    const gecis = await readFile(new globalThis.URL('../migrations/0006_aksam_ekibi.sql', import.meta.url), 'utf8');
    const aksam = async () => (await db.execute<{ x: string }>(sql`
      SELECT r.name || '|' || c.full_name || '|' || c.plate || '|' || c.color || '|' || coalesce((SELECT string_agg(n.name, ',') FROM assignment_neighborhoods an JOIN neighborhoods n ON n.id = an.neighborhood_id WHERE an.assignment_id = a.id), '') AS x
      FROM assignments a JOIN carriers c ON c.id = a.carrier_id JOIN regions r ON r.id = a.region_id WHERE a.shift = 'aksam' ORDER BY r.position, a.position`)).rows.map((r) => r.x);
    const yeni = await aksam();
    // Eski ekip: gidenler geri gelir, yer değiştirenler eski bölgesine döner
    await db.execute(sql.raw(`
      DELETE FROM carriers WHERE plate IN ('06 CMD 556', '34 ETH 604', '34 GAD 071');
      DELETE FROM assignments a USING carriers c, regions r WHERE c.id = a.carrier_id AND r.id = a.region_id AND c.plate = '35 CSZ 699' AND r.name = 'Maltepe Bölgesi';
      DELETE FROM assignment_neighborhoods an USING assignments a, carriers c WHERE a.id = an.assignment_id AND c.id = a.carrier_id AND c.plate = '34 KOE 626';
      UPDATE assignments a SET region_id = r.id FROM carriers c, regions r WHERE c.id = a.carrier_id AND (c.plate, r.name) IN (('35 CSZ 699','Ümraniye Bölgesi'), ('34 DNZ 494','Kartal Bölgesi'), ('34 SV 4062','Kadıköy Bölgesi'), ('34 KOE 626','Sancaktepe Bölgesi'));
      WITH y AS (INSERT INTO carriers (full_name, plate, color) VALUES ('İsa İnan','34 BRE 565','#562898'), ('Ali Kaya','34 GLN 952','#00a862') RETURNING id, plate)
      INSERT INTO assignments (carrier_id, region_id, shift) SELECT y.id, r.id, 'aksam' FROM y JOIN regions r ON r.name = CASE y.plate WHEN '34 BRE 565' THEN 'Üsküdar Bölgesi' ELSE 'Kadıköy Bölgesi' END;`));
    expect((await aksam()).sort()).not.toEqual([...yeni].sort());
    await db.execute(sql.raw(gecis));
    expect((await aksam()).sort()).toEqual([...yeni].sort());
    await db.execute(sql.raw(gecis));
    expect((await aksam()).sort()).toEqual([...yeni].sort());
  });
});
