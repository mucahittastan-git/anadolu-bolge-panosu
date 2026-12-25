/** Slotun başladığı ve bittiği andaki konum. Yalnızca taşımacı açık rıza verdiyse ve yalnızca o iki anda alınır; arada izleme yoktur. */
import type { Konum, Nokta } from '@tms/shared';
export type { Konum, Nokta };

/** Aydınlatma ya da rıza metni değişirse artırılır, ikisi de yeniden gösterilir */
const METIN_SURUMU = 2;
/** Veri sorumlusu değişirse metin de değişmiş sayılır */
export const metinSurumu = (unvan?: string) => (unvan ? `${METIN_SURUMU}|${unvan}` : String(METIN_SURUMU));

export type OnayTuru = 'aydinlatma' | 'konum';
interface Onay { v: string; izin: boolean; at: string }
const key = (tur: OnayTuru, who: string) => `kontak.${tur}|${who}`;

/** Bu telefonda, metnin bu sürümü için verilen yanıt */
export function onayOku(tur: OnayTuru, who: string, surum: string): Onay | null {
  try { const r = JSON.parse(localStorage.getItem(key(tur, who)) ?? 'null') as Onay | null; return r?.v === surum ? r : null; } catch { return null; }
}
export function onayYaz(tur: OnayTuru, who: string, surum: string, izin: boolean): Onay {
  const r = { v: surum, izin, at: new Date().toISOString() };
  localStorage.setItem(key(tur, who), JSON.stringify(r));
  return r;
}

export function konumAl(ms = 10_000): Promise<Konum> {
  if (!navigator.geolocation) return Promise.resolve('alinamadi');
  return new Promise((ok) => {
    // Bazı telefonlarda izin penceresi açık kaldıkça süre işlemez; kayıt konum yüzünden beklemesin
    const t = setTimeout(() => ok('alinamadi'), ms + 2000);
    const son = (k: Konum) => { clearTimeout(t); ok(k); };
    navigator.geolocation.getCurrentPosition(
      (p) => son({ lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy) }),
      (e) => son(e.code === e.PERMISSION_DENIED ? 'izinsiz' : 'alinamadi'),
      { enableHighAccuracy: true, timeout: ms, maximumAge: 30_000 },
    );
  });
}

export const konumYazi = (k: Konum | undefined) => (k == null ? '' : k === 'izinsiz' ? 'Konum izni yok' : k === 'alinamadi' ? 'Konum alınamadı' : `${k.lat}, ${k.lng} (±${k.acc} m)`);
export const haritaUrl = (k: Nokta) => `https://www.google.com/maps/search/?api=1&query=${k.lat},${k.lng}`;

/** Fotoğrafın altına plaka, saat ve konum şeridi ekler. Görüntünün üstüne yazmaz, rakamlar kapanmaz. */
export async function damgala(dataUrl: string, satirlar: string[]): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = img.naturalWidth, f = Math.max(13, Math.round(w / 30)), lh = Math.round(f * 1.45);
  const c = document.createElement('canvas');
  c.width = w; c.height = img.naturalHeight + satirlar.length * lh + f;
  const g = c.getContext('2d')!;
  g.fillStyle = '#11201f'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  g.fillStyle = '#fff'; g.textBaseline = 'top';
  satirlar.forEach((s, i) => { g.font = `600 ${f}px Barlow, sans-serif`; g.fillText(s, f * 0.7, img.naturalHeight + f * 0.6 + i * lh, w - f * 1.4); });
  return c.toDataURL('image/jpeg', 0.8);
}
