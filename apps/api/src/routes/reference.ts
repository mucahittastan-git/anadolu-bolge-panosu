import type { FastifyPluginAsync } from 'fastify';
import { sql } from 'drizzle-orm';
import { listQuery, type Adjacency, type District, type Neighborhood, type Page, type Road } from '@tms/shared';
import { notFound } from '../lib/errors.js';

const CACHE = 'public, max-age=300';

export const referenceRoutes: FastifyPluginAsync = async (app) => {
  const q = <T>(query: ReturnType<typeof sql>) => app.db.execute(query).then((r) => r.rows as T[]);

  // Coğrafi veri çalışırken değişmez; her istekte veritabanından çekmek ücretsiz planın aktarım sınırını boşa harcar
  const bellek = new Map<string, Promise<unknown>>();
  const sabit = <T>(key: string, oku: () => Promise<T>): Promise<T> => {
    if (!bellek.has(key)) bellek.set(key, oku().catch((e) => { bellek.delete(key); throw e; }));
    return bellek.get(key) as Promise<T>;
  };

  app.get('/districts', async (): Promise<District[]> => sabit('districts', () => q<District>(sql`
    SELECT d.id, d.name, d.color, d.label_lat AS "labelLat", d.label_lon AS "labelLon",
      count(n.id)::int AS "neighborhoodCount",
      coalesce(sum(n.street_count),0)::int AS "streetCount",
      coalesce(sum(n.avenue_count),0)::int AS "avenueCount",
      round(coalesce(sum(n.road_km),0)::numeric,1)::float AS "roadKm",
      round(coalesce(sum(n.area_km2),0)::numeric,1)::float AS "areaKm2"
    FROM districts d LEFT JOIN neighborhoods n ON n.district_id = d.id
    GROUP BY d.id ORDER BY d.id`)));

  app.get('/neighborhoods', async (): Promise<Neighborhood[]> => sabit('neighborhoods', () => q<Neighborhood>(sql`
    SELECT n.id, n.district_id AS "districtId", d.name AS "districtName", n.name,
      n.street_count AS "streetCount", n.avenue_count AS "avenueCount", n.road_km AS "roadKm",
      n.area_km2 AS "areaKm2", n.lat, n.lon
    FROM neighborhoods n JOIN districts d ON d.id = n.district_id
    ORDER BY d.id, n.name`)));

  app.get<{ Params: { id: string } }>('/neighborhoods/:id', async (req) => {
    const id = Number(req.params.id);
    const [nb] = await q<Neighborhood>(sql`
      SELECT n.id, n.district_id AS "districtId", d.name AS "districtName", n.name,
        n.street_count AS "streetCount", n.avenue_count AS "avenueCount", n.road_km AS "roadKm",
        n.area_km2 AS "areaKm2", n.lat, n.lon
      FROM neighborhoods n JOIN districts d ON d.id = n.district_id WHERE n.id = ${id}`);
    if (!nb) throw notFound('Mahalle');
    const roads = await q<{ id: number; name: string; type: string; lengthM: number }>(sql`
      SELECT id, name, type, length_m AS "lengthM" FROM roads WHERE ${id} = ANY(neighborhood_ids)
      ORDER BY CASE type WHEN 'bulvar' THEN 0 WHEN 'cadde' THEN 1 ELSE 2 END, name`);
    const neighbors = await q<{ id: number; name: string; districtName: string; sharedM: number }>(sql`
      SELECT n.id, n.name, d.name AS "districtName", a.shared_m AS "sharedM"
      FROM neighborhood_adjacency a
      JOIN neighborhoods n ON n.id = CASE WHEN a.a_id = ${id} THEN a.b_id ELSE a.a_id END
      JOIN districts d ON d.id = n.district_id
      WHERE a.a_id = ${id} OR a.b_id = ${id} ORDER BY a.shared_m DESC`);
    return { ...nb, roads, neighbors };
  });

  app.get('/roads', async (req): Promise<Page<Road>> => {
    const p = listQuery.parse(req.query);
    const types = p.type ? [p.type] : p.kind === 'cadde' ? ['bulvar', 'cadde'] : p.kind === 'sokak' ? ['sokak', 'yol'] : ['bulvar', 'cadde', 'sokak', 'yol'];
    const where = sql.join([
      sql`r.type IN ${types}`,
      p.q ? sql`r.name ILIKE ${'%' + p.q + '%'}` : undefined,
      p.districtId ? sql`r.district_id = ${p.districtId}` : undefined,
      p.neighborhoodId ? sql`${p.neighborhoodId} = ANY(r.neighborhood_ids)` : undefined,
    ].filter(Boolean) as ReturnType<typeof sql>[], sql` AND `);
    const order = p.sort === 'length' ? sql`r.length_m DESC` : p.sort === 'district' ? sql`r.district_id, r.name` : sql`r.name, r.district_id`;
    const [{ total }] = (await q<{ total: number }>(sql`SELECT count(*)::int AS total FROM roads r WHERE ${where}`)) as [{ total: number }];
    const items = await q<Road>(sql`
      SELECT r.id, r.district_id AS "districtId", d.name AS "districtName", r.name, r.type, r.length_m AS "lengthM",
        coalesce((SELECT json_agg(json_build_object('id', n.id, 'name', n.name) ORDER BY n.name)
          FROM neighborhoods n WHERE n.id = ANY(r.neighborhood_ids)), '[]') AS neighborhoods
      FROM roads r JOIN districts d ON d.id = r.district_id
      WHERE ${where} ORDER BY ${order}
      LIMIT ${p.pageSize} OFFSET ${(p.page - 1) * p.pageSize}`);
    return { items, total, page: p.page, pageSize: p.pageSize };
  });

  app.get('/adjacency', async (): Promise<Adjacency[]> => sabit('adjacency', () => q<Adjacency>(sql`
    SELECT json_build_object('id', na.id, 'name', na.name, 'districtName', da.name) AS a,
           json_build_object('id', nb.id, 'name', nb.name, 'districtName', db.name) AS b,
           x.shared_m AS "sharedM"
    FROM neighborhood_adjacency x
    JOIN neighborhoods na ON na.id = x.a_id JOIN districts da ON da.id = na.district_id
    JOIN neighborhoods nb ON nb.id = x.b_id JOIN districts db ON db.id = nb.district_id
    WHERE na.district_id <> nb.district_id
    ORDER BY x.shared_m DESC`)));

  /* ---- Harita katmanları (GeoJSON) ---- */
  app.get('/geo/districts', async (_req, reply) => {
    reply.header('cache-control', CACHE);
    const [row] = await sabit('geo-ilce', () => q<{ fc: unknown }>(sql`
      SELECT json_build_object('type','FeatureCollection','features', json_agg(json_build_object(
        'type','Feature','id', id,'geometry', geom,
        'properties', json_build_object('id', id, 'name', name, 'color', color, 'labelLat', label_lat, 'labelLon', label_lon)) ORDER BY id)) AS fc
      FROM districts`));
    return row!.fc;
  });

  app.get('/geo/neighborhoods', async (_req, reply) => {
    reply.header('cache-control', CACHE);
    const [row] = await sabit('geo-mahalle', () => q<{ fc: unknown }>(sql`
      SELECT json_build_object('type','FeatureCollection','features', json_agg(json_build_object(
        'type','Feature','id', n.id,'geometry', n.geom,
        'properties', json_build_object('id', n.id, 'name', n.name, 'districtId', n.district_id, 'districtName', d.name,
          'lat', n.lat, 'lon', n.lon)))) AS fc
      FROM neighborhoods n JOIN districts d ON d.id = n.district_id WHERE n.geom IS NOT NULL`));
    return row!.fc;
  });

  app.get<{ Params: { name: string } }>('/geo/layers/:name', async (req, reply) => {
    // Bilinmeyen ad belleğe alınmaz
    const [row] = await sabit(`katman-${req.params.name}`, async () => {
      const rows = await q<{ geojson: unknown }>(sql`SELECT geojson FROM map_layers WHERE name = ${req.params.name}`);
      if (!rows.length) throw notFound('Katman');
      return rows as [{ geojson: unknown }];
    });
    reply.header('cache-control', CACHE);
    return row.geojson;
  });
};
