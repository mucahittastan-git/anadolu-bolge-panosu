/**
 * Sabit haftalık araç indirme listesi.
 *
 * Her vardiya (sabah / akşam) için haftanın her günü 3 kişi araç indirir.
 * İsimler bir kere, ekip listesine ve vardiyaya bağlı sabit bir tohumla karılır:
 * her hafta aynı günlerde aynı isimler çıkar, sayfayı kim açarsa açsın aynı listeyi görür.
 * Karma ROSTER'daki ekiple yapılır. Ekip değişirse liste yeniden karılmaz: yeni gelen,
 * ayrılanın gününü alır, diğerlerinin günü aynı kalır.
 */
import type { Shift } from '@tms/shared';

export const PER_DAY = 3;
export const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;
/** Fazla kişilerin dağıtıldığı, haftaya yayılmış gün sırası */
const SPREAD = [2, 4, 0, 3, 5, 1, 6];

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
 * Sabit atamalar: kullanıcının belirttiği gün/kişi eşleşmeleri (gün sırası: Pazartesi = 0).
 * 22 Ara: sabah ekibinde Salı günü Emre Ağırbaş ve Ahmet Kaan Morkoç araç indirdi, bu güne sabitlendi.
 */
export const PINS: Record<Shift, Record<number, string[]>> = {
  sabah: { 1: ['Emre Ağırbaş', 'Ahmet Kaan Morkoç'] },
  aksam: {},
};

/** İzinli günler (bu günlerde o vardiyadan araç indiren olmaz). 22 Ara: akşam ekibi Pazar izinli. */
export const OFF_DAYS: Record<Shift, number[]> = { sabah: [], aksam: [6] };
/** Araç indirmeden muaf tutulanlar. 22 Ara: Cuma Sezikli (akşam) listeden çıkarıldı. */
export const EXEMPT: Record<Shift, string[]> = { sabah: [], aksam: ['Cuma Sezikli'] };

/** Listenin karıldığı ekip. Değiştirilirse herkesin günü kayar; ekip değişikliği için buraya dokunmak gerekmez. */
export const ROSTER: Record<Shift, string[]> = {
  sabah: [
    'Güney Özkan', 'Recep Özer', 'Bülent Bulut', 'İsmail Çebi', 'Eyüb Hasan Özbek',
    'Faruk Alarçin', 'Tuncay Mehmet Durul', 'Kadri Yılmaz', 'Ömer Faruk Tunç', 'Ömer Şahin Yazıcı',
    'Hüseyin Aşcı', 'Ahmet Kaan Morkoç', 'Cüneyt Ergüven', 'Alperen Kopuz', 'Abdurrahman Kultak',
    'Emre Ağırbaş', 'Muhtalip Külcü', 'Ramazan Demir', 'Mevlüt Akgün', 'Yalçın Bayram',
    'Yücel Sarıçelebi', 'Ahmet Demir',
  ],
  aksam: [
    'Murat Aslan', 'İsa İnan', 'Ali Kaya', 'Kerem Taşdemir', 'Samed Turan',
    'Alirıza Canyürek', 'Musa Erdem', 'Oğuz Kara', 'Eren Taşdemir', 'Ethem Tarhan',
    'Mert Miraç Gülcan', 'Halil Karabayır', 'Muhittin Karabayır', 'Enes Çelik', 'Fatih Çelik',
    'Cuma Sezikli', 'Ahmet Uzunoğlu', 'Ethem Demir', 'Adem Türköz', 'Burak Özcan',
  ],
};

/**
 * Güncel ekibin haftalık listesi. Listesi olan herkesin günü korunur; ayrılanların yerine
 * yeni gelenler (ada göre sırayla) geçer. Artan yeni kişi en az kişili güne eklenir,
 * boş kalan yer yüzünden 3 kişinin altına düşen gün diğerlerinden tamamlanır.
 */
