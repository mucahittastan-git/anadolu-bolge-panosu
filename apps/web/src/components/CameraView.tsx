import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Box, Camera as CameraIcon, ExternalLink, ImageOff, Map as MapIcon } from 'lucide-react';
import { cameraFrames, UYM_MAP, type Camera } from '../lib/traffic';

/** Anlık görüntü: belirli aralıkla yenilenir (İBB görüntüleri yönlendiren adres olmadan açılıyor). */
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

/** Canlıya yakın görüntü: İBB'nin 3 karesi sırayla gösterilir, kareler 4 sn'de bir tazelenir. */
function FrameLoop({ cam }: { cam: Camera }) {
  const frames = cameraFrames(cam);
  const [i, setI] = useState(0);
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const a = setInterval(() => setI((x) => (x + 1) % 3), 700);
    const b = setInterval(() => setT(Date.now()), 4_000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  if (!frames.length) return <div className="grid h-full place-items-center text-sm text-white/80">Bu kamera için görüntü yok.</div>;
  return (
    <div className="relative h-full w-full">
      {frames.map((f, k) => (
        <img key={k} src={`${f}&t=${t}`} alt={k === i ? `${cam.name} görüntüsü` : ''} referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-contain" style={{ opacity: k === i ? 1 : 0 }} />
      ))}
    </div>
  );
}

/** Canlı yayın (HLS). Açılmazsa canlıya yakın kare akışına geçer. */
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
    const timer = setTimeout(() => { if (v.readyState < 2) fail(); }, 10_000);
    v.onplaying = () => { clearTimeout(timer); if (!cancelled) setState('playing'); };
    v.onerror = fail;
    (async () => {
      // Safari kendi HLS oynatıcısıyla daha iyi açıyor; diğer tarayıcılarda hls.js
      if (v.canPlayType('application/vnd.apple.mpegurl') && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent)) {
        v.src = cam.video;
      } else {
        const { default: Hls } = await import('hls.js');
        if (cancelled) return;
        if (!Hls.isSupported()) { fail(); return; }
        const hls = new Hls({ liveDurationInfinity: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1 });
        hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) fail(); });
        hls.loadSource(cam.video);
        hls.attachMedia(v);
        destroy = () => hls.destroy();
      }
      v.play().catch(() => { /* sessiz oynatma engellenirse kullanıcı başlatır */ });
    })();
    return () => { cancelled = true; clearTimeout(timer); destroy?.(); v.removeAttribute('src'); v.load(); };
  }, [cam.video]);

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
        <video ref={ref} muted playsInline controls className={state === 'failed' ? 'hidden' : 'h-full w-full'} />
        {state === 'loading' && <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Canlı yayın açılıyor…</div>}
        {state === 'failed' && <FrameLoop cam={cam} />}
        {state === 'playing' && <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">CANLI</span>}
        {state === 'failed' && <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">ANLIK GÖRÜNTÜ</span>}
      </div>
      {state === 'failed' && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          İBB'nin trafik kamerası yayın sunucusu (hls.ibb.gov.tr) şu an bağlantı vermiyor; İBB'nin kendi haritası da bu kameralarda görüntüye düşüyor.
          Bu yüzden kameranın her birkaç saniyede yenilenen karelerini gösteriyorum. Sunucu açıldığında yayın burada kendiliğinden oynar.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Link className="btn-primary h-8 text-xs" to={`/sanal?lat=${cam.lat}&lon=${cam.lon}`}><Box size={14} />Sanal kamera ve sokak fotoğrafı</Link>
        {cam.video && <a className="btn-outline h-8 text-xs" href={cam.video} target="_blank" rel="noreferrer"><ExternalLink size={14} />Yayını yeni sekmede aç</a>}
        <a className="btn-outline h-8 text-xs" href={UYM_MAP} target="_blank" rel="noreferrer"><MapIcon size={14} />İBB trafik haritası</a>
        <a className="btn-outline h-8 text-xs" href={`https://www.google.com/maps?q=${cam.lat},${cam.lon}&layer=t`} target="_blank" rel="noreferrer"><MapIcon size={14} />Google Haritalar trafik</a>
      </div>
    </div>
  );
}
