/**
 * İzin dönüşümü. Her ekip haftada bir gün izinlidir: biri pazar, diğeri pazartesi. Günler iki haftada bir
 * yer değiştirir. Araç indirme listesi, taşımacının izin takvimi ve hatırlatmalar bu kuralı kullanır.
 */
import type { Shift } from './index';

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

export const izinli = (shift: Shift, date: string) => offDay(shift, mondayOf(date)) === weekday(date);

/** Verilen günden (dahil) sonraki ilk izin günü */
export function sonrakiIzin(shift: Shift, date: string): string {
  let d = date;
  while (!izinli(shift, d)) d = addDays(d, 1);
  return d;
}

/** izin: tek gün. cift: pazar ve pazartesi art arda izin. calisma: pazar da pazartesi de iş günü. */
export interface IzinSatiri { tur: 'izin' | 'cift' | 'calisma'; gunler: string[] }

/** Aya (YYYY-AA) değen izinler ve iki gün de çalışılan dönüşümler, tarih sırasıyla */
export function izinAyi(shift: Shift, ay: string): IzinSatiri[] {
  const out: IzinSatiri[] = [];
  for (let paz = addDays(mondayOf(`${ay}-01`), -1); paz.slice(0, 7) <= ay; paz = addDays(paz, 7)) {
    const cift = [paz, addDays(paz, 1)];
    const izin = cift.filter((d) => izinli(shift, d));
    const satir: IzinSatiri = izin.length === 1 ? { tur: 'izin', gunler: izin } : { tur: izin.length ? 'cift' : 'calisma', gunler: cift };
    if (satir.gunler.some((d) => d.startsWith(ay))) out.push(satir);
  }
  return out;
}
