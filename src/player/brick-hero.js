import * as THREE from 'three';
import { BRICK_TYPES, PLATE_HEIGHT, STUD_HEIGHT, footprint, hasStuds, partShadowBoxes } from '../core/constants.js';
import { getPartGeometry, getStudGeometry, studTop } from '../core/geometry.js';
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
 *   quality         auto (default) | high | medium | low ("low" = performance: no shadows, simpler bricks).
 *   max-fps         cap the frame rate, e.g. 30 to save battery (default: no cap). Can change live.
 *                   Can be changed live, e.g. from a graphics setting on your site.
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
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _offset = new THREE.Vector3();

/**
 * Local matrix that turns a ramp's r = 0 wedge (x in [0, w], z in [0, d]) into rotation r inside
 * its footprint: the same quarter turn as turnRect, (x, z) -> (D - z, x), applied r times.
 */
const _turns = new Map();
function rampTurn(type, r) {
  const key = `${type.id}:${r & 3}`;
  let m = _turns.get(key);
  if (!m) {
    m = new THREE.Matrix4();
    const step = new THREE.Matrix4();
    for (let i = 0, W = type.w, D = type.d; i < (r & 3); i++) {
      step.makeRotationY(-Math.PI / 2).setPosition(D, 0, 0);
      m.premultiply(step);
      [W, D] = [D, W];
    }
    _turns.set(key, m);
  }
  return m;
}

