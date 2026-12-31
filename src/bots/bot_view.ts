import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import type { Bot } from './bot.js';

const BODY_RADIUS = 0.34;
const BODY_LENGTH = 1.0;
const HEAD_RADIUS = 0.17;
const HEAD_HEIGHT = 1.62;
const FALL_TIME = 0.45;

/**
 * Placeholder body for a bot: a capsule torso plus a head sphere, so headshots are
 * visible and the hitbox matches what is drawn. Swapped for the animated Quaternius
 * soldier as soon as that pack is in the asset library.
 */
export class BotView {
  readonly group = new THREE.Group();

  private readonly body: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly marker: THREE.Mesh;
  private readonly weaponPivot = new THREE.Group();
  private fallProgress = 0;

  constructor(template: THREE.Object3D | null, bodyColor: number, headColor: number) {
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(BODY_RADIUS, BODY_LENGTH, 6, 14), bodyMaterial);
    this.body.position.y = BODY_RADIUS + BODY_LENGTH / 2;
    this.body.castShadow = true;
    this.group.add(this.body);

    const headMaterial = new THREE.MeshStandardMaterial({
      color: headColor,
      roughness: 0.7,
      metalness: 0.02,
    });
    this.head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 14, 10), headMaterial);
    this.head.position.y = HEAD_HEIGHT;
    this.head.castShadow = true;
    this.group.add(this.head);

    // Small facing marker so the player can read which way a bot looks at a glance.
    this.marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x2a2c28, roughness: 0.6 }),
    );
    this.marker.position.set(0, HEAD_HEIGHT - 0.02, -HEAD_RADIUS - 0.05);
    this.group.add(this.marker);

    if (template) {
      const clone = template.clone(true);
      clone.position.set(0.26, 1.18, -0.34);
      clone.rotation.set(0, 0, 0);
      clone.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
        }
      });
      this.weaponPivot.add(clone);
    }
    this.group.add(this.weaponPivot);
  }

  /** Loads and normalises the weapon model once; every bot view clones the result. */
  static async loadWeaponTemplate(
    file: string,
    resolveUrl: (relative: string) => string,
    targetLength: number,
    sourceLength: number,
  ): Promise<THREE.Group | null> {
    try {
      const gltf = await new GLTFLoader().loadAsync(resolveUrl(file));
      const root = gltf.scene;
      root.updateMatrixWorld(true);

      const holder = new THREE.Group();
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const clone = new THREE.Mesh(mesh.geometry, mesh.material);
        clone.matrixAutoUpdate = false;
        clone.matrix.copy(mesh.matrixWorld);
        holder.add(clone);
      });
      const scale = sourceLength > 0.001 ? targetLength / sourceLength : 1;
      holder.scale.setScalar(scale);
      // The model's long axis is +X; turn it to point down -Z, which is "forward".
      holder.rotation.y = Math.PI / 2;
      holder.updateMatrixWorld(true);
      return holder;
    } catch (error) {
      console.warn('[bot] weapon model failed to load', error);
      return null;
    }
  }

  update(bot: Bot, dt: number): void {
    this.group.visible = true;
    this.group.position.copy(bot.position);
    this.group.rotation.y = bot.yaw;

    const wantFall = bot.alive ? 0 : 1;
    const speed = dt / FALL_TIME;
    if (this.fallProgress < wantFall) this.fallProgress = Math.min(wantFall, this.fallProgress + speed);
    else if (this.fallProgress > wantFall) this.fallProgress = Math.max(wantFall, this.fallProgress - speed);

    // Tip over around the feet and settle on the ground.
    const eased = this.fallProgress * this.fallProgress * (3 - 2 * this.fallProgress);
    this.body.rotation.x = -eased * (Math.PI / 2);
    this.body.position.y =
      (BODY_RADIUS + BODY_LENGTH / 2) * (1 - eased) + BODY_RADIUS * eased;
    this.body.position.z = eased * (BODY_RADIUS + BODY_LENGTH / 2) * 0.9;
    this.head.visible = eased < 0.98;
    this.head.position.y = HEAD_HEIGHT * (1 - eased) + BODY_RADIUS * eased;
    this.head.position.z = eased * (BODY_LENGTH + BODY_RADIUS);
    this.marker.visible = eased < 0.5;
    this.weaponPivot.visible = eased < 0.98;
    this.weaponPivot.position.y = -eased * 0.9;
    this.weaponPivot.position.z = eased * 0.6;
  }
}
