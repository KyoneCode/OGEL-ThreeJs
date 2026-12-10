import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Library build for npm / CDN (the builder site uses vite.config.js).
//   vite build -c vite.lib.config.js                     -> dist/brick-hero.js, dist/seed.js (three stays an import)
//   vite build -c vite.lib.config.js --mode standalone   -> dist/brick-hero.standalone.js (three bundled in, for <script> tags)
const src = (p) => resolve(import.meta.dirname, 'src', p);

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: !standalone, // the first build clears dist, the standalone build adds to it
      target: 'es2022',
      minify: standalone,
      sourcemap: !standalone, // three's own map would add ~3 MB
      chunkSizeWarningLimit: 800,
      lib: standalone
        ? { entry: { 'brick-hero.standalone': src('player/brick-hero.js') }, formats: ['es'] }
        : { entry: { 'brick-hero': src('player/brick-hero.js'), seed: src('core/seed.js') }, formats: ['es'] },
      rollupOptions: {
        // npm build: leave three (and its addons) to the site's own copy so pages never load two.
        external: standalone ? [] : [/^three(\/.*)?$/],
        output: { chunkFileNames: 'chunks/[name].js' },
      },
    },
  };
});
