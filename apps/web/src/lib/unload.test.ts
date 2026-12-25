import { describe, expect, it } from 'vitest';
import seed from '../../../api/seed/pano_baslangic.json';
import { EXEMPT, LIST, weekPlan, type Member } from './unload';

const team = (shift: 'sabah' | 'aksam'): Member[] => {
  const people = new Map(seed.bolgeler.flatMap((b) => b[shift] as { ad: string; plaka?: string }[]).map((c) => [c.ad, c.plaka ?? null]));
  return [...people].map(([fullName, plate], i) => ({ id: i + 1, fullName, plate }));
};
const names = (shift: 'sabah' | 'aksam') => LIST[shift].map((d) => d.map(([n]) => n));
const yeni = (id: number, fullName = `Yeni ${id}`, plate: string | null = null): Member => ({ id, fullName, plate });
const dayOf = (l: string[][], n: string) => l.findIndex((d) => d.includes(n));

describe('sabit araç indirme listesi', () => {
  it('panodaki herkes (muaflar dışında) listede tam bir gün yazılı', () => {
    for (const s of ['sabah', 'aksam'] as const) {
      expect(names(s).flat().sort()).toEqual(team(s).map((m) => m.fullName).filter((n) => !EXEMPT[s].includes(n)).sort());
      expect(weekPlan(team(s), s)).toEqual(names(s));
      expect(weekPlan(team(s).reverse(), s)).toEqual(names(s));
    }
  });
  it('Oğuz Kara salı; yeni gelenler çarşamba, perşembe, cuma; akşam Pazar boş', () => {
    const l = weekPlan(team('aksam'), 'aksam');
    expect(['Oğuz Kara', 'Barış Ünsal', 'Çağrı', 'Yusuf Çakır'].map((n) => dayOf(l, n))).toEqual([1, 2, 3, 4]);
    expect(l[6]).toEqual([]);
  });
});

describe('ekip değişince kimsenin günü oynamaz', () => {
  const all = team('aksam');
  it('kim çıkarsa çıksın yalnızca onun yeri boşalır', () => {
    for (const x of all) {
      expect(weekPlan(all.filter((m) => m !== x), 'aksam')).toEqual(names('aksam').map((d) => d.filter((n) => n !== x.fullName)));
    }
  });
  it('yeni gelenin günü başkası gelip gidince de değişmez, Pazar\'a düşmez', () => {
    const day = dayOf(weekPlan([...all, yeni(50)], 'aksam'), 'Yeni 50');
    expect(day).toBeGreaterThanOrEqual(0);
    const l = weekPlan([...all.slice(5), yeni(49), yeni(50), yeni(51)], 'aksam');
    expect(dayOf(l, 'Yeni 50')).toBe(day);
    expect(l[6]).toEqual([]);
    expect(new Set([49, 50, 51].map((i) => dayOf(l, `Yeni ${i}`))).size).toBe(3);
  });
  it('ad ya da plaka düzeltilince gün aynı kalır', () => {
    const edit = (n: string, v: Partial<Member>) => all.map((m) => (m.fullName === n ? { ...m, ...v } : m));
    expect(dayOf(weekPlan(edit('Çağrı', { fullName: 'Çağrı Soyad' }), 'aksam'), 'Çağrı Soyad')).toBe(3);
    expect(dayOf(weekPlan(edit('Oğuz Kara', { plate: '34 YENI 1' }), 'aksam'), 'Oğuz Kara')).toBe(1);
  });
  it('plaka el değiştirince eski sahibi gününü kaybetmez', () => {
    const l = weekPlan([yeni(60, 'Yeni', '34 EIB 566'), ...all.map((m) => (m.fullName === 'Oğuz Kara' ? { ...m, plate: null } : m))], 'aksam');
    expect(dayOf(l, 'Oğuz Kara')).toBe(1);
    expect(l.flat()).toHaveLength(21);
  });
});
