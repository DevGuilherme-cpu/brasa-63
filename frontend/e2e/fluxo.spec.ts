import { expect, test as base, type Page } from '@playwright/test';

/** Todo teste falha se o console mostrar erro que ele não esperava. */
const test = base.extend<{ allowed: RegExp[]; watchConsole: undefined }>({
  allowed: [[], { option: true }],
  watchConsole: [
    async ({ page, allowed }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(error.message));
      await use(undefined);
      expect(errors.filter((text) => !allowed.some((pattern) => pattern.test(text)))).toEqual([]);
    },
    { auto: true },
  ],
});

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

test.describe('pedido', () => {
  // A recusa simulada responde 402 e o Chromium registra no console.
  test.use({ allowed: [/402/] });
  test('monta o burger, passa pelo carrinho, paga de mentira e acompanha', async ({ page }) => {
    await page.goto('/monte');
    const total = page.getByText(/^R\$/).last();
    await expect(total).toContainText('R$ 24'); // pães 4 + 4 e carne 16
    await page.getByRole('button', { name: 'Adicionar Queijo' }).click();
    await page.getByRole('button', { name: 'Adicionar Bacon' }).click();
    await expect(total).toContainText('R$ 36');
    await page.getByRole('button', { name: 'Tirar Bacon' }).click();
    await expect(total).toContainText('R$ 29');
    await page.getByRole('button', { name: /^Adicionar ao carrinho/ }).click();

    await page.goto('/cardapio');
    await page.getByRole('button', { name: 'Adicionar Água mineral' }).click();
    await page.getByRole('link', { name: /^Carrinho/ }).click();
    await page
      .getByRole('group', { name: 'Quantidade de Burger montado' })
      .getByRole('button', { name: 'Aumentar' })
      .click();
    await expect(page.locator('form')).toContainText('R$ 63'); // 2 x 29 + 5

    await page.reload(); // o carrinho fica no navegador
    await page.getByLabel('Nome').fill('Teste Ponta a Ponta');
    await page.getByLabel('Telefone com DDD').fill('63 99999-0000');
    await page.getByRole('button', { name: 'Fazer pedido' }).click();

    await expect(heading(page, 'Falta pagar')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Carrinho', exact: true })).toBeVisible(); // esvaziou
    await page.getByRole('button', { name: 'Simular recusa' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Simular aprovação' }).click();
    await expect(heading(page, /Pagamento aprovado|Está na brasa/)).toBeVisible();
    await expect(page.getByText('2 × Burger montado')).toBeVisible();
  });
});

test.describe('erros do servidor', () => {
  test.use({ allowed: [/400|404/] });
  test('telefone sem DDD aponta o campo e mantém o carrinho', async ({ page }) => {
    await page.goto('/cardapio/jalapao');
    await expect(page.getByText('manteiga de garrafa')).toBeVisible();
    await page.getByRole('button', { name: /^Adicionar ao carrinho/ }).click();
    await page.goto('/carrinho');
    await page.getByLabel('Nome').fill('Teste');
    await page.getByLabel('Telefone com DDD').fill('123');
    await page.getByRole('button', { name: 'Fazer pedido' }).click();
    await expect(page.getByLabel('Telefone com DDD')).toBeFocused();
    await expect(page.getByLabel('Telefone com DDD')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('heading', { name: 'Jalapão' })).toBeVisible();
  });

  test('endereços que não existem mostram a 404', async ({ page }) => {
    for (const path of ['/nada', '/cardapio/nada', '/pedido/00000000-0000-4000-8000-000000000000']) {
      await page.goto(path);
      await expect(heading(page, 'Esta página queimou')).toBeVisible();
    }
    // A consulta periódica do pedido não pode continuar depois da 404.
    let calls = 0;
    page.on('request', (request) => request.url().includes('/api/') && calls++);
    await page.waitForTimeout(4500);
    expect(calls).toBe(0);
  });
});

test('reserva uma mesa e cancela', async ({ page }) => {
  await page.goto('/reservas');
  // Uma sexta-feira futura: a casa abre e nenhum turno começou.
  const friday = new Date();
  friday.setUTCDate(friday.getUTCDate() + 7 + ((5 - friday.getUTCDay() + 7) % 7));
  await page.getByLabel('Data').fill(friday.toISOString().slice(0, 10));
  await page.getByRole('group', { name: 'Pessoas' }).getByRole('button', { name: 'Aumentar' }).click();
  await page.getByRole('radio', { name: /20:00/ }).check({ force: true });
  await page.getByLabel('Nome').fill('Teste Reserva');
  await page.getByLabel('Telefone com DDD').fill('(63) 99999-0000');
  await page.getByRole('button', { name: 'Reservar mesa' }).click();
  await expect(heading(page, 'Mesa reservada')).toBeVisible();
  await expect(page.getByText(/3 pessoas, sexta-feira/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar reserva' }).click();
  await expect(heading(page, 'Reserva cancelada')).toBeVisible();
});

test('sair da página durante o envio não perde a reserva', async ({ page }) => {
  // Responde no lugar da API: o que se testa é o navegador.
  const reservation = {
    public_id: '11111111-1111-4111-8111-111111111111',
    status: 'confirmed',
    date: '2027-01-15',
    time: '20:00',
    party_size: 2,
    name: 'Ana',
  };
  await page.route('**/api/v1/reservations/', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ status: 201, json: reservation });
  });
  await page.route('**/api/v1/reservations/1111*/', (route) => route.fulfill({ json: reservation }));
  await page.goto('/reservas');
  const friday = new Date();
  friday.setUTCDate(friday.getUTCDate() + 7 + ((5 - friday.getUTCDay() + 7) % 7));
  await page.getByLabel('Data').fill(friday.toISOString().slice(0, 10));
  await page.getByRole('radio', { name: /20:00/ }).check({ force: true });
  await page.getByLabel('Nome').fill('Ana');
  await page.getByLabel('Telefone com DDD').fill('63999990000');
  await page.getByRole('button', { name: 'Reservar mesa' }).click();
  await page.getByRole('link', { name: 'Brasa 63' }).click();
  await expect(page).toHaveURL('/');
  await expect(heading(page, 'Mesa reservada')).toBeVisible();
});

test('segunda-feira avisa que está fechado', async ({ page }) => {
  await page.goto('/reservas');
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() + 7 + ((1 - monday.getUTCDay() + 7) % 7));
  await page.getByLabel('Data').fill(monday.toISOString().slice(0, 10));
  await expect(page.getByText('Fechamos às segundas')).toBeVisible();
});

test('contato envia a mensagem', async ({ page }) => {
  await page.goto('/contato');
  await page.getByLabel('Nome').fill('Teste');
  await page.getByLabel('E-mail').fill('teste@example.com');
  await page.getByLabel('Mensagem').fill('Olá');
  await page.getByRole('button', { name: 'Enviar mensagem' }).click();
  await expect(page.getByRole('status')).toContainText('Mensagem enviada');
  await expect(heading(page, 'Fale com a gente')).toBeFocused();
});

test('sem WebGL, o início mostra o burger em imagens', async ({ page }) => {
  await page.goto('/');
  const stage = page.getByRole('img', { name: /Hambúrguer aberto/ });
  await expect(stage.locator('img')).toHaveCount(8);
  await expect(stage.locator('canvas')).toHaveCount(0);
  for (const image of await stage.locator('img').all()) {
    await expect(image).toBeVisible();
    expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(800);
  }
});

test('do card ao produto e de volta, com a transição de página', async ({ page }) => {
  await page.goto('/cardapio');
  await page.getByRole('link', { name: /Jalapão/ }).click();
  await expect(heading(page, 'Jalapão')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Cardápio')).toBeVisible();
  await page.getByRole('button', { name: /Adicionar Brasa 63/ }).click();
  await expect(page.getByRole('link', { name: /Carrinho 1 item/ })).toBeVisible();
});

test('com movimento reduzido, o início já chega aceso e a rolagem não move a câmera', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const scene = page.locator('.cena');
  await expect(scene).toHaveAttribute('data-acesa', 'true');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, innerHeight * 5.4 * 0.5));
  await expect(page.locator('.ferro-quente')).toHaveCount(1);
  expect(await scene.evaluate((node) => Number(getComputedStyle(node).getPropertyValue('--eleva')))).toBeCloseTo(0.1);
});

