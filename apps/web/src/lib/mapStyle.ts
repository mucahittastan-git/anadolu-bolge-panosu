/** Harita zemini: kendi PMTiles dosyamızdan, sade gri kara üzerinde sokaklar, yeşil alanlar ve önemli yerler */
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import zeminUrl from '../data/zemin.pmtiles?url';

let ready = false;
export function registerTiles() {
  if (ready) return;
  maplibregl.addProtocol('pmtiles', new Protocol().tile);
  ready = true;
}

/** Yer türleri. Simgeler lucide çizgileridir (24×24). */
export const PLACES = {
  ulasim: { label: 'Metro, iskele', color: '#e0322b', icon: 'M8 3.1V7a4 4 0 0 0 8 0V3.1 M9 15l-1-1 M15 15l1-1 M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z M8 19l-2 3 M16 19l2 3' },
  akaryakit: { label: 'Akaryakıt', color: '#8b6fe0', icon: 'M3 22h12 M4 9h10 M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18 M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8L18 5' },
  otopark: { label: 'Otopark', color: '#3b6fe0', icon: 'M9 20V5h5a4.5 4.5 0 0 1 0 9H9' },
  oto: { label: 'Oto servis', color: '#7d86a3', icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z' },
  kargo: { label: 'Kargo', color: '#ff6000', icon: 'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8' },
  hastane: { label: 'Hastane', color: '#ef7467', icon: 'M7 5v14 M17 5v14 M7 12h10' },
  eczane: { label: 'Eczane', color: '#7cb342', icon: 'M12 5v14 M5 12h14' },
  okul: { label: 'Okul', color: '#8d93a5', icon: 'M22 10 12 5 2 10l10 5z M6 12v5c3 3 9 3 12 0v-5' },
  avm: { label: 'AVM', color: '#2ea3c9', icon: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z M3 6h18 M16 10a4 4 0 0 1-8 0' },
  market: { label: 'Market', color: '#5a9be6', icon: 'M5 11l4-7 M19 11l-4-7 M2 11h20 M3.5 11l1.6 8a2 2 0 0 0 2 1.5h9.8a2 2 0 0 0 2-1.5l1.7-8' },
  yemek: { label: 'Restoran', color: '#f0a050', icon: 'M3 2v7a3 3 0 0 0 6 0V2 M6 2v20 M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3zm0 0v7' },
  kafe: { label: 'Kafe', color: '#c58b4e', icon: 'M17 8h1a4 4 0 1 1 0 8h-1 M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z M7 2v2 M11 2v2' },
  banka: { label: 'Banka', color: '#4f9d7c', icon: 'M3 22h18 M6 18v-7 M10 18v-7 M14 18v-7 M18 18v-7 M12 2l8 5H4z' },
  polis: { label: 'Polis', color: '#33539e', icon: 'M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6l8-3 8 3z' },
  cami: { label: 'Cami', color: '#8a9aa6', icon: 'M4 21V12a8 8 0 0 1 16 0v9z M12 4V2 M10 21v-4a2 2 0 0 1 4 0v4' },
  otel: { label: 'Otel', color: '#9b86ea', icon: 'M2 5v15 M2 9h18a2 2 0 0 1 2 2v9 M2 17h20 M6 9v8' },
} as const;
export type PlaceKind = keyof typeof PLACES;

export function addPlaceIcons(mp: maplibregl.Map) {
  for (const [k, p] of Object.entries(PLACES)) {
    const s = 44, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d')!;
    g.beginPath(); g.arc(s / 2, s / 2, 20, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.arc(s / 2, s / 2, 17.5, 0, 7); g.fillStyle = p.color; g.fill();
    g.translate(s / 2 - 10.8, s / 2 - 10.8); g.scale(0.9, 0.9);
    g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(p.icon));
    mp.addImage('yer-' + k, g.getImageData(0, 0, s, s), { pixelRatio: 2 });
  }
  // Yol numarası levhası (D-100, O-4): yazıya göre genişler
  for (const [id, color] of [['levha-o', '#1f8a4c'], ['levha-d', '#2b62c9']] as const) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d')!;
    g.beginPath(); g.roundRect(0, 0, 32, 32, 9); g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.roundRect(2.5, 2.5, 27, 27, 7); g.fillStyle = color; g.fill();
    mp.addImage(id, g.getImageData(0, 0, 32, 32), { pixelRatio: 2, stretchX: [[12, 20]], stretchY: [[12, 20]], content: [7, 5, 25, 27] });
  }
}

const FONT = ['Inter Variable'], BOLD = ['Inter Variable', 'Semibold'];
const cls = <T extends string | number>(a: T, b: T, c: T, d: T, e: T): ExpressionSpecification => ['match', ['get', 'c'], [0, 1], a, 2, b, [3, 4], c, 6, e, d];
const width = (k: number): ExpressionSpecification => ['interpolate', ['exponential', 1.6], ['zoom'],
  9, cls(1.6 * k, 0.9 * k, 0.5, 0.2, 0.1), 12, cls(3.6 * k, 2.4 * k, 1.5 * k, 0.6, 0.4), 14, cls(7 * k, 5.4 * k, 4 * k, 2 * k, 1.1), 17, cls(24 * k, 20 * k, 17 * k, 11 * k, 5)];

export function baseStyle(): StyleSpecification {
  const src = { source: 'zemin' } as const;
  const layers: LayerSpecification[] = [
    { id: 'deniz', type: 'background', paint: { 'background-color': '#a5d2f0' } },
    { id: 'kara', type: 'fill', ...src, 'source-layer': 'kara', paint: { 'fill-color': '#f0efed' } },
    { id: 'yesil', type: 'fill', ...src, 'source-layer': 'yesil', paint: { 'fill-color': ['match', ['get', 'k'], 1, '#cbe5b4', 2, '#d5e2cb', 3, '#c4e6d0', '#d2eabd'] } },
    { id: 'su', type: 'fill', ...src, 'source-layer': 'su', paint: { 'fill-color': '#a5d2f0' } },
    { id: 'bina', type: 'fill', ...src, 'source-layer': 'bina', minzoom: 14, paint: { 'fill-color': '#e3e0db', 'fill-outline-color': '#d3cec6', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.8, 1] } },
    { id: 'yol-kenar', type: 'line', ...src, 'source-layer': 'yol', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cls('#d9a441', '#d8b25e', '#cfcac1', '#d9d5ce', '#e2dfd9'), 'line-width': width(1.32) } },
    { id: 'yol', type: 'line', ...src, 'source-layer': 'yol', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 6, ['get', 'c']] }, paint: { 'line-color': cls('#ffd27d', '#ffe3a3', '#fff6d9', '#ffffff', '#ffffff'), 'line-width': width(1) } },
    { id: 'ray', type: 'line', ...src, 'source-layer': 'ray', filter: ['!=', ['get', 'k'], 'subway'], paint: { 'line-color': '#a9a6b0', 'line-width': 1.4, 'line-dasharray': [5, 2.5] } },
  ];
  return { version: 8, sources: { zemin: { type: 'vector', url: 'pmtiles://' + new URL(zeminUrl, location.href).href } }, layers };
}

