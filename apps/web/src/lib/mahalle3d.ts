/** Mahalle başına 3D veri (bina, yol, yeşil alan) ve net sınırlar. Üretimi: scripts/build_3d.py */
import type { FeatureCollection, Geometry } from 'geojson';
import netUrl from '../data/net_sinirlar.json?url';

const files = import.meta.glob<string>('../data/mahalle3d/*.json', { query: '?url', import: 'default' });

const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
export const slugOf = (district: string, name: string) =>
  `${district} ${name}`.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => TR[c]!).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Dosyadaki ham biçim: koordinatlar desimetre, ilk nokta mutlak, sonrakiler fark */
interface Raw {
  ilce: string; ad: string; o: [number, number]; s: number[][]; b: number[][]; r: [number, string, number[]][];
  g: number[][]; t: number[]; w: number[][]; l: number[]; d: number[];
}
/** Metre; x doğu, y kuzey */
export type Pt = [number, number];
export type BuildingKind = 0 | 1 | 2 | 3 | 4; // konut, ticari/sanayi, okul/hastane, cami, küçük yapı
export interface Building { h: number; kind: BuildingKind; estimated: boolean; pts: Pt[] }
export interface Road { cls: number; name: string; pts: Pt[] }
export interface Mahalle3D {
  district: string; name: string; origin: { lon: number; lat: number };
  border: Pt[][]; buildings: Building[]; roads: Road[]; greens: { kind: number; pts: Pt[] }[]; trees: Pt[]; water: Pt[][]; signals: Pt[]; stops: Pt[];
}

function undelta(a: number[], from = 0): Pt[] {
  const out: Pt[] = [];
  let x = 0, y = 0;
  for (let i = from; i + 1 < a.length; i += 2) { x += a[i]!; y += a[i + 1]!; out.push([x / 10, y / 10]); }
  return out;
}
const pairs = (a: number[]): Pt[] => { const o: Pt[] = []; for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i]! / 10, a[i + 1]! / 10]); return o; };

export function decode(r: Raw): Mahalle3D {
  return {
    district: r.ilce, name: r.ad, origin: { lon: r.o[0], lat: r.o[1] },
    border: r.s.map((x) => undelta(x)),
    buildings: r.b.map((x) => ({ h: x[0]! / 10, kind: x[1] as BuildingKind, estimated: x[2] === 1, pts: undelta(x, 3) })),
    roads: r.r.map(([cls, name, p]) => ({ cls, name, pts: undelta(p) })),
    greens: r.g.map((x) => ({ kind: x[0]!, pts: undelta(x, 1) })),
    trees: pairs(r.t), water: r.w.map((x) => undelta(x)), signals: pairs(r.l), stops: pairs(r.d),
  };
}

export async function loadMahalle3D(district: string, name: string): Promise<Mahalle3D> {
  const f = files[`../data/mahalle3d/${slugOf(district, name)}.json`];
  if (!f) throw new Error(`${name} için 3D veri yok`);
  const res = await fetch(await f());
  if (!res.ok) throw new Error('3D mahalle verisi yüklenemedi');
  return decode(await res.json() as Raw);
}

const M_LAT = 111_132;
const mLon = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
export const toLngLat = (o: { lon: number; lat: number }, [x, y]: Pt): [number, number] => [o.lon + x / mLon(o.lat), o.lat + y / M_LAT];
export const toLocal = (o: { lon: number; lat: number }, lon: number, lat: number): Pt => [(lon - o.lon) * mLon(o.lat), (lat - o.lat) * M_LAT];

export interface NetBorders {
  mahalle: FeatureCollection<Geometry, { ilce: string; mahalle: string }>;
  ilce: FeatureCollection<Geometry, { ilce: string }>;
}
export async function loadNetBorders(): Promise<NetBorders> {
  const r = await fetch(netUrl);
  if (!r.ok) throw new Error('Sınır verisi yüklenemedi');
  return await r.json() as NetBorders;
}

/** Harita katmanları için GeoJSON */
export function toGeoJson(m: Mahalle3D) {
  const ll = (p: Pt) => toLngLat(m.origin, p);
  const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
  const ring = (p: Pt[]) => { const r = p.map(ll); if (r.length) r.push(r[0]!); return r; };
  return {
    buildings: fc(m.buildings.map((b) => ({ type: 'Feature', properties: { k: b.kind, h: b.h }, geometry: { type: 'Polygon', coordinates: [ring(b.pts)] } }))),
    roads: fc(m.roads.map((r) => ({ type: 'Feature', properties: { c: r.cls, n: r.name }, geometry: { type: 'LineString', coordinates: r.pts.map(ll) } }))),
    greens: fc(m.greens.map((g) => ({ type: 'Feature', properties: { k: g.kind }, geometry: { type: 'Polygon', coordinates: [ring(g.pts)] } }))),
  };
}

