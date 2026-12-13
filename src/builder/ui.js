import { BRICK_TYPES, COLORS, KIND_NAMES, footprint, hasStuds, rampProfile, turnRect } from '../core/constants.js';
import { createSharePanel } from './share.js';
import { LIMITS } from '../core/seed.js';

const ICONS = {
  rotate: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M3 8h3l2-3h8l2 3h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  clear: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>',
};

/** Palette groups, in order: one section per part kind. */
const KIND_ORDER = ['brick', 'plate', 'tile', 'ramp'];

/**
 * Top-down SVG of a part at rotation r, in the given color. The long side runs across, as on the
 * plate seen from the default camera. Studded parts show their studs, tiles a plain top, ramps
 * their slope: shaded darker toward the low edge, one line per 0.24 of rise (denser = steeper)
 * and a chevron pointing uphill. Built only from catalog numbers.
 */
function brickIcon(type, hex, r = 0) {
  const s = 12, pad = 2;
  const f = footprint(type, r);
  const W = f.d * s + pad * 2, H = f.w * s + pad * 2;
  // Grid rect at r = 0 (x across w, z along d) -> SVG rect at rotation r.
  const rect = (x, z, w, d, attrs) => {
    const q = turnRect({ x, z, w, d }, type.w, type.d, r);
    return `<rect x="${pad + q.z * s}" y="${pad + q.x * s}" width="${q.d * s}" height="${q.w * s}" ${attrs}/>`;
  };
  // Grid point at r = 0 -> SVG point at rotation r (same turn as turnRect).
  const point = (x, z) => {
    for (let i = 0, W0 = type.w, D0 = type.d; i < (r & 3); i++) { [x, z] = [D0 - z, x]; [W0, D0] = [D0, W0]; }
    return `${pad + z * s},${pad + x * s}`;
  };
  let detail = '';
  if (hasStuds(type)) {
    for (let i = 0; i < f.d; i++) {
      for (let j = 0; j < f.w; j++) {
        detail += `<circle cx="${pad + i * s + s / 2}" cy="${pad + j * s + s / 2}" r="${s * 0.3}" fill="${hex}" stroke="rgba(0,0,0,.25)" stroke-width="1"/>`;
      }
    }
  } else if (type.kind === 'tile') {
    detail = rect(0.12, 0.12, type.w - 0.24, type.d - 0.24, 'rx="1.5" fill="rgba(255,255,255,.18)"');
  } else if (type.kind === 'ramp') {
    const { rise, slopeEnd } = rampProfile(type);
    const step = 0.24 / rise;
    const bands = Math.max(1, Math.round(slopeEnd / step));
    for (let k = 0; k < bands; k++) {
      const z0 = (k * slopeEnd) / bands, z1 = ((k + 1) * slopeEnd) / bands;
      detail += rect(0, z0, type.w, z1 - z0, `fill="rgba(0,0,0,${(0.28 * (1 - k / bands)).toFixed(3)})"`);
      if (k > 0) detail += rect(0, z0 - 0.02, type.w, 0.04, 'fill="rgba(0,0,0,.3)"');
    }
    const cx = type.w / 2, cz = slopeEnd / 2, a = Math.min(0.3, slopeEnd / 4), b = Math.min(0.35, type.w / 3);
    detail += `<polyline points="${point(cx - b, cz - a)} ${point(cx, cz + a)} ${point(cx + b, cz - a)}" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const rx = type.h === 1 || type.kind === 'ramp' ? 1.5 : 2.5;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W * 1.6}" height="${H * 1.6}">
    <rect x="${pad - 1}" y="${pad - 1}" width="${W - pad * 2 + 2}" height="${H - pad * 2 + 2}" rx="${rx}" fill="${hex}" stroke="rgba(0,0,0,.3)" stroke-width="1"/>
    ${detail}</svg>`;
}

const QUALITY_NAMES = { low: 'Performance', medium: 'Medium', high: 'High' };
const QUALITY_DESC = {
  auto: (tier) => `Picked for this device (${QUALITY_NAMES[tier]}), lowers itself if it gets slow`,
  low: () => 'Lightest: no shadows, simpler bricks. For older phones',
  medium: () => 'Soft shadows, lighter materials. Good for most phones',
  high: () => 'Full detail and glossy plastic. For desktops and fast phones',
};

export function createUI(root, builder) {
  root.innerHTML = `
    <aside class="bb-panel" aria-label="Build settings">
      <div class="bb-scroll">
        ${KIND_ORDER.map((k) => `<section><h3>${KIND_NAMES[k]}s</h3><div class="bb-types" data-kind="${k}"></div></section>`).join('')}
        <section><h3>Color</h3><div class="bb-colors"></div></section>
      </div>
      <div class="bb-trash">${ICONS.trash}<span>Drop here to delete</span></div>
    </aside>
    <nav class="bb-toolbar" aria-label="Controls">
      <button data-act="settings" title="Settings" aria-haspopup="true" aria-expanded="false">${ICONS.gear}<span>Settings</span></button>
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
      <button data-act="share" title="Share: seed, load, JSON" aria-haspopup="true" aria-expanded="false">${ICONS.share}<span>Share</span></button>
      <span class="bb-sep"></span>
      <span class="bb-count">0 bricks</span>
    </nav>
    <div class="bb-settings" role="dialog" aria-label="Settings" hidden>
      <div class="bb-setting">
        <div><b>Control mode</b><small class="bb-mode-desc"></small></div>
        <div class="bb-seg" role="radiogroup" aria-label="Control mode">
          <button data-mode="alpha" role="radio">Alpha</button>
          <button data-mode="beta" role="radio">Beta</button>
        </div>
      </div>
      <div class="bb-setting bb-quality-row">
        <div><b>Graphics quality</b><small class="bb-quality-desc"></small></div>
        <div class="bb-seg" role="radiogroup" aria-label="Graphics quality">
          <button data-quality="auto" role="radio">Auto</button>
          <button data-quality="low" role="radio">Performance</button>
          <button data-quality="medium" role="radio">Medium</button>
          <button data-quality="high" role="radio">High</button>
        </div>
      </div>
      <div class="bb-setting bb-size-row">
        <div><b>Baseplate size</b><small class="bb-size-note">Studs per side. Default 20.</small></div>
        <div class="bb-size">
          <button data-size-step="-4" aria-label="Smaller">−</button>
          <input type="number" inputmode="numeric" min="4" step="1" value="20" aria-label="Baseplate size in studs" />
          <button data-size-step="4" aria-label="Bigger">+</button>
        </div>
      </div>
      <div class="bb-size-confirm" hidden>
        <span></span>
        <button class="bb-btn bb-btn-danger" data-act="size-yes">Set anyway</button>
        <button class="bb-btn" data-act="size-no">Cancel</button>
      </div>
      <label class="bb-setting">
        <div><b>Limit to 30 fps</b><small>Choppier camera, but a cooler phone and longer battery</small></div>
        <input type="checkbox" class="bb-switch" data-setting="fps30" />
      </label>
      <label class="bb-setting">
        <div><b>Selection outline</b><small>Blue box around a selected brick and its stack</small></div>
        <input type="checkbox" class="bb-switch" data-setting="outline" />
      </label>
    </div>
    <div class="bb-hint"></div>
  `;

  const panel = root.querySelector('.bb-panel');
  builder.trashEl = panel;

  // Brick / plate buttons
  BRICK_TYPES.forEach((type, t) => {
    const btn = document.createElement('button');
    btn.className = 'bb-type';
    btn.dataset.t = t;
    btn.title = `${KIND_NAMES[type.kind]} ${type.label}`;
    root.querySelector(`.bb-types[data-kind="${type.kind}"]`).appendChild(btn);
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
    const act = btn.dataset.act;
    if (act === 'settings') toggleSettings();
    if (act === 'camera') builder.setCameraMode(!builder.cameraMode);
    if (act === 'rotate') builder.rotate();
    if (act === 'delete') builder.deleteAction();
    if (act === 'undo') builder.undo();
    if (act === 'redo') builder.redo();
    if (act === 'clear') builder.clear();
  });

  const share = createSharePanel(root, builder, root.querySelector('[data-act="share"]'));

  // Settings popover: lives outside the (scrollable) toolbar so it isn't clipped.
  const settings = root.querySelector('.bb-settings');
  const gear = root.querySelector('[data-act="settings"]');
  const placeSettings = () => {
    const r = gear.getBoundingClientRect();
    const w = settings.offsetWidth;
    settings.style.top = `${r.bottom + 8}px`;
    settings.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
  };
  function toggleSettings(open = settings.hidden) {
    settings.hidden = !open;
    gear.classList.toggle('on', open);
    gear.setAttribute('aria-expanded', String(open));
    if (open) { sizeInput.value = builder.size; showSizeNote(); placeSettings(); } else closeAsk();
  }
  settings.addEventListener('click', (e) => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode;
    if (mode) builder.setControlMode(mode);
    const quality = e.target.closest('[data-quality]')?.dataset.quality;
    if (quality) builder.setQuality(quality);
  });
  // Baseplate size: no upper limit (huge plates are the builder's own call), never smaller than the build.
  const sizeInput = settings.querySelector('.bb-size input');
  const sizeNote = settings.querySelector('.bb-size-note');
  const showSizeNote = (msg) => {
    const min = builder.minGridSize();
    sizeNote.textContent = msg ?? (builder.size > 64
      ? `${builder.size}×${builder.size}. Big plates can get slow, especially on phones.`
      : `Studs per side. Default 20${min > 4 ? `, your build needs at least ${min}` : ''}.`);
    sizeNote.classList.toggle('warn', !!msg || builder.size > 64);
  };
  const sizeConfirm = settings.querySelector('.bb-size-confirm');
  let pendingSize = 0;
  const askSize = (n) => {
    pendingSize = n;
    sizeConfirm.querySelector('span').textContent =
      `${n}×${n} is ${(n * n).toLocaleString()} studs. It may lag badly or crash this tab.`;
    sizeConfirm.hidden = false;
  };
  const closeAsk = () => { sizeConfirm.hidden = true; pendingSize = 0; };
  sizeConfirm.querySelector('[data-act="size-yes"]').addEventListener('click', () => { const n = pendingSize; closeAsk(); applySize(n, true); });
  sizeConfirm.querySelector('[data-act="size-no"]').addEventListener('click', () => { closeAsk(); sizeInput.value = builder.size; });
  const applySize = (n, confirmed = false) => {
    n = Math.floor(Number(n));
    const min = builder.minGridSize();
    if (!Number.isFinite(n)) n = builder.size;
    closeAsk();
    if (n > LIMITS.HARD.size) {
      sizeInput.value = builder.size;
      showSizeNote(`${n}×${n} is more than any browser can draw. The limit is ${LIMITS.HARD.size}.`);
      return;
    }
    if (n > LIMITS.WARN.size && n > builder.size && !confirmed) { askSize(n); return; }
    const tooSmall = n < min;
    builder.setGridSize(tooSmall ? min : n);
    sizeInput.value = builder.size;
    showSizeNote(tooSmall ? `Your build needs at least ${min}×${min}, so it's set to ${min}.` : undefined);
  };
  sizeInput.addEventListener('change', () => applySize(sizeInput.value));
  sizeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applySize(sizeInput.value); } });
  settings.querySelectorAll('[data-size-step]').forEach((b) => b.addEventListener('click', () => {
    applySize(builder.size + Number(b.dataset.sizeStep));
  }));
  builder.addEventListener('change', () => { if (!settings.hidden) showSizeNote(); });
  settings.querySelector('[data-setting="outline"]').addEventListener('change', (e) => builder.setOutline(e.target.checked));
  settings.querySelector('[data-setting="fps30"]').addEventListener('change', (e) => builder.setMaxFps(e.target.checked ? 30 : 0));
  document.addEventListener('pointerdown', (e) => {
    if (!settings.hidden && !settings.contains(e.target) && !gear.contains(e.target)) toggleSettings(false);
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !settings.hidden) toggleSettings(false); });
  window.addEventListener('resize', () => { if (!settings.hidden) placeSettings(); });
  root.querySelector('.bb-toolbar').addEventListener('scroll', () => { if (!settings.hidden) placeSettings(); }, { passive: true });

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
    root.querySelectorAll('[data-mode]').forEach((b) => {
      const on = b.dataset.mode === builder.controlMode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    root.querySelector('.bb-mode-desc').textContent = builder.controlMode === 'alpha'
      ? 'Alpha: click the plate to place, or drag bricks in'
      : 'Beta: bricks only come in by dragging from the panel';
    root.querySelectorAll('[data-quality]').forEach((b) => {
      const on = b.dataset.quality === builder.quality;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    root.querySelector('.bb-quality-desc').textContent = QUALITY_DESC[builder.quality]?.(builder.stage.quality) ?? '';
    root.querySelector('[data-setting="outline"]').checked = builder.showOutline;
    root.querySelector('[data-setting="fps30"]').checked = builder.maxFps === 30;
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
  builder.addEventListener('dragend', () => {
    root.classList.remove('bb-dragging', 'bb-moving');
    panel.classList.remove('bb-trash-hot');
    hideSprite();
  });

  // Drag sprite: a picture of the brick that follows the pointer while dragging, so there is
  // feedback before the pointer reaches the plate. Over the plate it shrinks to a small badge and
  // the 3D ghost takes over.
  const sprite = document.createElement('div');
  sprite.className = 'bb-drag-sprite';
  sprite.setAttribute('aria-hidden', 'true');
  root.appendChild(sprite);
  let spriteKey = '';
  function hideSprite() { sprite.classList.remove('show', 'over-plate'); spriteKey = ''; }
  window.addEventListener('pointermove', (e) => {
    const d = builder.drag;
    if (!d?.brick || !d.moved) { if (spriteKey) hideSprite(); return; }
    const { t, c, r } = d.brick;
    const type = BRICK_TYPES[t];
    // A ramp looks different in all four turns; other parts only differ by which side is long.
    const key = `${t}:${c}:${type.kind === 'ramp' ? r & 3 : r & 1}`;
    if (key !== spriteKey) {
      sprite.innerHTML = brickIcon(type, COLORS[c].hex, r);
      spriteKey = key;
    }
    sprite.classList.add('show');
    sprite.classList.toggle('touch', e.pointerType !== 'mouse');
    sprite.classList.toggle('over-plate', builder.ghost.visible);
    sprite.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  });
  builder.addEventListener('select', () => { spriteKey = ''; });
  builder.addEventListener('trashhover', (e) => { root.classList.add('bb-moving'); panel.classList.toggle('bb-trash-hot', e.detail); });
  // Small screens: show edge fades where a strip can scroll further.
  const watchScroll = (el) => {
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.classList.toggle('bb-more-left', el.scrollLeft > 2);
      el.classList.toggle('bb-more-right', el.scrollLeft < max - 2);
    };
    el.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(el);
    update();
  };
  watchScroll(root.querySelector('.bb-scroll'));
  watchScroll(root.querySelector('.bb-toolbar'));

  refresh();
  count();
  return { share };
}
