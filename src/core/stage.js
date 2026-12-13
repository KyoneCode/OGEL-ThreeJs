import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GRID_SIZE, PLATE_HEIGHT, BASEPLATE_COLOR } from './constants.js';
import { getStudGeometry } from './geometry.js';
import { makePlasticMaterial, fakeShadowUniforms } from './materials.js';

const ROOM_COLOR = '#efefec';

/**
 * Per-tier render settings. high = desktop look; medium = phones / small screens; low = weak
 * devices (no shadows, no MSAA). A frame-rate cap is a separate option (maxFps / setMaxFps). The auto tier also adapts at runtime (see _govern).
 */
export const TIERS = {
  high:   { dpr: 2,    minDpr: 1,    antialias: true,  shadows: true,  shadowSize: 2048, shadowRadius: 7, studSegments: 20, plateStudSegments: 16, studBevel: 3, bevel: 3, lite: false, studShadows: true },
  medium: { dpr: 1.5,  minDpr: 0.85, antialias: true,  shadows: true,  shadowSize: 1024, shadowRadius: 3, studSegments: 12, plateStudSegments: 10, studBevel: 2, bevel: 2, lite: true,  studShadows: false },
  low:    { dpr: 1,    minDpr: 0.75, antialias: false, shadows: false, shadowSize: 512,  shadowRadius: 2, studSegments: 8,  plateStudSegments: 6,  studBevel: 1, bevel: 1, lite: true,  studShadows: false },
};

/** The choices offered to people, in order (labels are the UI's business). */
export const QUALITY_OPTIONS = ['auto', 'low', 'medium', 'high'];

/** Best guess of what this device can handle, from cheap signals (no GPU probing). */
export function detectQuality() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const mem = nav.deviceMemory || 0;          // Chromium only, rounded, capped at 8
  const cores = nav.hardwareConcurrency || 0;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const saveData = nav.connection?.saveData === true;
  if (saveData || (mem && mem <= 2) || (coarse && cores && cores <= 4)) return 'low';
  if (coarse || small || (mem && mem <= 4)) return 'medium';
  return 'high';
}

/**
 * Builds the soft white "photo studio" environment used for reflections:
 * a grey room with one big, bright softbox on the ceiling.
 */
function makeEnvironment(renderer) {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(40, 24, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.55, 0.54), side: THREE.BackSide }),
  );
  room.position.y = 10;
  env.add(room);

  const panel = (w, h, intensity, pos, rotX = 0, rotY = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(intensity), side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.rotation.set(rotX, rotY, 0);
    env.add(m);
  };
  panel(18, 18, 7, [0, 21.5, 0], Math.PI / 2);          // big overhead softbox
  panel(10, 6, 1.6, [-19.5, 10, 0], 0, Math.PI / 2);     // gentle side fills
  panel(10, 6, 1.2, [19.5, 10, 4], 0, -Math.PI / 2);
  panel(14, 5, 1.0, [0, 9, -19.5]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  env.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

function makeBaseplate(size, quality) {
  const tier = TIERS[quality];
  const group = new THREE.Group();
  group.name = 'baseplate';
  const mat = makePlasticMaterial(BASEPLATE_COLOR, tier.lite);
  mat.roughness = 0.42;
  if (!tier.lite) mat.clearcoat = 0.5;

  const thickness = PLATE_HEIGHT * 0.8;
  const body = new THREE.Mesh(new RoundedBoxGeometry(size, thickness, size, tier.bevel, 0.05), mat);
  body.position.y = -thickness / 2;
  body.receiveShadow = true;
  body.castShadow = quality !== 'low';
  group.add(body);

  // Studs are one instanced mesh; big plates get simpler studs to keep the triangle count sane.
  const base = tier.plateStudSegments;
  const segments = size <= 48 ? base : size <= 128 ? Math.max(6, Math.round(base * 0.6)) : 6;
  const studs = new THREE.InstancedMesh(getStudGeometry(segments, tier.studBevel), mat, size * size);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      m.makeTranslation(x + 0.5 - size / 2, -0.002, z + 0.5 - size / 2);
      studs.setMatrixAt(i++, m);
    }
  }
  studs.castShadow = tier.studShadows && size <= 64;
  studs.receiveShadow = true;
  group.add(studs);
  // Only the flat body is ray-tested: testing thousands of stud instances on every pointer move is slow.
  group.userData.pickables = [body];
  group.userData.body = body;
  group.userData.studs = studs;
  group.userData.size = size;
  return group;
}