const len = (p: Pt[]) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]); return s; };

/** Her cadde/sokak adı için en uzun parçasının ortasına bir etiket */
export function roadLabels(m: Mahalle3D, max = 60): { name: string; cls: number; at: [number, number]; length: number }[] {
  const by = new Map<string, { total: number; best: Road; bestLen: number }>();
  for (const r of m.roads) {
    if (!r.name) continue;
    const l = len(r.pts);
    const e = by.get(r.name);
    if (!e) by.set(r.name, { total: l, best: r, bestLen: l });
    else { e.total += l; if (l > e.bestLen) { e.best = r; e.bestLen = l; } }
  }
  return [...by].map(([name, e]) => ({ name, cls: e.best.cls, length: e.total, at: toLngLat(m.origin, along(e.best.pts, 0.5)) }))
    .sort((a, b) => a.cls - b.cls || b.length - a.length).slice(0, max);
}
export function along(p: Pt[], t: number): Pt {
  let d = len(p) * t;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!, s = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= s && s > 0) return [a[0] + ((b[0] - a[0]) * d) / s, a[1] + ((b[1] - a[1]) * d) / s];
    d -= s;
  }
  return p.at(-1)!;
}

export interface CamSpot { id: string; name: string; at: Pt; heading: number; real: boolean }

/** Sanal kamera noktaları: ana yolların kesiştiği köşeler, birbirinden en az `gap` metre uzak */
export function junctionCams(m: Mahalle3D, max = 9, gap = 140): CamSpot[] {
  const cell = 14;
  const grid = new Map<string, { at: Pt; roads: Map<string, { cls: number; dir: number }>; score: number }>();
  for (const r of m.roads) {
    if (r.cls > 5 || r.cls < 2) continue;
    r.pts.forEach((p, i) => {
      const q = r.pts[i + 1] ?? r.pts[i - 1]!;
      const k = `${Math.round(p[0] / cell)},${Math.round(p[1] / cell)}`;
      const g = grid.get(k) ?? { at: p, roads: new Map(), score: 0 };
      const nm = r.name || 'Yol';
      if (!g.roads.has(nm)) { g.roads.set(nm, { cls: r.cls, dir: Math.atan2(q[1] - p[1], q[0] - p[0]) }); g.score += (6 - r.cls) ** 1.5 + (r.name ? 1 : 0); }
      grid.set(k, g);
    });
  }
  const inside = (p: Pt) => m.border.some((b) => inPoly(p, b));
  const list = [...grid.values()].filter((g) => g.roads.size >= 2 && inside(g.at)).sort((a, b) => b.score - a.score || a.at[0] - b.at[0]);
  const out: CamSpot[] = [];
  for (const g of list) {
    if (out.length >= max) break;
    if (out.some((o) => Math.hypot(o.at[0] - g.at[0], o.at[1] - g.at[1]) < gap)) continue;
    const rs = [...g.roads].sort((a, b) => a[1].cls - b[1].cls);
    const names = rs.map((r) => r[0]).filter((n) => n !== 'Yol');
    // Mahallenin içine doğru, önü en açık yöne baksın
    const view = (h: number) => { let s = 0; for (let d = 15; d <= 150; d += 15) if (inside([g.at[0] + Math.cos(h) * d, g.at[1] + Math.sin(h) * d])) s++; return s; };
    const heading = rs.slice(0, 2).flatMap(([, r]) => [r.dir, r.dir + Math.PI]).reduce((a, b) => (view(b) > view(a) ? b : a));
    out.push({ id: `v${out.length + 1}`, name: names.slice(0, 2).join(' × ') || `Kavşak ${out.length + 1}`, at: g.at, heading, real: false });
  }
  return out;
}

export function inPoly([x, y]: Pt, ring: Pt[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Net sınırlarda ortak köşesi olan mahalleler (en çok ortak köşe önde) */
export function touching(net: NetBorders, district: string, name: string) {
  const keys = (g: Geometry) => new Set((g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).flat(2).map((p) => String(p)));
  const me = net.mahalle.features.find((f) => f.properties.ilce === district && f.properties.mahalle === name);
  if (!me) return [];
  const mine = keys(me.geometry);
  return net.mahalle.features.filter((f) => f !== me).map((f) => { let n = 0; for (const k of keys(f.geometry)) if (mine.has(k)) n++; return { district: f.properties.ilce, name: f.properties.mahalle, n }; })
    .filter((x) => x.n > 1).sort((a, b) => b.n - a.n);
}
