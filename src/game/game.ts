import * as THREE from 'three';

import manifestJson from '../assets/manifest.json';
import { SoundBank } from '../audio/sound.js';
import { Bot, type BotContext, type BotEvent } from '../bots/bot.js';
import { loadBotWeapon, loadSoldierTemplate, SoldierView } from '../bots/soldier_view.js';
import type { Combatant } from '../combat/combatant.js';
import { resolveShot, type ShotResult } from '../combat/hitscan.js';
import { lookDirection, rightVector } from '../core/angles.js';
import { FixedTimestepClock } from '../core/clock.js';
import { Input } from '../core/input.js';
import { Player, PLAYER_CONFIG } from '../player/player.js';
import { Effects } from '../render/effects.js';
import { createRenderer, followWithSun, type RenderContext } from '../render/renderer.js';
import { Viewmodel } from '../render/viewmodel.js';
import { Hud } from '../ui/hud.js';
import { RIFLE, SMG } from '../weapons/definitions.js';
import {
  beginReload,
  createWeapon,
  isReloading,
  reloadProgress,
  spreadFor,
  triggerPull,
  updateWeapon,
  type WeaponEvent,
  type WeaponState,
} from '../weapons/weapon.js';
import { assetUrl, buildLevel, type BuiltLevel } from '../world/level.js';
import { crossroad } from '../world/levels/crossroad.js';
import { parseManifest } from '../world/manifest.js';
import type { AssetManifest } from '../world/types.js';

const STEP = 1 / 60;
const BOT_COUNT = 2;
const PITCH_LIMIT = Math.PI / 2 - 0.01;

export class Game {
  private readonly manifest: AssetManifest = parseManifest(manifestJson);
  private readonly player = new Player();
  private readonly weapon: WeaponState = createWeapon(RIFLE);
  private readonly bots: Bot[] = [];
  private readonly botViews: SoldierView[] = [];
  private readonly sound = new SoundBank();
  private readonly hud = new Hud();
  private readonly clock = new FixedTimestepClock(STEP);

  private render!: RenderContext;
  private level!: BuiltLevel;
  private viewmodel!: Viewmodel;
  private effects!: Effects;
  private input!: Input;

  private paused = true;
  private started = false;
  private lastTime = 0;
  private notice = '';
  private noticeTimer = 0;
  private soundsRequested = false;

  private readonly eye = new THREE.Vector3();
  private readonly aimDirection = new THREE.Vector3();
  private readonly aimRight = new THREE.Vector3();
  private readonly aimUp = new THREE.Vector3();
  private readonly shotDirection = new THREE.Vector3();
  private readonly muzzleWorld = new THREE.Vector3();
  private readonly listener = {
    position: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    right: new THREE.Vector3(),
  };

  async init(canvas: HTMLCanvasElement): Promise<void> {
    this.render = createRenderer(canvas);
    this.input = new Input(canvas);
    this.input.attach();
    this.input.onLockChange = (locked) => this.onLockChange(locked);

    this.hud.setVisible(true);
    this.hud.setOverlay(true, 'Загрузка уровня...', undefined, false);

    this.level = await buildLevel(crossroad, this.manifest);
    this.render.scene.add(this.level.visual);
    this.effects = new Effects(this.render.scene);

    const playerSpawn = this.level.def.playerSpawns[0];
    this.player.placeAt(playerSpawn, 0);

    const smgEntry = this.manifest.models[SMG.model];
    const botWeapon = await loadBotWeapon(smgEntry, assetUrl);
    const variantIds = [
      'soldier_male',
      'soldier_blue_male',
      'soldier_female',
      'soldier_blue_female',
    ].filter((id) => this.manifest.models[id]);
    if (variantIds.length === 0) {
      throw new Error('no soldier models in the manifest; run npm run assets:prepare');
    }
    const templates = await Promise.all(
      variantIds.map((id) => loadSoldierTemplate(this.manifest.models[id], assetUrl)),
    );

    for (let index = 0; index < BOT_COUNT; index += 1) {
      const spawn = this.level.def.botSpawns[index % this.level.def.botSpawns.length];
      const bot = new Bot(index + 1);
      // Bots start at the north end facing the player spawns, so yaw = PI (towards +Z).
      bot.placeAt(spawn, Math.PI);
      const view = new SoldierView(templates[index % templates.length], botWeapon);
      this.bots.push(bot);
      this.botViews.push(view);
      this.render.scene.add(view.group);
    }

    this.viewmodel = new Viewmodel();
    const rifleEntry = this.manifest.models[RIFLE.model];
    await this.viewmodel.load(RIFLE, rifleEntry.bounds ?? null, rifleEntry.file, assetUrl);
    this.render.viewScene.add(this.viewmodel.group);

    console.info('[level]', this.level.stats, 'issues:', this.level.issues.length);

    this.hud.setOverlay(true, `${this.level.def.name} - бой с ${BOT_COUNT} ботами`, 'Начать', true);
    this.hud.onOverlayButton(() => this.begin());

    this.lastTime = performance.now();
    this.render.renderer.setAnimationLoop(this.frame);
  }

