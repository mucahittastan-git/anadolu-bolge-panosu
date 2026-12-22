/**
 * Sabit haftalık araç indirme listesi.
 *
 * Her vardiya (sabah / akşam) için haftanın her günü 3 kişi araç indirir.
 * İsimler bir kere, ekip listesine ve vardiyaya bağlı sabit bir tohumla karılır:
 * her hafta aynı günlerde aynı isimler çıkar, sayfayı kim açarsa açsın aynı listeyi görür.
 * Ekip listesi değişirse (kişi eklenir / çıkarılırsa) liste yeniden karılır.
 */
import type { Shift } from '@tms/shared';

export const PER_DAY = 3;
export const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;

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

/**
 * Haftalık liste: 7 gün × 3 kişi. İsimler karılıp sırayla dağıtılır, böylece
 * herkes neredeyse eşit sayıda gün alır ve aynı gün bir kişi iki kez yazılmaz.
 */
export function weeklyList(pool: readonly string[], shift: Shift): string[][] {
  const names = [...new Set(pool)].sort((a, b) => a.localeCompare(b, 'tr'));
  if (!names.length) return DAYS.map(() => []);
  const r = mulberry32(hash(`arac-indirme|${shift}|${names.join('|')}`));
  const order = names.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const per = Math.min(PER_DAY, order.length);
  let k = 0;
  return DAYS.map(() => Array.from({ length: per }, () => order[k++ % order.length]!));
}

/** Kişi başına haftada kaç gün */
export function daysPerPerson(list: string[][]) {
  const m = new Map<string, number>();
  for (const day of list) for (const n of day) m.set(n, (m.get(n) ?? 0) + 1);
  return m;
}

/** Bugünün haftadaki sırası (Pazartesi = 0), İstanbul saatine göre */
export function todayIndexIstanbul() {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', weekday: 'short' }).format(new Date());
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd);
}
