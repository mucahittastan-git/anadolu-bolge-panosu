/** KM kaydı ve kuralları: telefondaki uygulama ile sunucu aynı denetimi yapar. */
import { z } from 'zod';
import { plateKey } from './duplicates';

export interface Nokta { lat: number; lng: number; acc: number }
/** Konum neden yok: taşımacı izin vermedi ya da telefon o an bulamadı */
export type Konum = Nokta | 'izinsiz' | 'alinamadi';

export type Phase = 'start' | 'end';
export type Review = 'onay' | 'itiraz' | null;

export interface KmRecord {
  id?: number;            // sunucudaki kayıt numarası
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
  startUnverified?: boolean; endUnverified?: boolean;   // KM fotoğraftan net okunamadı, yazılan değer kontrol edilmeli
  startPlace?: Konum; endPlace?: Konum;   // slotun başladığı ve bittiği yer; yalnızca rıza verildiyse nokta içerir
  startSentAt?: string; endSentAt?: string;   // sunucuya ulaştığı an; internetsiz girilen kayıt sonradan gelir
  source: 'excel' | 'uygulama';
  review?: Review;
}

export const upperTr = (s: string) => s.trim().toLocaleUpperCase('tr-TR');
export const dateIst = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
export const todayIst = () => dateIst(new Date());
export const shiftDay = (date: string, days: number) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
export const fmtKm = (n: number | null | undefined) => (n == null ? '—' : new Intl.NumberFormat('tr-TR').format(n));
export const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });

/* ---------- kurallar ---------- */
export const RULES = {
  maxDaily: 400,          // bir slotta bunun üstü açıklama ister
  minDaily: 5,            // bunun altı açıklama ister
  gapInfo: 30,            // son KM ile başlangıç arası bundan fazlaysa listede "iş dışı kullanım" görünür (engel değil)
  maxPerDay: 1000,        // iki kayıt arasında, geçen her gün için kabul edilen en fazla km; üstü "bu araca ait değil"
  maxSlot: 1000,          // bir slotta kabul edilen en fazla km
};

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

const OWN_PHOTO = 'Kendi aracının göstergesini çek.';

/** Son kayıttan bu yana geçen güne göre kabul edilen en fazla artış. Uzun yol sığsın diye geniş tutulur. */
export const maxGap = (from: string, to: string) => RULES.maxPerDay * Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));

/** Başlangıç, aracın son KM'sinden az olamaz. Fazla olabilir: araç taşımacının kendisinindir, iş dışında da kullanılır; ama maxGap'i aşan KM başka bir aracındır. */
export function checkStart(all: KmRecord[], who: string, plate: string, date: string, km: number | null): Check {
  if (!valid(km)) return bad('Geçerli bir kilometre yaz.');
  const prev = lastKm(all, who, plate, date);
  if (!prev) return { ok: true, needNote: false };
  const gap = km - prev.km;
  if (gap < 0) return bad(`Bu KM bu araca ait değil. Aracın son KM'si ${fmtKm(prev.km)} (${fmtDate(prev.date)}), bundan az olamaz. ${OWN_PHOTO}`);
  if (gap > maxGap(prev.date, date)) return bad(`Bu KM bu araca ait değil. Aracın son KM'sinden (${fmtKm(prev.km)}, ${fmtDate(prev.date)}) çok fazla. ${OWN_PHOTO}`);
  return { ok: true, info: gap > 0 ? `Son KM'den ${fmtKm(gap)} km fazla (iş dışı kullanım).` : undefined, needNote: false };
}

export function checkEnd(all: KmRecord[], rec: KmRecord, km: number | null): Check {
  if (!valid(km)) return bad('Geçerli bir kilometre yaz.');
  if (rec.startKm == null) return bad('Önce başlangıç KM girilmeli.');
  const diff = km - rec.startKm;
  if (diff < 0) return bad(`Bu KM bu araca ait değil. Bitiş KM, başlangıçtan (${fmtKm(rec.startKm)}) az olamaz. ${OWN_PHOTO}`);
  if (diff > RULES.maxSlot) return bad(`Bu KM bu araca ait değil. Başlangıçtan (${fmtKm(rec.startKm)}) çok fazla. ${OWN_PHOTO}`);
  if (diff > RULES.maxDaily) return { ok: true, warn: `Bir slotta ${fmtKm(diff)} km çok fazla. KM'yi kontrol et; doğruysa nedenini yaz.`, needNote: true };
  if (diff < RULES.minDaily) return { ok: true, warn: `Bugün yalnızca ${diff} km görünüyor. Nedenini kısaca yaz.`, needNote: true };
  const avg = avgDaily(all.filter((r) => r.key !== rec.key), rec.who);
  if (avg && diff > Math.max(avg * 2, avg + 80)) return { ok: true, warn: `Bugün ${fmtKm(diff)} km, ortalaman ${fmtKm(avg)} km. Nedenini kısaca yaz.`, needNote: true };
  return { ok: true, needNote: false };
}

