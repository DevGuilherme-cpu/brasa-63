// Gera src/assets/layers/*.webp a partir do GLB. Rodar de novo sempre que o GLB mudar.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error));
  await page.goto('http://127.0.0.1:5199/scripts/sprites.html');
  await page.waitForFunction('window.sprites', null, { timeout: 20_000 });
  for (const [key, url] of Object.entries(await page.evaluate('window.sprites'))) {
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(new URL(`../src/assets/layers/${key}.webp`, import.meta.url), bytes);
    console.log(key, `${(bytes.length / 1024).toFixed(0)} KB`);
  }
} finally {
  await browser.close();
  await server.close();
}
