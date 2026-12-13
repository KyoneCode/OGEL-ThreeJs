/**
 * Seeds: a whole build packed into one short, copy-pasteable string.
 *
 *   bb1.<base64url payload>
 *
 * "bb" = brick build, "1" = format version. Old seeds keep working: a new version gets a new
 * prefix and its own decoder, and the brick/color catalogs are append-only.
 *
 * Payload (before optional compression), every number an unsigned LEB128 varint, so small
 * numbers take 1 byte and nothing has an upper limit (plate size, coordinates, counts):
 *   flags        bit 0: the rest is deflate-compressed
 *   size         baseplate studs per side
 *   count        number of bricks
 *   per brick, in build order:
 *     (type << 2) | rotation
 *     color
 *     x, z       grid cell of the brick's min corner
 *     y          level in plates
 *
 * A 20x20 build costs 5 bytes per brick before compression (~7 base64 characters),
 * and compression usually shrinks real builds a lot further.
 */
import { BRICK_TYPES, COLORS } from './constants.js';

export const SEED_PREFIX = 'bb1.';
const FLAG_DEFLATE = 1;

/**
 * Safety limits for builds that come from outside (seeds, JSON files, saved data).
 *  - HARD: physically impossible to render; always refused, even if someone "agrees".
 *  - WARN: probably laggy or may crash a weaker device; the builder asks before loading,
 *          and the hero player refuses unless the site developer opts in.
 */
export const LIMITS = {
  HARD: { size: 4096, bricks: 200_000, y: 10_000, bytes: 16 * 1024 * 1024 },
  WARN: { size: 1000, bricks: 20_000 },
};

function checkHardLimits(size, count) {
  const H = LIMITS.HARD;
  if (size > H.size) throw new Error(`Plate is ${size}×${size}: more than any browser can draw (limit ${H.size}×${H.size})`);
  if (count > H.bricks) throw new Error(`Build has ${count.toLocaleString()} bricks: more than any browser can draw (limit ${H.bricks.toLocaleString()})`);
}

/** Plain-language reasons a (valid) build may be too heavy, or [] if it looks fine. */
export function heavyBuildWarnings({ size, bricks }) {
  const out = [];
  if (size > LIMITS.WARN.size) out.push(`a ${size}×${size} plate (${(size * size).toLocaleString()} studs)`);
  if (bricks.length > LIMITS.WARN.bricks) out.push(`${bricks.length.toLocaleString()} bricks`);
  return out;
}

/* ------------------------------------------------------------ varints */

