// Shared dimensions, brick catalog and color palette.
// One world unit = one stud pitch (8 mm in real life).

export const GRID_SIZE = 20;            // baseplate is GRID_SIZE x GRID_SIZE studs
export const PLATE_HEIGHT = 0.4;        // 3.2 mm
export const STUD_RADIUS = 0.3;         // 4.8 mm diameter
export const STUD_HEIGHT = 0.2;         // ~1.7 mm
export const GAP = 0.012;               // tiny gap between neighbours so seams read
export const MAX_LEVEL = 90;            // max stack height in plate units

// Catalog order is part of the seed format (step 2): only ever append.
// w = studs along X, d = studs along Z, h = height in plate units.
// kind: 'brick' | 'plate' (studs on top, parts stack on them), 'tile' (smooth, nothing stacks on
// it) or 'ramp' (studless wedge; at r = 0 its slope rises along d from the front, z = 0, to the
// back). Ramps also carry rise: world units gained per stud of run (see rampProfile).
const SHALLOW = 0.6, STEEP = 1.2; // ≈31° and ≈50°
export const BRICK_TYPES = [
  { id: 'brick-1x1', kind: 'brick', label: '1×1', w: 1, d: 1, h: 3 },
  { id: 'brick-1x2', kind: 'brick', label: '1×2', w: 1, d: 2, h: 3 },
  { id: 'brick-1x4', kind: 'brick', label: '1×4', w: 1, d: 4, h: 3 },
  { id: 'brick-2x2', kind: 'brick', label: '2×2', w: 2, d: 2, h: 3 },
  { id: 'brick-2x4', kind: 'brick', label: '2×4', w: 2, d: 4, h: 3 },
  { id: 'plate-1x1', kind: 'plate', label: '1×1', w: 1, d: 1, h: 1 },
  { id: 'plate-1x2', kind: 'plate', label: '1×2', w: 1, d: 2, h: 1 },
  { id: 'plate-1x4', kind: 'plate', label: '1×4', w: 1, d: 4, h: 1 },
  { id: 'plate-2x2', kind: 'plate', label: '2×2', w: 2, d: 2, h: 1 },
  { id: 'plate-2x4', kind: 'plate', label: '2×4', w: 2, d: 4, h: 1 },
  { id: 'tile-1x1', kind: 'tile', label: '1×1', w: 1, d: 1, h: 1 },
  { id: 'tile-1x2', kind: 'tile', label: '1×2', w: 1, d: 2, h: 1 },
  { id: 'tile-1x4', kind: 'tile', label: '1×4', w: 1, d: 4, h: 1 },
  { id: 'tile-2x2', kind: 'tile', label: '2×2', w: 2, d: 2, h: 1 },
  { id: 'tile-2x4', kind: 'tile', label: '2×4', w: 2, d: 4, h: 1 },
  { id: 'ramp-low', kind: 'ramp', label: '1×2', w: 1, d: 2, h: 3, rise: SHALLOW },
  { id: 'ramp-high', kind: 'ramp', label: '1×4 tall', w: 1, d: 4, h: 6, rise: SHALLOW },
  { id: 'ramp-1x1', kind: 'ramp', label: '1×1', w: 1, d: 1, h: 2, rise: SHALLOW },
  { id: 'ramp-low-2w', kind: 'ramp', label: '2×2', w: 2, d: 2, h: 3, rise: SHALLOW },
  { id: 'ramp-high-2w', kind: 'ramp', label: '2×4 tall', w: 2, d: 4, h: 6, rise: SHALLOW },
  { id: 'ramp-steep', kind: 'ramp', label: '1×1 steep', w: 1, d: 1, h: 3, rise: STEEP },
  { id: 'ramp-steep-2w', kind: 'ramp', label: '2×1 steep', w: 2, d: 1, h: 3, rise: STEEP },
];

/** Display names of the part families, in palette order. */
export const KIND_NAMES = { brick: 'Brick', plate: 'Plate', tile: 'Tile', ramp: 'Ramp' };

/** Bricks and plates have studs; tiles and ramps are smooth. */
export const hasStuds = (type) => type.kind === 'brick' || type.kind === 'plate';

/** Can a part be placed on top of this one? Only on studs. */
export const canStackOn = hasStuds;

// Palette order is also part of the seed format: only ever append.
export const COLORS = [
  { name: 'White',      hex: '#f4f4f1' },
  { name: 'Light grey', hex: '#a0a5a9' },
  { name: 'Dark grey',  hex: '#5b5e5c' },
  { name: 'Black',      hex: '#1b1f23' },
  { name: 'Red',        hex: '#c91a09' },
  { name: 'Orange',     hex: '#fe8a18' },
  { name: 'Yellow',     hex: '#f5cd2f' },
  { name: 'Green',      hex: '#237841' },
  { name: 'Blue',       hex: '#0055bf' },
  { name: 'Tan',        hex: '#e4cd9e' },
];

export const BASEPLATE_COLOR = '#3f8f3f';

/** Footprint of a brick type after rotation r (0..3, quarter turns). */
export function footprint(type, r) {
  return (r & 1) ? { w: type.d, d: type.w } : { w: type.w, d: type.d };
}

/* ------------------------------------------------------------ ramps (pure: no three.js) */

/** Thinnest front edge a ramp may have, so studs under its first row stay buried. */
export const MIN_RAMP_LIP = 0.12;

/**
 * Side profile of a ramp at r = 0, along its run s in [0, d] (studs, from the low front edge):
 * a vertical lip at the front, a slope rising `rise` per stud until full height, then a flat strip
 * to the back if any run is left. All heights in world units above the ramp's bottom.
 */
export function rampProfile(type) {
  const height = type.h * PLATE_HEIGHT;
  const rise = type.rise;
  const lip = Math.max(MIN_RAMP_LIP, height - rise * type.d);
  const slopeEnd = Math.min(type.d, (height - lip) / rise);
  return { lip, rise, slopeEnd, height };
}

/** Height of a ramp's top surface at run position s (studs from the front edge). */
export function rampHeightAt(type, s) {
  const { lip, rise, slopeEnd, height } = rampProfile(type);
  return s >= slopeEnd ? height : lip + rise * Math.max(0, s);
}

/**
 * Turn a rectangle inside a part's r = 0 footprint (W x D) by r quarter turns, the same way
 * rotateItems turns parts ((x, z) -> (-z, x)), and return it inside the turned footprint.
 */
export function turnRect(rect, W, D, r) {
  let { x, z, w, d } = rect;
  for (let i = 0; i < (r & 3); i++) {
    [x, z, w, d] = [D - (z + d), x, d, w];
    [W, D] = [D, W];
  }
  return { x, z, w, d };
}

/**
 * Columns for the fake-shadow height map: { x, z, w, d, top } in plate studs (x, z) and world
 * units (top). One box per part, except ramps: 1-stud strips along the run, each as tall as the
 * profile at its LOW edge, so a slope never sits below its own column and darkens itself.
 */
export function partShadowBoxes(type, r, x, z, y) {
  const base = y * PLATE_HEIGHT;
  if (type.kind !== 'ramp') {
    const f = footprint(type, r);
    return [{ x, z, w: f.w, d: f.d, top: base + type.h * PLATE_HEIGHT }];
  }
  const out = [];
  for (let k = 0; k < type.d; k++) {
    const s = turnRect({ x: 0, z: k, w: type.w, d: 1 }, type.w, type.d, r);
    out.push({ x: x + s.x, z: z + s.z, w: s.w, d: s.d, top: base + rampHeightAt(type, k) });
  }
  return out;
}
