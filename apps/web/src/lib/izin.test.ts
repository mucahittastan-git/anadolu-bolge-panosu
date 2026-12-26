import { describe, expect, it } from 'vitest';
import { addDays, izinAyi, izinli, sonrakiIzin, type Shift } from '@tms/shared';

const gunler = (s: Shift, ay: string) => Array.from({ length: 31 }, (_, i) => addDays(`${ay}-01`, i)).filter((d) => d.startsWith(ay) && izinli(s, d)).map((d) => Number(d.slice(8)));

describe('izin takvimi', () => {
  it('Müco’nun aralık tablosu ve ocak listesiyle aynı', () => {
    expect(gunler('sabah', '2026-12')).toEqual([6, 13, 14, 21]);
    expect(gunler('aksam', '2026-12')).toEqual([7, 20, 27, 28]);
    expect(gunler('sabah', '2027-01')).toEqual([3, 10, 11, 18, 31]);
    expect(gunler('aksam', '2027-01')).toEqual([4, 17, 24, 25]);
  });
  it('dönüşümler: art arda izin ve iki gün de çalışma', () => {
    const ozel = (s: Shift) => izinAyi(s, '2027-01').filter((x) => x.tur !== 'izin').map((x) => [x.tur, ...x.gunler]);
    expect(ozel('sabah')).toEqual([['cift', '2027-01-10', '2027-01-11'], ['calisma', '2027-01-24', '2027-01-25']]);
    expect(ozel('aksam')).toEqual([['calisma', '2027-01-10', '2027-01-11'], ['cift', '2027-01-24', '2027-01-25']]);
  });
  it('satırlardaki izinler takvimdekilerle aynı, iki gün de çalışılınca izin sonraki pazar', () => {
    for (const s of ['sabah', 'aksam'] as const) for (let y = 2026; y < 2029; y++) for (let m = 1; m <= 12; m++) {
      const ay = `${y}-${String(m).padStart(2, '0')}`;
      const satir = izinAyi(s, ay);
      expect(satir.filter((x) => x.tur !== 'calisma').flatMap((x) => x.gunler).filter((d) => d.startsWith(ay)).map((d) => Number(d.slice(8)))).toEqual(gunler(s, ay));
      for (const x of satir) if (x.tur === 'calisma') expect(sonrakiIzin(s, x.gunler[0]!)).toBe(addDays(x.gunler[0]!, 7));
    }
  });
});
