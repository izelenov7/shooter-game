/**
 * Report which bones the topmost vertices of each skinned primitive are weighted to.
 * Unweighted (or helper-bone weighted) vertices stay in bind pose and show up as junk
 * floating above an animated character.
 *
 * Usage: node tools/probe_skin_weights.mjs <path-to.gltf> [yThreshold]
 */

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

if (typeof globalThis.ProgressEvent === 'undefined') {
  globalThis.ProgressEvent = class ProgressEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.lengthComputable = Boolean(init.lengthComputable);
      this.loaded = init.loaded ?? 0;
      this.total = init.total ?? 0;
    }
  };
}

const file = process.argv[2];
const threshold = Number(process.argv[3] ?? 2.4);

const gltf = await new Promise((resolve, reject) => {
  new GLTFLoader().parse(readFileSync(file, 'utf8'), '', resolve, reject);
});

const bones = [];
gltf.scene.traverse((o) => {
  if (o.isBone) bones.push(o);
});

gltf.scene.traverse((o) => {
  if (!o.isSkinnedMesh) return;
  const position = o.geometry.getAttribute('position');
  const skinIndex = o.geometry.getAttribute('skinIndex');
  const skinWeight = o.geometry.getAttribute('skinWeight');
  const tall = new Map();
  let total = 0;
  for (let i = 0; i < position.count; i += 1) {
    total += 1;
    if (position.getY(i) < threshold) continue;
    if (!skinIndex || !skinWeight) {
      tall.set('NO SKIN ATTRS', (tall.get('NO SKIN ATTRS') ?? 0) + 1);
      continue;
    }
    const names = [];
    for (let s = 0; s < 4; s += 1) {
      const w = skinWeight.getComponent(i, s);
      if (w <= 0.001) continue;
      const bone = o.skeleton.bones[skinIndex.getComponent(i, s)];
      names.push(`${bone ? bone.name : '?'}:${w.toFixed(2)}`);
    }
    const key = names.join('+') || 'ZERO WEIGHT';
    tall.set(key, (tall.get(key) ?? 0) + 1);
  }
  const listed = [...tall.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(`${o.name}: ${position.count} verts, above y=${threshold}: ${[...tall.values()].reduce((a, b) => a + b, 0)}`);
  for (const [key, count] of listed) console.log(`   ${count} x ${key}`);
});

console.log(`bones: ${bones.map((b) => b.name).join(', ')}`);
