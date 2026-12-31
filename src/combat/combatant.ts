import type * as THREE from 'three';

import type { HitZone } from '../weapons/damage.js';

export type Team = 'player' | 'bot';

/**
 * Anything that can be shot. Positions are the entity's feet, so the capsule used for
 * hit detection runs from `position` to `position.y + height`.
 */
export interface Combatant {
  readonly id: number;
  readonly team: Team;
  readonly alive: boolean;
  readonly health: number;
  readonly position: THREE.Vector3;
  readonly radius: number;
  readonly height: number;
  /** Eye height above the feet, used for line of sight and shot origin. */
  readonly eyeHeight: number;
  applyDamage(amount: number, zone: HitZone, attacker: Combatant | null): void;
}
