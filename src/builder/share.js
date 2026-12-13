import { encodeSeed, decodeSeed, buildToJSON, buildFromJSON, heavyBuildWarnings, SEED_PREFIX } from '../core/seed.js';

/**
 * The Share popover: shows the live seed for the current build, copies it, loads a pasted seed
 * (or JSON), and exports / imports JSON files.
 */
export function createSharePanel(root, builder, button) {
  const panel = document.createElement('div');
  panel.className = 'bb-settings bb-share';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Share');
  panel.hidden = true;
  panel.innerHTML = `
    <div class="bb-share-sec">
      <div class="bb-share-head"><b>Seed</b><small class="bb-seed-info"></small></div>
      <textarea class="bb-seed-out" readonly rows="3" spellcheck="false" aria-label="Seed for this build"></textarea>
      <div class="bb-share-row">
        <button class="bb-btn bb-btn-primary" data-act="copy">Copy seed</button>
        <button class="bb-btn" data-act="export">Export JSON</button>
        <button class="bb-btn" data-act="hero">Preview as hero</button>
      </div>
    </div>
    <div class="bb-share-sec">
      <div class="bb-share-head"><b>Load a build</b><small>Paste a seed or JSON, or open a .json file</small></div>
      <textarea class="bb-seed-in" rows="2" spellcheck="false" placeholder="${SEED_PREFIX}…" aria-label="Seed to load"></textarea>
      <div class="bb-share-row">
        <button class="bb-btn bb-btn-primary" data-act="load">Load</button>
        <button class="bb-btn" data-act="import">Open file…</button>
        <input type="file" accept=".json,application/json,text/plain" hidden />
      </div>
      <small class="bb-share-msg" role="status"></small>
    </div>
  `;
  root.appendChild(panel);

  const out = panel.querySelector('.bb-seed-out');
  const info = panel.querySelector('.bb-seed-info');
  const input = panel.querySelector('.bb-seed-in');
  const msg = panel.querySelector('.bb-share-msg');
  const loadBtn = panel.querySelector('[data-act="load"]');
  const copyBtn = panel.querySelector('[data-act="copy"]');
  const fileInput = panel.querySelector('input[type="file"]');

  /* ---------- live seed */
  let encodeTimer = 0, encodeRun = 0;
  const refreshSeed = () => {
    clearTimeout(encodeTimer);
    encodeTimer = setTimeout(async () => {
      const run = ++encodeRun;
      const build = builder.getBuild();
      try {
        const seed = await encodeSeed(build);
        if (run !== encodeRun) return; // a newer build replaced this one meanwhile
        out.value = seed;
        const n = build.bricks.length;
        info.textContent = `${n} ${n === 1 ? 'brick' : 'bricks'}, ${build.size}×${build.size} plate, ${seed.length} characters`;
      } catch (err) {
        out.value = '';
        info.textContent = err.message;
      }
    }, 120);
  };
  builder.addEventListener('change', () => { if (!panel.hidden) refreshSeed(); });

  /* ---------- hero preview: the hero page reads the seed from the URL hash (never sent to a server) */
  panel.querySelector('[data-act="hero"]').addEventListener('click', () => {
    if (!out.value) return;
    const url = new URL('hero.html', location.href);
    // Carry the builder's graphics settings over, so the preview (and its snippet) match them.
    const hash = new URLSearchParams({ seed: out.value });
    if (builder.quality && builder.quality !== 'auto') hash.set('quality', builder.quality);
    if (builder.maxFps) hash.set('fps', builder.maxFps);
    url.hash = hash.toString();
    window.open(url.href, '_blank', 'noopener');
  });

  /* ---------- messages */
  const say = (text, kind = '') => {
    msg.textContent = text;
    msg.className = `bb-share-msg ${kind}`;
  };

  /* ---------- copy */
  copyBtn.addEventListener('click', async () => {
    if (!out.value) return;
    try {
      await navigator.clipboard.writeText(out.value);
    } catch {
      out.select(); // fallback for browsers without clipboard access
      document.execCommand?.('copy');
    }
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = 'Copy seed'; }, 1400);
  });

  /* ---------- load (seed or JSON), with a confirm step when it would replace bricks */
  let armed = false;
  const disarm = () => { armed = false; loadBtn.textContent = 'Load'; loadBtn.classList.remove('bb-btn-danger'); };
  const parse = async (text) => {
    text = text.trim();
    if (!text) throw new Error('Paste a seed or JSON first');
    return text.startsWith('{') ? buildFromJSON(text) : decodeSeed(text);
  };
  const load = async (text, { confirmed = false } = {}) => {
    let build;
    try { build = await parse(text); } catch (err) { say(err.message, 'error'); disarm(); return false; }
    // Nothing is drawn until here: the build is fully decoded and checked first, so a heavy one
    // can be stopped before it touches the renderer.
    const heavy = heavyBuildWarnings(build);
    const replacing = builder.bricks.length > 0;
    if ((heavy.length || replacing) && !confirmed && !armed) {
      armed = true;
      const notes = [];
      if (heavy.length) notes.push(`This build has ${heavy.join(' and ')}. It may lag badly or crash this tab.`);
      if (replacing) {
        notes.push(`It replaces your current ${builder.bricks.length} bricks${build.size !== builder.size ? ' (and you can’t undo it, because the plate size changes)' : ' (Undo brings them back)'}.`);
      }
      loadBtn.textContent = heavy.length ? 'Load anyway' : 'Replace my build?';
      loadBtn.classList.add('bb-btn-danger');
      say(notes.join(' '), 'warn');
      return false;
    }
    disarm();
    builder.loadBuild(build);
    say(`Loaded ${build.bricks.length} bricks on a ${build.size}×${build.size} plate.`, 'ok');
    return true;
  };
  loadBtn.addEventListener('click', async () => {
    if (await load(input.value)) input.value = '';
  });
  input.addEventListener('input', () => { disarm(); say(''); });

  /* ---------- JSON export / import */
  panel.querySelector('[data-act="export"]').addEventListener('click', () => {
    try {
      const blob = new Blob([buildToJSON(builder.getBuild())], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'brick-build.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) { say(err.message, 'error'); }
  });
  panel.querySelector('[data-act="import"]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    input.value = await file.text();
    disarm();
    say(`Opened ${file.name}. Press Load to use it.`);
  });

  /* ---------- popover open / close */
  const place = () => {
    const r = button.getBoundingClientRect();
    const w = panel.offsetWidth;
    panel.style.top = `${r.bottom + 8}px`;
    panel.style.left = `${Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))}px`;
  };
  const toggle = (open = panel.hidden) => {
    panel.hidden = !open;
    button.classList.toggle('on', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) { refreshSeed(); disarm(); say(''); place(); }
  };
  button.addEventListener('click', () => toggle());
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) toggle(false);
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
  window.addEventListener('resize', () => { if (!panel.hidden) place(); });
  button.closest('.bb-toolbar')?.addEventListener('scroll', () => { if (!panel.hidden) place(); }, { passive: true });

  /** Open the panel with a seed filled in and try to load it (asks first if it replaces bricks). */
  const openWith = async (text) => {
    toggle(true);
    input.value = text;
    if (await load(text)) input.value = '';
  };

  return { toggle, load, openWith };
}
