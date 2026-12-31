import { expect, test } from 'vitest';
import { stepAt } from './steps';

test('a rolagem passa pela abertura, por todas as camadas em ordem e pelo fecho', () => {
  const seen = Array.from({ length: 501 }, (_, i) => stepAt(i / 500));
  expect([...new Set(seen)]).toEqual([-1, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect(seen).toEqual(seen.toSorted((a, b) => a - b));
});
