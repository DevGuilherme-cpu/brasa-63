import { beforeEach, expect, test } from 'vitest';
import { countItems, MAX_LINES, toItems, useCart } from './cart';

const burger = (product: string, quantity = 1) =>
  ({ choice: { type: 'product', product }, name: product, detail: '', layers: [], quantity }) as const;
const cart = () => useCart.getState();

beforeEach(() => useCart.setState({ lines: [] }));

test('o mesmo produto soma na linha que já existe', () => {
  cart().add({ ...burger('jalapao', 2), layers: [] });
  cart().add({ ...burger('jalapao'), layers: [] });
  expect(cart().lines).toHaveLength(1);
  expect(countItems(cart().lines)).toBe(3);
});

test('burgers montados com ordem diferente são itens diferentes, e o envio não leva preço', () => {
  const custom = (ingredients: string[]) => ({
    ...burger('x'),
    layers: [],
    choice: { type: 'custom' as const, ingredients },
  });
  cart().add(custom(['pao-de-baixo', 'carne', 'queijo', 'pao-de-cima']));
  cart().add(custom(['pao-de-baixo', 'queijo', 'carne', 'pao-de-cima']));
  expect(toItems(cart().lines)[0]).toEqual({
    type: 'custom',
    ingredients: ['pao-de-baixo', 'carne', 'queijo', 'pao-de-cima'],
    quantity: 1,
  });
  expect(cart().lines).toHaveLength(2);
});

test('respeita os limites da API: 20 por item e 20 itens', () => {
  expect(cart().add({ ...burger('agua', 20), layers: [] })).toBeNull();
  expect(cart().add({ ...burger('agua'), layers: [] })).toMatch('Máximo');
  for (let i = 1; i < MAX_LINES; i++) cart().add({ ...burger(`p${i}`), layers: [] });
  expect(cart().add({ ...burger('mais-um'), layers: [] })).toBe('Carrinho cheio');
  expect(cart().lines).toHaveLength(MAX_LINES);
});

test('depois do pedido, fica no carrinho o que entrou durante o envio', () => {
  cart().add({ ...burger('jalapao', 2), layers: [] });
  cart().add({ ...burger('agua'), layers: [] });
  const sent = toItems(cart().lines);
  cart().add({ ...burger('limonada'), layers: [] });
  cart().add({ ...burger('jalapao'), layers: [] });
  cart().take(sent);
  expect(cart().lines.map(({ id, quantity }) => [id, quantity])).toEqual([
    ['jalapao', 1],
    ['limonada', 1],
  ]);
});
