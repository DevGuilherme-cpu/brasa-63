import { defineConfig, devices } from '@playwright/test';

// Com BASE_URL, testa um site que já está no ar (o do Docker); sem ela, sobe API e site de teste.
const target = process.env.BASE_URL;
// Banco separado do de desenvolvimento, criado por scripts/e2e-api.mjs.
const api = 'http://127.0.0.1:8001';

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: target ?? 'http://127.0.0.1:4173', locale: 'pt-BR', trace: 'retain-on-failure' },
  // Sem placa de vídeo, o Chromium de teste mostra as imagens estáticas; "3d" liga a placa.
  projects: [
    { name: 'computador', testIgnore: '3d.spec.ts', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'celular', testIgnore: '3d.spec.ts', use: { ...devices['Pixel 7'] } },
    {
      name: '3d',
      testMatch: '3d.spec.ts',
      use: {
        viewport: { width: 1440, height: 900 },
        channel: 'chromium',
        launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] },
      },
    },
  ],
  webServer: target
    ? undefined
    : [
        {
          command: 'node scripts/e2e-api.mjs',
          url: `${api}/api/v1/health/`,
          timeout: 90_000,
          reuseExistingServer: true,
        },
        {
          command: 'npx vite build && npx vite preview',
          url: 'http://127.0.0.1:4173',
          timeout: 90_000,
          env: { API_URL: api },
          reuseExistingServer: true,
        },
      ],
});