test.describe('sem a câmera', () => {
  test.use({ allowed: [/module script|heroTimeline/i] });
  test('sem o arquivo da câmera, a rolagem ainda conta a história e chega ao pedido', async ({ page, isMobile }) => {
    test.skip(isMobile, 'o caminho é o mesmo');
    await page.route('**/heroTimeline-*.js', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '' }),
    );
    await page.goto('/');
    await page.evaluate(() => scrollTo(0, innerHeight * 5.4 * 0.95));
    await expect(page.getByRole('button', { name: 'Adicionar ao carrinho Brasa 63' })).toBeVisible();
  });
});

test('clique dado durante a troca de página não se perde', async ({ page }) => {
  await page.goto('/cardapio/jalapao');
  const box = (await page.getByRole('button', { name: /Adicionar ao carrinho/ }).boundingBox())!;
  test.skip(box.y + box.height > page.viewportSize()!.height, 'no celular o botão fica abaixo da dobra');
  await page.goto('/cardapio');
  // Com a receita em cache, a página do produto já nasce com o botão.
  await expect(page.locator('article').nth(1).locator('img').first()).toBeVisible();
  await page.getByRole('link', { name: /Jalapão/ }).click();
  const moving = () =>
    document.getAnimations().some((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition'));
  await page.waitForFunction(moving);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('link', { name: /Carrinho 1 item/ })).toBeVisible();
});

test('abrir outro endereço na mesma aba começa do topo', async ({ page }) => {
  await page.goto('/cardapio');
  await expect(page.getByRole('heading', { name: 'Bebidas' })).toBeVisible();
  await page.evaluate(() => scrollTo(0, 400));
  await page.goto('/monte');
  await expect(page.getByRole('button', { name: 'Adicionar Queijo' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('os botões de + e − montam o burger e respeitam os limites', async ({ page }) => {
  await page.goto('/monte');
  const row = page.getByRole('group', { name: 'Quantidade de Alface' });
  const add = row.getByRole('button', { name: 'Adicionar Alface' });
  const less = row.getByRole('button', { name: 'Diminuir Alface' });
  await expect(less).toBeDisabled();
  for (const button of [add, less]) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  }
  // O nome também adiciona. force: a área de toque do "+" cobre o texto de propósito.
  await page.getByText('Alface', { exact: true }).first().click({ force: true });
  await expect(row.getByRole('status')).toHaveText('1');
  await add.click();
  await expect(row.getByRole('status')).toHaveText('2');
  await expect(add).toBeDisabled();
  await less.click();
  await expect(row.getByRole('status')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Tirar Alface' })).toHaveCount(1);
  await less.click();
  await expect(less).toBeDisabled();
  await expect(less).toBeFocused();
  await expect(page.getByRole('button', { name: 'Tirar Alface' })).toHaveCount(0);
});
