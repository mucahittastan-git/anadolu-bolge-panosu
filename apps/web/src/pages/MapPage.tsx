import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import clsx from 'clsx';
import { Box, Camera as CameraIcon, Crosshair, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { SHIFTS, SHIFT_LABEL, trLower, type Shift } from '@tms/shared';
import { useGeo, useModel, type Model } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt } from '../lib/format';
import { Avatar, ClearFilters, Dot, Loading, ShiftIcon } from '../components/ui';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { useCameras, useDistrictTraffic } from '../api/traffic';
import { LEVELS, statusOf } from '../lib/traffic';
import { useMahalle3D, useNetBorders } from '../api/mahalle3d';
import { roadLabels, toGeoJson, type NetBorders } from '../lib/mahalle3d';
import { estimate, liveTraffic } from '../lib/roadTraffic';
import { PlaceSearch, type Place } from '../components/PlaceSearch';

maplibregl.setWorkerUrl(workerUrl);

type Mode = 'district' | 'carrier';
const UNASSIGNED = '#ddd6e6';

function bboxOf(fc: GeoJSON.FeatureCollection): LngLatBoundsLike {
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') { const [x, y] = c as [number, number]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    else (c as unknown[]).forEach(walk);
  };
  for (const f of fc.features) if (f.geometry && 'coordinates' in f.geometry) walk(f.geometry.coordinates);
  return [[x0, y0], [x1, y1]];
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** API'deki sınırların yerine, komşularıyla kenarı birebir çakışan ayrıntılı çizgileri koyar */
function withNet(fc: GeoJSON.FeatureCollection, net: GeoJSON.FeatureCollection, keyOf: (p: Record<string, unknown>) => string, netKey: (p: Record<string, unknown>) => string): GeoJSON.FeatureCollection {
  const by = new Map(net.features.map((f) => [netKey(f.properties ?? {}), f.geometry]));
  return { ...fc, features: fc.features.map((f) => ({ ...f, geometry: by.get(keyOf(f.properties ?? {})) ?? f.geometry })) };
}
/** Seçilen alanın dışını örten maske */
function maskOf(g: GeoJSON.Geometry): GeoJSON.FeatureCollection {
  const holes = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).map((p) => p[0]!);
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[26, 39], [32, 39], [32, 43], [26, 43], [26, 39]], ...holes] } }] };
}

