import * as THREE from 'three';
import type { Mahalle3D, Pt } from '../lib/mahalle3d';
import { parts, rnd } from './geometry';

/** Şerit yarı genişlikleri (m), yol sınıfına göre */
export const HALF = [9, 8, 7, 5.6, 4.6, 3.3, 2.2];
const SPEED = [22, 18, 13, 11.5, 10, 7, 3.5];           // serbest akış m/s
const LEVEL_SPEED = [1, 1, 0.85, 0.62, 0.34, 0.16];      // yoğunluk sınıfına göre
const LEVEL_DENSITY = [0, 12, 17, 26, 42, 64];            // araç/km (iki yön)
const CAR_COLORS = ['#f4f4f2', '#f4f4f2', '#d5d7da', '#8b9097', '#2b2d31', '#1f2226', '#9c1f1f', '#22436e', '#c8c2b4', '#5b6168'];
const VAN = '#ff6000';

interface Track { pts: Pt[]; cum: number[]; len: number; cls: number; stops: { s: number; phase: number }[]; ends: [Link[], Link[]] }
interface Link { road: number; s: number }
interface Car { road: number; dir: 1 | -1; s: number; v: number; lane: number; van: boolean; len: number; x: number; y: number; ang: number; seed: number }

function track(pts: Pt[], cls: number): Track {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, cum, len: cum.at(-1)!, cls, stops: [], ends: [[], []] };
}
function project(t: Track, p: Pt) {
  let best = { d: 1e9, s: 0 };
  for (let i = 1; i < t.pts.length; i++) {
    const a = t.pts[i - 1]!, b = t.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
    const d = Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
    if (d < best.d) best = { d, s: t.cum[i - 1]! + k * Math.sqrt(l) };
  }
  return best;
}

export const CYCLE = 34;
export const isGreen = (time: number, phase: number) => (time + phase) % CYCLE < CYCLE / 2;

/** Mahalle yollarında dolaşan araçlar: yoğunluğa göre sayı ve hız, takip mesafesi, kırmızı ışık, kavşakta dönüş */
export class Traffic {
  readonly group = new THREE.Group();
  readonly tracks: Track[];
  cars: Car[] = [];
  private levels: number[];
  private meshes: { body: THREE.InstancedMesh; light: THREE.InstancedMesh; van: boolean }[] = [];
  private scale = 1;
  time = 0;

  constructor(m: Mahalle3D, levels: number[], private maxCars = 420) {
    this.levels = levels;
    this.tracks = m.roads.map((r) => track(r.pts, r.cls));
    this.link();
    for (const p of m.signals) this.tracks.forEach((t) => {
      if (t.cls > 5 || t.len < 25) return;
      const q = project(t, p);
      if (q.d < 7) {
        const i = Math.max(1, t.cum.findIndex((c) => c >= q.s)), a = t.pts[i - 1]!, b = t.pts[i] ?? a;
        const ns = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
        t.stops.push({ s: q.s, phase: ns ? 0 : CYCLE / 2 });
      }
    });
    this.build();
    this.setLevels(levels);
  }

