/**
 * KM takibi (prototip). Kayıtlar tarayıcıda tutulur: metin localStorage'da, fotoğraflar IndexedDB'de.
 * 1-15 Aralık geçmişi örnek (uydurma) veridir: kişi ve plakalar panodan, KM değerleri rastgele (src/data/km_ornek.json).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import history from '../data/km_ornek.json';

export type Phase = 'start' | 'end';
export type Review = 'onay' | 'itiraz' | null;

export interface KmRecord {
  key: string;            // KİŞİ|TARİH
  who: string;            // ad soyad, büyük harf (Excel ile aynı)
  date: string;           // YYYY-MM-DD (İstanbul)
  plate: string;
  izin?: boolean;
  startKm: number | null;
  endKm: number | null;
  startAt?: string; endAt?: string;
  startPhoto?: string; endPhoto?: string;   // IndexedDB anahtarı
  startNote?: string; endNote?: string;
  startEdited?: boolean; endEdited?: boolean;   // fotoğraftan okunandan farklı yazıldı ya da sonradan düzeltildi
  source: 'excel' | 'uygulama';
  review?: Review;
}

/* ---------- yardımcılar ---------- */
export const upperTr = (s: string) => s.trim().toLocaleUpperCase('tr-TR');
export const plateKey = (p: string | null | undefined) => (p ?? '').replace(/\s+/g, '').toLocaleUpperCase('tr-TR');
export const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
export const fmtKm = (n: number | null | undefined) => (n == null ? '—' : new Intl.NumberFormat('tr-TR').format(n));
export const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
export const fmtTime = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '');

const BASE: KmRecord[] = (history as [string, string, string, number | 'IZIN' | null, number | 'IZIN' | null][]).map(([who, date, plate, s, e]) => ({
  key: `${who}|${date}`, who, date, plate,
  izin: s === 'IZIN' || e === 'IZIN',
  startKm: typeof s === 'number' ? s : null, endKm: typeof e === 'number' ? e : null, source: 'excel',
}));

/* ---------- kurallar ---------- */
export const RULES = {
  maxDaily: 400,          // bir slotta bunun üstü açıklama ister
  minDaily: 5,            // bunun altı açıklama ister
  gapInfo: 30,            // son KM ile başlangıç arası bundan fazlaysa listede "iş dışı kullanım" görünür (engel değil)
  gapWarn: 3000,          // bunun üstü büyük olasılıkla yazım hatası; kurye uyarılır, engellenmez
};

interface Store {
  records: Record<string, KmRecord>;     // uygulamadan girilen / değiştirilen kayıtlar
  upsert: (r: KmRecord) => void;
  setReview: (key: string, review: Review) => void;
  reset: () => void;
}

export const useKmStore = create<Store>()(persist((set, get) => ({
  records: {},
  upsert: (r) => set({ records: { ...get().records, [r.key]: r } }),
  setReview: (key, review) => {
    const cur = get().records[key] ?? BASE.find((b) => b.key === key);
    if (cur) set({ records: { ...get().records, [key]: { ...cur, review } } });
  },
  reset: () => { set({ records: {} }); void clearPhotos(); },
}), { name: 'tms-km-v1' }));

/** Excel geçmişi + uygulama kayıtları, tarih sırasıyla */
export function allRecords(app: Record<string, KmRecord>): KmRecord[] {
  const m = new Map(BASE.map((b) => [b.key, b]));
  for (const r of Object.values(app)) m.set(r.key, r);
  return [...m.values()].sort((a, b) => (a.date === b.date ? a.who.localeCompare(b.who, 'tr') : a.date.localeCompare(b.date)));
}

/**
 * Aynı aracın bu tarihten önceki son KM'si (bitiş yoksa o günün başlangıcı).
 * Sayaç araca aittir: plaka varsa yalnızca plakaya bakılır, araç değiştiren kurye eski aracının KM'sine takılmaz.
 */