export default function MapPage() {
  const { shift } = useUi();
  const m = useModel(shift);
  const mSabah = useModel('sabah');
  const mAksam = useModel('aksam');
  const rawDistricts = useGeo('districts');
  const rawNbs = useGeo('neighborhoods');
  const net = useNetBorders();
  const [params, setParams] = useSearchParams();
  // Ayrıntılı sınırlar gelmezse eldeki sınırlarla devam edilir
  const settled = net.data || net.error;
  const dNames = m?.districts;
  const districts = useMemo(() => ({ data: rawDistricts.data && settled ? (net.data ? withNet(rawDistricts.data, (net.data as NetBorders).ilce, (p) => String(p.name), (p) => String(p.ilce)) : rawDistricts.data) : undefined }), [rawDistricts.data, net.data, settled]);
  const nbs = useMemo(() => {
    if (!rawNbs.data || !settled || !dNames) return { data: undefined };
    const dn = new Map(dNames.map((d) => [d.id, d.name]));
    return { data: net.data ? withNet(rawNbs.data, net.data.mahalle, (p) => `${dn.get(Number(p.districtId))}|${p.name}`, (p) => `${p.ilce}|${p.mahalle}`) : rawNbs.data };
  }, [rawNbs.data, net.data, settled, dNames]);
  const context = useGeo('layers/context');
  const roads = useGeo('layers/roads');
  const water = useGeo('layers/water');
  const ready = m && districts.data && nbs.data && context.data && roads.data && water.data;

  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{ d: maplibregl.Marker[]; n: maplibregl.Marker[] }>({ d: [], n: [] });
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<Mode>('district');
  const [labels, setLabels] = useState(true);
  const [sel, setSel] = useState<{ district: number; nb: number | null } | null>(null);
  const [focus, setFocus] = useState<number | null>(null); // assignment id
  const [drawer, setDrawer] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [showTraffic, setShowTraffic] = useState(true);
  const selNb = sel?.nb ? m?.nbById.get(sel.nb) : undefined;
  const detail3d = useMahalle3D(selNb);
  const live = useQuery({ queryKey: ['trafik', 'mahalle3d', sel?.nb], queryFn: () => liveTraffic(detail3d.data!), enabled: !!detail3d.data && detail3d.data.name === selNb?.name, refetchInterval: 60_000, retry: 0 });

  /* Haritayı bir kez kur */
  useEffect(() => {
    if (!ready || map.current || !el.current) return;
    const mp = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe7f1' } }] },
      bounds: bboxOf(districts.data!), fitBoundsOptions: { padding: 30 }, attributionControl: false, dragRotate: false, pitchWithRotate: false,
    });
    mp.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    mp.on('load', () => {
      mp.addSource('context', { type: 'geojson', data: context.data! });
      mp.addSource('nb', { type: 'geojson', data: nbs.data!, promoteId: 'id' });
      mp.addSource('districts', { type: 'geojson', data: districts.data!, promoteId: 'id' });
      mp.addSource('water', { type: 'geojson', data: water.data! });
      mp.addSource('roads', { type: 'geojson', data: roads.data! });
      mp.addLayer({ id: 'context-fill', type: 'fill', source: 'context', paint: { 'fill-color': '#eceaf0' } });
      mp.addLayer({ id: 'context-line', type: 'line', source: 'context', paint: { 'line-color': '#c8c2d2', 'line-width': 1 } });
      mp.addLayer({ id: 'nb-fill', type: 'fill', source: 'nb', paint: { 'fill-color': UNASSIGNED, 'fill-opacity': 0.82 } });
      mp.addLayer({ id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': '#b9d3ec' } });
      mp.addLayer({ id: 'road-casing', type: 'line', source: 'roads', filter: ['<=', ['get', 'c'], 2], paint: { 'line-color': '#5b4a6e', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 14, 5] }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      mp.addLayer({ id: 'road-major', type: 'line', source: 'roads', filter: ['<=', ['get', 'c'], 2], paint: { 'line-color': '#ffb27a', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 3.2] }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      mp.addLayer({ id: 'road-primary', type: 'line', source: 'roads', filter: ['==', ['get', 'c'], 3], paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 2.6] } });
      mp.addLayer({ id: 'road-secondary', type: 'line', source: 'roads', minzoom: 12, filter: ['==', ['get', 'c'], 4], paint: { 'line-color': '#ffffff', 'line-width': 1.2, 'line-opacity': 0.85 } });
      // Seçili mahallenin sokakları, binaları ve yeşil alanları
      for (const s of ['d-greens', 'd-buildings', 'd-roads', 'mask']) mp.addSource(s, { type: 'geojson', data: EMPTY });
      mp.addSource('sel', { type: 'geojson', data: EMPTY });
      mp.addLayer({ id: 'sel-ground', type: 'fill', source: 'sel', paint: { 'fill-color': '#f7f4ee' } });
      mp.addLayer({ id: 'd-greens', type: 'fill', source: 'd-greens', paint: { 'fill-color': ['match', ['get', 'k'], 2, '#cfdcc4', 3, '#bfe0cf', '#c9e6b4'] } });
      const w = (a: number, b: number): ExpressionSpecification => ['interpolate', ['exponential', 1.7], ['zoom'], 12, ['match', ['get', 'c'], [0, 1, 2], a * 1.8, [3, 4], a * 1.3, a * 0.6], 17, ['match', ['get', 'c'], [0, 1, 2], b * 1.7, [3, 4], b * 1.25, 6, b * 0.4, b * 0.8]];
      const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
      mp.addLayer({ id: 'd-road-casing', type: 'line', source: 'd-roads', layout: round, paint: { 'line-color': '#cbc3b6', 'line-width': w(2.6, 19) } });
      mp.addLayer({ id: 'd-road', type: 'line', source: 'd-roads', layout: round, paint: { 'line-color': ['match', ['get', 'c'], [0, 1, 2], '#ffd37a', [3, 4], '#ffeab5', '#ffffff'], 'line-width': w(1.7, 16) } });
      mp.addLayer({ id: 'd-buildings', type: 'fill', source: 'd-buildings', minzoom: 13.5, paint: { 'fill-color': ['match', ['get', 'k'], 1, '#d9d3e4', 2, '#f3dcc0', 3, '#cfe0e2', '#e4ddd2'], 'fill-outline-color': '#c9bfb0' } });
      mp.addLayer({ id: 'd-traffic', type: 'line', source: 'd-roads', filter: ['<=', ['get', 'c'], 5], layout: round, paint: { 'line-color': ['match', ['get', 't'], ...LEVELS.flatMap((l) => [l.c, l.color]), '#77b791'] as unknown as ExpressionSpecification, 'line-width': w(1, 6), 'line-opacity': ['match', ['get', 'c'], 5, 0.55, 0.95] } });
      mp.addLayer({ id: 'nb-casing', type: 'line', source: 'nb', layout: round, paint: { 'line-color': '#ffffff', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 4.5] } });
      mp.addLayer({ id: 'nb-line', type: 'line', source: 'nb', layout: { 'line-join': 'round' }, paint: { 'line-color': '#4b2a7d', 'line-opacity': 0.75, 'line-dasharray': [3, 1.6], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 14, 1.7] } });
      mp.addLayer({ id: 'district-casing', type: 'line', source: 'districts', paint: { 'line-color': '#ffffff', 'line-width': 4 } });
      mp.addLayer({ id: 'district-line', type: 'line', source: 'districts', paint: { 'line-color': '#2a1450', 'line-width': 1.6 } });
      mp.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.5 } });
      mp.addLayer({ id: 'nb-sel-glow', type: 'line', source: 'sel', layout: round, paint: { 'line-color': '#ff3b1f', 'line-opacity': 0.22, 'line-width': 15, 'line-blur': 5 } });
      mp.addLayer({ id: 'nb-sel-casing', type: 'line', source: 'sel', layout: round, paint: { 'line-color': '#ffffff', 'line-width': 7.5 } });
      mp.addLayer({ id: 'nb-sel', type: 'line', source: 'sel', layout: round, paint: { 'line-color': '#f0320f', 'line-width': 4 } });
      mp.addLayer({ id: 'district-sel', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], -1], paint: { 'line-color': '#562898', 'line-width': 3.5 } });
      mp.on('click', 'nb-fill', (e) => {
        const p = e.features?.[0]?.properties as { id: number; districtId: number } | undefined;
        if (p) { setSel({ district: p.districtId, nb: p.id }); setFocus(null); setQ(''); }
      });
      mp.on('mouseenter', 'nb-fill', () => { mp.getCanvas().style.cursor = 'pointer'; });
      mp.on('mouseleave', 'nb-fill', () => { mp.getCanvas().style.cursor = ''; });
      setLoaded(true);
    });
    map.current = mp;
    return () => { mp.remove(); map.current = null; setLoaded(false); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Renkler: ilçeye ya da taşımacıya göre, odak varsa diğerleri soluk */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || !m) return;
    const pairs: (number | string)[] = [];
    for (const n of m.neighborhoods) {
      const a = m.owner.get(n.id);
      const color = mode === 'district' ? m.districts.find((d) => d.id === n.districtId)!.color : a ? m.carrierById.get(a.carrierId)!.color : UNASSIGNED;
      pairs.push(n.id, color);
    }
    mp.setPaintProperty('nb-fill', 'fill-color', ['match', ['get', 'id'], ...pairs, UNASSIGNED] as unknown as ExpressionSpecification);
    const focusA = focus != null ? [...m.board.assignments].find((a) => a.id === focus) : undefined;
    mp.setPaintProperty('nb-fill', 'fill-opacity', focusA
      ? ['case', ['in', ['get', 'id'], ['literal', focusA.neighborhoodIds]], 0.95, 0.18] as ExpressionSpecification
      : (mode === 'carrier' ? ['case', ['in', ['get', 'id'], ['literal', [...m.owner.keys()]]], 0.85, 0.45] as ExpressionSpecification : 0.8));
  }, [loaded, m, mode, focus]);

  /* Seçim çizgileri */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp) return;
    const f = sel?.nb ? nbs.data?.features.find((x) => (x.properties as { id: number }).id === sel.nb) : undefined;
    (mp.getSource('sel') as GeoJSONSource).setData(f ? { type: 'FeatureCollection', features: [f] } : EMPTY);
    (mp.getSource('mask') as GeoJSONSource).setData(f ? maskOf(f.geometry) : EMPTY);
    for (const l of ['road-casing', 'road-major', 'road-primary', 'road-secondary']) mp.setPaintProperty(l, 'line-opacity', f ? ['step', ['zoom'], 1, 13, 0.35] : 1);
    mp.setFilter('district-sel', ['==', ['get', 'id'], sel && !sel.nb ? sel.district : -1]);
  }, [loaded, sel, nbs.data]);

  /* Seçili mahallenin içi: sokaklar, binalar, trafik ve cadde adları */
  useEffect(() => {
    const mp = map.current, d = detail3d.data;
    if (!loaded || !mp) return;
    const set = (id: string, data: GeoJSON.FeatureCollection) => (mp.getSource(id) as GeoJSONSource).setData(data);
    if (!d || !selNb || d.name !== selNb.name || d.district !== selNb.districtName) { for (const s of ['d-greens', 'd-buildings', 'd-roads']) set(s, EMPTY); return; }
    const g = toGeoJson(d), levels = (live.data ?? estimate(d)).levels;
    g.roads.features.forEach((f, i) => { f.properties!.t = levels[i]; });
    set('d-greens', g.greens); set('d-buildings', g.buildings); set('d-roads', g.roads);
    const list = roadLabels(d, 90).map((l) => {
      const div = document.createElement('div');
      div.className = `map-label ${l.cls <= 4 ? 'text-[11px] font-semibold text-[#6b4a12]' : 'text-[10px] text-ink/70'}`;
      div.textContent = l.name;
      return { l, mk: new maplibregl.Marker({ element: div }).setLngLat(l.at) };
    });
    // Üst üste binen adlar gizlenir; ana yollar önceliklidir
    const sync = () => {
      const z = mp.getZoom(), used: { x: number; y: number; w: number }[] = [];
      for (const { l, mk } of list) {
        const p = mp.project(l.at), w = l.name.length * 6;
        const ok = labels && (l.cls <= 4 ? z > 13.3 : z > 14.8) && !used.some((u) => Math.abs(u.x - p.x) < (u.w + w) / 2 + 6 && Math.abs(u.y - p.y) < 17);
        if (ok) { used.push({ x: p.x, y: p.y, w }); mk.addTo(mp); } else mk.remove();
      }
    };
    sync(); mp.on('zoomend', sync);
    return () => { mp.off('zoomend', sync); for (const x of list) x.mk.remove(); };
  }, [loaded, detail3d.data, selNb, live.data, labels]);
  useEffect(() => { if (loaded) map.current?.setLayoutProperty('d-traffic', 'visibility', showTraffic ? 'visible' : 'none'); }, [loaded, showTraffic]);

  /* Adresten gelen mahalle (?m=) */
  useEffect(() => {
    const n = m?.nbById.get(Number(params.get('m')));
    if (!loaded || !n || sel?.nb === n.id) return;
    setSel({ district: n.districtId, nb: n.id }); setQ(`${n.name}, ${n.districtName}`); fitIds([n.id], 0);
  }, [loaded, params]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Etiketler (HTML işaretçi: yazı tipi sunucusu gerektirmez) */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || !districts.data || !nbs.data) return;
    const mk = (text: string, lngLat: [number, number], cls: string) => {
      const div = document.createElement('div');
      div.className = `map-label ${cls}`;
      div.textContent = text;
      return new maplibregl.Marker({ element: div }).setLngLat(lngLat);
    };
    markers.current.d = districts.data.features.map((f) => {
      const p = f.properties as { name: string; labelLat: number; labelLon: number };
      return mk(p.name.toLocaleUpperCase('tr'), [p.labelLon, p.labelLat], 'font-display text-[13px] font-bold tracking-wide text-plum-900');
    });
    markers.current.n = nbs.data.features.map((f) => {
      const p = f.properties as { name: string; lat: number; lon: number };
      return mk(p.name, [p.lon, p.lat], 'text-[11px] text-ink/80');
    });
    const sync = () => {
      const z = mp.getZoom();
      for (const x of markers.current.d) labels && z < 13.2 ? x.addTo(mp) : x.remove();
      for (const x of markers.current.n) labels && z >= 12.6 ? x.addTo(mp) : x.remove();
    };
    sync();
    mp.on('zoomend', sync);
    return () => { mp.off('zoomend', sync); for (const x of [...markers.current.d, ...markers.current.n]) x.remove(); };
  }, [loaded, labels, districts.data, nbs.data]);

  /* Odaklanınca sınırlara yaklaş */
  const fitIds = (ids: number[], duration = 600) => {
    const mp = map.current;
    if (!mp || !nbs.data || !ids.length) return;
    const wide = mp.getContainer().clientWidth > 900, tall = mp.getContainer().clientHeight;
    const fc = { type: 'FeatureCollection', features: nbs.data.features.filter((f) => ids.includes((f.properties as { id: number }).id)) } as GeoJSON.FeatureCollection;
    mp.fitBounds(bboxOf(fc), { padding: { top: wide ? 80 : 120, bottom: wide ? 50 : tall * 0.42 + 20, left: wide ? 50 : 24, right: wide ? 430 : 24 }, maxZoom: 16, duration });
  };
  const flyDistrict = (id: number) => {
    if (!districts.data) return;
    const f = districts.data.features.find((x) => (x.properties as { id: number }).id === id);
    if (f && map.current) map.current.fitBounds(bboxOf({ type: 'FeatureCollection', features: [f] }), { padding: 60, duration: 600 });
  };

  const pick = (p: Place | null) => {
    if (!p) return;
    setFocus(null);
    if (p.kind === 'mahalle') { setSel({ district: p.districtId, nb: p.id }); fitIds([p.id]); }
    else { setSel({ district: p.id, nb: null }); flyDistrict(p.id); }
  };
  /** Yazarken en iyi eşleşmenin sınırı kendiliğinden gösterilir */
  const previewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const preview = (p: Place | null) => { clearTimeout(previewTimer.current); if (p) previewTimer.current = setTimeout(() => pick(p), 300); };
  useEffect(() => () => clearTimeout(previewTimer.current), []);

  if (!ready) return <Loading label="Harita verisi yükleniyor…" />;
  const focusInfo = focus != null ? m.board.assignments.find((a) => a.id === focus) : undefined;

  return (
    <div className="relative h-full min-h-[520px]">
      <div className="absolute inset-0"><div ref={el} className="h-full w-full" /></div>

      <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/95 p-2 shadow-sm backdrop-blur">
        <div className="inline-flex gap-0.5 rounded-lg bg-canvas p-0.5" role="group" aria-label="Renk modu">
          {([['district', 'İlçeye göre'], ['carrier', 'Taşımacıya göre']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)} className={clsx('h-8 rounded-md px-3 text-sm', mode === k ? 'bg-white font-semibold shadow-sm' : 'text-mute')}>{l}</button>
          ))}
        </div>
        <PlaceSearch className="w-60" neighborhoods={m.neighborhoods} districts={m.districts} value={q} onChange={setQ}
          onPreview={(p) => preview(q.length >= 2 ? p : null)} onPick={(p) => { clearTimeout(previewTimer.current); pick(p); }} />
        <ClearFilters active={!!q || !!sel || focus != null || mode !== 'district'} onClear={() => {
          setQ(''); setSel(null); setParams({}, { replace: true }); setFocus(null); setMode('district');
          if (map.current && districts.data) map.current.fitBounds(bboxOf(districts.data), { padding: 30, duration: 500 });
        }} />
        <label className="flex items-center gap-1.5 px-1 text-sm"><input type="checkbox" className="accent-plum" checked={labels} onChange={(e) => setLabels(e.target.checked)} />Etiketler</label>
        {selNb && <label className="flex items-center gap-1.5 px-1 text-sm"><input type="checkbox" className="accent-plum" checked={showTraffic} onChange={(e) => setShowTraffic(e.target.checked)} />Trafik{live.data?.source !== 'canli' && ' (tahmin)'}</label>}
      </div>

      {focusInfo && (
        <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-plum px-3 py-1.5 text-sm text-white shadow-lg">
          <Crosshair size={15} />{m.carrierById.get(focusInfo.carrierId)?.fullName} · {focusInfo.neighborhoodIds.length} mahalle
          <button onClick={() => setFocus(null)} aria-label="Odağı kaldır" className="rounded-full p-0.5 hover:bg-white/20"><X size={14} /></button>
        </div>
      )}

      {!selNb && <Legend m={m} mode={mode} shift={shift} onFocus={(id) => { setFocus(id); const a = m.board.assignments.find((x) => x.id === id); if (a) fitIds(a.neighborhoodIds); }} />}

      {sel && mSabah && mAksam && (
        <DistrictCard districtId={sel.district} nbId={sel.nb} models={{ sabah: mSabah, aksam: mAksam }} focus={focus}
          onClose={() => { setSel(null); setFocus(null); }}
          onFocus={(a) => { if (focus === a) { setFocus(null); return; } setFocus(a); const x = m.board.assignments.find((y) => y.id === a); if (x) fitIds(x.neighborhoodIds); }}
          onOpenNb={setDrawer} />
      )}
      <NeighborhoodDrawer id={drawer} onClose={() => setDrawer(null)} onSelect={setDrawer} />
    </div>
  );
}

