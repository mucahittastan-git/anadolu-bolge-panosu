import type { FastifyPluginAsync } from 'fastify';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  assignmentCreate, assignmentMove, carrierInput, findCarrierConflicts, findMoveConflict, findRegionConflict, findShiftConflict, formatPlate,
  neighborhoodAssign, regionInput, SHIFT_LABEL,
  type Assignment, type Board, type Shift,
} from '@tms/shared';
import { schema as s, type Db, type Tx } from '../db/client.js';
import { badRequest, conflict, HttpError, notFound } from '../lib/errors.js';
import { currentUser } from '../lib/context.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

async function log(tx: Tx, action: string, summary: string, payload?: unknown) {
  await tx.insert(s.activityLog).values({ action, summary, payload: payload ?? null, userName: currentUser()?.displayName ?? null });
}

/** Bir bölge+vardiya sütunundaki kartların sırasını 0..n olarak yeniden yazar. */
async function renumber(tx: Tx, regionId: number, shift: Shift, orderedIds?: number[]) {
  const ids = orderedIds ?? (await tx.select({ id: s.assignments.id }).from(s.assignments)
    .where(and(eq(s.assignments.regionId, regionId), eq(s.assignments.shift, shift)))
    .orderBy(asc(s.assignments.position), asc(s.assignments.id))).map((r) => r.id);
  for (const [i, id] of ids.entries()) await tx.update(s.assignments).set({ position: i }).where(eq(s.assignments.id, id));
}

export async function readBoard(db: Db | Tx): Promise<Board> {
  const regions = await db.select({ id: s.regions.id, name: s.regions.name, color: s.regions.color, position: s.regions.position })
    .from(s.regions).orderBy(asc(s.regions.position), asc(s.regions.id));
  const carriers = await db.select({ id: s.carriers.id, fullName: s.carriers.fullName, plate: s.carriers.plate, phone: s.carriers.phone, color: s.carriers.color, active: s.carriers.active })
    .from(s.carriers).orderBy(asc(s.carriers.fullName));
  const rows = await db.select().from(s.assignments).orderBy(asc(s.assignments.position), asc(s.assignments.id));
  const owned = await db.select({ a: s.assignmentNeighborhoods.assignmentId, n: s.assignmentNeighborhoods.neighborhoodId }).from(s.assignmentNeighborhoods);
  const byA = new Map<number, number[]>();
  for (const o of owned) (byA.get(o.a) ?? byA.set(o.a, []).get(o.a)!).push(o.n);
  const assignments: Assignment[] = rows.map((r) => ({
    id: r.id, carrierId: r.carrierId, regionId: r.regionId, shift: r.shift, position: r.position, neighborhoodIds: byA.get(r.id) ?? [],
  }));
  return { regions, carriers, assignments };
}

/**
 * Mükerrer kayıt denetimi için panoyu kilitleyerek okur. Kilit transaction bitene kadar sürer;
 * aynı anda gelen iki istek aynı plakayı kaydedemez.
 */
