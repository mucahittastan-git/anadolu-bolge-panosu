/**
 * Günlük araç indirme çekilişi.
 *
 * Sonuç tarayıcıda rastgele değil, güne ve ekip listesine bağlı sabit bir tohumla üretilir:
 * aynı gün herkes (her cihazda) aynı iki ismi görür, sayfayı yenileyerek ya da tekrar
 * çekerek sonuç değişmez. Her gece 00:00'da (İstanbul) yeni gün başlar ve isimler yenilenir.
 *
 * Adalet kuralları:
 *  - Ekipteki herkes bir kez çıkmadan kimse ikinci kez çıkmaz (torba mantığı).
 *  - Bir önceki günün kazananları, mümkünse, ertesi gün tekrar çıkmaz (yeni tura geçerken bile).
 */
import type { Shift } from '@tms/shared';

export const WINNERS_PER_DAY = 2;
/** Çekilişin başladığı gün. Geçmiş günler buradan itibaren sayılır. */
const EPOCH = '2026-12-18';

const DAY = 864e5;
const utc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export const todayIstanbul = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

export interface Day {
  /** Çekiliş başlangıcından bu yana kaçıncı gün (0 = ilk gün) */
  index: number;
  date: string;
}

export const dayOf = (ymd: string): Day => ({ index: Math.round((utc(ymd) - utc(EPOCH)) / DAY), date: ymd });
export const dayByIndex = (i: number): Day => ({ index: i, date: ymdOf(utc(EPOCH) + i * DAY) });
export const addDays = (ymd: string, n: number) => ymdOf(utc(ymd) + n * DAY);

export function fmtDay(ymd: string, withYear = false) {
  return new Date(ymd + 'T12:00:00Z').toLocaleDateString('tr-TR', {
    day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : {}),
  });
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
 * Başlangıç gününden `upto` gününe kadar her günün kazananları.
 * `pool` isim listesidir (sıralı verilmesi gerekmez, burada sıralanır).
 */
export function drawDays(pool: readonly string[], shift: Shift, upto: number): string[][] {
  const names = [...new Set(pool)].sort((a, b) => a.localeCompare(b, 'tr'));
  const out: string[][] = [];
  if (names.length === 0 || upto < 0) return out;
  const need = Math.min(WINNERS_PER_DAY, names.length);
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
