import { describe, expect, it } from 'vitest';
import { checkEnd, checkStart, lastKm, type KmRecord } from './km';

const rec = (date: string, startKm: number | null, endKm: number | null, plate = '34 TST 01'): KmRecord =>
  ({ key: `A|${date}`, who: 'A', date, plate, startKm, endKm, source: 'uygulama' });

describe('KM kuralları', () => {
  const all = [rec('2026-12-21', 1000, 1080), rec('2026-12-22', 1100, 1200)];
  it('başlangıç son KM\'den az olamaz, eşit ya da fazla olabilir', () => {
    expect(checkStart(all, 'A', '34TST01', '2026-12-23', 1199).ok).toBe(false);
    expect(checkStart(all, 'A', '34TST01', '2026-12-23', 1200)).toMatchObject({ ok: true, needNote: false });
    expect(checkStart(all, 'A', '34TST01', '2026-12-23', 1650)).toMatchObject({ ok: true, needNote: false });
  });
  it('bitişi girilmemiş günde başlangıç KM\'si alt sınırdır', () => {
    expect(lastKm([...all, rec('2026-12-23', 1300, null)], 'A', '34 TST 01', '2026-12-24')).toEqual({ km: 1300, date: '2026-12-23' });
  });
  it('araç değiştiren kurye eski aracın KM\'sine takılmaz', () => {
    expect(checkStart(all, 'A', '34 YENI 02', '2026-12-23', 50).ok).toBe(true);
  });
  it('bitiş başlangıçtan az olamaz; olağan dışı fark açıklama ister', () => {
    const r = rec('2026-12-23', 1200, null);
    expect(checkEnd(all, r, 1199).ok).toBe(false);
    expect(checkEnd(all, r, 1290)).toMatchObject({ ok: true, needNote: false });
    expect(checkEnd(all, r, 1200)).toMatchObject({ ok: true, needNote: true });
    expect(checkEnd(all, r, 1700)).toMatchObject({ ok: true, needNote: true });
  });
});
