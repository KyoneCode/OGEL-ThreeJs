import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeSeed, decodeSeed, buildToJSON, buildFromJSON, SEED_PREFIX } from '../src/core/seed.js';
import { BRICK_TYPES } from '../src/core/constants.js';

const rand = (n) => Math.floor(Math.random() * n);
function randomBuild(size, count) {
  const bricks = [];
  for (let i = 0; i < count; i++) {
    const t = rand(BRICK_TYPES.length), r = rand(4);
    bricks.push({ t, c: rand(10), r, x: rand(size - 4), z: rand(size - 4), y: rand(60) });
  }
  return { size, bricks };
}

test('round-trips builds of many sizes, order preserved', async () => {
  for (const [size, count] of [[20, 0], [20, 1], [20, 50], [20, 400], [64, 300], [500, 200], [4000, 50]]) {
    const build = randomBuild(size, count);
    const seed = await encodeSeed(build);
    assert.ok(seed.startsWith(SEED_PREFIX));
    assert.match(seed, /^bb1\.[A-Za-z0-9_-]+$/);
    assert.deepEqual(await decodeSeed(seed), build);
  }
});

test('seed length is small for typical builds', async () => {
  const b = randomBuild(20, 100);
  const seed = await encodeSeed(b);
  console.log(`100 random bricks on 20x20 -> ${seed.length} chars`);
  assert.ok(seed.length < 700);
});

test('rejects garbage with readable errors', async () => {
  await assert.rejects(decodeSeed('hello'), /not a Brick Builder seed/);
  await assert.rejects(decodeSeed('bb2.AAAA'), /newer version/);
  await assert.rejects(decodeSeed('bb1.!!'), /characters/);
  await assert.rejects(decodeSeed('bb1.'), /empty/);
  const good = await encodeSeed(randomBuild(20, 3));
  await assert.rejects(decodeSeed(good.slice(0, -3)), /cut off|damaged|outside|unknown|extra/);
  await assert.rejects(encodeSeed({ size: 20, bricks: [{ t: 4, c: 0, x: 19, z: 0, y: 0, r: 0 }] }), /outside/);
  await assert.rejects(encodeSeed({ size: 20, bricks: [{ t: 99, c: 0, x: 0, z: 0, y: 0, r: 0 }] }), /Brick 1 uses a part from a newer version of Brick Builder/);
});

test('JSON round-trip', async () => {
  const b = randomBuild(32, 40);
  assert.deepEqual(buildFromJSON(buildToJSON(b)), b);
  assert.throws(() => buildFromJSON('{"format":"other"}'), /not a Brick Builder file/);
});

test('hard limits stop impossible and bomb seeds before they render', async () => {
  const { LIMITS } = await import('../src/core/seed.js');
  const b64 = (u8) => Buffer.from(u8).toString('base64url');
  const varint = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
  // 14-character seed asking for a 1e9 x 1e9 plate
  await assert.rejects(decodeSeed('bb1.' + b64(Uint8Array.from([0, ...varint(1e9), 0]))), /more than any browser/);
  // compressed bomb: 800k bricks in ~8 KB
  const one = [16, 0, 0, 0, 0];
  const body = Uint8Array.from([20, ...varint(800000), ...Array.from({ length: 800000 }, () => one).flat()]);
  const packed = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  await assert.rejects(decodeSeed('bb1.' + b64(Uint8Array.from([1, ...packed]))), /more than any browser|far more data/);
  // decompression bomb: 64 MB of zeros
  const zeros = new Uint8Array(64 * 1024 * 1024);
  const z = new Uint8Array(await new Response(new Blob([zeros]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  await assert.rejects(decodeSeed('bb1.' + b64(Uint8Array.from([1, ...z]))), /far more data/);
  // absurd height
  await assert.rejects(decodeSeed('bb1.' + b64(Uint8Array.from([0, 20, 1, 16, 0, 0, 0, ...varint(2 ** 40)]))), /too large|far above/);
  assert.ok(LIMITS.WARN.size < LIMITS.HARD.size);
});

test('heavy-but-possible builds decode and are flagged for a warning', async () => {
  const { heavyBuildWarnings } = await import('../src/core/seed.js');
  const big = { size: 2000, bricks: [{ t: 0, c: 0, x: 0, z: 0, y: 0, r: 0 }] };
  const back = await decodeSeed(await encodeSeed(big));
  assert.equal(back.size, 2000);
  assert.equal(heavyBuildWarnings(back).length, 1);
  assert.equal(heavyBuildWarnings({ size: 20, bricks: [] }).length, 0);
});
