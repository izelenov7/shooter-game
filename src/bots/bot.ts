import * as THREE from 'three';

import type { Combatant, Team } from '../combat/combatant.js';
import { angleDelta, angleTo, approachAngle, lookDirection, pitchTo } from '../core/angles.js';
import type { WorldCollider } from '../world/collider.js';
import { findPath, nearestNode, type NavGraph } from '../world/nav.js';
import type { SpawnPoint } from '../world/types.js';
import { SMG, type WeaponDef } from '../weapons/definitions.js';
import type { HitZone } from '../weapons/damage.js';
import { createWeapon, triggerPull, updateWeapon, type WeaponState } from '../weapons/weapon.js';

export type BotState = 'patrol' | 'engage' | 'dead';

export interface BotConfig {
  radius: number;
  height: number;
  eyeHeight: number;
  walkSpeed: number;
  runSpeed: number;
  /** Radians per second of body rotation. */
  turnSpeed: number;
  sightRange: number;
  /** Full width of the vision cone in radians; ignored once the bot is already alerted. */
  sightFov: number;
  reactionTime: number;
  /** Seconds without line of sight before the bot gives up and returns to patrol. */
  memoryTime: number;
  /** Random aim offset in radians applied on top of weapon spread. */
  aimError: number;
  preferredRange: number;
  strafeInterval: number;
  respawnDelay: number;
  maxHealth: number;
  /** Distance at which a waypoint counts as reached. */
  reachDistance: number;
}

export const BOT_CONFIG: BotConfig = {
  radius: 0.4,
  height: 1.8,
  // The Quaternius soldiers are chibi-proportioned: the skull centre sits at about 1.5 m
  // once normalised to 1.8 m, so aim and line of sight use that instead of a human 1.62.
  eyeHeight: 1.5,
  walkSpeed: 2.6,
  runSpeed: 4.6,
  turnSpeed: 5.5,
  sightRange: 60,
  sightFov: (2 * Math.PI) / 3,
  reactionTime: 0.32,
  memoryTime: 2.6,
  aimError: 0.03,
  preferredRange: 14,
  strafeInterval: 1.4,
  respawnDelay: 4,
  maxHealth: 100,
  reachDistance: 0.8,
};

export type BotEvent =
  | { type: 'shot'; origin: THREE.Vector3; direction: THREE.Vector3 }
  | { type: 'sound'; group: string }
  | { type: 'respawned' };

export interface BotContext {
  collider: WorldCollider;
  nav: NavGraph;
  player: Combatant;
  spawns: readonly SpawnPoint[];
  random: () => number;
}

const toPlayer = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const botEye = new THREE.Vector3();
const moveDirection = new THREE.Vector3();
const strafeAxis = new THREE.Vector3();

const GRAVITY = 21;

export class Bot implements Combatant {
  readonly team: Team = 'bot';
  readonly radius: number;
  readonly height: number;
  readonly eyeHeight: number;

  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly weapon: WeaponState;

  private readonly capsule = {
    segment: new THREE.Line3(new THREE.Vector3(), new THREE.Vector3()),
    radius: BOT_CONFIG.radius,
  };

  state: BotState = 'patrol';
  yaw = 0;
  health: number;
  alive = true;
  kills = 0;
  /** Horizontal speed in m/s, read by the animated view to pick a locomotion clip. */
  speed = 0;
  /** Monotonic shot counter, read by the animated view to trigger the shoot clip. */
  shotsFired = 0;
  readonly walkSpeed: number;
  readonly runSpeed: number;

  private path: number[] = [];
  private pathIndex = 0;
  private reactionTimer = 0;
  private memoryTimer = 0;
  private strafeTimer = 0;
  private strafeDirection = 1;
  private stuckTimer = 0;
  private lastPosition = new THREE.Vector3();
  respawnTimer = 0;

  constructor(
    readonly id: number,
    private readonly config: BotConfig = BOT_CONFIG,
    def: WeaponDef = SMG,
  ) {
    this.radius = config.radius;
    this.height = config.height;
    this.eyeHeight = config.eyeHeight;
    this.health = config.maxHealth;
    this.weapon = createWeapon(def);
    this.capsule.radius = config.radius;
    this.walkSpeed = config.walkSpeed;
    this.runSpeed = config.runSpeed;
  }

