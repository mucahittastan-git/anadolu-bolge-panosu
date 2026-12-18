import { describe, expect, it } from 'vitest';
import { drawWeeks, weekOf } from './draw';

const pool = ['Ali', 'Burak', 'Cuma', 'Enes', 'Fatih', 'Halil', 'İsa', 'Kerem', 'Murat', 'Oğuz', 'Samed', 'Musa', 'Eren'];

describe('haftalık araç indirme çekilişi', () => {
  it('aynı hafta ve aynı ekip için hep aynı sonucu verir', () => {
    expect(drawWeeks(pool, 'aksam', 6)).toEqual(drawWeeks([...pool].reverse(), 'aksam', 6));
  });
  it('her hafta iki farklı kişi seçer, arka arkaya aynı kişi çıkmaz', () => {
    const w = drawWeeks(pool, 'aksam', 30);
    for (let i = 0; i < w.length; i++) {
      expect(new Set(w[i]).size).toBe(2);
      if (i) expect(w[i]!.some((n) => w[i - 1]!.includes(n))).toBe(false);
    }
  });
  it('herkes bir kez çıkmadan kimse ikinci kez çıkmaz', () => {
    const first = drawWeeks(pool, 'sabah', 5).flat(); // 12 kişi
    expect(new Set(first).size).toBe(first.length);
  });
  it('hafta pazartesi başlar', () => {
    expect(weekOf('2026-12-20')).toMatchObject({ monday: '2026-12-14', isoWeek: 51, index: 0 });
    expect(weekOf('2026-12-21')).toMatchObject({ monday: '2026-12-21', isoWeek: 52, index: 1 });
  });
});