export function lastKm(all: KmRecord[], who: string, plate: string, beforeDate: string): { km: number; date: string } | undefined {
  const p = plateKey(plate);
  let best: KmRecord | undefined;
  for (const r of all) {
    if (r.date >= beforeDate || (r.endKm ?? r.startKm) == null) continue;
    if (p ? plateKey(r.plate) !== p : r.who !== who) continue;
    if (!best || r.date > best.date) best = r;
  }
  return best && { km: (best.endKm ?? best.startKm)!, date: best.date };
}

/** Kişinin geçmiş ortalama günlük km'si */
export function avgDaily(all: KmRecord[], who: string) {
  const d = all.filter((r) => r.who === who && r.startKm != null && r.endKm != null && r.endKm > r.startKm).map((r) => r.endKm! - r.startKm!);
  return d.length ? Math.round(d.reduce((s, x) => s + x, 0) / d.length) : null;
}

export interface Check { ok: boolean; error?: string; warn?: string; info?: string; needNote: boolean }

const bad = (error: string): Check => ({ ok: false, error, needNote: false });
const valid = (km: number | null): km is number => km != null && Number.isInteger(km) && km > 0 && km <= 3_000_000;

/** Başlangıç, aracın son KM'sinden az olamaz. Fazla olabilir: araç taşımacının kendisinindir, iş dışında da kullanılır. */
export function checkStart(all: KmRecord[], who: string, plate: string, date: string, km: number | null): Check {
  if (!valid(km)) return bad('Geçerli bir kilometre yaz.');
  const prev = lastKm(all, who, plate, date);
  if (!prev) return { ok: true, needNote: false };
  const gap = km - prev.km;
  if (gap < 0) return bad(`Aracın son KM'si ${fmtKm(prev.km)} (${fmtDate(prev.date)}). Başlangıç bundan az olamaz, fotoğrafa bakıp düzelt.`);
  if (gap > RULES.gapWarn) return { ok: true, warn: `Son KM'den ${fmtKm(gap)} km fazla. Bir hane yanlış olabilir, fotoğrafa bakıp kontrol et.`, needNote: false };
  return { ok: true, info: gap > 0 ? `Son KM'den ${fmtKm(gap)} km fazla (iş dışı kullanım).` : undefined, needNote: false };
}

export function checkEnd(all: KmRecord[], rec: KmRecord, km: number | null): Check {
  if (!valid(km)) return bad('Geçerli bir kilometre yaz.');
  if (rec.startKm == null) return bad('Önce başlangıç KM girilmeli.');
  const diff = km - rec.startKm;
  if (diff < 0) return bad(`Bitiş KM, başlangıçtan (${fmtKm(rec.startKm)}) az olamaz. Fotoğrafa bakıp düzelt.`);
  if (diff > RULES.maxDaily) return { ok: true, warn: `Bir slotta ${fmtKm(diff)} km çok fazla. KM'yi kontrol et; doğruysa nedenini yaz.`, needNote: true };
  if (diff < RULES.minDaily) return { ok: true, warn: `Bugün yalnızca ${diff} km görünüyor. Nedenini kısaca yaz.`, needNote: true };
  const avg = avgDaily(all.filter((r) => r.key !== rec.key), rec.who);
  if (avg && diff > Math.max(avg * 2, avg + 80)) return { ok: true, warn: `Bugün ${fmtKm(diff)} km, ortalaman ${fmtKm(avg)} km. Nedenini kısaca yaz.`, needNote: true };
  return { ok: true, needNote: false };
}

/* ---------- TMS uyarıları ---------- */
export type Flag = 'eksik-baslangic' | 'eksik-bitis' | 'acik-slot' | 'is-disi' | 'geri-sayim' | 'sira-disi' | 'duzeltme' | 'not';
export const FLAG_LABEL: Record<Flag, string> = {
  'eksik-baslangic': 'Başlangıç yok', 'eksik-bitis': 'Bitiş yok', 'acik-slot': 'Slot açık',
  'is-disi': 'İş dışı kullanım', 'geri-sayim': 'KM geriye gitmiş', 'sira-disi': 'Sıra dışı fark', duzeltme: 'Düzeltildi', not: 'Açıklamalı',
};

export interface Row extends KmRecord { diff: number | null; gap: number | null; flags: Flag[] }

