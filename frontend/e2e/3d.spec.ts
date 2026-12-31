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

test('a abertura mostra o progresso, some quando o 3D fica pronto e a rolagem move a câmera', async ({ page }) => {
  // Segura o modelo para a abertura ficar visível.
  await page.route('**/burger-*.glb', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('/');
  const scene = page.locator('.cena');
  await expect(scene).toHaveAttribute('data-acesa', 'false');
  await expect(page.getByText(/Acendendo a brasa, \d+%/)).toBeVisible();
  await expect(scene).toHaveAttribute('data-acesa', 'true');
  await expect(page.locator('.acendendo')).toHaveText(/100%/);
  const elevation = () => scene.evaluate((node) => Number(getComputedStyle(node).getPropertyValue('--eleva')));
  expect(await elevation()).toBeCloseTo(0.1);
  await page.evaluate(() => scrollTo(0, innerHeight * 5.4 * 0.41));
  await expect.poll(elevation).toBeGreaterThan(0.28);
});