  applyDamage(amount: number, _zone: HitZone, _attacker: Combatant | null): void {
    if (!this.alive || amount <= 0) return;
    this.health -= amount;
    if (this.health > 0) return;
    this.health = 0;
    this.alive = false;
    this.state = 'dead';
    this.respawnTimer = this.config.respawnDelay;
    this.velocity.set(0, 0, 0);
  }

  placeAt(spawn: SpawnPoint, yaw: number): void {
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.lastPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.health = this.config.maxHealth;
    this.alive = true;
    this.state = 'patrol';
    this.path = [];
    this.pathIndex = 0;
    this.memoryTimer = 0;
    this.reactionTimer = 0;
    this.stuckTimer = 0;
    // Fresh magazine after respawn so a bot never comes back mid-reload.
    this.weapon.mag = this.weapon.def.magazine;
    this.weapon.reserve = this.weapon.def.reserve;
    this.weapon.cooldown = 0;
    this.weapon.reloadPhase = 'none';
    this.weapon.reloadTimer = 0;
  }

  getEyePosition(target: THREE.Vector3): THREE.Vector3 {
    return target.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  private pickDestination(ctx: BotContext): void {
    const nav = ctx.nav;
    if (nav.nodes.length === 0) {
      this.path = [];
      return;
    }
    const from = nearestNode(nav, this.position.x, this.position.z);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const to = Math.floor(ctx.random() * nav.nodes.length);
      if (to === from) continue;
      const path = findPath(nav, from, to);
      if (path && path.length > 1) {
        this.path = path;
        // Index 0 is the node we are standing on, so start walking toward index 1.
        this.pathIndex = 1;
        return;
      }
    }
    this.path = [];
  }

  /** Fixed-step update. Returns what the game must react to: shots, sounds, deaths. */
  update(dt: number, ctx: BotContext): BotEvent[] {
    const events: BotEvent[] = [];
    for (const event of updateWeapon(this.weapon, dt)) {
      if (event.type === 'magOut') events.push({ type: 'sound', group: this.weapon.def.sounds.magOut });
      else if (event.type === 'magIn') events.push({ type: 'sound', group: this.weapon.def.sounds.magIn });
      else if (event.type === 'reloadEnd') events.push({ type: 'sound', group: this.weapon.def.sounds.end });
    }

    if (this.state === 'dead') {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.placeAt(this.farthestSpawn(ctx), angleTo(this.position, ctx.player.position));
        events.push({ type: 'respawned' });
      }
      return events;
    }

    const visible = this.canSee(ctx);

    if (visible) {
      if (this.state !== 'engage') {
        this.state = 'engage';
        this.reactionTimer = this.config.reactionTime;
      }
      this.memoryTimer = this.config.memoryTime;
      this.reactionTimer = Math.max(0, this.reactionTimer - dt);
    } else if (this.state === 'engage') {
      this.memoryTimer -= dt;
      if (this.memoryTimer <= 0) {
        this.state = 'patrol';
        this.pickDestination(ctx);
      }
    }

    if (this.state === 'engage') {
      this.updateEngage(dt, ctx, events);
    } else {
      this.updatePatrol(dt, ctx);
    }

    this.move(dt, ctx.collider);
    this.detectStuck(dt, ctx);

