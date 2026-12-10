import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GRID_SIZE, PLATE_HEIGHT, BASEPLATE_COLOR } from './constants.js';
import { getStudGeometry } from './geometry.js';
import { makePlasticMaterial } from './materials.js';

const ROOM_COLOR = '#efefec';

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

function makeBaseplate(quality) {
  const group = new THREE.Group();
  group.name = 'baseplate';
  const mat = makePlasticMaterial(BASEPLATE_COLOR);
  mat.roughness = 0.42;
  mat.clearcoat = 0.5;

  const thickness = PLATE_HEIGHT * 0.8;
  const body = new THREE.Mesh(new RoundedBoxGeometry(GRID_SIZE, thickness, GRID_SIZE, 3, 0.05), mat);
  body.position.y = -thickness / 2;
  body.receiveShadow = true;
  body.castShadow = quality !== 'low';
  group.add(body);

  const count = GRID_SIZE * GRID_SIZE;
  const studs = new THREE.InstancedMesh(getStudGeometry(), mat, count);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let z = 0; z < GRID_SIZE; z++) {
      m.makeTranslation(x + 0.5 - GRID_SIZE / 2, -0.002, z + 0.5 - GRID_SIZE / 2);
      studs.setMatrixAt(i++, m);
    }
  }
  studs.castShadow = quality !== 'low';
  studs.receiveShadow = true;
  group.add(studs);
  group.userData.pickables = [body, studs];
  return group;
}

/**
 * Renderer + scene + studio lighting + baseplate + camera, shared by the
 * builder and (later) the hero player.
 */
export class Stage {
  constructor(container, { quality = 'auto', transparent = false, controls = true } = {}) {
    this.container = container;
    if (quality === 'auto') {
      const small = Math.min(window.innerWidth, window.innerHeight) < 700;
      const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
      quality = small || lowMem ? 'medium' : 'high';
    }
    this.quality = quality;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: transparent, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : 1.5));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = quality !== 'low';
    renderer.shadowMap.type = THREE.PCFShadowMap;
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
    s.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
    s.camera.left = s.camera.bottom = -15;
    s.camera.right = s.camera.top = 15;
    s.camera.near = 5;
    s.camera.far = 60;
    s.radius = quality === 'high' ? 7 : 4;
    s.blurSamples = 16;
    s.bias = -0.0005;
    s.normalBias = 0.02;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d5cc, 0.25));

    // Infinite white floor that melts into the background.
    if (!transparent) {
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(400, 64),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -PLATE_HEIGHT * 0.8;
      floor.receiveShadow = true;
      scene.add(floor);
    }

    this.baseplate = makeBaseplate(quality);
    scene.add(this.baseplate);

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

    this._onFrame = new Set();
    this._resize = this._resize.bind(this);
    this._ro = new ResizeObserver(this._resize);
    this._ro.observe(container);
    this._resize();
    renderer.setAnimationLoop((t) => {
      for (const fn of this._onFrame) fn(t);
      this.controls?.update();
      renderer.render(scene, this.camera);
    });
  }

  /** Reserve screen space (px) taken by overlay UI so the plate centers in what's left. */
  setInsets({ left = 0, bottom = 0 } = {}) {
    this.insets = { left, bottom };
    this._resize();
  }

  onFrame(fn) { this._onFrame.add(fn); return () => this._onFrame.delete(fn); }

  /** Keep the whole baseplate in view on any aspect ratio (portrait phones too). */
  _resize() {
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
    if (!this._fitted) {
      this._fitted = true;
      // Fit the plate horizontally as well as vertically.
      const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * aspect);
      const dist = THREE.MathUtils.clamp(15.5 / Math.tan(hHalf), 38, 120);
      const dir = new THREE.Vector3(0.55, 0.62, 0.65).normalize();
      this.camera.position.copy(this.target).addScaledVector(dir, dist);
      this.camera.lookAt(this.target);
      if (this.controls) this.controls.maxDistance = dist * 1.6;
      if (this.scene.fog) { this.scene.fog.near = dist * 1.4; this.scene.fog.far = dist * 3.5; }
    }
  }

  dispose() {
    this._ro.disconnect();
    this.renderer.setAnimationLoop(null);
    this.controls?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
