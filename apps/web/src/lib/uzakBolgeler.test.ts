import { describe, expect, it } from 'vitest';
import net from '../data/net_sinirlar.json';
import { GIDILEN_MAHALLELER, isUzak } from './uzakBolgeler';

describe('uzak bölgeler', () => {
  const all = (net as unknown as { mahalle: GeoJSON.FeatureCollection }).mahalle.features.map((f) => ({ districtName: String(f.properties!.ilce), name: String(f.properties!.mahalle) }));
  it('gidilen her ad haritadaki bir mahalleyle birebir eşleşir', () => {
    for (const [d, names] of Object.entries(GIDILEN_MAHALLELER)) expect(names.filter((n) => !all.some((x) => x.districtName === d && x.name === n))).toEqual([]);
  });
  it('Beykoz: gidilen 11 dışındaki 34 mahalle uzaktır', () => {
    const uzak = all.filter((n) => n.districtName === 'Beykoz' && isUzak(n)).map((n) => n.name);
    expect(uzak).toHaveLength(34);
    expect(uzak).toEqual(expect.arrayContaining(['Yeni Mahalle', 'Poyrazköy', 'Alibahadır', 'Merkez', 'Riva']));
  });
  it('diğer ilçelerde uzak bölge yoktur', () => expect(all.filter((n) => n.districtName !== 'Beykoz' && isUzak(n))).toEqual([]));
});