/* ---------- sunucu ile konuşma ---------- */
const saat = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Saat 09:30 biçiminde olmalı');
const tarih = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Telefondan gönderilen tek KM girişi */
export const kmGonderi = z.object({
  date: tarih,
  phase: z.enum(['start', 'end']),
  km: z.number().int().positive().max(3_000_000),
  at: z.iso.datetime(),
  photo: z.string().startsWith('data:image/jpeg;base64,').max(2_000_000),
  note: z.string().trim().max(500).optional(),
  edited: z.boolean().optional(),
  unverified: z.boolean().optional(),
  place: z.union([z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), acc: z.number().min(0) }), z.enum(['izinsiz', 'alinamadi'])]).optional(),
});
export type KmGonderi = z.infer<typeof kmGonderi>;

/** Kişisel bağlantıdaki kod */
export const KURYE_KOD = /^[\w-]{43}$/;
export const kuryeGiris = z.object({ kod: z.string().regex(KURYE_KOD, 'Bağlantı eksik kopyalanmış'), kurulum: z.boolean().optional() });

/* ---------- KVKK ---------- */
/** Saklama süreleri: sunucu bu sürelerle siler, aydınlatma metni aynı sayıları yazar */
export const SAKLAMA = { fotoGun: 30, konumGun: 90, kayitYil: 10 };

/** Aydınlatma metnindeki veri sorumlusu; panelden girilir */
export const veriSorumlusu = z.object({
  unvan: z.string().trim().min(3, 'Unvanı yazın').max(200),
  iletisim: z.string().trim().max(200).refine((v) => z.email().safeParse(v).success || v.replace(/\D/g, '').length >= 10, 'Geçerli bir e-posta ya da telefon yazın'),
  adres: z.string().trim().max(300).default(''),
});
export type VeriSorumlusu = z.infer<typeof veriSorumlusu>;

/** Metnin okunduğu ya da konum rızasının değiştiği an */
export const kvkkOnay = z.object({
  tur: z.enum(['aydinlatma', 'konum']),
  izin: z.boolean(),
  surum: z.string().min(1).max(260),
  at: z.iso.datetime(),
});
export type KvkkOnay = z.infer<typeof kvkkOnay>;

/** Giriş yapan taşımacının telefonda gördüğü her şey */
export interface KuryeDurum {
  person: { id: number; who: string; fullName: string; plate: string; color: string; shift: 'sabah' | 'aksam' | null; region: string };
  /** Kendi kayıtları ve aynı aracın son KM'si için gereken kayıtlar */
  records: KmRecord[];
  pushKey: string;
  /** Aydınlatma metninde görünen firma; yönetici girene kadar boştur ve konum sorulmaz */
  sorumlu: VeriSorumlusu | null;
  /** iPhone'da ana ekrana eklenecek uygulamanın kodu; yalnızca istenince üretilir */
  kurulum?: string;
}

/** Hatırlatma saatleri (İstanbul). Bitiş saati başlangıçtan küçükse ertesi gündür. */
export const hatirlatmaAyar = z.object({
  acik: z.boolean(),
  pazar: z.boolean(),
  sabah: z.object({ bas: saat, bit: saat }),
  aksam: z.object({ bas: saat, bit: saat }),
});
export type HatirlatmaAyar = z.infer<typeof hatirlatmaAyar>;
export const HATIRLATMA_VARSAYILAN: HatirlatmaAyar = {
  acik: true, pazar: false, sabah: { bas: '10:00', bit: '19:00' }, aksam: { bas: '19:00', bit: '00:30' },
};

export const pushAbonelik = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** at: bir sonraki istekte "sonra" olarak verilir, yalnızca değişenler gelir */
export interface KmListe { at: string; records: KmRecord[] }

/** Yöneticinin gördüğü giriş durumu */
export interface KuryeErisim { carrierId: number; oturum: number; lastSeen: string | null; davet: boolean; bildirim: boolean; kvkk: boolean }
