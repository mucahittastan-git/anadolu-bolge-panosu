import { describe, expect, it } from 'vitest';
import { dayOf, drawDays } from './draw';

const pool = ['Ali', 'Burak', 'Cuma', 'Enes', 'Fatih', 'Halil', 'İsa', 'Kerem', 'Murat', 'Oğuz', 'Samed', 'Musa', 'Eren'];

describe('günlük araç indirme çekilişi', () => {
  it('aynı gün ve aynı ekip için hep aynı sonucu verir', () => {
    expect(drawDays(pool, 'aksam', 6)).toEqual(drawDays([...pool].reverse(), 'aksam', 6));
  });
  it('her gün iki farklı kişi seçer, ertesi gün aynı kişi çıkmaz', () => {
    const d = drawDays(pool, 'aksam', 60);
    for (let i = 0; i < d.length; i++) {
      expect(new Set(d[i]).size).toBe(2);
      if (i) expect(d[i]!.some((n) => d[i - 1]!.includes(n))).toBe(false);
    }
  });
  it('herkes bir kez çıkmadan kimse ikinci kez çıkmaz', () => {
    const first = drawDays(pool, 'sabah', 5).flat(); // 12 kişi
    expect(new Set(first).size).toBe(first.length);
    const twenty = Array.from({ length: 20 }, (_, i) => `K${i}`);
    const ten = drawDays(twenty, 'aksam', 9).flat();
    expect(new Set(ten).size).toBe(20);
  });
  it('gün sayacı başlangıçtan sayar', () => {
    expect(dayOf('2026-12-18').index).toBe(0);
    expect(dayOf('2027-01-01').index).toBe(14);
  });
});
