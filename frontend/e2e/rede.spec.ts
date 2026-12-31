import { expect, test } from '@playwright/test';

/** Rede ruim: o que a pessoa fez não some, e ela sempre sabe o que aconteceu. */

test('sem internet, o envio avisa na hora e não sai sozinho depois', async ({ page, context }) => {
  let sent = 0;
  page.on('request', (request) => request.url().endsWith('/api/v1/contact/') && sent++);
  await page.goto('/contato');
  await page.getByLabel('Nome').fill('Teste');
  await page.getByLabel('E-mail').fill('teste@example.com');
  await page.getByLabel('Mensagem').fill('Olá');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Enviar mensagem' }).click();
  await expect(page.getByRole('alert')).toContainText('Sem conexão');
  const before = sent;
  await context.setOffline(false);
  await page.waitForTimeout(1500);
  expect(sent).toBe(before);
  await expect(page.getByLabel('Mensagem')).toHaveValue('Olá');
});

test('uma falha ao atualizar não apaga o burger montado', async ({ page }) => {
  await page.clock.install();
  await page.goto('/monte');
  await page.getByRole('button', { name: 'Adicionar Queijo' }).click();
  await page.getByRole('button', { name: 'Adicionar Bacon' }).click();
  let failures = 0;
  await page.route('**/api/v1/ingredients/', (route) => {
    failures++;
    return route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'Fora do ar.' } } });
  });
  // Volta à aba depois do prazo do cache: o site tenta atualizar e desiste após 3 tentativas.
  await page.clock.fastForward(61_000);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => failures, { timeout: 15_000 }).toBe(3);
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Tirar Bacon' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tirar Queijo' })).toBeVisible();
});

test('o que entra no carrinho durante o envio continua lá', async ({ page }) => {
  const order = {
    public_id: '11111111-1111-4111-8111-111111111111',
    status: 'received',
    customer_name: 'Ana',
    total: '5.00',
    payment_simulated: true,
    items: [],
    events: [],
  };
  await page.route('**/api/v1/orders/', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.fulfill({ status: 201, json: order });
  });
  await page.route('**/api/v1/orders/1111*/', (route) => route.fulfill({ json: order }));
  await page.goto('/cardapio');
  await page.getByRole('button', { name: 'Adicionar Água mineral' }).click();
  await page.getByRole('link', { name: /^Carrinho/ }).click();
  await page.getByLabel('Nome').fill('Ana');
  await page.getByLabel('Telefone com DDD').fill('63999990000');
  await page.getByRole('button', { name: 'Fazer pedido' }).click();
  await expect(page.getByRole('button', { name: 'Enviando…' })).toBeVisible();
  await page.evaluate(() => history.back());
  await page.getByRole('button', { name: 'Adicionar Limonada' }).click();
  await expect(page).toHaveURL(/\/pedido\//);
  await page.getByRole('link', { name: /Carrinho 1 item/ }).click();
  await expect(page.getByRole('heading', { name: 'Limonada' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Água mineral' })).toHaveCount(0);
});

test('no limite de um ingrediente, o foco do teclado continua no botão', async ({ page }) => {
  await page.goto('/monte');
  const lettuce = page.getByRole('button', { name: 'Adicionar Alface' });
  await lettuce.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await expect(lettuce).toBeDisabled();
  await expect(lettuce).toBeFocused();
  await expect(page.getByRole('button', { name: 'Tirar Alface' })).toHaveCount(2);
});
