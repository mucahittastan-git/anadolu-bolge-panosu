import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { distM, findPhotos, getKey, googleEmbed, googleLink, sequenceOf, setKey, yandexLink, type StreetPhoto } from '../lib/streetPhotos';
import { Pano } from '../sanal/pano';
import { Loading } from './ui';

/** Fotoğrafları bulur, küreye giydirir ve çekim sırasıyla oynatır */
function usePhotoTour(lat: number, lon: number, on: boolean) {
  const token = getKey('mapillary');
  const q = useQuery({ queryKey: ['sokak-foto', lat.toFixed(5), lon.toFixed(5), !!token], queryFn: () => findPhotos(lat, lon), staleTime: 10 * 60_000, retry: 0 });
  const [sel, setSel] = useState<StreetPhoto | null>(null);
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  const [play, setPlay] = useState(true);
  const [ready, setReady] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const pano = useRef<Pano | null>(null);
  // Açılmayan fotoğraflar listeden düşer, sıradaki denenir
  const photos = useMemo(() => (q.data?.photos ?? []).filter((p) => !bad.has(p.id)), [q.data, bad]);
  const cur = photos.find((p) => p.id === sel?.id) ?? photos[0] ?? null;
  const seq = useMemo(() => (cur ? sequenceOf(photos, cur) : []), [cur, photos]);
  const at = cur ? seq.findIndex((x) => x.id === cur.id) : -1;
  const go = (d: number) => { if (seq.length) setSel(seq[(at + d + seq.length) % seq.length]!); };
  const show = on && !!cur;
  useEffect(() => {
    if (!show || !box.current) return;
    const p = new Pano(box.current); pano.current = p;
    return () => { p.dispose(); pano.current = null; };
  }, [show, lat, lon]);
  useEffect(() => {
    if (!show || !cur) return;
    let live = true;
    pano.current?.show(cur.url, cur.heading, cur.pano, cur.heading).then(() => { if (live) setReady(cur.id); }).catch(() => { if (live) setBad((b) => new Set(b).add(cur.id)); });
    return () => { live = false; };
  }, [show, cur]);
  // Tur oynarken çekim yönünde ilerlenir; durunca görüntü yavaşça çevreye döner
  useEffect(() => { if (pano.current) pano.current.autoRotate = !play || seq.length < 2; });
  useEffect(() => {
    if (!play || !show || seq.length < 2 || ready !== cur?.id) return;
    const h = setTimeout(() => go(1), 2600);
    return () => clearTimeout(h);
  });
  return { q, photos, cur, seq, at, go, play, setPlay, setSel, box, ready: ready !== '', token, allBad: !!q.data?.photos.length && !photos.length };
}
type Tour = ReturnType<typeof usePhotoTour>;

function Controls({ t, className }: { t: Tour; className: string }) {
  if (t.seq.length < 2) return null;
  return (
    <div className={`absolute left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-white ${className}`}>
      <button className="p-1.5" aria-label="Önceki" onClick={() => { t.setPlay(false); t.go(-1); }}><SkipBack size={16} /></button>
      <button className="p-1.5" aria-label={t.play ? 'Durdur' : 'Oynat'} onClick={() => t.setPlay(!t.play)}>{t.play ? <Pause size={18} /> : <Play size={18} />}</button>
      <button className="p-1.5" aria-label="Sonraki" onClick={() => { t.setPlay(false); t.go(1); }}><SkipForward size={16} /></button>
      <span className="px-1 text-xs tabular-nums">{t.at + 1}/{t.seq.length}</span>
    </div>
  );
}
const Credit = ({ p }: { p: StreetPhoto }) => <>© {p.by ?? 'katkıcı'}, <a className="underline" href={p.page} target="_blank" rel="noreferrer">{p.source}</a> ({p.license})</>;
const shot = (p: StreetPhoto) => new Date(p.at).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });

/** Kamera noktasındaki gerçek 360° fotoğraflar, tam ekran kamera görüntüsü gibi */
export function RealView({ lat, lon, name, onMore }: { lat: number; lon: number; name: string; onMore: () => void }) {
  const t = usePhotoTour(lat, lon, true);
  return (
    <div className="absolute inset-0 bg-[#120b1c] text-white">
      <div ref={t.box} className="absolute inset-0" />
      {t.cur && <>
        <span className="cctv pointer-events-none absolute inset-0" />
        <div className="absolute left-4 top-[112px] font-mono text-sm sm:top-[76px]" style={{ textShadow: '0 0 3px #000, 0 1px 2px #000' }}>
          <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-400" />GERÇEK FOTOĞRAF · {shot(t.cur)}</div>
          <div className="mt-1">{name} · noktaya {Math.round(distM(t.cur, { lat, lon }))} m</div>
          <div className="mt-1 font-sans text-xs opacity-90"><Credit p={t.cur} /></div>
        </div>
        <Controls t={t} className="bottom-[76px]" />
      </>}
      {(t.q.isLoading || (t.cur && !t.ready)) && <div className="absolute inset-0 grid place-items-center text-sm">Gerçek fotoğraf aranıyor…</div>}
      {!t.q.isLoading && !t.cur && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm">
          <div>{t.q.data?.failed.length || t.allBad ? 'Fotoğraf servisine şu an ulaşılamadı.' : 'Bu noktanın 600 m çevresinde açık lisanslı sokak fotoğrafı yok.'}<br /><button className="btn-primary mt-3" onClick={onMore}>Diğer kaynakları göster</button></div>
        </div>
      )}
    </div>
  );
}

