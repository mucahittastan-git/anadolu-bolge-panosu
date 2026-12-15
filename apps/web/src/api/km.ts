import { useMemo } from 'react';
import { SHIFT_LABEL, type Shift } from '@tms/shared';
import { useBoard } from './hooks';
import { upperTr } from '../lib/km';

export interface KmPerson { who: string; fullName: string; plate: string; color: string; shift: Shift | null; region: string }

/** Panodaki taşımacılar, KM kayıtlarındaki adla (büyük harf) eşleştirilmiş */
export function useKmPeople() {
  const board = useBoard();
  return useMemo(() => {
    const b = board.data;
    if (!b) return null;
    const regions = new Map(b.regions.map((r) => [r.id, r.name]));
    const list: KmPerson[] = b.carriers.map((c) => {
      const a = b.assignments.find((x) => x.carrierId === c.id);
      return { who: upperTr(c.fullName), fullName: c.fullName, plate: c.plate ?? '', color: c.color, shift: a?.shift ?? null, region: a ? regions.get(a.regionId) ?? '' : '' };
    }).sort((x, y) => x.fullName.localeCompare(y.fullName, 'tr'));
    const byWho = new Map(list.map((p) => [p.who, p]));
    const meta = (who: string) => { const p = byWho.get(who); return { shift: p?.shift ? SHIFT_LABEL[p.shift] : '', region: p?.region.replace(/ Bölgesi$/, '') ?? '' }; };
    return { list, byWho, meta };
  }, [board.data]);
}
