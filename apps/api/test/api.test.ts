import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { Board } from '@tms/shared';
import { createDb } from '../src/db/client.js';
import { migrate } from '../src/db/migrate.js';
import { resetAll, seedBoard, seedGeo } from '../src/db/seed.js';
import { buildApp } from '../src/app.js';
import { sql } from 'drizzle-orm';
import { ensureAdmin } from '../src/lib/auth.js';

const URL = process.env.TEST_DATABASE_URL ?? 'postgres://tms:tms@localhost:5432/tms_test';
let app: FastifyInstance;
let pool: { end(): Promise<void> };

beforeAll(async () => {
  await migrate(URL, () => {});
  const c = createDb(URL);
  pool = c.pool;
  await resetAll(c.db);
  await seedGeo(c.db);
  await seedBoard(c.db);
  await c.db.execute(sql`TRUNCATE users RESTART IDENTITY CASCADE`);
  await ensureAdmin(c.db, 'yonetici', 'gizli-sifre-123', () => {});
  app = await buildApp(c.db);
  cookie = await login('yonetici', 'gizli-sifre-123');
});

let cookie = '';
async function login(username: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
  expect(res.statusCode).toBe(200);
  const c = (res.cookies as { name: string; value: string }[]).find((x) => x.name === 'tms_oturum')!;
  return `${c.name}=${c.value}`;
}
/** Oturum çerezini ekleyerek istek yapar */
const call = (o: string | InjectOptions, as = cookie) => app.inject(typeof o === 'string' ? { url: o, headers: { cookie: as } } : { ...o, headers: { cookie: as } });
afterAll(async () => { await app?.close(); await pool?.end(); });

const board = async () => (await call('/api/board')).json<Board>();

describe('referans veri', () => {
  it('12 ilçe ve doğrulanmış mahalle sayıları', async () => {
    const d = (await call('/api/districts')).json<{ name: string; neighborhoodCount: number }[]>();
    expect(d).toHaveLength(12);
    const counts = Object.fromEntries(d.map((x) => [x.name, x.neighborhoodCount]));
    expect(counts).toMatchObject({ Beykoz: 45, Üsküdar: 33, Kadıköy: 21, Ümraniye: 37, Ataşehir: 17, Çekmeköy: 21, Sancaktepe: 19, Sultanbeyli: 15, Maltepe: 18, Kartal: 20, Pendik: 36, Tuzla: 17 });
    expect(d.reduce((a, x) => a + x.neighborhoodCount, 0)).toBe(299);
  });
  it('cadde listesi sayfalı ve filtreli', async () => {
    const r = (await call('/api/roads?kind=cadde&districtId=3&pageSize=10')).json<{ items: { districtName: string; type: string }[]; total: number }>();
    expect(r.items).toHaveLength(10);
    expect(r.total).toBeGreaterThan(10);
    expect(r.items.every((x) => x.districtName === 'Kadıköy' && ['bulvar', 'cadde'].includes(x.type))).toBe(true);
  });
  it('ilçeler arası komşu mahalleler', async () => {
    const a = (await call('/api/adjacency')).json<unknown[]>();
    expect(a.length).toBe(161);
  });
  it('harita katmanları', async () => {
    const fc = (await call('/api/geo/neighborhoods')).json<{ features: unknown[] }>();
    expect(fc.features.length).toBe(299);
    expect((await call('/api/geo/layers/water')).statusCode).toBe(200);
    expect((await call('/api/geo/layers/yok')).statusCode).toBe(404);
  });
});

