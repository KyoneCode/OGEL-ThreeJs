// Sample build: a rocket on its launch pad with a service tower (16×16 plate).
import { canvas, C, P, B } from './voxel.mjs';

const { set, del, rect, ring, build } = canvas(16);
rect(0, P, 2, 2, 13, 13, C.dgrey);                       // launch pad
ring(1, P, 3, 3, 12, 12, C.yellow);                      // pad markings
const body = (y, c) => { rect(y, B, 6, 6, 9, 9, c); for (const [x, z] of [[6, 6], [9, 6], [6, 9], [9, 9]]) del(y, B, x, z); };
for (let i = 0; i < 8; i++) body(1 + i * 3, i === 3 ? C.red : C.white);
for (const y of [13, 16]) rect(y, B, 7, 9, 8, 9, C.blue);   // windows
for (const y of [1, 4]) { rect(y, B, 5, 7, 5, 8, C.red); rect(y, B, 10, 7, 10, 8, C.red); rect(y, B, 7, 5, 8, 5, C.red); rect(y, B, 7, 10, 8, 10, C.red); } // fins
body(25, C.red); rect(28, B, 7, 7, 8, 8, C.red); set(31, B, 7, 7, C.white); // nose
for (let y = 1; y <= 22; y += 3) set(y, B, 12, 7, C.lgrey);   // service tower
rect(16, P, 10, 7, 11, 7, C.lgrey); rect(25, P, 11, 6, 13, 8, C.orange);  // arm + tower light
for (const [x, z] of [[3, 12], [12, 3]]) { set(1, P, x, z, C.dgrey); for (const y of [2, 5]) set(y, B, x, z, C.black); set(8, P, x, z, C.yellow); } // pad lights
export default build();
