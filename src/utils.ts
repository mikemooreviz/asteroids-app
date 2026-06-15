/** Small math / geometry helpers shared across the game. */

export const TAU = Math.PI * 2;

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(min: number, max: number): number {
  return Math.floor(rand(min, max + 1));
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Wrap a value into the [0, size) range. Used for the classic Asteroids
 * "screen edges teleport you to the opposite side" behaviour.
 */
export function wrap(v: number, size: number): number {
  if (v < 0) return v + size;
  if (v >= size) return v - size;
  return v;
}

/**
 * Shortest toroidal (wrap-around) distance between two points on a field of
 * the given dimensions. Lets collisions and the saucer's aim respect the
 * fact that the playfield edges connect.
 */
export function wrappedDelta(a: number, b: number, size: number): number {
  let d = b - a;
  if (d > size / 2) d -= size;
  else if (d < -size / 2) d += size;
  return d;
}
