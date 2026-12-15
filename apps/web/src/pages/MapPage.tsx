import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import clsx from 'clsx';
import { Camera as CameraIcon, Crosshair, Search, X } from 'lucide-react';
import { Link } from 'react-router';
import { SHIFTS, SHIFT_LABEL, trLower, type Shift } from '@tms/shared';
import { useGeo, useModel, type Model } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt } from '../lib/format';
import { Avatar, ClearFilters, Dot, Loading, ShiftIcon } from '../components/ui';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { useCameras, useDistrictTraffic } from '../api/traffic';
import { statusOf } from '../lib/traffic';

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

export default function MapPage() {
  const { shift } = useUi();
  const m = useModel(shift);
  const mSabah = useModel('sabah');
  const mAksam = useModel('aksam');
  const districts = useGeo('districts');
  const nbs = useGeo('neighborhoods');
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
      mp.addLayer({ id: 'nb-line', type: 'line', source: 'nb', paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 14, 1.5] } });
      mp.addLayer({ id: 'district-casing', type: 'line', source: 'districts', paint: { 'line-color': '#ffffff', 'line-width': 4 } });
      mp.addLayer({ id: 'district-line', type: 'line', source: 'districts', paint: { 'line-color': '#2a1450', 'line-width': 1.6 } });
      mp.addLayer({ id: 'nb-sel', type: 'line', source: 'nb', filter: ['==', ['get', 'id'], -1], paint: { 'line-color': '#ff6000', 'line-width': 3 } });
      mp.addLayer({ id: 'district-sel', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], -1], paint: { 'line-color': '#562898', 'line-width': 3.5 } });
      mp.on('click', 'nb-fill', (e) => {
        const p = e.features?.[0]?.properties as { id: number; districtId: number } | undefined;
        if (p) { setSel({ district: p.districtId, nb: p.id }); setFocus(null); }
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
    mp.setFilter('nb-sel', ['==', ['get', 'id'], sel?.nb ?? -1]);
    mp.setFilter('district-sel', ['==', ['get', 'id'], sel?.district ?? -1]);
  }, [loaded, sel]);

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
  const fitIds = (ids: number[]) => {
    const mp = map.current;
    if (!mp || !nbs.data || !ids.length) return;
    const fc = { type: 'FeatureCollection', features: nbs.data.features.filter((f) => ids.includes((f.properties as { id: number }).id)) } as GeoJSON.FeatureCollection;
    mp.fitBounds(bboxOf(fc), { padding: 80, maxZoom: 14, duration: 600 });
  };
  const flyDistrict = (id: number) => {
    if (!districts.data) return;
    const f = districts.data.features.find((x) => (x.properties as { id: number }).id === id);
    if (f && map.current) map.current.fitBounds(bboxOf({ type: 'FeatureCollection', features: [f] }), { padding: 60, duration: 600 });
  };

  const searchList = useMemo(() => m?.neighborhoods.map((n) => ({ id: n.id, label: `${n.name} · ${n.districtName}`, districtId: n.districtId })) ?? [], [m]);
  const onSearch = (v: string) => {
    setQ(v);
    const hit = searchList.find((x) => trLower(x.label) === trLower(v));
    if (hit) { setSel({ district: hit.districtId, nb: hit.id }); setFocus(null); fitIds([hit.id]); }
    else {
      const d = m?.districts.find((x) => trLower(x.name) === trLower(v));
      if (d) { setSel({ district: d.id, nb: null }); flyDistrict(d.id); }
    }
  };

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
        <div className="relative">
          <Search size={15} className="absolute left-2.5 top-2.5 text-mute" />
          <input className="input w-56 pl-8" list="map-search" placeholder="Mahalle ya da ilçe ara" value={q} onChange={(e) => onSearch(e.target.value)} />
          <datalist id="map-search">
            {m.districts.map((d) => <option key={`d${d.id}`} value={d.name} />)}
            {searchList.map((x) => <option key={x.id} value={x.label} />)}
          </datalist>
        </div>
        <ClearFilters active={!!q || !!sel || focus != null || mode !== 'district'} onClear={() => {
          setQ(''); setSel(null); setFocus(null); setMode('district');
          if (map.current && districts.data) map.current.fitBounds(bboxOf(districts.data), { padding: 30, duration: 500 });
        }} />
        <label className="flex items-center gap-1.5 px-1 text-sm"><input type="checkbox" className="accent-plum" checked={labels} onChange={(e) => setLabels(e.target.checked)} />Etiketler</label>
      </div>

      {focusInfo && (
        <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-plum px-3 py-1.5 text-sm text-white shadow-lg">
          <Crosshair size={15} />{m.carrierById.get(focusInfo.carrierId)?.fullName} · {focusInfo.neighborhoodIds.length} mahalle
          <button onClick={() => setFocus(null)} aria-label="Odağı kaldır" className="rounded-full p-0.5 hover:bg-white/20"><X size={14} /></button>
        </div>
      )}

      <Legend m={m} mode={mode} shift={shift} onFocus={(id) => { setFocus(id); const a = m.board.assignments.find((x) => x.id === id); if (a) fitIds(a.neighborhoodIds); }} />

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
    <aside className="absolute right-3 top-3 z-20 flex max-h-[calc(100%-24px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl" aria-label={`${d.name} ekibi`}>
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
