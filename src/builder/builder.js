import * as THREE from 'three';
import { GRID_SIZE, PLATE_HEIGHT, MAX_LEVEL, BRICK_TYPES, COLORS, footprint } from '../core/constants.js';
import { getBrickGeometry } from '../core/geometry.js';
import { getColorMaterial } from '../core/materials.js';

const HALF = GRID_SIZE / 2;
const CLICK_SLOP = 6;          // px a pointer may move and still count as a click
const STORAGE_KEY = 'brick-builder:autosave';

/**
 * The editor: owns the list of placed bricks and all pointer/keyboard interaction.
 * A brick is plain data: { t: typeIndex, c: colorIndex, x, z, y, r }
 *   x, z = grid cell of its min corner (0..GRID_SIZE-1), y = level in plate units, r = quarter turns.
 * The array order is the build order (used later by the hero animation).
 */
export class Builder extends EventTarget {
  constructor(stage) {
    super();
    this.stage = stage;
    this.bricks = [];
    this.selected = { t: 4, c: 4, r: 0 };   // 2x4 red
    this.tool = 'build';                     // 'build' | 'delete'
    this.history = [];
    this.future = [];

    this.group = new THREE.Group();
    this.group.name = 'bricks';
    stage.scene.add(this.group);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Ghost preview
    this.ghostMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.4 });
    this.ghost = new THREE.Mesh(getBrickGeometry(2, 4, 3), this.ghostMat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 10;
    stage.scene.add(this.ghost);
    this.ghostPlacement = null;

    // Delete highlight
    this.hoverBox = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.hoverBox.visible = false;
    stage.scene.add(this.hoverBox);

    this.drag = null;          // active gesture
    this.hovered = null;       // brick under pointer
    this.lastPointer = null;   // {x, y} client coords
    this.trashEl = null;       // element that deletes a brick dropped on it (set by UI)

    this._bind();
    this._load();
    stage.onFrame(() => this._animate());
  }

  /* ------------------------------------------------------------ data API */

  getBricks() { return this.bricks.map(({ t, c, x, z, y, r }) => ({ t, c, x, z, y, r })); }

  setBricks(list, { record = true } = {}) {
    if (record) this._record();
    for (const b of this.bricks) this.group.remove(b.mesh);
    this.bricks = [];
    for (const b of list) this._addBrick({ ...b }, false);
    this._changed();
  }

  clear() { if (this.bricks.length) this.setBricks([]); }

  undo() {
    if (!this.history.length) return;
    this.future.push(JSON.stringify(this.getBricks()));
    this.setBricks(JSON.parse(this.history.pop()), { record: false });
  }

  redo() {
    if (!this.future.length) return;
    this.history.push(JSON.stringify(this.getBricks()));
    this.setBricks(JSON.parse(this.future.pop()), { record: false });
  }

  select(patch) {
    Object.assign(this.selected, patch);
    if (this.drag?.kind === 'new') Object.assign(this.drag.brick, patch);
    this._refreshGhost();
    this.dispatchEvent(new Event('select'));
  }

  setTool(tool) {
    this.tool = tool;
    this.ghost.visible = false;
    this.hoverBox.visible = false;
    this.dispatchEvent(new Event('select'));
  }

  rotate() {
    if (this.drag?.brick) this.drag.brick.r = (this.drag.brick.r + 1) & 3;
    else this.selected.r = (this.selected.r + 1) & 3;
    this._refreshGhost();
    this.dispatchEvent(new Event('select'));
  }

  /* ------------------------------------------------------------ placement logic */

  /** Highest occupied level over a footprint (bricks stack on whatever is tallest below). */
  topAt(x0, z0, w, d) {
    let top = 0;
    for (const b of this.bricks) {
      const f = footprint(BRICK_TYPES[b.t], b.r);
      if (b.x < x0 + w && b.x + f.w > x0 && b.z < z0 + d && b.z + f.d > z0) {
        top = Math.max(top, b.y + BRICK_TYPES[b.t].h);
      }
    }
    return top;
  }

  /** Where a brick (type t, rotation r) lands if dropped at world point (px, pz). */
  placementAt(t, r, px, pz) {
    const type = BRICK_TYPES[t];
    const f = footprint(type, r);
    const x = THREE.MathUtils.clamp(Math.round(px + HALF - f.w / 2), 0, GRID_SIZE - f.w);
    const z = THREE.MathUtils.clamp(Math.round(pz + HALF - f.d / 2), 0, GRID_SIZE - f.d);
    const y = this.topAt(x, z, f.w, f.d);
    return { x, z, y, valid: y + type.h <= MAX_LEVEL };
  }

  /* ------------------------------------------------------------ meshes */

  _meshFor(b) {
    const type = BRICK_TYPES[b.t];
    const f = footprint(type, b.r);
    const mesh = new THREE.Mesh(getBrickGeometry(f.w, f.d, type.h), getColorMaterial(b.c));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(b.x - HALF, b.y * PLATE_HEIGHT, b.z - HALF);
    mesh.userData.brick = b;
    return mesh;
  }

  _addBrick(b, animate = true) {
    b.mesh = this._meshFor(b);
    if (animate) b.mesh.userData.drop = { from: b.mesh.position.y + 0.9, start: performance.now() };
    this.group.add(b.mesh);
    this.bricks.push(b);
    return b;
  }

  _removeBrick(b) {
    this.group.remove(b.mesh);
    this.bricks.splice(this.bricks.indexOf(b), 1);
  }

  _animate() {
    const now = performance.now();
    for (const b of this.bricks) {
      const d = b.mesh.userData.drop;
      if (!d) continue;
      const k = Math.min(1, (now - d.start) / 180);
      const target = b.y * PLATE_HEIGHT;
      const e = 1 - Math.pow(1 - k, 3);
      b.mesh.position.y = d.from + (target - d.from) * e;
      if (k >= 1) { b.mesh.position.y = target; delete b.mesh.userData.drop; }
    }
  }

  /* ------------------------------------------------------------ picking */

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

  /** World x/z the pointer is aiming at for a footprint of size f, or null when off the stage. */
  _aim(clientX, clientY, f) {
    this._setNdc(clientX, clientY);
    const targets = [...this.group.children.filter((m) => m.visible), ...this.stage.baseplate.userData.pickables];
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    if (hit) {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const p = hit.point;
      if (Math.abs(n.y) < 0.5) {
        // Side of a brick: put the new one next to it, not on top.
        return { x: p.x + n.x * (f.w / 2 + 0.01), z: p.z + n.z * (f.d / 2 + 0.01) };
      }
      return { x: p.x, z: p.z };
    }
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, p)) return null;
    if (Math.abs(p.x) > HALF + 3 || Math.abs(p.z) > HALF + 3) return null;
    return { x: p.x, z: p.z };
  }

  /* ------------------------------------------------------------ ghost */

  _refreshGhost() {
    const src = this.drag?.brick ?? this.selected;
    const type = BRICK_TYPES[src.t];
    const f = footprint(type, src.r);
    this.ghost.geometry = getBrickGeometry(f.w, f.d, type.h);
    this.ghostMat.color.set(COLORS[src.c].hex);
    if (this.lastPointer) this._updateGhost(this.lastPointer.x, this.lastPointer.y);
  }

  _updateGhost(clientX, clientY) {
    const showFor = this.tool === 'build' && (this.drag?.brick || (!this.drag && this._isMouse));
    if (!showFor || this._overTrash(clientX, clientY)) {
      this.ghost.visible = false;
      this.ghostPlacement = null;
      return;
    }
    const src = this.drag?.brick ?? this.selected;
    const type = BRICK_TYPES[src.t];
    const f = footprint(type, src.r);
    const aim = this._aim(clientX, clientY, f);
    if (!aim) { this.ghost.visible = false; this.ghostPlacement = null; return; }
    const pl = this.placementAt(src.t, src.r, aim.x, aim.z);
    this.ghostPlacement = pl.valid ? pl : null;
    this.ghost.visible = pl.valid;
    this.ghost.position.set(pl.x - HALF, pl.y * PLATE_HEIGHT + 0.004, pl.z - HALF);
  }

  _updateHover(clientX, clientY) {
    const b = this.drag ? null : this._pickBrick(clientX, clientY);
    this.hovered = b;
    const show = this.tool === 'delete' && b;
    this.hoverBox.visible = !!show;
    if (show) {
      const box = new THREE.Box3().setFromObject(b.mesh);
      box.getCenter(this.hoverBox.position);
      box.getSize(this.hoverBox.scale).addScalar(0.06);
    }
    this.stage.renderer.domElement.style.cursor =
      this.tool === 'delete' ? (b ? 'pointer' : 'default') : (b ? 'grab' : 'crosshair');
  }

  _overTrash(clientX, clientY) {
    if (!this.trashEl || !this.drag || this.drag.kind !== 'move') return false;
    const r = this.trashEl.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  _commitPlacement(src) {
    const pl = this.ghostPlacement;
    if (!pl) return false;
    this._addBrick({ t: src.t, c: src.c, r: src.r, x: pl.x, z: pl.z, y: pl.y });
    this._changed();
    return true;
  }

  /* ------------------------------------------------------------ input */

  /** Called by the palette: start dragging a brand-new brick out of the palette. */
  beginPaletteDrag(event) {
    this._isMouse = event.pointerType === 'mouse';
    this.drag = { kind: 'new', brick: { ...this.selected }, startX: event.clientX, startY: event.clientY, moved: false };
    this.stage.controls && (this.stage.controls.enabled = false);
    this._refreshGhost();
    this.dispatchEvent(new Event('dragstart'));
  }

  _bind() {
    const el = this.stage.renderer.domElement;
    // Capture phase so we run before OrbitControls and can stop it from orbiting.
    el.addEventListener('pointerdown', (e) => this._down(e), { capture: true });
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', () => this._cancel());
    el.addEventListener('pointerleave', () => { if (!this.drag) { this.ghost.visible = false; this.hoverBox.visible = false; } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this._key(e));
  }

  _down(e) {
    if (e.button !== 0) return;
    this._isMouse = e.pointerType === 'mouse';
    this.lastPointer = { x: e.clientX, y: e.clientY };
    const brick = this._pickBrick(e.clientX, e.clientY);
    if (this.tool === 'delete') {
      this.drag = { kind: 'tap', startX: e.clientX, startY: e.clientY, moved: false, brick: null, target: brick };
      return;
    }
    if (brick) {
      // Could become a move (drag) or a tap that stacks a new brick on top.
      if (this.stage.controls) this.stage.controls.enabled = false;
      this.drag = { kind: 'press-brick', target: brick, startX: e.clientX, startY: e.clientY, moved: false, brick: null };
    } else {
      this.drag = { kind: 'tap', startX: e.clientX, startY: e.clientY, moved: false, brick: null };
    }
  }

  _move(e) {
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse') this._isMouse = true;
    const d = this.drag;
    if (d && !d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > CLICK_SLOP) {
      d.moved = true;
      if (d.kind === 'press-brick') {
        // Pick the brick up: it leaves the grid and becomes the ghost.
        this._record();
        const b = d.target;
        this._removeBrick(b);
        d.kind = 'move';
        d.original = b;
        d.brick = { t: b.t, c: b.c, r: b.r };
        this._refreshGhost();
        this.dispatchEvent(new Event('dragstart'));
      }
    }
    if (e.target !== this.stage.renderer.domElement && !this.drag?.brick) {
      if (!this.drag) { this.ghost.visible = false; this.hoverBox.visible = false; }
      return;
    }
    this._updateGhost(e.clientX, e.clientY);
    if (!this.drag?.brick) this._updateHover(e.clientX, e.clientY);
    else this.hoverBox.visible = false;
    if (this.drag?.kind === 'move') this.dispatchEvent(new CustomEvent('trashhover', { detail: this._overTrash(e.clientX, e.clientY) }));
  }

  _up(e) {
    const d = this.drag;
    if (!d) return;
    const trash = this._overTrash(e.clientX, e.clientY);
    this.drag = null;
    if (this.stage.controls) this.stage.controls.enabled = true;

    if (d.kind === 'new') {
      // Dropped from the palette: place it if over the stage, else just a palette click.
      if (d.moved || e.target === this.stage.renderer.domElement) {
        this._updateGhostFor(d.brick, e);
        if (this.ghostPlacement) { this._record(); this._commitPlacement(d.brick); }
      }
    } else if (d.kind === 'move') {
      if (trash) {
        this._changed(); // already removed when picked up
      } else {
        this._updateGhostFor(d.brick, e);
        if (this.ghostPlacement) {
          const pl = this.ghostPlacement;
          // Keep its place in the build order by appending (it was moved last).
          this._addBrick({ ...d.brick, x: pl.x, z: pl.z, y: pl.y });
          this._changed();
        } else {
          // Dropped off-stage: put it back where it was.
          this.history.pop();
          this._addBrick(d.original, false);
          this._changed();
        }
      }
      this.dispatchEvent(new CustomEvent('trashhover', { detail: false }));
    } else if (!d.moved) {
      // A tap / click.
      if (this.tool === 'delete') {
        const b = d.target ?? this._pickBrick(e.clientX, e.clientY);
        if (b) { this._record(); this._removeBrick(b); this._changed(); }
      } else {
        this._updateGhostFor(this.selected, e);
        if (this.ghostPlacement) { this._record(); this._commitPlacement(this.selected); }
      }
    }
    this.dispatchEvent(new Event('dragend'));
    this._refreshGhost();
    if (e.pointerType !== 'mouse') this.ghost.visible = false;
    this._updateHover(e.clientX, e.clientY);
  }

  _updateGhostFor(src, e) {
    const saved = this.drag;
    this.drag = { brick: src };
    this._isMouse = true;
    this._refreshGhost();
    this._updateGhost(e.clientX, e.clientY);
    this.drag = saved;
  }

  _cancel() {
    const d = this.drag;
    this.drag = null;
    if (this.stage.controls) this.stage.controls.enabled = true;
    if (d?.kind === 'move') { this.history.pop(); this._addBrick(d.original, false); this._changed(); }
    this.ghost.visible = false;
  }

  _key(e) {
    if (e.target.closest?.('input, textarea')) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
    else if (mod && k === 'y') { e.preventDefault(); this.redo(); }
    else if (k === 'r' && !mod) this.rotate();
    else if ((k === 'delete' || k === 'backspace' || k === 'x') && this.hovered && !this.drag) {
      this._record(); this._removeBrick(this.hovered); this.hovered = null; this.hoverBox.visible = false; this._changed();
    } else if (k === 'escape') {
      if (this.drag?.kind === 'move') this._cancel(); else { this.drag = null; if (this.stage.controls) this.stage.controls.enabled = true; }
      this._refreshGhost();
    }
  }

  /* ------------------------------------------------------------ history + persistence */

  _record() {
    this.history.push(JSON.stringify(this.getBricks()));
    if (this.history.length > 200) this.history.shift();
    this.future = [];
  }

  _changed() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.getBricks())); } catch { /* private mode */ }
    this.dispatchEvent(new Event('change'));
  }

  _load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) for (const b of saved) this._addBrick(b, false);
    } catch { /* ignore broken saves */ }
  }
}
