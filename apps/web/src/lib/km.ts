/**
 * KM takibi. Taşımacının telefonunda metin localStorage'da, fotoğraf IndexedDB'de tutulur; sunucu varsa oraya gönderilir (kuryeSunucu.ts).
 * Sunucusuz gösterim sürümünde KM listesi de bu kayıtları okur.
 * 1-15 Aralık geçmişi örnek (uydurma) veridir: kişi ve plakalar panodan, KM değerleri rastgele (src/data/km_ornek.json).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { avgDaily, fmtKm, lastKm, plateKey, RULES, todayIst, type KmRecord, type Konum, type Review } from '@tms/shared';
import { apiUrl } from './api';
import { DEMO } from './demo';
import { haritaUrl, konumYazi } from './konum';
import history from '../data/km_ornek.json';

export {
  avgDaily, checkEnd, checkStart, fmtDate, fmtKm, lastKm, maxGap, RULES, todayIst, upperTr, type Check, type KmRecord, type Phase, type Review,
} from '@tms/shared';

/* ---------- yardımcılar ---------- */
export const fmtTime = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '');

const BASE: KmRecord[] = !DEMO ? [] : (history as [string, string, string, number | 'IZIN' | null, number | 'IZIN' | null][]).map(([who, date, plate, s, e]) => ({
  key: `${who}|${date}`, who, date, plate,
  izin: s === 'IZIN' || e === 'IZIN',
  startKm: typeof s === 'number' ? s : null, endKm: typeof e === 'number' ? e : null, source: 'excel',
}));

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

/* ---------- fotoğraf ile yazılan KM'nin uyuşması ---------- */
/** İki KM arasında en az kaç hane farkı var (değişen, eksik ya da fazla hane) */
function digitDistance(a: number, b: number): number {
  const s = String(a), t = String(b);
  let row = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    const next = [i];
    for (let j = 1; j <= t.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (s[i - 1] === t[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[t.length]!;
}

export interface PhotoMatch { ok: boolean; error?: string; edited: boolean; unverified: boolean }

/**
 * Yazılan KM fotoğraftakiyle uyuşuyor mu? Fotoğraftan bağımsız bir KM yazmak engellenir; OCR hatası için pay bırakılır:
 * net okumada tek hane düzeltilebilir, ikinci fotoğrafta da okunamazsa elle yazılabilir ama kayıt "doğrulanmadı" olur.
 * @param fits fotoğraftan okunan KM, aracın geçmişine uyuyor mu
 */
export function matchPhoto(km: number, read: { km: number; sure: boolean } | null, fits: boolean, photos: number): PhotoMatch {
  const no = (error: string): PhotoMatch => ({ ok: false, error, edited: false, unverified: false });
  if (!read) return photos >= 2 ? { ok: true, edited: false, unverified: true } : no('KM fotoğraftan okunamadı. Daha yakından yeniden çek.');
  if (km === read.km) return { ok: true, edited: false, unverified: !read.sure };
  const near = digitDistance(km, read.km) <= 1;
  if (near && fits) return { ok: true, edited: true, unverified: !read.sure };
  // Fotoğraftaki KM araca uymuyorsa ya da yazılan çok farklıysa bir kez daha çekilmeden düzeltme kabul edilmez
  if ((near && photos >= 2) || (!read.sure && photos >= (fits ? 2 : 3))) return { ok: true, edited: true, unverified: true };
  return no(`Yazdığın KM fotoğraftakiyle (${fmtKm(read.km)}) uyuşmuyor. Göstergeyi yakından yeniden çek.`);
}

/* ---------- TMS uyarıları ---------- */
export type Flag = 'eksik-baslangic' | 'eksik-bitis' | 'acik-slot' | 'is-disi' | 'geri-sayim' | 'sira-disi' | 'duzeltme' | 'dogrulanmadi' | 'gec' | 'not';
export const FLAG_LABEL: Record<Flag, string> = {
  'eksik-baslangic': 'Başlangıç yok', 'eksik-bitis': 'Bitiş yok', 'acik-slot': 'Slot açık',
  'is-disi': 'İş dışı kullanım', 'geri-sayim': 'KM geriye gitmiş', 'sira-disi': 'Sıra dışı fark', duzeltme: 'Düzeltildi', dogrulanmadi: 'Fotoğraf doğrulanmadı', gec: 'Sonradan gönderildi', not: 'Açıklamalı',
};

export interface Row extends KmRecord { diff: number | null; gap: number | null; flags: Flag[] }

/** İnternetsiz girilip sonradan gelen kayıt: saati telefonun saatidir */
const gec = (at?: string, sent?: string) => !!at && !!sent && Date.parse(sent) - Date.parse(at) > 15 * 60_000;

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
      if (r.startUnverified || r.endUnverified) flags.push('dogrulanmadi');
      if (gec(r.startAt, r.startSentAt) || gec(r.endAt, r.endSentAt)) flags.push('gec');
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
/** Fotoğrafın adresi: sunucudaki kayıtta bağlantı, telefondaki kayıtta görüntünün kendisi */
export async function loadPhoto(key: string): Promise<string | undefined> {
  if (key.startsWith('/km/')) return apiUrl(key);
  const d = await db();
  return new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).get(key); q.onsuccess = () => res(q.result as string | undefined); q.onerror = () => res(undefined); });
}
export async function deletePhoto(key: string) {
  const d = await db();
  d.transaction(STORE, 'readwrite').objectStore(STORE).delete(key);
}
async function clearPhotos() {
  try { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch { /* yok */ }
}

/** Fotoğrafı küçültüp JPEG'e çevirir (en uzun kenar 900 px) */
export async function compressImage(file: Blob, max = 900): Promise<string> {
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
const konumHucre = (k: Konum | undefined) => (typeof k === 'object' ? haritaUrl(k) : konumYazi(k));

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
      'Başlangıç konumu': konumHucre(r.startPlace),
      'Bitiş konumu': konumHucre(r.endPlace),
      'Onay': r.review === 'onay' ? 'Onaylandı' : r.review === 'itiraz' ? 'İtiraz' : '',
      'Kaynak': r.source === 'excel' ? 'Excel' : 'Uygulama',
    };
  });
  const ws = XLSX.utils.json_to_sheet(data, { cellDates: true, dateNF: 'dd.mm.yyyy' });
  ws['!cols'] = [24, 11, 11, 13, 13, 8, 9, 22, 10, 10, 12, 28, 40, 24, 24, 11, 10].map((w) => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KM Takip');
  XLSX.writeFile(wb, `BT-KM-TAKIP-${fileLabel}.xlsx`);
}
