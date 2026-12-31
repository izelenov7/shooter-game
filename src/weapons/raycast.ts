import * as THREE from 'three';

export interface RayCapsuleHit {
  /** Distance along the ray to the entry point. */
  distance: number;
  point: THREE.Vector3;
  /** Height of the hit above the capsule's lower endpoint. */
  heightAboveBase: number;
}

const toBase = new THREE.Vector3();
const axis = new THREE.Vector3();
const closestOnRay = new THREE.Vector3();
const closestOnAxis = new THREE.Vector3();
const delta = new THREE.Vector3();

/**
 * Ray against a vertical capsule (segment + radius).
 *
 * Finds the closest approach between the ray and the capsule axis, clamps it to the
 * segment, then walks back along the ray by the chord half-width so the reported
 * distance is the entry point rather than the centre of the capsule.
 */
export function rayCapsule(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  base: THREE.Vector3,
  top: THREE.Vector3,
  radius: number,
): RayCapsuleHit | null {
  axis.subVectors(top, base);
  toBase.subVectors(origin, base);

  const axisLengthSq = axis.lengthSq();
  if (axisLengthSq < 1e-9) return null;

  const dirAxis = direction.dot(axis);
  const baseAxis = toBase.dot(axis);
  // Least squares solution for the closest points on the two infinite lines.
  const denominator = axisLengthSq - dirAxis * dirAxis;

  let t: number;
  let s: number;
  if (Math.abs(denominator) < 1e-9) {
    // Ray parallel to the axis: any t works, take the ray origin projection.
    t = 0;
    s = baseAxis / axisLengthSq;
  } else {
    t = (dirAxis * baseAxis - toBase.dot(direction) * axisLengthSq) / denominator;
    s = (baseAxis + dirAxis * t) / axisLengthSq;
  }

  if (t < 0) return null;

  s = Math.min(1, Math.max(0, s));
  closestOnAxis.copy(base).addScaledVector(axis, s);

  // Distance along the ray to the closest point on the (clamped) capsule axis.
  delta.subVectors(closestOnAxis, origin);
  t = delta.dot(direction);
  if (t < 0) return null;
  closestOnRay.copy(origin).addScaledVector(direction, t);

  delta.subVectors(closestOnRay, closestOnAxis);
  const distanceSq = delta.lengthSq();
  if (distanceSq > radius * radius) return null;

  const chord = Math.sqrt(Math.max(0, radius * radius - distanceSq));
  const entry = Math.max(0, t - chord);
  const point = new THREE.Vector3().copy(origin).addScaledVector(direction, entry);

  return {
    distance: entry,
    point,
    heightAboveBase: point.y - base.y,
  };
}
