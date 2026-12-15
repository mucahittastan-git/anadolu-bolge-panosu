import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { createDb, schema as s, type Db } from './client.js';
import { migrate } from './migrate.js';

const SEED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed');
const read = async <T>(f: string): Promise<T> => JSON.parse(await readFile(path.join(SEED, f), 'utf8')) as T;

export const DISTRICTS = ['Beykoz', 'Üsküdar', 'Kadıköy', 'Ümraniye', 'Ataşehir', 'Çekmeköy', 'Sancaktepe', 'Sultanbeyli', 'Maltepe', 'Kartal', 'Pendik', 'Tuzla'];
const COLORS: Record<string, string> = {
  Beykoz: '#58b368', Üsküdar: '#e9b824', Kadıköy: '#f08a4b', Ümraniye: '#8b7fd6', Ataşehir: '#e46fa5', Çekmeköy: '#f27b72',
  Sancaktepe: '#f1a93b', Sultanbeyli: '#a86fd9', Maltepe: '#d4c03a', Kartal: '#e0533d', Pendik: '#35b8b0', Tuzla: '#b89b5e',
};
const ROAD_TYPES = ['bulvar', 'cadde', 'sokak', 'yol'] as const;

type FC = { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Record<string, unknown>; geometry: unknown }[] };
type LegacyCard = { ad: string; renk: string; mah: string[]; plaka?: string; tel?: string };
type LegacyBoard = { bolgeler: { ad: string; renk: string; sabah: LegacyCard[]; aksam: LegacyCard[] }[] };

async function chunked<T>(rows: T[], size: number, fn: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

/** Coğrafi referans verisini (ilçe, mahalle, yol, komşuluk, harita katmanları) yükler. */
export async function seedGeo(db: Db) {
  const ilce = await read<FC>('ilce_sinirlari.geojson');
  const mahGeo = await read<FC>('mahalle_sinirlari.geojson');
  const mah = await read<[string, string, number, number, number, number, number, number][]>('mahalleler.json');
  const yol = await read<[number, string, number, number[], number][]>('yollar.json');
  const kom = await read<Record<string, [string, number][]>>('komsuluk.json');

  await db.transaction(async (tx) => {
    const dId: Record<string, number> = {};
    for (const name of DISTRICTS) {
      const f = ilce.features.find((x) => x.properties.ilce === name);
      if (!f) throw new Error(`İlçe sınırı yok: ${name}`);
      const [row] = await tx.insert(s.districts).values({
        name, color: COLORS[name]!, labelLat: Number(f.properties.lat), labelLon: Number(f.properties.lon), geom: f.geometry,
      }).returning({ id: s.districts.id });
      dId[name] = row!.id;
    }

    const geomOf = new Map(mahGeo.features.map((f) => [`${f.properties.ilce}|${f.properties.mahalle}`, f.geometry]));
    const nbRows = await tx.insert(s.neighborhoods).values(mah.map((r) => ({
      districtId: dId[r[0]]!, name: r[1], streetCount: r[2], avenueCount: r[3], roadKm: r[4], areaKm2: r[5], lat: r[6], lon: r[7],
      geom: geomOf.get(`${r[0]}|${r[1]}`) ?? null,
    }))).returning({ id: s.neighborhoods.id });
    const nbByIdx = nbRows.map((r) => r.id);
    const nbByKey = new Map(mah.map((r, i) => [`${r[0]}|${r[1]}`, nbByIdx[i]!]));

    await chunked(yol, 2000, (part) => tx.insert(s.roads).values(part.map((r) => ({
      districtId: dId[DISTRICTS[r[0]]!]!, name: r[1], type: ROAD_TYPES[r[2]]!, lengthM: Math.round(r[4]),
      neighborhoodIds: r[3].map((i) => nbByIdx[i]!).filter(Boolean),
    }))));

    const pairs = new Map<string, { aId: number; bId: number; sharedM: number }>();
    for (const [k, list] of Object.entries(kom)) {
      for (const [o, m] of list) {
        const x = nbByKey.get(k), y = nbByKey.get(o);
        if (!x || !y) continue;
        const [aId, bId] = x < y ? [x, y] : [y, x];
        pairs.set(`${aId}-${bId}`, { aId, bId, sharedM: Math.round(m) });
      }
    }
    if (pairs.size) await tx.insert(s.adjacency).values([...pairs.values()]);

    for (const [name, file] of [['context', 'komsu_ilceler.geojson'], ['roads', 'yollar_ana.geojson'], ['water', 'su.geojson']] as const) {
      await tx.insert(s.mapLayers).values({ name, geojson: await read<FC>(file) });
    }
  });
}

/** Başlangıç panosunu (bölgeler, taşımacılar, görevler, mahalle atamaları) yükler. */
export async function seedBoard(db: Db, file = 'pano_baslangic.json') {
  const board = await read<LegacyBoard>(file);
  await db.transaction(async (tx) => {
    const nb = await tx.select({ id: s.neighborhoods.id, name: s.neighborhoods.name, d: s.districts.name })
      .from(s.neighborhoods).innerJoin(s.districts, sql`${s.districts.id} = ${s.neighborhoods.districtId}`);
    const nbByKey = new Map(nb.map((r) => [`${r.d}|${r.name}`, r.id]));
    const carrierByKey = new Map<string, number>();

    for (const [ri, b] of board.bolgeler.entries()) {
      const [region] = await tx.insert(s.regions).values({ name: b.ad, color: b.renk, position: ri }).returning({ id: s.regions.id });
      for (const shift of ['sabah', 'aksam'] as const) {
        for (const [pi, c] of b[shift].entries()) {
          const key = `${c.ad}|${c.plaka ?? ''}`;
          let carrierId = carrierByKey.get(key);
          if (!carrierId) {
            const [row] = await tx.insert(s.carriers).values({ fullName: c.ad, plate: c.plaka ?? null, phone: c.tel ?? null, color: c.renk })
              .returning({ id: s.carriers.id });
            carrierId = row!.id;
            carrierByKey.set(key, carrierId);
          }
          const [a] = await tx.insert(s.assignments).values({ carrierId, regionId: region!.id, shift, position: pi }).returning({ id: s.assignments.id });
          const ids = c.mah.map((k) => nbByKey.get(k)).filter((x): x is number => !!x);
          if (ids.length) await tx.insert(s.assignmentNeighborhoods).values(ids.map((neighborhoodId) => ({ assignmentId: a!.id, neighborhoodId, shift })))
            .onConflictDoNothing();
        }
      }
    }
  });
}

export async function resetAll(db: Db) {
  await db.execute(sql`TRUNCATE activity_log, assignment_neighborhoods, assignments, carriers, regions, map_layers,
    neighborhood_adjacency, roads, neighborhoods, districts RESTART IDENTITY CASCADE`);
}

async function main() {
  await migrate();
  const { db, pool } = createDb();
  const reset = process.argv.includes('--reset');
  if (reset) await resetAll(db);
  const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM districts`)).rows as [{ n: number }];
  if (n > 0 && !reset) {
    console.log('Veri zaten yüklü. Baştan yüklemek için: pnpm db:seed --reset');
  } else {
    await seedGeo(db);
    await seedBoard(db);
    console.log('Veri yüklendi.');
  }
  await pool.end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