function writeVarint(out, n) {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Seed: cannot encode ${n}`);
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function reader(bytes) {
  let i = 0;
  return {
    varint() {
      let n = 0, mul = 1;
      for (;;) {
        if (i >= bytes.length) throw new Error('Seed is cut off');
        const b = bytes[i++];
        n += (b & 0x7f) * mul;
        if (!(b & 0x80)) return n;
        mul *= 128;
        if (mul > 2 ** 42) throw new Error('Seed has a number that is too large');
      }
    },
    get done() { return i >= bytes.length; },
    rest() { return bytes.subarray(i); },
  };
}

/* ------------------------------------------------------------ base64url */

function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Seed has characters that do not belong in a seed');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  let bin;
  try { bin = atob(b64); } catch { throw new Error('Seed is damaged or cut off'); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ------------------------------------------------------------ compression */

const canCompress = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** Run bytes through a (de)compression stream, stopping early past maxBytes (zip-bomb guard). */
async function pipe(bytes, stream, maxBytes = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      reader.cancel().catch(() => {});
      throw new Error('Seed unpacks to far more data than any real build');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
const deflate = (b) => pipe(b, new CompressionStream('deflate-raw'));
const inflate = (b) => pipe(b, new DecompressionStream('deflate-raw'), LIMITS.HARD.bytes);

/* ------------------------------------------------------------ build validation */

/**
 * Check a build and return a clean copy: { size, bricks: [{ t, c, x, z, y, r }] }.
 * Throws a readable error if something is off.
 */
export function normalizeBuild(build) {
  const size = build?.size;
  const H = LIMITS.HARD;
  if (!Number.isInteger(size) || size < 1) throw new Error('Build has no valid plate size');
  if (!Array.isArray(build.bricks)) throw new Error('Build has no brick list');
  checkHardLimits(size, build.bricks.length);
  const bricks = build.bricks.map((b, i) => {
    const { t, c, x, z, y } = b;
    const r = b.r ?? 0;
    const bad = (what) => new Error(`Brick ${i + 1}: ${what}`);
    if (Number.isInteger(t) && t >= BRICK_TYPES.length) throw new Error(`Brick ${i + 1} uses a part from a newer version of Brick Builder`);
    if (!Number.isInteger(t) || !BRICK_TYPES[t]) throw bad(`unknown brick type ${t}`);
    if (!Number.isInteger(c) || !COLORS[c]) throw bad(`unknown color ${c}`);
    if (!Number.isInteger(r) || r < 0 || r > 3) throw bad(`bad rotation ${r}`);
    for (const [k, v] of Object.entries({ x, z, y })) {
      if (!Number.isInteger(v) || v < 0) throw bad(`bad ${k} position ${v}`);
    }
    if (y > H.y) throw bad(`is ${y} plates up, far above any real build`);
    const type = BRICK_TYPES[t];
    const w = r & 1 ? type.d : type.w, d = r & 1 ? type.w : type.d;
    if (x + w > size || z + d > size) throw bad(`sits outside the ${size}x${size} plate`);
    return { t, c, x, z, y, r };
  });
  return { size, bricks };
}

/* ------------------------------------------------------------ encode / decode */

/** Build -> seed string. Async because compression is streamed. */
export async function encodeSeed(build) {
  const { size, bricks } = normalizeBuild(build);
  const body = [];
  writeVarint(body, size);
  writeVarint(body, bricks.length);
  for (const b of bricks) {
    writeVarint(body, (b.t << 2) | b.r);
    writeVarint(body, b.c);
    writeVarint(body, b.x);
    writeVarint(body, b.z);
    writeVarint(body, b.y);
  }
  const raw = Uint8Array.from(body);
  let flags = 0, payload = raw;
  if (canCompress && raw.length > 24) {
    const packed = await deflate(raw);
    if (packed.length < raw.length) { flags |= FLAG_DEFLATE; payload = packed; }
  }
  const out = new Uint8Array(payload.length + 1);
  out[0] = flags;
  out.set(payload, 1);
  return SEED_PREFIX + toBase64Url(out);
}

/** Seed string -> build { size, bricks }. Throws a readable error for anything that isn't a valid seed. */
export async function decodeSeed(seed) {
  const text = String(seed ?? '').trim();
  if (!text.startsWith(SEED_PREFIX)) {
    if (/^bb\d+\./.test(text)) throw new Error('This seed was made by a newer version of Brick Builder');
    throw new Error('That is not a Brick Builder seed (seeds start with "bb1.")');
  }
  const bytes = fromBase64Url(text.slice(SEED_PREFIX.length));
  if (!bytes.length) throw new Error('Seed is empty');
  const flags = bytes[0];
  if (flags & ~FLAG_DEFLATE) throw new Error('Seed uses features this version does not know');
  let body = bytes.subarray(1);
  if (flags & FLAG_DEFLATE) {
    if (!canCompress) throw new Error('This browser cannot read compressed seeds');
    try { body = await inflate(body); } catch (err) {
      throw err.message.includes('far more data') ? err : new Error('Seed is damaged');
    }
  }
  const rd = reader(body);
  const size = rd.varint();
  const count = rd.varint();
  // Check the header before decoding thousands of bricks.
  checkHardLimits(size, count);
  if (count * 5 > body.length) throw new Error('Seed is damaged');
  const bricks = [];
  for (let i = 0; i < count; i++) {
    const tr = rd.varint();
    bricks.push({ t: tr >> 2, r: tr & 3, c: rd.varint(), x: rd.varint(), z: rd.varint(), y: rd.varint() });
  }
  if (!rd.done) throw new Error('Seed has extra data at the end');
  return normalizeBuild({ size, bricks });
}

/* ------------------------------------------------------------ JSON (human-readable) */

/** Build -> readable JSON text, using brick ids and color names instead of numbers. */
export function buildToJSON(build) {
  const { size, bricks } = normalizeBuild(build);
  return JSON.stringify({
    format: 'brick-builder',
    version: 1,
    size,
    bricks: bricks.map((b) => ({
      type: BRICK_TYPES[b.t].id, color: COLORS[b.c].name, x: b.x, y: b.y, z: b.z, rotation: b.r,
    })),
  }, null, 2);
}

/** Readable JSON text (or an already-parsed object) -> build. */
export function buildFromJSON(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (data?.format !== 'brick-builder') throw new Error('That JSON is not a Brick Builder file');
  if (data.version !== 1) throw new Error('That file was made by a newer version of Brick Builder');
  const typeIndex = new Map(BRICK_TYPES.map((t, i) => [t.id, i]));
  const colorIndex = new Map(COLORS.map((c, i) => [c.name.toLowerCase(), i]));
  return normalizeBuild({
    size: data.size,
    bricks: (data.bricks ?? []).map((b) => ({
      t: typeIndex.get(b.type) ?? -1,
      c: typeof b.color === 'number' ? b.color : colorIndex.get(String(b.color).toLowerCase()) ?? -1,
      x: b.x, y: b.y, z: b.z, r: b.rotation ?? 0,
    })),
  });
}
