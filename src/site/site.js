import '../player/brick-hero.js';
import { decodeSeed } from '../core/seed.js';
import { SAMPLES } from './samples.js';
import { initialLang, applyLang, t } from './i18n.js';

const CDN = 'https://cdn.jsdelivr.net/npm/brick-builder@0.1/dist/brick-hero.standalone.js';
const $ = (sel, root = document) => root.querySelector(sel);

/* ---------- language */
let lang = initialLang();
const setLang = (next) => {
  lang = next;
  applyLang(lang);
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  renderSnippet();
};
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

/* ---------- hero + gallery */
$('#hero-house').setAttribute('seed', SAMPLES.house);
for (const card of document.querySelectorAll('[data-sample]')) {
  const seed = SAMPLES[card.dataset.sample];
  card.querySelector('brick-hero').setAttribute('seed', seed);
  card.querySelector('a').href = `builder.html#seed=${seed}`;
}
$('#seed-sample').textContent = SAMPLES.robot;

/* ---------- playground */
const form = $('.pg-controls');
const hero = $('#pg-hero');
const msg = $('.pg-msg');
let tab = 'cdn';
let customSeed = '';

const options = () => {
  const f = form.elements;
  return {
    seed: customSeed || SAMPLES[f.sample.value],
    background: f.background.value,
    orbit: f.orbit.value,
    angle: f.angle.value,
    zoom: f.zoom.value,
    loop: f.loop.checked,
    baseplate: f.baseplate.checked,
  };
};

// Only attributes that differ from the defaults go into the snippet.
const attrs = (o) => {
  const out = [`seed="${o.seed}"`];
  if (o.loop) out.push('loop');
  if (o.orbit !== '6') out.push(`orbit="${o.orbit}"`);
  if (o.angle !== '30') out.push(`angle="${o.angle}"`);
  if (o.zoom !== '1') out.push(`zoom="${o.zoom}"`);
  if (o.background !== 'studio') out.push(`background="${o.background}"`);
  if (!o.baseplate) out.push('baseplate="hide"');
  return out;
};

function renderSnippet() {
  const o = options();
  const tag = `<brick-hero\n  ${attrs(o).join('\n  ')}\n  style="position:absolute; inset:0"></brick-hero>`;
  $('#snippet-code').textContent = tab === 'cdn'
    ? `<script type="module" src="${CDN}"></script>\n\n<section style="position:relative; height:100vh">\n  ${tag.replace(/\n/g, '\n  ')}\n</section>`
    : `npm install brick-builder three\n\n// main.js\nimport 'brick-builder';\n\n<!-- your page -->\n${tag}`;
}

function applyToHero() {
  const o = options();
  // background is read when a hero starts, so changing it means a fresh element.
  if ((hero.getAttribute('background') || 'studio') !== o.background) {
    hero.setAttribute('background', o.background);
    const parent = hero.parentNode, next = hero.nextSibling;
    hero.remove();
    parent.insertBefore(hero, next);
  }
  hero.setAttribute('orbit', o.orbit);
  hero.setAttribute('angle', o.angle);
  hero.setAttribute('zoom', o.zoom);
  hero.toggleAttribute('loop', o.loop);
  if (o.baseplate) hero.removeAttribute('baseplate'); else hero.setAttribute('baseplate', 'hide');
  if (hero.getAttribute('seed') !== o.seed) hero.setAttribute('seed', o.seed);
  $('.pg-stage').classList.toggle('checker', o.background === 'transparent');
  form.elements.orbitOut.value = o.orbit;
  form.elements.angleOut.value = o.angle;
  form.elements.zoomOut.value = o.zoom;
  renderSnippet();
}

form.addEventListener('input', (e) => {
  if (e.target.name === 'seed') return; // checked below, after decoding
  if (e.target.name === 'sample') { customSeed = ''; form.elements.seed.value = ''; msg.textContent = ''; }
  applyToHero();
});
form.addEventListener('submit', (e) => e.preventDefault());

let seedTimer = 0;
form.elements.seed.addEventListener('input', () => {
  clearTimeout(seedTimer);
  seedTimer = setTimeout(async () => {
    const text = form.elements.seed.value.trim();
    if (!text) { customSeed = ''; msg.textContent = ''; applyToHero(); return; }
    try {
      await decodeSeed(text); // check before it reaches the snippet or the preview
      customSeed = text;
      msg.textContent = '';
      applyToHero();
    } catch (err) {
      msg.textContent = t(lang, 'custom.error') + err.message;
    }
  }, 250);
});
hero.addEventListener('error', (e) => { msg.textContent = t(lang, 'custom.error') + e.detail.message; });

$('[data-act="replay"]').addEventListener('click', () => hero.restart());

for (const b of document.querySelectorAll('[data-tab]')) {
  b.addEventListener('click', () => {
    tab = b.dataset.tab;
    for (const o of document.querySelectorAll('[data-tab]')) o.setAttribute('aria-selected', String(o === b));
    renderSnippet();
  });
}

const copyBtn = $('[data-act="copy"]');
copyBtn.addEventListener('click', async () => {
  const text = $('#snippet-code').textContent;
  try { await navigator.clipboard.writeText(text); } catch {
    const r = document.createRange(); r.selectNodeContents($('#snippet-code'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    document.execCommand?.('copy');
  }
  copyBtn.textContent = t(lang, 'dev.copied');
  setTimeout(() => { copyBtn.textContent = t(lang, 'dev.copy'); }, 1400);
});

setLang(lang);
applyToHero();
