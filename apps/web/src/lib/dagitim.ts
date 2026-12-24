import { trLower, type Assignment, type District, type Neighborhood } from '@tms/shared';
import type { Model } from '../api/hooks';
import { isUzak } from './uzakBolgeler';

type M = Pick<Model, 'neighborhoods' | 'districts' | 'nbById' | 'regionById' | 'shiftAssignments' | 'owner' | 'load'>;

/** Dağıtım yapılan mahalleler: uzak bölgeler sayıma girmez */
export const hedefMahalleler = (m: Pick<M, 'neighborhoods'>, districtId?: number) =>
  m.neighborhoods.filter((n) => (districtId == null || n.districtId === districtId) && !isUzak(n));

/** İlçenin ekibi: bölgesinin adında ilçe geçen ya da ilçede mahallesi olan taşımacılar */
export const ilceEkibi = (m: M, d: District): Assignment[] => m.shiftAssignments
  .filter((a) => trLower(m.regionById.get(a.regionId)?.name ?? '').includes(trLower(d.name)) || a.neighborhoodIds.some((id) => m.nbById.get(id)?.districtId === d.id))
  .sort((p, q) => p.regionId - q.regionId || p.position - q.position);

export interface IlceYuku { district: District; team: Assignment[]; total: number; done: number; streets: number; /** taşımacı başına sokak; ekip yoksa null */ share: number | null }

/** İlçeler, taşımacı başına düşen sokağa göre çoktan aza; ekipsiz ilçeler en üstte */
export function ilceYukleri(m: M): { rows: IlceYuku[]; average: number } {
  const people = new Set<number>();
  let all = 0;
  const rows = m.districts.map((district) => {
    const nbs = hedefMahalleler(m, district.id), team = ilceEkibi(m, district);
    const streets = m.load(nbs.map((n) => n.id)).streets;
    team.forEach((a) => people.add(a.id));
    all += streets;
    return { district, team, streets, total: nbs.length, done: nbs.filter((n) => m.owner.has(n.id)).length, share: team.length ? streets / team.length : null };
  });
  return { rows: rows.sort((a, b) => (b.share ?? Infinity) - (a.share ?? Infinity) || b.streets - a.streets), average: people.size ? all / people.size : 0 };
}

/** Dağıtımda görünen uzak mahalleler */
export const dagitimdakiUzaklar = (m: Pick<M, 'neighborhoods' | 'owner'>): Neighborhood[] => m.neighborhoods.filter((n) => isUzak(n) && m.owner.has(n.id));

/** Bölgesi hiçbir ilçeyle eşleşmeyen ve mahallesi olmayan taşımacılar */
export function bolgesiBelirsizler(m: M): Assignment[] {
  const placed = new Set(m.districts.flatMap((d) => ilceEkibi(m, d).map((a) => a.id)));
  return m.shiftAssignments.filter((a) => !placed.has(a.id));
}
