import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Mantém o endereço do site no Host: o Django compara com a origem e recusaria o login do painel.
const api = { target: process.env.API_URL ?? 'http://127.0.0.1:8063', changeOrigin: false };
// O painel (/admin) e os estáticos dele saem pelo mesmo endereço do site.
const proxy = { '/api': api, '/admin': api, '/static': api };

// O nome dos arquivos em /assets muda com o conteúdo: podem ficar no cache por um ano. O Nginx repete isto na etapa 6.
const cacheAssets: Plugin = {
  name: 'cache-assets',
  configurePreviewServer(server) {
    server.middlewares.use('/assets', (_request, response, next) => {
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), cacheAssets],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
  build: { chunkSizeWarningLimit: 1100 },
  test: { include: ['src/**/*.test.ts'] },
});