describe('pano', () => {
  it('başlangıç panosu: 13 bölge, 22 sabah + 21 akşam (Alirıza iki bölgede)', async () => {
    const b = await board();
    expect(b.regions).toHaveLength(13);
    expect(b.assignments.filter((a) => a.shift === 'sabah')).toHaveLength(22);
    expect(b.assignments.filter((a) => a.shift === 'aksam')).toHaveLength(22);
    const iki = b.carriers.find((c) => c.fullName === 'Alirıza Canyürek')!;
    const yer = b.assignments.filter((a) => a.carrierId === iki.id);
    expect(yer.map((a) => b.regions.find((r) => r.id === a.regionId)!.name).sort()).toEqual(['Kadıköy Bölgesi', 'Maltepe Bölgesi']);
    // aynı bölgede iki kez yer alamaz
    const res = await call({ method: 'PATCH', url: `/api/assignments/${yer[0]!.id}`, payload: { regionId: yer[1]!.regionId, position: 0 } });
    expect(res.statusCode).toBe(409);
  });

  it('kart başka bölgeye taşınır ve sıralar yeniden yazılır', async () => {
    const b = await board();
    const a = b.assignments.find((x) => x.shift === 'sabah')!;
    const target = b.regions.find((r) => r.id !== a.regionId)!;
    const res = await call({ method: 'PATCH', url: `/api/assignments/${a.id}`, payload: { regionId: target.id, position: 0 } });
    expect(res.statusCode).toBe(200);
    const after = await board();
    const col = after.assignments.filter((x) => x.regionId === target.id && x.shift === 'sabah').sort((p, q) => p.position - q.position);
    expect(col[0]!.id).toBe(a.id);
    expect(col.map((x) => x.position)).toEqual(col.map((_, i) => i));
  });

  it('bir mahalle aynı vardiyada tek taşımacıya ait olur', async () => {
    const b = await board();
    const [x, y] = b.assignments.filter((a) => a.shift === 'aksam');
    await call({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [10, 11], assignmentId: x!.id } });
    await call({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [11], assignmentId: y!.id } });
    const after = await board();
    expect(after.assignments.find((a) => a.id === x!.id)!.neighborhoodIds).toEqual([10]);
    expect(after.assignments.find((a) => a.id === y!.id)!.neighborhoodIds).toEqual([11]);
  });

  it('yanlış vardiyaya mahalle atanamaz', async () => {
    const b = await board();
    const s = b.assignments.find((a) => a.shift === 'sabah')!;
    const res = await call({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [12], assignmentId: s.id } });
    expect(res.statusCode).toBe(400);
  });

  it('dolu bölge silinemez, boş bölge silinir', async () => {
    const b = await board();
    const full = b.regions.find((r) => b.assignments.some((a) => a.regionId === r.id))!;
    expect((await call({ method: 'DELETE', url: `/api/regions/${full.id}` })).statusCode).toBe(409);
    const created = (await call({ method: 'POST', url: '/api/regions', payload: { name: 'Deneme', color: '#123456' } })).json<{ id: number }>();
    expect((await call({ method: 'DELETE', url: `/api/regions/${created.id}` })).statusCode).toBe(204);
  });

  it('taşımacı bölge ve vardiya ile eklenir, aynı vardiyaya ikinci kez eklenemez', async () => {
    const b = await board();
    const r = b.regions[0]!;
    const c = (await call({ method: 'POST', url: '/api/carriers', payload: { fullName: 'Test Kişi', plate: '34 TST 1', color: '#ff6000', regionId: r.id, shift: 'sabah' } })).json<{ id: number }>();
    const dup = await call({ method: 'POST', url: '/api/assignments', payload: { carrierId: c.id, regionId: b.regions[1]!.id, shift: 'sabah' } });
    expect(dup.statusCode).toBe(409);
    expect((await call({ method: 'POST', url: '/api/carriers', payload: { fullName: 'x', color: 'mor' } })).statusCode).toBe(400);
  });

  it('mükerrer plaka, telefon, ad ve bölge kaydedilmez; uyarıda araç sahibi yazar', async () => {
    const post = (payload: Record<string, unknown>) => call({ method: 'POST', url: '/api/carriers', payload: { color: '#ff6000', ...payload } });
    const b = await board();
    const owner = b.carriers.find((c) => c.plate)!;
    const place = b.assignments.find((a) => a.carrierId === owner.id)!;
    const regionName = b.regions.find((r) => r.id === place.regionId)!.name;

    const plate = await post({ fullName: 'Başka Kişi', plate: owner.plate!.replace(/ /g, '').toLowerCase() });
    expect(plate.statusCode).toBe(409);
    expect(plate.json<{ error: string }>().error).toContain(`Bu plaka zaten sistemde kayıtlı. Araç sahibi: ${owner.fullName}`);
    expect(plate.json<{ error: string }>().error).toContain(regionName);
    expect((await post({ fullName: `  ${owner.fullName.toLocaleLowerCase('tr')} ` })).statusCode).toBe(409);

    const first = await post({ fullName: 'Telefonlu Kişi', plate: '34zzz987', phone: '0532 111 22 33' });
    expect(first.json<{ plate: string }>().plate).toBe('34 ZZZ 987');
    expect((await post({ fullName: 'Öbür Kişi', phone: '+90 (532) 111-22-33' })).statusCode).toBe(409);

    const id = first.json<{ id: number }>().id;
    const patch = (payload: Record<string, unknown>) => call({ method: 'PATCH', url: `/api/carriers/${id}`, payload });
    expect((await patch({ plate: owner.plate })).statusCode).toBe(409);
    expect((await patch({ plate: '34 ZZZ 987', color: '#123456' })).statusCode).toBe(200);
    expect((await call({ method: 'POST', url: '/api/regions', payload: { name: b.regions[0]!.name.toLocaleUpperCase('tr'), color: '#123456' } })).statusCode).toBe(409);
    expect((await board()).carriers).toHaveLength(b.carriers.length + 1);
  });

  it('aynı anda gelen iki istekten yalnızca biri plakayı kaydeder', async () => {
    const res = await Promise.all(['Yarış Bir', 'Yarış İki'].map((fullName) =>
      call({ method: 'POST', url: '/api/carriers', payload: { fullName, plate: '34 YRS 01', color: '#ff6000' } })));
    expect(res.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  it('CSV dışa aktarma', async () => {
    const res = await call('/api/export.csv?shift=sabah');
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body.split('\r\n')).toHaveLength(300);
  });

  it('etkinlik kaydı tutulur', async () => {
    const log = (await call('/api/activity?limit=5')).json<{ summary: string }[]>();
    expect(log.length).toBeGreaterThan(0);
  });
});

