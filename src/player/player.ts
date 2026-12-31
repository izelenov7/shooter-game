import * as THREE from 'three';

import type { Combatant, Team } from '../combat/combatant.js';
import { lookDirection, rightVector } from '../core/angles.js';
import type { Input } from '../core/input.js';
import type { Capsule, WorldCollider } from '../world/collider.js';
import type { HitZone } from '../weapons/damage.js';

export interface PlayerConfig {
  radius: number;
  standHeight: number;
  crouchHeight: number;
  eyeStand: number;
  eyeCrouch: number;
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  jumpSpeed: number;
  gravity: number;
  /** 1/second rates at which velocity converges on the wish speed. */
  groundAcceleration: number;
  airAcceleration: number;
  friction: number;
  /** Radians of turn per pixel of mouse movement. */
  sensitivity: number;
  maxHealth: number;
  respawnDelay: number;
}

export const PLAYER_CONFIG: PlayerConfig = {
  radius: 0.4,
  standHeight: 1.8,
  crouchHeight: 1.15,
  eyeStand: 1.66,
  eyeCrouch: 1.0,
  walkSpeed: 5.2,
  sprintSpeed: 7.6,
  crouchSpeed: 2.4,
  jumpSpeed: 6.4,
  gravity: 21,
  groundAcceleration: 14,
  airAcceleration: 2.2,
  friction: 11,
  sensitivity: 0.0022,
  maxHealth: 100,
  respawnDelay: 3,
};

const wish = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const horizontal = new THREE.Vector3();

export class Player implements Combatant {
  readonly id = 0;
  readonly team: Team = 'player';
  readonly radius = PLAYER_CONFIG.radius;

  /** Feet position. */
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();

  yaw = 0;
  pitch = 0;
  height = PLAYER_CONFIG.standHeight;
  health = PLAYER_CONFIG.maxHealth;
  alive = true;
  grounded = false;
  crouching = false;
  sprinting = false;
  /** Speed on the horizontal plane, used to widen weapon spread. */
  speed = 0;

  kills = 0;
  deaths = 0;
  respawnTimer = 0;

  readonly capsule: Capsule = {
    segment: new THREE.Line3(new THREE.Vector3(), new THREE.Vector3()),
    radius: PLAYER_CONFIG.radius,
  };

  get eyeHeight(): number {
    const ratio =
      (this.height - PLAYER_CONFIG.crouchHeight) /
      (PLAYER_CONFIG.standHeight - PLAYER_CONFIG.crouchHeight);
    return PLAYER_CONFIG.eyeCrouch + (PLAYER_CONFIG.eyeStand - PLAYER_CONFIG.eyeCrouch) * ratio;
  }

  getEyePosition(target: THREE.Vector3): THREE.Vector3 {
    return target.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  getLookVector(target: THREE.Vector3): THREE.Vector3 {
    return lookDirection(this.yaw, this.pitch, target);
  }

  getRightVector(target: THREE.Vector3): THREE.Vector3 {
    return rightVector(this.yaw, target);
  }

  placeAt(spawn: { x: number; y: number; z: number }, yaw: number): void {
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.health = PLAYER_CONFIG.maxHealth;
    this.alive = true;
    this.respawnTimer = 0;
    this.height = PLAYER_CONFIG.standHeight;
    this.grounded = false;
  }

  applyDamage(amount: number, _zone: HitZone, _attacker: Combatant | null): void {
    if (!this.alive || amount <= 0) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.deaths += 1;
      this.respawnTimer = PLAYER_CONFIG.respawnDelay;
    }
  }

  /** Fixed-step update: look, wish velocity, gravity, integrate, then resolve collisions. */
  update(dt: number, input: Input, collider: WorldCollider): void {
    if (!this.alive) {
      this.respawnTimer -= dt;
      this.velocity.set(0, 0, 0);
      return;
    }

    const [dx, dy] = input.drainLook();
    this.yaw += dx * PLAYER_CONFIG.sensitivity;
    this.pitch += dy * PLAYER_CONFIG.sensitivity;
    const limit = Math.PI / 2 - 0.01;
    this.pitch = Math.min(limit, Math.max(-limit, this.pitch));
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    else if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;

    this.crouching = input.isDown('crouch');
    const targetHeight = this.crouching
      ? PLAYER_CONFIG.crouchHeight
      : PLAYER_CONFIG.standHeight;
    // Smooth height changes so the camera does not snap and the capsule cannot tunnel.
    this.height += (targetHeight - this.height) * Math.min(1, dt * 14);

    lookDirection(this.yaw, 0, forward);
    forward.y = 0;
    forward.normalize();
    rightVector(this.yaw, right);

    wish.set(0, 0, 0);
    if (input.isDown('forward')) wish.add(forward);
    if (input.isDown('back')) wish.sub(forward);
    if (input.isDown('right')) wish.add(right);
    if (input.isDown('left')) wish.sub(right);
    const wishesToMove = wish.lengthSq() > 1e-6;
    if (wishesToMove) wish.normalize();

    this.sprinting = input.isDown('sprint') && !this.crouching && input.isDown('forward');
    const targetSpeed = this.crouching
      ? PLAYER_CONFIG.crouchSpeed
      : this.sprinting
        ? PLAYER_CONFIG.sprintSpeed
        : PLAYER_CONFIG.walkSpeed;

    if (this.grounded && input.wasPressed('jump') && !this.crouching) {
      this.velocity.y = PLAYER_CONFIG.jumpSpeed;
      this.grounded = false;
    }

    horizontal.set(this.velocity.x, 0, this.velocity.z);
    if (wishesToMove) {
      const rate = (this.grounded ? PLAYER_CONFIG.groundAcceleration : PLAYER_CONFIG.airAcceleration) * dt;
      const target = wish.multiplyScalar(targetSpeed);
      horizontal.lerp(target, Math.min(1, rate));
    } else if (this.grounded) {
      horizontal.multiplyScalar(Math.max(0, 1 - PLAYER_CONFIG.friction * dt));
    }
    this.velocity.x = horizontal.x;
    this.velocity.z = horizontal.z;
    this.velocity.y -= PLAYER_CONFIG.gravity * dt;
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);

    this.position.addScaledVector(this.velocity, dt);

    const radius = this.capsule.radius;
    const halfSegment = Math.max(0.01, this.height / 2 - radius);
    const middle = this.position.y + this.height / 2;
    this.capsule.segment.start.set(this.position.x, middle - halfSegment, this.position.z);
    this.capsule.segment.end.set(this.position.x, middle + halfSegment, this.position.z);

    const before = this.capsule.segment.start.y;
    collider.resolveCapsule(this.capsule);
    const after = this.capsule.segment.start.y;

    this.position.x = this.capsule.segment.start.x;
    this.position.z = this.capsule.segment.start.z;
    this.position.y = middle + (after - before) - this.height / 2;

    if (after - before > 1e-4 && this.velocity.y <= 0) {
      this.grounded = true;
      this.velocity.y = 0;
    } else if (after - before < -1e-4) {
      // Pushed down by a ceiling: kill upward velocity so we do not oscillate.
      if (this.velocity.y > 0) this.velocity.y = 0;
      this.grounded = false;
    } else {
      this.grounded = false;
    }

    if (this.position.y <= collider.floorY) {
      this.position.y = collider.floorY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.grounded = true;
    }
  }
}