export function analyse(all: KmRecord[], today = todayIst()): Row[] {
  // Örnek (uydurma) geçmiş ile gerçekten girilen KM'ler birbirine karıştırılmaz
  const bySource = { excel: all.filter((r) => r.source === 'excel'), uygulama: all.filter((r) => r.source === 'uygulama') };
  const avgs = new Map<string, number | null>();
  return all.map((r) => {
    const flags: Flag[] = [];
    const diff = r.startKm != null && r.endKm != null ? r.endKm - r.startKm : null;
    const prev = r.startKm != null ? lastKm(bySource[r.source], r.who, r.plate, r.date) : undefined;
    const gap = prev && r.startKm != null ? r.startKm - prev.km : null;
    if (!r.izin) {
      if (r.startKm == null && r.endKm != null) flags.push('eksik-baslangic');
      if (r.startKm != null && r.endKm == null) flags.push(r.date === today ? 'acik-slot' : 'eksik-bitis');
      if (gap != null && gap < 0) flags.push('geri-sayim');
      else if (gap != null && gap > RULES.gapInfo) flags.push('is-disi');
      if (diff != null) {
        const k = `${r.source}|${r.who}`;
        if (!avgs.has(k)) avgs.set(k, avgDaily(bySource[r.source], r.who));
        const avg = avgs.get(k);
        if (diff < 0 || diff > RULES.maxDaily || diff < RULES.minDaily || (avg && diff > Math.max(avg * 2, avg + 80))) flags.push('sira-disi');
      }
      if (r.startEdited || r.endEdited) flags.push('duzeltme');
      if (r.startNote || r.endNote) flags.push('not');
    }
    return { ...r, diff, gap, flags };
  });
}

/* ---------- fotoğraflar (IndexedDB) ---------- */
const DB = 'tms-km-foto', STORE = 'foto';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}
export async function savePhoto(key: string, dataUrl: string) {
  const d = await db();
  await new Promise<void>((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(dataUrl, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
export async function loadPhoto(key: string): Promise<string | undefined> {
  const d = await db();
  return new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).get(key); q.onsuccess = () => res(q.result as string | undefined); q.onerror = () => res(undefined); });
}
async function clearPhotos() {
  try { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch { /* yok */ }
}

/** Fotoğrafı küçültüp JPEG'e çevirir (en uzun kenar 900 px) */
export async function compressImage(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Excel'e aktar ---------- */
export async function exportXlsx(rows: Row[], meta: (r: Row) => { shift: string; region: string }, fileLabel: string) {
  const XLSX = await import('xlsx');
  const data = rows.map((r) => {
    const m = meta(r);
    return {
      'Taşımacı': r.who,
      'Tarih': new Date(r.date + 'T00:00:00'),
      'Plaka': plateKey(r.plate),
      'Başlangıç KM': r.izin ? 'İZİNLİ' : r.startKm ?? '',
      'Bitiş KM': r.izin ? 'İZİNLİ' : r.endKm ?? '',
      'Fark': r.diff ?? '',
      'Vardiya': m.shift,
      'Bölge': m.region,
      'Başlangıç saati': fmtTime(r.startAt),
      'Bitiş saati': fmtTime(r.endAt),
      'Önceki bitişe göre': r.gap ?? '',
      'Uyarı': r.flags.filter((f) => f !== 'not').map((f) => FLAG_LABEL[f]).join(', '),
      'Açıklama': [r.startNote && `Başlangıç: ${r.startNote}`, r.endNote && `Bitiş: ${r.endNote}`].filter(Boolean).join(' · '),
      'Onay': r.review === 'onay' ? 'Onaylandı' : r.review === 'itiraz' ? 'İtiraz' : '',
      'Kaynak': r.source === 'excel' ? 'Excel' : 'Uygulama',
    };
  });
  const ws = XLSX.utils.json_to_sheet(data, { cellDates: true, dateNF: 'dd.mm.yyyy' });
  ws['!cols'] = [24, 11, 11, 13, 13, 8, 9, 22, 10, 10, 12, 28, 40, 11, 10].map((w) => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KM Takip');
  XLSX.writeFile(wb, `BT-KM-TAKIP-${fileLabel}.xlsx`);
}
