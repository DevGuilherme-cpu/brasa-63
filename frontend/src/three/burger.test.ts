import { expect, test } from 'vitest';
import { layerY, MODEL_KEYS, settle, stack } from './burger';

test('o desalinho é pequeno, varia entre as peças e não muda para o mesmo id', () => {
  const pieces = MODEL_KEYS.map((key, i) => settle({ id: String(i), key }));
  for (const { x, z, tiltX, tiltZ } of pieces) {
    expect(Math.hypot(x, z)).toBeLessThan(0.2);
    expect(Math.max(Math.abs(tiltX), Math.abs(tiltZ))).toBeLessThan(0.04);
  }
  expect(new Set(pieces.map(({ turn }) => turn)).size).toBe(MODEL_KEYS.length);
  expect(settle({ id: 'p1', key: 'cheese' })).toEqual(settle({ id: 'p1', key: 'cheese' }));
});

test('aberto ou fechado, o burger fica centrado e em ordem', () => {
  const s = stack(['bun_bottom', 'patty', 'cheese', 'patty', 'cheese', 'bun_top']);
  for (const open of [0, 1]) {
    const ys = s.bases.map((_, i) => layerY(s, i, open));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  }
  expect(layerY(s, 0, 0)).toBeCloseTo(-s.height / 2);
});

test('o queijo acompanha a carne em que foi moldado', () => {
  const patty = { id: 'p0', key: 'patty' } as const;
  const cheese = { id: 'p1', key: 'cheese' } as const;
  expect(settle(cheese, patty)).toEqual(settle(patty));
  expect(settle(cheese, { id: 'p2', key: 'lettuce' })).toEqual(settle(cheese));
});