const LOW: PlaceKind[] = ['yemek', 'kafe', 'banka', 'otel', 'oto', 'cami'];
/** Etiketler ve yerler: bölge katmanlarının üstünde kalır */
export function labelLayers(): LayerSpecification[] {
  const src = { source: 'zemin' } as const;
  return [
    { id: 'yol-adi', type: 'symbol', ...src, 'source-layer': 'yol', minzoom: 12.5, filter: ['all', ['has', 'n'], ['step', ['zoom'], ['<=', ['get', 'c'], 3], 13.5, ['<=', ['get', 'c'], 4], 15.2, ['<=', ['get', 'c'], 6]]],
      layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.5, 17, 13], 'symbol-spacing': 320, 'text-max-angle': 32 },
      paint: { 'text-color': '#4d4a55', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } },
    { id: 'yol-no', type: 'symbol', ...src, 'source-layer': 'yol', minzoom: 9.5, filter: ['has', 'r'],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'r'], 'text-font': BOLD, 'text-size': 10, 'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-image': ['match', ['slice', ['get', 'r'], 0, 1], 'O', 'levha-o', 'levha-d'], 'icon-text-fit': 'both' },
      paint: { 'text-color': '#fff' } },
    { id: 'yer', type: 'symbol', ...src, 'source-layer': 'yer', minzoom: 12, filter: ['step', ['zoom'], ['==', ['get', 'k'], 'ulasim'], 13.2, ['match', ['get', 'k'], ['ulasim', 'hastane', 'avm'], true, false], 14.8, ['match', ['get', 'k'], LOW, false, true], 16.2, true],
      layout: { 'icon-image': ['concat', 'yer-', ['get', 'k']], 'icon-size': 0.82, 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.95], 'text-max-width': 9, 'text-optional': true, 'symbol-sort-key': ['match', ['get', 'k'], 'ulasim', 0, 'hastane', 1, 'avm', 2, 'kargo', 3, 'akaryakit', 4, 9] },
      paint: { 'text-color': ['match', ['get', 'k'], ...Object.entries(PLACES).flatMap(([k, v]) => [k, v.color]), '#666'] as unknown as ExpressionSpecification, 'text-halo-color': '#fff', 'text-halo-width': 1.5 } },
    { id: 'mah-adi', type: 'symbol', source: 'adlar', minzoom: 11.6, filter: ['==', ['get', 't'], 'm'],
      layout: { 'text-field': ['upcase', ['get', 'n']], 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 9, 15, 13], 'text-letter-spacing': 0.07, 'text-max-width': 8, 'text-padding': 4 },
      paint: { 'text-color': '#8d8799', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } },
    { id: 'ilce-adi', type: 'symbol', source: 'adlar', maxzoom: 13, filter: ['==', ['get', 't'], 'i'],
      layout: { 'text-field': ['upcase', ['get', 'n']], 'text-font': ['Space Grotesk Variable', 'Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 12, 12.5, 19], 'text-letter-spacing': 0.1 },
      paint: { 'text-color': '#4a3a66', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
  ];
}
