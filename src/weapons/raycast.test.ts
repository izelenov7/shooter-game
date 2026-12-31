import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { rayCapsule } from './raycast.js';

const ORIGIN = new THREE.Vector3(0, 1, -5);
const FORWARD = new THREE.Vector3(0, 0, 1);
const BASE = new THREE.Vector3(0, 0, 0);
const TOP = new THREE.Vector3(0, 1.8, 0);
const RADIUS = 0.4;

describe('rayCapsule', () => {
  it('hits a capsule straight on and reports the entry distance', () => {
    const hit = rayCapsule(ORIGIN, FORWARD, BASE, TOP, RADIUS);
    expect(hit).not.toBeNull();
    // The entry point is the capsule surface, 5 m minus the radius.
    expect(hit!.distance).toBeCloseTo(5 - RADIUS, 3);
    expect(hit!.point.z).toBeCloseTo(-RADIUS, 3);
    expect(hit!.heightAboveBase).toBeCloseTo(1, 5);
  });

  it('misses when the ray passes outside the capsule radius', () => {
    const offset = new THREE.Vector3(1.5, 1, -5);
    expect(rayCapsule(offset, FORWARD, BASE, TOP, RADIUS)).toBeNull();
  });

  it('misses when the capsule is behind the ray', () => {
    const backwards = new THREE.Vector3(0, 0, -1);
    expect(rayCapsule(ORIGIN, backwards, BASE, TOP, RADIUS)).toBeNull();
  });

  it('reports a height above the base so headshots can be detected', () => {
    const high = new THREE.Vector3(0, 1.7, -5);
    const hit = rayCapsule(high, FORWARD, BASE, TOP, RADIUS);
    expect(hit).not.toBeNull();
    expect(hit!.heightAboveBase).toBeGreaterThan(1.55);
  });

  it('hits the leg section of a tall capsule from a low angle', () => {
    const low = new THREE.Vector3(0, 0.2, -5);
    const hit = rayCapsule(low, FORWARD, BASE, TOP, RADIUS);
    expect(hit).not.toBeNull();
    expect(hit!.heightAboveBase).toBeLessThan(0.4);
  });

  it('still hits when the ray is angled rather than axis aligned', () => {
    const origin = new THREE.Vector3(-4, 1, -4);
    const direction = new THREE.Vector3(4, 0, 4).normalize();
    const hit = rayCapsule(origin, direction, BASE, TOP, RADIUS);
    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeGreaterThan(0);
    expect(hit!.distance).toBeLessThan(origin.distanceTo(new THREE.Vector3(0, 1, 0)) + RADIUS);
  });
});