  private begin(): void {
    this.sound.ensureContext();
    if (!this.soundsRequested) {
      this.soundsRequested = true;
      void this.loadSounds();
    }
    this.started = true;
    this.input.requestLock();
  }

  private async loadSounds(): Promise<void> {
    const groups = new Set<string>();
    for (const def of [RIFLE, SMG]) {
      for (const group of Object.values(def.sounds)) groups.add(group);
    }
    try {
      await this.sound.load(this.manifest, [...groups]);
    } catch (error) {
      console.warn('[audio] some samples failed to load', error);
    }
  }

  private onLockChange(locked: boolean): void {
    this.paused = !locked;
    if (locked) {
      this.hud.setOverlay(false);
      this.lastTime = performance.now();
      this.clock.reset();
    } else if (this.started) {
      this.hud.setOverlay(true, 'Пауза', 'Продолжить', true);
    }
  }

  private frame = (timeMs: number): void => {
    const rawDelta = Math.min(0.25, Math.max(0, (timeMs - this.lastTime) / 1000));
    this.lastTime = timeMs;

    if (!this.paused) {
      const steps = this.clock.update(rawDelta);
      for (let i = 0; i < steps; i += 1) this.step(STEP);
    }

    this.renderFrame(this.paused ? 0 : rawDelta);
    this.input.endFrame();
  };

