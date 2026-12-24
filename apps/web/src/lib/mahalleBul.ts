import netUrl from '../data/net_sinirlar.json?url';
import type { Nokta } from './konum';

type Halka = [number, number][];
interface Alan { properties: { ilce: string; mahalle: string }; geometry: { type: 'Polygon'; coordinates: Halka[] } | { type: 'MultiPolygon'; coordinates: Halka[][] } }
let alanlar: Promise<Alan[]> | null = null;

/** Işın yöntemi: noktadan doğuya çizilen çizgi sınırı tek sayıda kesiyorsa nokta içeridedir. Delikler de aynı sayımla dışarıda kalır. */
export function icinde(lng: number, lat: number, halkalar: Halka[]): boolean {
  let ic = false;
  for (const h of halkalar) for (let i = 0, j = h.length - 1; i < h.length; j = i++) {
    const [x1, y1] = h[i]!, [x2, y2] = h[j]!;
    if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) ic = !ic;
  }
  return ic;
}

/** Noktanın mahallesi, "Kavacık, Beykoz". 12 ilçenin dışındaysa null. */
export async function mahalleBul(k: Nokta): Promise<string | null> {
  alanlar ??= fetch(netUrl).then((r) => r.json() as Promise<{ mahalle: { features: Alan[] } }>).then((d) => d.mahalle.features).catch((e) => { alanlar = null; throw e; });
  const a = (await alanlar).find(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((p) => icinde(k.lng, k.lat, p)));
  return a ? `${a.properties.mahalle}, ${a.properties.ilce}` : null;
}
