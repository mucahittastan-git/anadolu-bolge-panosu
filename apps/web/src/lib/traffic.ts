/**
 * İBB Ulaşım Yönetim Merkezi (UYM) açık servisleri, doğrudan tarayıcıdan.
 *
 * - TrafficIndex_Sc1_Cont: İBB'nin resmî trafik yoğunluk indeksi (İstanbul, Anadolu, Avrupa).
 * - SegmentData: ~11.000 yol parçasının anlık hızı (V, km/s) ve yoğunluk sınıfı (C).
 *   C: 1 Serbest, 2 Açık, 3 Akıcı, 4 Yoğun, 5 Çok yoğun (İBB yoğunluk haritası lejantı).
 * - Segments/0: yol parçalarının geometrisi. İlçe ataması bir kez hesaplanır ve 7 gün saklanır.
 * - Camera: İBB trafik kameraları (konum, canlı yayın adresi, anlık görüntü).
 *
 * Servisler Türkiye dışından gelen bağlantıları kesebilir; bu durumda arayüz uyarı gösterir.
 */
import type { FeatureCollection, Geometry, Position } from 'geojson';

const TKM = 'https://tkmservices.ibb.gov.tr/web/api';
const GEO_KEY = 'tms.trafik.segmentIlce.v1';
const GEO_TTL = 7 * 24 * 3600e3;

export interface TrafficIndex { TI: number; TI_An: number; TI_Av: number }

export const LEVELS = [
  { c: 1, label: 'Serbest', color: '#77b791' },
  { c: 2, label: 'Açık', color: '#4d8463' },
  { c: 3, label: 'Akıcı', color: '#f9a346' },
  { c: 4, label: 'Yoğun', color: '#d85050' },
  { c: 5, label: 'Çok yoğun', color: '#842320' },
] as const;

/** Yoğunluk yüzdesine katkı: serbest/açık 0, akıcı çeyrek, yoğun dörtte üç, çok yoğun tam.
 *  Bu ağırlıklarla şehir geneli değer İBB'nin resmî indeksiyle aynı düzeyde çıkıyor. */
const WEIGHT: Record<number, number> = { 1: 0, 2: 0, 3: 0.25, 4: 0.75, 5: 1 };

export function statusOf(pct: number) {
  if (pct < 10) return { label: 'Açık', color: '#4d8463' };
  if (pct < 25) return { label: 'Akıcı', color: '#e0a100' };
  if (pct < 40) return { label: 'Yoğun', color: '#d85050' };
  return { label: 'Çok yoğun', color: '#842320' };
}

