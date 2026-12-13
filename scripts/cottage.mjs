// Sample build: a cottage with a stepped ramp roof, tiled floor, porch and paths, a dog house and
// a garden on a 32×32 plate. Every part sits on studs, nothing overlaps (see check.mjs).
import { BRICK_TYPES } from '../src/core/constants.js';
import { canvas, C, P, B, T } from './voxel.mjs';

const SIZE = 32;
const id = (name) => BRICK_TYPES.findIndex((t) => t.id === name);
const RAMP_HIGH_2W = id('ramp-high-2w'), RAMP_LOW_2W = id('ramp-low-2w'), RAMP_STEEP_2W = id('ramp-steep-2w'), RAMP_1X1 = id('ramp-1x1');
const { set, del, rect, ring, part, build: finish } = canvas(SIZE);

// House: x 8..23, z 8..15 (front wall at z 15 faces the street at the bottom of the plate).
const X0 = 8, X1 = 23, Z0 = 8, Z1 = 15;
const ROWS = [0, 3, 6, 9];

/* ---------- walls with a door and windows */
for (const y of ROWS) ring(y, B, X0, Z0, X1, Z1, C.white);
for (const y of [0, 3, 6]) rect(y, B, 15, Z1, 16, Z1, C.tan);          // front door
for (const y of [3, 6]) {
  for (const [a, b] of [[10, 12], [19, 21]]) for (let x = a; x <= b; x++) del(y, B, x, Z1);  // front windows
  for (const [a, b] of [[10, 12], [19, 21]]) for (let x = a; x <= b; x++) del(y, B, x, Z0);  // back windows
  for (const x of [X0, X1]) for (let z = 10; z <= 13; z++) del(y, B, x, z);               // side windows
}
for (const [a, b] of [[10, 12], [19, 21]]) { rect(3, T, a, Z1, b, Z1, C.white); rect(3, T, a, Z0, b, Z0, C.white); } // sills
for (const x of [X0, X1]) rect(3, T, x, 10, x, 13, C.white);

/* ---------- inside: a tiled floor */
rect(0, T, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, C.tan);

/* ---------- roof: beams from each long wall, two ramp courses and a ramp ridge */
rect(12, B, X0, Z0, X1, 11, C.tan);                            // beams resting on the back wall
rect(12, B, X0, 12, X1, Z1, C.tan);                            // and on the front wall
for (const y of [15, 18]) rect(y, B, X0, 10, X1, 13, C.white); // gable core under the ridge
for (let x = X0; x <= X1; x += 2) {
  part(RAMP_HIGH_2W, C.red, x, 6, 15, 0);                      // back slope (overhangs the wall by 2)
  part(RAMP_HIGH_2W, C.red, x, 14, 15, 2);                     // front slope
  if (x !== 20) part(RAMP_LOW_2W, C.red, x, 10, 21, 0);       // ridge (the chimney takes x 20 at the back)
  part(RAMP_LOW_2W, C.red, x, 12, 21, 2);
}
for (const y of [21, 24]) rect(y, B, 20, 10, 21, 11, C.dgrey);  // chimney
rect(27, T, 20, 10, 21, 11, C.black);                           // its smooth cap

/* ---------- porch, path and driveway */
rect(0, P, 13, 16, 18, 17, C.lgrey);                            // porch slab
rect(1, T, 13, 16, 18, 17, C.lgrey);                            // smooth porch top
for (let z = 18; z <= 31; z++) rect(0, T, 15, z, 16, z, z % 2 ? C.lgrey : C.white); // front path
rect(0, T, 2, 18, 6, 31, C.dgrey);                              // driveway

/* ---------- picket fence along the street, with a gap for the path and the driveway */
for (let x = 0; x < SIZE; x++) {
  if ((x >= 14 && x <= 17) || (x >= 2 && x <= 6)) continue;
  set(0, P, x, 29, C.white);
  if (x % 2 === 0) set(1, B, x, 29, C.white);
}

/* ---------- dog house: x 25..28, z 18..21, steep ramp roof */
ring(0, B, 25, 18, 28, 21, C.tan); del(0, B, 26, 21); del(0, B, 27, 21); // doorway at the front
rect(3, P, 25, 18, 28, 21, C.tan);                              // floor of the roof
for (const x of [25, 27]) { part(RAMP_STEEP_2W, C.blue, x, 18, 4, 0); part(RAMP_STEEP_2W, C.blue, x, 21, 4, 2); }
rect(4, B, 25, 19, 28, 20, C.blue);                             // ridge between the two steep ramps
rect(7, T, 25, 19, 28, 20, C.blue);

/* ---------- garden */
const tree = (cx, cz) => {
  for (const y of [0, 3, 6]) rect(y, B, cx, cz, cx + 1, cz + 1, C.tan);
  rect(9, P, cx - 1, cz - 1, cx + 2, cz + 2, C.green);          // a plate spreads the crown over the trunk
  for (const y of [10, 13]) { rect(y, B, cx - 1, cz - 1, cx + 2, cz + 2, C.green); for (const [dx, dz] of [[-1, -1], [2, -1], [-1, 2], [2, 2]]) del(y, B, cx + dx, cz + dz); }
  rect(16, B, cx, cz, cx + 1, cz + 1, C.green);
};
tree(3, 4); tree(27, 3); tree(28, 25);
for (const [x0, x1] of [[9, 13], [18, 22]]) {                   // flower beds in front of the house
  rect(0, P, x0, 18, x1, 19, C.tan);
  for (let x = x0; x <= x1; x++) set(1, P, x, 18 + (x % 2), [C.red, C.yellow, C.orange][x % 3]);
}
for (let z = 9; z <= 14; z += 2) part(RAMP_1X1, C.green, 7, z, 0, 3); // a little row of bushes by the left wall
rect(0, B, 24, 9, 24, 14, C.green);                             // hedge by the right wall
rect(0, P, 10, 3, 21, 4, C.lgrey); rect(1, T, 10, 3, 21, 4, C.lgrey); // back terrace
for (const x0 of [12, 18]) {                                    // two benches standing on the slab
  for (const x of [x0, x0 + 1]) del(1, T, x, 3);
  rect(1, B, x0, 3, x0 + 1, 3, C.tan); rect(4, T, x0, 3, x0 + 1, 3, C.tan);
}

export default finish();
