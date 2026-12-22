import * as THREE from 'three';
import type { Building, Pt } from '../lib/mahalle3d';

/** Dünya: x doğu, y yukarı, z güney (kuzey = -z) */
export const area2 = (p: Pt[]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j]![0] * p[i]![1] - p[i]![0] * p[j]![1]); return a; };
export const ccw = (p: Pt[]) => (area2(p) < 0 ? [...p].reverse() : p);

export function flatPolygons(list: { pts: Pt[]; y: number; color: THREE.ColorRepresentation }[]) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  for (const { pts, y, color } of list) {
    const r = ccw(pts);
    if (r.length < 3) continue;
    const base = pos.length / 3;
    c.set(color);
    for (const [x, n] of r) { pos.push(x, y, -n); col.push(c.r, c.g, c.b); }
    for (const t of THREE.ShapeUtils.triangulateShape(r.map(([x, n]) => new THREE.Vector2(x, n)), [])) idx.push(base + t[0]!, base + t[1]!, base + t[2]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/** Yol şeridi: gönyeli birleşim, uçlarda yuvarlak kapak. ruv = (eksenden uzaklık m, boyuna m), rinfo = (yarı genişlik, sınıf, sıra) */
export function ribbons(list: { pts: Pt[]; half: number; y: number; cls: number; id: number }[]) {
  const pos: number[] = [], uv: number[] = [], info: number[] = [], idx: number[] = [];
  const put = (x: number, n: number, y: number, a: number, b: number, h: number, c: number, i: number) => { pos.push(x, y, -n); uv.push(a, b); info.push(h, c, i); };
  for (const { pts, half, y, cls, id } of list) {
    const p = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1]![0], q[1] - pts[i - 1]![1]) > 0.05);
    if (p.length < 2) continue;
    let along = 0;
    const base = pos.length / 3;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[Math.min(p.length - 1, i + 1)]!;
      let d1x = b[0] - a[0], d1y = b[1] - a[1], d2x = c[0] - b[0], d2y = c[1] - b[1];
      const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
      along += l1;
      if (l1) { d1x /= l1; d1y /= l1; } if (l2) { d2x /= l2; d2y /= l2; }
      if (!l1) { d1x = d2x; d1y = d2y; } if (!l2) { d2x = d1x; d2y = d1y; }
      let nx = -(d1y + d2y), ny = d1x + d2x;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const k = Math.min(2, 1 / Math.max(0.35, nx * -d1y + ny * d1x));
      put(b[0] + nx * half * k, b[1] + ny * half * k, y, -half, along, half, cls, id);
      put(b[0] - nx * half * k, b[1] - ny * half * k, y, half, along, half, cls, id);
      if (i) { const o = base + i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); }
    }
    for (const e of [p[0]!, p.at(-1)!]) {
      const o = pos.length / 3;
      put(e[0], e[1], y, 0, -1, half, 9, id);
      for (let s = 0; s <= 10; s++) { const t = (s / 10) * Math.PI * 2; put(e[0] + Math.cos(t) * half, e[1] + Math.sin(t) * half, y, 0, -1, half, 9, id); if (s) idx.push(o, o + s, o + s + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ruv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('rinfo', new THREE.Float32BufferAttribute(info, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

const WALLS = [
  ['#e8dcc6', '#dfc9a4', '#efe7da', '#d9b8a0', '#cdd3cf', '#e3c4b2', '#c9bca8', '#f0ead9', '#d6c7d0', '#b9c5cc', '#e6d3a8', '#d2a48c'],
  ['#c4cbd2', '#aab4bd', '#d8d8d4', '#b6bfc2'],
  ['#e8c9a0', '#dcd6c4', '#c9d6df'],
  ['#e6e2d8', '#d9d4c7'],
  ['#b8b3a8', '#a7a49b', '#c2bbae'],
];
const TILES = ['#a5492f', '#b4553a', '#93422d', '#ac5a40'];
const FLAT = ['#8d8b87', '#9a9791', '#7e7f80', '#a39c90'];
export const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Bütün binalar tek geometri. fuv = (pencere aksı, yükseklik), finfo = (aks genişliği, bina yüksekliği, tür, tohum); çatıda aks 0 */
export function buildingsGeometry(list: Building[], nearRoad: (p: Pt) => boolean, detail = true) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], fuv: number[] = [], info: number[] = [], idx: number[] = [];
  const wall = new THREE.Color(), roof = new THREE.Color();
  const v = (x: number, y: number, n: number, nx: number, ny: number, nn: number, c: THREE.Color, u: number, w: number, i: [number, number, number, number]) => {
    pos.push(x, y, -n); nor.push(nx, ny, -nn); col.push(c.r, c.g, c.b); fuv.push(u, w); info.push(...i);
  };
  list.forEach((b, bi) => {
    const p = ccw(b.pts), n = p.length;
    if (n < 3) return;
    const s = rnd(bi + p[0]![0]), s2 = rnd(bi * 1.7 + p[0]![1]);
    const pal = WALLS[b.kind]!;
    wall.set(pal[Math.floor(s * pal.length)]!).multiplyScalar(0.86 + s2 * 0.18);
    const a = Math.abs(area2(p)) / 2;
    const cx = p.reduce((q, r) => q + r[0], 0) / n, cy = p.reduce((q, r) => q + r[1], 0) / n;
    const shop = b.kind === 0 && b.h > 7 && nearRoad([cx, cy]) ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const q = p[i]!, r = p[(i + 1) % n]!;
      const dx = r[0] - q[0], dy = r[1] - q[1], L = Math.hypot(dx, dy);
      if (L < 0.05) continue;
      const nx = dy / L, nn = -dx / L;
      const bays = L < 2.2 || b.kind === 4 ? 0 : Math.max(1, Math.round(L / (b.kind === 1 ? 4.2 : 2.7 + s * 0.8)));
      const t: [number, number, number, number] = [bays ? L / bays : 0, b.h, b.kind + shop * 10, s];
      const o = pos.length / 3;
      v(q[0], 0, q[1], nx, 0, nn, wall, 0, 0, t); v(r[0], 0, r[1], nx, 0, nn, wall, bays, 0, t);
      v(r[0], b.h, r[1], nx, 0, nn, wall, bays, b.h, t); v(q[0], b.h, q[1], nx, 0, nn, wall, 0, b.h, t);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    let convex = true;
    for (let i = 0; i < n && convex; i++) { const q = p[i]!, r = p[(i + 1) % n]!, w = p[(i + 2) % n]!; if ((r[0] - q[0]) * (w[1] - r[1]) - (r[1] - q[1]) * (w[0] - r[0]) < -0.6) convex = false; }
    const pitched = detail && b.kind === 0 && convex && n <= 8 && a < 520 && b.h < 22 && s2 > 0.22;
    const flatInfo: [number, number, number, number] = [0, b.h, b.kind, s];
    if (pitched) {
      roof.set(TILES[Math.floor(s2 * 97) % TILES.length]!);
      const rise = Math.min(3, Math.sqrt(a) * 0.17), k = 0.3, ov = 1.05;
      const lo = p.map(([x, y]) => [cx + (x - cx) * ov, cy + (y - cy) * ov] as Pt), hi = p.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as Pt);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, q = lo[i]!, r = lo[j]!, e = hi[i]!, f = hi[j]!;
        const L = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, nx = (r[1] - q[1]) / L, nn = -(r[0] - q[0]) / L;
        const o = pos.length / 3;
        v(q[0], b.h, q[1], nx * 0.5, 0.86, nn * 0.5, roof, 0, 0, flatInfo); v(r[0], b.h, r[1], nx * 0.5, 0.86, nn * 0.5, roof, 0, 0, flatInfo);
        v(f[0], b.h + rise, f[1], nx * 0.5, 0.86, nn * 0.5, roof, 0, 0, flatInfo); v(e[0], b.h + rise, e[1], nx * 0.5, 0.86, nn * 0.5, roof, 0, 0, flatInfo);
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      }
      const o = pos.length / 3;
      for (const [x, y] of hi) v(x, b.h + rise, y, 0, 1, 0, roof, 0, 0, flatInfo);
      for (let i = 1; i < n - 1; i++) idx.push(o, o + i, o + i + 1);
    } else {
      roof.set(b.kind === 3 ? '#8fa3a8' : FLAT[Math.floor(s2 * 91) % FLAT.length]!);
      const o = pos.length / 3;
      for (const [x, y] of p) v(x, b.h, y, 0, 1, 0, roof, 0, 0, flatInfo);
      for (const t of THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), [])) idx.push(o + t[0]!, o + t[1]!, o + t[2]!);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('fuv', new THREE.Float32BufferAttribute(fuv, 2));
  g.setAttribute('finfo', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  return g;
}

/** Köşe renkli parçaları tek geometride birleştirir */
export function parts(list: [THREE.BufferGeometry, THREE.ColorRepresentation, number, number, number][]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  for (const [g0, color, x, y, z] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
