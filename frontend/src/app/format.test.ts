import { expect, test } from 'vitest';
import { dayInPalmas, longDate, money } from './format';

test('o dia da reserva é o de Palmas, não o do navegador nem UTC', () => {
  const lateNight = Date.parse('2027-01-01T01:30:00Z'); // ainda 31/12, 22h30, em Palmas
  expect(dayInPalmas(0, lateNight)).toBe('2026-12-31');
  expect(dayInPalmas(1, lateNight)).toBe('2027-01-01');
  expect(longDate('2027-01-15')).toBe('sexta-feira, 15 de janeiro');
});

test('preço em reais', () => {
  expect(money('42.00')).toMatch(/^R\$\s42$/);
  expect(money('1042.50')).toMatch(/^R\$\s1\.042,50$/);
});