  private link() {
    const cell = 40, grid = new Map<string, Set<number>>();
    this.tracks.forEach((t, i) => { for (let k = 1; k < t.pts.length; k++) {
      const a = t.pts[k - 1]!, b = t.pts[k]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell) + 1;
      for (let j = 0; j <= n; j++) { const key = `${Math.floor((a[0] + ((b[0] - a[0]) * j) / n) / cell)},${Math.floor((a[1] + ((b[1] - a[1]) * j) / n) / cell)}`; (grid.get(key) ?? grid.set(key, new Set()).get(key)!).add(i); }
    } });
    this.tracks.forEach((t, i) => [t.pts[0]!, t.pts.at(-1)!].forEach((p, e) => {
      const near = new Set<number>();
      for (const dx of [-3, 3]) for (const dy of [-3, 3]) grid.get(`${Math.floor((p[0] + dx) / cell)},${Math.floor((p[1] + dy) / cell)}`)?.forEach((x) => near.add(x));
      for (const j of near) if (j !== i && this.tracks[j]!.cls < 6) { const q = project(this.tracks[j]!, p); if (q.d < 2) t.ends[e as 0 | 1].push({ road: j, s: q.s }); }
    }));
  }

  private build() {
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 10).rotateX(Math.PI / 2);
    const cabin = (l0: number, l1: number, h: number, w: number) => {
      const g = box(l0, h, w), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * (l1 / l0)); p.setZ(i, p.getZ(i) * 0.86); }
      g.computeVertexNormals(); return g;
    };
    const W: [number, number][] = [[1.35, 0.82], [1.35, -0.82], [-1.35, 0.82], [-1.35, -0.82]];
    const car = parts([
      [box(4.3, 0.55, 1.75), '#fff', 0, 0.62, 0], [cabin(2.5, 1.6, 0.58, 1.6), '#20262c', -0.2, 1.17, 0], [box(1.5, 0.05, 1.32), '#fff', -0.2, 1.48, 0],
      ...W.map(([x, z]) => [wheel, '#141414', x, 0.33, z] as [THREE.BufferGeometry, string, number, number, number]),
    ]);
    const van = parts([
      [box(3.5, 1.75, 1.95), '#fff', -0.75, 1.4, 0], [box(1.5, 0.85, 1.9), '#fff', 1.75, 0.93, 0], [cabin(1.5, 0.7, 0.85, 1.86), '#20262c', 1.6, 1.78, 0], [box(3.52, 0.12, 1.97), '#dddddd', -0.75, 0.75, 0],
      ...[[1.75, 0.9], [1.75, -0.9], [-1.6, 0.9], [-1.6, -0.9]].map(([x, z]) => [wheel, '#141414', x, 0.33, z] as [THREE.BufferGeometry, string, number, number, number]),
    ]);
    const lights = (f: number, r: number, y: number) => parts([
      [box(0.08, 0.16, 0.34), '#fff6d8', f, y, 0.6], [box(0.08, 0.16, 0.34), '#fff6d8', f, y, -0.6], [box(0.08, 0.16, 0.3), '#ff2010', r, y, 0.65], [box(0.08, 0.16, 0.3), '#ff2010', r, y, -0.65],
    ]);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 });
    const lm = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const [g, l, isVan] of [[car, lights(2.15, -2.15, 0.7), false], [van, lights(2.52, -2.52, 0.95), true]] as const) {
      const body = new THREE.InstancedMesh(g, mat, this.maxCars), light = new THREE.InstancedMesh(l, lm, this.maxCars);
      body.castShadow = true; body.frustumCulled = light.frustumCulled = false; body.count = light.count = 0;
      this.group.add(body, light);
      this.meshes.push({ body, light, van: isVan });
    }
  }

  setLevels(levels: number[]) {
    // Küçük değişimde araçlar yerinde kalır, yalnızca hızları değişir
    const changed = levels.filter((l, i) => l !== this.levels[i]).length;
    this.levels = levels;
    if (this.cars.length && changed < levels.length * 0.12) return;
    const want = this.tracks.map((t, i) => (t.cls > 5 || t.len < 18 ? 0 : (t.len / 1000) * LEVEL_DENSITY[levels[i]!]! * (t.cls >= 5 ? 0.35 : 1)));
    const total = want.reduce((a, b) => a + b, 0);
    this.scale = Math.min(1, this.maxCars / Math.max(1, total));
    this.cars = [];
    let n = 0;
    want.forEach((w, i) => {
      const t = this.tracks[i]!, k = w * this.scale, count = Math.floor(k) + (rnd(i + 3) < k % 1 ? 1 : 0);
      for (let c = 0; c < count && n < this.maxCars; c++, n++) {
        const dir = c % 2 ? 1 : -1, seed = rnd(n * 3.1 + i), van = rnd(n * 7.7) < 0.09;
        this.cars.push({ road: i, dir, s: ((c + 0.5 + (seed - 0.5) * 0.5) / count) * t.len, v: 0, lane: t.cls <= 3 && seed > 0.5 ? 1 : 0, van, len: van ? 5.6 : 4.6, x: 0, y: 0, ang: NaN, seed });
      }
    });
    this.paint(); this.step(0);
  }

  private paint() {
    const c = new THREE.Color();
    for (const m of this.meshes) {
      let k = 0;
      for (const car of this.cars) if (car.van === m.van) m.body.setColorAt(k++, c.set(car.van ? (car.seed < 0.75 ? VAN : '#f4f4f2') : CAR_COLORS[Math.floor(car.seed * CAR_COLORS.length)]!));
      m.body.count = m.light.count = k;
      if (m.body.instanceColor) m.body.instanceColor.needsUpdate = true;
    }
  }

  step(dt: number) {
    this.time += dt;
    const lanes = new Map<number, Car[]>();
    for (const c of this.cars) { const k = c.road * 4 + (c.dir > 0 ? 2 : 0) + c.lane; (lanes.get(k) ?? lanes.set(k, []).get(k)!).push(c); }
    for (const list of lanes.values()) {
      list.sort((a, b) => (b.s - a.s) * b.dir);
      list.forEach((c, i) => {
        const t = this.tracks[c.road]!;
        let target = SPEED[t.cls]! * LEVEL_SPEED[this.levels[c.road]!]! * (0.85 + c.seed * 0.3);
        const lead = list[i - 1];
        if (lead) { const gap = (lead.s - c.s) * c.dir - lead.len; target = Math.min(target, Math.max(0, (gap - 2) * 0.9)); }
        for (const st of t.stops) { const d = (st.s - c.s) * c.dir - 7; if (d > -1 && d < 30 && !isGreen(this.time, st.phase)) target = Math.min(target, Math.max(0, d * 0.7)); }
        const end = c.dir > 0 ? t.len - c.s : c.s;
        if (end < 14 && t.cls > 1) target = Math.min(target, 4.5);
        c.v += Math.max(-7 * dt, Math.min(2.6 * dt, target - c.v));
        c.s += c.v * c.dir * dt;
      });
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const k = [0, 0];
    for (const c of this.cars) {
      let t = this.tracks[c.road]!;
      if (c.s > t.len || c.s < 0) {
        const opts = t.ends[c.s > t.len ? 1 : 0];
        if (opts.length) {
          const o = opts[Math.floor(rnd(c.seed * 91 + this.time) * opts.length)]!;
          c.road = o.road; t = this.tracks[c.road]!;
          c.dir = o.s < 3 ? 1 : o.s > t.len - 3 ? -1 : rnd(this.time + c.seed) > 0.5 ? 1 : -1;
          c.s = Math.max(0.01, Math.min(t.len - 0.01, o.s)); c.lane = t.cls <= 3 && c.seed > 0.5 ? 1 : 0;
        } else { c.dir = c.dir > 0 ? -1 : 1; c.s = Math.max(0.01, Math.min(t.len - 0.01, c.s)); c.v = 0; }
      }
      let i = 1; while (i < t.cum.length - 1 && t.cum[i]! < c.s) i++;
      const a = t.pts[i - 1]!, b = t.pts[i]!, L = t.cum[i]! - t.cum[i - 1]! || 1, f = (c.s - t.cum[i - 1]!) / L;
      const dx = ((b[0] - a[0]) / L) * c.dir, dy = ((b[1] - a[1]) / L) * c.dir;
      const off = t.cls <= 3 ? HALF[t.cls]! * (c.lane ? 0.27 : 0.73) : HALF[t.cls]! * (t.cls === 5 ? 0.36 : 0.45);
      const x = a[0] + (b[0] - a[0]) * f + dy * off, y = a[1] + (b[1] - a[1]) * f - dx * off, ang = Math.atan2(dy, dx);
      if (Number.isNaN(c.ang)) { c.x = x; c.y = y; c.ang = ang; }
      // Dönüşleri yumuşat
      const e = 1 - Math.exp(-dt * 6);
      c.x += (x - c.x) * Math.max(e, Math.min(1, dt * c.v)); c.y += (y - c.y) * Math.max(e, Math.min(1, dt * c.v));
      if (Math.hypot(x - c.x, y - c.y) > 14) { c.x = x; c.y = y; }
      let da = ang - c.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); c.ang += da * e;
      const m = this.meshes[c.van ? 1 : 0]!, j = c.van ? 1 : 0;
      M.compose(pos.set(c.x, 0.12, -c.y), q.setFromAxisAngle(up, c.ang), one);
      m.body.setMatrixAt(k[j]!, M); m.light.setMatrixAt(k[j]!, M); k[j]!++;
    }
    for (const m of this.meshes) { m.body.instanceMatrix.needsUpdate = true; m.light.instanceMatrix.needsUpdate = true; }
  }
}
