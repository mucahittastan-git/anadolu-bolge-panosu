import { describe, expect, it } from 'vitest';
import type { Assignment, District, Neighborhood, Region } from '@tms/shared';
import { bolgesiBelirsizler, dagitimdakiUzaklar, hedefMahalleler, ilceEkibi, ilceYukleri } from './dagitim';
import { boxOf, fitTo, pathOf } from './ilceHaritasi';

const districts = [{ id: 1, name: 'Beykoz' }, { id: 2, name: 'Üsküdar' }, { id: 3, name: 'Tuzla' }] as District[];
const nb = (id: number, d: number, name: string, streetCount: number) => ({ id, name, districtId: d, districtName: districts[d - 1]!.name, streetCount, avenueCount: 0, roadKm: 1 }) as Neighborhood;
const neighborhoods = [nb(1, 1, 'Kavacık', 100), nb(2, 1, 'Riva', 500), nb(3, 2, 'Kısıklı', 90), nb(4, 2, 'Ferah', 80), nb(5, 3, 'Orta', 40)];
const regions = [{ id: 1, name: 'Beykoz Bölgesi' }, { id: 2, name: 'ÜSKÜDAR sahil' }, { id: 3, name: 'Genel' }] as Region[];
const as = (id: number, regionId: number, neighborhoodIds: number[] = []) => ({ id, regionId, carrierId: id, shift: 'sabah', position: id, neighborhoodIds }) as Assignment;
const model = (shiftAssignments: Assignment[]) => {
  const nbById = new Map(neighborhoods.map((n) => [n.id, n]));
  return {
    districts, neighborhoods, nbById, shiftAssignments, regionById: new Map(regions.map((r) => [r.id, r])),
    owner: new Map(shiftAssignments.flatMap((a) => a.neighborhoodIds.map((n) => [n, a] as const))),
    load: (ids: number[]) => ({ neighborhoods: ids.length, streets: ids.reduce((s, i) => s + nbById.get(i)!.streetCount, 0), avenues: 0, km: 0 }),
  };
};

describe('dağıtım yükü', () => {
  const m = model([as(1, 1, [2]), as(2, 1), as(3, 2, [3]), as(4, 3)]);
  it('uzak mahalle hedefe ve yüke girmez, dağıtımdaysa ayrıca bildirilir', () => {
    expect(hedefMahalleler(m, 1).map((n) => n.name)).toEqual(['Kavacık']);
    expect(ilceYukleri(m).rows.find((r) => r.district.id === 1)).toMatchObject({ streets: 100, share: 50, total: 1, done: 0 });
    expect(dagitimdakiUzaklar(m).map((n) => n.name)).toEqual(['Riva']);
  });
  it('ekipsiz ilçe en üstte, sonra kişi başı yükü çok olan', () => {
    const { rows, average } = ilceYukleri(m);
    expect(rows.map((r) => [r.district.name, r.share])).toEqual([['Tuzla', null], ['Üsküdar', 170], ['Beykoz', 50]]);
    expect(average).toBeCloseTo(310 / 3);
  });
  it('ekip bölge adından (büyük/küçük harf fark etmez) ya da ilçedeki mahalleden bulunur', () => {
    expect(ilceEkibi(m, districts[1]!).map((a) => a.id)).toEqual([3]);
    expect(ilceEkibi(model([as(4, 3, [5])]), districts[2]!).map((a) => a.id)).toEqual([4]);
  });
  it('bölgesi belirsiz taşımacıyı bulur', () => expect(bolgesiBelirsizler(m).map((a) => a.id)).toEqual([4]));
});

describe('ilçe haritası izdüşümü', () => {
  const g: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[29, 40], [29.1, 40], [29.1, 40.1], [29, 40.1], [29, 40]]] };
  it('şekli alanın içine, kuzey yukarıda olacak biçimde sığdırır', () => {
    const to = fitTo(boxOf([g]), 400, 300, 20, 30);
    const [sw, ne] = [to([29, 40]), to([29.1, 40.1])];
    expect(ne[1]).toBeLessThan(sw[1]);
    expect(ne[0]).toBeGreaterThan(sw[0]);
    for (const [x, y] of [sw, ne]) { expect(x).toBeGreaterThanOrEqual(20); expect(x).toBeLessThanOrEqual(380); expect(y).toBeGreaterThanOrEqual(49.9); expect(y).toBeLessThanOrEqual(280.1); }
    expect(pathOf(g, to)).toMatch(/^M[\d.]+ [\d.]+L.*Z$/);
  });
});
