import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { WorldCollider } from '../world/collider.js';
import type { DamageProfile } from '../weapons/damage.js';
import { resolveShot } from './hitscan.js';
import type { Combatant, Team } from './combatant.js';

const PROFILE: DamageProfile = {
  base: 40,
  min: 20,
  falloffStart: 10,
  falloffEnd: 30,
  head: 3,
  limb: 0.8,
};

function dummy(id: number, team: Team, x: number, z: number): Combatant {
  let health = 100;
  let alive = true;
  return {
    id,
    team,
    get health() {
      return health;
    },
    get alive() {
      return alive;
    },
    position: new THREE.Vector3(x, 0, z),
    radius: 0.4,
    height: 1.8,
    eyeHeight: 1.6,
    applyDamage(amount) {
      health -= amount;
      if (health <= 0) {
        health = 0;
        alive = false;
      }
    },
  };
}

/** 4 m wide, 3 m tall, 0.4 m thick wall centred on the origin. */
function wall(floorY = -10): WorldCollider {
  return new WorldCollider(new THREE.BoxGeometry(4, 3, 0.4), floorY);
}

/** Collider whose only geometry is parked far away, so nothing blocks a shot. */
function openField(floorY = -10): WorldCollider {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.translate(500, 0, 0);
  return new WorldCollider(geometry, floorY);
}

const ORIGIN = new THREE.Vector3(0, 1, -5);
const FORWARD = new THREE.Vector3(0, 0, 1);

describe('resolveShot against entities', () => {
  it('hits an enemy standing in the open', () => {
    const target = dummy(1, 'bot', 0, -2);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [target], null);
    expect(result.kind).toBe('entity');
    expect(result.target).toBe(target);
    expect(result.zone).toBe('body');
    expect(result.damage).toBe(PROFILE.base);
    expect(result.distance).toBeCloseTo(3 - 0.4, 3);
  });

  it('picks the closest enemy when two stand in a line', () => {
    const near = dummy(1, 'bot', 0, -3);
    const far = dummy(2, 'bot', 0, -1);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [far, near], null);
    expect(result.target).toBe(near);
  });

  it('does not shoot teammates', () => {
    const friendly = dummy(1, 'bot', 0, -2);
    const shooter = dummy(2, 'bot', 0, -5);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [friendly], shooter);
    expect(result.kind).not.toBe('entity');
    expect(friendly.health).toBe(100);
  });

  it('ignores already dead targets', () => {
    const corpse = dummy(1, 'bot', 0, -2);
    corpse.applyDamage(500, 'body', null);
    expect(corpse.alive).toBe(false);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [corpse], null);
    expect(result.kind).not.toBe('entity');
  });

  it('reports a head hit and applies the multiplier', () => {
    const target = dummy(1, 'bot', 0, -2);
    const high = new THREE.Vector3(0, 1.7, -5);
    const result = resolveShot(high, FORWARD, 200, PROFILE, openField(), [target], null);
    expect(result.zone).toBe('head');
    expect(result.damage).toBeCloseTo(PROFILE.base * PROFILE.head, 6);
  });

  it('applies distance falloff to the damage', () => {
    const target = dummy(1, 'bot', 0, 15);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [target], null);
    // Distance is measured to the capsule surface, and falloff uses exactly that value.
    expect(result.distance).toBeCloseTo(19.6, 1);
    const expected = 40 - 20 * ((19.6 - 10) / 20);
    expect(result.damage).toBeCloseTo(expected, 5);
  });

  it('damages the target through applyDamage', () => {
    const target = dummy(1, 'bot', 0, -2);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, openField(), [target], null);
    target.applyDamage(result.damage, result.zone ?? 'body', null);
    expect(target.health).toBe(60);
    expect(target.alive).toBe(true);
  });
});

describe('resolveShot against the world', () => {
  it('stops at a wall between the shooter and the enemy', () => {
    const target = dummy(1, 'bot', 0, 5);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, wall(), [target], null);
    expect(result.kind).toBe('world');
    expect(result.target).toBeNull();
    expect(result.damage).toBe(0);
    expect(result.distance).toBeCloseTo(4.8, 3);
    expect(target.health).toBe(100);
  });

  it('still hits an enemy who stands in front of the wall', () => {
    const target = dummy(1, 'bot', 0, -2);
    const result = resolveShot(ORIGIN, FORWARD, 200, PROFILE, wall(), [target], null);
    expect(result.kind).toBe('entity');
    expect(result.target).toBe(target);
  });

  it('hits the analytic floor when nothing else is in the way', () => {
    const collider = wall(0);
    const down = new THREE.Vector3(0, -1, 0);
    const origin = new THREE.Vector3(6, 1.6, 6);
    const result = resolveShot(origin, down, 100, PROFILE, collider, [], null);
    expect(result.kind).toBe('floor');
    expect(result.distance).toBeCloseTo(1.6, 5);
    expect(result.normal.y).toBe(1);
  });

  it('reports a miss into the sky with no damage', () => {
    const up = new THREE.Vector3(0, 1, 0);
    const result = resolveShot(ORIGIN, up, 100, PROFILE, openField(), [], null);
    expect(result.kind).toBe('none');
    expect(result.distance).toBe(100);
  });
});

describe('WorldCollider', () => {
  it('blocks a line that crosses a wall', () => {
    const collider = wall();
    expect(
      collider.isLineBlocked(new THREE.Vector3(0, 1, -5), new THREE.Vector3(0, 1, 5)),
    ).toBe(true);
  });

  it('does not block a line that stays on one side', () => {
    const collider = wall();
    expect(
      collider.isLineBlocked(new THREE.Vector3(0, 1, -5), new THREE.Vector3(0, 1, -2)),
    ).toBe(false);
  });

  it('returns a floor distance for a downward ray', () => {
    const collider = wall(0);
    const t = collider.raycastFloor(new THREE.Vector3(6, 2, 6), new THREE.Vector3(0, -1, 0), 100);
    expect(t).toBeCloseTo(2, 5);
  });

  it('returns null when the ray points away from the floor', () => {
    const collider = wall(0);
    expect(
      collider.raycastFloor(new THREE.Vector3(6, 2, 6), new THREE.Vector3(0, 1, 0), 100),
    ).toBeNull();
  });
});