function Legend({ m, mode, shift, onFocus }: { m: Model; mode: Mode; shift: Shift; onFocus: (assignmentId: number) => void }) {
  return (
    <div className="absolute bottom-3 left-3 z-10 max-h-[45%] w-60 overflow-auto rounded-xl border border-line bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
      <div className="mb-2 text-xs font-semibold text-mute">{mode === 'district' ? 'İlçeler' : `${SHIFT_LABEL[shift]} taşımacıları`}</div>
      {mode === 'district' ? (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">{m.districts.map((d) => <li key={d.id} className="flex items-center gap-1.5"><Dot color={d.color} />{d.name}</li>)}</ul>
      ) : (
        <ul className="space-y-1">
          {m.shiftAssignments.filter((a) => a.neighborhoodIds.length).map((a) => { const c = m.carrierById.get(a.carrierId)!; return (
            <li key={a.id}><button className="flex w-full items-center gap-1.5 text-left hover:text-plum" onClick={() => onFocus(a.id)}><Dot color={c.color} /><span className="mr-auto truncate">{c.fullName}</span><span className="text-xs text-mute">{a.neighborhoodIds.length}</span></button></li>
          ); })}
          <li className="flex items-center gap-1.5 text-mute"><Dot color={UNASSIGNED} />Atanmamış</li>
        </ul>
      )}
    </div>
  );
}

