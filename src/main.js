import { Stage } from './core/stage.js';
import { Builder } from './builder/builder.js';
import { createUI } from './builder/ui.js';

const stage = new Stage(document.getElementById('stage'));
const builder = new Builder(stage);
createUI(document.getElementById('ui'), builder);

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

// Handy for debugging from the console.
window.brickBuilder = { stage, builder };
