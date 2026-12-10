import * as THREE from 'three';
import { BRICK_TYPES, PLATE_HEIGHT, footprint } from '../core/constants.js';
import { getBrickGeometry } from '../core/geometry.js';
import { getColorMaterial } from '../core/materials.js';
import { decodeSeed, heavyBuildWarnings } from '../core/seed.js';
import { Stage } from '../core/stage.js';

/**
 * <brick-hero seed="bb1....">: plays a build from a seed as an animated background.
 *
 * Attributes (all optional except seed):
 *   seed            the build to play
 *   duration        seconds for the whole build animation (default 6)
 *   speed           bricks per second; overrides duration when set
 *   loop            replay forever: build, hold, take apart, build again
 *   hold            seconds to show the finished build before looping (default 3)
 *   orbit           camera orbit speed in degrees per second (default 6, 0 = still)
 *   angle           camera elevation in degrees (default 30)
 *   zoom            closer (> 1) or further (< 1) than the automatic framing (default 1)
 *   frame           "build" (default, zoom to the bricks) or "plate" (show the whole plate)
 *   background      "studio" (default, soft white room) or "transparent" (sits on your page)
 *   baseplate       "hide" to drop the green plate and show only the bricks
 *   quality         auto (default) | high | medium | low
 *   interactive     let visitors drag to orbit / zoom (default off, so the page scrolls normally)
 *   allow-heavy     play seeds over the safety warning limits (big plates / brick counts)
 *   paused          start paused (call .play() later)
 *
 * Events: "ready" (decoded, about to animate), "built" (animation finished), "error" (detail.message).
 * Methods: play(), pause(), restart(). Read-only: brickCount, placedCount.
 * Honors prefers-reduced-motion: shows the finished build with no movement.
 * Only renders while on screen; nothing is created until it first scrolls into view.
 */

const DROP_MS = 520;          // each brick's fall
const DROP_HEIGHT = 5;        // world units it falls from
const MAX_STEP_MS = 260;      // slowest gap between bricks for tiny builds

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

const CSS = `
  :host { display: block; position: relative; width: 100%; height: 100%; min-height: 160px; overflow: hidden; contain: content; }
  .stage { position: absolute; inset: 0; }
  :host(:not([interactive])) canvas { pointer-events: none; touch-action: auto !important; }
`;

// A constructable stylesheet works under a strict Content-Security-Policy (no 'unsafe-inline'
// needed); a <style> tag is the fallback for browsers without adoptedStyleSheets.
let sheet = null;
function applyStyles(root) {
  if ('adoptedStyleSheets' in Document.prototype && 'replaceSync' in CSSStyleSheet.prototype) {
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); }
    root.adoptedStyleSheets = [sheet];
  } else {
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
  }
}

