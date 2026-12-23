import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { distM, findPhotos, sequenceOf, type StreetPhoto } from '../lib/streetPhotos';
import { Pano } from '../lib/pano';
import { StreetLinks } from './StreetLinks';
import { Loading } from './ui';

/** Fotoğrafları bulur, küreye giydirir ve çekim sırasıyla oynatır */
function usePhotoTour(lat: number, lon: number, on: boolean) {
  const q = useQuery({ queryKey: ['sokak-foto', lat.toFixed(5), lon.toFixed(5)], queryFn: () => findPhotos(lat, lon), staleTime: 10 * 60_000, retry: 0 });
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
  return { q, photos, cur, seq, at, go, play, setPlay, setSel, box, ready: ready !== '', allBad: !!q.data?.photos.length && !photos.length };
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

/** Bir noktadaki gerçek sokak fotoğrafları ve aynı noktanın Google/Yandex bağlantıları */
export function StreetPhotos({ lat, lon }: { lat: number; lon: number }) {
  const t = usePhotoTour(lat, lon, true);
  const { q, photos, cur, box, setSel, setPlay } = t;
  return (
    <div className="space-y-3">
      {q.isLoading ? <div className="aspect-video"><Loading label="Bu noktanın fotoğrafları aranıyor…" /></div> : cur ? (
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
        <p className="rounded-xl bg-canvas p-6 text-center text-sm text-mute">{q.data?.failed.length ? 'Fotoğraf servisine ulaşılamadı.' : 'Bu noktanın çevresinde açık fotoğraf yok.'} Sokağı aşağıdaki haritalarda görebilirsiniz.</p>
      )}
      <StreetLinks lat={lat} lon={lon} />
    </div>
  );
}
