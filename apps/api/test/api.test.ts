import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Board } from '@tms/shared';
import { createDb } from '../src/db/client.js';
import { migrate } from '../src/db/migrate.js';
import { resetAll, seedBoard, seedGeo } from '../src/db/seed.js';
import { buildApp } from '../src/app.js';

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
  app = await buildApp(c.db);
});
afterAll(async () => { await app?.close(); await pool?.end(); });

const board = async () => (await app.inject('/api/board')).json<Board>();

describe('referans veri', () => {
  it('12 ilçe ve doğrulanmış mahalle sayıları', async () => {
    const d = (await app.inject('/api/districts')).json<{ name: string; neighborhoodCount: number }[]>();
    expect(d).toHaveLength(12);
    const counts = Object.fromEntries(d.map((x) => [x.name, x.neighborhoodCount]));
    expect(counts).toMatchObject({ Beykoz: 45, Üsküdar: 33, Kadıköy: 21, Ümraniye: 37, Ataşehir: 17, Çekmeköy: 21, Sancaktepe: 19, Sultanbeyli: 15, Maltepe: 18, Kartal: 20, Pendik: 36, Tuzla: 17 });
    expect(d.reduce((a, x) => a + x.neighborhoodCount, 0)).toBe(299);
  });
  it('cadde listesi sayfalı ve filtreli', async () => {
    const r = (await app.inject('/api/roads?kind=cadde&districtId=3&pageSize=10')).json<{ items: { districtName: string; type: string }[]; total: number }>();
    expect(r.items).toHaveLength(10);
    expect(r.total).toBeGreaterThan(10);
    expect(r.items.every((x) => x.districtName === 'Kadıköy' && ['bulvar', 'cadde'].includes(x.type))).toBe(true);
  });
  it('ilçeler arası komşu mahalleler', async () => {
    const a = (await app.inject('/api/adjacency')).json<unknown[]>();
    expect(a.length).toBe(161);
  });
  it('harita katmanları', async () => {
    const fc = (await app.inject('/api/geo/neighborhoods')).json<{ features: unknown[] }>();
    expect(fc.features.length).toBe(299);
    expect((await app.inject('/api/geo/layers/water')).statusCode).toBe(200);
    expect((await app.inject('/api/geo/layers/yok')).statusCode).toBe(404);
  });
});

describe('pano', () => {
  it('başlangıç panosu: 14 bölge, 21 sabah + 20 akşam', async () => {
    const b = await board();
    expect(b.regions).toHaveLength(14);
    expect(b.assignments.filter((a) => a.shift === 'sabah')).toHaveLength(21);
    expect(b.assignments.filter((a) => a.shift === 'aksam')).toHaveLength(20);
  });

  it('kart başka bölgeye taşınır ve sıralar yeniden yazılır', async () => {
    const b = await board();
    const a = b.assignments.find((x) => x.shift === 'sabah')!;
    const target = b.regions.find((r) => r.id !== a.regionId)!;
    const res = await app.inject({ method: 'PATCH', url: `/api/assignments/${a.id}`, payload: { regionId: target.id, position: 0 } });
    expect(res.statusCode).toBe(200);
    const after = await board();
    const col = after.assignments.filter((x) => x.regionId === target.id && x.shift === 'sabah').sort((p, q) => p.position - q.position);
    expect(col[0]!.id).toBe(a.id);
    expect(col.map((x) => x.position)).toEqual(col.map((_, i) => i));
  });

  it('bir mahalle aynı vardiyada tek taşımacıya ait olur', async () => {
    const b = await board();
    const [x, y] = b.assignments.filter((a) => a.shift === 'aksam');
    await app.inject({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [10, 11], assignmentId: x!.id } });
    await app.inject({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [11], assignmentId: y!.id } });
    const after = await board();
    expect(after.assignments.find((a) => a.id === x!.id)!.neighborhoodIds).toEqual([10]);
    expect(after.assignments.find((a) => a.id === y!.id)!.neighborhoodIds).toEqual([11]);
  });

  it('yanlış vardiyaya mahalle atanamaz', async () => {
    const b = await board();
    const s = b.assignments.find((a) => a.shift === 'sabah')!;
    const res = await app.inject({ method: 'POST', url: '/api/neighborhoods/assign', payload: { shift: 'aksam', neighborhoodIds: [12], assignmentId: s.id } });
    expect(res.statusCode).toBe(400);
  });

  it('dolu bölge silinemez, boş bölge silinir', async () => {
    const b = await board();
    const full = b.regions.find((r) => b.assignments.some((a) => a.regionId === r.id))!;
    expect((await app.inject({ method: 'DELETE', url: `/api/regions/${full.id}` })).statusCode).toBe(409);
    const created = (await app.inject({ method: 'POST', url: '/api/regions', payload: { name: 'Deneme', color: '#123456' } })).json<{ id: number }>();
    expect((await app.inject({ method: 'DELETE', url: `/api/regions/${created.id}` })).statusCode).toBe(204);
  });

  it('taşımacı bölge ve vardiya ile eklenir, aynı vardiyaya ikinci kez eklenemez', async () => {
    const b = await board();
    const r = b.regions[0]!;
    const c = (await app.inject({ method: 'POST', url: '/api/carriers', payload: { fullName: 'Test Kişi', plate: '34 TST 1', color: '#ff6000', regionId: r.id, shift: 'sabah' } })).json<{ id: number }>();
    const dup = await app.inject({ method: 'POST', url: '/api/assignments', payload: { carrierId: c.id, regionId: b.regions[1]!.id, shift: 'sabah' } });
    expect(dup.statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/api/carriers', payload: { fullName: 'x', color: 'mor' } })).statusCode).toBe(400);
  });

  it('CSV dışa aktarma', async () => {
    const res = await app.inject('/api/export.csv?shift=sabah');
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body.split('\r\n')).toHaveLength(300);
  });

  it('etkinlik kaydı tutulur', async () => {
    const log = (await app.inject('/api/activity?limit=5')).json<{ summary: string }[]>();
    expect(log.length).toBeGreaterThan(0);
  });
});
