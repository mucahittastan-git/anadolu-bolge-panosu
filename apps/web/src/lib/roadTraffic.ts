/** 3D görünümde yol başına yoğunluk: İBB canlı verisi varsa o, yoksa saate göre tahmin. */
import { fetchSegmentLevels, fetchSegments } from './traffic';
import { toLocal, type Mahalle3D, type Pt } from './mahalle3d';

export interface RoadTraffic { source: 'canli' | 'tahmin'; levels: number[]; at?: string; matched: number }

export const istanbulHour = (d = new Date()) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  return Number(p.find((x) => x.type === 'hour')!.value) + Number(p.find((x) => x.type === 'minute')!.value) / 60;
};

/** Saat eğrisi: sabah 8-9 ve akşam 17-19 zirve */
const curve = (h: number) => {
  const g = (c: number, w: number) => Math.exp(-(((h - c) / w) ** 2));
  return Math.min(1, 0.08 + 0.75 * g(8.4, 1.4) + 0.95 * g(18.2, 2) + 0.45 * g(13, 3.5));
};
/** cls 0..6 (0 otoyol), r 0..1 yol başına sabit değişkenlik → yoğunluk sınıfı 1..5 */
export function estimateLevel(cls: number, hour: number, r: number) {
  const w = [0.95, 1, 0.95, 0.85, 0.65, 0.35, 0.15][cls] ?? 0.3;
  return Math.max(1, Math.min(5, Math.round(1 + 4 * curve(hour) * w * (0.7 + 0.5 * r))));
}
export const estimate = (m: Mahalle3D, hour = istanbulHour()): RoadTraffic => {
  const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return ((h >>> 0) % 1000) / 1000; };
  return { source: 'tahmin', matched: 0, levels: m.roads.map((r) => estimateLevel(r.cls, hour, hash(r.name || String(r.pts[0])))) };
};

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** İBB yol parçalarını mahalle yollarına konumla eşler. Ölçüm olmayan ara sokaklar tahminde kalır. */
export async function liveTraffic(m: Mahalle3D): Promise<RoadTraffic> {
  const [segs, now] = await Promise.all([fetchSegments(), fetchSegmentLevels()]);
  const xs = m.border.flat();
  const x0 = Math.min(...xs.map((p) => p[0])) - 50, x1 = Math.max(...xs.map((p) => p[0])) + 50;
  const y0 = Math.min(...xs.map((p) => p[1])) - 50, y1 = Math.max(...xs.map((p) => p[1])) + 50;
  const near: { c: number; pts: Pt[] }[] = [];
  for (const s of segs) {
    const c = now.level.get(s.id);
    if (!c) continue;
    const pts = s.pts.map(([lat, lon]) => toLocal(m.origin, lon!, lat!));
    if (pts.some((p) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1)) near.push({ c, pts });
  }
  const base = estimate(m);
  let matched = 0;
  const levels = m.roads.map((r, i) => {
    if (r.cls > 5) return base.levels[i]!;
    const probes = [r.pts[Math.floor(r.pts.length / 2)]!, r.pts[0]!, r.pts.at(-1)!];
    let best = 0, votes = 0;
    for (const s of near) {
      let hit = 0;
      for (const p of probes) for (let k = 1; k < s.pts.length; k++) if (segDist(p, s.pts[k - 1]!, s.pts[k]!) < 14) { hit++; break; }
      // Dik kesişen yolla eşleşmesin: en az iki nokta yakın olmalı. Çift yönlüde yoğun yön gösterilir.
      if (hit >= 2) { votes++; best = Math.max(best, s.c); }
    }
    if (votes) matched++;
    return votes ? best : base.levels[i]!;
  });
  if (!matched) return base;
  return { source: 'canli', levels, at: now.at, matched };
}
