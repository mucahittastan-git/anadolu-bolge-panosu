import { describe, expect, it } from 'vitest';
import net from '../data/net_sinirlar.json';
import { isUzak, UZAK_BOLGELER } from './uzakBolgeler';

describe('uzak bölgeler', () => {
  const known = new Set((net as unknown as { mahalle: GeoJSON.FeatureCollection }).mahalle.features.map((f) => `${f.properties!.ilce}|${f.properties!.mahalle}`));
  it('her ad haritadaki bir mahalleyle birebir eşleşir ve yinelenmez', () => {
    for (const [d, names] of Object.entries(UZAK_BOLGELER)) {
      expect(names.filter((n) => !known.has(`${d}|${n}`))).toEqual([]);
      expect(new Set(names).size).toBe(names.length);
    }
  });
  it('dağıtım yapılan mahalleler uzak sayılmaz', () => {
    for (const name of ['Göksu', 'Göztepe', 'Kavacık', 'Kanlıca', 'Çubuklu', 'Çiğdem', 'Rüzgarlıbahçe', 'Soğuksu', 'İncirköy', 'Paşabahçe', 'Anadolu Hisarı']) {
      expect(known.has(`Beykoz|${name}`)).toBe(true);
      expect(isUzak({ districtName: 'Beykoz', name })).toBe(false);
    }
  });
  it('başka ilçedeki aynı adlı mahalleyi etkilemez', () => {
    expect(isUzak({ districtName: 'Beykoz', name: 'Fatih' })).toBe(true);
    expect(isUzak({ districtName: 'Pendik', name: 'Fatih' })).toBe(false);
  });
});