export class BrickHero extends HTMLElement {
  static observedAttributes = ['seed', 'orbit', 'angle', 'zoom', 'frame', 'baseplate', 'loop', 'paused'];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    applyStyles(root);
    this._container = document.createElement('div');
    this._container.className = 'stage';
    this._container.setAttribute('part', 'stage');
    root.append(this._container);
    this._bricks = [];
    this._elapsed = 0;
    this._playing = true;
    this._load = 0;
  }

  /* ------------------------------------------------------------ lifecycle */

  connectedCallback() {
    this._reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this._playing = !this.hasAttribute('paused');
    // Create nothing until the element is (nearly) on screen, then render only while visible.
    this._io = new IntersectionObserver((entries) => {
      this._visible = entries.some((e) => e.isIntersecting);
      if (this._visible && !this._stage) this._start();
      this._stage?.setActive(this._visible);
    }, { rootMargin: '100px' });
    this._io.observe(this);
    this._onVisibility = () => this._stage?.setActive(this._visible && !document.hidden);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  disconnectedCallback() {
    this._io?.disconnect();
    document.removeEventListener('visibilitychange', this._onVisibility);
    this._teardown();
  }

  attributeChangedCallback(name, oldValue, value) {
    if (!this._stage || oldValue === value) return;
    if (name === 'seed' || name === 'frame' || name === 'baseplate') this._loadSeed();
    else if (name === 'paused') this._playing = value === null;
    else if (name === 'angle' || name === 'zoom') this._frameCamera();
    else if (name === 'orbit') this._applyCamera();
  }

  /* ------------------------------------------------------------ public API */

  play() { this._playing = true; this.removeAttribute('paused'); }
  pause() { this._playing = false; }
  restart() { this._elapsed = 0; this._phase = 'build'; this._playing = true; this._emittedBuilt = false; }

  /** Number of bricks in the current build (0 before it loads). */
  get brickCount() { return this._bricks.length; }

  /** How many bricks are on the plate right now (counts down while a loop takes the build apart). */
  get placedCount() {
    const n = this._bricks.length;
    if (!n) return 0;
    if (this._phase === 'build') return this._step ? Math.min(n, Math.floor(this._elapsed / this._step) + 1) : n;
    return this._bricks.reduce((k, b) => k + (b.mesh.visible ? 1 : 0), 0);
  }

  /* ------------------------------------------------------------ setup */

  _num(name, fallback) {
    const v = parseFloat(this.getAttribute(name));
    return Number.isFinite(v) ? v : fallback;
  }

  _start() {
    this._stage = new Stage(this._container, {
      quality: this.getAttribute('quality') || 'auto',
      transparent: this.getAttribute('background') === 'transparent',
      controls: this.hasAttribute('interactive'),
    });
    if (this._stage.controls) this._stage.controls.enableDamping = true;
    this._group = new THREE.Group();
    this._stage.scene.add(this._group);
    this._last = performance.now();
    this._stage.onFrame(() => this._tick());
    this._loadSeed();
  }

  _teardown() {
    this._load++;
    this._stage?.dispose();
    this._stage = null;
    this._bricks = [];
  }

  _fail(message) {
    console.warn(`<brick-hero>: ${message}`);
    this.dispatchEvent(new CustomEvent('error', { detail: { message } }));
  }

  async _loadSeed() {
    const load = ++this._load;
    const seed = this.getAttribute('seed');
    let build;
    if (!seed) return; // nothing to play yet; setting the attribute later starts it
    try {
      build = await decodeSeed(seed);
    } catch (err) { this._fail(err.message); return; }
    if (load !== this._load || !this._stage) return; // a newer seed arrived meanwhile

    const heavy = heavyBuildWarnings(build);
    if (heavy.length && !this.hasAttribute('allow-heavy')) {
      this._fail(`refusing to play ${heavy.join(' and ')} (add the allow-heavy attribute to play it anyway)`);
      return;
    }

    const stage = this._stage;
    if (stage.size !== build.size) stage.setGridSize(build.size);
    stage.baseplate.visible = this.getAttribute('baseplate') !== 'hide';
    this._makeBricks(build);
    this._frameCamera();
    this._elapsed = this._reduced ? Infinity : 0;
    this._phase = 'build';
    this._emittedBuilt = false;
    this._applyCamera();
    this.dispatchEvent(new CustomEvent('ready', { detail: { bricks: build.bricks.length, size: build.size } }));
  }

  /** Meshes for every brick, in a realistic order: bottom layers first, build order within a layer. */
  _makeBricks({ size, bricks }) {
    this._group.clear();
    const half = size / 2;
    const order = bricks.map((b, i) => ({ b, i })).sort((p, q) => p.b.y - q.b.y || p.i - q.i);
    this._bricks = order.map(({ b }) => {
      const type = BRICK_TYPES[b.t];
      const f = footprint(type, b.r);
      const mesh = new THREE.Mesh(getBrickGeometry(f.w, f.d, type.h), getColorMaterial(b.c));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const y = b.y * PLATE_HEIGHT;
      mesh.position.set(b.x - half, y, b.z - half);
      mesh.visible = false;
      this._group.add(mesh);
      return { mesh, y };
    });
    const n = this._bricks.length;
    const speed = this._num('speed', 0);
    const duration = Math.max(0.5, this._num('duration', 6)) * 1000;
    this._step = n <= 1 ? 0 : speed > 0 ? 1000 / speed : Math.min(MAX_STEP_MS, (duration - DROP_MS) / (n - 1));
    this._buildMs = (n ? (n - 1) * this._step : 0) + DROP_MS;
  }

  _frameCamera() {
    if (!this._stage) return;
    const size = this._stage.size;
    const box = new THREE.Box3();
    if (this.getAttribute('frame') === 'plate' || !this._bricks.length) {
      box.set(new THREE.Vector3(-size / 2, 0, -size / 2), new THREE.Vector3(size / 2, 1, size / 2));
    } else {
      for (const { mesh } of this._bricks) {
        mesh.updateMatrixWorld();
        mesh.geometry.computeBoundingBox();
        box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
      }
    }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const zoom = Math.min(4, Math.max(0.25, this._num('zoom', 1)));
    this._stage.frameSphere(sphere.center, Math.max(sphere.radius, 3) / zoom, {
      azimuth: 40,
      elevation: Math.min(85, Math.max(5, this._num('angle', 30))), // stay above the plate, never straight down
    });
  }

  _applyCamera() {
    const stage = this._stage;
    if (!stage) return;
    const orbit = this._reduced ? 0 : this._num('orbit', 6);
    if (stage.controls) {
      stage.controls.autoRotate = orbit !== 0;
      stage.controls.autoRotateSpeed = orbit / 6; // OrbitControls: 1 unit = 6 deg/s at 60fps
    }
    this._orbit = stage.controls ? 0 : orbit;
  }

  /* ------------------------------------------------------------ animation */

  _tick() {
    const now = performance.now();
    const dt = Math.min(250, now - this._last); // clamp after pauses and tab switches
    this._last = now;
    if (!this._bricks.length) return;
    if (this._playing) this._elapsed += dt;

    // Camera orbit around the build (when visitors can't drag it themselves).
    if (this._orbit && this._playing) this._orbitCamera(dt);

    const loop = this.hasAttribute('loop') && !this._reduced;
    const hold = Math.max(0, this._num('hold', 3)) * 1000;
    const tearMs = Math.min(this._buildMs * 0.5, 2500);

    if (this._phase === 'build') {
      if (this._emittedBuilt && !loop) return; // finished and resting: nothing moves
      this._pose(this._elapsed, false);
      if (this._elapsed >= this._buildMs) {
        if (!this._emittedBuilt) { this._emittedBuilt = true; this.dispatchEvent(new Event('built')); }
        if (loop && this._elapsed >= this._buildMs + hold) { this._phase = 'tear'; this._elapsed = 0; }
      }
    } else {
      // Take it apart: bricks lift away top-down, quickly, then the build starts over.
      this._pose(this._elapsed / tearMs, true);
      if (this._elapsed >= tearMs) { this._phase = 'build'; this._elapsed = 0; this._emittedBuilt = false; }
    }
  }

  /** Place every brick for the current moment of the build (or of the take-apart when tearing). */
  _pose(t, tearing) {
    const n = this._bricks.length;
    for (let i = 0; i < n; i++) {
      const { mesh, y } = this._bricks[i];
      let p;
      if (tearing) {
        // t is 0..1 over the whole take-apart; top bricks leave first.
        const start = (n - 1 - i) / Math.max(1, n) * 0.6;
        p = 1 - Math.min(1, Math.max(0, (t - start) / 0.4));
      } else {
        p = Math.min(1, Math.max(0, (t - i * this._step) / DROP_MS));
      }
      mesh.visible = p > 0;
      if (!mesh.visible) continue;
      const e = easeOutCubic(p);
      mesh.position.y = y + (1 - e) * DROP_HEIGHT;
      // A tiny squash as it snaps onto the studs below.
      const squash = !tearing && p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.06 : 0;
      mesh.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    }
  }

  _orbitCamera(dt) {
    const stage = this._stage;
    const cam = stage.camera, target = stage.target;
    const offset = cam.position.clone().sub(target);
    const angle = THREE.MathUtils.degToRad(this._orbit) * (dt / 1000);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    cam.position.copy(target).add(offset);
    cam.lookAt(target);
  }
}

if (!customElements.get('brick-hero')) customElements.define('brick-hero', BrickHero);
