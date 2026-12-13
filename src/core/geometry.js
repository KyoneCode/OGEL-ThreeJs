import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLATE_HEIGHT, STUD_RADIUS, STUD_HEIGHT, GAP, footprint, hasStuds, rampProfile, rampHeightAt, turnRect } from './constants.js';

const studGeos = new Map();

/** A single stud with a softly rounded top edge, base at y = 0. Fewer segments = cheaper. */
export function getStudGeometry(segments = 28, bevelSteps = 4) {
  const key = `${segments}:${bevelSteps}`;
  if (studGeos.has(key)) return studGeos.get(key);
  const r = STUD_RADIUS, h = STUD_HEIGHT, b = 0.035; // bevel
  // Profile from the bottom edge up and inward so Lathe normals face outward.
  const pts = [new THREE.Vector2(r, 0)];
  for (let i = 0; i <= bevelSteps; i++) {
    const a = (i / bevelSteps) * Math.PI / 2;
    pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, h - b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(0, h));
  const geo = new THREE.LatheGeometry(pts, segments);
  studGeos.set(key, geo);
  return geo;
}

const cache = new Map();

/**
 * Merged geometry for a w x d brick with height h (plate units).
 * Origin is the bottom-left-front corner, so the brick spans
 * x: [0, w], y: [0, h * PLATE_HEIGHT], z: [0, d] (+ studs on top).
 */
export function getBrickGeometry(w, d, h, { studSegments = 28, studBevel = 4, bevel = 3 } = {}) {
  const key = `${w}x${d}x${h}:${studSegments}:${studBevel}:${bevel}`;
  if (cache.has(key)) return cache.get(key);

  const height = h * PLATE_HEIGHT;
  const body = new RoundedBoxGeometry(w - GAP * 2, height - GAP, d - GAP * 2, bevel, 0.035);
  body.translate(w / 2, (height - GAP) / 2, d / 2);

  const flat = (g) => (g.index ? g.toNonIndexed() : g);
  const parts = [flat(body)];
  const stud = flat(getStudGeometry(studSegments, studBevel));
  for (let x = 0; x < w; x++) {
    for (let z = 0; z < d; z++) {
      parts.push(stud.clone().translate(x + 0.5, height - GAP - 0.002, z + 0.5));
    }
  }
  const geo = mergeGeometries(parts, false);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  cache.set(key, geo);
  return geo;
}

const bodies = new Map();

/**
 * Just the body of a w x d x h brick (no studs), same origin as getBrickGeometry. The hero player
 * draws bodies and studs as separate instanced meshes so studs hidden under other bricks can be
 * skipped. bevelSegments: 3 = smooth rounded edges, 1 = cheapest.
 */
export function getBrickBodyGeometry(w, d, h, bevelSegments = 3) {
  const key = `${w}x${d}x${h}:${bevelSegments}`;
  if (bodies.has(key)) return bodies.get(key);
  const height = h * PLATE_HEIGHT;
  const geo = new RoundedBoxGeometry(w - GAP * 2, height - GAP, d - GAP * 2, bevelSegments, 0.035);
  geo.translate(w / 2, (height - GAP) / 2, d / 2);
  bodies.set(key, geo);
  return geo;
}

/** Where a brick's studs sit, relative to its origin (y = top of the body). */
export const studTop = (h) => h * PLATE_HEIGHT - GAP - 0.002;

const wedges = new Map();

/**
 * A ramp as one solid wedge, from rampProfile: lip at the front (z = 0 at r = 0), slope, then a
 * flat strip to the back. Same frame and GAP insets as bricks, turned by r quarter turns to fill
 * the turned footprint. No bevels on any tier, and non-indexed so every face shades flat.
 */
function getRampGeometry(type, r) {
  const key = `${type.id}:${r & 3}`;
  if (wedges.has(key)) return wedges.get(key);
  const { slopeEnd, height } = rampProfile(type);
  const x0 = GAP, x1 = type.w - GAP, z0 = GAP, z1 = type.d - GAP;
  const top = (z) => rampHeightAt(type, z) - GAP;
  // Side profile (z, y), going around: bottom front, bottom back, top back, [slope end], top front.
  const prof = [[z0, 0], [z1, 0], [z1, top(z1)]];
  if (slopeEnd < z1 - 1e-6) prof.push([slopeEnd, height - GAP]);
  prof.push([z0, top(z0)]);
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const P = (x, [z, y]) => [x, y, z];
  // The two side faces: fans over the convex profile.
  for (let i = 1; i < prof.length - 1; i++) {
    tri(P(x0, prof[0]), P(x0, prof[i]), P(x0, prof[i + 1]));
    tri(P(x1, prof[0]), P(x1, prof[i + 1]), P(x1, prof[i]));
  }
  // One quad per profile edge: bottom, back, flat strip, slope, front.
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i], b = prof[(i + 1) % prof.length];
    tri(P(x0, a), P(x1, a), P(x1, b));
    tri(P(x0, a), P(x1, b), P(x0, b));
  }
  // Make every face point outward (the wedge is convex, so outward = away from its center).
  const cx = type.w / 2, cy = height / 3, cz = type.d / 2;
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, qx, qy, qz] = pos.slice(i, i + 9);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (ax + bx + qx) / 3 - cx, my = (ay + by + qy) / 3 - cy, mz = (az + bz + qz) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
  }
  // Turn the r = 0 wedge into place, with the same mapping as turnRect / rotateItems.
  for (let i = 0; i < pos.length; i += 3) {
    const p = turnRect({ x: pos[i], z: pos[i + 2], w: 0, d: 0 }, type.w, type.d, r);
    pos[i] = p.x; pos[i + 2] = p.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals(); // non-indexed: one flat normal per face
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  wedges.set(key, geo);
  return geo;
}

/**
 * The one way to get any part's geometry: from its type, rotation r and the quality tier's
 * detail ({ studSegments, studBevel, bevel }; omit for full detail). studs: false gives the body
 * alone (the hero player draws studs separately). Ramps ignore detail (they have no bevels).
 */
export function getPartGeometry(type, r = 0, detail, { studs = true } = {}) {
  if (type.kind === 'ramp') return getRampGeometry(type, r);
  const f = footprint(type, r);
  if (studs && hasStuds(type)) return getBrickGeometry(f.w, f.d, type.h, detail);
  return getBrickBodyGeometry(f.w, f.d, type.h, detail?.bevel ?? 3);
}
