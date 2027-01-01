import { expect, test } from '@playwright/test';
import sharp from 'sharp';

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

test('se o 3D não baixar, ficam as imagens e a próxima tela tenta de novo', async ({ page }) => {
  await page.route('**/BurgerCanvas-*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.cena')).toHaveAttribute('data-acesa', 'true');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.unroute('**/BurgerCanvas-*.js');
  await page.getByRole('link', { name: 'Monte seu burger' }).first().click();
  await expect(page.locator('canvas')).toBeVisible();
});

test('o botão pausa o giro automático do burger', async ({ page }) => {
  await page.goto('/monte');
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);
  const pixels = async () =>
    sharp(await canvas.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer();
  // Com tolerância: a nitidez se ajusta à máquina e muda de leve as bordas.
  const turned = async () => {
    const before = await pixels();
    await page.waitForTimeout(1000);
    const after = await pixels();
    return before.filter((value, i) => Math.abs(value - (after[i] ?? 0)) > 24).length > before.length / 100;
  };
  expect(await turned()).toBe(true);
  await page.getByRole('button', { name: 'Pausar animação do burger' }).click();
  await page.mouse.move(5, 5);
  // O burger termina de acompanhar o ponteiro e a nitidez assenta; girando, nunca ficaria igual.
  await expect.poll(turned, { timeout: 15_000 }).toBe(false);
  await page.getByRole('button', { name: 'Retomar animação do burger' }).click();
  expect(await turned()).toBe(true);
});

test('no celular entra só o modelo leve; no computador, só o completo', async ({ browser, baseURL }) => {
  for (const [hasTouch, expected] of [
    [true, /burger-celular-/],
    [false, /burger-(?!celular)/],
  ] as const) {
    const context = await browser.newContext({ baseURL, hasTouch, isMobile: hasTouch });
    const page = await context.newPage();
    const models = new Set<string>();
    page.on('request', (request) => request.url().endsWith('.glb') && models.add(request.url()));
    await page.goto('/monte');
    await expect(page.locator('.pausa')).toBeVisible();
    expect([...models]).toEqual([expect.stringMatching(expected)]);
    await context.close();
  }
});