function DistrictCard({ districtId, nbId, models, focus, onClose, onFocus, onOpenNb }: {
  districtId: number; nbId: number | null; models: Record<Shift, Model>; focus: number | null;
  onClose: () => void; onFocus: (assignmentId: number) => void; onOpenNb: (id: number) => void;
}) {
  const base = models.sabah;
  const d = base.districts.find((x) => x.id === districtId)!;
  const nb = nbId ? base.nbById.get(nbId) : undefined;
  /** İlçe ekibi: adı ilçeyi içeren bölgelerdekiler + ilçede mahallesi olanlar */
  const team = (s: Shift) => {
    const mm = models[s];
    const lc = trLower(d.name);
    const set = new Map<number, { a: (typeof mm.shiftAssignments)[number]; here: number }>();
    for (const a of mm.shiftAssignments) {
      const here = a.neighborhoodIds.filter((id) => mm.nbById.get(id)?.districtId === d.id).length;
      const region = mm.regionById.get(a.regionId);
      if (here > 0 || (region && trLower(region.name).includes(lc))) set.set(a.id, { a, here });
    }
    return [...set.values()].sort((x, y) => y.here - x.here);
  };
  return (
    <aside className="absolute right-3 top-3 z-20 flex max-h-[calc(100%-24px)] max-sm:bottom-3 max-sm:top-auto max-sm:max-h-[42%] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl" aria-label={`${d.name} ekibi`}>
      <header className="flex items-start gap-2 border-b border-line px-4 py-3" style={{ borderTop: `4px solid ${d.color}` }}>
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">{d.name}</h2>
          <div className="text-xs text-mute">{d.neighborhoodCount} mahalle · {fmt(d.streetCount)} cadde/sokak · {fmt(d.roadKm)} km</div>
        </div>
        <button className="btn-ghost size-8 justify-center p-0" onClick={onClose} aria-label="Kapat"><X size={16} /></button>
      </header>
      <div className="space-y-4 overflow-auto p-4">
        <TrafficLine districtId={d.id} />
        {nb && (
          <div className="rounded-xl bg-canvas p-3">
            <div className="flex items-baseline gap-2"><b className="mr-auto">{nb.name}</b><button className="text-xs text-plum underline" onClick={() => onOpenNb(nb.id)}>ayrıntı</button></div>
            <div className="text-xs text-mute">{fmt(nb.streetCount)} cadde/sokak · {String(nb.areaKm2).replace('.', ',')} km²</div>
            <Link to={`/sanal?m=${nb.id}`} className="btn-primary mt-2 w-full justify-center"><Box size={15} />3D sanal görünümde aç</Link>
            {SHIFTS.map((s) => { const o = models[s].owner.get(nb.id); const c = o ? models[s].carrierById.get(o.carrierId) : undefined; return (
              <div key={s} className="mt-1.5 flex items-center gap-2 text-sm"><ShiftIcon shift={s} /><span className="w-12 text-mute">{SHIFT_LABEL[s]}</span>{c ? <><Avatar name={c.fullName} color={c.color} size={20} />{c.fullName}</> : <span className="text-mute">atanmamış</span>}</div>
            ); })}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {SHIFTS.map((s) => {
            const t = team(s);
            return (
              <section key={s}>
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><ShiftIcon shift={s} />{SHIFT_LABEL[s]} <span className="font-normal text-mute">({t.length})</span></h3>
                <ul className="space-y-1.5">
                  {t.map(({ a, here }) => { const c = models[s].carrierById.get(a.carrierId)!; return (
                    <li key={a.id}>
                      <button onClick={() => onFocus(a.id)} className={clsx('flex w-full items-center gap-2 rounded-lg border p-1.5 text-left', focus === a.id ? 'border-brand bg-brand-50' : 'border-line hover:border-plum/40')}>
                        <Avatar name={c.fullName} color={c.color} size={26} />
                        <span className="min-w-0"><span className="block truncate text-[13px] font-medium">{c.fullName}</span><span className="block text-[11px] text-mute">{c.plate ?? '—'} · {here} mh</span></span>
                      </button>
                    </li>
                  ); })}
                  {t.length === 0 && <li className="text-xs text-mute">Ekip yok</li>}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="text-xs text-mute">Bir çalışana tıklayınca mahalleleri haritada vurgulanır.</p>
      </div>
    </aside>
  );
}

function TrafficLine({ districtId }: { districtId: number }) {
  const tr = useDistrictTraffic();
  const cams = useCameras();
  const t = tr.data?.byDistrict.get(districtId);
  const n = cams.data?.filter((c) => c.districtId === districtId).length;
  const st = t ? statusOf(t.pct) : null;
  return (
    <Link to={`/trafik?ilce=${districtId}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
      <div className="mr-auto">
        <div className="text-xs text-mute">Anlık trafik</div>
        <div className="flex items-baseline gap-2">
          <b className="font-display text-xl" style={st ? { color: st.color } : undefined}>{t ? `%${t.pct}` : tr.error ? 'veri yok' : '…'}</b>
          {st && <span className="text-sm" style={{ color: st.color }}>{st.label}</span>}
          {t && <span className="text-xs text-mute">ort. {t.speed} km/s</span>}
        </div>
      </div>
      <span className="inline-flex items-center gap-1 text-sm font-medium text-brand"><CameraIcon size={15} />{n ?? '…'} kamera</span>
    </Link>
  );
}

export type { GeoJSONSource };
