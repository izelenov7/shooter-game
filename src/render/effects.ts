import * as THREE from 'three';

import { radialTexture } from './textures.js';

interface Puff {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  growth: number;
}

interface Tracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

const PUFF_LIFE = 0.3;
const TRACER_LIFE = 0.07;

/** Pooled impact puffs and bullet tracers. Everything is procedural, no image assets. */
export class Effects {
  private readonly puffs: Puff[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly texture: THREE.CanvasTexture;
  private puffCursor = 0;
  private tracerCursor = 0;

  constructor(
    scene: THREE.Scene,
    puffCount = 36,
    tracerCount = 18,
  ) {
    this.texture = radialTexture(64);

    for (let i = 0; i < puffCount; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: this.texture,
        color: 0xc9c2b2,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: true,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      scene.add(sprite);
      this.puffs.push({ sprite, life: 0, maxLife: PUFF_LIFE, growth: 1 });
    }

    for (let i = 0; i < tracerCount; i += 1) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(6), 3),
      );
      const material = new THREE.LineBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const line = new THREE.Line(geometry, material);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.tracers.push({ line, life: 0, maxLife: TRACER_LIFE });
    }
  }

  impact(point: THREE.Vector3, normal: THREE.Vector3, color = 0xc9c2b2): void {
    const puff = this.puffs[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % this.puffs.length;

    puff.sprite.position.copy(point).addScaledVector(normal, 0.03);
    puff.sprite.material.color.setHex(color);
    puff.sprite.material.opacity = 0.85;
    puff.sprite.scale.setScalar(0.14);
    puff.sprite.visible = true;
    puff.life = puff.maxLife;
    puff.growth = 1.6;
  }

  /** Impact that throws a small amount of dust along the surface normal. */
  dust(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.impact(point, normal, 0xb0a894);
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const entry = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;

    const attribute = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attribute.setXYZ(0, from.x, from.y, from.z);
    attribute.setXYZ(1, to.x, to.y, to.z);
    attribute.needsUpdate = true;
    entry.line.geometry.computeBoundingSphere();
    (entry.line.material as THREE.LineBasicMaterial).opacity = 0.5;
    entry.line.visible = true;
    entry.life = entry.maxLife;
  }

  update(dt: number): void {
    for (const puff of this.puffs) {
      if (puff.life <= 0) continue;
      puff.life -= dt;
      if (puff.life <= 0) {
        puff.sprite.visible = false;
        puff.sprite.material.opacity = 0;
        continue;
      }
      const t = puff.life / puff.maxLife;
      puff.sprite.material.opacity = 0.85 * t;
      puff.sprite.scale.addScalar(dt * puff.growth);
    }

    for (const entry of this.tracers) {
      if (entry.life <= 0) continue;
      entry.life -= dt;
      if (entry.life <= 0) {
        entry.line.visible = false;
        (entry.line.material as THREE.LineBasicMaterial).opacity = 0;
        continue;
      }
      (entry.line.material as THREE.LineBasicMaterial).opacity = 0.5 * (entry.life / entry.maxLife);
    }
  }

  dispose(): void {
    for (const puff of this.puffs) {
      puff.sprite.material.dispose();
    }
    for (const entry of this.tracers) {
      entry.line.geometry.dispose();
      (entry.line.material as THREE.Material).dispose();
    }
    this.texture.dispose();
  }
}
