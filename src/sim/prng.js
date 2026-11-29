// Seeded randomness. Everything in the load model is a pure function of (seed, integer), so history never changes.
export function hash32(a, b) {
  let h = Math.imul((a ^ 0x9e3779b9) >>> 0, 0x85ebca6b);
  h ^= Math.imul((b ^ 0x7f4a7c15) >>> 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
// A number in [0, 1) for (seed, n).
export const unit = (seed, n) => hash32(seed, n) / 4294967296;
// A number in [-1, 1) for (seed, n).
export const signed = (seed, n) => unit(seed, n) * 2 - 1;

// Sequential generator (used by the seed for choices that are not tied to a time).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
