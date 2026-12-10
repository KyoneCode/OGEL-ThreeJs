// Shared dimensions, brick catalog and color palette.
// One world unit = one stud pitch (8 mm in real life).

export const GRID_SIZE = 20;            // baseplate is GRID_SIZE x GRID_SIZE studs
export const PLATE_HEIGHT = 0.4;        // 3.2 mm
export const BRICK_HEIGHT = 1.2;        // 9.6 mm = 3 plates
export const STUD_RADIUS = 0.3;         // 4.8 mm diameter
export const STUD_HEIGHT = 0.2;         // ~1.7 mm
export const GAP = 0.012;               // tiny gap between neighbours so seams read
export const MAX_LEVEL = 90;            // max stack height in plate units

// Catalog order is part of the seed format (step 2): only ever append.
// w = studs along X, d = studs along Z, h = height in plate units.
export const BRICK_TYPES = [
  { id: 'brick-1x1', label: '1×1', w: 1, d: 1, h: 3 },
  { id: 'brick-1x2', label: '1×2', w: 1, d: 2, h: 3 },
  { id: 'brick-1x4', label: '1×4', w: 1, d: 4, h: 3 },
  { id: 'brick-2x2', label: '2×2', w: 2, d: 2, h: 3 },
  { id: 'brick-2x4', label: '2×4', w: 2, d: 4, h: 3 },
  { id: 'plate-1x1', label: '1×1', w: 1, d: 1, h: 1 },
  { id: 'plate-1x2', label: '1×2', w: 1, d: 2, h: 1 },
  { id: 'plate-1x4', label: '1×4', w: 1, d: 4, h: 1 },
  { id: 'plate-2x2', label: '2×2', w: 2, d: 2, h: 1 },
  { id: 'plate-2x4', label: '2×4', w: 2, d: 4, h: 1 },
];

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
