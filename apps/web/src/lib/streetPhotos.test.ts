import { describe, expect, it } from 'vitest';
import { fromMapillary, fromPanoramax, googleLink, sequenceOf, yandexLink } from './streetPhotos';

describe('sokak fotoğrafları', () => {
  const m = (id: string, at: number, seq = 's') => fromMapillary({ id, is_pano: true, compass_angle: 10, computed_compass_angle: 20, captured_at: at, sequence: seq, geometry: { coordinates: [29, 41] }, thumb_2048_url: 'u' });
  it('Mapillary yanıtını çevirir', () => expect(m('1', 5)).toMatchObject({ source: 'Mapillary', pano: true, heading: 20, lat: 41, lon: 29 }));
  it('Panoramax 360° fotoğrafını tanır', () => expect(fromPanoramax({ id: 'x', geometry: { coordinates: [29, 41] }, properties: { datetime: '2025-01-01T00:00:00Z', 'pers:interior_orientation': { field_of_view: 360 } }, assets: { sd: { href: 's' } } })).toMatchObject({ pano: true, url: 's' }));
  it('aynı turun fotoğraflarını çekim sırasına dizer', () => { const a = [m('2', 9), m('1', 3), m('3', 1, 'q')]; expect(sequenceOf(a, a[0]!).map((x) => x.id)).toEqual(['m1', 'm2']); });
  it('dış bağlantılar doğru sırayla koordinat taşır', () => {
    expect(googleLink(41, 29)).toContain('viewpoint=41.000000,29.000000');
    expect(new URL(yandexLink(41, 29)).searchParams.get('panorama[point]')).toBe('29.000000,41.000000');
  });
});
