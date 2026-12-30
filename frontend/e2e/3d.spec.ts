import { expect, test } from '@playwright/test';

test('com placa de vídeo, o burger é 3D e a rolagem destaca uma camada por vez', async ({ page }) => {
  await page.goto('/');
  const stage = page.getByRole('img', { name: /Hambúrguer aberto/ });
  await expect(stage.locator('canvas')).toBeVisible();
  await expect(stage.locator('img').first()).toBeHidden();
  await page.evaluate(() => scrollTo(0, innerHeight * 5.4 * 0.5));
  await expect(page.locator('.ferro-quente')).toHaveCount(1);
  await page.evaluate(() => scrollTo(0, innerHeight * 5.4 * 0.95));
  await expect(page.getByRole('button', { name: 'Adicionar ao carrinho Brasa 63' })).toBeVisible();
});

test('no monte seu burger, a peça nova entra na cena', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto('/monte');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar Tomate' }).click();
  await expect(page.getByRole('img', { name: /Carne, Tomate, Pão de cima/ })).toBeVisible();
  expect(errors).toEqual([]);
});
