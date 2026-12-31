import type { ModelBounds } from './types.js';

/** Axis-aligned rectangle on the XZ plane. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Footprint of a model placed at (x, z) and rotated around Y.
 * Bounds are expected to be normalised: centred on X/Z with the base at y = 0,
 * which is what the level builder applies before instancing.
 */
export function footprint(bounds: ModelBounds, x: number, z: number, rotY = 0): Rect {
  const hx = bounds.size[0] / 2;
  const hz = bounds.size[2] / 2;
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  const ex = hx * c + hz * s;
  const ez = hx * s + hz * c;
  return { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez };
}

export function expand(rect: Rect, amount: number): Rect {
  return {
    minX: rect.minX - amount,
    maxX: rect.maxX + amount,
    minZ: rect.minZ - amount,
    maxZ: rect.maxZ + amount,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export function pointInRect(x: number, z: number, rect: Rect): boolean {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

/** Liang-Barsky clipping test for a 2D segment against an axis-aligned rectangle. */
export function segmentIntersectsRect(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  rect: Rect,
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (!clip(-dx, x1 - rect.minX)) return false;
  if (!clip(dx, rect.maxX - x1)) return false;
  if (!clip(-dz, z1 - rect.minZ)) return false;
  if (!clip(dz, rect.maxZ - z1)) return false;
  return true;
}
