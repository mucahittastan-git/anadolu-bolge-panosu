import { useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, ImageOff } from 'lucide-react';
import type { Camera } from '../lib/traffic';

/** Anlık görüntü: birkaç saniyede bir yenilenir (İBB görüntüleri yönlendiren adres olmadan açılıyor). */
export function CameraSnapshot({ cam, every = 15_000, className }: { cam: Camera; every?: number; className?: string }) {
  const [t, setT] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  useEffect(() => { const h = setInterval(() => setT(Date.now()), every); return () => clearInterval(h); }, [every]);
  if (!cam.image) return <div className={`grid place-items-center bg-plum-50 text-plum ${className ?? ''}`}><CameraIcon size={22} /></div>;
  if (failed) return <div className={`grid place-items-center bg-plum-50 text-mute ${className ?? ''}`}><ImageOff size={20} /></div>;
  return (
    <img src={`${cam.image}&t=${t}`} alt={`${cam.name} kamera görüntüsü`} referrerPolicy="no-referrer" loading="lazy"
      onError={() => setFailed(true)} className={`object-cover ${className ?? ''}`} />
  );
}

/** Canlı yayın (HLS). Oynatılamazsa anlık görüntüye düşer. */
export function CameraPlayer({ cam }: { cam: Camera }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'playing' | 'failed'>('loading');
  useEffect(() => {
    const v = ref.current;
    if (!v || !cam.video) { setState('failed'); return; }
    setState('loading');
    let destroy: (() => void) | undefined;
    let cancelled = false;
    const fail = () => { if (!cancelled) setState('failed'); };
    const timer = setTimeout(() => { if (v.readyState < 2) fail(); }, 15_000);
    v.onplaying = () => { clearTimeout(timer); setState('playing'); };
    v.onerror = fail;
    (async () => {
      const { default: Hls } = await import('hls.js');
      if (cancelled) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ liveDurationInfinity: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1 });
        hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) fail(); });
        hls.loadSource(cam.video);
        hls.attachMedia(v);
        destroy = () => hls.destroy();
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = cam.video;
      } else fail();
      v.play().catch(() => { /* sessiz oynatma engellenirse kullanıcı başlatır */ });
    })();
    return () => { cancelled = true; clearTimeout(timer); destroy?.(); v.removeAttribute('src'); v.load(); };
  }, [cam.video]);

  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
      <video ref={ref} muted playsInline controls className={state === 'failed' ? 'hidden' : 'h-full w-full'} />
      {state === 'loading' && <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Canlı yayın açılıyor…</div>}
      {state === 'failed' && (
        <div className="h-full w-full">
          {cam.image
            ? <CameraSnapshot cam={cam} every={5_000} className="h-full w-full" />
            : <div className="grid h-full place-items-center text-sm text-white/80">Yayın şu an açılamadı.</div>}
          <div className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-1.5 text-xs text-white">
            Canlı yayın bu tarayıcıda açılamadı; 5 saniyede bir yenilenen anlık görüntü gösteriliyor.
          </div>
        </div>
      )}
      {state === 'playing' && <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">CANLI</span>}
    </div>
  );
}