export function currentPlan(pool: readonly string[], shift: Shift, roster: readonly string[] = ROSTER[shift], off: number[] = OFF_DAYS[shift], exempt: string[] = EXEMPT[shift]): string[][] {
  const team = [...new Set(pool)].filter((n) => !exempt.includes(n)).sort((a, b) => a.localeCompare(b, 'tr'));
  const fresh = team.filter((n) => !roster.includes(n));
  const days = weeklyPlan(roster, shift, off, exempt).map((d) =>
    d.flatMap((n) => { const x = team.includes(n) ? n : fresh.shift(); return x ? [x] : []; }));
  const working = SPREAD.filter((i) => !off.includes(i));
  if (!working.length) return days;
  const smallest = () => working.reduce((best, i) => (days[i]!.length < days[best]!.length ? i : best));
  for (const n of fresh) days[smallest()]!.push(n);
  for (let d = smallest(); days[d]!.length < Math.min(PER_DAY, team.length); d = smallest()) {
    // önce 4 kişilik günden kaydır, yoksa en az gün yazılan kişiye ikinci gün ver
    const full = working.find((i) => days[i]!.length > PER_DAY && !days[d]!.includes(days[i]!.at(-1)!));
    if (full !== undefined) { days[d]!.push(days[full]!.pop()!); continue; }
    const count = daysPerPerson(days);
    const free = team.filter((n) => !days[d]!.includes(n));
    days[d]!.push(free.reduce((best, n) => ((count.get(n) ?? 0) < (count.get(best) ?? 0) ? n : best)));
  }
  return days;
}

/**
 * Sabit liste + izin günleri ve muaflar. Var olan dağılım mümkün olduğunca korunur:
 * muaf kişi çıkarılır, izinli günün isimleri önce eksik kalan günlere, sonra
 * diğer günlere 4. kişi olarak dağıtılır.
 */
export function weeklyPlan(pool: readonly string[], shift: Shift, off: number[] = OFF_DAYS[shift], exempt: string[] = EXEMPT[shift]): string[][] {
  const base = weeklyList(pool, shift);
  const days = base.map((d, i) => (off.includes(i) ? [] : d.filter((n) => !exempt.includes(n))));
  const present = new Set(days.flat());
  const moved = [...new Set(off.flatMap((i) => base[i] ?? []))].filter((n) => !exempt.includes(n) && !present.has(n));
  const working = DAYS.map((_, i) => i).filter((i) => !off.includes(i));
  for (const n of moved) {
    // en az kişili gün; eşitlikte haftaya dağınık sıra
    const order = SPREAD.filter((i) => working.includes(i));
    const d = order.reduce((best, i) => (days[i]!.length < days[best]!.length ? i : best), order[0]!);
    days[d]!.push(n);
  }
  return days;
}

/**
 * Haftalık liste: 7 gün × 3 kişi. Önce sabit atamalar yerleşir, kalan isimler karılıp
 * sırayla boş yerlere dağıtılır. Ekip 21'den kalabalıksa artan kişiler bazı günlere
 * 4. kişi olarak sıkıştırılır; kalabalık değilse herkes bir gün aldıktan sonra baştan dönülür.
 * Aynı gün bir kişi iki kez yazılmaz.
 */
export function weeklyList(pool: readonly string[], shift: Shift, pins: Record<number, string[]> = PINS[shift]): string[][] {
  const names = [...new Set(pool)].sort((a, b) => a.localeCompare(b, 'tr'));
  if (!names.length) return DAYS.map(() => []);
  const days: string[][] = DAYS.map((_, i) => (pins[i] ?? []).filter((n) => names.includes(n)).slice(0, PER_DAY + 1));
  const pinned = new Set(days.flat());
  // karma sırası sabit atamalardan bağımsız: atama eklemek diğer isimlerin sırasını bozmasın
  const r = mulberry32(hash(`arac-indirme|${shift}|${names.join('|')}`));
  const order = names.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const free = order.filter((n) => !pinned.has(n));
  const per = Math.min(PER_DAY, names.length);
  // gün başına hedef kişi sayısı: 3, artan kişi varsa sabit ataması olmayan günlere sırayla +1
  const target = days.map((d) => Math.max(per, d.length));
  const open = target.reduce((a, t, i) => a + t - days[i]!.length, 0);
  // artan kişiler: önce sabit ataması olmayan günlere, haftaya dağınık sırayla 4. kişi
  const spread = [2, 4, 6, 0, 3, 5, 1].sort((x, y) => Number(days[x]!.length > 0) - Number(days[y]!.length > 0));
  for (let extra = free.length - open, i = 0; extra > 0; i++, extra--) target[spread[i % spread.length]!]!++;
  let k = 0;
  for (let d = 0; d < DAYS.length; d++) {
    let guard = 0;
    while (days[d]!.length < target[d]! && guard++ < names.length * 2) {
      const n = free.length ? free[k++ % free.length]! : names[k++ % names.length]!;
      if (!days[d]!.includes(n)) days[d]!.push(n);
    }
  }
  return days;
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
