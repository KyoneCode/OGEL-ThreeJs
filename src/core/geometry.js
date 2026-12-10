import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLATE_HEIGHT, STUD_RADIUS, STUD_HEIGHT, GAP } from './constants.js';

const studGeos = new Map();

/** A single stud with a softly rounded top edge, base at y = 0. Fewer segments = cheaper. */
export function getStudGeometry(segments = 28) {
  if (studGeos.has(segments)) return studGeos.get(segments);
  const r = STUD_RADIUS, h = STUD_HEIGHT, b = 0.035; // bevel
  // Profile from the bottom edge up and inward so Lathe normals face outward.
  const pts = [new THREE.Vector2(r, 0)];
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * Math.PI / 2;
    pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, h - b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(0, h));
  const geo = new THREE.LatheGeometry(pts, segments);
  studGeos.set(segments, geo);
  return geo;
}

const cache = new Map();

/**
 * Merged geometry for a w x d brick with height h (plate units).
 * Origin is the bottom-left-front corner, so the brick spans
 * x: [0, w], y: [0, h * PLATE_HEIGHT], z: [0, d] (+ studs on top).
 */
export function getBrickGeometry(w, d, h) {
  const key = `${w}x${d}x${h}`;
  if (cache.has(key)) return cache.get(key);

  const height = h * PLATE_HEIGHT;
  const body = new RoundedBoxGeometry(w - GAP * 2, height - GAP, d - GAP * 2, 3, 0.035);
  body.translate(w / 2, (height - GAP) / 2, d / 2);

  const flat = (g) => (g.index ? g.toNonIndexed() : g);
  const parts = [flat(body)];
  const stud = flat(getStudGeometry());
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
