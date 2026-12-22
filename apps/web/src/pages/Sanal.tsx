import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp, Camera as CameraIcon, Footprints, Glasses, Grid2x2, Image as ImageIcon, KeyRound, Map as MapIcon, Moon, Orbit, Sun, Video } from 'lucide-react';
import type { FeatureCollection, Geometry } from 'geojson';
import { useGeo, useNeighborhoods } from '../api/hooks';
import { useMahalle3D, useNetBorders } from '../api/mahalle3d';
import { useCameras } from '../api/traffic';
import { inPoly, junctionCams, loadMahalle3D, toLngLat, toLocal, touching, type CamSpot, type Pt } from '../lib/mahalle3d';
import { estimate, liveTraffic } from '../lib/roadTraffic';
import { LEVELS, type Camera } from '../lib/traffic';
import { City, type ViewMode } from '../sanal/city';
import { CameraPlayer } from '../components/CameraView';
import { PlaceSearch } from '../components/PlaceSearch';
import { RealView, StreetPhotos } from '../components/StreetPhotos';
import { Loading, Modal } from '../components/ui';

const MODES: { k: ViewMode; label: string; icon: ReactNode }[] = [
  { k: 'drone', label: 'Kuş bakışı', icon: <Orbit size={16} /> },
  { k: 'yuru', label: 'Sokakta gez', icon: <Footprints size={16} /> },
  { k: 'kamera', label: 'Kamera', icon: <Video size={16} /> },
  { k: 'gercek', label: 'Gerçek görüntü', icon: <ImageIcon size={16} /> },
  { k: 'duvar', label: 'Kamera duvarı', icon: <Grid2x2 size={16} /> },
];
const DEFAULT = { d: 'Kadıköy', n: 'Caferağa' };

function nbAt(fc: FeatureCollection<Geometry, { ilce: string; mahalle: string }>, lon: number, lat: number) {
  return fc.features.find((f) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    return polys.some((p) => inPoly([lon, lat], p[0] as Pt[]) && !p.slice(1).some((h) => inPoly([lon, lat], h as Pt[])));
  })?.properties;
}