    return events;
  }

  private canSee(ctx: BotContext): boolean {
    const player = ctx.player;
    if (!player.alive) return false;

    toPlayer.subVectors(player.position, this.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();
    if (distance > this.config.sightRange) return false;

    if (this.state !== 'engage' && distance > 0.01) {
      const facing = angleDelta(this.yaw, angleTo(this.position, player.position));
      if (Math.abs(facing) > this.config.sightFov / 2) return false;
    }

    this.getEyePosition(botEye);
    aimPoint.set(player.position.x, player.position.y + player.eyeHeight * 0.75, player.position.z);
    return !ctx.collider.isLineBlocked(botEye, aimPoint);
  }

  private updateEngage(dt: number, ctx: BotContext, events: BotEvent[]): void {
    const player = ctx.player;
    toPlayer.subVectors(player.position, this.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();

    const targetYaw = angleTo(this.position, player.position);
    this.yaw = approachAngle(this.yaw, targetYaw, this.config.turnSpeed * dt);

    // Keep the preferred standoff distance and strafe to be a harder target.
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = this.config.strafeInterval * (0.7 + ctx.random() * 0.6);
      this.strafeDirection = ctx.random() < 0.5 ? -1 : 1;
    }

    moveDirection.set(0, 0, 0);
    if (distance > this.config.preferredRange * 1.35) {
      moveDirection.copy(toPlayer).normalize();
    } else if (distance < this.config.preferredRange * 0.6) {
      moveDirection.copy(toPlayer).normalize().multiplyScalar(-1);
    } else {
      strafeAxis.set(-toPlayer.z, 0, toPlayer.x);
      if (strafeAxis.lengthSq() > 1e-6) {
        strafeAxis.normalize().multiplyScalar(this.strafeDirection);
        moveDirection.copy(strafeAxis);
      }
    }

    const speed = distance > this.config.preferredRange ? this.config.runSpeed : this.config.walkSpeed;
    this.velocity.x = moveDirection.x * speed;
    this.velocity.z = moveDirection.z * speed;

    if (this.reactionTimer > 0) return;
    if (Math.abs(angleDelta(this.yaw, targetYaw)) > 0.14) return;

    const shot = triggerPull(this.weapon, ctx.random);
    if (!shot) return;
    if (shot.type === 'dry') {
      events.push({ type: 'sound', group: this.weapon.def.sounds.dry });
      return;
    }
    if (shot.type !== 'shot') return;

    this.getEyePosition(botEye);
    const spread = this.weapon.def.spread.move + this.config.aimError;
    const yaw = this.yaw + (ctx.random() * 2 - 1) * spread;
    const pitch = pitchTo(botEye, aimPoint.set(
      player.position.x,
      player.position.y + player.eyeHeight * 0.75,
      player.position.z,
    )) + (ctx.random() * 2 - 1) * spread;

    events.push({
      type: 'shot',
      origin: botEye.clone(),
      direction: lookDirection(yaw, pitch, new THREE.Vector3()),
    });
    this.shotsFired += 1;
  }

  private updatePatrol(dt: number, ctx: BotContext): void {
    if (this.path.length === 0 || this.pathIndex >= this.path.length) {
      this.pickDestination(ctx);
      if (this.path.length === 0) {
        this.velocity.x = 0;
        this.velocity.z = 0;
        return;
      }
    }

    const node = ctx.nav.nodes[this.path[this.pathIndex]];
    moveDirection.set(node.x - this.position.x, 0, node.z - this.position.z);
    const distance = moveDirection.length();
    if (distance < this.config.reachDistance) {
      this.pathIndex += 1;
      this.velocity.x = 0;
      this.velocity.z = 0;
      return;
    }

    moveDirection.divideScalar(distance);
    this.velocity.x = moveDirection.x * this.config.walkSpeed;
    this.velocity.z = moveDirection.z * this.config.walkSpeed;
    this.yaw = approachAngle(this.yaw, angleTo(this.position, node), this.config.turnSpeed * dt);
  }

  private move(dt: number, collider: WorldCollider): void {
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.velocity.y -= GRAVITY * dt;
    this.position.y += this.velocity.y * dt;

    const radius = this.radius;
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
    if (after - before > 1e-4 && this.velocity.y <= 0) this.velocity.y = 0;

    // Bots stay on the flat floor; the map has no climbable geometry in this stage.
    if (this.position.y <= collider.floorY) {
      this.position.y = collider.floorY;
      this.velocity.y = 0;
    }
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
  }

  /**
   * Bots walk straight into corners while strafing, so a bot that barely moved despite
   * wanting to must break out: flip the strafe and step back for a moment.
   */
  private detectStuck(dt: number, ctx: BotContext): void {
    const wanted = Math.hypot(this.velocity.x, this.velocity.z) * dt;
    const actual = this.position.distanceTo(this.lastPosition);
    this.lastPosition.copy(this.position);
    if (wanted < 0.01) {
      this.stuckTimer = 0;
      return;
    }
    if (actual < wanted * 0.35) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.5) {
        this.stuckTimer = 0;
        this.strafeDirection *= -1;
        this.strafeTimer = this.config.strafeInterval;
        if (this.state === 'patrol') this.pickDestination(ctx);
      }
    } else {
      this.stuckTimer = 0;
    }
  }

  private farthestSpawn(ctx: BotContext): SpawnPoint {
    let best = ctx.spawns[0];
    let bestDistance = -1;
    for (const spawn of ctx.spawns) {
      const dx = spawn.x - ctx.player.position.x;
      const dz = spawn.z - ctx.player.position.z;
      const distance = dx * dx + dz * dz;
      if (distance > bestDistance) {
        bestDistance = distance;
        best = spawn;
      }
    }
    return best;
  }
}
