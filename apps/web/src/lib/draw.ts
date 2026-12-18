/**
 * Haftalık araç indirme çekilişi.
 *
 * Sonuç tarayıcıda rastgele değil, haftaya ve ekip listesine bağlı sabit bir tohumla üretilir:
 * aynı hafta herkes (her cihazda) aynı iki ismi görür, sayfayı yenileyerek ya da tekrar
 * çekerek sonuç değişmez. Pazartesi 00:00'da (İstanbul) yeni hafta başlar ve isimler yenilenir.
 *
 * Adalet kuralları:
 *  - Ekipteki herkes bir kez çıkmadan kimse ikinci kez çıkmaz (torba mantığı).
 *  - Bir önceki haftanın kazananları, mümkünse, bu hafta tekrar çıkmaz.
 */
import type { Shift } from '@tms/shared';

export const WINNERS_PER_WEEK = 2;
/** Çekilişin başladığı hafta (2026 / 51. hafta, 14–20 Aralık). Geçmiş haftalar buradan itibaren sayılır. */
const EPOCH_MONDAY = '2026-12-14';

const DAY = 864e5;
const utc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export const todayIstanbul = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

export interface Week {
  /** Çekiliş başlangıcından bu yana kaçıncı hafta (0 = ilk hafta) */
  index: number;
  monday: string;
  sunday: string;
  isoYear: number;
  isoWeek: number;
  key: string;
}

export function weekOf(ymd: string): Week {
  const t = utc(ymd);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Pazartesi = 0
  const mon = t - dow * DAY;
  // ISO hafta numarası: haftanın perşembesinin yılı
  const thu = mon + 3 * DAY;
  const isoYear = new Date(thu).getUTCFullYear();
  const isoWeek = Math.floor((thu - Date.UTC(isoYear, 0, 1)) / DAY / 7) + 1;
  return {
    index: Math.round((mon - utc(EPOCH_MONDAY)) / (7 * DAY)),
    monday: ymdOf(mon), sunday: ymdOf(mon + 6 * DAY), isoYear, isoWeek,
    key: `${isoYear}-H${String(isoWeek).padStart(2, '0')}`,
  };
}

export const weekByIndex = (i: number) => weekOf(ymdOf(utc(EPOCH_MONDAY) + i * 7 * DAY));

export function fmtWeekRange(w: Week) {
  const a = new Date(w.monday + 'T12:00:00Z');
  const b = new Date(w.sunday + 'T12:00:00Z');
  const day = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', timeZone: 'UTC' });
  const month = (d: Date) => d.toLocaleDateString('tr-TR', { month: 'long', timeZone: 'UTC' });
  const year = (d: Date) => d.getUTCFullYear();
  if (month(a) === month(b)) return `${day(a)}–${day(b)} ${month(b)} ${year(b)}`;
  return `${day(a)} ${month(a)} – ${day(b)} ${month(b)} ${year(b)}`;
}

/* ---------- tohumlu rastgelelik ---------- */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(arr: readonly T[], seed: string): T[] {
  const r = mulberry32(hash(seed));
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/**
 * Başlangıç haftasından `upto` haftasına kadar her haftanın kazananları.
 * `pool` isim listesidir (sıralı verilmesi gerekmez, burada sıralanır).
 */
export function drawWeeks(pool: readonly string[], shift: Shift, upto: number): string[][] {
  const names = [...new Set(pool)].sort((a, b) => a.localeCompare(b, 'tr'));
  const out: string[][] = [];
  if (names.length === 0 || upto < 0) return out;
  const need = Math.min(WINNERS_PER_WEEK, names.length);
  const sig = hash(names.join('|')).toString(36);
  let bag: string[] = [];
  let cycle = 0;
  let prev: string[] = [];
  for (let w = 0; w <= upto; w++) {
    const pick: string[] = [];
    let guard = 0;
    while (pick.length < need && guard++ < 50) {
      if (!bag.length) bag = shuffled(names, `arac-indirme|${shift}|${sig}|${cycle++}`);
      let i = bag.findIndex((n) => !pick.includes(n) && !prev.includes(n));
      if (i < 0) i = bag.findIndex((n) => !pick.includes(n));
      if (i < 0) { bag.push(...shuffled(names, `arac-indirme|${shift}|${sig}|${cycle++}`)); continue; }
      pick.push(bag.splice(i, 1)[0]!);
    }
    out.push(pick);
    prev = pick;
  }
  return out;
}
