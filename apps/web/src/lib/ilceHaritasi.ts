/** Bir ilçenin mahallelerini ekran pikseline oturtan basit izdüşüm (SVG için) */
type Pt = [number, number];
export type Box = [number, number, number, number];
const rings = (g: GeoJSON.Geometry): Pt[][] =>
  g.type === 'Polygon' ? g.coordinates as Pt[][] : g.type === 'MultiPolygon' ? (g.coordinates as Pt[][][]).flat() : [];

export function boxOf(gs: GeoJSON.Geometry[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of gs) for (const r of rings(g)) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
}

/** Kutuyu w×h alana ortalar; top: üstteki ipucu satırının payı */
export function fitTo([x0, y0, x1, y1]: Box, w: number, h: number, pad = 20, top = 0) {
  const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const s = Math.max(0, Math.min((w - 2 * pad) / ((x1 - x0) * kx), (h - 2 * pad - top) / (y1 - y0)));
  const ox = (w - (x1 - x0) * kx * s) / 2, oy = top + (h - top - (y1 - y0) * s) / 2;
  return ([x, y]: Pt): Pt => [ox + (x - x0) * kx * s, oy + (y1 - y) * s];
}

export const pathOf = (g: GeoJSON.Geometry, to: (p: Pt) => Pt) =>
  rings(g).map((r) => 'M' + r.map((p) => to(p).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z').join('');
