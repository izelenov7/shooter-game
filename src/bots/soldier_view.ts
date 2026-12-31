import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import type { Bot } from './bot.js';
import type { ManifestModel } from '../world/types.js';

/** Bots are normalised to a real-world standing height in metres. */
export const SOLDIER_HEIGHT = 1.8;

/**
 * Quaternius characters face +Z (measured: during Shoot_OneHanded the right arm extends
 * along +Z), while the game's yaw 0 looks down -Z, so every body needs a half turn.
 */
const FACING_CORRECTION = Math.PI;

/** Grip offset from the fist along the bore, and bore height above the fist, in metres. */
const GUN_GRIP_BACK = 0.22;
const GUN_GRIP_UP = 0.05;
const GUN_LENGTH = 0.75;

const CROSSFADE = 0.14;

export type LocomotionClip = 'Idle' | 'Walk' | 'Run';

/** Pure locomotion choice so the thresholds are unit-testable. */
export function pickLocomotionClip(speed: number, walkSpeed: number, runSpeed: number): LocomotionClip {
  if (speed < 0.3) return 'Idle';
  if (speed < (walkSpeed + runSpeed) / 2) return 'Walk';
  return 'Run';
}

export interface SoldierTemplate {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  scale: number;
  /** Rotation for a gun pivot parented to FistR, calibrated from the Shoot pose. */
  gunPivotQuaternion: THREE.Quaternion;
}

const BONE_FIST = 'FistR';
const shootProbe = new THREE.Vector3();

/**
 * Loads a character GLB once and calibrates everything that must not be guessed:
 * the standing scale from the measured Idle height and the gun pivot from the
 * Shoot_OneHanded pose, where the fist's world orientation defines "holding a gun".
 */
export async function loadSoldierTemplate(
  entry: ManifestModel,
  resolveUrl: (relative: string) => string,
): Promise<SoldierTemplate> {
  const gltf = await new GLTFLoader().loadAsync(resolveUrl(entry.file));
  const scene = gltf.scene;

  const height = entry.height ?? SOLDIER_HEIGHT;
  const scale = SOLDIER_HEIGHT / Math.max(0.001, height);

  const clips = new Map<string, THREE.AnimationClip>();
  for (const clip of gltf.animations) clips.set(clip.name, clip);

  // Calibrate the gun pivot in the shooting pose: the bore must end up pointing along
  // the character's facing (+Z) while the grip sits in the fist.
  const mixer = new THREE.AnimationMixer(scene);
  const shoot = clips.get('Shoot_OneHanded');
  if (shoot) {
    const action = mixer.clipAction(shoot);
    action.play();
    mixer.setTime(shoot.duration * 0.5);
  }
  scene.updateMatrixWorld(true);

  const fist = scene.getObjectByName(BONE_FIST);
  const gunPivotQuaternion = new THREE.Quaternion();
  if (fist) {
    const fistQuat = fist.getWorldQuaternion(new THREE.Quaternion());
    // The weapon model's bore runs along +X and Ry(PI/2) turns +X into -Z, so in pivot
    // space the bore is -Z; solve for the pivot rotation that maps it onto world +Z.
    const boreInPivot = new THREE.Vector3(0, 0, -1);
    const targetInFistSpace = shootProbe.set(0, 0, 1).applyQuaternion(fistQuat.clone().invert());
    gunPivotQuaternion.setFromUnitVectors(boreInPivot, targetInFistSpace);
  }
  mixer.stopAllAction();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);

  return { scene, clips, scale, gunPivotQuaternion };
}

