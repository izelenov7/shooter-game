import * as THREE from 'three';

import type { Combatant } from '../combat/combatant.js';
import type { WorldCollider } from '../world/collider.js';
import { damageForShot, zoneForHeight, type DamageProfile, type HitZone } from '../weapons/damage.js';
import { rayCapsule } from '../weapons/raycast.js';

export type ShotTargetKind = 'none' | 'entity' | 'world' | 'floor';

export interface ShotResult {
  kind: ShotTargetKind;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  target: Combatant | null;
  zone: HitZone | null;
  damage: number;
}

const capTop = new THREE.Vector3();

/**
 * Resolves one hitscan shot: the closest of every living enemy capsule, the static
 * world and the floor wins. Damage is already zone- and distance-adjusted.
 */
export function resolveShot(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  range: number,
  profile: DamageProfile,
  collider: WorldCollider,
  targets: readonly Combatant[],
  shooter: Combatant | null,
): ShotResult {
  let bestDistance = Infinity;
  let bestTarget: Combatant | null = null;
  let bestZone: HitZone | null = null;

  for (const target of targets) {
    if (!target.alive || target === shooter) continue;
    if (shooter && target.team === shooter.team) continue;
    capTop.copy(target.position);
    capTop.y += target.height;
    const hit = rayCapsule(origin, direction, target.position, capTop, target.radius);
    if (!hit || hit.distance >= bestDistance) continue;
    bestDistance = hit.distance;
    bestTarget = target;
    bestZone = zoneForHeight(hit.heightAboveBase, target.height);
  }

  const worldHit = collider.raycast(origin, direction, Math.min(range, bestDistance));
  if (worldHit && worldHit.distance < bestDistance) {
    return {
      kind: 'world',
      point: worldHit.point,
      normal: worldHit.normal,
      distance: worldHit.distance,
      target: null,
      zone: null,
      damage: 0,
    };
  }

  if (bestTarget && bestZone) {
    const point = new THREE.Vector3().copy(origin).addScaledVector(direction, bestDistance);
    return {
      kind: 'entity',
      point,
      normal: direction.clone().negate(),
      distance: bestDistance,
      target: bestTarget,
      zone: bestZone,
      damage: damageForShot(profile, bestDistance, bestZone),
    };
  }

  const floorDistance = collider.raycastFloor(origin, direction, range);
  if (floorDistance !== null) {
    const point = new THREE.Vector3().copy(origin).addScaledVector(direction, floorDistance);
    return {
      kind: 'floor',
      point,
      normal: new THREE.Vector3(0, 1, 0),
      distance: floorDistance,
      target: null,
      zone: null,
      damage: 0,
    };
  }

  const point = new THREE.Vector3().copy(origin).addScaledVector(direction, range);
  return {
    kind: 'none',
    point,
    normal: direction.clone().negate(),
    distance: range,
    target: null,
    zone: null,
    damage: 0,
  };
}
