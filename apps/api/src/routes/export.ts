import type { FastifyPluginAsync } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { SHIFT_LABEL } from '@tms/shared';

const cell = (v: unknown) => {
  const t = v == null ? '' : String(v);
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export const exportRoutes: FastifyPluginAsync = async (app) => {
  /** Mahalle bazında atama listesi (Excel uyumlu, ; ayraçlı, UTF-8 BOM) */
  app.get('/export.csv', async (req, reply) => {
    const { shift } = z.object({ shift: z.enum(['sabah', 'aksam']).default('sabah') }).parse(req.query);
    const rows = (await app.db.execute(sql`
      SELECT d.name AS ilce, n.name AS mahalle, n.street_count AS sokak, n.avenue_count AS cadde,
        r.name AS bolge, c.full_name AS tasimaci, c.plate AS plaka
      FROM neighborhoods n JOIN districts d ON d.id = n.district_id
      LEFT JOIN assignment_neighborhoods an ON an.neighborhood_id = n.id AND an.shift = ${shift}
      LEFT JOIN assignments a ON a.id = an.assignment_id
      LEFT JOIN regions r ON r.id = a.region_id
      LEFT JOIN carriers c ON c.id = a.carrier_id
      ORDER BY d.id, n.name`)).rows as Record<string, unknown>[];
    const head = ['İlçe', 'Mahalle', 'Sokak', 'Cadde', 'Bölge', 'Taşımacı', 'Plaka', 'Vardiya'];
    const body = rows.map((r) => [r.ilce, r.mahalle, r.sokak, r.cadde, r.bolge, r.tasimaci, r.plaka, SHIFT_LABEL[shift]].map(cell).join(';'));
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="bolge_dagilim_${shift}.csv"`);
    return '﻿' + [head.join(';'), ...body].join('\r\n');
  });
};
