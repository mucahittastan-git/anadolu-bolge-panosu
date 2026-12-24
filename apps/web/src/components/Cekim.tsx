import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Camera, X, Zap, ZapOff } from 'lucide-react';

type Durum = 'aciliyor' | 'hazir' | 'yok';

const DARK = 45;   // görüntünün ortalama parlaklığı (0-255) bunun altındaysa ışık önerilir

export interface Kare { photo: Blob; /** yalnızca çerçevenin içi: KM önce buradan okunur */ crop: Blob }

/**
 * Göstergeyi hizalama çerçeveli kamera. Tarayıcı kamerayı vermezse (izin yok, eski telefon, iPhone'da donma)
 * telefonun kendi kamerasına geçilir, kimse fotoğraf çekemez durumda kalmaz.
 */
export function Cekim({ onShot, onPhoneCamera, onClose }: { onShot: (k: Kare) => void; onPhoneCamera: () => void; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [state, setState] = useState<Durum>('aciliyor');
  const [torch, setTorch] = useState<boolean | null>(null);   // null: bu kamerada ışık denetimi yok
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
    let stop = false;
    let stream: MediaStream | null = null;
    // Görüntü gelmezse beklemede bırakma
    const giveUp = setTimeout(() => setState((s) => (s === 'aciliyor' ? 'yok' : s)), 12_000);
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
        const t = stream.getVideoTracks()[0]!;
        track.current = t;
        if ((t.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch(false);
        t.addEventListener('ended', () => setState('yok'));
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
      } catch { if (!stop) setState('yok'); }
    })();
    return () => { stop = true; clearTimeout(giveUp); stream?.getTracks().forEach((t) => t.stop()); track.current = null; };
  }, []);

  useEffect(() => {
    if (state !== 'hazir') return;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const t = setInterval(() => {
      if (!video.current?.videoWidth) return;
      g.drawImage(video.current, 0, 0, 32, 32);
      const p = g.getImageData(0, 0, 32, 32).data;
      let sum = 0;
      for (let i = 0; i < p.length; i += 4) sum += 0.3 * p[i]! + 0.59 * p[i + 1]! + 0.11 * p[i + 2]!;
      setDark(sum / 1024 < DARK);
    }, 700);
    return () => clearInterval(t);
  }, [state]);

  const toggleTorch = async () => {
    const on = !torch;
    try { await track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }); setTorch(on); } catch { setTorch(null); }
  };

  const shoot = async () => {
    const v = video.current, f = frame.current;
    if (!v?.videoWidth || !f || busy) return;
    setBusy(true);
    try {
      // Ekrandaki çerçevenin video üzerindeki karşılığı (video object-cover ile ekrana yayılır)
      const vr = v.getBoundingClientRect(), fr = f.getBoundingClientRect();
      const s = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight);
      const ox = (v.videoWidth - vr.width / s) / 2, oy = (v.videoHeight - vr.height / s) / 2;
      const cut = async (x: number, y: number, w: number, h: number) => {
        const x0 = Math.max(0, x), y0 = Math.max(0, y);
        const x1 = Math.min(v.videoWidth, x + w), y1 = Math.min(v.videoHeight, y + h);
        const c = document.createElement('canvas');
        c.width = Math.round(x1 - x0); c.height = Math.round(y1 - y0);
        c.getContext('2d')!.drawImage(v, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
        return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Kare alınamadı'))), 'image/jpeg', 0.92));
      };
      const x = ox + (fr.left - vr.left) / s, y = oy + (fr.top - vr.top) / s, w = fr.width / s, h = fr.height / s;
      const pad = h * 0.15;
      const side = vr.width / s;   // kayda giren fotoğraf: ekran eninde kare, göstergenin çevresi de görünsün
      const crop = await cut(x - pad, y - pad, w + 2 * pad, h + 2 * pad);
      const photo = await cut(ox, y + h / 2 - side / 2, side, side);
      onShot({ photo, crop });
    } catch { setState('yok'); } finally { setBusy(false); }
  };

  return (
    <dialog ref={dlg} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label="Gösterge fotoğrafı"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-0 text-white">
      <video ref={video} playsInline muted autoPlay onPlaying={() => setState('hazir')} className={clsx('absolute inset-0 size-full object-cover', state !== 'hazir' && 'invisible')} />
      <div className="absolute inset-x-0 top-0 z-10 flex items-center p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onClose} className="grid size-12 place-items-center rounded-full bg-black/55" aria-label="Kamerayı kapat"><X size={24} /></button>
        {torch != null && state === 'hazir' && (
          <button onClick={() => void toggleTorch()} aria-pressed={torch} className={clsx('ml-auto flex h-12 items-center gap-2 rounded-full px-4 font-semibold', torch || dark ? 'bg-sari text-ink' : 'bg-black/55')}>
            {torch ? <ZapOff size={20} /> : <Zap size={20} />}{torch ? 'Işığı kapat' : dark ? 'Karanlık, ışığı aç' : 'Işığı aç'}
          </button>
        )}
      </div>

      {state === 'yok' ? (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 px-8 text-center">
          <p className="text-xl font-semibold">Kamera burada açılamadı</p>
          <p className="text-white/85">Kamera izni kapalı olabilir. Telefonun kendi kamerasıyla çekebilirsin.</p>
          <button onClick={onPhoneCamera} className="flex h-14 items-center gap-2 rounded-xl bg-sari px-5 text-lg font-semibold text-ink"><Camera size={22} />Telefon kamerasıyla çek</button>
        </div>
      ) : <>
        <div className="pointer-events-none absolute inset-x-0 top-[40%] flex -translate-y-1/2 flex-col items-center">
          {/* Dış gölge çerçevenin çevresini karartır, içi net kalır */}
          <div ref={frame} className="cekim-cerceve relative aspect-[2.7] w-[88%] max-w-[420px] rounded-2xl"><span /><span /><span /><span /></div>
          <p className="absolute top-full mt-4 px-6 text-center text-lg font-semibold">{state === 'aciliyor' ? 'Kamera açılıyor…' : 'KM rakamlarını çerçeveye getir'}</p>
        </div>
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 pb-[max(20px,env(safe-area-inset-bottom))]">
          <button onClick={() => void shoot()} disabled={state !== 'hazir' || busy} aria-label="Fotoğrafı çek" className="size-20 rounded-full border-4 border-white p-1.5 disabled:opacity-40"><span className="block size-full rounded-full bg-sari" /></button>
          <button onClick={onPhoneCamera} className="min-h-11 rounded-full bg-black/55 px-4 text-sm font-medium">Telefon kamerasını kullan</button>
        </div>
      </>}
    </dialog>
  );
}
