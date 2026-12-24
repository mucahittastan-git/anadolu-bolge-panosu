import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? process.env.DEMO_BASE ?? '/anadolu-bolge-panosu/' : '/',
  publicDir: mode === 'demo' ? 'demo-public' : 'public',
  plugins: [react(), tailwind()],
  worker: { format: 'es' },
  server: { port: 5173, proxy: { '/api': { target: process.env.API_URL ?? 'http://localhost:3001', changeOrigin: true } } },
  build: { chunkSizeWarningLimit: 1500 },
  test: { environment: 'jsdom' },
}));
