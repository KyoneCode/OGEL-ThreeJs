import { BRICK_TYPES, COLORS } from '../core/constants.js';

const ICONS = {
  rotate: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg>',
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
    <aside class="bb-panel" aria-label="Brick palette">
      <div class="bb-scroll">
        <section><h3>Bricks</h3><div class="bb-types" data-kind="3"></div></section>
        <section><h3>Plates</h3><div class="bb-types" data-kind="1"></div></section>
        <section><h3>Color</h3><div class="bb-colors"></div></section>
        <section class="bb-tools">
          <button data-act="rotate" title="Rotate (R)">${ICONS.rotate}<span>Rotate</span></button>
          <button data-act="delete" title="Delete tool">${ICONS.trash}<span>Delete</span></button>
          <button data-act="undo" title="Undo (Ctrl+Z)">${ICONS.undo}<span>Undo</span></button>
          <button data-act="redo" title="Redo (Ctrl+Shift+Z)">${ICONS.redo}<span>Redo</span></button>
          <button data-act="clear" title="Remove all bricks">${ICONS.clear}<span>Clear</span></button>
        </section>
      </div>
      <div class="bb-trash">${ICONS.trash}<span>Drop here to delete</span></div>
    </aside>
    <div class="bb-status"><span class="bb-count">0 bricks</span></div>
    <div class="bb-hint">Drag a brick onto the plate, or pick one and click to place. Drag a placed brick to move it. <b>R</b> rotates, drag empty space to orbit.</div>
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
      builder.select({ t });
      builder.beginPaletteDrag(e);
    });
  });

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

  root.querySelector('.bb-tools').addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'rotate') builder.rotate();
    if (act === 'delete') builder.setTool(builder.tool === 'delete' ? 'build' : 'delete');
    if (act === 'undo') builder.undo();
    if (act === 'redo') builder.redo();
    if (act === 'clear') builder.clear();
  });

  const refresh = () => {
    const { t, c } = builder.selected;
    const hex = COLORS[c].hex;
    root.querySelectorAll('.bb-type').forEach((b) => {
      b.innerHTML = brickIcon(BRICK_TYPES[b.dataset.t], hex) + `<span>${BRICK_TYPES[b.dataset.t].label}</span>`;
      b.classList.toggle('active', +b.dataset.t === t && builder.tool === 'build');
    });
    root.querySelectorAll('.bb-swatch').forEach((s) => s.classList.toggle('active', +s.dataset.c === c));
    root.querySelector('[data-act="delete"]').classList.toggle('active', builder.tool === 'delete');
    root.classList.toggle('bb-delete-mode', builder.tool === 'delete');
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
