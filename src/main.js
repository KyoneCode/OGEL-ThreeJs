import { Stage } from './core/stage.js';
import { Builder } from './builder/builder.js';
import { createUI } from './builder/ui.js';

// Start at the saved graphics quality so the renderer is made with the right settings.
let quality = 'auto';
try { quality = JSON.parse(localStorage.getItem('brick-builder:prefs') || '{}').quality || 'auto'; } catch { /* ignore */ }
// Static shadows + render on demand: the builder redraws only when something changes.
const stage = new Stage(document.getElementById('stage'), { quality, manualShadows: true, onDemand: true });
const builder = new Builder(stage);
const ui = createUI(document.getElementById('ui'), builder);

// Keep the plate centered in the space the palette leaves free.
const panel = document.querySelector('.bb-panel');
const fit = () => {
  const r = panel.getBoundingClientRect();
  const sideBySide = r.height > window.innerHeight * 0.6;
  stage.setInsets(sideBySide ? { left: r.right } : { bottom: window.innerHeight - r.top });
};
new ResizeObserver(fit).observe(panel);
window.addEventListener('resize', fit);
fit();

// builder.html#seed=bb1.… (links from the landing page and from shared seeds) opens that build.
// The seed stays in the URL hash, so it never reaches a server. Loading goes through the Share
// panel, which checks the seed and asks before replacing bricks or loading a heavy build.
const openSeedFromHash = () => {
  const seed = new URLSearchParams(location.hash.slice(1)).get('seed');
  if (!seed) return;
  history.replaceState(null, '', location.pathname + location.search); // a reload won't re-ask
  ui.share.openWith(seed);
};
window.addEventListener('hashchange', openSeedFromHash);
openSeedFromHash();

// Handy for debugging from the console.
window.brickBuilder = { stage, builder };
