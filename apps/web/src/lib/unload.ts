/**
 * Haftalık araç indirme listesi.
 *
 * Her ekip altı gruba bölünür. Salı, çarşamba, cuma ve cumartesi grupları hep aynı gündedir.
 * İzin günü iki haftada bir pazar ile pazartesi arasında yer değiştirdiği için ilk grup,
 * o hafta hangisi çalışılıyorsa o güne yazılır. Ekip pazarı ve ertesi pazartesiyi art arda
 * çalıştığında aynı kişiler iki gün üst üste indirmesin diye ilk grup o hafta perşembe
 * grubuyla yer değiştirir. Gruplar kendiliğinden değişmez, yalnızca LIST'ten değiştirilir.
 */
import { nameKey, plateKey, type Shift } from '@tms/shared';

export const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;

type Group = [name: string, plate: string][];

/** Grup grup [ad, plaka]. Plaka, adı panoda düzeltilen kişinin yerini korur. */
export const LIST: Record<Shift, Group[]> = {
  sabah: [
    /* Pazartesi ya da Pazar */ [['Mevlüt Akgün', '34 HNR 344'], ['Cüneyt Ergüven', '07 YGE 16'], ['İsmail Çebi', '34 RNH 065']],
    /* Salı */ [['Emre Ağırbaş', '34 DFY 535'], ['Ahmet Kaan Morkoç', '54 AAG 386'], ['Alperen Kopuz', '34 EYN 492'], ['Ömer Faruk Tunç', '58 EP 626']],
    /* Çarşamba */ [['Bülent Bulut', '34 HJS 394'], ['Recep Özer', '34 UEY 313'], ['Eyüb Hasan Özbek', '16 BLD 448'], ['Yücel Sarıçelebi', '34 GSA 629']],
    /* Perşembe */ [['Kadri Yılmaz', '35 KD 8298'], ['Abdurrahman Kultak', '34 DLK 526'], ['Tuncay Mehmet Durul', '44 AHG 829']],
    /* Cuma */ [['Muhtalip Külcü', '34 MVK 942'], ['Hüseyin Aşcı', '34 AJ 2512'], ['Güney Özkan', '34 FPB 695'], ['Faruk Alarçin', '34 PTZ 295']],
    /* Cumartesi */ [['Ahmet Demir', '67 FC 441'], ['Ramazan Demir', '34 NDF 616'], ['Yalçın Bayram', '34 DMN 570'], ['Ömer Şahin Yazıcı', '34 RMT 463']],
  ],
  aksam: [
    /* Pazartesi ya da Pazar */ [['Halil Karabayır', '34 EJK 216'], ['Ethem Tarhan', '34 GPE 369'], ['Musa Erdem', '11 DK 123']],
    /* Salı */ [['Eren Taşdemir', '34 KOE 626'], ['Kerem Taşdemir', '34 SV 4062'], ['Fatih Çelik', '03 AFY 660'], ['Oğuz Kara', '34 EIB 566']],
    /* Çarşamba */ [['Burak Özcan', '06 CRT 193'], ['Enes Çelik', '34 GJL 609'], ['Alirıza Canyürek', '35 CSZ 699'], ['Barış Ünsal', '34 ETH 604']],
    /* Perşembe */ [['Çağrı', '34 GAD 071'], ['Adem Türköz', '34 EVK 992'], ['Ahmet Uzunoğlu', '41 ADG 115']],
    /* Cuma */ [['Murat Aslan', '34 EOA 927'], ['Ethem Demir', '34 GHT 260'], ['Yusuf Çakır', '06 CMD 556']],
    /* Cumartesi */ [['Mert Miraç Gülcan', '34 DNZ 494'], ['Muhittin Karabayır', '34 HTZ 996'], ['Samed Turan', '61 EZ 241']],
  ],
};

