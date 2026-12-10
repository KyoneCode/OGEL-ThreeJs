import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Two pages: the builder (index.html) and the hero demo (hero.html).
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 800, // three.js itself is ~600 kB
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        hero: resolve(import.meta.dirname, 'hero.html'),
      },
    },
  },
});