  private step(dt: number): void {
    this.player.update(dt, this.input, this.level.collider);

    // Weapon timers advance before the trigger is sampled so a shot fired this step
    // keeps its full interval instead of losing one tick to the same frame.
    for (const event of updateWeapon(this.weapon, dt)) {
      this.playWeaponEvent(event);
    }
    if (this.player.alive) {
      this.handleWeaponInput();
    }

    if (!this.player.alive && this.player.respawnTimer <= 0) this.respawnPlayer();

    const context: BotContext = {
      collider: this.level.collider,
      nav: this.level.nav,
      player: this.player,
      spawns: this.level.def.botSpawns,
      random: Math.random,
    };
    for (const bot of this.bots) {
      for (const event of bot.update(dt, context)) this.handleBotEvent(bot, event);
    }

    if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) this.notice = '';
    }
  }

  private handleWeaponInput(): void {
    if (this.input.wasPressed('reload')) beginReload(this.weapon);

    const def = this.weapon.def;
    const wantsFire = def.fireMode === 'auto' ? this.input.isFiring() : this.input.firePressed();
    if (!wantsFire) return;

    const event = triggerPull(this.weapon, Math.random);
    if (!event) return;
    if (event.type === 'shot') this.firePlayerShot();
    else if (event.type === 'dry') this.sound.playLocal(def.sounds.dry, 0.6);
  }

  private playWeaponEvent(event: WeaponEvent): void {
    const sounds = this.weapon.def.sounds;
    if (event.type === 'magOut') this.sound.playLocal(sounds.magOut, 0.75);
    else if (event.type === 'magIn') this.sound.playLocal(sounds.magIn, 0.8);
    else if (event.type === 'reloadEnd') this.sound.playLocal(sounds.end, 0.8);
  }

  private aimYaw(): number {
    return this.player.yaw + this.weapon.recoilYaw;
  }

  private aimPitch(): number {
    const pitch = this.player.pitch + this.weapon.recoilPitch;
    return Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, pitch));
  }

  /** Cone spread around the aim direction, uniform inside the cone. */
  private spreadDirection(base: THREE.Vector3, spread: number, out: THREE.Vector3): void {
    if (spread <= 0) {
      out.copy(base);
      return;
    }
    this.aimRight.set(0, 1, 0).cross(base);
    if (this.aimRight.lengthSq() < 1e-8) this.aimRight.set(1, 0, 0);
    this.aimRight.normalize();
    this.aimUp.crossVectors(this.aimRight, base).normalize();

    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * spread;
    out
      .copy(base)
      .addScaledVector(this.aimRight, Math.cos(angle) * radius)
      .addScaledVector(this.aimUp, Math.sin(angle) * radius)
      .normalize();
  }

  private firePlayerShot(): void {
    const def = this.weapon.def;
    const origin = this.player.getEyePosition(this.eye);
    lookDirection(this.aimYaw(), this.aimPitch(), this.aimDirection);
    this.spreadDirection(
      this.aimDirection,
      spreadFor(this.weapon, this.player.speed > 0.6, !this.player.grounded),
      this.shotDirection,
    );

    const result = resolveShot(
      origin,
      this.shotDirection,
      def.range,
      def.damage,
      this.level.collider,
      this.bots,
      this.player,
    );

    this.updateListener();
    this.viewmodelMuzzle(this.muzzleWorld);
    this.presentShot(result, this.muzzleWorld, this.player);
    this.viewmodel.showFlash();

    this.sound.playLocal(def.sounds.close, 1);
    this.sound.playLocal(def.sounds.shell, 0.4, 0.28);
  }

  private viewmodelMuzzle(target: THREE.Vector3): THREE.Vector3 {
    target.copy(this.viewmodel.muzzle);
    // Shots resolve during the simulation step, before the renderer refreshes the camera
    // matrix, so the pose used for this frame has to be committed here.
    this.render.camera.updateMatrixWorld();
    return this.render.camera.localToWorld(target);
  }

  private handleBotEvent(bot: Bot, event: BotEvent): void {
    if (event.type === 'sound') {
      this.updateListener();
      this.sound.playAt(event.group, bot.getEyePosition(this.eye), this.listener, 0.7);
      return;
    }
    if (event.type !== 'shot') return;

    this.updateListener();
    const beforeHealth = this.player.health;
    const result = resolveShot(
      event.origin,
      event.direction,
      bot.weapon.def.range,
      bot.weapon.def.damage,
      this.level.collider,
      [this.player, ...this.bots],
      bot,
    );

    this.sound.playLayered(bot.weapon.def.sounds, event.origin, this.listener, 1);
    this.presentShot(result, event.origin, bot);

    if (result.target === this.player && this.player.health < beforeHealth) {
      const taken = beforeHealth - this.player.health;
      this.hud.flashDamage(Math.min(1, taken / 35));
      if (!this.player.alive) this.showNotice('Вы убиты', 2.5);
    }
  }

  private presentShot(
    result: ShotResult,
    from: THREE.Vector3,
    shooter: Combatant | null,
  ): void {
    const ownWeapon = shooter === this.player;
    if (!ownWeapon || result.distance > 1.2) this.effects.tracer(from, result.point);

    if (result.target) {
      const wasAlive = result.target.alive;
      result.target.applyDamage(result.damage, result.zone ?? 'body', shooter);
      const killed = wasAlive && !result.target.alive;
      if (ownWeapon) {
        this.hud.hitmark(killed);
        if (killed) {
          this.player.kills += 1;
          this.showNotice('Противник уничтожен', 1.6);
        }
      }
      this.effects.impact(result.point, result.normal, 0x8d3327);
      return;
    }
    this.effects.dust(result.point, result.normal);
  }

  private updateListener(): void {
    this.listener.position.copy(this.render.camera.position);
    lookDirection(this.aimYaw(), this.aimPitch(), this.listener.forward);
    rightVector(this.aimYaw(), this.listener.right);
  }

  private showNotice(text: string, seconds: number): void {
    this.notice = text;
    this.noticeTimer = seconds;
  }

  private respawnPlayer(): void {
    const spawns = this.level.def.playerSpawns;
    let best = spawns[0];
    let bestDistance = -1;
    for (const spawn of spawns) {
      let nearest = Infinity;
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        const distance = Math.hypot(bot.position.x - spawn.x, bot.position.z - spawn.z);
        nearest = Math.min(nearest, distance);
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        best = spawn;
      }
    }
    this.player.placeAt(best, 0);
    this.weapon.mag = this.weapon.def.magazine;
    this.weapon.reserve = this.weapon.def.reserve;
    this.weapon.cooldown = 0;
    this.weapon.reloadPhase = 'none';
    this.weapon.reloadTimer = 0;
    this.weapon.recoilPitch = 0;
    this.weapon.recoilYaw = 0;
    this.showNotice('', 0);
  }

  private renderFrame(dt: number): void {
    const camera = this.render.camera;
    this.player.getEyePosition(this.eye);
    camera.position.copy(this.eye);
    camera.rotation.set(this.aimPitch(), this.aimYaw(), 0);

    this.updateListener();
    followWithSun(this.render.sun, camera.position);

    this.viewmodel.group.visible = this.player.alive;
    this.viewmodel.update(dt, {
      speed: this.player.speed,
      grounded: this.player.grounded,
      kick: this.weapon.recoilPitch,
      reloading: isReloading(this.weapon),
    });

    for (let i = 0; i < this.bots.length; i += 1) this.botViews[i].update(this.bots[i], dt);
    this.effects.update(dt);

    const renderer = this.render.renderer;
    renderer.render(this.render.scene, camera);
    if (this.viewmodel.group.visible) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(this.render.viewScene, this.render.viewCamera);
      renderer.autoClear = true;
    }

    this.hud.update(dt, {
      health: this.player.health,
      maxHealth: PLAYER_CONFIG.maxHealth,
      mag: this.weapon.mag,
      reserve: this.weapon.reserve,
      weaponName: this.weapon.def.name,
      kills: this.player.kills,
      deaths: this.player.deaths,
      reloadProgress: reloadProgress(this.weapon),
      message: this.currentMessage(),
    });
  }

  private currentMessage(): string {
    if (!this.player.alive) {
      return `Возрождение через ${Math.max(0, this.player.respawnTimer).toFixed(1)} с`;
    }
    return this.notice;
  }

  dispose(): void {
    this.render.renderer.setAnimationLoop(null);
    this.effects.dispose();
    this.level.collider.dispose();
    this.render.dispose();
  }
}
