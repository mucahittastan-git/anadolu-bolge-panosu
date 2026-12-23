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
  maxDaily: 400,          // bir slotta en fazla km
  minDaily: 5,            // bunun altı açıklama ister
  gapNote: 30,            // önceki bitişle başlangıç arası bu kadar km'den fazlaysa açıklama ister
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

/** Aynı araç (plaka) ya da kişi için bu tarihten önceki son bitiş KM'si */
export function lastEnd(all: KmRecord[], who: string, plate: string, beforeDate: string) {
  const p = plateKey(plate);
  let best: KmRecord | undefined;
  for (const r of all) {
    if (r.date >= beforeDate || r.endKm == null) continue;
    if (r.who !== who && plateKey(r.plate) !== p) continue;
    if (!best || r.date > best.date) best = r;
  }
  return best;
}

/** Kişinin geçmiş ortalama günlük km'si */
export function avgDaily(all: KmRecord[], who: string) {
  const d = all.filter((r) => r.who === who && r.startKm != null && r.endKm != null && r.endKm > r.startKm).map((r) => r.endKm! - r.startKm!);
  return d.length ? Math.round(d.reduce((s, x) => s + x, 0) / d.length) : null;
}

export interface Check { ok: boolean; error?: string; warn?: string; needNote: boolean }

export function checkStart(all: KmRecord[], who: string, plate: string, date: string, km: number | null): Check {
  if (km == null || !Number.isInteger(km) || km <= 0 || km > 3_000_000) return { ok: false, error: 'Geçerli bir kilometre yaz.', needNote: false };
  const prev = lastEnd(all, who, plate, date);
  if (prev && km < prev.endKm!) return { ok: false, error: `Son bitiş KM'n ${fmtKm(prev.endKm)} (${fmtDate(prev.date)}). Başlangıç bundan küçük olamaz.`, needNote: false };
  if (prev && km - prev.endKm! > RULES.gapNote) {
    return { ok: true, warn: `Son bitişten (${fmtKm(prev.endKm)}) bu yana ${fmtKm(km - prev.endKm!)} km fark var. Nedenini kısaca yaz.`, needNote: true };
  }
  return { ok: true, needNote: false };
}

export function checkEnd(all: KmRecord[], rec: KmRecord, km: number | null): Check {
  if (km == null || !Number.isInteger(km) || km <= 0) return { ok: false, error: 'Geçerli bir kilometre yaz.', needNote: false };
  if (rec.startKm == null) return { ok: false, error: 'Önce başlangıç KM girilmeli.', needNote: false };
  const diff = km - rec.startKm;
  if (diff <= 0) return { ok: false, error: `Bitiş KM, başlangıçtan (${fmtKm(rec.startKm)}) büyük olmalı.`, needNote: false };
  if (diff > RULES.maxDaily) return { ok: false, error: `${fmtKm(diff)} km bir slot için çok fazla (en çok ${RULES.maxDaily}). KM'yi kontrol et, doğruysa sorumluna haber ver.`, needNote: false };
  if (diff < RULES.minDaily) return { ok: true, warn: `Bugün yalnızca ${diff} km görünüyor. Nedenini kısaca yaz.`, needNote: true };
  const avg = avgDaily(all, rec.who);
  if (avg && diff > Math.max(avg * 2, avg + 80)) return { ok: true, warn: `Bugün ${fmtKm(diff)} km, ortalaman ${fmtKm(avg)} km. Nedenini kısaca yaz.`, needNote: true };
  return { ok: true, needNote: false };
}

/* ---------- TMS uyarıları ---------- */
export type Flag = 'eksik-baslangic' | 'eksik-bitis' | 'acik-slot' | 'kopukluk' | 'geri-sayim' | 'sira-disi' | 'not';
export const FLAG_LABEL: Record<Flag, string> = {
  'eksik-baslangic': 'Başlangıç yok', 'eksik-bitis': 'Bitiş yok', 'acik-slot': 'Slot açık',
  kopukluk: 'Önceki bitişle uyumsuz', 'geri-sayim': 'KM geriye gitmiş', 'sira-disi': 'Sıra dışı fark', not: 'Açıklamalı',
};

export interface Row extends KmRecord { diff: number | null; gap: number | null; flags: Flag[] }

export function analyse(all: KmRecord[], today = todayIst()): Row[] {
  const avgs = new Map<string, number | null>();
  return all.map((r) => {
    const flags: Flag[] = [];
    const diff = r.startKm != null && r.endKm != null ? r.endKm - r.startKm : null;
    const prev = r.startKm != null ? lastEnd(all, r.who, r.plate, r.date) : undefined;
    const gap = prev && r.startKm != null ? r.startKm - prev.endKm! : null;
    if (!r.izin) {
      if (r.startKm == null && r.endKm != null) flags.push('eksik-baslangic');
      if (r.startKm != null && r.endKm == null) flags.push(r.date === today ? 'acik-slot' : 'eksik-bitis');
      if (gap != null && gap < 0) flags.push('geri-sayim');
      else if (gap != null && gap > RULES.gapNote) flags.push('kopukluk');
      if (diff != null) {
        if (!avgs.has(r.who)) avgs.set(r.who, avgDaily(all, r.who));
        const avg = avgs.get(r.who);
        if (diff <= 0 || diff > RULES.maxDaily || diff < RULES.minDaily || (avg && diff > Math.max(avg * 2, avg + 80))) flags.push('sira-disi');
      }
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
export async function exportXlsx(rows: Row[], meta: (r: Row) => { shift: string; region: string }, fileLabel: string, share = false) {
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
  const name = `BT-KM-TAKIP-${fileLabel}.xlsx`;
  // Ana ekrandan açılan uygulamada (özellikle iPhone) dosya indirme güvenilir değil; paylaşım penceresi açılır
  if (share) {
    const file = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
  }
  XLSX.writeFile(wb, name);
}
