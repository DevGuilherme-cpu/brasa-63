// Gera src/assets/environment.bin: os reflexos da RoomEnvironment prontos, em RGB9E5. Só roda de novo se o three mudar.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error));
  await page.goto('http://127.0.0.1:5198/scripts/environment.html');
  await page.waitForFunction('window.environment', null, { timeout: 20_000 });
  const data = await page.evaluate('window.environment');
  writeFileSync(new URL('../src/assets/environment.bin', import.meta.url), Buffer.from(new Uint32Array(data).buffer));
  console.log(`${(data.length / 256).toFixed(0)} KB, erro do WebGL: ${await page.evaluate('window.glError')}`);
} finally {
  await browser.close();
  await server.close();
}
