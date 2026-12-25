import { and, eq, gte, or, sql, type SQL } from 'drizzle-orm';
import { plateKey, regionNames, shiftDay, todayIst, upperTr, type Board, type KmRecord, type KuryeDurum } from '@tms/shared';
import { schema as s, type Db, type Tx } from '../db/client.js';

/** Telefon ile sunucu aynı geçmişe bakar; ortalama ve son KM iki tarafta da aynı çıkar */
const GECMIS_GUN = 90;

/** Kayıtları güncel adla ve fotoğrafı duruyorsa adresiyle okur */
export async function readKm(db: Db | Tx, where?: SQL): Promise<(KmRecord & { id: number; carrierId: number | null })[]> {
  const rows = await db.select({
    r: s.kmRecords, fullName: s.carriers.fullName,
    fotolar: sql<string[] | null>`(SELECT array_agg(p.phase) FROM km_photos p WHERE p.record_id = ${s.kmRecords.id})`,
  }).from(s.kmRecords).leftJoin(s.carriers, eq(s.carriers.id, s.kmRecords.carrierId)).where(where).orderBy(s.kmRecords.date, s.kmRecords.id);
  return rows.map(({ r, fullName, fotolar }) => {
    const who = fullName ? upperTr(fullName) : r.who;
    const foto = (p: 'start' | 'end', at?: string) => (fotolar?.includes(p) ? `/km/${r.id}/foto/${p}?v=${Date.parse(at ?? '') || 0}` : undefined);
    return {
      ...r.data, id: r.id, carrierId: r.carrierId, key: `${who}|${r.date}`, who, date: r.date,
      startPhoto: foto('start', r.data.startSentAt), endPhoto: foto('end', r.data.endSentAt),
    };
  });
}

export function personOf(board: Board, carrierId: number): KuryeDurum['person'] | null {
  const c = board.carriers.find((x) => x.id === carrierId);
  if (!c) return null;
  const places = board.assignments.filter((x) => x.carrierId === carrierId);
  const shift = places[0]?.shift ?? null;
  return {
    id: c.id, who: upperTr(c.fullName), fullName: c.fullName, plate: c.plate ?? '', color: c.color, shift,
    region: regionNames(board.regions.filter((r) => places.some((a) => a.shift === shift && a.regionId === r.id))),
  };
}

/**
 * Taşımacının kendi kayıtları ve kullandığı aracın kayıtları.
 * Aracı başkası kullandıysa yalnızca tarih ve KM verilir: son KM denetimi için gerekir, gerisi başkasının verisidir.
 */
export async function carrierHistory(db: Db | Tx, carrierId: number, plate: string): Promise<KmRecord[]> {
  const rows = await readKm(db, and(
    gte(s.kmRecords.date, shiftDay(todayIst(), -GECMIS_GUN)),
    or(eq(s.kmRecords.carrierId, carrierId), eq(s.kmRecords.plateKey, plateKey(plate) || '-')),
  ));
  return rows.map(({ carrierId: owner, ...r }) => (owner === carrierId
    ? { ...r, startPhoto: undefined, endPhoto: undefined }
    : { id: r.id, key: `#${r.id}`, who: `#${r.id}`, date: r.date, plate: r.plate, startKm: r.startKm, endKm: r.endKm, source: r.source }));
}