/** Sabah grupları 27 Aralık 2026 Pazar günü karıştırıldı; o haftanın önceki günleri eski listeyle görünür. */
export const FIRST_WEEK = '2026-12-21';
const ESKI_SABAH: Group[] = [
  /* Pazartesi: izinli */ [],
  /* Salı */ [['Emre Ağırbaş', '34 DFY 535'], ['Ahmet Kaan Morkoç', '54 AAG 386'], ['Bülent Bulut', '34 HJS 394']],
  /* Çarşamba */ [['Alperen Kopuz', '34 EYN 492'], ['Recep Özer', '34 UEY 313'], ['Muhtalip Külcü', '34 MVK 942'], ['Ömer Faruk Tunç', '58 EP 626']],
  /* Perşembe */ [['Eyüb Hasan Özbek', '16 BLD 448'], ['Yücel Sarıçelebi', '34 GSA 629'], ['Ahmet Demir', '67 FC 441']],
  /* Cuma */ [['Ramazan Demir', '34 NDF 616'], ['Hüseyin Aşcı', '34 AJ 2512'], ['Yalçın Bayram', '34 DMN 570']],
  /* Cumartesi */ [['Güney Özkan', '34 FPB 695'], ['Faruk Alarçin', '34 PTZ 295'], ['Ömer Şahin Yazıcı', '34 RMT 463']],
];

/** Araç indirmeden muaf tutulanlar */
export const EXEMPT: Record<Shift, string[]> = { sabah: [], aksam: ['Cuma Sezikli'] };

export interface Member { id: number; fullName: string; plate: string | null }

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY_MS).toISOString().slice(0, 10);
/** Günün haftadaki sırası (Pazartesi = 0) */
export const weekday = (iso: string) => (new Date(iso).getUTCDay() + 6) % 7;
export const mondayOf = (iso: string) => addDays(iso, -weekday(iso));

/** 30 Kasım 2026'dan bu yana geçen hafta; izin tablosu o hafta başlar. */
const weekNo = (monday: string) => Math.round((Date.parse(monday) - Date.parse('2026-11-30')) / (7 * DAY_MS));

/** O hafta ekibin izin günü: 0 = Pazartesi, 6 = Pazar. İki haftada bir değişir. */
export function offDay(shift: Shift, monday: string): 0 | 6 {
  const first = Math.floor(weekNo(monday) / 2) % 2 === 0;
  return first === (shift === 'aksam') ? 0 : 6;
}

/** Ekibi gruplara yerleştirir. Grupta yazılı olmayan yeni kişinin grubu yalnızca kendi kaydından (id) çıkar. */
function place(team: readonly Member[], shift: Shift, groups: Group[], addNew = true): string[][] {
  const left = new Set(team.filter((m) => !EXEMPT[shift].some((n) => nameKey(n) === nameKey(m.fullName))));
  const take = (test: (m: Member) => boolean) => {
    const m = [...left].find(test);
    if (m) left.delete(m);
    return m?.fullName;
  };
  // önce adlar eşleşir ki plakası başkasına geçen kişi kendi yerini kaybetmesin
  const byName = groups.map((g) => g.map(([name]) => take((m) => nameKey(m.fullName) === nameKey(name))));
  const out = groups.map((g, d) => g.flatMap(([, plate], i) =>
    byName[d]![i] ?? take((m) => plateKey(m.plate) === plateKey(plate)) ?? []));
  const order = [2, 4, 0, 3, 5, 1];
  if (addNew) for (const m of left) out[order[m.id % order.length]!]!.push(m.fullName);
  return out;
}

/** Pazartesisi verilen haftanın listesi (0 = Pazartesi); izin günü boştur. */
export function weekPlan(team: readonly Member[], shift: Shift, monday: string): string[][] {
  const [first, tue, wed, thu, fri, sat] = place(team, shift, LIST[shift]) as [string[], string[], string[], string[], string[], string[]];
  if (offDay(shift, monday) === 0) {
    const past = shift === 'sabah' && monday === FIRST_WEEK ? place(team, shift, ESKI_SABAH, false) : null;
    return [...(past ?? [[], tue, wed, thu, fri, sat]), first];
  }
  // önceki hafta pazar çalışıldıysa bu pazartesi başka grup indirir
  const swap = offDay(shift, addDays(monday, -7)) === 0;
  return swap ? [thu, tue, wed, first, fri, sat, []] : [first, tue, wed, thu, fri, sat, []];
}

/** İstanbul saatine göre bugünün tarihi (YYYY-AA-GG) */
export const todayIstanbul = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