export default function SanalPage() {
  const [params, setParams] = useSearchParams();
  const nbs = useNeighborhoods();
  const net = useNetBorders();
  const ibb = useCameras();
  const lat = Number(params.get('lat')), lon = Number(params.get('lon'));
  const nb = useMemo(() => {
    if (!nbs.data) return undefined;
    const byId = nbs.data.find((n) => n.id === Number(params.get('m')));
    if (byId) return byId;
    if (lat && lon) { if (!net.data) return undefined; const p = nbAt(net.data.mahalle, lon, lat); const hit = p && nbs.data.find((n) => n.name === p.mahalle && n.districtName === p.ilce); if (hit) return hit; }
    return nbs.data.find((n) => n.name === DEFAULT.n && n.districtName === DEFAULT.d) ?? nbs.data[0];
  }, [nbs.data, net.data, params, lat, lon]);
  const data = useMahalle3D(nb);
  const water = useGeo('layers/water');
  const land = useGeo('layers/context');
  const districts = useGeo('districts');
  const live = useQuery({ queryKey: ['trafik', 'mahalle3d', nb?.id], queryFn: () => liveTraffic(data.data!), enabled: !!data.data, refetchInterval: 60_000, retry: 0 });
  const traffic = useMemo(() => live.data ?? (data.data ? estimate(data.data) : null), [live.data, data.data]);

  /** Mahalledeki gerçek İBB kameraları + ana kavşaklardaki sanal kameralar */
  const cams = useMemo<(CamSpot & { ibb?: Camera })[]>(() => {
    const m = data.data;
    if (!m) return [];
    const real = (ibb.data ?? []).map((c) => ({ c, at: toLocal(m.origin, c.lon, c.lat) })).filter(({ at }) => m.border.some((b) => inPoly(at, b))).map(({ c, at }) => {
      let best = { d: 1e9, h: 0 };
      for (const r of m.roads) if (r.cls <= 5) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1]!, b = r.pts[i]!, d = Math.hypot((a[0] + b[0]) / 2 - at[0], (a[1] + b[1]) / 2 - at[1]) + r.cls * 6; if (d < best.d) best = { d, h: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }
      return { id: c.id, name: c.name, at, heading: best.h, real: true, ibb: c };
    });
    const extra = junctionCams(m, 9).filter((j) => !real.some((r) => Math.hypot(r.at[0] - j.at[0], r.at[1] - j.at[1]) < 60));
    return [...real, ...extra].slice(0, 12);
  }, [data.data, ibb.data]);

  const box = useRef<HTMLDivElement>(null);
  const city = useRef<City | null>(null);
  const [ready, setReady] = useState(false);
  const [glError, setGlError] = useState(false);
  const [mode, setMode] = useState<ViewMode>((params.get('gorunum') as ViewMode) || (params.get('lat') ? 'kamera' : 'drone'));
  const [active, setActive] = useState<string | null>(params.get('kam'));
  const [night, setNight] = useState(false);
  const [flow, setFlow] = useState(true);
  const [border, setBorder] = useState(true);
  const [q, setQ] = useState('');
  const [photo, setPhoto] = useState<{ lat: number; lon: number; heading: number; name: string } | null>(null);
  const [realCam, setRealCam] = useState<Camera | null>(null);
  const [vr, setVr] = useState(false);
  const tiles = useRef(new Map<string, HTMLElement>());

  useEffect(() => { navigator.xr?.isSessionSupported('immersive-vr').then(setVr).catch(() => {}); }, []);

  useEffect(() => {
    const m = data.data;
    if (!m || !box.current) return;
    let c: City;
    try { c = new City(box.current, m, estimate(m).levels, { onPick: (id) => { setActive(id); setMode('kamera'); } }); } catch (e) { console.error(e); setGlError(true); return; }
    city.current = c; if (import.meta.env.DEV) (window as unknown as { __city: City }).__city = c;
    if (!(import.meta.env.DEV && new URLSearchParams(location.search).has('dur'))) c.start();
    setReady(true);
    return () => { c.dispose(); city.current = null; setReady(false); };
  }, [data.data]);
  // Komşu mahalleler, ana sahne açıldıktan sonra tek tek eklenir
  useEffect(() => {
    const c = city.current;
    if (!ready || !c || !nb || !net.data) return;
    let stop = false;
    (async () => { for (const n of touching(net.data, nb.districtName, nb.name).slice(0, 7)) { const x = await loadMahalle3D(n.district, n.name).catch(() => null); if (stop || city.current !== c) return; if (x) c.addContext(x); } })();
    return () => { stop = true; };
  }, [ready, net.data, nb]);
  useEffect(() => { if (ready && water.data && land.data && districts.data) city.current!.addTerrain([districts.data, land.data], water.data); }, [ready, water.data, land.data, districts.data]);
  useEffect(() => {
    if (!ready || !cams.length) return;
    city.current!.setCams(cams);
    let id = active && cams.some((c) => c.id === active) ? active : null;
    if (!id && lat && lon && data.data) { const p = toLocal(data.data.origin, lon, lat); id = [...cams].sort((a, b) => Math.hypot(a.at[0] - p[0], a.at[1] - p[1]) - Math.hypot(b.at[0] - p[0], b.at[1] - p[1]))[0]!.id; }
    setActive(id ?? cams[0]!.id);
  }, [ready, cams]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && traffic && city.current) city.current.setLevels(traffic.levels); }, [ready, traffic]);
  useEffect(() => { if (ready) city.current!.setNight(night ? 1 : 0); }, [ready, night]);
  useEffect(() => { if (ready) city.current!.setFlow(flow); }, [ready, flow]);
  useEffect(() => { if (ready) city.current!.setBorder(border); }, [ready, border]);
  useEffect(() => { if (ready) city.current!.setMode(mode, active); }, [ready, mode, active]);
  const wall = cams.slice(0, 9);
  useEffect(() => { if (ready) city.current!.tiles = wall.map((c) => ({ id: c.id, rect: () => tiles.current.get(c.id)?.getBoundingClientRect() })); });

  const pickNb = (id: number) => { setActive(null); setMode('drone'); setParams({ m: String(id) }); };
  const openPhoto = () => { const p = city.current?.position(); if (p) setPhoto({ ...p, name: mode === 'kamera' || mode === 'gercek' ? cams.find((c) => c.id === active)?.name ?? '' : nb?.name ?? '' }); };
  const cur = cams.find((c) => c.id === active);

  if (!nbs.data || (!nb && net.isLoading)) return <Loading />;
  const share = traffic && data.data ? LEVELS.map((l) => {
    let t = 0, k = 0;
    data.data!.roads.forEach((r, i) => { if (r.cls > 5) return; const L = r.pts.reduce((s, p, j) => (j ? s + Math.hypot(p[0] - r.pts[j - 1]![0], p[1] - r.pts[j - 1]![1]) : 0), 0); t += L; if (traffic.levels[i] === l.c) k += L; });
    return { ...l, v: t ? k / t : 0 };
  }) : [];

  return (
    <div className="relative h-full min-h-[560px] overflow-hidden bg-[#c3d3df]">
      <div ref={box} className="absolute inset-0" />
      {(data.isLoading || (!ready && !glError && !data.error)) && <div className="absolute inset-0 grid place-items-center bg-canvas/80"><Loading label={`${nb?.name ?? ''} üç boyutlu kuruluyor…`} /></div>}
      {(data.error || glError) && <div className="absolute inset-0 grid place-items-center bg-canvas p-6 text-center">{glError ? 'Bu tarayıcı 3D görüntüyü (WebGL) açamadı.' : (data.error as Error).message}</div>}

      {mode === 'duvar' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[104px] grid auto-rows-fr grid-cols-1 gap-1.5 p-2 sm:top-16 sm:grid-cols-2 lg:grid-cols-3">
          {wall.map((c, i) => (
            <button key={c.id} ref={(e) => { if (e) tiles.current.set(c.id, e); else tiles.current.delete(c.id); }} onClick={() => { setActive(c.id); setMode('kamera'); }}
              className={clsx('pointer-events-auto relative min-h-0 overflow-hidden rounded-md text-left ring-1 ring-white/15 hover:ring-2 hover:ring-brand', i > 3 && 'max-sm:hidden')}><CctvOverlay name={c.name} no={i + 1} small /></button>
          ))}
        </div>
      )}
      {mode === 'kamera' && cur && <div className="pointer-events-none absolute inset-0"><CctvOverlay name={cur.name} no={cams.indexOf(cur) + 1} /></div>}

      {mode === 'gercek' && cur && data.data && (() => {
        const [lo, la] = toLngLat(data.data.origin, cur.at);
        return <RealView key={cur.id} lat={la} lon={lo} name={cur.name} onMore={openPhoto} />;
      })()}

      <div className="absolute left-3 right-3 top-3 z-20 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-white/95 p-1.5 shadow-sm">
          <PlaceSearch className="w-44 sm:w-56" neighborhoods={nbs.data} value={q} onChange={setQ} onPick={(p) => pickNb(p.id)} />
          <div className="hidden pr-2 leading-tight sm:block"><b className="font-display">{nb?.name}</b><div className="text-xs text-mute">{nb?.districtName}</div></div>
        </div>
        <div className="flex gap-0.5 rounded-xl border border-line bg-white/95 p-1 shadow-sm" role="group" aria-label="Görünüm">
          {MODES.map((x) => <button key={x.k} aria-pressed={mode === x.k} title={x.label} onClick={() => setMode(x.k)} className={clsx('inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm', mode === x.k ? 'bg-plum font-semibold text-white' : 'hover:bg-plum-50')}>{x.icon}<span className="max-lg:sr-only">{x.label}</span></button>)}
        </div>
        <div className="ml-auto flex gap-0.5 rounded-xl border border-line bg-white/95 p-1 shadow-sm">
          <button className="btn-ghost px-2.5" onClick={() => setNight(!night)} aria-label={night ? 'Gündüze geç' : 'Geceye geç'}>{night ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button className="btn-ghost px-2.5" onClick={openPhoto}><KeyRound size={16} /><span className="max-xl:sr-only">Google / Yandex</span></button>
          {vr && <button className="btn-ghost px-2.5" onClick={() => void city.current?.enterVr()}><Glasses size={16} />VR</button>}
        </div>
      </div>

      {mode === 'drone' && traffic && (
        <div className="absolute bottom-3 left-3 z-10 w-64 max-w-[calc(100%-24px)] rounded-xl border border-line bg-white/95 p-3 text-sm shadow-sm">
          <div className="flex items-center gap-2"><b className="mr-auto">Trafik</b><span className={clsx('chip', traffic.source === 'canli' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900')}>{traffic.source === 'canli' ? 'İBB canlı verisi' : 'Saate göre tahmin'}</span></div>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full">{share.map((s) => <div key={s.c} style={{ width: `${s.v * 100}%`, background: s.color }} title={s.label} />)}</div>
          <div className="mt-1 flex justify-between text-[11px] text-mute"><span>Serbest</span><span>Çok yoğun</span></div>
          <div className="mt-2 flex gap-4">
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-plum" checked={flow} onChange={(e) => setFlow(e.target.checked)} />Yoğunluk rengi</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-plum" checked={border} onChange={(e) => setBorder(e.target.checked)} />Sınır</label>
          </div>
          <details className="mt-2 text-xs text-mute"><summary className="cursor-pointer">Neler gerçek, neler canlandırma?</summary>Sokaklar, bina yerleri ve sınır gerçek harita verisi. Çoğu binanın kat sayısı, cepheler, araçlar ve yayalar canlandırmadır.{traffic.source === 'canli' && ` ${traffic.matched} yol parçasının yoğunluğu İBB ölçümünden, kalanı tahmin.`}</details>
          {nb && <Link to={`/harita?m=${nb.id}`} className="mt-2 inline-flex items-center gap-1 text-plum underline"><MapIcon size={14} />Haritada aç</Link>}
        </div>
      )}
      {mode === 'yuru' && <>
        <p className="absolute bottom-3 left-3 z-10 rounded-lg bg-black/60 px-3 py-1.5 text-xs text-white max-sm:hidden">Sürükleyerek bakın, W A S D ile yürüyün, Shift ile hızlanın</p>
        <button aria-label="İlerle" className="absolute bottom-6 right-6 z-10 grid size-16 select-none place-items-center rounded-full bg-white/90 shadow-lg active:bg-brand active:text-white sm:hidden"
          onPointerDown={() => { if (city.current) city.current.forward = 1; }} onPointerUp={() => { if (city.current) city.current.forward = 0; }} onPointerCancel={() => { if (city.current) city.current.forward = 0; }} onContextMenu={(e) => e.preventDefault()}><ArrowUp size={28} /></button>
      </>}
      {(mode === 'kamera' || mode === 'gercek') && cur && (
        <div className="absolute inset-x-3 bottom-3 z-10 flex items-end gap-2">
          <div className="flex gap-1.5 overflow-x-auto rounded-xl bg-black/55 p-1.5">
            {cams.map((c, i) => <button key={c.id} onClick={() => setActive(c.id)} className={clsx('shrink-0 rounded-lg px-3 py-1.5 text-left text-xs text-white', c.id === active ? 'bg-brand' : 'hover:bg-white/15')}><CameraIcon size={12} className="mr-1 inline" />{i + 1}. {c.name}</button>)}
          </div>
          {cur.ibb && <button className="btn-primary ml-auto shrink-0" onClick={() => setRealCam(cur.ibb!)}><Video size={15} />İBB görüntüsü</button>}
        </div>
      )}

      <Modal open={!!photo} onClose={() => setPhoto(null)} title={`Gerçek fotoğraf: ${photo?.name ?? ''}`} wide>{photo && <StreetPhotos {...photo} />}</Modal>
      <Modal open={!!realCam} onClose={() => setRealCam(null)} title={realCam?.name ?? ''} wide>{realCam && <CameraPlayer cam={realCam} />}</Modal>
    </div>
  );
}

function CctvOverlay({ name, no, small }: { name: string; no: number; small?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(h); }, []);
  return (
    <span className="cctv absolute inset-0 block font-mono text-white" style={{ textShadow: '0 0 3px #000, 0 1px 2px #000' }}>
      <span className={clsx('absolute flex items-center gap-2', small ? 'left-2 top-1.5 text-[11px]' : 'left-4 top-[112px] text-sm sm:top-[76px]')}><span className="size-2 animate-pulse rounded-full bg-violet-400" />SANAL KAMERA {String(no).padStart(2, '0')}</span>
      <span className={clsx('absolute max-w-[92%] truncate', small ? 'bottom-1.5 left-2 text-[11px]' : 'bottom-[72px] left-4 text-base')}>{name}</span>
      <span className={clsx('absolute tabular-nums', small ? 'right-2 top-1.5 text-[11px] max-xl:hidden' : 'right-4 top-[112px] text-sm sm:top-[76px]')}>{now.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span>
    </span>
  );
}
