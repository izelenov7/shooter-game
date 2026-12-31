import * as THREE from 'three';

/**
 * Camera/entity forward for a YXZ rotation (yaw then pitch), which is how the renderer
 * orients both the player camera and the bot bodies.
 */
export function lookDirection(yaw: number, pitch: number, target: THREE.Vector3): THREE.Vector3 {
  const cosPitch = Math.cos(pitch);
  return target.set(-cosPitch * Math.sin(yaw), Math.sin(pitch), -cosPitch * Math.cos(yaw));
}

/** Horizontal right vector for a yaw. */
export function rightVector(yaw: number, target: THREE.Vector3): THREE.Vector3 {
  return target.set(Math.cos(yaw), 0, -Math.sin(yaw));
}

/** Anything with horizontal coordinates: a Vector3, a nav node or a spawn point. */
export interface PointXZ {
  x: number;
  z: number;
}

/** Signed horizontal angle from `from` to `to`, radians. */
export function angleTo(from: PointXZ, to: PointXZ): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/** Shortest signed difference between two angles, wrapped to [-PI, PI]. */
export function angleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/** Moves `from` toward `to` by at most `maxStep` radians. */
export function approachAngle(from: number, to: number, maxStep: number): number {
  const delta = angleDelta(from, to);
  if (Math.abs(delta) <= maxStep) return from + delta;
  return from + Math.sign(delta) * maxStep;
}

/** Pitch needed to aim from one point at another. */
export function pitchTo(from: THREE.Vector3, to: THREE.Vector3): number {
  const horizontal = Math.hypot(to.x - from.x, to.z - from.z);
  return Math.atan2(to.y - from.y, horizontal);
}
