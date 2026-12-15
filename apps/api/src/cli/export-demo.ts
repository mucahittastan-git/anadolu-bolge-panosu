/** Gösterim sürümü için API yanıtlarını statik JSON olarak dışa aktarır: pnpm --filter @tms/api export:demo <hedef-klasör> */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { createDb, schema as s } from '../db/client.js';
import { buildApp } from '../app.js';
import { createSession, hashPassword } from '../lib/auth.js';

const out = path.resolve(process.argv[2] ?? '../web/demo-public/demo');
await mkdir(out, { recursive: true });
const { db, pool } = createDb();
const [u] = await db.insert(s.users).values({ username: `demo-export-${Date.now()}`, displayName: 'Dışa aktarma', role: 'viewer', passwordHash: await hashPassword(String(Math.random())) }).returning();
const { token } = await createSession(db, u!.id);
const app = await buildApp(db);
const get = async (url: string) => {
  const r = await app.inject({ url, headers: { cookie: `tms_oturum=${token}` } });
  if (r.statusCode !== 200) throw new Error(`${url}: ${r.statusCode}`);
  return r.body;
};
const files: Record<string, string> = {
  districts: '/api/districts', neighborhoods: '/api/neighborhoods', adjacency: '/api/adjacency', board: '/api/board',
  'geo-districts': '/api/geo/districts', 'geo-neighborhoods': '/api/geo/neighborhoods',
  'layer-context': '/api/geo/layers/context', 'layer-roads': '/api/geo/layers/roads', 'layer-water': '/api/geo/layers/water',
};
for (const [name, url] of Object.entries(files)) await writeFile(path.join(out, name + '.json'), await get(url));
const roads = (await db.execute(sql`SELECT id, district_id, name, type, length_m, neighborhood_ids FROM roads ORDER BY id`)).rows as Record<string, unknown>[];
await writeFile(path.join(out, 'roads.json'), JSON.stringify(roads.map((r) => [r.id, r.district_id, r.name, r.type, r.length_m, r.neighborhood_ids])));
const adj = (await db.execute(sql`SELECT a_id, b_id, shared_m FROM neighborhood_adjacency`)).rows as Record<string, number>[];
await writeFile(path.join(out, 'adjacency-all.json'), JSON.stringify(adj.map((r) => [r.a_id, r.b_id, r.shared_m])));
await db.delete(s.users).where(sql`${s.users.id} = ${u!.id}`);
await app.close(); await pool.end();
console.log('Gösterim verisi yazıldı:', out);
