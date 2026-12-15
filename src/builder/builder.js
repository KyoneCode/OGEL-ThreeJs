import * as THREE from 'three';
import { GRID_SIZE, PLATE_HEIGHT, MAX_LEVEL, BRICK_TYPES, COLORS, footprint, canStackOn, partShadowBoxes } from '../core/constants.js';
import { getPartGeometry } from '../core/geometry.js';
import { getColorMaterial } from '../core/materials.js';
import { normalizeBuild, LIMITS } from '../core/seed.js';
import { QUALITY_OPTIONS } from '../core/stage.js';
import { sound } from './sound.js';

/*
 * Pointer hit-testing uses each brick's box instead of its full rounded, studded mesh (thousands
 * of triangles per brick). The box is the brick body without studs, so a ray over a stud lands on
 * the top face right below it: same cell, same placement, a fraction of the cost.
 */
const _hitInv = new THREE.Matrix4();
const _hitRay = new THREE.Ray();
const _hitPoint = new THREE.Vector3();
function boxRaycast(raycaster, intersects) {
  const box = this.userData.hitBox;
  _hitInv.copy(this.matrixWorld).invert();
  _hitRay.copy(raycaster.ray).applyMatrix4(_hitInv);
  const local = _hitRay.intersectBox(box, _hitPoint);
  if (!local) return;
  // Which face was hit (local space): the axis where the point sits on the box's min or max.
  const normal = new THREE.Vector3();
  const eps = 1e-4;
  if (Math.abs(local.y - box.max.y) < eps) normal.set(0, 1, 0);
  else if (Math.abs(local.y - box.min.y) < eps) normal.set(0, -1, 0);
  else if (Math.abs(local.x - box.min.x) < eps) normal.set(-1, 0, 0);
  else if (Math.abs(local.x - box.max.x) < eps) normal.set(1, 0, 0);
  else if (Math.abs(local.z - box.min.z) < eps) normal.set(0, 0, -1);
  else normal.set(0, 0, 1);
  const point = local.clone().applyMatrix4(this.matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(point);
  if (distance < raycaster.near || distance > raycaster.far) return;
  intersects.push({ distance, point, object: this, face: { normal } });
}

const CLICK_SLOP = 6;                      // px a pointer may move and still count as a tap
const STORAGE_KEY = 'brick-builder:autosave';
const HISTORY_BYTES = 20 * 1024 * 1024;   // undo history memory budget (~20 MB of snapshots)
const PREFS_KEY = 'brick-builder:prefs';
const MIN_SIZE = 4;                        // smallest baseplate allowed
const FLOAT_HEIGHT = 0.45;                 // how high a selected brick hovers (world units)
const HOLD_MS = 450;                       // press and hold this long on a brick to select it

/**
 * Control schemes:
 *  - 'alpha': pick a brick in the palette, then click the plate (or a brick, to stack on it) to
 *             place it, or drag it in. Press and hold a placed brick to select it, then drag to move.
 *  - 'beta':  bricks only come in by dragging them from the palette. Press and hold a placed
 *             brick to select it (a quick tap on a brick does nothing, so nothing moves by accident).
 * A selected brick lifts and floats with everything stacked on it: Rotate / Delete / colors edit
 * it, and only a selected brick can be dragged (the stack comes along). Tap it again, or empty
 * space, to put it down.
 */
export const CONTROL_MODES = ['alpha', 'beta'];

/** Per mode: must a brick be selected before it can be dragged? */
const SELECT_TO_MOVE = { alpha: true, beta: true };

/** Rotate items a quarter turn around the root, keeping the root's offset at 0. */
function rotateItems(items) {
  const turned = items.map((it) => {
    const f = footprint(BRICK_TYPES[it.t], it.r);
    // (x, z) -> (-z, x): the rectangle [dx, dx+w] x [dz, dz+d] maps to [-(dz+d), -dz] x [dx, dx+w].
    return { ...it, r: (it.r + 1) & 3, dx: -(it.dz + f.d), dz: it.dx };
  });
  const ox = turned[0].dx, oz = turned[0].dz;
  for (const it of turned) { it.dx -= ox; it.dz -= oz; }
  return turned;
}

/**
 * The editor: owns the list of placed bricks and all pointer/keyboard interaction.
 * A brick is plain data: { t: typeIndex, c: colorIndex, x, z, y, r }
 *   x, z = grid cell of its min corner (0..size-1), y = level in plate units, r = quarter turns.
 * The array order is the build order (used later by the hero animation).
 *
 * Moving and previewing work on "items": the first item is the root (the brick that was grabbed),
 * the rest are offsets from it { t, c, r, dx, dy, dz, original? } in grid cells / plate levels.
 */
export class Builder extends EventTarget {
  constructor(stage) {
    super();
    this.stage = stage;
    this.bricks = [];
    this.size = stage.size ?? GRID_SIZE;      // baseplate is size x size studs
    this.selected = { t: 4, c: 4, r: 0 };   // palette selection: 2x4 red
    this.tool = 'build';                     // 'build' | 'delete'
    this.controlMode = 'beta';               // default for new visitors; 'alpha' only if they pick it
    this.modeChosen = false;                 // true once the person picks a mode in Settings
    this.cameraMode = false;                 // when on, pointer drags only move the camera
    this.showOutline = true;                 // blue outline around the selected brick + its stack
    this.picked = null;                      // the selected (floating) brick
    this.pickedGroup = [];                   // picked brick + everything stacked on it
    this.history = [];
    this._historyBytes = 0;
    this.future = [];

    this.group = new THREE.Group();
    this.group.name = 'bricks';
    stage.scene.add(this.group);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Ghost preview: translucent bricks (one for a new brick, several when moving a stack).
    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    stage.scene.add(this.ghost);
    this._ghostMats = new Map();
    this._ghostKey = '';
    this.ghostPlacement = null;

    // Delete highlight
    this.hoverBox = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.hoverBox.visible = false;
    stage.scene.add(this.hoverBox);

    // Selection outlines : solid for the selected brick, faint for bricks riding on it.
    this.outlineMat = new THREE.LineBasicMaterial({ color: 0x2f7bff, transparent: true, opacity: 0.9, depthTest: false });
    this.outlineMatFaint = new THREE.LineBasicMaterial({ color: 0x2f7bff, transparent: true, opacity: 0.35, depthTest: false });

    this.drag = null;          // active gesture
    this.hovered = null;       // brick under pointer
    this.lastPointer = null;   // {x, y} client coords
    this.trashEl = null;       // element that deletes bricks dropped on it (set by UI)

    this.quality = 'auto';
    this.maxFps = 0;
    this._loadPrefs();
    if (this.quality !== stage.qualitySetting) stage.setQuality(this.quality);
    stage.setMaxFps(this.maxFps);
    stage.onQualityChange(() => this._refreshDetail());
    // Fake shadows (Performance quality) are repainted whenever the build changes.
    stage.setFakeShadowSource(() => this.bricks.flatMap((b) => partShadowBoxes(BRICK_TYPES[b.t], b.r, b.x, b.z, b.y)));
    this.addEventListener('change', () => stage.invalidateFakeShadow());
    this._bind();
    this._load();
    stage.onFrame(() => this._animate());
  }

  /* ------------------------------------------------------------ data API */

  getBricks() { return this.bricks.map(({ t, c, x, z, y, r }) => ({ t, c, x, z, y, r })); }

  /** The whole build as plain data: { size, bricks } (what seeds and JSON files hold). */
  getBuild() { return { size: this.size, bricks: this.getBricks() }; }

  /**
   * Replace the build with one from a seed or JSON file. Undoable when the plate size is the same;
   * a different plate size resets history (old steps refer to the old grid).
   */
  loadBuild(build) {
    const { size, bricks } = normalizeBuild(build);
    this.unpick(false);
    if (this.drag) this._cancel();
    if (size !== this.size) {
      for (const b of this.bricks) this.group.remove(b.mesh);
      this.bricks = [];
      this.stage.invalidateShadows();
      this.size = size;
      this.stage.setGridSize(size);
      this.history = [];
      this._historyBytes = 0;
      this.future = [];
      this.setBricks(bricks, { record: false });
    } else {
      this.setBricks(bricks);
    }
    this._emit('select');
  }

  setBricks(list, { record = true } = {}) {
    if (record) this._record();
    this.unpick(false);
    for (const b of this.bricks) this.group.remove(b.mesh);
    this.bricks = [];
    this.stage.invalidateShadows(); // Clear, undo/redo, load: the old bricks' shadows must go too
    this.stage.invalidateFakeShadow();
    for (const b of list) this._addBrick({ ...b }, false);
    this._changed();
  }

  clear() { if (this.bricks.length) this.setBricks([]); }

  undo() {
    if (!this.history.length) return;
    this.future.push(JSON.stringify(this.getBricks()));
    const snap = this.history.pop();
    this._historyBytes -= snap.length * 2;
    this.setBricks(JSON.parse(snap), { record: false });
  }

  redo() {
    if (!this.future.length) return;
    const snap = JSON.stringify(this.getBricks());
    this.history.push(snap);
    this._historyBytes = (this._historyBytes ?? 0) + snap.length * 2;
    this.setBricks(JSON.parse(this.future.pop()), { record: false });
  }

  /** Change the palette selection. With a brick selected, a color change recolors it. */
  select(patch) {
    if (this.picked && patch.c !== undefined && patch.c !== this.picked.c) {
      this._record();
      this.picked.c = patch.c;
      this._rebuildMesh(this.picked);
      this._changed();
    }
    Object.assign(this.selected, patch);
    if (this.drag?.kind === 'new') {
      Object.assign(this.drag.brick, patch);
      Object.assign(this.drag.items[0], patch);
    }
    this._refreshGhost();
    this._emit('select');
  }

  setTool(tool) {
    this.tool = tool;
    if (tool === 'delete') this.unpick();
    this.ghost.visible = false;
    this.hoverBox.visible = false;
    this._emit('select');
  }

  setControlMode(mode) {
    if (!CONTROL_MODES.includes(mode)) return;
    this.controlMode = mode;
    this.modeChosen = true;
    this.unpick();
    this.ghost.visible = false;
    this._savePrefs();
    this._emit('select');
  }

  setCameraMode(on) {
    this.cameraMode = !!on;
    if (this.cameraMode) { this.ghost.visible = false; this.hoverBox.visible = false; }
    this.stage.renderer.domElement.style.cursor = this.cameraMode ? 'grab' : '';
    this._savePrefs();
    this._emit('select');
  }

  /** Show or hide the blue outline around a selection (the lift and glow stay either way). */
  setOutline(on) {
    this.showOutline = !!on;
    for (const b of this.pickedGroup) {
      this._clearPickVisuals(b);
      this._applyPickVisuals(b, b === this.picked);
    }
    this._savePrefs();
    this._emit('select');
  }

  rotate() {
    const d = this.drag;
    if (d?.items) {
      d.items = d.items.length > 1 ? rotateItems(d.items) : [{ ...d.items[0], r: (d.items[0].r + 1) & 3 }];
      d.brick.r = d.items[0].r;
    } else if (this.picked) this._rotatePicked();
    else this.selected.r = (this.selected.r + 1) & 3;
    this._refreshGhost();
    this._emit('select');
  }

  /** Delete button: removes the selected brick and its stack, otherwise toggles the delete tool. */
  deleteAction() {
    if (this.picked) {
      const group = this.pickedGroup;
      this.unpick(false);
      this._record();
      for (const b of group) this._removeBrick(b);
      this._changed();
      this._emit('select');
    } else {
      this.setTool(this.tool === 'delete' ? 'build' : 'delete');
    }
  }

  get half() { return this.size / 2; }

  /** Smallest plate the current build fits on. */
  minGridSize() {
    if (!this.bricks.length) return MIN_SIZE;
    const { w, d } = this._bounds();
    return Math.max(MIN_SIZE, w, d);
  }

  _bounds() {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const b of this.bricks) {
      const f = footprint(BRICK_TYPES[b.t], b.r);
      x0 = Math.min(x0, b.x); z0 = Math.min(z0, b.z);
      x1 = Math.max(x1, b.x + f.w); z1 = Math.max(z1, b.z + f.d);
    }
    return { x0, z0, w: x1 - x0, d: z1 - z0 };
  }

  /**
   * Resize the baseplate. The build keeps its place relative to the plate's center, and is nudged
   * inward if it would hang off a smaller plate. Refuses (returns false) if the build can't fit.
   */
  setGridSize(size) {
    size = Math.floor(size);
    if (!(size >= this.minGridSize()) || size > LIMITS.HARD.size || size === this.size) return false;
    this.unpick(false);
    if (this.drag) this._cancel();
    const shift = Math.floor((size - this.size) / 2);
    let dx = shift, dz = shift;
    if (this.bricks.length) {
      const b = this._bounds();
      dx = Math.min(Math.max(shift, -b.x0), size - (b.x0 + b.w));
      dz = Math.min(Math.max(shift, -b.z0), size - (b.z0 + b.d));
    }
    const moved = this.getBricks().map((b) => ({ ...b, x: b.x + dx, z: b.z + dz }));
    this.size = size;
    this.stage.setGridSize(size);
    // Size changes aren't undoable, so clear history that refers to the old grid.
    this.history = [];
    this._historyBytes = 0;
    this.future = [];
    this.setBricks(moved, { record: false });
    this._emit('select');
    return true;
  }

  /* ------------------------------------------------------------ placement logic */

  _overlaps(a, b) {
    const fa = footprint(BRICK_TYPES[a.t], a.r), fb = footprint(BRICK_TYPES[b.t], b.r);
    return a.x < b.x + fb.w && a.x + fa.w > b.x && a.z < b.z + fb.d && a.z + fa.d > b.z;
  }

  /**
   * The brick plus everything resting on it, directly or through other bricks, bottom first.
   * O(n²) over a few hundred bricks: well under a millisecond, and it only runs on select / drag start.
   */
  stackAbove(root) {
    const set = new Set([root]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of this.bricks) {
        if (set.has(c)) continue;
        for (const s of set) {
          if (c.y === s.y + BRICK_TYPES[s.t].h && this._overlaps(c, s)) { set.add(c); grew = true; break; }
        }
      }
    }
    return [root, ...[...set].slice(1).sort((a, b) => a.y - b.y)];
  }

  /**
   * Grid x/z for a group whose root is centered at world point (px, pz), clamped so the whole
   * group stays on the plate; null when the group is bigger than the plate.
   */
  _fitXZ(items, px, pz) {
    const rootF = footprint(BRICK_TYPES[items[0].t], items[0].r);
    let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
    for (const it of items) {
      const f = footprint(BRICK_TYPES[it.t], it.r);
      minX = Math.min(minX, it.dx); maxX = Math.max(maxX, it.dx + f.w);
      minZ = Math.min(minZ, it.dz); maxZ = Math.max(maxZ, it.dz + f.d);
    }
    if (maxX - minX > this.size || maxZ - minZ > this.size) return null;
    return {
      x: THREE.MathUtils.clamp(Math.round(px + this.half - rootF.w / 2), -minX, this.size - maxX),
      z: THREE.MathUtils.clamp(Math.round(pz + this.half - rootF.d / 2), -minZ, this.size - maxZ),
    };
  }

  /**
   * Does any item, with its root at grid (x, y, z), share space with a placed brick (other than
   * those in ignore)? Footprints must overlap and so must the vertical ranges [y, y + h); bricks
   * that only touch faces don't collide. O(items x bricks), no allocations.
   */
  _collides(items, x, y, z, ignore = null) {
    for (const it of items) {
      const t = BRICK_TYPES[it.t], f = footprint(t, it.r);
      const ix = x + it.dx, iy = y + it.dy, iz = z + it.dz;
      for (const b of this.bricks) {
        if (ignore?.has(b)) continue;
        const bt = BRICK_TYPES[b.t], bf = footprint(bt, b.r);
        if (ix < b.x + bf.w && ix + f.w > b.x && iz < b.z + bf.d && iz + f.d > b.z &&
            iy < b.y + bt.h && iy + t.h > b.y) return true;
      }
    }
    return false;
  }

  /** Is the group's top within MAX_LEVEL with its root at level y? */
  _fitsHeight(items, y) {
    for (const it of items) if (y + it.dy + BRICK_TYPES[it.t].h > MAX_LEVEL) return false;
    return true;
  }

  /**
   * Where a group lands when its root is aimed at world point (px, pz) on surface `level` (plate
   * units, from _aim): the root's bottom starts at `level`, then the group settles down (never up)
   * until one of its bricks rests on the plate or on a brick that isn't moving.
   * Returns { x, y, z, valid: true }, or { x, y, z, valid: false, blocked: true } when it collides
   * there or gets too tall (so the ghost can show red), or { valid: false } when the group is
   * bigger than the plate.
   */
  placementAt(items, px, pz, level = 0, ignore = null) {
    const xz = this._fitXZ(items, px, pz);
    if (!xz) return { valid: false };
    const { x, z } = xz;
    if (this._collides(items, x, level, z, ignore)) return { x, y: level, z, valid: false, blocked: true };
    // Settle: the highest support under any item, measured from its bottom. Since the start spot is
    // free, nothing can be crossed on the way down (any brick in the way would be that support).
    // Each item also notes whether studs hold it there (the baseplate or a brick/plate at that
    // height). The group needs at least one such contact: resting only on tiles or ramps is blocked.
    let y = 0, studded = true;
    for (const it of items) {
      const t = BRICK_TYPES[it.t], f = footprint(t, it.r);
      const ix = x + it.dx, iz = z + it.dz, bottom = level + it.dy;
      let support = 0, studs = true; // the baseplate has studs everywhere
      for (const b of this.bricks) {
        if (ignore?.has(b)) continue;
        const bt = BRICK_TYPES[b.t], bf = footprint(bt, b.r);
        const top = b.y + bt.h;
        if (top > bottom || top < support || !(ix < b.x + bf.w && ix + f.w > b.x && iz < b.z + bf.d && iz + f.d > b.z)) continue;
        if (top > support) { support = top; studs = false; }
        if (canStackOn(bt)) studs = true;
      }
      const rest = support - it.dy;
      if (rest > y) { y = rest; studded = studs; } else if (rest === y && studs) studded = true;
    }
    if (!studded || !this._fitsHeight(items, y)) return { x, y, z, valid: false, blocked: true };
    return { x, y, z, valid: true };
  }

  _itemsFor(group) {
    const root = group[0];
    return group.map((b) => ({ t: b.t, c: b.c, r: b.r, dx: b.x - root.x, dy: b.y - root.y, dz: b.z - root.z, original: b }));
  }

  /* ------------------------------------------------------------ meshes */

  /** Brick geometry / material at the stage's current graphics quality. */
  _geo(type, r) {
    const t = this.stage.tier;
    return getPartGeometry(type, r, this.stage.quality === 'high' ? undefined : { studSegments: t.studSegments, studBevel: t.studBevel, bevel: t.bevel });
  }

  _mat(c) { return getColorMaterial(c, this.stage.tier.lite); }

  /** Graphics quality: auto | low | medium | high (saved with the other preferences). */
  setQuality(q) {
    this.stage.setQuality(q);
    this.quality = this.stage.qualitySetting;
    this._savePrefs();
    this._emit('select'); // refreshes the settings UI;
  }

  /** Frame-rate cap: 30 or 0 (none). Saved with the other preferences. */
  setMaxFps(fps) {
    this.maxFps = fps === 30 ? 30 : 0;
    this.stage.setMaxFps(this.maxFps);
    this._savePrefs();
    this._emit('select');
  }

  /** After a quality change: swap every brick (and the preview) to the new detail and material. */
  _refreshDetail() {
    for (const b of this.bricks) {
      b.mesh.geometry = this._geo(BRICK_TYPES[b.t], b.r);
      if (!b.mesh.userData.pick && !this.pickedGroup?.includes(b)) b.mesh.material = this._mat(b.c);
    }
    if (this.picked) for (const b of this.pickedGroup) { this._clearPickVisuals(b); this._applyPickVisuals(b, b === this.picked); }
    this._ghostKey = null;
  }

  _meshFor(b) {
    const type = BRICK_TYPES[b.t];
    const f = footprint(type, b.r);
    const mesh = new THREE.Mesh(this._geo(type, b.r), this._mat(b.c));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(b.x - this.half, b.y * PLATE_HEIGHT, b.z - this.half);
    mesh.userData.brick = b;
    // Ramps are picked by their real wedge (a few triangles), so a ray can pass over the low end.
    if (type.kind !== 'ramp') {
      mesh.userData.hitBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(f.w, type.h * PLATE_HEIGHT, f.d));
      mesh.raycast = boxRaycast;
    }
    return mesh;
  }

  _addBrick(b, animate = true) {
    b.mesh = this._meshFor(b);
    if (animate) b.mesh.userData.drop = { from: b.mesh.position.y + 0.9, start: performance.now() };
    this.group.add(b.mesh);
    this.bricks.push(b);
    this.stage.invalidateShadows();
    this.stage.invalidateFakeShadow();
    return b;
  }

  _removeBrick(b) {
    if (this.pickedGroup.includes(b)) this.unpick(false);
    this.group.remove(b.mesh);
    this.bricks.splice(this.bricks.indexOf(b), 1);
    this.stage.invalidateShadows();
    this.stage.invalidateFakeShadow(); // e.g. lifted for a drag: its fake shadow must go now
  }

  /** Replace a brick's mesh after its type, color or rotation changed. */
  _rebuildMesh(b) {
    const old = b.mesh;
    const lifted = this.pickedGroup.includes(b);
    if (lifted) this._clearPickVisuals(b);
    b.mesh = this._meshFor(b);
    b.mesh.position.y = old.position.y;
    if (old.userData.pick) b.mesh.userData.pick = old.userData.pick;
    if (old.userData.drop) b.mesh.userData.drop = old.userData.drop;
    this.group.add(b.mesh);
    this.group.remove(old);
    this.stage.invalidateShadows();
    if (lifted) this._applyPickVisuals(b, b === this.picked);
  }

  _animate() {
    const now = performance.now();
    let moving = false;
    for (const b of this.bricks) {
      const m = b.mesh;
      const base = b.y * PLATE_HEIGHT;
      const p = m.userData.pick;
      if (p) {
        // Ease up to the float height, then bob gently (the whole stack moves as one).
        const k = Math.min(1, (now - p.start) / 260);
        const e = 1 - Math.pow(1 - k, 3);
        const lift = FLOAT_HEIGHT * e + Math.sin((now - p.start) / 420) * 0.06 * e;
        m.position.y = p.from + (base + lift - p.from) * e;
        moving = true;
        continue;
      }
      const d = m.userData.drop;
      if (!d) continue;
      const k = Math.min(1, (now - d.start) / 180);
      const e = 1 - Math.pow(1 - k, 3);
      m.position.y = d.from + (base - d.from) * e;
      if (k >= 1) { m.position.y = base; delete m.userData.drop; }
      moving = true;
    }
    // Bricks in motion: redraw this frame, shadows included (static shadows otherwise).
    if (moving) this.stage.invalidateShadows();
  }

  /* ------------------------------------------------------------ selection */

  pick(b) {
    if (this.picked === b) return;
    this.unpick(false);
    this.picked = b;
    this.pickedGroup = this.stackAbove(b);
    const start = performance.now();
    for (const m of this.pickedGroup) {
      this._applyPickVisuals(m, m === b);
      m.mesh.userData.pick = { start, from: m.mesh.position.y };
      delete m.mesh.userData.drop;
    }
    // Mirror its look in the palette so color swatches show what it is.
    Object.assign(this.selected, { t: b.t, c: b.c });
    sound.play('select');
    this._emit('select');
  }

  unpick(emit = true) {
    if (!this.picked) return;
    const now = performance.now();
    for (const b of this.pickedGroup) {
      this._clearPickVisuals(b);
      b.mesh.userData.drop = { from: b.mesh.position.y, start: now };
      delete b.mesh.userData.pick;
    }
    this.picked = null;
    this.pickedGroup = [];
    if (emit) { sound.play('deselect'); this._emit('select'); }
  }

  _applyPickVisuals(b, isRoot) {
    if (isRoot) {
      const mat = this._mat(b.c).clone();
      mat.emissive = new THREE.Color(COLORS[b.c].hex).multiplyScalar(0.18);
      b.mesh.material = mat;
    }
    if (!this.showOutline) return;
    const geo = b.mesh.geometry;
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new THREE.Vector3());
    const box = new THREE.BoxGeometry(size.x + 0.08, size.y + 0.08, size.z + 0.08);
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), isRoot ? this.outlineMat : this.outlineMatFaint);
    box.dispose();
    geo.boundingBox.getCenter(outline.position);
    outline.renderOrder = 20;
    outline.name = 'outline';
    b.mesh.add(outline);
  }

  _clearPickVisuals(b) {
    const outline = b.mesh.getObjectByName('outline');
    if (outline) { b.mesh.remove(outline); outline.geometry.dispose(); }
    if (b.mesh.material !== this._mat(b.c)) b.mesh.material.dispose();
    b.mesh.material = this._mat(b.c);
  }

  /** Rotate the selected brick (and its stack) a quarter turn in place. */
  _rotatePicked() {
    const group = this.pickedGroup;
    const root = this.picked;
    const items = rotateItems(this._itemsFor(group));
    const before = footprint(BRICK_TYPES[root.t], root.r);
    const cx = root.x + before.w / 2 - this.half, cz = root.z + before.d / 2 - this.half;
    // Turn in place: same center, root at its current height, no settling. If the turned group
    // would hit a brick or leave the plate, nothing happens (and no undo step is recorded).
    const xz = this._fitXZ(items, cx, cz);
    if (!xz || this._collides(items, xz.x, root.y, xz.z, new Set(group)) || !this._fitsHeight(items, root.y)) return;
    const pl = { x: xz.x, y: root.y, z: xz.z };
    this._record();
    for (const it of items) {
      const b = it.original;
      Object.assign(b, { r: it.r, x: pl.x + it.dx, z: pl.z + it.dz, y: pl.y + it.dy });
      this._rebuildMesh(b);
      b.mesh.position.x = b.x - this.half;
      b.mesh.position.z = b.z - this.half;
    }
    this._changed();
  }

  /* ------------------------------------------------------------ pointer picking */

  _setNdc(clientX, clientY) {
    const rect = this.stage.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    return rect;
  }

  _pickBrick(clientX, clientY) {
    this._setNdc(clientX, clientY);
    const hit = this.raycaster.intersectObjects(this.group.children, false)[0];
    return hit ? hit.object.userData.brick : null;
  }

  /**
   * What the pointer is aiming at for a footprint of size f: world x/z plus the surface `level`
   * (plate units) a brick placed there starts from, or null when off the stage.
   * Top of a brick: its top. Side of a brick: beside it, at its height. Plate or ground: 0.
   */
  _aim(clientX, clientY, f) {
    this._setNdc(clientX, clientY);
    const targets = [...this.group.children, ...this.stage.baseplate.userData.pickables];
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    if (hit) {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const p = hit.point;
      const brick = hit.object.userData.brick;
      if (!brick) return { x: p.x, z: p.z, level: 0 }; // the baseplate
      if (n.y > 0.5) return { x: p.x, z: p.z, level: brick.y + BRICK_TYPES[brick.t].h };
      // Side of a brick (the camera never sees a bottom face): next to it, at its height.
      return { x: p.x + n.x * (f.w / 2 + 0.01), z: p.z + n.z * (f.d / 2 + 0.01), level: brick.y };
    }
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, p)) return null;
    if (Math.abs(p.x) > this.half + 3 || Math.abs(p.z) > this.half + 3) return null;
    return { x: p.x, z: p.z, level: 0 };
  }

  /* ------------------------------------------------------------ ghost */

  /** Items the ghost should preview right now (or null for nothing). */
  _ghostItems() {
    if (this.drag?.items) return this.drag.items;
    if (this.drag || this.cameraMode || this.tool !== 'build' || !this._isMouse) return null;
    if (this.controlMode === 'alpha' && !this.picked) return [{ ...this.selected, dx: 0, dy: 0, dz: 0 }];
    return null;
  }

  _ghostMaterial(c) {
    if (!this._ghostMats.has(c)) {
      this._ghostMats.set(c, new THREE.MeshStandardMaterial({
        color: COLORS[c].hex, transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.4,
      }));
    }
    return this._ghostMats.get(c);
  }

  /** Rebuild the ghost meshes when the previewed items change shape or color. */
  _syncGhost(items) {
    const key = items.map((it) => `${it.t},${it.c},${it.r},${it.dx},${it.dy},${it.dz}`).join('|');
    if (key === this._ghostKey) return;
    this._ghostKey = key;
    this.ghost.clear();
    for (const it of items) {
      const m = new THREE.Mesh(this._geo(BRICK_TYPES[it.t], it.r), this._ghostMaterial(it.c));
      m.position.set(it.dx, it.dy * PLATE_HEIGHT, it.dz);
      m.renderOrder = 10;
      m.userData.color = it.c;
      this.ghost.add(m);
    }
    this._ghostBlocked = false;
  }

  /** Red ghost when the spot is blocked: swap materials only (no geometry rebuild). */
  _setGhostBlocked(blocked) {
    if (blocked === !!this._ghostBlocked) return;
    this._ghostBlocked = blocked;
    if (blocked && !this._blockedMat) {
      this._blockedMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.4 });
    }
    for (const m of this.ghost.children) m.material = blocked ? this._blockedMat : this._ghostMaterial(m.userData.color);
  }

  _refreshGhost() {
    if (this.lastPointer) this._updateGhost(this.lastPointer.x, this.lastPointer.y);
  }

  _updateGhost(clientX, clientY, items = this._ghostItems()) {
    const hide = () => { this.ghost.visible = false; this.ghostPlacement = null; };
    if (!items || this._overTrash(clientX, clientY)) return hide();
    this._syncGhost(items);
    const rootF = footprint(BRICK_TYPES[items[0].t], items[0].r);
    const aim = this._aim(clientX, clientY, rootF);
    if (!aim) return hide();
    const pl = this.placementAt(items, aim.x, aim.z, aim.level);
    this.ghostPlacement = pl.valid ? pl : null;
    this.ghost.visible = pl.valid || !!pl.blocked;
    this._setGhostBlocked(!!pl.blocked);
    if (this.ghost.visible) this.ghost.position.set(pl.x - this.half, pl.y * PLATE_HEIGHT + 0.004, pl.z - this.half);
  }

  _updateHover(clientX, clientY) {
    const el = this.stage.renderer.domElement;
    if (this.cameraMode) { this.hovered = null; this.hoverBox.visible = false; el.style.cursor = 'grab'; return; }
    const b = this.drag ? null : this._pickBrick(clientX, clientY);
    this.hovered = b;
    const show = this.tool === 'delete' && b;
    this.hoverBox.visible = !!show;
    if (show) {
      const box = new THREE.Box3().setFromObject(b.mesh);
      box.getCenter(this.hoverBox.position);
      box.getSize(this.hoverBox.scale).addScalar(0.06);
    }
    let cursor;
    if (this.tool === 'delete') cursor = b ? 'pointer' : 'default';
    else if (!b) cursor = this.controlMode === 'alpha' && !this.picked ? 'crosshair' : 'default';
    else if (this._canDrag(b)) cursor = 'grab';
    else cursor = this.controlMode === 'alpha' && !this.picked ? 'crosshair' : 'default';
    el.style.cursor = cursor;
  }

  /** Can this placed brick be dragged right now? (Only once it is selected.) */
  _canDrag(b) {
    return !SELECT_TO_MOVE[this.controlMode] || this.pickedGroup.includes(b);
  }

  _overTrash(clientX, clientY) {
    if (!this.trashEl || !this.drag || this.drag.kind !== 'move') return false;
    const r = this.trashEl.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  /* ------------------------------------------------------------ input */

  /** Called by the palette: start dragging a brand-new brick out of the palette. */
  beginPaletteDrag(event) {
    if (this.drag) this._cancel(); // never let a stale gesture block a new one
    this._isMouse = event.pointerType === 'mouse';
    this.unpick();
    const brick = { ...this.selected };
    this.drag = {
      kind: 'new', brick, items: [{ ...brick, dx: 0, dy: 0, dz: 0 }],
      startX: event.clientX, startY: event.clientY, moved: false,
    };
    if (this.stage.controls) this.stage.controls.enabled = false;
    this._refreshGhost();
    this._emit('dragstart');
  }

  _bind() {
    const el = this.stage.renderer.domElement;
    // Render on demand: any input or change to the build may change the picture (ghost, hover box,
    // cursor-driven previews, new bricks), so draw a fresh frame for it.
    const redraw = () => this.stage.requestRender();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup']) {
      window.addEventListener(type, redraw, { capture: true, passive: true });
    }
    for (const type of ['change', 'select', 'dragstart', 'dragend']) this.addEventListener(type, redraw);
    // Any change to the build: redraw the (static) shadows as well, whatever path made it.
    this.addEventListener('change', () => this.stage.invalidateShadows());
    // Touch dead zone: a finger always wobbles a few pixels during a tap, and OrbitControls turned
    // that into a small camera turn (plus a damping glide). Hold rotation until the finger has
    // really moved, the same distance that separates a tap from a drag.
    const controls = this.stage.controls;
    if (controls) {
      const speed = controls.rotateSpeed;
      let touch = null;
      const release = () => { controls.rotateSpeed = speed; touch = null; };
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        if (!e.isPrimary) { release(); return; } // second finger: pinch / two-finger gestures as usual
        touch = { x: e.clientX, y: e.clientY };
        controls.rotateSpeed = 0;
      }, { capture: true });
      window.addEventListener('pointermove', (e) => {
        if (touch && e.isPrimary && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > CLICK_SLOP) release();
      }, { capture: true });
      window.addEventListener('pointerup', (e) => { if (e.isPrimary) release(); }, { capture: true });
      window.addEventListener('pointercancel', release, { capture: true });
    }
    // Capture phase so we run before OrbitControls and can stop it from orbiting.
    el.addEventListener('pointerdown', (e) => this._down(e), { capture: true });
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', () => this._cancel());
    el.addEventListener('pointerleave', () => { if (!this.drag) { this.ghost.visible = false; this.hoverBox.visible = false; } });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => { if (this.drag) this._cancel(); });
    // Mobile: a long press must never start a text selection (it would swallow the next gestures).
    document.addEventListener('selectstart', (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); });
    window.addEventListener('keydown', (e) => this._key(e));
  }

  _down(e) {
    if (e.button !== 0) return;
    if (!e.isPrimary) { if (this.drag) this._cancel(); return; } // second finger: let OrbitControls pinch
    if (this.drag) this._cancel();
    window.getSelection?.()?.removeAllRanges();
    this._isMouse = e.pointerType === 'mouse';
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (this.cameraMode) return; // camera mode: OrbitControls gets everything
    const brick = this._pickBrick(e.clientX, e.clientY);
    const base = { startX: e.clientX, startY: e.clientY, moved: false, target: brick };
    if (this.tool === 'delete' || !brick || !this._canDrag(brick)) {
      // A tap (select / place / delete) or, if the pointer moves, a camera orbit.
      this.drag = { kind: 'tap', ...base };
      if (brick && this.tool === 'build') {
        this.drag.holdTimer = setTimeout(() => this._hold(this.drag), HOLD_MS);
      }
      return;
    }
    // On a selected brick: becomes a move (drag) or a tap (put it down).
    if (this.stage.controls) this.stage.controls.enabled = false;
    this.drag = { kind: 'press-brick', ...base };
  }

  /** The pointer was held still on a brick: select it, and let a following drag move it. */
  _hold(d) {
    if (!d || d !== this.drag || d.moved) return;
    this.pick(d.target);
    if (this.stage.controls) this.stage.controls.enabled = false;
    const p = this.lastPointer ?? { x: d.startX, y: d.startY };
    Object.assign(d, { kind: 'press-brick', held: true, startX: p.x, startY: p.y });
  }

  _move(e) {
    if (!e.isPrimary) return;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse') this._isMouse = true;
    const d = this.drag;
    if (d && !d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > CLICK_SLOP) {
      d.moved = true;
      clearTimeout(d.holdTimer);
      if (d.kind === 'press-brick') this._startMove(d);
    }
    if (e.target !== this.stage.renderer.domElement && !this.drag?.items) {
      if (!this.drag) { this.ghost.visible = false; this.hoverBox.visible = false; }
      return;
    }
    this._updateGhost(e.clientX, e.clientY);
    if (!this.drag?.items) this._updateHover(e.clientX, e.clientY);
    else this.hoverBox.visible = false;
    if (this.drag?.kind === 'move') this.dispatchEvent(new CustomEvent('trashhover', { detail: this._overTrash(e.clientX, e.clientY) }));
  }

  /** Lift the grabbed brick and everything stacked on it off the plate; they become the ghost. */
  _startMove(d) {
    // Grabbing any brick of the selected stack moves the whole stack, anchored on its bottom brick
    // (anchoring on a brick in the middle used to leave the bricks below it behind).
    const wasPicked = this.pickedGroup.includes(d.target);
    const root = wasPicked ? this.picked : d.target;
    const group = wasPicked ? [...this.pickedGroup] : this.stackAbove(root);
    const items = this._itemsFor(group);
    this.unpick(false);
    this._record();
    for (const it of items) this._removeBrick(it.original);
    Object.assign(d, { kind: 'move', items, wasPicked, brick: { t: root.t, c: root.c, r: root.r } });
    this._refreshGhost();
    this._emit('dragstart');
  }

  _up(e) {
    const d = this.drag;
    if (!d || !e.isPrimary) return;
    const trash = this._overTrash(e.clientX, e.clientY);
    clearTimeout(d.holdTimer);
    this.drag = null;
    if (this.stage.controls) this.stage.controls.enabled = true;
    const onCanvas = e.target === this.stage.renderer.domElement;

    if (d.kind === 'new') {
      // Dropped from the palette: place it if over the stage, else it was just a palette click.
      if (d.moved || onCanvas) {
        this._updateGhost(e.clientX, e.clientY, d.items);
        if (this.ghostPlacement) this._place(d.brick, this.ghostPlacement);
      }
    } else if (d.kind === 'move') {
      this._finishMove(d, trash, e);
    } else if (!d.moved && !d.held) {
      this._tap(d, e);
    }
    this._emit('dragend');
    this._refreshGhost();
    if (e.pointerType !== 'mouse') this.ghost.visible = false;
    if (onCanvas) this._updateHover(e.clientX, e.clientY);
  }

  _finishMove(d, trash, e) {
    this.dispatchEvent(new CustomEvent('trashhover', { detail: false }));
    if (trash) { this._changed(); return; } // already removed when lifted
    this._updateGhost(e.clientX, e.clientY, d.items);
    const pl = this.ghostPlacement;
    if (!pl) { this._restore(d); return; } // dropped off-stage: put everything back
    // Moved bricks go to the end of the build order, bottom first.
    const placed = [...d.items]
      .sort((a, b) => a.dy - b.dy)
      .map((it) => this._addBrick({ t: it.t, c: it.c, r: it.r, x: pl.x + it.dx, z: pl.z + it.dz, y: pl.y + it.dy }));
    this._changed();
    // The brick stays selected after a move, so it can be nudged again.
    if (d.wasPicked) this.pick(placed.find((b) => b.y === pl.y + d.items[0].dy && b.x === pl.x && b.z === pl.z) ?? placed[0]);
  }

  /** Undo a lift: put the bricks back exactly where they were. */
  _restore(d) {
    const snap = this.history.pop(); // the lift recorded a step; it didn't happen after all
    if (snap) this._historyBytes -= snap.length * 2;
    for (const it of d.items) this._addBrick(it.original, false);
    this._changed();
    if (d.wasPicked) this.pick(d.items[0].original);
  }

  _tap(d, e) {
    if (this.tool === 'delete') {
      const b = d.target;
      if (b) { this._record(); this._removeBrick(b); this._changed(); }
      return;
    }
    // With a brick selected, any tap first puts it down.
    if (this.picked) { this.unpick(); return; }
    if (this.controlMode === 'alpha') {
      // Click places the palette brick (on the plate, or stacked on the brick that was clicked).
      this._updateGhost(e.clientX, e.clientY, [{ ...this.selected, dx: 0, dy: 0, dz: 0 }]);
      if (this.ghostPlacement) this._place(this.selected, this.ghostPlacement);
      return;
    }
    // beta: a quick tap does nothing; selecting needs a press and hold.
  }

  _place(src, pl) {
    this._record();
    this._addBrick({ t: src.t, c: src.c, r: src.r, x: pl.x, z: pl.z, y: pl.y });
    sound.play('place');
    this._changed();
  }

  _cancel() {
    const d = this.drag;
    clearTimeout(d?.holdTimer);
    this.drag = null;
    if (this.stage.controls) this.stage.controls.enabled = true;
    if (d?.kind === 'move') this._restore(d);
    this.ghost.visible = false;
    this._emit('dragend');
  }

  _key(e) {
    if (e.target.closest?.('input, textarea')) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo(); else this.undo();
    } else if (mod && k === 'y') {
      e.preventDefault();
      this.redo();
    } else if (mod) {
      return;
    } else if (k === 'r') {
      this.rotate();
    } else if (k === 'c') {
      this.setCameraMode(!this.cameraMode);
    } else if (k === 'delete' || k === 'backspace' || k === 'x') {
      if (this.picked) this.deleteAction();
      else if (this.hovered && !this.drag) {
        this._record(); this._removeBrick(this.hovered); this.hovered = null; this.hoverBox.visible = false; this._changed();
      }
    } else if (k === 'escape') {
      if (this.drag) this._cancel();
      else this.unpick();
      this._refreshGhost();
    }
  }

  /* ------------------------------------------------------------ history + persistence */

  _emit(name) { this.dispatchEvent(new Event(name)); }

  _record() {
    const snap = JSON.stringify(this.getBricks());
    this.history.push(snap);
    this._historyBytes = (this._historyBytes ?? 0) + snap.length * 2;
    // Keep up to 200 steps, but never more than ~20 MB (big builds get fewer undo steps).
    while (this.history.length > 1 && (this.history.length > 200 || this._historyBytes > HISTORY_BYTES)) {
      this._historyBytes -= this.history.shift().length * 2;
    }
    this.future = [];
  }

  _changed() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ size: this.size, bricks: this.getBricks() })); } catch { /* private mode */ }
    this._emit('change');
  }

  _load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved) return;
      // Older saves were a plain array of bricks on a 20x20 plate. Saves are checked like seeds,
      // so a corrupted or tampered save can't break the page.
      const { size, bricks } = normalizeBuild(Array.isArray(saved) ? { size: GRID_SIZE, bricks: saved } : saved);
      if (size !== this.size) {
        this.size = Math.max(size, MIN_SIZE);
        this.stage.setGridSize(this.size);
      }
      for (const b of bricks) this._addBrick(b, false);
    } catch (err) {
      console.warn('Brick Builder: ignoring a broken autosave:', err.message);
    }
  }

  _savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...(this.modeChosen && { controlMode: this.controlMode, modeChosen: true }), cameraMode: this.cameraMode, showOutline: this.showOutline, quality: this.quality, maxFps: this.maxFps })); } catch { /* ignore */ }
  }

  _loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      // Older versions saved controlMode with every setting, so a stored 'alpha' often was never picked.
      // Only honour it when the person chose it themselves (modeChosen); otherwise start in beta.
      if (p.modeChosen && CONTROL_MODES.includes(p.controlMode)) { this.controlMode = p.controlMode; this.modeChosen = true; }
      this.cameraMode = !!p.cameraMode;
      if (p.showOutline === false) this.showOutline = false;
      this.quality = QUALITY_OPTIONS.includes(p.quality) ? p.quality : 'auto';
      this.maxFps = p.maxFps === 30 ? 30 : 0;
    } catch { /* ignore */ }
  }
}
