import { expect, it } from 'vitest';
import { icinde } from './mahalleBul';

it('noktanın alan içinde olup olmadığını deliği sayarak bulur', () => {
  const dis: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  const delik: [number, number][] = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
  expect(icinde(2, 2, [dis, delik])).toBe(true);
  expect(icinde(5, 5, [dis, delik])).toBe(false);
  expect(icinde(12, 5, [dis, delik])).toBe(false);
});
