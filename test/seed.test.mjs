import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeSeed, decodeSeed, buildToJSON, buildFromJSON, SEED_PREFIX } from '../src/core/seed.js';

const rand = (n) => Math.floor(Math.random() * n);
function randomBuild(size, count) {
  const bricks = [];
  for (let i = 0; i < count; i++) {
    const t = rand(10), r = rand(4);
    bricks.push({ t, c: rand(10), r, x: rand(size - 4), z: rand(size - 4), y: rand(60) });
  }
  return { size, bricks };
}

test('round-trips builds of many sizes, order preserved', async () => {
  for (const [size, count] of [[20, 0], [20, 1], [20, 50], [20, 400], [64, 300], [500, 200], [5000, 50]]) {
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
  await assert.rejects(encodeSeed({ size: 20, bricks: [{ t: 99, c: 0, x: 0, z: 0, y: 0, r: 0 }] }), /unknown brick type/);
});

test('JSON round-trip', async () => {
  const b = randomBuild(32, 40);
  assert.deepEqual(buildFromJSON(buildToJSON(b)), b);
  assert.throws(() => buildFromJSON('{"format":"other"}'), /not a Brick Builder file/);
});
