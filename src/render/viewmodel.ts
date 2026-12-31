import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import type { WeaponDef } from '../weapons/definitions.js';
import type { ModelBounds } from '../world/types.js';
import { flashTexture } from './textures.js';

export interface ViewmodelPose {
  /** Horizontal speed in m/s, drives the walk bob. */
  speed: number;
  grounded: boolean;
  /** Accumulated weapon kick in radians, pushes the gun back and up. */
  kick: number;
  reloading: boolean;
}

const BOB_AMOUNT = 0.013;
const BOB_FREQUENCY = 9;

/**
 * Centroid of the front quarter of a model's vertices, in bbox-centred space.
 * For a gun that region is the barrel and front sight, so its Y/Z is the bore axis.
 */
export function computeBoreAxis(
  root: THREE.Object3D,
  recenter: THREE.Matrix4,
  bounds: ModelBounds,
): THREE.Vector3 {
  const cut = bounds.max[0] - bounds.size[0] * 0.25;
  const sum = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  let count = 0;

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!attr) return;
    for (let i = 0; i < attr.count; i += 1) {
      vertex.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
      if (vertex.x < cut) continue;
      vertex.applyMatrix4(recenter);
      sum.add(vertex);
      count += 1;
    }
  });

  return count === 0 ? sum : sum.divideScalar(count);
}

/**
 * First-person weapon, drawn in its own scene so it never clips into level geometry.
 *
 * The source model is normalised to its bounding box centre and scaled so the barrel is
 * `def.view.length` metres long, which keeps packs with arbitrary export scales
 * interchangeable without per-model tuning.
 */
export class Viewmodel {
  readonly group = new THREE.Group();
  /** Muzzle position in view space; the game reads it to start tracers. */
  readonly muzzle = new THREE.Vector3();

  private readonly gun = new THREE.Group();
  private readonly content = new THREE.Group();
  private readonly flash: THREE.Sprite;
  private readonly baseOffset = new THREE.Vector3();
  private readonly baseRotation = new THREE.Euler();
  private readonly localMuzzle = new THREE.Vector3();

  private flashTimer = 0;
  private bobTime = 0;
  private kick = 0;
  private reloadDip = 0;

  constructor() {
    const material = new THREE.SpriteMaterial({
      map: flashTexture(128),
      color: 0xffd9a0,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.flash = new THREE.Sprite(material);
    this.flash.visible = false;
    this.flash.renderOrder = 10;

    this.gun.add(this.content);
    this.gun.add(this.flash);
    this.group.add(this.gun);
  }

  /**
   * @param file      asset path relative to the deployed root, e.g. `models/weapon_rifle.glb`
   * @param resolveUrl turns that path into a fetchable URL
   */
  async load(
    def: WeaponDef,
    bounds: ModelBounds | null,
    file: string,
    resolveUrl: (relative: string) => string,
  ): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(resolveUrl(file));
    const root = gltf.scene;
    root.updateMatrixWorld(true);

    const length = bounds ? Math.max(0.001, bounds.size[0]) : def.view.length;
    const scale = def.view.length / length;
    const recenter = bounds
      ? new THREE.Matrix4().makeTranslation(-bounds.center[0], -bounds.center[1], -bounds.center[2])
      : new THREE.Matrix4();

    this.content.clear();
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const clone = new THREE.Mesh(mesh.geometry, mesh.material);
      clone.matrixAutoUpdate = false;
      clone.matrix.copy(new THREE.Matrix4().multiplyMatrices(recenter, mesh.matrixWorld));
      clone.castShadow = false;
      clone.receiveShadow = false;
      this.content.add(clone);
    });
    this.content.scale.setScalar(scale);
    this.content.updateMatrixWorld(true);

    // The bore axis, not the bbox centre, is what must sit at the view offset: on a
    // rifle the magazine drags the bbox centre well below the barrel, which made the
    // gun appear held at head height.
    const bore = bounds ? computeBoreAxis(root, recenter, bounds) : new THREE.Vector3();
    this.gun.position.set(
      def.view.offset[0] - bore.x * scale,
      def.view.offset[1] - bore.y * scale,
      def.view.offset[2] - bore.z * scale,
    );
    this.baseOffset.copy(this.gun.position);
    this.baseRotation.set(def.view.rotation[0], def.view.rotation[1], def.view.rotation[2]);
    this.gun.rotation.copy(this.baseRotation);

    // Muzzle in gun-local space: half the barrel length ahead, on the bore axis.
    this.localMuzzle.set(def.view.length / 2, bore.y * scale, bore.z * scale);
    this.flash.position.copy(this.localMuzzle);
    this.flash.scale.setScalar(0.32);
    this.gun.updateMatrixWorld(true);
    this.refreshMuzzle();
  }

  private refreshMuzzle(): void {
    this.muzzle.copy(this.localMuzzle);
    this.gun.localToWorld(this.muzzle);
  }

  showFlash(): void {
    this.flashTimer = 0.055;
    this.kick = 1;
    this.flash.visible = true;
    this.flash.material.rotation = Math.random() * Math.PI;
    const size = 0.26 + Math.random() * 0.16;
    this.flash.scale.set(size, size, 1);
  }

  update(dt: number, pose: ViewmodelPose): void {
    this.bobTime += dt * BOB_FREQUENCY * Math.min(1.7, 0.6 + pose.speed / 5);
    const bob = (pose.grounded ? 1 : 0.25) * Math.min(1, pose.speed / 4);
    const bobX = Math.sin(this.bobTime) * BOB_AMOUNT * bob;
    const bobY = Math.abs(Math.cos(this.bobTime)) * BOB_AMOUNT * bob;

    this.kick = Math.max(0, this.kick - dt * 11);
    this.reloadDip += ((pose.reloading ? 1 : 0) - this.reloadDip) * Math.min(1, dt * 9);
    const recoil = Math.min(1, pose.kick * 6);

    this.gun.position.set(
      this.baseOffset.x + bobX,
      this.baseOffset.y + bobY - this.reloadDip * 0.14,
      this.baseOffset.z + (this.kick + recoil) * 0.05,
    );
    this.gun.rotation.set(
      this.baseRotation.x + (this.kick + recoil) * 0.07 + this.reloadDip * 0.45,
      this.baseRotation.y,
      this.baseRotation.z,
    );
    this.gun.updateMatrixWorld(true);

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flash.material.opacity = Math.max(0, this.flashTimer / 0.055);
      if (this.flashTimer <= 0) {
        this.flash.visible = false;
        this.flash.material.opacity = 1;
      }
    }
    this.refreshMuzzle();
  }
}
