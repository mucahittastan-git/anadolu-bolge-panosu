import { describe, expect, it } from 'vitest';
import { DAYS, daysPerPerson, weeklyList } from './unload';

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
