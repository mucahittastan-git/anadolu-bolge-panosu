import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Crosshair, TrafficCone, Waypoints, X } from 'lucide-react';
import { useGeo, useModel } from '../api/hooks';
import { useMahalle3D, useNetBorders } from '../api/mahalle3d';
import { touching, toGeoJson, type NetBorders } from '../lib/mahalle3d';
import { estimate, liveTraffic } from '../lib/roadTraffic';
import { LEVELS } from '../lib/traffic';
import { addPlaceIcons, baseStyle, labelLayers, registerTiles, type PlaceKind } from '../lib/mapStyle';
import { isUzak } from '../lib/uzakBolgeler';
import { useUi } from '../store/ui';
import { Loading, Modal } from '../components/ui';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { PlaceSearch, type Place } from '../components/PlaceSearch';
import { BrowsePanel, DistrictPanel, NeighborhoodPanel } from '../components/MapPanel';
import { StreetLinks } from '../components/StreetLinks';
import { StreetPhotos } from '../components/StreetPhotos';

maplibregl.setWorkerUrl(workerUrl);
registerTiles();

type Mode = 'harita' | 'ilce' | 'tasimaci';
const MODES: [Mode, string][] = [['harita', 'Harita'], ['ilce', 'İlçe renkleri'], ['tasimaci', 'Taşımacılar']];
const RED = '#e8392b';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const idOf = (f: GeoJSON.Feature) => (f.properties as { id: number }).id;

function bboxOf(fc: GeoJSON.FeatureCollection): LngLatBoundsLike {
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') { const [x, y] = c as [number, number]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    else (c as unknown[]).forEach(walk);
  };
  for (const f of fc.features) if (f.geometry && 'coordinates' in f.geometry) walk(f.geometry.coordinates);
  return [[x0, y0], [x1, y1]];
}
/** API'deki sınırların yerine, komşularıyla kenarı birebir çakışan ayrıntılı çizgileri koyar */
function withNet(fc: GeoJSON.FeatureCollection, net: GeoJSON.FeatureCollection, keyOf: (p: Record<string, unknown>) => string, netKey: (p: Record<string, unknown>) => string): GeoJSON.FeatureCollection {
  const by = new Map(net.features.map((f) => [netKey(f.properties ?? {}), f.geometry]));
  return { ...fc, features: fc.features.map((f) => ({ ...f, geometry: by.get(keyOf(f.properties ?? {})) ?? f.geometry })) };
}
/** Alanın dış çizgisi: sınırın çizilerek belirmesi için çizgi olarak verilir */
function outline(f: GeoJSON.Feature): GeoJSON.FeatureCollection {
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return { type: 'FeatureCollection', features: polys.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p[0]! } })) };
}

/** Tıklanan yere en yakın çizili sokak ve üzerindeki nokta (24 piksel içinde) */
function roadAt(mp: maplibregl.Map, c: maplibregl.Point) {
  let best = 24, hit: { lat: number; lon: number; name: string } | null = null;
  for (const f of mp.queryRenderedFeatures([[c.x - 24, c.y - 24], [c.x + 24, c.y + 24]], { layers: ['yol'] })) {
    const g = f.geometry, lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of lines) {
      const px = l.map((p) => mp.project(p as [number, number]));
      for (let i = 1; i < px.length; i++) {
        const a = px[i - 1]!, b = px[i]!, dx = b.x - a.x, dy = b.y - a.y;
        const k = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const x = a.x + dx * k, y = a.y + dy * k, d = Math.hypot(x - c.x, y - c.y);
        if (d < best) { best = d; const at = mp.unproject([x, y]); hit = { lat: at.lat, lon: at.lng, name: String(f.properties.n ?? '') }; }
      }
    }
  }
  return hit;
}

