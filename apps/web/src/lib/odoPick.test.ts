import { describe, expect, it } from 'vitest';
import { pickKm, type OcrToken } from './odoPick';

const tok = (text: string, x: number, y: number, h = 30, mean = 0.97, again: string[] = [text, text]): OcrToken => {
  const w = text.length * h * 0.6;
  return { text, mean, box: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], again: again.map((t) => ({ text: t, mean })) };
};

describe('pickKm', () => {
  it('tarih, saat, sıcaklık ve hız çizelgesini değil sayacı seçer', () => {
    const t = [tok('Cum 10 Tem', 0, 0), tok('123456km', 0, 40), tok('13℃', 0, 80), tok('9:55', 90, 80), tok('120', 300, 0), tok('140', 330, 0), tok('RPMx1000', 500, 0)];
    expect(pickKm(t, null)).toEqual({ km: 123456, sure: true });
  });
  it('yolculuk sayacını (ondalıklı) eler, binlik noktayı sayının parçası sayar', () => {
    expect(pickKm([tok('807.6 km', 0, 0), tok('9.682 km', 0, 50)], null)?.km).toBe(9682);
    expect(pickKm([tok('245.465 km', 0, 0)], null)?.km).toBe(245465);
  });
  it('parçalara bölünmüş sayacı birleştirir', () => {
    expect(pickKm([tok('482', 0, 0), tok('167', 60, 0)], null)?.km).toBe(482167);
  });
  it('okumalar tutmuyorsa emin olmaz, son KM ile uyumlu okumayı seçer', () => {
    expect(pickKm([tok('76079', 0, 0, 30, 0.9, ['176079', '176079'])], 176000)).toEqual({ km: 176079, sure: false });
  });
  it('son KM\'den küçük tek okuma değiştirilmeden döner', () => {
    expect(pickKm([tok('99000 km', 0, 0)], 100000)?.km).toBe(99000);
  });
  it('sayaç yoksa null döner', () => {
    expect(pickKm([tok('9:55', 0, 0), tok('120', 50, 0), tok('Atü', 0, 50)], null)).toBeNull();
  });
});