async function getJson<T>(path: string, timeoutMs = 30000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(TKM + path, { headers: { Accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new Error(`İBB servisi ${r.status} döndü`);
    return (await r.json()) as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('İBB servisi zamanında yanıt vermedi');
    throw new Error('İBB trafik servisine ulaşılamadı');
  } finally { clearTimeout(t); }
}

export const fetchIndex = () => getJson<TrafficIndex>('/TrafficData/v1/TrafficIndex_Sc1_Cont');

/* ---------- Coğrafya yardımcıları ---------- */

type Ring = Position[];
interface DistrictShape { id: number; polys: Ring[][]; bbox: [number, number, number, number] }

function shapes(fc: FeatureCollection<Geometry, { id: number }>): DistrictShape[] {
  return fc.features.map((f) => {
    const g = f.geometry;
    const polys: Ring[][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    let a = 180, b = 90, c = -180, d = -90;
    for (const p of polys) for (const [x, y] of p[0]!) { if (x! < a) a = x!; if (y! < b) b = y!; if (x! > c) c = x!; if (y! > d) d = y!; }
    return { id: Number(f.properties?.id ?? f.id), polys, bbox: [a, b, c, d] };
  });
}

function inRing(x: number, y: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!; const [xj, yj] = ring[j]!;
    if ((yi! > y) !== (yj! > y) && x < ((xj! - xi!) * (y - yi!)) / (yj! - yi!) + xi!) inside = !inside;
  }
  return inside;
}

export function districtAt(list: DistrictShape[], lon: number, lat: number): number | null {
  for (const s of list) {
    const [a, b, c, d] = s.bbox;
    if (lon < a || lon > c || lat < b || lat > d) continue;
    for (const p of s.polys) if (inRing(lon, lat, p[0]!) && !p.slice(1).some((h) => inRing(lon, lat, h))) return s.id;
  }
  return null;
}

const toRad = Math.PI / 180;
function meters(pts: number[][]) {
  let m = 0;
  for (let i = 1; i < pts.length; i++) {
    const [la1, lo1] = pts[i - 1]!; const [la2, lo2] = pts[i]!;
    const dx = (lo2! - lo1!) * Math.cos(((la1! + la2!) / 2) * toRad); const dy = la2! - la1!;
    m += Math.sqrt(dx * dx + dy * dy) * 111_320;
  }
  return m;
}

/* ---------- Yol parçası → ilçe eşlemesi (önbellekli) ---------- */

/** segmentId → [ilçeId, uzunluk m] ; yalnızca panodaki ilçelerin içindekiler */
type SegMap = Record<number, [number, number]>;

/** Yol parçalarının geometrisi ([enlem, boylam]); büyük olduğu için oturumda bir kez indirilir */
let segCache: Promise<{ id: number; pts: number[][] }[]> | null = null;
export function fetchSegments() {
  segCache ??= getJson<{ S: number; G: string }[]>('/TrafficData/v3/Segments/0', 90000).then((list) => list.flatMap((s) => {
    try { const pts = JSON.parse(s.G) as number[][]; return Array.isArray(pts) && pts.length >= 2 ? [{ id: s.S, pts }] : []; } catch { return []; }
  }));
  segCache.catch(() => { segCache = null; });
  return segCache;
}
/** Yol parçası → anlık yoğunluk sınıfı (1-5) */
export async function fetchSegmentLevels() {
  const j = await getJson<{ Date: string; Data: { S: number; C: number }[] }>('/TrafficData/v4/SegmentData');
  return { at: j.Date, level: new Map((j.Data ?? []).filter((x) => x.C >= 1 && x.C <= 5).map((x) => [x.S, x.C])) };
}

export async function segmentDistricts(fc: FeatureCollection<Geometry, { id: number }>): Promise<SegMap> {
  try {
    const raw = localStorage.getItem(GEO_KEY);
    if (raw) { const c = JSON.parse(raw) as { t: number; m: SegMap }; if (Date.now() - c.t < GEO_TTL) return c.m; }
  } catch { /* bozuk önbellek yok sayılır */ }
  const list = shapes(fc);
  const m: SegMap = {};
  for (const { id: sid, pts } of await fetchSegments()) {
    const mid = pts[Math.floor(pts.length / 2)]!;
    const id = districtAt(list, mid[1]!, mid[0]!);
    if (id != null) m[sid] = [id, Math.round(meters(pts))];
  }
  try { localStorage.setItem(GEO_KEY, JSON.stringify({ t: Date.now(), m })); } catch { /* kota dolu olabilir */ }
  return m;
}

export interface DistrictTraffic {
  districtId: number;
  pct: number;            // tahmini yoğunluk %
  speed: number;          // uzunluk ağırlıklı ortalama hız (km/s)
  km: number;             // verisi olan yol uzunluğu
  segments: number;
  share: Record<number, number>; // sınıf → uzunluk payı (0-1)
}

export interface TrafficSnapshot { at: string; byDistrict: Map<number, DistrictTraffic> }

export async function fetchDistrictTraffic(segMap: SegMap): Promise<TrafficSnapshot> {
  const j = await getJson<{ Date: string; Data: { S: number; V: number; C: number }[] }>('/TrafficData/v4/SegmentData');
  const acc = new Map<number, { len: number; w: number; v: number; n: number; cls: Record<number, number> }>();
  for (const x of j.Data ?? []) {
    const hit = segMap[x.S];
    if (!hit || !(x.C >= 1 && x.C <= 5)) continue;
    const [id, len] = hit;
    const a = acc.get(id) ?? { len: 0, w: 0, v: 0, n: 0, cls: {} };
    a.len += len; a.w += len * WEIGHT[x.C]!; a.v += len * x.V; a.n++;
    a.cls[x.C] = (a.cls[x.C] ?? 0) + len;
    acc.set(id, a);
  }
  const byDistrict = new Map<number, DistrictTraffic>();
  for (const [id, a] of acc) {
    const share: Record<number, number> = {};
    for (const k in a.cls) share[k] = a.cls[k]! / a.len;
    byDistrict.set(id, { districtId: id, pct: Math.round((a.w / a.len) * 100), speed: Math.round(a.v / a.len), km: a.len / 1000, segments: a.n, share });
  }
  return { at: j.Date, byDistrict };
}

/* ---------- Kameralar ---------- */

export interface Camera {
  id: string; name: string; lat: number; lon: number; districtId: number | null;
  video: string; image?: string; kind: 'trafik' | 'turistik';
}

/** İBB turistik kameralarından Anadolu Yakası'ndakiler (kamerayayin.ibb.istanbul, tarayıcıdan oynatılabiliyor) */
const TOURIST: Omit<Camera, 'districtId'>[] = [
  { id: 't-kizkulesi', name: 'Kız Kulesi', lat: 41.0211, lon: 29.0041, video: 'https://kamerayayin.ibb.istanbul/turistikcam/kizkulesi.stream/playlist.m3u8', kind: 'turistik' },
  { id: 't-salacak', name: 'Salacak', lat: 41.0228, lon: 29.0083, video: 'https://kamerayayin.ibb.istanbul/turistikcam/salacak.stream/playlist.m3u8', kind: 'turistik' },
  { id: 't-buyukcamlica', name: 'Büyük Çamlıca', lat: 41.0272, lon: 29.0686, video: 'https://kamerayayin.ibb.istanbul/turistikcam/buyukcamlica.stream/playlist.m3u8', kind: 'turistik' },
  { id: 't-anadoluhisari', name: 'Anadolu Hisarı', lat: 41.0823, lon: 29.0669, video: 'https://kamerayayin.ibb.istanbul/turistikcam/anadoluhisari.stream/playlist.m3u8', kind: 'turistik' },
  { id: 't-dragos', name: 'Dragos sahili', lat: 40.9035, lon: 29.1525, video: 'https://kamerayayin.ibb.istanbul/turistikcam/dragos.stream/playlist.m3u8', kind: 'turistik' },
];
/** Kıyıdaki turistik kameralar ilçe sınırının dışına (denize) düşerse bağlı oldukları ilçe */
const TOURIST_DISTRICT: Record<string, string> = { 't-kizkulesi': 'Üsküdar', 't-salacak': 'Üsküdar', 't-anadoluhisari': 'Beykoz', 't-dragos': 'Kartal', 't-buyukcamlica': 'Üsküdar' };

/** Trafik kamerasının anlık kareleri (İBB her kamera için 3 kare yayımlıyor) */
export const cameraFrames = (c: Camera) => (c.image ? [0, 1, 2].map((i) => c.image!.replace(/pno=\d/, `pno=${i}`)) : []);
export const UYM_MAP = 'https://uym.ibb.gov.tr/yharita6/';

const titleCase = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/(^|[\s.(/-])(\p{L})/gu, (_, p: string, c: string) => p + c.toLocaleUpperCase('tr-TR'));

export async function fetchCameras(fc: FeatureCollection<Geometry, { id: number }>): Promise<Camera[]> {
  const list = shapes(fc);
  const raw = await getJson<{ ID: number; Name: string; XCoord: string; YCoord: string; VideoURL_SSL?: string; VideoURL?: string; Images?: string[] }[]>('/IntensityMap/v1/Camera');
  const traffic: Camera[] = [];
  for (const c of raw) {
    const lon = Number(c.XCoord), lat = Number(c.YCoord);
    if (!lat || !lon) continue;
    const districtId = districtAt(list, lon, lat);
    if (districtId == null) continue;
    traffic.push({ id: 'k' + c.ID, name: titleCase(c.Name.trim().replace(/^\d+\s+/, '')), lat, lon, districtId, video: c.VideoURL_SSL || c.VideoURL || '', image: c.Images?.[0], kind: 'trafik' });
  }
  const have = new Set(traffic.map((c) => c.name.toLocaleLowerCase('tr-TR')));
  const byName = new Map(fc.features.map((f) => [String((f.properties as { name?: string })?.name), Number(f.properties?.id ?? f.id)]));
  const tourist = TOURIST.map((t) => ({ ...t, districtId: districtAt(list, t.lon, t.lat) ?? byName.get(TOURIST_DISTRICT[t.id] ?? '') ?? null }))
    .filter((t) => t.districtId != null && !have.has(t.name.toLocaleLowerCase('tr-TR')));
  return [...tourist, ...traffic.sort((a, b) => a.name.localeCompare(b.name, 'tr'))];
}
