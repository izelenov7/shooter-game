/**
 * Probe a rigged glTF character in plain Node: bind-pose height, and the direction the
 * right fist points while playing Shoot_OneHanded, which reveals the model's facing axis.
 *
 * Usage: node tools/probe_character.mjs <path-to.gltf>
 */

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// three's FileLoader reports progress with a DOM class Node does not provide.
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
const text = readFileSync(file, 'utf8');

const gltf = await new Promise((resolve, reject) => {
  new GLTFLoader().parse(text, '', resolve, reject);
});

const scene = gltf.scene;
scene.updateMatrixWorld(true);

const box = new THREE.Box3().setFromObject(scene);
const size = box.getSize(new THREE.Vector3());
console.log(`bind bbox size = ${size.x.toFixed(3)} x ${size.y.toFixed(3)} x ${size.z.toFixed(3)}, minY = ${box.min.y.toFixed(3)}`);

const byName = new Map();
scene.traverse((o) => byName.set(o.name, o));

// GLTFLoader sanitises bone names (dots are stripped), so look joints up that way.
const fist = byName.get('FistR');
const head = byName.get('Head');
const root = byName.get('Bone');
const upper = byName.get('UpperArmR');
if (!fist || !head || !root || !upper) {
  console.error('expected joints not found:', [...byName.keys()].join(', '));
  process.exit(1);
}

const mixer = new THREE.AnimationMixer(scene);
const clip = THREE.AnimationClip.findByName(gltf.animations, 'Shoot_OneHanded');
if (!clip) {
  console.error('Shoot_OneHanded clip missing');
  process.exit(1);
}
const action = mixer.clipAction(clip);
action.play();

const report = (label) => {
  scene.updateMatrixWorld(true);
  const f = fist.getWorldPosition(new THREE.Vector3());
  const h = head.getWorldPosition(new THREE.Vector3());
  const u = upper.getWorldPosition(new THREE.Vector3());
  const aim = f.clone().sub(u);
  console.log(
    `${label}: fist=(${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)}) ` +
      `headY=${h.y.toFixed(2)} armDir=(${aim.x.toFixed(2)}, ${aim.y.toFixed(2)}, ${aim.z.toFixed(2)})`,
  );
};

mixer.setTime(0);
report('t=0.00');
mixer.setTime(clip.duration * 0.4);
report(`t=${(clip.duration * 0.4).toFixed(2)}`);
mixer.setTime(clip.duration * 0.6);
report(`t=${(clip.duration * 0.6).toFixed(2)}`);

// Rest pose for reference: stop the action and reset to the bind pose.
mixer.stopAllAction();
scene.traverse((o) => {
  if (o.isBone) o.rotation.set(0, 0, 0);
});
scene.updateMatrixWorld(true);
const restFist = fist.getWorldPosition(new THREE.Vector3());
console.log(`rest fist=(${restFist.x.toFixed(2)}, ${restFist.y.toFixed(2)}, ${restFist.z.toFixed(2)})`);

// True standing height: the bind pose has raised arms, so measure the skinned mesh in
// the Idle pose instead. SkinnedMesh.computeBoundingBox bakes the current skeleton pose.
const idle = THREE.AnimationClip.findByName(gltf.animations, 'Idle');
const idleAction = mixer.clipAction(idle);
idleAction.play();
mixer.setTime(0.5);
scene.updateMatrixWorld(true);
const skinnedBox = new THREE.Box3();
const vertex = new THREE.Vector3();
scene.traverse((o) => {
  if (!o.isSkinnedMesh) return;
  const position = o.geometry.getAttribute('position');
  const meshBox = new THREE.Box3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i);
    o.applyBoneTransform(i, vertex);
    meshBox.expandByPoint(vertex);
  }
  const s = meshBox.getSize(new THREE.Vector3());
  console.log(
    `  ${o.name}: y ${meshBox.min.y.toFixed(2)}..${meshBox.max.y.toFixed(2)} ` +
      `size ${s.x.toFixed(2)} x ${s.y.toFixed(2)} x ${s.z.toFixed(2)}`,
  );
  skinnedBox.union(meshBox);
});
const skinnedSize = skinnedBox.getSize(new THREE.Vector3());
console.log(
  `idle skinned bbox = ${skinnedSize.x.toFixed(3)} x ${skinnedSize.y.toFixed(3)} x ${skinnedSize.z.toFixed(3)}, ` +
    `minY=${skinnedBox.min.y.toFixed(3)} maxY=${skinnedBox.max.y.toFixed(3)} -> scale for 1.8 m = ${(1.8 / skinnedSize.y).toFixed(4)}`,
);
const idleFist = fist.getWorldPosition(new THREE.Vector3());
console.log(
  `idle fist=(${idleFist.x.toFixed(2)}, ${idleFist.y.toFixed(2)}, ${idleFist.z.toFixed(2)}) ` +
    `hips=${byName.get('Hips').getWorldPosition(new THREE.Vector3()).y.toFixed(2)} ` +
    `head=${head.getWorldPosition(new THREE.Vector3()).y.toFixed(2)}`,
);

console.log(`clips: ${gltf.animations.map((a) => `${a.name}:${a.duration.toFixed(2)}`).join(', ')}`);