/** Bir noktadaki gerçek sokak fotoğrafları: 360° görüntüleyici, Google ve Yandex seçenekleri */
export function StreetPhotos({ lat, lon, heading }: { lat: number; lon: number; heading: number }) {
  const qc = useQueryClient();
  const google = getKey('google');
  const [tab, setTab] = useState<'acik' | 'google'>('acik');
  const [keys, setKeys] = useState(false);
  const t = usePhotoTour(lat, lon, tab === 'acik');
  const { q, photos, cur, box, token, setSel, setPlay } = t;

  return (
    <div className="space-y-3">
      <div className="inline-flex gap-0.5 rounded-lg bg-canvas p-0.5">
        {([['acik', '360° fotoğraflar'], ['google', 'Google Street View']] as const).map(([k, l]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)} className={`h-8 rounded-md px-3 text-sm ${tab === k ? 'bg-white font-semibold shadow-sm' : 'text-mute'}`}>{l}</button>
        ))}
      </div>

      {tab === 'google' ? (google ? (
        <iframe title="Google Street View" className="aspect-video w-full rounded-xl border-0 bg-black" src={googleEmbed(google, lat, lon, heading)} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <div className="grid aspect-video place-items-center rounded-xl bg-canvas p-6 text-center text-sm text-mute"><div>Google görüntüsünün burada açılması için ücretsiz bir Google Maps anahtarı gerekiyor.<br /><button className="mt-2 text-plum underline" onClick={() => setKeys(true)}>Anahtar ekle</button></div></div>
      )) : q.isLoading ? <div className="aspect-video"><Loading label="Bu noktanın fotoğrafları aranıyor…" /></div> : cur ? (
        <>
          <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
            <div ref={box} className="absolute inset-0" />
            <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">Gerçek fotoğraf · {shot(cur)} · {Math.round(distM(cur, { lat, lon }))} m</span>
            <Controls t={t} className="bottom-2" />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {photos.slice(0, 30).map((p) => (
              <button key={p.id} onClick={() => { setSel(p); setPlay(false); }} className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${p.id === cur.id ? 'border-brand' : 'border-transparent'}`}>
                <img src={p.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />{p.pano && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[10px] text-white">360°</span>}
              </button>
            ))}
          </div>
          <p className="text-xs text-mute"><Credit p={cur} /></p>
        </>
      ) : (
        <div className="grid aspect-video place-items-center rounded-xl bg-canvas p-6 text-center text-sm text-mute">
          <div>{q.data?.failed.length ? `${q.data.failed.join(' ve ')} servisine ulaşılamadı.` : 'Bu noktanın 600 m çevresinde açık lisanslı fotoğraf bulunamadı.'}
            {!token && <><br />Mapillary anahtarı eklenince çok daha fazla fotoğraf aranır. <button className="text-plum underline" onClick={() => setKeys(true)}>Anahtar ekle</button></>}</div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <a className="btn-outline h-8 text-xs" href={googleLink(lat, lon, heading)} target="_blank" rel="noreferrer"><ExternalLink size={14} />Google Street View'da aç</a>
        <a className="btn-outline h-8 text-xs" href={yandexLink(lat, lon)} target="_blank" rel="noreferrer"><ExternalLink size={14} />Yandex panoramada aç</a>
        <button className="btn-outline h-8 text-xs" onClick={() => setKeys(!keys)}><KeyRound size={14} />Anahtarlar</button>
      </div>
      {keys && (
        <form className="space-y-3 rounded-xl border border-line p-3 text-sm" onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget);
          setKey('mapillary', String(f.get('m') ?? '')); setKey('google', String(f.get('g') ?? '')); setKeys(false);
          if (f.get('g')) setTab('google'); void qc.invalidateQueries({ queryKey: ['sokak-foto'] });
        }}>
          <label className="grid gap-1"><span className="font-medium">Mapillary erişim anahtarı <a className="font-normal text-plum underline" href="https://www.mapillary.com/dashboard/developers" target="_blank" rel="noreferrer">ücretsiz al</a></span><input name="m" className="input" defaultValue={token} placeholder="MLY|…" autoComplete="off" /></label>
          <label className="grid gap-1"><span className="font-medium">Google Maps Embed API anahtarı <a className="font-normal text-plum underline" href="https://developers.google.com/maps/documentation/embed/get-api-key" target="_blank" rel="noreferrer">nasıl alınır</a></span><input name="g" className="input" defaultValue={google} placeholder="AIza…" autoComplete="off" /></label>
          <p className="text-xs text-mute">Anahtarlar yalnızca bu tarayıcıda saklanır.</p>
          <button className="btn-primary">Kaydet</button>
        </form>
      )}
    </div>
  );
}
