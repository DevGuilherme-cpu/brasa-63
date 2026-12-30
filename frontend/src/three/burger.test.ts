import { expect, test } from 'vitest';
import { layerY, MODEL_KEYS, stack } from './burger';

test('a receita da casa repete as alturas aprovadas no protótipo', () => {
  const s = stack(MODEL_KEYS);
  expect(s.bases.map((y) => Number(y.toFixed(2)))).toEqual([0, 0.27, 0.61, 0.64, 0.77, 0.84, 0.98, 1.05]);
  expect(s.height).toBeCloseTo(1.77);
});

test('aberto ou fechado, o burger fica centrado e em ordem', () => {
  const s = stack(['bun_bottom', 'patty', 'cheese', 'patty', 'cheese', 'bun_top']);
  for (const open of [0, 1]) {
    const ys = s.bases.map((_, i) => layerY(s, i, open));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  }
  expect(layerY(s, 0, 0)).toBeCloseTo(-s.height / 2);
});
