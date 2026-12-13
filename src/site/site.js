import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/geist';
import '@fontsource-variable/jetbrains-mono';
import '../player/brick-hero.js';
import { decodeSeed } from '../core/seed.js';
import { SAMPLES } from './samples.js';
import { initialLang, applyLang, t } from './i18n.js';

const CDN = 'https://cdn.jsdelivr.net/npm/brick-builder@0.1/dist/brick-hero.standalone.js';
const $ = (sel, root = document) => root.querySelector(sel);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const counts = {}; // sample name -> brick count, filled once decoded

/* ---------- language */
let lang = initialLang();
function setLang(next) {
  lang = next;
  applyLang(lang);
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  renderCounts();
  renderFact();
  renderSnippet();
}
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

/* ---------- nav: solid once the page scrolls */
const nav = $('.nav');
const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- hero: the house builds itself, with a live brick counter */
const house = $('#hero-house');
house.setAttribute('seed', SAMPLES.house);
if (matchMedia('(max-width: 820px)').matches) house.setAttribute('zoom', '1.35'); // the stage is a strip on phones
const fact = $('#hero-fact');
let lastPlaced = -1;
function renderFact() {
  const total = house.brickCount || counts.house || 0;
  const placed = reduced ? total : house.placedCount;
  fact.textContent = t(lang, 'hero.fact', { placed, total, chars: SAMPLES.house.length.toLocaleString(lang) });
}
(function tick() {
  if (house.placedCount !== lastPlaced) { lastPlaced = house.placedCount; renderFact(); }
  requestAnimationFrame(tick);
})();

// The seed itself scrolls past under the hero (two copies so the loop is seamless).
$('#seed-run').textContent = SAMPLES.house;
$('#seed-run-2').textContent = SAMPLES.house;

/* ---------- builds gallery */
for (const card of document.querySelectorAll('[data-sample]')) {
  card.href = `builder.html#seed=${SAMPLES[card.dataset.sample]}`;
}
function renderCounts() {
  for (const card of document.querySelectorAll('[data-sample]')) {
    const n = counts[card.dataset.sample];
    card.querySelector('.count').textContent = n ? t(lang, 'gallery.bricks', { n }) : '';
  }
}
Promise.all(Object.entries(SAMPLES).map(async ([name, seed]) => {
  const build = await decodeSeed(seed);
  counts[name] = build.bricks.length;
  if (name === 'robot') {
    $('#seed-plate').textContent = `${build.size} × ${build.size}`;
    $('#seed-bricks').textContent = build.bricks.length;
    $('#seed-chars').textContent = seed.length;
  }
})).then(() => { renderCounts(); renderFact(); });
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
    quality: f.quality.value,
    fps30: f.fps30.checked,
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
  // Always shown, so developers know the knob exists (auto is the default).
  out.push(`quality="${o.quality}"`);
  if (o.fps30) out.push('max-fps="30"');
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
  // background is read when a hero starts, so changing it means reconnecting the element.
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
  hero.setAttribute('quality', o.quality);
  if (o.fps30) hero.setAttribute('max-fps', '30'); else hero.removeAttribute('max-fps');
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

/* ---------- reveal sections as they arrive (nothing stays hidden with reduced motion or no JS) */
if (!reduced && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -10% 0px' });
  for (const el of document.querySelectorAll('.section .head, .split-text, .shot, .card, .playground, .features li, .seed-card')) {
    el.classList.add('reveal');
    io.observe(el);
  }
}

setLang(lang);
applyToHero();
document.documentElement.classList.add('ready');