/*
 * Rendering: one InstancedMesh per (brick shape, color) for the bodies and one per color for the
 * studs, instead of one mesh per brick. A 600-brick house goes from ~1300 draw calls (bricks +
 * shadow pass) to a few dozen. Instances are stored in build order, so the visible bricks of
 * every bucket are always a prefix and `count` hides the rest. A stud that a later brick sits on
 * is collapsed once that brick lands (and restored when it lifts off), so a finished build only
 * draws the studs you can see.
 */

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
  static observedAttributes = ['seed', 'orbit', 'angle', 'zoom', 'frame', 'baseplate', 'loop', 'paused', 'quality', 'max-fps'];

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
    else if (name === 'quality') this._stage.setQuality(value || 'auto');
    else if (name === 'max-fps') this._stage.setMaxFps(value);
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
    return this._bricks.reduce((k, b) => k + (b.p > 0 ? 1 : 0), 0);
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
      manualShadows: true,
      maxFps: this.getAttribute('max-fps'),
    });
    if (this._stage.controls) this._stage.controls.enableDamping = true;
    this._group = new THREE.Group();
    this._stage.scene.add(this._group);
    this._last = performance.now();
    this._stage.onFrame(() => this._tick());
    // Fake shadows (when real ones are off) follow the bricks that have landed.
    this._stage.setFakeShadowSource(() => this._bricks.filter((b) => b.landed).flatMap((b) => b.fake));
    // A new graphics tier: rebuild the bricks at its detail, carrying on from the same moment.
    this._stage.onQualityChange(() => {
      if (!this._build) return;
      this._makeBricks(this._build);
      this._pose(this._phase === 'tear' ? this._elapsed / Math.min(this._buildMs * 0.5, 2500) : this._elapsed, this._phase === 'tear');
    });
    this._loadSeed();
  }

  _teardown() {
    this._load++;
    this._disposeInstances();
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
    stage.setIdle(false);
    this._build = build;
    this._makeBricks(build);
    this._frameCamera();
    this._elapsed = this._reduced ? Infinity : 0;
    this._phase = 'build';
    this._emittedBuilt = false;
    this._applyCamera();
    this._pose(this._elapsed, false); // so the first frame (and the shadow map) is right
    this.dispatchEvent(new CustomEvent('ready', { detail: { bricks: build.bricks.length, size: build.size } }));
  }

  _disposeInstances() {
    for (const mesh of this._meshes || []) { mesh.removeFromParent(); mesh.dispose(); }
    this._meshes = [];
    this._dirty = new Set();
  }

  /** Instanced bodies + studs for every brick, in a realistic order: bottom layers first, build order within a layer. */
  _makeBricks({ size, bricks }) {
    this._disposeInstances();
    const stage = this._stage;
    const tier = stage.tier;
    const half = size / 2;
    const order = bricks.map((b, i) => ({ b, i })).sort((p, q) => p.b.y - q.b.y || p.i - q.i);
    const cell = (x, y, z) => `${x},${y},${z}`;

    // Who sits on what: the brick whose bottom covers cell (x, z) at level y.
    const bottoms = new Map();
    order.forEach(({ b }, k) => {
      const f = footprint(BRICK_TYPES[b.t], b.r);
      for (let i = 0; i < f.w; i++) for (let j = 0; j < f.d; j++) bottoms.set(cell(b.x + i, b.y, b.z + j), k);
    });

    // Group into buckets, remembering each brick's slot in its buckets.
    const bodyBuckets = new Map(), studBuckets = new Map();
    const bucket = (map, key, make) => { let e = map.get(key); if (!e) map.set(key, e = { make, n: 0 }); return e; };
    const box = new THREE.Box3();
    this._bricks = order.map(({ b }) => {
      const type = BRICK_TYPES[b.t];
      const f = footprint(type, b.r);
      // Ramps share one unturned wedge per type and color; the turn goes into the instance matrix.
      const ramp = type.kind === 'ramp';
      const body = ramp
        ? bucket(bodyBuckets, `${type.id}:${b.c}`, () => [getPartGeometry(type, 0), b.c])
        : bucket(bodyBuckets, `${f.w}x${f.d}x${type.h}:${b.c}`, () => [getPartGeometry(type, b.r, { bevel: tier.bevel }, { studs: false }), b.c]);
      const top = b.y + type.h, ly = studTop(type.h);
      const studs = [];
      if (hasStuds(type)) {
        const sb = bucket(studBuckets, b.c, () => [getStudGeometry(tier.studSegments, tier.studBevel), b.c]);
        for (let i = 0; i < f.w; i++) for (let j = 0; j < f.d; j++) {
          studs.push({ b: sb, i: sb.n++, lx: i + 0.5, ly, lz: j + 0.5, coveredBy: bottoms.get(cell(b.x + i, top, b.z + j)) ?? -1 });
        }
      }
      const x = b.x - half, y = b.y * PLATE_HEIGHT, z = b.z - half;
      box.expandByPoint(_offset.set(x, y, z)).expandByPoint(_offset.set(x + f.w, y + type.h * PLATE_HEIGHT + STUD_HEIGHT, z + f.d));
      // Baseplate studs this brick hides once it is down.
      const plate = [];
      if (b.y === 0) for (let i = 0; i < f.w; i++) for (let j = 0; j < f.d; j++) plate.push((b.x + i) * size + (b.z + j));
      const fake = partShadowBoxes(type, b.r, b.x, b.z, b.y); // for the fake shadow
      const turn = ramp ? rampTurn(type, b.r) : null;
      return { x, y, z, body: { b: body, i: body.n++ }, studs, plate, covers: [], p: -1, landed: false, fake, turn };
    });
    this._box = box;
    for (const brick of this._bricks) for (const s of brick.studs) if (s.coveredBy >= 0) this._bricks[s.coveredBy].covers.push(s);

    // One InstancedMesh per bucket. Instances start hidden; _pose places them.
    const make = (e, castShadow) => {
      const [geo, color] = e.make();
      const mesh = new THREE.InstancedMesh(geo, getColorMaterial(color, tier.lite), e.n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < e.n; i++) mesh.setMatrixAt(i, HIDDEN);
      mesh.count = 0;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // bricks fall in from above the build; the build is always framed anyway
      this._group.add(mesh);
      this._meshes.push(mesh);
      e.mesh = mesh;
    };
    for (const e of bodyBuckets.values()) make(e, true);
    for (const e of studBuckets.values()) make(e, tier.studShadows);
    this._bodyBuckets = [...bodyBuckets.values()];
    this._studBuckets = [...studBuckets.values()];
    this._plateStuds = stage.baseplate.userData.studs;
    this._plateSize = size;
    // A previous seed on the same plate may have hidden some baseplate studs: show them all again.
    this._compacted = false;
    this._ps = null;
    if (this._plateStuds) this._plateStuds.count = size * size;
    const all = [];
    for (let k = 0; k < size * size; k++) all.push(k);
    this._coverPlate(all, false);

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
      box.copy(this._box);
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
      if (this._emittedBuilt && !loop) {
        if (!this._compacted) this._pose(this._elapsed, false); // packs the visible studs once
        // Finished and resting: nothing moves. With a still camera, stop rendering altogether.
        if (!this._orbit && !this._stage.controls) this._stage.setIdle(true);
        return;
      }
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
    const bricks = this._bricks, n = bricks.length;
    const ps = this._ps?.length === n ? this._ps : (this._ps = new Float32Array(n));
    let changed = false;
    for (let i = 0; i < n; i++) {
      let p;
      if (tearing) {
        // t is 0..1 over the whole take-apart; top bricks leave first.
        const start = (n - 1 - i) / Math.max(1, n) * 0.6;
        p = 1 - Math.min(1, Math.max(0, (t - start) / 0.4));
      } else {
        p = Math.min(1, Math.max(0, (t - i * this._step) / DROP_MS));
      }
      ps[i] = p;
      if (p !== bricks[i].p) changed = true;
    }
    if (!changed) {
      // Everything is down and still: draw only the studs that can be seen.
      if (!this._compacted && n && bricks[n - 1].p >= 1) this._compact();
      return;
    }
    if (this._compacted) this._uncompact();
    for (const e of this._bodyBuckets) e.mesh.count = 0;
    for (const e of this._studBuckets) e.mesh.count = 0;
    for (let i = 0; i < n; i++) {
      const brick = bricks[i];
      const p = ps[i];
      if (p > 0) {
        // Visible bricks are a prefix of every bucket (build order), so count = last visible + 1.
        const body = brick.body;
        if (body.i >= body.b.mesh.count) body.b.mesh.count = body.i + 1;
        for (const s of brick.studs) if (s.i >= s.b.mesh.count) s.b.mesh.count = s.i + 1;
      }
      if (p === brick.p) continue; // only touch the GPU buffers for bricks that moved
      brick.p = p;
      this._placeBrick(brick, p, tearing);
      const landed = p >= 1;
      if (landed !== brick.landed) {
        brick.landed = landed;
        for (const s of brick.covers) this._refreshStud(s);
        if (this._plateStuds && brick.plate.length) this._coverPlate(brick.plate, landed);
        this._stage.invalidateFakeShadow();
      }
    }
    this._flush();
  }

  /**
   * Finished build: pack the visible studs (bricks' and baseplate's) to the front of their buffers
   * and draw only those. On the house this skips most studs: walls and floors cover them.
   */
  _compact() {
    this._compacted = true;
    const packs = new Map(this._studBuckets.map((e) => [e, 0]));
    for (const brick of this._bricks) {
      for (const s of brick.studs) {
        if (s.coveredBy >= 0 && this._bricks[s.coveredBy].landed) continue;
        const k = packs.get(s.b);
        packs.set(s.b, k + 1);
        this._writeStud(s.b.mesh, k, s, brick);
      }
    }
    for (const [e, k] of packs) { e.mesh.count = k; this._dirty.add(e.mesh); }
    const plate = this._plateStuds;
    if (plate) {
      const covered = new Set();
      for (const brick of this._bricks) for (const c of brick.plate) covered.add(c);
      const size = this._plateSize, half = size / 2;
      let k = 0;
      for (let c = 0; c < size * size; c++) {
        if (covered.has(c)) continue;
        plate.setMatrixAt(k++, _m.makeTranslation(Math.floor(c / size) + 0.5 - half, -0.002, (c % size) + 0.5 - half));
      }
      plate.count = k;
      this._dirty.add(plate);
    }
    this._flush(false); // nothing moved: the shadow map stays as it is
  }

  /** Back to one slot per stud, before anything moves again. */
  _uncompact() {
    this._compacted = false;
    for (const brick of this._bricks) for (const s of brick.studs) this._refreshStud(s, brick);
    const plate = this._plateStuds;
    if (plate) {
      const size = this._plateSize;
      plate.count = size * size;
      const all = [];
      for (let k = 0; k < size * size; k++) all.push(k);
      this._coverPlate(all, false);
      for (const brick of this._bricks) if (brick.landed && brick.plate.length) this._coverPlate(brick.plate, true);
    }
  }

  _flush(shadows = true) {
    if (!this._dirty.size) return;
    for (const mesh of this._dirty) mesh.instanceMatrix.needsUpdate = true;
    this._dirty.clear();
    if (shadows) this._stage.invalidateShadows();
  }

  _placeBrick(brick, p, tearing) {
    const { body } = brick;
    if (p <= 0) {
      body.b.mesh.setMatrixAt(body.i, HIDDEN);
      for (const s of brick.studs) s.b.mesh.setMatrixAt(s.i, HIDDEN);
    } else {
      const e = easeOutCubic(p);
      // A tiny squash as it snaps onto the studs below.
      const squash = !tearing && p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.06 : 0;
      const sx = 1 + squash * 0.5, sy = 1 - squash;
      const y = brick.y + (1 - e) * DROP_HEIGHT;
      brick.sx = sx; brick.sy = sy; brick.py = y;
      _m.makeScale(sx, sy, sx).setPosition(brick.x, y, brick.z);
      if (brick.turn) _m.multiply(brick.turn);
      body.b.mesh.setMatrixAt(body.i, _m);
      for (const s of brick.studs) this._refreshStud(s, brick);
    }
    this._dirty.add(body.b.mesh);
  }

  /** A stud follows its brick, and disappears while the brick above it is down. */
  _refreshStud(s, owner = s.owner) {
    s.owner = owner;
    const mesh = s.b.mesh;
    this._dirty.add(mesh);
    if (!owner || owner.p <= 0 || (s.coveredBy >= 0 && this._bricks[s.coveredBy].landed)) {
      mesh.setMatrixAt(s.i, HIDDEN);
      return;
    }
    this._writeStud(mesh, s.i, s, owner);
  }

  _writeStud(mesh, slot, s, owner) {
    const { sx, sy } = owner;
    mesh.setMatrixAt(slot, _m.makeScale(sx, sy, sx).setPosition(owner.x + s.lx * sx, owner.py + s.ly * sy, owner.z + s.lz * sx));
  }

  _coverPlate(cells, covered) {
    const studs = this._plateStuds, size = this._plateSize, half = size / 2;
    for (const k of cells) {
      if (covered) studs.setMatrixAt(k, HIDDEN);
      else studs.setMatrixAt(k, _m.makeTranslation(Math.floor(k / size) + 0.5 - half, -0.002, (k % size) + 0.5 - half));
    }
    this._dirty.add(studs);
  }

  _orbitCamera(dt) {
    const stage = this._stage;
    const cam = stage.camera, target = stage.target;
    const angle = THREE.MathUtils.degToRad(this._orbit) * (dt / 1000);
    _offset.copy(cam.position).sub(target).applyAxisAngle(_up, angle);
    cam.position.copy(target).add(_offset);
    cam.lookAt(target);
  }
}

if (!customElements.get('brick-hero')) customElements.define('brick-hero', BrickHero);
