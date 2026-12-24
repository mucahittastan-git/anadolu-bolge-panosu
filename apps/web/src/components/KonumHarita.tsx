import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { addPlaceIcons, baseStyle, labelLayers, registerTiles } from '../lib/mapStyle';
import type { Nokta } from '../lib/konum';

maplibregl.setWorkerUrl(workerUrl);
registerTiles();

export interface Igne { yer: Nokta; ad: string; renk: string }

/** Doğruluk payını gösteren daire (metre) */
function daire({ lat, lng, acc }: Nokta): GeoJSON.Feature {
  const dy = acc / 111_320, dx = dy / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * 2 * Math.PI; return [lng + dx * Math.cos(a), lat + dy * Math.sin(a)]; });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** Aynı noktada başlayıp biten slotun iğneleri üst üste binmesin: 75 metreden yakınlar tek iğnede birleşir */
export function birlestir(igneler: Igne[]): Igne[] {
  const [a, b] = igneler;
  if (!a || !b) return igneler;
  const dy = (a.yer.lat - b.yer.lat) * 111_320, dx = (a.yer.lng - b.yer.lng) * 111_320 * Math.cos((a.yer.lat * Math.PI) / 180);
  return Math.hypot(dx, dy) > 75 ? igneler : [{ ...a, ad: 'Başlangıç ve bitiş' }];
}

/** Slotun başladığı ve bittiği yerleri iğneyle gösteren küçük harita */
export default function KonumHarita({ igneler: hepsi }: { igneler: Igne[] }) {
  const igneler = birlestir(hepsi);
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(igneler);
  useEffect(() => {
    if (!el.current || !igneler.length) return;
    const b = new maplibregl.LngLatBounds();
    igneler.forEach((i) => b.extend([i.yer.lng, i.yer.lat]));
    const mp = new maplibregl.Map({ container: el.current, style: baseStyle(), bounds: b, fitBoundsOptions: { padding: { top: 80, bottom: 40, left: 40, right: 130 }, maxZoom: 15.5 }, maxZoom: 18, dragRotate: false, pitchWithRotate: false, attributionControl: false });
    mp.touchZoomRotate.disableRotation();
    mp.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    mp.on('load', () => {
      addPlaceIcons(mp);
      mp.addSource('pay', { type: 'geojson', data: { type: 'FeatureCollection', features: igneler.map((i) => daire(i.yer)) } });
      mp.addLayer({ id: 'pay', type: 'fill', source: 'pay', paint: { 'fill-color': '#0b5c63', 'fill-opacity': 0.18 } });
      for (const l of labelLayers()) if (!('source' in l) || l.source !== 'adlar') mp.addLayer(l);
    });
    for (const i of igneler) {
      const div = document.createElement('div');
      div.className = 'map-pin';
      div.innerHTML = '<div class="map-pin-in"><svg width="32" height="42" viewBox="0 0 40 52" aria-hidden="true"><path d="M20 1a18 18 0 0 1 18 18c0 9-8 13-14 17-2 1.5-3 4-4 7-1-3-2-5.5-4-7C10 32 2 28 2 19A18 18 0 0 1 20 1z" stroke="#fff" stroke-width="1.5"/><circle cx="20" cy="19" r="7" fill="#fff"/><circle cx="20" cy="49" r="2.5" stroke="#fff"/></svg><span></span></div>';
      div.querySelector('path')!.setAttribute('fill', i.renk);
      div.querySelectorAll('circle')[1]!.setAttribute('fill', i.renk);
      div.querySelector('span')!.textContent = i.ad;
      new maplibregl.Marker({ element: div, anchor: 'bottom-left', offset: [-16, 3] }).setLngLat([i.yer.lng, i.yer.lat]).addTo(mp);
    }
    return () => mp.remove();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} className="h-80 w-full overflow-hidden rounded-xl bg-canvas" role="img" aria-label={`Harita: ${igneler.map((i) => i.ad).join(', ')}`} />;
}
