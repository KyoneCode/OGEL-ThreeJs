/** A build: a square baseplate of `size` studs and the bricks on it. */
export interface Brick {
  /** part type index into BRICK_TYPES (append-only: 0-9 bricks and plates, 10-14 tiles, 15-21 ramps) */
  t: number;
  /** color index (0 = white ... 9 = tan) */
  c: number;
  /** stud column / row of the brick's corner, from the plate's corner */
  x: number;
  z: number;
  /** height in plates (a brick is 3 plates tall) */
  y: number;
  /** quarter turns, 0..3 */
  r: number;
}
export interface Build { size: number; bricks: Brick[] }

export declare const SEED_PREFIX: 'bb1.';
export declare const LIMITS: {
  HARD: { size: number; bricks: number; y: number; bytes: number };
  WARN: { size: number; bricks: number };
};

/** Seed string for a build. Throws on invalid builds. */
export declare function encodeSeed(build: Build): Promise<string>;
/** Build from a seed. Throws an Error with a readable message on damaged or impossible seeds. */
export declare function decodeSeed(seed: string): Promise<Build>;
/** Human-readable reasons a build is heavy to render (empty when it is fine). */
export declare function heavyBuildWarnings(build: Build): string[];
/** Validated copy of a build. Throws on invalid input. */
export declare function normalizeBuild(build: unknown): Build;
/** Readable JSON text for a build (type ids and color names instead of numbers). */
export declare function buildToJSON(build: Build): string;
/** Build from JSON text (or an already-parsed object) made by buildToJSON. */
export declare function buildFromJSON(json: string | object): Build;
