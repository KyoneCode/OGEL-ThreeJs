// Tiny helper for scripted builds: paint cells layer by layer, then tile each layer with the
// biggest pieces that fit. Used by the sample-build scripts in this folder.
import { normalizeBuild } from '../src/core/seed.js';

export const C = { white: 0, lgrey: 1, dgrey: 2, black: 3, red: 4, orange: 5, yellow: 6, green: 7, blue: 8, tan: 9 };
export const P = 1, B = 3; // plate / brick height in plates
export const T = 'tile'; // a tile layer: plate height, smooth top (nothing can rest on it alone)

export function canvas(size) {
  const layers = new Map(); // "y:h" -> Map("x,z" -> color)
  const layer = (y, h) => { const k = `${y}:${h}`; if (!layers.has(k)) layers.set(k, new Map()); return layers.get(k); };
  const set = (y, h, x, z, c) => { if (x >= 0 && z >= 0 && x < size && z < size) layer(y, h).set(`${x},${z}`, c); };
  const del = (y, h, x, z) => layer(y, h).delete(`${x},${z}`);
  const rect = (y, h, x0, z0, x1, z1, c) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) set(y, h, x, z, c); };
  const ring = (y, h, x0, z0, x1, z1, c) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) set(y, h, x, z, c); };

  // [w along x, d along z, catalog index (brick), rotation]
  const SHAPES = [[2, 4, 4, 0], [4, 2, 4, 1], [1, 4, 2, 0], [4, 1, 2, 1], [2, 2, 3, 0], [1, 2, 1, 0], [2, 1, 1, 1], [1, 1, 0, 0]];
  const ALT = [SHAPES[1], SHAPES[0], SHAPES[3], SHAPES[2], SHAPES[4], SHAPES[6], SHAPES[5], SHAPES[7]];
  function build() {
    const bricks = [];
    let li = 0;
    for (const [key, cells] of [...layers].sort((a, b) => parseInt(a[0]) - parseInt(b[0]))) {
      const [ys, hs] = key.split(':');
      const y = Number(ys), h = hs === T ? P : Number(hs);
      const offset = hs === T ? 10 : h === P ? 5 : 0; // catalog: bricks 0-4, plates 5-9, tiles 10-14
      const done = new Set();
      const shapes = li++ % 2 ? ALT : SHAPES; // alternate for a staggered, bonded look
      const keys = [...cells.keys()].map((k) => k.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      for (const [x, z] of keys) {
        if (done.has(`${x},${z}`)) continue;
        const c = cells.get(`${x},${z}`);
        for (const [w, d, t, r] of shapes) {
          let fits = true;
          for (let i = 0; i < w && fits; i++) for (let j = 0; j < d && fits; j++) {
            const k = `${x + i},${z + j}`;
            if (cells.get(k) !== c || done.has(k)) fits = false;
          }
          if (!fits) continue;
          for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) done.add(`${x + i},${z + j}`);
          bricks.push({ t: t + offset, c, x, z, y, r });
          break;
        }
      }
    }
    return normalizeBuild({ size, bricks: [...bricks, ...extra] });
  }
  // Parts placed as-is (ramps, or anything the layer tiler shouldn't touch): { t, c, x, z, y, r }.
  const extra = [];
  const part = (t, c, x, z, y, r = 0) => extra.push({ t, c, x, z, y, r });
  return { set, del, rect, ring, part, build };
}
