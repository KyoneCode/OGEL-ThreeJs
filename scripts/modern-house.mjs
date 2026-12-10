// Sample build: a modern two-storey house with a garage, car, pool and garden on a 40×40 plate.
import { canvas, C, P, B } from './voxel.mjs';

const SIZE = 40;
const { set, del, rect, ring, build: finish } = canvas(SIZE);
const BR = [1, 4, 7, 10]; // ground-floor brick rows
const UP = [14, 17, 20, 23]; // upper-floor brick rows

/* ---------- ground (plates at y=0) */
rect(0, P, 0, 36, 39, 39, C.black);                 // road
rect(0, P, 0, 34, 39, 35, C.lgrey);                 // sidewalk
rect(0, P, 3, 24, 12, 33, C.dgrey);                 // driveway
rect(0, P, 16, 24, 17, 33, C.lgrey);                // front path
rect(0, P, 13, 24, 33, 25, C.lgrey);                // front patio strip
rect(0, P, 33, 9, 38, 25, C.lgrey);                 // side terrace
ring(0, P, 22, 27, 33, 32, C.white); rect(0, P, 23, 28, 32, 31, C.blue); // pool
for (let x = 1; x < SIZE; x += 4) rect(1, P, x, 37, x + 1, 37, C.white); // road markings
rect(0, P, 3, 12, 12, 23, C.lgrey);                 // foundations (so walls sit on the same level as the paving)
rect(0, P, 13, 9, 32, 23, C.lgrey);

/* ---------- garage: x 3..12, z 12..23 */
for (const y of BR) ring(y, B, 3, 12, 12, 23, C.dgrey);
for (const y of [1, 4, 7]) rect(y, B, 4, 23, 11, 23, C.lgrey); // garage door
rect(13, P, 2, 11, 12, 24, C.dgrey);                // flat roof
rect(14, P, 2, 11, 12, 11, C.white); rect(14, P, 2, 24, 12, 24, C.white); rect(14, P, 2, 12, 2, 23, C.white); // roof trim
set(14, B, 3, 22, C.green); set(14, B, 11, 22, C.green); // roof planters

/* ---------- main house ground floor: x 13..32, z 9..23 */
for (const y of BR) ring(y, B, 13, 9, 32, 23, C.white);
for (const y of [1, 4, 7]) rect(y, B, 16, 23, 17, 23, C.tan);   // front door
for (const y of [4, 7]) {
  rect(y, B, 20, 23, 30, 23, C.black);              // big front glazing
  rect(y, B, 32, 12, 32, 20, C.black);              // side glazing
  rect(y, B, 16, 9, 29, 9, C.black);                // back glazing
}
rect(1, B, 20, 23, 30, 23, C.dgrey);                // window sill row
for (const y of BR) set(y, B, 35, 23, C.black), set(y, B, 35, 10, C.black); // columns under the cantilever
rect(13, P, 12, 8, 36, 24, C.dgrey);                // floor slab, cantilevered right

/* ---------- upper floor: x 16..35, z 10..22, wood cladding */
for (const y of UP) ring(y, B, 16, 10, 35, 22, C.tan);
for (const y of [17, 20]) {
  rect(y, B, 18, 22, 33, 22, C.black);              // window band
  rect(y, B, 35, 12, 35, 20, C.black);
  rect(y, B, 20, 10, 31, 10, C.black);
  rect(y, B, 16, 13, 16, 19, C.black);
}
rect(26, P, 15, 9, 36, 23, C.white);                // roof, overhanging
rect(27, P, 17, 11, 21, 14, C.lgrey);               // roof units
rect(27, P, 28, 13, 33, 18, C.black);               // solar panels

/* ---------- car in the driveway: x 6..9, z 26..31 */
for (const [x, z] of [[6, 27], [9, 27], [6, 30], [9, 30]]) set(1, B, x, z, C.black);
rect(4, B, 6, 26, 9, 31, C.red);
set(4, B, 6, 31, C.yellow); set(4, B, 9, 31, C.yellow);   // headlights (front faces the street)
set(4, B, 6, 26, C.orange); set(4, B, 9, 26, C.orange);   // tail lights
rect(7, B, 6, 27, 9, 29, C.black);                         // windows
rect(10, P, 6, 27, 9, 29, C.red);                          // roof

/* ---------- garden */
const tree = (cx, cz) => {
  set(0, P, cx, cz, C.dgrey);
  for (const y of [1, 4, 7]) set(y, B, cx, cz, C.tan);
  for (const y of [10, 13]) { rect(y, B, cx - 1, cz - 1, cx + 2, cz + 2, C.green); for (const [dx, dz] of [[-1, -1], [2, -1], [-1, 2], [2, 2]]) del(y, B, cx + dx, cz + dz); }
  rect(16, B, cx, cz, cx + 1, cz + 1, C.green);
};
tree(4, 4); tree(35, 4); tree(37, 28); tree(1, 28);
rect(0, P, 0, 0, 39, 1, C.green); for (const y of [1, 4]) rect(y, B, 0, 0, 39, 1, C.green); // back hedge
for (const x of [0, 39]) { rect(0, P, x, 2, x, 33, C.white); rect(1, B, x, 2, x, 33, C.white); } // side fences
for (const x of [13, 19, 38]) { set(0, P, x, 33, C.dgrey); for (const y of [1, 4, 7]) set(y, B, x, 33, C.black); set(10, B, x, 33, C.yellow); } // lamps
for (const x of [13, 30]) { rect(1, B, x, 24, x + 1, 25, C.green); set(4, P, x, 24, C.orange); set(4, P, x + 1, 25, C.red); } // shrubs with flowers
set(0, P, 15, 33, C.dgrey); set(1, B, 15, 33, C.dgrey); set(4, B, 15, 33, C.blue);      // mailbox
rect(1, P, 35, 13, 36, 16, C.white); rect(1, P, 35, 18, 36, 21, C.white); // sun loungers
rect(2, B, 35, 13, 36, 13, C.white); rect(2, B, 35, 18, 36, 18, C.white);
for (let x = 18; x <= 32; x += 2) set(0, P, x, 26, C.green);  // little garden border

export default finish();