const _dir = new THREE.Vector3();

/*
 * Fake shadows, used whenever real shadow mapping is off (the Performance tier, or auto after it
 * dropped shadows). The build is treated as a height field: for every spot on the plate we
 * precompute, on the CPU, how high a point there can be and still have bricks between it and the
 * sun. That small texture is computed only when bricks land or change, and the plastic shader
 * darkens the sun's light for anything below it (see materials.js). No shadow pass, no PCF.
 * A static soft patch under the baseplate grounds it on the floor.
 */
const SUN = { x: -6, y: 30, z: -8 };               // direction toward the sun (matches the key light)
const SUN_RISE = SUN.y / Math.hypot(SUN.x, SUN.z);  // height gained per stud walked toward the sun

function makeSoftRect(px = 64, pad = 0.18) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const p = px * pad;
  g.filter = `blur(${p * 0.45}px)`;
  g.fillStyle = '#000';
  g.fillRect(p, p, px - 2 * p, px - 2 * p);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}


/**
 * Renderer + scene + studio lighting + baseplate + camera, shared by the
 * builder and (later) the hero player.
 */
export class Stage {
  /**
   * quality: auto | high | medium | low. auto picks a tier from the device and then adapts
   * resolution (and, as a last resort, shadows) to the measured frame rate.
   * manualShadows: the caller redraws the shadow map with invalidateShadows() only when something
   * moved (the light never moves, so an orbiting camera doesn't need new shadows).
   */
  constructor(container, { quality = 'auto', transparent = false, controls = true, size = GRID_SIZE, manualShadows = false, maxFps = 0, onDemand = false } = {}) {
    this.container = container;
    // onDemand: draw a frame only after requestRender() (or while the camera glides); an idle
    // page then costs no GPU time at all. Whoever changes the scene must call requestRender().
    this.onDemand = onDemand;
    this._needsRender = true;
    if (!QUALITY_OPTIONS.includes(quality)) quality = 'auto';
    this.qualitySetting = quality;
    this.adaptive = quality === 'auto';
    if (!TIERS[quality]) quality = detectQuality();
    this.quality = quality;
    const tier = this.tier = TIERS[quality];

    // MSAA can only be chosen when the WebGL context is made, so it follows the first tier.
    const renderer = new THREE.WebGLRenderer({ antialias: tier.antialias, alpha: transparent, powerPreference: 'high-performance' });
    this.maxDpr = Math.min(window.devicePixelRatio || 1, tier.dpr);
    this.minDpr = Math.min(this.maxDpr, tier.minDpr);
    renderer.setPixelRatio(this.maxDpr);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = tier.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = !manualShadows;
    renderer.shadowMap.needsUpdate = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.environment = makeEnvironment(renderer);
    scene.environmentIntensity = 0.45;
    if (!transparent) {
      scene.background = new THREE.Color(ROOM_COLOR);
      scene.fog = new THREE.Fog(ROOM_COLOR, 45, 120);
    }
    this.scene = scene;

    // Soft key light straight from the overhead softbox, only for shadows + a bit of shape.
    const sun = new THREE.DirectionalLight(0xfffaf2, 3.0);
    sun.position.set(-6, 30, -8);
    sun.castShadow = renderer.shadowMap.enabled;
    const s = sun.shadow;
    s.mapSize.setScalar(tier.shadowSize);
    this.sun = sun;
    s.radius = tier.shadowRadius;
    s.blurSamples = 16;
    s.bias = -0.0005;
    s.normalBias = 0.02;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d5cc, 0.25));

    // Transparent pages still get a soft contact shadow under the build.
    if (transparent) {
      const catcher = new THREE.Mesh(new THREE.CircleGeometry(400, 48), new THREE.ShadowMaterial({ opacity: 0.16 }));
      catcher.rotation.x = -Math.PI / 2;
      catcher.position.y = -PLATE_HEIGHT * 0.8;
      catcher.receiveShadow = true;
      scene.add(catcher);
      this.floor = catcher;
    }

    // Infinite white floor that melts into the background.
    if (!transparent) {
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(400, 48),
        // Lambert: a near-matte floor that covers most of the screen doesn't need full PBR.
        new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -PLATE_HEIGHT * 0.8;
      floor.receiveShadow = true;
      scene.add(floor);
      this.floor = floor;
    }


    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
    this.camera.position.set(24, 22, 28);
    this.target = new THREE.Vector3(0, 1, 0);
    this.camera.lookAt(this.target);

    if (controls) {
      const c = new OrbitControls(this.camera, renderer.domElement);
      c.target.copy(this.target);
      c.enableDamping = true;
      c.dampingFactor = 0.08;
      c.maxPolarAngle = Math.PI * 0.47;
      c.minDistance = 8;
      c.maxDistance = 90;
      c.screenSpacePanning = false;
      this.controls = c;
    }

    this.setGridSize(size);

    this._onFrame = new Set();
    this._onQuality = new Set();
    this._resize = this._resize.bind(this);
    this._ro = new ResizeObserver(this._resize);
    this._ro.observe(container);
    this._resize();
    this.setMaxFps(maxFps);
    this._lastRender = -Infinity;
    this._loop = (t) => {
      if (this._minFrameMs && t - this._lastRender < this._minFrameMs) return; // fps cap
      for (const fn of this._onFrame) fn(t);
      if (this.controls?.update()) this._needsRender = true; // camera still moving (drag or damping)
      this._updateFakeShadow(t);
      if (this.onDemand && !this._needsRender) {
        if (this._gov) this._gov.last = -Infinity; // a pause, not a slow frame
        return;
      }
      this._needsRender = false;
      this._govern(t);
      this._lastRender = t;
      renderer.render(scene, this.camera);
      if (this._stopAfterFrame) { this._stopAfterFrame = false; this.setActive(false); }
    };
    this.setActive(true);
  }

  /** Start / stop rendering (e.g. while scrolled out of view). */
  setActive(on) {
    if (on && this.idle) on = false; // nothing would change on screen
    this.active = !!on;
    this._lastRender = -Infinity;
    this._gov = null; // frame timings across a pause are meaningless
    this.renderer.setAnimationLoop(this.active ? this._loop : null);
  }

  /**
   * Nothing on screen will change (finished build, still camera): render one last frame, then
   * stop the loop until setIdle(false). Saves the battery of a phone sitting on a page.
   */
  setIdle(on) {
    on = !!on;
    if (on === !!this.idle) return;
    this.idle = on;
    if (on) this._stopAfterFrame = true;
    else this.setActive(true);
  }

  /**
   * Switch graphics quality live: auto | low | medium | high. Resolution, shadows, frame cap and
   * the baseplate follow at once; listeners added with onQualityChange rebuild their own meshes
   * (brick detail and materials). Antialiasing stays as the page started.
   */
  setQuality(quality) {
    if (!QUALITY_OPTIONS.includes(quality)) quality = 'auto';
    const tierName = TIERS[quality] ? quality : detectQuality();
    this.qualitySetting = quality;
    this.adaptive = quality === 'auto';
    const changed = tierName !== this.quality;
    const tier = this.tier = TIERS[tierName];
    this.quality = tierName;
    const r = this.renderer;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, tier.dpr);
    this.minDpr = Math.min(this.maxDpr, tier.minDpr);
    r.setPixelRatio(this.maxDpr);
    this._gov = null;
    this._slowAt = undefined;
    const s = this.sun.shadow;
    if (s.mapSize.x !== tier.shadowSize) { s.mapSize.setScalar(tier.shadowSize); s.map?.dispose(); s.map = null; }
    s.radius = tier.shadowRadius;
    if (r.shadowMap.enabled !== tier.shadows) {
      r.shadowMap.enabled = tier.shadows;
      this.sun.castShadow = tier.shadows;
      this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    }
    if (changed) {
      this.setGridSize(this.size); // rebuilds the baseplate at the new detail (and the fake shadow)
      for (const fn of this._onQuality) fn(tierName);
    }
    this.invalidateShadows();
    this._resize();
    if (this.idle) { this.idle = false; this.setActive(true); this._stopAfterFrame = true; this.idle = true; }
  }

  /**
   * Cap the frame rate (e.g. 30 to keep a phone cool and save battery); 0 = no cap (the display's
   * own rate). Independent of the quality tier.
   */
  setMaxFps(fps) {
    fps = Number(fps) || 0;
    this.maxFps = fps > 0 ? Math.max(1, fps) : 0;
    this._minFrameMs = this.maxFps ? 1000 / this.maxFps - 2 : 0;
    this._gov = null;
    this._needsRender = true;
  }

  /** Called with the new tier name after setQuality changes it. Returns an unsubscribe function. */
  onQualityChange(fn) { this._onQuality.add(fn); return () => this._onQuality.delete(fn); }

  /**
   * Where fake shadows come from: fn() returns the bricks that should cast one, as
   * { x, z, w, d, top } in plate studs (x, z from the plate's corner) and world units (top).
   * Call invalidateFakeShadow() when that list changes.
   */
  setFakeShadowSource(fn) { this._fakeSource = fn; this.invalidateFakeShadow(); }

  invalidateFakeShadow() { this._fakeDirty = true; }

  /** Size the fake-shadow height map and the floor patch for the current plate. */
  _layoutFakeShadow() {
    const size = this.size;
    if (!this._fake) {
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: makeSoftRect(), transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false, fog: false }),
      );
      plate.rotation.x = -Math.PI / 2;
      this.scene.add(plate);
      this._fake = { plate, tex: null };
    }
    const f = this._fake;
    f.res = size <= 64 ? 2 : 1;                       // texels per stud
    f.n = Math.min(1024, size * f.res);
    f.res = f.n / size;
    f.tex?.dispose();
    f.data = new Uint16Array(f.n * f.n);
    f.tex = new THREE.DataTexture(f.data, f.n, f.n, THREE.RedFormat, THREE.HalfFloatType);
    f.tex.magFilter = f.tex.minFilter = THREE.LinearFilter;
    f.tex.needsUpdate = true;
    f.xform = new THREE.Vector4(-size / 2, -size / 2, 1 / size, 1 / size);
    f.plate.scale.set(size * 1.22 + 2, size * 1.22 + 2, 1);
    f.plate.position.set(size * 0.04, -PLATE_HEIGHT * 0.8 + 0.004, size * 0.06);
    this._fakeDirty = true;
  }

  /** Recompute the height map when the bricks changed (at most ~8 times a second). */
  _updateFakeShadow(t) {
    const f = this._fake;
    if (!f) return;
    const on = !this.renderer.shadowMap.enabled && this.baseplate.visible;
    f.plate.visible = on;
    fakeShadowUniforms.fsOn.value = on ? 1 : 0;
    fakeShadowUniforms.fsMap.value = f.tex;
    fakeShadowUniforms.fsXform.value = f.xform;
    if (!on || !this._fakeDirty) return;
    if (t - (f.at ?? -1e9) < 120) { this._needsRender = true; return; } // throttled: come back next frame
    this._fakeDirty = false;
    f.at = t;
    const { n, res } = f;
    const size = this.size;
    // Column heights (world units) on the texel grid.
    const H = f.heights?.length === n * n ? f.heights.fill(0) : (f.heights = new Float32Array(n * n));
    for (const b of this._fakeSource?.() || []) {
      const x0 = Math.max(0, Math.floor(b.x * res)), x1 = Math.min(n, Math.ceil((b.x + b.w) * res));
      const z0 = Math.max(0, Math.floor(b.z * res)), z1 = Math.min(n, Math.ceil((b.z + b.d) * res));
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (H[z * n + x] < b.top) H[z * n + x] = b.top;
    }
    let maxH = 0;
    for (let i = 0; i < H.length; i++) if (H[i] > maxH) maxH = H[i];
    // Shadow ceiling: walk toward the sun; a column of height h at distance d shades everything below h - d * rise.
    const len = Math.hypot(SUN.x, SUN.z), dx = (SUN.x / len) * res, dz = (SUN.z / len) * res;
    const step = 0.5 / res, maxD = maxH / SUN_RISE;
    const out = f.data;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        let ceil = 0;
        if (maxH > 0) {
          for (let d = step; d <= maxD; d += step) {
            const sx = Math.floor(x + 0.5 + dx * d), sz = Math.floor(z + 0.5 + dz * d);
            if (sx < 0 || sz < 0 || sx >= n || sz >= n) break;
            const c = H[sz * n + sx] - d * SUN_RISE;
            if (c > ceil) ceil = c;
          }
        }
        out[z * n + x] = THREE.DataUtils.toHalfFloat(ceil);
      }
    }
    f.tex.needsUpdate = true;
  }

  /** Redraw the shadow map on the next frame (with manualShadows). */
  invalidateShadows() { this.renderer.shadowMap.needsUpdate = true; this._needsRender = true; }

  /** Draw the next frame (with onDemand; harmless otherwise). */
  requestRender() { this._needsRender = true; }

  /**
   * Adaptive quality (auto tier only): every ~1.5 s look at the average frame time. Too slow:
   * lower the resolution in steps, and once at the floor drop shadows. Plenty of headroom: step
   * the resolution back up (never above the tier's cap). The thresholds have a wide gap so it
   * settles instead of see-sawing.
   */
  _govern(t) {
    if (!this.adaptive) return;
    const g = this._gov || (this._gov = { start: t, last: t, frames: 0, sum: 0 });
    const dt = t - g.last;
    g.last = t;
    if (dt <= 0 || dt > 250) return; // first frame, or a hitch from a tab switch
    g.frames++;
    g.sum += dt;
    if (t - g.start < 1500 || g.frames < 20) return;
    const avg = g.sum / g.frames;
    this._gov = { start: t, last: t, frames: 0, sum: 0 };
    this.fps = Math.round(1000 / avg);
    const r = this.renderer, dpr = r.getPixelRatio();
    const cap = this.maxFps || 60;
    const target = 1000 / (cap * 0.8);                          // well under the cap (48 fps at 60)
    const roomy = this.maxFps ? 1000 / (cap * 0.95) : 1000 / 58; // only grow back when solidly at the cap
    if (avg > target) {
      if (dpr > this.minDpr + 0.01) {
        r.setPixelRatio(Math.max(this.minDpr, dpr * 0.8));
        this._resize();
      } else if (r.shadowMap.enabled) {
        r.shadowMap.enabled = false; // last resort: one shader recompile, then much cheaper frames
        this.sun.castShadow = false;
        this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      }
      this._slowAt = t;
    } else if (avg < roomy && dpr < this.maxDpr - 0.01 && t - (this._slowAt ?? -Infinity) > 6000) {
      r.setPixelRatio(Math.min(this.maxDpr, dpr * 1.15));
      this._resize();
    }
  }

  /**
   * Frame the camera on a sphere (center, radius) instead of the whole plate, from a viewing
   * direction (azimuth / elevation in degrees). Re-fits on resize.
   */
  frameSphere(center, radius, { azimuth = 40, elevation = 32, padding = 1.15 } = {}) {
    this._frame = { center: center.clone(), radius, azimuth, elevation, padding };
    this._fitted = false;
    this._resize();
  }

  /** Reserve screen space (px) taken by overlay UI so the plate centers in what's left. */
  setInsets({ left = 0, bottom = 0 } = {}) {
    this.insets = { left, bottom };
    this._resize();
  }

  /** Rebuild the baseplate as size x size studs and refit camera, shadows and fog to it. */
  setGridSize(size) {
    if (this.baseplate) {
      this.scene.remove(this.baseplate);
      // Free the old plate's own geometry, instance buffer and material. The stud shape is a shared
      // cached geometry (reused by the next plate), so it is left alone.
      const { body, studs } = this.baseplate.userData;
      body.geometry.dispose();
      body.material.dispose();
      studs.dispose();
    }
    this.size = size;
    this.baseplate = makeBaseplate(size, this.quality);
    this.scene.add(this.baseplate);
    this._layoutFakeShadow();
    this.invalidateShadows();
    // Shadow camera covers the plate (sharpness drops on huge plates: the map size is fixed).
    const sc = this.sun.shadow.camera;
    const half = size / 2 + 6;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.near = 1;
    sc.far = 60 + size;
    this.sun.position.set(-6, 30 + size * 0.25, -8);
    sc.updateProjectionMatrix();
    if (this.floor) this.floor.scale.setScalar(Math.max(1, size / 100));
    this._fitted = false;
    this._resize?.();
  }

  onFrame(fn) { this._onFrame.add(fn); return () => this._onFrame.delete(fn); }

  /** Keep the whole baseplate in view on any aspect ratio (portrait phones too). */
  _resize() {
    this._needsRender = true;
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    const aspect = w / h;
    this.camera.aspect = aspect;
    const { left = 0, bottom = 0 } = this.insets || {};
    if (left || bottom) this.camera.setViewOffset(w, h, -left / 2, bottom / 2, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (this._frame) {
      // Framed mode refits the distance on every resize (phone rotation, URL bar), keeping the
      // current viewing direction once the camera has been placed the first time.
      const { center, radius, azimuth, elevation, padding } = this._frame;
      const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * aspect);
      const dist = (radius * padding) / Math.sin(Math.min(vHalf, hHalf));
      const dir = _dir;
      if (this._fitted) dir.subVectors(this.camera.position, this.target).normalize();
      else {
        const az = THREE.MathUtils.degToRad(azimuth), el = THREE.MathUtils.degToRad(elevation);
        dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      }
      this._fitted = true;
      this.target.copy(center);
      this.camera.position.copy(center).addScaledVector(dir, dist);
      this.camera.lookAt(this.target);
      this.camera.far = Math.max(400, dist * 6);
      this.camera.updateProjectionMatrix();
      if (this.controls) {
        this.controls.target.copy(center);
        this.controls.minDistance = Math.min(8, dist * 0.4);
        this.controls.maxDistance = dist * 2;
      }
      if (this.scene.fog) { this.scene.fog.near = dist * 1.5; this.scene.fog.far = dist * 4; }
    }
    if (!this._fitted) {
      this._fitted = true;
      // Fit the plate horizontally as well as vertically.
      const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * aspect);
      const k = (this.size || GRID_SIZE) / GRID_SIZE; // everything scales with the plate
      const dist = THREE.MathUtils.clamp(15.5 / Math.tan(hHalf), 38, 120) * k;
      const dir = new THREE.Vector3(0.55, 0.62, 0.65).normalize();
      this.camera.position.copy(this.target).addScaledVector(dir, dist);
      this.camera.lookAt(this.target);
      if (this.controls) { this.controls.maxDistance = dist * 1.6; this.camera.far = Math.max(400, dist * 6); this.camera.updateProjectionMatrix(); }
      if (this.scene.fog) { this.scene.fog.near = dist * 1.4; this.scene.fog.far = dist * 3.5; }
    }
  }

  /**
   * Free everything this stage created on the GPU. (Brick geometries and color materials are a
   * small shared cache, bounded by the catalog, so they stay for the next stage on the page.)
   */
  dispose() {
    this._ro.disconnect();
    this.renderer.setAnimationLoop(null);
    this._onFrame.clear();
    this.controls?.dispose();
    const { body, studs } = this.baseplate.userData;
    body.geometry.dispose();
    body.material.dispose();
    studs.dispose();
    this.scene.environment?.dispose();
    this.sun.shadow.dispose();
    if (this.floor) { this.floor.geometry.dispose(); this.floor.material.dispose(); }
    if (this._fake) {
      const m = this._fake.plate;
      m.geometry.dispose(); m.material.alphaMap.dispose(); m.material.dispose();
      this._fake.tex?.dispose();
      if (fakeShadowUniforms.fsMap.value === this._fake.tex) { fakeShadowUniforms.fsMap.value = null; fakeShadowUniforms.fsOn.value = 0; }
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // hand the WebGL context back now (browsers cap live contexts)
    this.renderer.domElement.remove();
  }
}