/** Loads the weapon that bots hold; returned object is cloned into every fist. */
export async function loadBotWeapon(
  weaponEntry: ManifestModel,
  resolveUrl: (relative: string) => string,
): Promise<THREE.Group | null> {
  try {
    const gltf = await new GLTFLoader().loadAsync(resolveUrl(weaponEntry.file));
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const bounds = weaponEntry.bounds;
    const holder = new THREE.Group();
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const clone = new THREE.Mesh(mesh.geometry, mesh.material);
      clone.matrixAutoUpdate = false;
      clone.matrix.copy(mesh.matrixWorld);
      clone.castShadow = true;
      holder.add(clone);
    });
    const length = bounds ? Math.max(0.001, bounds.size[0]) : 1;
    holder.scale.setScalar(GUN_LENGTH / length);
    // Bore along +X becomes bore along -Z, matching the pivot calibration above.
    holder.rotation.y = Math.PI / 2;
    holder.updateMatrixWorld(true);
    return holder;
  } catch (error) {
    console.warn('[soldier] weapon model failed to load', error);
    return null;
  }
}

export class SoldierView {
  readonly group: THREE.Group;

  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private active: THREE.AnimationAction | null = null;
  private death: THREE.AnimationAction | null = null;
  private shoot: THREE.AnimationAction | null = null;
  private dead = false;
  private lastShotCount = 0;

  constructor(
    template: SoldierTemplate,
    weapon: THREE.Group | null,
  ) {
    const clone = cloneSkinned(template.scene) as THREE.Group;
    clone.scale.setScalar(template.scale);
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
      }
    });

    this.group = clone;
    this.mixer = new THREE.AnimationMixer(clone);

    for (const [name, clip] of template.clips) {
      const action = this.mixer.clipAction(clip);
      this.actions.set(name, action);
    }

    const idle = this.actions.get('Idle');
    if (idle) {
      idle.play();
      this.active = idle;
    }
    const death = this.actions.get('Death');
    if (death) {
      death.loop = THREE.LoopOnce;
      death.clampWhenFinished = true;
      this.death = death;
    }
    const shoot = this.actions.get('Shoot_OneHanded');
    if (shoot) {
      shoot.loop = THREE.LoopOnce;
      this.shoot = shoot;
      this.mixer.addEventListener('finished', (event) => {
        if (event.action === shoot && this.active && !this.dead) {
          shoot.crossFadeTo(this.active, CROSSFADE, false);
        }
      });
    }

    if (weapon) {
      const fist = clone.getObjectByName(BONE_FIST);
      if (fist) {
        const pivot = new THREE.Object3D();
        pivot.quaternion.copy(template.gunPivotQuaternion);
        // Offsets are in fist-local units, which the root scale shrinks, so divide back.
        pivot.position.set(0, GUN_GRIP_UP / template.scale, -GUN_GRIP_BACK / template.scale);
        const gun = weapon.clone(true);
        gun.scale.divideScalar(template.scale);
        pivot.add(gun);
        fist.add(pivot);
      }
    }
  }

  update(bot: Bot, dt: number): void {
    this.group.position.copy(bot.position);
    this.group.rotation.y = bot.yaw + FACING_CORRECTION;

    if (!bot.alive) {
      if (!this.dead) {
        this.dead = true;
        if (this.death) {
          this.death.reset();
          if (this.active) this.active.crossFadeTo(this.death, 0.1, false);
          this.death.play();
        }
      }
      this.mixer.update(dt);
      return;
    }
    if (this.dead) {
      this.dead = false;
      this.death?.stop();
      this.shoot?.stop();
      const idle = this.actions.get('Idle');
      if (idle) {
        idle.reset().play();
        this.active = idle;
      }
    }

    if (bot.shotsFired !== this.lastShotCount) {
      this.lastShotCount = bot.shotsFired;
      if (this.shoot && this.active) {
        this.shoot.reset();
        this.active.crossFadeTo(this.shoot, 0.05, false);
        this.shoot.play();
      }
    }

    const name = pickLocomotionClip(bot.speed, bot.walkSpeed, bot.runSpeed);
    const next = this.actions.get(name);
    if (next && next !== this.active && !this.shoot?.isRunning()) {
      if (this.active) this.active.crossFadeTo(next, CROSSFADE, false);
      next.reset().play();
      this.active = next;
    }

    this.mixer.update(dt);
  }
}
