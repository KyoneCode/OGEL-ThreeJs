import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The website: landing page (index.html), builder (builder.html) and hero demo (hero.html).
export default defineConfig({
  base: './',
  build: {
    outDir: 'build/site', // the library goes to dist/ (vite.lib.config.js)
    chunkSizeWarningLimit: 800, // three.js itself is ~600 kB
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'), // landing page
        builder: resolve(import.meta.dirname, 'builder.html'),
        hero: resolve(import.meta.dirname, 'hero.html'),
      },
    },
  },
});