async function lockedBoard(tx: Tx) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('tms.mukerrer-denetimi'))`);
  return readBoard(tx);
}

export const boardRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  /** Yazma işlemini transaction içinde çalıştırır, sonra açık panolara duyurur. */
  const write = async <T>(kind: string, fn: (tx: Tx) => Promise<{ result: T; summary: string }>) => {
    const { result, summary } = await db.transaction(fn);
    app.bus.emitChange(kind, summary);
    return result;
  };

  app.get('/board', () => readBoard(db));

  /* ---------- Bölgeler ---------- */
  app.post('/regions', async (req, reply) => {
    const body = regionInput.parse(req.body);
    const row = await write('region', async (tx) => {
      const dup = findRegionConflict(await lockedBoard(tx), body.name);
      if (dup) throw conflict(dup);
      const [{ max }] = (await tx.execute<{ max: number }>(sql`SELECT coalesce(max(position), -1)::int AS max FROM regions`)).rows as [{ max: number }];
      const [r] = await tx.insert(s.regions).values({ ...body, position: max + 1 }).returning();
      await log(tx, 'region.create', `"${body.name}" bölgesi eklendi`, r);
      return { result: r!, summary: `"${body.name}" bölgesi eklendi` };
    });
    return reply.status(201).send(row);
  });

  app.patch('/regions/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const body = regionInput.partial().parse(req.body);
    return write('region', async (tx) => {
      const dup = findRegionConflict(await lockedBoard(tx), body.name, id);
      if (dup) throw conflict(dup);
      const [r] = await tx.update(s.regions).set(body).where(eq(s.regions.id, id)).returning();
      if (!r) throw notFound('Bölge');
      await log(tx, 'region.update', `"${r.name}" bölgesi güncellendi`, body);
      return { result: r, summary: `"${r.name}" bölgesi güncellendi` };
    });
  });

  app.delete('/regions/:id', async (req, reply) => {
    const { id } = idParam.parse(req.params);
    await write('region', async (tx) => {
      const [r] = await tx.select().from(s.regions).where(eq(s.regions.id, id));
      if (!r) throw notFound('Bölge');
      const [{ n }] = (await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM assignments WHERE region_id = ${id}`)).rows as [{ n: number }];
      if (n > 0) throw new HttpError(409, 'Bölgede taşımacı var. Önce taşımacıları başka bölgeye taşıyın.');
      await tx.delete(s.regions).where(eq(s.regions.id, id));
      await log(tx, 'region.delete', `"${r.name}" bölgesi silindi`);
      return { result: null, summary: `"${r.name}" bölgesi silindi` };
    });
    return reply.status(204).send();
  });

  app.put('/regions/order', async (req) => {
    const { ids } = z.object({ ids: z.array(z.number().int().positive()).min(1) }).parse(req.body);
    return write('region', async (tx) => {
      for (const [i, id] of ids.entries()) await tx.update(s.regions).set({ position: i }).where(eq(s.regions.id, id));
      return { result: { ok: true }, summary: 'Bölge sırası değişti' };
    });
  });

  /* ---------- Taşımacılar ---------- */
  app.post('/carriers', async (req, reply) => {
    const body = carrierInput.extend({ regionId: z.number().int().positive().optional(), shift: z.enum(['sabah', 'aksam']).optional() }).parse(req.body);
    const { regionId, shift, ...data } = body;
    const row = await write('carrier', async (tx) => {
      const dup = findCarrierConflicts(await lockedBoard(tx), data);
      if (dup.length) throw conflict(dup.map((d) => d.message).join('. '));
      const [c] = await tx.insert(s.carriers).values({ ...data, plate: formatPlate(data.plate), phone: data.phone || null }).returning();
      if (regionId && shift) {
        const [{ max }] = (await tx.execute<{ max: number }>(sql`SELECT coalesce(max(position), -1)::int AS max FROM assignments WHERE region_id = ${regionId} AND shift = ${shift}`)).rows as [{ max: number }];
        await tx.insert(s.assignments).values({ carrierId: c!.id, regionId, shift, position: max + 1 });
      }
      await log(tx, 'carrier.create', `${c!.fullName} eklendi`, c);
      return { result: c!, summary: `${c!.fullName} eklendi` };
    });
    return reply.status(201).send(row);
  });

  app.patch('/carriers/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const body = carrierInput.partial().parse(req.body);
    if (body.plate !== undefined) body.plate = formatPlate(body.plate);
    if (body.phone !== undefined) body.phone = body.phone || null;
    return write('carrier', async (tx) => {
      const dup = findCarrierConflicts(await lockedBoard(tx), body, id);
      if (dup.length) throw conflict(dup.map((d) => d.message).join('. '));
      const [c] = await tx.update(s.carriers).set(body).where(eq(s.carriers.id, id)).returning();
      if (!c) throw notFound('Taşımacı');
      await log(tx, 'carrier.update', `${c.fullName} güncellendi`, body);
      return { result: c, summary: `${c.fullName} güncellendi` };
    });
  });

  app.delete('/carriers/:id', async (req, reply) => {
    const { id } = idParam.parse(req.params);
    await write('carrier', async (tx) => {
      const [c] = await tx.delete(s.carriers).where(eq(s.carriers.id, id)).returning();
      if (!c) throw notFound('Taşımacı');
      await log(tx, 'carrier.delete', `${c.fullName} silindi`);
      return { result: null, summary: `${c.fullName} silindi` };
    });
    return reply.status(204).send();
  });

  /* ---------- Görevler (kartlar) ---------- */
  app.post('/assignments', async (req, reply) => {
    const body = assignmentCreate.parse(req.body);
    const row = await write('assignment', async (tx) => {
      const [c] = await tx.select().from(s.carriers).where(eq(s.carriers.id, body.carrierId));
      if (!c) throw notFound('Taşımacı');
      const dup = findShiftConflict(await lockedBoard(tx), body.carrierId, body.shift);
      if (dup) throw conflict(dup);
      const [{ max }] = (await tx.execute<{ max: number }>(sql`SELECT coalesce(max(position), -1)::int AS max FROM assignments WHERE region_id = ${body.regionId} AND shift = ${body.shift}`)).rows as [{ max: number }];
      const [a] = await tx.insert(s.assignments).values({ ...body, position: max + 1 }).returning();
      await log(tx, 'assignment.create', `${c.fullName} ${SHIFT_LABEL[body.shift]} vardiyasına eklendi`, a);
      return { result: a!, summary: `${c.fullName} ${SHIFT_LABEL[body.shift]} vardiyasına eklendi` };
    });
    return reply.status(201).send(row);
  });

  app.patch('/assignments/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    const body = assignmentMove.parse(req.body);
    return write('assignment', async (tx) => {
      const [a] = await tx.select().from(s.assignments).where(eq(s.assignments.id, id));
      if (!a) throw notFound('Görev');
      const [target] = await tx.select().from(s.regions).where(eq(s.regions.id, body.regionId));
      if (!target) throw notFound('Bölge');
      const dup = findMoveConflict(await lockedBoard(tx), id, body.regionId);
      if (dup) throw conflict(dup);
      const others = (await tx.select({ id: s.assignments.id }).from(s.assignments)
        .where(and(eq(s.assignments.regionId, body.regionId), eq(s.assignments.shift, a.shift), ne(s.assignments.id, id)))
        .orderBy(asc(s.assignments.position), asc(s.assignments.id))).map((r) => r.id);
      others.splice(Math.min(body.position, others.length), 0, id);
      await tx.update(s.assignments).set({ regionId: body.regionId }).where(eq(s.assignments.id, id));
      await renumber(tx, body.regionId, a.shift, others);
      if (a.regionId !== body.regionId) await renumber(tx, a.regionId, a.shift);
      const [c] = await tx.select({ n: s.carriers.fullName }).from(s.carriers).where(eq(s.carriers.id, a.carrierId));
      const summary = a.regionId !== body.regionId ? `${c?.n} → ${target.name}` : `${target.name} sırası değişti`;
      await log(tx, 'assignment.move', summary, { id, from: a.regionId, to: body.regionId, position: body.position });
      return { result: { ...a, regionId: body.regionId }, summary };
    });
  });

  app.delete('/assignments/:id', async (req, reply) => {
    const { id } = idParam.parse(req.params);
    await write('assignment', async (tx) => {
      const [a] = await tx.delete(s.assignments).where(eq(s.assignments.id, id)).returning();
      if (!a) throw notFound('Görev');
      await renumber(tx, a.regionId, a.shift);
      await log(tx, 'assignment.delete', 'Taşımacı vardiyadan çıkarıldı', a);
      return { result: null, summary: 'Taşımacı vardiyadan çıkarıldı' };
    });
    return reply.status(204).send();
  });

  /* ---------- Mahalle ataması ---------- */
  app.post('/neighborhoods/assign', async (req) => {
    const body = neighborhoodAssign.parse(req.body);
    return write('neighborhood', async (tx) => {
      const ids = [...new Set(body.neighborhoodIds)];
      const found = await tx.select({ id: s.neighborhoods.id, name: s.neighborhoods.name }).from(s.neighborhoods).where(inArray(s.neighborhoods.id, ids));
      if (found.length !== ids.length) throw badRequest('Bilinmeyen mahalle');
      await tx.delete(s.assignmentNeighborhoods)
        .where(and(eq(s.assignmentNeighborhoods.shift, body.shift), inArray(s.assignmentNeighborhoods.neighborhoodId, ids)));
      let who = 'atama kaldırıldı';
      if (body.assignmentId) {
        const [a] = await tx.select({ shift: s.assignments.shift, name: s.carriers.fullName }).from(s.assignments)
          .innerJoin(s.carriers, eq(s.carriers.id, s.assignments.carrierId)).where(eq(s.assignments.id, body.assignmentId));
        if (!a) throw notFound('Görev');
        if (a.shift !== body.shift) throw badRequest('Görev bu vardiyaya ait değil');
        await tx.insert(s.assignmentNeighborhoods).values(ids.map((neighborhoodId) => ({ assignmentId: body.assignmentId!, neighborhoodId, shift: body.shift })));
        who = a.name;
      }
      const label = found.length === 1 ? found[0]!.name : `${found.length} mahalle`;
      const summary = `${label} (${SHIFT_LABEL[body.shift]}): ${who}`;
      await log(tx, 'neighborhood.assign', summary, body);
      return { result: { ok: true }, summary };
    });
  });

  /* ---------- Etkinlik ve canlı güncelleme ---------- */
  app.get('/activity', async (req) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
    return db.select({ id: s.activityLog.id, at: s.activityLog.at, action: s.activityLog.action, summary: s.activityLog.summary, userName: s.activityLog.userName })
      .from(s.activityLog).orderBy(sql`${s.activityLog.id} DESC`).limit(limit);
  });

  app.get('/events', (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(': bağlandı\n\n');
    const onChange = (e: unknown) => res.write(`event: change\ndata: ${JSON.stringify(e)}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    app.bus.on('change', onChange);
    req.raw.on('close', () => { clearInterval(ping); app.bus.off('change', onChange); });
  });
};
