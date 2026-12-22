/**
 * Gerçek sokak fotoğrafları. Yalnızca başka uygulamada göstermeye izin veren kaynaklar kullanılır:
 * - Mapillary (CC BY-SA): ücretsiz erişim anahtarı ister
 * - Panoramax (açık lisans): anahtarsız
 * Google ve Yandex panoramaları indirilip dönüştürülemez; Google yalnızca kendi gömülü görüntüleyicisiyle açılır.
 */
export interface StreetPhoto {
  id: string; source: 'Mapillary' | 'Panoramax'; pano: boolean; lat: number; lon: number; heading: number;
  url: string; thumb: string; at: number; sequence: string; by?: string; page: string; license: string;
}

const KEY = { mapillary: 'tms.mapillary', google: 'tms.googleMaps' } as const;
const ENV = { mapillary: import.meta.env.VITE_MAPILLARY_TOKEN as string | undefined, google: import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined };
export const getKey = (k: keyof typeof KEY) => localStorage.getItem(KEY[k]) || ENV[k] || '';
export const setKey = (k: keyof typeof KEY, v: string) => (v.trim() ? localStorage.setItem(KEY[k], v.trim()) : localStorage.removeItem(KEY[k]));

export const distM = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 111_132);
const bboxAround = (lat: number, lon: number, r: number) => {
  const dy = r / 111_132, dx = r / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lon - dx, lat - dy, lon + dx, lat + dy].map((v) => v.toFixed(6)).join(',');
};
async function json<T>(url: string): Promise<T> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15_000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(String(r.status)); return await r.json() as T; } finally { clearTimeout(t); }
}

export interface MlyImage {
  id: string; is_pano?: boolean; compass_angle?: number; computed_compass_angle?: number; captured_at: number; sequence: string;
  geometry: { coordinates: [number, number] }; computed_geometry?: { coordinates: [number, number] };
  thumb_2048_url?: string; thumb_256_url?: string; creator?: { username?: string };
}
export const fromMapillary = (x: MlyImage): StreetPhoto => {
  const [lon, lat] = (x.computed_geometry ?? x.geometry).coordinates;
  return { id: 'm' + x.id, source: 'Mapillary', pano: !!x.is_pano, lat, lon, heading: x.computed_compass_angle ?? x.compass_angle ?? 0, url: x.thumb_2048_url ?? '', thumb: x.thumb_256_url ?? '', at: x.captured_at, sequence: x.sequence, by: x.creator?.username, page: `https://www.mapillary.com/app/?pKey=${x.id}&focus=photo`, license: 'CC BY-SA' };
};
export interface PnxItem {
  id: string; collection?: string; geometry: { coordinates: [number, number] };
  properties: { datetime: string; 'view:azimuth'?: number; 'pers:interior_orientation'?: { field_of_view?: number }; 'geovisio:producer'?: string };
  assets: Record<string, { href: string } | undefined>;
  links?: { rel: string; href: string }[];
}
export const fromPanoramax = (x: PnxItem): StreetPhoto => {
  const [lon, lat] = x.geometry.coordinates;
  return { id: 'p' + x.id, source: 'Panoramax', pano: x.properties['pers:interior_orientation']?.field_of_view === 360, lat, lon, heading: x.properties['view:azimuth'] ?? 0, url: (x.assets.sd ?? x.assets.hd)?.href ?? '', thumb: x.assets.thumb?.href ?? '', at: Date.parse(x.properties.datetime), sequence: x.collection ?? x.id, by: x.properties['geovisio:producer'], page: `https://api.panoramax.xyz/?focus=pic&pic=${x.id}`, license: x.links?.find((l) => l.rel === 'license')?.href.match(/by-sa/i) ? 'CC BY-SA' : 'açık lisans' };
};

export interface PhotoResult { photos: StreetPhoto[]; failed: string[] }

/** Noktanın çevresindeki fotoğraflar; 360° olanlar ve yakın olanlar önde */
async function photosWithin(lat: number, lon: number, radius: number): Promise<PhotoResult> {
  const token = getKey('mapillary'), bbox = bboxAround(lat, lon, radius), failed: string[] = [];
  const mly = token ? json<{ data: MlyImage[] }>(`https://graph.mapillary.com/images?access_token=${encodeURIComponent(token)}&bbox=${bbox}&limit=300&fields=id,is_pano,compass_angle,computed_compass_angle,captured_at,sequence,geometry,computed_geometry,thumb_2048_url,thumb_256_url,creator`)
    .then((r) => r.data.map(fromMapillary)).catch(() => { failed.push('Mapillary'); return []; }) : Promise.resolve([]);
  const pnx = json<{ features: PnxItem[] }>(`https://api.panoramax.xyz/api/search?bbox=${bbox}&limit=300`)
    .then((r) => r.features.map(fromPanoramax)).catch(() => { failed.push('Panoramax'); return []; });
  const all = (await Promise.all([mly, pnx])).flat().filter((p) => p.url);
  const here = { lat, lon };
  return { failed, photos: all.sort((x, y) => Number(y.pano) - Number(x.pano) || distM(x, here) - distM(y, here)) };
}
/** Yakından başlar; 360° fotoğraf çıkmazsa çemberi büyütür */
export async function findPhotos(lat: number, lon: number): Promise<PhotoResult> {
  let last: PhotoResult = { photos: [], failed: [] };
  for (const r of [70, 200, 600]) {
    const now = await photosWithin(lat, lon, r);
    if (now.photos.length || !last.photos.length) last = now;
    if (now.photos.some((p) => p.pano) || now.failed.includes('Panoramax')) break;
  }
  return last;
}

/** Seçilen fotoğrafla aynı çekim turundakiler, çekim sırasıyla: art arda oynatınca sokakta ilerlenir */
export const sequenceOf = (all: StreetPhoto[], p: StreetPhoto) => all.filter((x) => x.sequence === p.sequence && x.pano === p.pano).sort((a, b) => a.at - b.at);

export const googleEmbed = (key: string, lat: number, lon: number, heading: number) =>
  `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(key)}&location=${lat.toFixed(6)},${lon.toFixed(6)}&heading=${Math.round(((heading + 180) % 360) - 180)}&fov=90&language=tr`;
export const googleLink = (lat: number, lon: number, heading: number) =>
  `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}&heading=${Math.round(((heading + 180) % 360) - 180)}`;
export const yandexLink = (lat: number, lon: number) =>
  `https://yandex.com.tr/harita/?ll=${lon.toFixed(6)}%2C${lat.toFixed(6)}&z=18&l=stv%2Csta&panorama%5Bpoint%5D=${lon.toFixed(6)}%2C${lat.toFixed(6)}`;
