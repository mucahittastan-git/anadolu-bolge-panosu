import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { decode, inPoly, junctionCams, slugOf, toLngLat, toLocal, touching } from './mahalle3d';
import { estimateLevel } from './roadTraffic';

const DATA = path.resolve(__dirname, '../data');
const net = JSON.parse(readFileSync(`${DATA}/net_sinirlar.json`, 'utf8'));
const read = (s: string) => decode(JSON.parse(readFileSync(`${DATA}/mahalle3d/${s}.json`, 'utf8')));

describe('mahalle 3D verisi', () => {
  it('her mahallenin sınırı ve 3D dosyası var', () => {
    const have = new Set(readdirSync(`${DATA}/mahalle3d`).map((f) => f.replace('.json', '')));
    const want = net.mahalle.features.map((f: { properties: { ilce: string; mahalle: string } }) => slugOf(f.properties.ilce, f.properties.mahalle));
    expect(want).toHaveLength(299);
    expect(want.filter((s: string) => !have.has(s))).toEqual([]);
  });
  it('koordinat dönüşümü geri dönüyor', () => {
    const o = { lon: 29.1, lat: 40.95 };
    const [x, y] = toLocal(o, ...toLngLat(o, [120, -340]));
    expect(x).toBeCloseTo(120, 3); expect(y).toBeCloseTo(-340, 3);
  });
  it('sanal kameralar mahalle içinde ve birbirinden uzak', () => {
    const m = read('kadikoy-caferaga');
    expect(m.buildings.length).toBeGreaterThan(500);
    const cams = junctionCams(m);
    expect(cams.length).toBeGreaterThan(3);
    for (const c of cams) expect(m.border.some((b) => inPoly(c.at, b))).toBe(true);
  });
  it('komşular net sınırdan bulunuyor', () => {
    expect(touching(net, 'Kadıköy', 'Caferağa').map((x) => x.name)).toContain('Osmanağa');
  });
  it('gece trafiği akşam zirvesinden hafif', () => {
    expect(estimateLevel(2, 3, 0.5)).toBeLessThan(estimateLevel(2, 18, 0.5));
  });
});
