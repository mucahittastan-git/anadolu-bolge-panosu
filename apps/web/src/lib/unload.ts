/**
 * Sabit haftalık araç indirme listesi.
 *
 * Herkesin günü aşağıda yazılıdır ve kendiliğinden değişmez: ekibe kişi eklemek, çıkarmak,
 * bölge değiştirmek diğerlerinin gününü oynatmaz. Gün değişikliği yalnızca LIST'ten yapılır.
 */
import { nameKey, plateKey, type Shift } from '@tms/shared';

export const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;

/** Gün gün [ad, plaka] (0 = Pazartesi). Plaka, adı panoda düzeltilen kişinin gününü korur. */
export const LIST: Record<Shift, [name: string, plate: string][][]> = {
  sabah: [
    /* Pazartesi */ [['Mevlüt Akgün', '34 HNR 344'], ['Abdurrahman Kultak', '34 DLK 526'], ['İsmail Çebi', '34 RNH 065']],
    /* Salı */ [['Emre Ağırbaş', '34 DFY 535'], ['Ahmet Kaan Morkoç', '54 AAG 386'], ['Bülent Bulut', '34 HJS 394']],
    /* Çarşamba */ [['Alperen Kopuz', '34 EYN 492'], ['Recep Özer', '34 UEY 313'], ['Muhtalip Külcü', '34 MVK 942'], ['Ömer Faruk Tunç', '58 EP 626']],
    /* Perşembe */ [['Eyüb Hasan Özbek', '16 BLD 448'], ['Yücel Sarıçelebi', '34 GSA 629'], ['Ahmet Demir', '67 FC 441']],
    /* Cuma */ [['Ramazan Demir', '34 NDF 616'], ['Hüseyin Aşcı', '34 AJ 2512'], ['Yalçın Bayram', '34 DMN 570']],
    /* Cumartesi */ [['Güney Özkan', '34 FPB 695'], ['Faruk Alarçin', '34 PTZ 295'], ['Ömer Şahin Yazıcı', '34 RMT 463']],
    /* Pazar */ [['Kadri Yılmaz', '35 KD 8298'], ['Cüneyt Ergüven', '07 YGE 16'], ['Tuncay Mehmet Durul', '44 AHG 829']],
  ],
  aksam: [
    /* Pazartesi */ [['Halil Karabayır', '34 EJK 216'], ['Ethem Tarhan', '34 GPE 369'], ['Musa Erdem', '11 DK 123']],
    /* Salı */ [['Eren Taşdemir', '34 KOE 626'], ['Kerem Taşdemir', '34 SV 4062'], ['Fatih Çelik', '03 AFY 660'], ['Oğuz Kara', '34 EIB 566']],
    /* Çarşamba */ [['Burak Özcan', '06 CRT 193'], ['Enes Çelik', '34 GJL 609'], ['Alirıza Canyürek', '35 CSZ 699'], ['Barış Ünsal', '34 ETH 604']],
    /* Perşembe */ [['Çağrı', '34 GAD 071'], ['Adem Türköz', '34 EVK 992'], ['Ahmet Uzunoğlu', '41 ADG 115']],
    /* Cuma */ [['Murat Aslan', '34 EOA 927'], ['Ethem Demir', '34 GHT 260'], ['Yusuf Çakır', '06 CMD 556']],
    /* Cumartesi */ [['Mert Miraç Gülcan', '34 DNZ 494'], ['Muhittin Karabayır', '34 HTZ 996'], ['Samed Turan', '61 EZ 241']],
    /* Pazar */ [],
  ],
};

/** İzinli günler (bu günlerde o vardiyadan araç indiren olmaz) */
export const OFF_DAYS: Record<Shift, number[]> = { sabah: [], aksam: [6] };
/** Araç indirmeden muaf tutulanlar */
export const EXEMPT: Record<Shift, string[]> = { sabah: [], aksam: ['Cuma Sezikli'] };

export interface Member { id: number; fullName: string; plate: string | null }

/**
 * Güncel ekibin haftalık listesi. LIST'teki kişi hep kendi gününde kalır; ayrılanın yeri boşalır.
 * LIST'te olmayan yeni kişinin günü yalnızca kendi kaydından (id) çıkar, başkasının gelip
 * gitmesiyle değişmez; art arda eklenenler farklı günlere düşer.
 */
export function weekPlan(team: readonly Member[], shift: Shift): string[][] {
  const left = new Set(team.filter((m) => !EXEMPT[shift].some((n) => nameKey(n) === nameKey(m.fullName))));
  const take = (test: (m: Member) => boolean) => {
    const m = [...left].find(test);
    if (m) left.delete(m);
    return m?.fullName;
  };
  // önce adlar eşleşir ki plakası başkasına geçen kişi kendi gününü kaybetmesin
  const byName = LIST[shift].map((day) => day.map(([name]) => take((m) => nameKey(m.fullName) === nameKey(name))));
  const days = LIST[shift].map((day, d) => day.flatMap(([, plate], i) =>
    byName[d]![i] ?? take((m) => plateKey(m.plate) === plateKey(plate)) ?? []));
  const working = [2, 4, 0, 3, 5, 1, 6].filter((d) => !OFF_DAYS[shift].includes(d));
  for (const m of left) days[working[m.id % working.length]!]!.push(m.fullName);
  return days;
}

/** Bugünün haftadaki sırası (Pazartesi = 0), İstanbul saatine göre */
export function todayIndexIstanbul() {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', weekday: 'short' }).format(new Date());
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd);
}
