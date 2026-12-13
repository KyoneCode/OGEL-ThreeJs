import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BRICK_TYPES, PLATE_HEIGHT, STUD_HEIGHT, GAP, MIN_RAMP_LIP, footprint, hasStuds, canStackOn,
  rampProfile, rampHeightAt, partShadowBoxes,
} from '../src/core/constants.js';
import { normalizeBuild } from '../src/core/seed.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const ramps = BRICK_TYPES.filter((t) => t.kind === 'ramp');
const byId = Object.fromEntries(BRICK_TYPES.map((t) => [t.id, t]));

test('catalog: old entries keep their index, every part has a kind', () => {
  const ids = ['brick-1x1', 'brick-1x2', 'brick-1x4', 'brick-2x2', 'brick-2x4',
    'plate-1x1', 'plate-1x2', 'plate-1x4', 'plate-2x2', 'plate-2x4',
    'tile-1x1', 'tile-1x2', 'tile-1x4', 'tile-2x2', 'tile-2x4',
    'ramp-low', 'ramp-high', 'ramp-1x1', 'ramp-low-2w', 'ramp-high-2w', 'ramp-steep', 'ramp-steep-2w'];
  assert.deepEqual(BRICK_TYPES.map((t) => t.id), ids);
  for (const t of BRICK_TYPES) assert.ok(['brick', 'plate', 'tile', 'ramp'].includes(t.kind), t.id);
  for (const t of BRICK_TYPES) assert.equal(hasStuds(t), t.kind === 'brick' || t.kind === 'plate', t.id);
  for (const t of BRICK_TYPES) assert.equal(canStackOn(t), hasStuds(t), t.id);
  for (const t of BRICK_TYPES.filter((t) => t.kind === 'tile')) assert.equal(t.h, 1, t.id);
});

test('ramp profiles: lip and flat strip', () => {
  // [lip, flat strip length along d]
  const want = {
    'ramp-low': [0.12, 0.2], 'ramp-high': [0.12, 0.2], 'ramp-1x1': [0.2, 0],
    'ramp-low-2w': [0.12, 0.2], 'ramp-high-2w': [0.12, 0.2], 'ramp-steep': [0.12, 0.1], 'ramp-steep-2w': [0.12, 0.1],
  };
  for (const [id, [lip, flat]] of Object.entries(want)) {
    const t = byId[id], p = rampProfile(t);
    near(p.lip, lip, `${id} lip`);
    near(t.d - p.slopeEnd, flat, `${id} flat strip`);
    near(p.height, t.h * PLATE_HEIGHT, `${id} height`);
    near(rampHeightAt(t, 0), p.lip, `${id} low edge`);
    near(rampHeightAt(t, t.d), p.height, `${id} back edge`);
    assert.ok(p.lip >= MIN_RAMP_LIP - 1e-9, `${id} lip at least MIN_RAMP_LIP`);
  }
});

test('ramps share two rise values: shallow 0.6, steep 1.2', () => {
  assert.deepEqual([...new Set(ramps.map((t) => t.rise))].sort(), [0.6, 1.2]);
  for (const t of ramps) near(rampProfile(t).rise, t.rise, t.id);
  for (const id of ['ramp-steep', 'ramp-steep-2w']) assert.equal(byId[id].rise, 1.2, id);
});

test('ramp slope clears the studs it sits on', () => {
  // A ramp sits on studs: each one is STUD_HEIGHT tall over [k + 0.2, k + 0.8] along d. The slope's
  // underside is hollow, so its top (inset by GAP like every part) must stay above every stud.
  for (const t of ramps) {
    for (let k = 0; k < t.d; k++) {
      for (let s = k + 0.2; s <= k + 0.8 + 1e-9; s += 0.05) {
        const top = rampHeightAt(t, s) - GAP;
        assert.ok(top >= STUD_HEIGHT + 0.02 - 1e-9, `${t.id} at ${s.toFixed(2)}: ${top.toFixed(3)} too low`);
      }
    }
  }
});

test('fake-shadow strips cover the footprint and climb uphill in all 4 rotations', () => {
  const dirs = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // uphill (x, z) per r: +z turned like rotateItems
  for (const t of ramps) {
    for (let r = 0; r < 4; r++) {
      const f = footprint(t, r), x = 3, z = 5, y = 2;
      const strips = partShadowBoxes(t, r, x, z, y);
      assert.equal(strips.length, t.d, `${t.id} r${r} strip count`);
      const cells = new Set();
      for (const s of strips) {
        assert.ok(s.x >= x && s.z >= z && s.x + s.w <= x + f.w && s.z + s.d <= z + f.d, `${t.id} r${r} inside`);
        for (let i = 0; i < s.w; i++) for (let j = 0; j < s.d; j++) {
          const key = `${s.x + i},${s.z + j}`;
          assert.ok(!cells.has(key), `${t.id} r${r} overlap at ${key}`);
          cells.add(key);
        }
      }
      assert.equal(cells.size, f.w * f.d, `${t.id} r${r} covers footprint`);
      const [dx, dz] = dirs[r];
      for (let k = 1; k < strips.length; k++) {
        const a = strips[k - 1], b = strips[k];
        assert.ok(b.top > a.top, `${t.id} r${r} tops increase`);
        assert.equal((b.x - a.x) * dx + (b.z - a.z) * dz, 1, `${t.id} r${r} strip ${k} is one stud uphill`);
      }
      near(strips[0].top, y * PLATE_HEIGHT + rampProfile(t).lip, `${t.id} r${r} first strip at lip`);
    }
  }
  const tile = byId['tile-2x4'];
  assert.deepEqual(partShadowBoxes(tile, 1, 1, 2, 0), [{ x: 1, z: 2, w: 4, d: 2, top: PLATE_HEIGHT }]);
});

test('a part index from a newer version is refused with a clear message', () => {
  const t = BRICK_TYPES.length;
  assert.throws(() => normalizeBuild({ size: 20, bricks: [{ t, c: 0, x: 0, z: 0, y: 0, r: 0 }] }),
    { message: 'Brick 1 uses a part from a newer version of Brick Builder' });
  assert.doesNotThrow(() => normalizeBuild({ size: 20, bricks: [{ t: t - 1, c: 0, x: 0, z: 0, y: 0, r: 0 }] }));
});
