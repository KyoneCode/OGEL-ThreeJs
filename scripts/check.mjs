// Checks a scripted build the way the builder places parts: no two parts share space, and every
// part above the baseplate rests on at least one stud (a brick or plate right under it; tiles and
// ramps alone don't hold anything). Returns a list of problems, empty when the build is clean.
import { BRICK_TYPES, footprint, canStackOn } from '../src/core/constants.js';

export function checkBuild({ bricks }) {
  const box = (b) => { const t = BRICK_TYPES[b.t], f = footprint(t, b.r); return { x0: b.x, x1: b.x + f.w, z0: b.z, z1: b.z + f.d, y0: b.y, y1: b.y + t.h, t }; };
  const boxes = bricks.map(box);
  const flat = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  const problems = [];
  boxes.forEach((a, i) => {
    let held = a.y0 === 0;
    boxes.forEach((b, j) => {
      if (i === j || !flat(a, b)) return;
      if (j > i && a.y0 < b.y1 && b.y0 < a.y1) problems.push(`parts ${i + 1} and ${j + 1} overlap`);
      if (b.y1 === a.y0 && canStackOn(b.t)) held = true;
    });
    if (!held) problems.push(`part ${i + 1} (${a.t.id} at ${a.x0},${a.y0},${a.z0}) has no stud under it`);
  });
  return problems;
}
