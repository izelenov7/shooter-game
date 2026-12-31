import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import type { ModelBounds } from '../world/types.js';
import { computeBoreAxis } from './viewmodel.js';

/**
 * A synthetic rifle: a thin barrel high up in the front quarter and a magazine hanging
 * low in the rear half, so the bbox centre sits well below the bore axis.
 */
function syntheticRifle(): { root: THREE.Group; bounds: ModelBounds } {
  const positions = new Float32Array([
    // barrel, front quarter (x >= 1.5)
    1.5, 0.2, 0,
    2, 0.2, 0,
    1.5, 0.2, 0.1,
    2, 0.2, 0.1,
    // magazine, rear half
    0, -0.4, 0,
    1, -0.4, 0,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);

  return {
    root,
    bounds: {
      min: [0, -0.5, -0.1],
      max: [2, 0.3, 0.1],
      size: [2, 0.8, 0.2],
      center: [1, -0.1, 0],
    },
  };
}

describe('computeBoreAxis', () => {
  it('returns the barrel centroid in bbox-centred space, ignoring the magazine', () => {
    const { root, bounds } = syntheticRifle();
    const recenter = new THREE.Matrix4().makeTranslation(
      -bounds.center[0],
      -bounds.center[1],
      -bounds.center[2],
    );
    const bore = computeBoreAxis(root, recenter, bounds);

    // Front-quarter vertices average x = 1.75, y = 0.2, z = 0.05 in raw space.
    expect(bore.x).toBeCloseTo(0.75, 5);
    expect(bore.y).toBeCloseTo(0.3, 5);
    expect(bore.z).toBeCloseTo(0.05, 5);
  });

  it('is above the bbox centre for a magazine-heavy gun', () => {
    const { root, bounds } = syntheticRifle();
    const recenter = new THREE.Matrix4().makeTranslation(
      -bounds.center[0],
      -bounds.center[1],
      -bounds.center[2],
    );
    expect(computeBoreAxis(root, recenter, bounds).y).toBeGreaterThan(0);
  });

  it('returns the origin for an empty model instead of dividing by zero', () => {
    const root = new THREE.Group();
    const bounds: ModelBounds = {
      min: [0, 0, 0],
      max: [1, 1, 1],
      size: [1, 1, 1],
      center: [0.5, 0.5, 0.5],
    };
    const bore = computeBoreAxis(root, new THREE.Matrix4(), bounds);
    expect(bore.length()).toBe(0);
  });
});
