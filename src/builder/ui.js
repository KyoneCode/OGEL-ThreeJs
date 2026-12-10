import { BRICK_TYPES, COLORS } from '../core/constants.js';

const ICONS = {
  rotate: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M3 8h3l2-3h8l2 3h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  clear: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>',
};

/** Top-down SVG of a brick: w x d studs in the given color. */
function brickIcon(type, hex) {
  const s = 12, pad = 2;
  const W = type.d * s + pad * 2, H = type.w * s + pad * 2; // show long side horizontally
  let studs = '';
  for (let i = 0; i < type.d; i++) {
    for (let j = 0; j < type.w; j++) {
      studs += `<circle cx="${pad + i * s + s / 2}" cy="${pad + j * s + s / 2}" r="${s * 0.3}" fill="${hex}" stroke="rgba(0,0,0,.25)" stroke-width="1"/>`;
    }
  }
  const rx = type.h === 1 ? 1.5 : 2.5;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W * 1.6}" height="${H * 1.6}">
    <rect x="${pad - 1}" y="${pad - 1}" width="${W - pad * 2 + 2}" height="${H - pad * 2 + 2}" rx="${rx}" fill="${hex}" stroke="rgba(0,0,0,.3)" stroke-width="1"/>
    ${studs}</svg>`;
}

export function createUI(root, builder) {
  root.innerHTML = `
    <aside class="bb-panel" aria-label="Build settings">
      <div class="bb-scroll">
        <section><h3>Bricks</h3><div class="bb-types" data-kind="3"></div></section>
        <section><h3>Plates</h3><div class="bb-types" data-kind="1"></div></section>
        <section><h3>Color</h3><div class="bb-colors"></div></section>
      </div>
      <div class="bb-trash">${ICONS.trash}<span>Drop here to delete</span></div>
    </aside>
    <nav class="bb-toolbar" aria-label="Controls">
      <div class="bb-seg" role="radiogroup" aria-label="Control mode">
        <button data-mode="alpha" title="AlphaControl: pick a brick, click to place. Press and hold a brick to select it.">Alpha</button>
        <button data-mode="beta" title="BetaControl: drag bricks in from the panel. Press and hold a brick to select it.">Beta</button>
      </div>
      <span class="bb-sep"></span>
      <button data-act="camera" title="Camera mode (C): dragging only moves the camera">${ICONS.camera}<span>Camera</span></button>
      <span class="bb-sep"></span>
      <button data-act="rotate" title="Rotate (R)">${ICONS.rotate}<span>Rotate</span></button>
      <button data-act="delete" title="Delete">${ICONS.trash}<span>Delete</span></button>
      <span class="bb-sep"></span>
      <button data-act="undo" title="Undo (Ctrl+Z)">${ICONS.undo}<span>Undo</span></button>
      <button data-act="redo" title="Redo (Ctrl+Shift+Z)">${ICONS.redo}<span>Redo</span></button>
      <button data-act="clear" title="Remove all bricks">${ICONS.clear}<span>Clear</span></button>
      <span class="bb-sep"></span>
      <span class="bb-count">0 bricks</span>
    </nav>
    <div class="bb-hint"></div>
  `;

  const panel = root.querySelector('.bb-panel');
  builder.trashEl = panel;

  // Brick / plate buttons
  BRICK_TYPES.forEach((type, t) => {
    const btn = document.createElement('button');
    btn.className = 'bb-type';
    btn.dataset.t = t;
    btn.title = `${type.h === 3 ? 'Brick' : 'Plate'} ${type.label}`;
    root.querySelector(`.bb-types[data-kind="${type.h}"]`).appendChild(btn);
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // no text selection / long-press callout starting on the palette
      builder.select({ t });
      if (e.pointerType === 'mouse') builder.beginPaletteDrag(e);
      else startTouchGesture(e);
    });
  });

  /*
   * Touch on a palette button: we decide ourselves whether the finger is scrolling the panel or
   * dragging a brick out. (Leaving it to the browser with touch-action: pan-x made it hold back
   * pointer events while it guessed, then cancel the drag whenever the finger moved sideways.)
   * Moving along the panel's scroll direction scrolls it; any other direction drags the brick.
   */
  const scroller = root.querySelector('.bb-scroll');
  const DECIDE_PX = 8;
  let gesture = null;
  let glide = 0;
  function startTouchGesture(e) {
    cancelAnimationFrame(glide);
    const horizontal = scroller.scrollWidth > scroller.clientWidth + 1;
    gesture = {
      id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, mode: null, horizontal,
      scroll0: horizontal ? scroller.scrollLeft : scroller.scrollTop, last: 0, lastT: performance.now(), v: 0,
    };
  }
  window.addEventListener('pointermove', (e) => {
    const g = gesture;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.mode) {
      if (Math.hypot(dx, dy) < DECIDE_PX) return;
      const along = g.horizontal ? Math.abs(dx) : Math.abs(dy);
      const across = g.horizontal ? Math.abs(dy) : Math.abs(dx);
      g.mode = along > across ? 'scroll' : 'drag';
      if (g.mode === 'drag') {
        gesture = null;
        builder.beginPaletteDrag({ clientX: g.x, clientY: g.y, pointerType: g.type });
        return; // the builder's own pointermove listener picks up this same event
      }
    }
    const delta = g.horizontal ? dx : dy;
    const now = performance.now();
    g.v = (delta - g.last) / Math.max(1, now - g.lastT); // px per ms, for a little momentum
    g.last = delta; g.lastT = now;
    if (g.horizontal) scroller.scrollLeft = g.scroll0 - delta; else scroller.scrollTop = g.scroll0 - delta;
  }, { passive: true });
  const endGesture = (e) => {
    const g = gesture;
    if (!g || e.pointerId !== g.id) return;
    gesture = null;
    if (g.mode !== 'scroll' || performance.now() - g.lastT > 80) return;
    let v = -g.v * 16; // px per frame
    const step = () => {
      if (Math.abs(v) < 0.4) return;
      if (g.horizontal) scroller.scrollLeft += v; else scroller.scrollTop += v;
      v *= 0.93;
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };
  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', endGesture);

  // Color swatches
  const colorsEl = root.querySelector('.bb-colors');
  COLORS.forEach((c, i) => {
    const sw = document.createElement('button');
    sw.className = 'bb-swatch';
    sw.style.setProperty('--c', c.hex);
    sw.title = c.name;
    sw.dataset.c = i;
    sw.addEventListener('click', () => builder.select({ c: i }));
    colorsEl.appendChild(sw);
  });

  root.querySelector('.bb-toolbar').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.mode) builder.setControlMode(btn.dataset.mode);
    const act = btn.dataset.act;
    if (act === 'camera') builder.setCameraMode(!builder.cameraMode);
    if (act === 'rotate') builder.rotate();
    if (act === 'delete') builder.deleteAction();
    if (act === 'undo') builder.undo();
    if (act === 'redo') builder.redo();
    if (act === 'clear') builder.clear();
  });

  const hint = () => {
    if (builder.cameraMode) return 'Camera mode: drag to orbit, scroll or pinch to zoom. Bricks are locked. Press <b>C</b> to exit.';
    if (builder.tool === 'delete') return 'Click bricks to delete them. Press Delete again to stop.';
    if (builder.picked) return 'Selected: drag it to move it (bricks on top come along). <b>R</b> rotates, a color repaints it, Delete removes it. Tap it or empty space to put it down.';
    if (builder.controlMode === 'alpha') return 'AlphaControl: pick a brick and click the plate (or a brick) to place it, or drag it in. Press and hold a placed brick to select it, then drag to move.';
    return 'BetaControl: drag a brick from the panel onto the plate. Press and hold a placed brick to select it, then drag to move.';
  };
  let iconColor = -1;
  const refresh = () => {
    const { t, c } = builder.selected;
    const hex = COLORS[c].hex;
    // Only redraw the icons when the color changes: replacing the element under a finger
    // mid-touch makes mobile browsers drop the rest of that touch.
    const recolor = c !== iconColor;
    iconColor = c;
    root.querySelectorAll('.bb-type').forEach((b) => {
      if (recolor) b.innerHTML = brickIcon(BRICK_TYPES[b.dataset.t], hex) + `<span>${BRICK_TYPES[b.dataset.t].label}</span>`;
      b.classList.toggle('active', +b.dataset.t === t && builder.tool === 'build');
    });
    root.querySelectorAll('.bb-swatch').forEach((s) => s.classList.toggle('active', +s.dataset.c === c));
    root.querySelector('[data-act="delete"]').classList.toggle('active', builder.tool === 'delete');
    root.querySelector('[data-act="camera"]').classList.toggle('on', builder.cameraMode);
    root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === builder.controlMode));
    root.classList.toggle('bb-delete-mode', builder.tool === 'delete');
    root.classList.toggle('bb-has-pick', !!builder.picked);
    root.querySelector('.bb-hint').innerHTML = hint();
  };
  const count = () => {
    const n = builder.bricks.length;
    root.querySelector('.bb-count').textContent = `${n} ${n === 1 ? 'brick' : 'bricks'}`;
    root.querySelector('[data-act="undo"]').disabled = !builder.history.length;
    root.querySelector('[data-act="redo"]').disabled = !builder.future.length;
  };

  builder.addEventListener('select', refresh);
  builder.addEventListener('change', count);
  builder.addEventListener('dragstart', () => root.classList.add('bb-dragging'));
  builder.addEventListener('dragend', () => { root.classList.remove('bb-dragging', 'bb-moving'); panel.classList.remove('bb-trash-hot'); });
  builder.addEventListener('trashhover', (e) => { root.classList.add('bb-moving'); panel.classList.toggle('bb-trash-hot', e.detail); });
  refresh();
  count();
}
