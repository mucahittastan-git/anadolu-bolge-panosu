import { describe, expect, it } from 'vitest';
import { DAYS, ROSTER, currentPlan, daysPerPerson, weeklyList, weeklyPlan } from './unload';

const twenty = Array.from({ length: 20 }, (_, i) => `Kişi ${i + 1}`);

describe('haftalık araç indirme listesi', () => {
  it('her gün 3 farklı kişi', () => {
    const l = weeklyList(twenty, 'aksam');
    expect(l).toHaveLength(DAYS.length);
    for (const d of l) { expect(d).toHaveLength(3); expect(new Set(d).size).toBe(3); }
  });
  it('liste sabit: sıra ne olursa olsun aynı sonuç', () => {
    expect(weeklyList(twenty, 'aksam')).toEqual(weeklyList([...twenty].reverse(), 'aksam'));
  });
  it('sabah ve akşam listeleri birbirinden bağımsız karılır', () => {
    expect(weeklyList(twenty, 'aksam')).not.toEqual(weeklyList(twenty, 'sabah'));
  });
  it('yük dengeli: herkes 1, en fazla 2 gün', () => {
    const m = daysPerPerson(weeklyList(twenty, 'sabah'));
    expect(m.size).toBe(20);
    expect(Math.max(...m.values())).toBeLessThanOrEqual(2);
  });
});

describe('sabit atamalar', () => {
  const sabah = [...Array.from({ length: 20 }, (_, i) => `S${i + 1}`), 'Emre Ağırbaş', 'Ahmet Kaan Morkoç'];
  it('Salı Emre ve Kaan, 22 kişinin hepsi listede ve herkes tam bir gün', () => {
    const l = weeklyList(sabah, 'sabah');
    expect(l[1]).toEqual(expect.arrayContaining(['Emre Ağırbaş', 'Ahmet Kaan Morkoç']));
    const m = daysPerPerson(l);
    expect(m.size).toBe(22);
    expect(Math.max(...m.values())).toBe(1);
    for (const d of l) { expect(d.length).toBeGreaterThanOrEqual(3); expect(new Set(d).size).toBe(d.length); }
    expect(l.flat()).toHaveLength(22);
  });
});

describe('izin günü ve muaf', () => {
  it('Pazar boş, muaf kişi yok, kalan herkes tam bir gün', () => {
    const pool = [...twenty, 'Cuma Sezikli'];
    const l = weeklyPlan(pool, 'aksam', [6], ['Cuma Sezikli']);
    expect(l[6]).toEqual([]);
    expect(l.flat()).not.toContain('Cuma Sezikli');
    const m = daysPerPerson(l);
    expect(m.size).toBe(20);
    for (const d of l.slice(0, 6)) { expect(d.length).toBeGreaterThanOrEqual(3); expect(new Set(d).size).toBe(d.length); }
  });
});

describe('ekip değişikliği', () => {
  const before = weeklyPlan(ROSTER.aksam, 'aksam');
  const sizes = (l: string[][]) => l.map((d) => d.length);
  it('ekip aynıysa liste aynı', () => {
    expect(currentPlan(ROSTER.aksam, 'aksam')).toEqual(before);
    expect(currentPlan(ROSTER.sabah, 'sabah')).toEqual(weeklyPlan(ROSTER.sabah, 'sabah'));
  });
  it('2 kişi ayrılıp 3 kişi gelince diğerlerinin günü değişmez, herkes tam bir gün', () => {
    const gone = ['Kerem Taşdemir', 'Oğuz Kara'];
    const l = currentPlan([...ROSTER.aksam.filter((n) => !gone.includes(n)), 'Yeni A', 'Yeni B', 'Yeni C'], 'aksam');
    before.forEach((d, i) => expect(l[i]).toEqual(expect.arrayContaining(d.filter((n) => !gone.includes(n)))));
    expect(l.flat()).not.toEqual(expect.arrayContaining([gone[0]]));
    expect([...daysPerPerson(l).values()].every((n) => n === 1)).toBe(true);
    expect(l.flat()).toHaveLength(20);
    expect(l[6]).toEqual([]);
  });
  it('yerine kimse gelmezse günler 3 kişiye tamamlanır', () => {
    const l = currentPlan(ROSTER.aksam.slice(4), 'aksam');
    expect(sizes(l)).toEqual([3, 3, 3, 3, 3, 3, 0]);
    for (const d of l) expect(new Set(d).size).toBe(d.length);
    expect(Math.max(...daysPerPerson(l).values())).toBeLessThanOrEqual(2);
  });
  it('boş ekip', () => expect(currentPlan([], 'aksam').flat()).toEqual([]));
});