describe('kimlik ve yetki', () => {
  it('oturumsuz istek 401 alır', async () => {
    expect((await app.inject('/api/board')).statusCode).toBe(401);
    expect((await app.inject('/api/health')).statusCode).toBe(200);
  });
  it('hatalı şifre reddedilir', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'yonetici', password: 'yanlis' } });
    expect(r.statusCode).toBe(401);
  });
  it('görüntüleyici okuyabilir ama değiştiremez, kullanıcıları göremez', async () => {
    const r = await call({ method: 'POST', url: '/api/users', payload: { username: 'izleyici', displayName: 'İzleyici', password: 'sifre-12345', role: 'viewer' } });
    expect(r.statusCode).toBe(201);
    const v = await login('izleyici', 'sifre-12345');
    expect((await call('/api/board', v)).statusCode).toBe(200);
    expect((await call({ method: 'POST', url: '/api/regions', payload: { name: 'X', color: '#123456' } }, v)).statusCode).toBe(403);
    expect((await call('/api/users', v)).statusCode).toBe(403);
  });
  it('etkinlik kaydında işlemi yapan kişi görünür', async () => {
    await call({ method: 'POST', url: '/api/regions', payload: { name: 'Kim yaptı', color: '#123456' } });
    const log = (await call('/api/activity?limit=1')).json<{ userName: string }[]>();
    expect(log[0]!.userName).toBe('Yönetici');
  });
  it('çıkış yapınca oturum geçersiz olur', async () => {
    const c2 = await login('yonetici', 'gizli-sifre-123');
    await call({ method: 'POST', url: '/api/auth/logout' }, c2);
    expect((await call('/api/auth/me', c2)).statusCode).toBe(401);
  });
});