export default function MapPage() {
  const { shift } = useUi();
  const m = useModel(shift), sabah = useModel('sabah'), aksam = useModel('aksam');
  const rawDistricts = useGeo('districts'), rawNbs = useGeo('neighborhoods'), net = useNetBorders();
  const [params, setParams] = useSearchParams();
  // Ayrıntılı sınırlar gelmezse eldeki sınırlarla devam edilir
  const settled = net.data || net.error, dList = m?.districts;
  const districts = useMemo(() => (rawDistricts.data && settled ? (net.data ? withNet(rawDistricts.data, (net.data as NetBorders).ilce, (p) => String(p.name), (p) => String(p.ilce)) : rawDistricts.data) : undefined), [rawDistricts.data, net.data, settled]);
  const nbs = useMemo(() => {
    if (!rawNbs.data || !settled || !dList) return undefined;
    const dn = new Map(dList.map((d) => [d.id, d.name]));
    return net.data ? withNet(rawNbs.data, net.data.mahalle, (p) => `${dn.get(Number(p.districtId))}|${p.name}`, (p) => `${p.ilce}|${p.mahalle}`) : rawNbs.data;
  }, [rawNbs.data, net.data, settled, dList]);
  const ready = !!(m && districts && nbs);

  // Seçim adreste durur: bağlantı paylaşılabilir, geri tuşu önceki bölgeye döner
  const selNb = m?.nbById.get(Number(params.get('m'))), selD = selNb ? undefined : m?.districts.find((d) => d.id === Number(params.get('d')));
  const select = (p: { m?: number; d?: number }, replace = false) => { setFocus(null); setPlace(null); setHover(null); setStreet(null); setParams(p.m ? { m: String(p.m) } : p.d ? { d: String(p.d) } : {}, { replace }); };

  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const selectRef = useRef(select); selectRef.current = select;
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<Mode>('harita');
  const [pano, setPano] = useState(true);
  const [traffic, setTraffic] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [place, setPlace] = useState<PlaceKind | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<number | null>(null);
  const [photo, setPhoto] = useState<{ lat: number; lon: number } | null>(null);
  /** Seçili mahallede tıklanan sokak: Google ve Yandex bağlantılı balon */
  const [street, setStreet] = useState<{ lat: number; lon: number; name: string } | null>(null);
  const bubble = useMemo(() => document.createElement('div'), []);
  const selId = useRef<number | undefined>(undefined); selId.current = selNb?.id;
  const [q, setQ] = useState('');
  const detail = useMahalle3D(traffic ? selNb : undefined);
  const live = useQuery({ queryKey: ['trafik', 'mahalle3d', selNb?.id], queryFn: () => liveTraffic(detail.data!), enabled: !!detail.data && detail.data.name === selNb?.name, refetchInterval: 60_000, retry: 0 });
  const neighbors = useMemo(() => {
    if (!selNb || !net.data || !m) return [];
    const by = new Map(m.neighborhoods.map((n) => [`${n.districtName}|${n.name}`, n]));
    return touching(net.data, selNb.districtName, selNb.name).map((x) => by.get(`${x.district}|${x.name}`)).filter((x) => !!x);
  }, [selNb, net.data, m]);

  /* Haritayı bir kez kur */
  useEffect(() => {
    if (!ready || map.current || !el.current) return;
    const mp = new maplibregl.Map({
      container: el.current, style: baseStyle(), bounds: bboxOf(districts), fitBoundsOptions: { padding: pad() }, maxBounds: [[28.35, 40.5], [30.25, 41.6]], minZoom: 8.5, maxZoom: 19, maxPitch: 0, dragRotate: false, pitchWithRotate: false, attributionControl: false,
    });
    map.current = mp;
    if (import.meta.env.DEV) (window as unknown as { __map: maplibregl.Map }).__map = mp;
    mp.touchZoomRotate.disableRotation();
    mp.keyboard.disableRotation();
    mp.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    mp.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-right');
    mp.on('load', () => {
      addPlaceIcons(mp);
      mp.addSource('nb', { type: 'geojson', data: nbs, promoteId: 'id' });
      mp.addSource('districts', { type: 'geojson', data: districts, promoteId: 'id' });
      mp.addSource('sel', { type: 'geojson', data: EMPTY });
      mp.addSource('sel-line', { type: 'geojson', data: EMPTY, lineMetrics: true });
      mp.addSource('trafik', { type: 'geojson', data: EMPTY });
      mp.addSource('pano', { type: 'vector', tiles: ['https://api.panoramax.xyz/api/map/{z}/{x}/{y}.mvt'], minzoom: 7, maxzoom: 15 });
      const pt = (n: string, t: string, at: [number, number], id: number): GeoJSON.Feature => ({ type: 'Feature', properties: { n, t, id }, geometry: { type: 'Point', coordinates: at } });
      mp.addSource('adlar', { type: 'geojson', data: { type: 'FeatureCollection', features: [
        ...m.districts.map((d) => pt(d.name, 'i', [d.labelLon, d.labelLat], d.id)), ...m.neighborhoods.map((n) => pt(n.name, 'm', [n.lon, n.lat], n.id)),
      ] } });
      const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
      mp.addLayer({ id: 'nb-fill', type: 'fill', source: 'nb', paint: { 'fill-color': '#000', 'fill-opacity': 0 } });
      mp.addLayer({ id: 'uzak', type: 'fill', source: 'nb', filter: ['==', ['get', 'id'], -1], paint: { 'fill-color': '#5f5870', 'fill-opacity': 0.34 } });
      mp.addLayer({ id: 'pano', type: 'line', source: 'pano', 'source-layer': 'sequences', minzoom: 11, layout: round, paint: { 'line-color': '#5a62ea', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.35, 13, 0.75], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 14, 2, 17, 4] } });
      mp.addLayer({ id: 'trafik', type: 'line', source: 'trafik', layout: round, paint: { 'line-color': ['match', ['get', 't'], ...LEVELS.flatMap((l) => [l.c, l.color]), '#77b791'] as unknown as ExpressionSpecification, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, ['match', ['get', 'c'], [5], 0.8, 2.2], 17, ['match', ['get', 'c'], [5], 4, 9]] } });
      mp.addLayer({ id: 'nb-line', type: 'line', source: 'nb', minzoom: 10.5, layout: round, paint: { 'line-color': '#8f7fae', 'line-dasharray': [2.5, 2], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.25, 13, 0.75], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 15, 1.5] } });
      mp.addLayer({ id: 'district-casing', type: 'line', source: 'districts', layout: round, paint: { 'line-color': '#fff', 'line-width': 4, 'line-opacity': 0.8 } });
      mp.addLayer({ id: 'district-line', type: 'line', source: 'districts', layout: round, paint: { 'line-color': '#6a4a9c', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 14, 2.4] } });
      mp.addLayer({ id: 'nb-hover', type: 'fill', source: 'nb', paint: { 'fill-color': RED, 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.1, 0] } });
      mp.addLayer({ id: 'sel-fill', type: 'fill', source: 'sel', paint: { 'fill-color': RED, 'fill-opacity': 0.2 } });
      mp.addLayer({ id: 'sel-casing', type: 'line', source: 'sel-line', layout: round, paint: { 'line-color': '#fff', 'line-width': 7, 'line-opacity': 0.9 } });
      mp.addLayer({ id: 'sel-line', type: 'line', source: 'sel-line', layout: round, paint: { 'line-width': 3.4, 'line-gradient': ['step', ['line-progress'], RED, 1, RED] } });
      for (const l of labelLayers()) mp.addLayer(l);
      mp.addLayer({ id: 'yer-secili', type: 'symbol', source: 'zemin', 'source-layer': 'yer', filter: ['==', ['get', 'k'], ''], layout: { 'icon-image': ['concat', 'yer-', ['get', 'k']], 'icon-size': 1.15, 'icon-allow-overlap': true, 'text-field': ['get', 'n'], 'text-font': ['Inter Variable', 'Semibold'], 'text-size': 11.5, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-max-width': 9, 'text-optional': true }, paint: { 'text-color': '#2b2633', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });

      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'map-tip', offset: 14 });
      const near = (p: maplibregl.Point): [maplibregl.PointLike, maplibregl.PointLike] => [[p.x - 5, p.y - 5], [p.x + 5, p.y + 5]];
      mp.on('mousemove', (e) => {
        const f = mp.queryRenderedFeatures(e.point, { layers: ['nb-fill'] })[0];
        const onPano = mp.getZoom() > 13.5 && mp.getLayoutProperty('pano', 'visibility') !== 'none' && mp.queryRenderedFeatures(near(e.point), { layers: ['pano'] }).length > 0;
        const place = mp.queryRenderedFeatures(e.point, { layers: ['yer', 'yer-secili'] })[0];
        mp.getCanvas().style.cursor = f || onPano ? 'pointer' : '';
        setHover(f ? Number(f.id) : null);
        const text = place ? String(place.properties.n) : onPano ? 'Sokak panoramasını aç' : !f ? '' : Number(f.id) === selId.current ? 'Sokak görüntüsü için tıklayın' : String(f.properties.name);
        if (text) tip.setLngLat(e.lngLat).setText(text).addTo(mp); else tip.remove();
      });
      mp.on('mouseout', () => { tip.remove(); setHover(null); });
      mp.on('click', (e) => {
        // Panorama çizgisine tıklanırsa fotoğraf, başka yere tıklanırsa mahalle açılır
        if (mp.getZoom() > 13.5 && mp.getLayoutProperty('pano', 'visibility') !== 'none' && mp.queryRenderedFeatures(near(e.point), { layers: ['pano'] }).length) { setPhoto({ lat: e.lngLat.lat, lon: e.lngLat.lng }); return; }
        const f = mp.queryRenderedFeatures(e.point, { layers: ['nb-fill'] })[0];
        if (!f) return;
        if (Number(f.id) !== selId.current) { selectRef.current({ m: Number(f.id) }); setQ(''); return; }
        const road = roadAt(mp, e.point);
        setStreet(road ?? { lat: e.lngLat.lat, lon: e.lngLat.lng, name: '' });
      });
      setLoaded(true);
    });
    return () => { mp.remove(); map.current = null; setLoaded(false); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Bilgi panelinin kapladığı yer kadar boşluk bırakılır */
  function pad() {
    const w = el.current?.clientWidth ?? 1000, h = el.current?.clientHeight ?? 700;
    return w > 860 ? { top: 70, bottom: 50, left: 430, right: 70 } : { top: 70, bottom: h * 0.46 + 20, left: 26, right: 26 };
  }
  const fit = (features: GeoJSON.Feature[], duration = 900) => { if (features.length) map.current?.fitBounds(bboxOf({ type: 'FeatureCollection', features }), { padding: pad(), maxZoom: 16, duration }); };

  /* Bölge renkleri */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || !m) return;
    const pairs = m.neighborhoods.flatMap((n) => { const a = m.owner.get(n.id); return [n.id, mode === 'ilce' ? m.districts.find((d) => d.id === n.districtId)!.color : (a && m.carrierById.get(a.carrierId)?.color) || '#b9b2c4']; });
    mp.setPaintProperty('nb-fill', 'fill-color', ['match', ['get', 'id'], ...pairs, '#ccc'] as unknown as ExpressionSpecification);
    const a = focus != null ? m.board.assignments.find((x) => x.id === focus) : undefined;
    mp.setPaintProperty('nb-fill', 'fill-opacity', a ? ['case', ['in', ['get', 'id'], ['literal', a.neighborhoodIds]], 0.6, 0.04] : selNb ? 0.02
      : mode === 'harita' ? 0 : mode === 'ilce' ? 0.34 : ['case', ['in', ['get', 'id'], ['literal', [...m.owner.keys()]]], 0.5, 0.08]);
  }, [loaded, m, mode, focus, selNb]);

  /* Seçim: kırmızı ton, çizilerek beliren sınır ve iğne */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || !nbs || !districts) return;
    const f = selNb ? nbs.features.find((x) => idOf(x) === selNb.id) : selD ? districts.features.find((x) => idOf(x) === selD.id) : undefined;
    (mp.getSource('sel') as GeoJSONSource).setData(f ? { type: 'FeatureCollection', features: [f] } : EMPTY);
    (mp.getSource('sel-line') as GeoJSONSource).setData(f ? outline(f) : EMPTY);
    mp.setPaintProperty('sel-fill', 'fill-opacity', selNb ? 0.2 : 0.1);
    mp.setFilter('mah-adi', selNb ? ['all', ['==', ['get', 't'], 'm'], ['!=', ['get', 'id'], selNb.id]] : ['==', ['get', 't'], 'm']);
    if (!f) return;
    fit([f]);
    let raf = 0;
    const t0 = performance.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = (now: number) => {
      const k = calm ? 1 : Math.min(1, (now - t0) / 1100), e = 1 - (1 - k) ** 3;
      mp.setPaintProperty('sel-line', 'line-gradient', ['step', ['line-progress'], RED, Math.max(0.0001, e), k < 1 ? 'rgba(232,57,43,0)' : RED]);
      if (k < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    let pin: maplibregl.Marker | undefined;
    if (selNb) {
      const div = document.createElement('div');
      div.className = 'map-pin';
      div.innerHTML = '<div class="map-pin-in"><svg width="40" height="52" viewBox="0 0 40 52" aria-hidden="true"><path d="M20 1a18 18 0 0 1 18 18c0 9-8 13-14 17-2 1.5-3 4-4 7-1-3-2-5.5-4-7C10 32 2 28 2 19A18 18 0 0 1 20 1z" fill="#e8392b" stroke="#fff" stroke-width="1.5"/><circle cx="20" cy="49" r="2.5" fill="#e8392b" stroke="#fff"/><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="20" cy="19" r="8.5"/><path d="M14 21l8-8M15.5 25.5l11-11M20 27l7-7"/></g></svg><span></span></div>';
      div.querySelector('span')!.textContent = `${selNb.name} Mahallesi`;
      pin = new maplibregl.Marker({ element: div, anchor: 'bottom-left', offset: [-20, 3] }).setLngLat([selNb.lon, selNb.lat]).addTo(mp);
    }
    return () => { cancelAnimationFrame(raf); pin?.remove(); };
  }, [loaded, selNb?.id, selD?.id, nbs, districts]); // eslint-disable-line react-hooks/exhaustive-deps

  /* İlçe ya da mahallesi seçiliyken dağıtım yapılmayan uzak mahalleler gri görünür */
  const uzakD = selNb?.districtId ?? selD?.id;
  useEffect(() => {
    if (!loaded || !m) return;
    const ids = m.neighborhoods.filter((n) => n.districtId === uzakD && isUzak(n)).map((n) => n.id);
    map.current?.setFilter('uzak', ['in', ['get', 'id'], ['literal', ids]]);
  }, [loaded, m, uzakD]);

  /* Tıklanan sokağın bağlantı balonu */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || !street) return;
    const p = new maplibregl.Popup({ closeOnClick: false, className: 'street-tip', maxWidth: '320px', offset: 6 }).setLngLat([street.lon, street.lat]).setDOMContent(bubble).addTo(mp);
    p.on('close', () => setStreet((s) => (s === street ? null : s)));
    return () => { p.remove(); };
  }, [loaded, street, bubble]);

  /* Üzerine gelinen mahalle (haritada ya da listede) */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp || hover == null || hover === selNb?.id) return;
    mp.setFeatureState({ source: 'nb', id: hover }, { hover: true });
    return () => { if (map.current === mp) mp.setFeatureState({ source: 'nb', id: hover }, { hover: false }); };
  }, [loaded, hover, selNb?.id]);

  /* Yer türü seçilince yalnızca o tür, mahallenin içinde */
  useEffect(() => {
    const mp = map.current;
    if (!loaded || !mp) return;
    mp.setFilter('yer-secili', place && selNb ? ['all', ['==', ['get', 'k'], place], ['==', ['get', 'm'], `${selNb.districtName}|${selNb.name}`]] : ['==', ['get', 'k'], '']);
    mp.setLayoutProperty('yer', 'visibility', place ? 'none' : 'visible');
    if (place && mp.getZoom() < 14 && selNb) mp.easeTo({ zoom: 14.05, center: [selNb.lon, selNb.lat], padding: pad(), duration: 500 });
  }, [loaded, place, selNb]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (loaded) map.current?.setLayoutProperty('pano', 'visibility', pano ? 'visible' : 'none'); }, [loaded, pano]);
  useEffect(() => {
    if (!loaded) return;
    const d = detail.data, src = map.current!.getSource('trafik') as GeoJSONSource;
    if (!traffic || !d || !selNb || d.name !== selNb.name) { src.setData(EMPTY); return; }
    const levels = (live.data ?? estimate(d)).levels, g = toGeoJson(d).roads;
    g.features.forEach((f, i) => { f.properties!.t = levels[i]; });
    src.setData({ ...g, features: g.features.filter((f) => f.properties!.c <= 5) });
  }, [loaded, traffic, detail.data, live.data, selNb]);

  /* Yazarken en iyi eşleşmenin sınırı kendiliğinden gösterilir */
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pick = (p: Place, replace = false) => select(p.kind === 'mahalle' ? { m: p.id } : { d: p.id }, replace);
  const preview = (p: Place | null) => { clearTimeout(timer.current); if (p) timer.current = setTimeout(() => pick(p, true), 300); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const clear = () => { setQ(''); select({}); if (districts) fit(districts.features); };
  const goFocus = (id: number) => { const next = focus === id ? null : id; setFocus(next); const a = m?.board.assignments.find((x) => x.id === next); if (a && nbs) fit(nbs.features.filter((f) => a.neighborhoodIds.includes(idOf(f)))); };

  if (!ready || !sabah || !aksam) return <Loading label="Harita yükleniyor…" />;
  const models = { sabah, aksam }, fa = focus != null ? m.board.assignments.find((a) => a.id === focus) : undefined;
  const toggles = [
    { k: 'p', on: pano, set: () => setPano(!pano), label: 'Panoramalar', icon: <Waypoints size={16} />, show: true },
    { k: 't', on: traffic, set: () => setTraffic(!traffic), label: 'Trafik', icon: <TrafficCone size={16} />, show: !!selNb },
  ];

  return (
    <div className="relative h-full min-h-[520px] overflow-hidden">
      <div className="absolute inset-0"><div ref={el} className="h-full w-full" /></div>

      <aside aria-label="Bölge bilgisi" className={clsx('absolute z-20 flex flex-col overflow-hidden bg-white shadow-xl max-[860px]:inset-x-2 max-[860px]:bottom-2 max-[860px]:rounded-2xl min-[861px]:left-3 min-[861px]:top-3 min-[861px]:w-[384px] min-[861px]:rounded-2xl',
        selNb || selD ? 'max-[860px]:h-[46%] min-[861px]:bottom-3' : 'max-h-[calc(100%-24px)] max-[860px]:max-h-[46%]')}>
        <div className="hidden p-3 min-[861px]:block">{search()}</div>
        <div key={params.toString()} className="min-h-0 flex-1 overflow-y-auto max-[860px]:pt-2">
          {selNb ? <NeighborhoodPanel key={selNb.id} nb={selNb} models={models} neighbors={neighbors} place={place} onPlace={setPlace} onHover={setHover} onGo={(id) => { setQ(''); select({ m: id }); }}
            onDistrict={() => { setQ(''); select({ d: selNb.districtId }); }} onEdit={() => setDrawer(selNb.id)} onPhoto={() => setPhoto({ lat: selNb.lat, lon: selNb.lon })} onClose={clear} />
            : selD ? <DistrictPanel key={selD.id} districtId={selD.id} models={models} shift={shift} focus={focus} onFocus={goFocus} onHover={setHover} onGo={(id) => { setQ(''); select({ m: id }); }} onClose={clear} />
              : <BrowsePanel m={m} carriers={mode === 'tasimaci'} focus={focus} onDistrict={(id) => select({ d: id })} onFocus={goFocus} />}
        </div>
      </aside>

      <div className="absolute inset-x-2 top-2 z-10 min-[861px]:hidden"><div className="rounded-xl bg-white p-1.5 shadow-lg">{search()}</div></div>
      <div className="absolute right-3 top-3 z-10 flex flex-wrap justify-end gap-2 max-[860px]:right-2 max-[860px]:top-[62px]">
        <div className="flex rounded-xl bg-white p-1 shadow-lg" role="group" aria-label="Harita renkleri">
          {MODES.map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)} className={clsx('h-8 rounded-lg px-3 text-sm', mode === k ? 'bg-plum font-semibold text-white' : 'hover:bg-plum-50')}>{l}</button>)}
        </div>
        <div className="flex rounded-xl bg-white p-1 shadow-lg">
          {toggles.filter((t) => t.show).map((t) => <button key={t.k} aria-pressed={t.on} title={t.label} onClick={t.set} className={clsx('inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm', t.on ? 'bg-[#eceefe] font-semibold text-[#3d46d8]' : 'hover:bg-plum-50')}>{t.icon}<span className="max-[1100px]:sr-only">{t.label}</span></button>)}
        </div>
      </div>

      {traffic && selNb && <div className="absolute bottom-3 left-1/2 z-10 rounded-full bg-white px-3 py-1.5 text-xs shadow-lg max-[860px]:hidden">Trafik: {live.data?.source === 'canli' ? 'İBB canlı verisi' : 'saate göre tahmin'}</div>}
      {fa && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-plum px-3 py-1.5 text-sm text-white shadow-lg max-[860px]:hidden">
          <Crosshair size={15} />{m.carrierById.get(fa.carrierId)?.fullName} · {fa.neighborhoodIds.length} mahalle
          <button onClick={() => setFocus(null)} aria-label="Odağı kaldır" className="rounded-full p-0.5 hover:bg-white/20"><X size={14} /></button>
        </div>
      )}
      <p className="pointer-events-none absolute bottom-0.5 right-24 z-0 text-[10px] text-ink/60 max-[860px]:hidden">© OpenStreetMap katkıcıları, Overture Maps{pano && ', Panoramax'}</p>

      <NeighborhoodDrawer id={drawer} onClose={() => setDrawer(null)} onSelect={setDrawer} />
      {street && createPortal(<><p className="mb-2 pr-5 text-sm font-semibold">{street.name || 'Seçilen nokta'}</p><StreetLinks lat={street.lat} lon={street.lon} /></>, bubble)}
      <Modal open={!!photo} onClose={() => setPhoto(null)} title="Sokak panoraması" wide>{photo && <StreetPhotos {...photo} />}</Modal>
    </div>
  );

  function search() {
    return <PlaceSearch neighborhoods={m!.neighborhoods} districts={m!.districts} value={q} onChange={setQ}
      onPreview={(p) => preview(q.length >= 2 ? p : null)} onPick={(p) => { clearTimeout(timer.current); pick(p); }} />;
  }
}
