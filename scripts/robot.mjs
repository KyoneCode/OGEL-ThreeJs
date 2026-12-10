// Sample build: a friendly robot (16×16 plate).
import { canvas, C, P, B } from './voxel.mjs';

const { set, rect, build } = canvas(16);
rect(0, B, 5, 6, 6, 10, C.dgrey); rect(0, B, 9, 6, 10, 10, C.dgrey);       // feet
for (const y of [3, 6]) { rect(y, B, 5, 7, 6, 8, C.lgrey); rect(y, B, 9, 7, 10, 8, C.lgrey); } // legs
for (const y of [9, 12, 15]) rect(y, B, 5, 6, 10, 9, C.blue);              // body
set(12, B, 7, 9, C.red); set(12, B, 8, 9, C.yellow);                        // chest buttons
for (const x of [4, 11]) { set(9, B, x, 8, C.black); for (const y of [12, 15]) rect(y, B, x, 7, x, 8, C.lgrey); } // arms + hands
rect(18, B, 7, 7, 8, 8, C.dgrey);                                           // neck
for (const y of [21, 24]) rect(y, B, 5, 6, 10, 9, C.white);                 // head
set(24, B, 6, 9, C.yellow); set(24, B, 9, 9, C.yellow);                     // eyes
rect(21, B, 7, 9, 8, 9, C.black);                                           // mouth
rect(27, P, 5, 6, 10, 9, C.lgrey);                                          // head top
set(28, B, 7, 7, C.dgrey); set(31, B, 7, 7, C.red);                         // antenna
export default build();
