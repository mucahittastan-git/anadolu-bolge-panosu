import { describe, expect, it } from 'vitest';
import seed from '../../../api/seed/pano_baslangic.json';
import { EXEMPT, LIST, addDays, mondayOf, offDay, weekPlan, type Member } from './unload';

const team = (shift: 'sabah' | 'aksam'): Member[] => {
  const people = new Map(seed.bolgeler.flatMap((b) => b[shift] as { ad: string; plaka?: string }[]).map((c) => [c.ad, c.plaka ?? null]));
  return [...people].map(([fullName, plate], i) => ({ id: i + 1, fullName, plate }));
};
const names = (shift: 'sabah' | 'aksam') => LIST[shift].map((d) => d.map(([n]) => n));
const yeni = (id: number, fullName = `Yeni ${id}`, plate: string | null = null): Member => ({ id, fullName, plate });
const dayOf = (l: string[][], n: string) => l.findIndex((d) => d.includes(n));
const START = '2026-12-28';
const weeks = Array.from({ length: 12 }, (_, i) => addDays(START, i * 7));

describe('izin dönüşümü', () => {
  it('izin tablosuyla aynı', () => {
    expect(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((w) => [offDay('aksam', w), offDay('sabah', w)]))
      .toEqual([[0, 6], [0, 6], [6, 0], [6, 0], [0, 6], [0, 6], [6, 0]]);
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
  });
  it('27-28 Aralık: sabah iki gün de farklı kişilerle çalışır, akşam iki gün de izinli', () => {
    const [bu, gelecek] = ['2026-12-21', START].map((w) => ({ s: weekPlan(team('sabah'), 'sabah', w), a: weekPlan(team('aksam'), 'aksam', w) }));
    expect(bu!.s[6]).toEqual(['Mevlüt Akgün', 'Cüneyt Ergüven', 'İsmail Çebi']);
    expect(gelecek!.s[0]).toEqual(['Kadri Yılmaz', 'Abdurrahman Kultak', 'Tuncay Mehmet Durul']);
    expect([bu!.a[6], gelecek!.a[0]]).toEqual([[], []]);
    expect(bu!.s[5]).toEqual(['Güney Özkan', 'Faruk Alarçin', 'Ömer Şahin Yazıcı']);
  });
  it('herkes haftada bir kez yazılı, yalnız izin günü boş, iki sıra arası en az 4 gün', () => {
    for (const s of ['sabah', 'aksam'] as const) {
      const all = team(s).map((m) => m.fullName).filter((n) => !EXEMPT[s].includes(n)).sort();
      const last = new Map<string, number>();
      // 21 Aralık haftası eski sabah listesini de içerir: geçiş de denetlenir
      ['2026-12-21', ...weeks].forEach((w, k) => {
        const l = weekPlan(team(s).reverse(), s, w);
        if (k) expect(l.flat().sort()).toEqual(all);
        expect(l.flatMap((d, i) => (d.length ? [] : [i]))).toEqual([offDay(s, w)]);
        l.forEach((d, i) => d.forEach((n) => {
          expect(k * 7 + i - (last.get(n) ?? -99), `${n} ${w}`).toBeGreaterThanOrEqual(4);
          last.set(n, k * 7 + i);
        }));
      });
    }
  });
  it('Oğuz Kara her hafta salı', () => {
    for (const w of weeks) expect(dayOf(weekPlan(team('aksam'), 'aksam', w), 'Oğuz Kara')).toBe(1);
  });
});

describe('ekip değişince kimsenin günü oynamaz', () => {
  const all = team('aksam');
  const plan = (t: Member[]) => weekPlan(t, 'aksam', '2027-01-18');
  it('kim çıkarsa çıksın yalnızca onun yeri boşalır', () => {
    for (const x of all) expect(plan(all.filter((m) => m !== x))).toEqual([...names('aksam').map((d) => d.filter((n) => n !== x.fullName)), []]);
  });
  it('yeni gelenin günü başkası gelip gidince de değişmez, izin gününe düşmez', () => {
    const day = dayOf(plan([...all, yeni(50)]), 'Yeni 50');
    expect(day).toBeGreaterThanOrEqual(0);
    const l = plan([...all.slice(5), yeni(49), yeni(50), yeni(51)]);
    expect(dayOf(l, 'Yeni 50')).toBe(day);
    expect(l[6]).toEqual([]);
    expect(new Set([49, 50, 51].map((i) => dayOf(l, `Yeni ${i}`))).size).toBe(3);
  });
  it('ad ya da plaka düzeltilince gün aynı kalır', () => {
    const edit = (n: string, v: Partial<Member>) => all.map((m) => (m.fullName === n ? { ...m, ...v } : m));
    expect(dayOf(plan(edit('Çağrı', { fullName: 'Çağrı Soyad' })), 'Çağrı Soyad')).toBe(3);
    expect(dayOf(plan(edit('Oğuz Kara', { plate: '34 YENI 1' })), 'Oğuz Kara')).toBe(1);
  });
  it('plaka el değiştirince eski sahibi gününü kaybetmez', () => {
    const l = plan([yeni(60, 'Yeni', '34 EIB 566'), ...all.map((m) => (m.fullName === 'Oğuz Kara' ? { ...m, plate: null } : m))]);
    expect(dayOf(l, 'Oğuz Kara')).toBe(1);
    expect(l.flat()).toHaveLength(21);
  });
});
