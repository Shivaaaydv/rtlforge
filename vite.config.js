import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const pages = ['index', 'problems', 'problem', 'playground', 'learn', 'guide', 'dashboard'];

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p, resolve(import.meta.dirname, `${p}.html`)])) },
  },
});
