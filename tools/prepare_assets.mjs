/**
 * Build the runtime asset set from the raw `assets/` library.
 *
 * Copies the curated GLB models, textures and sounds into `public/assets/`, converts the
 * OBJ weapons to GLB, and writes `src/assets/manifest.json` with bounding boxes so the
 * level builder can align models that are not centred on their own origin.
 *
 * Run: npm run assets:prepare
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

import { audioGroups, characterClips, characters, models, objModels, textures } from './asset_list.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_MODELS = join(ROOT, 'public', 'assets', 'models');
const OUT_TEXTURES = join(ROOT, 'public', 'assets', 'textures');
const OUT_AUDIO = join(ROOT, 'public', 'assets', 'audio');
const MANIFEST = join(ROOT, 'src', 'assets', 'manifest.json');

// GLTFLoader reports progress with a DOM class Node does not provide.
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

// GLTFExporter assembles the GLB through FileReader, which Node does not expose.
// The exporter assigns onloadend *after* calling readAsArrayBuffer, so the shim must
// resolve asynchronously; blob.arrayBuffer() already defers to a microtask.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReaderShim {
    readAsArrayBuffer(blob) {
      Promise.resolve(blob)
        .then((b) => b.arrayBuffer())
        .then(
          (result) => {
            this.result = result;
            this.onload?.({ target: this });
            this.onloadend?.({ target: this });
          },
          (error) => {
            this.error = error;
            this.onerror?.({ target: this });
            this.onloadend?.({ target: this });
          },
        );
    }

    readAsDataURL() {
      throw new Error('FileReaderShim: readAsDataURL is not supported (binary export only)');
    }
  };
}

const p = (...parts) => join(ROOT, ...parts);
const errors = [];

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

function parseGlbJson(buffer) {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error('not a binary glTF');
  const chunkLength = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  if (chunkType !== 0x4e4f534a) throw new Error('first chunk is not JSON');
  const bytes = new Uint8Array(buffer, 20, chunkLength);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function nodeMatrix(node) {
  if (node.matrix) return node.matrix;
  const [tx = 0, ty = 0, tz = 0] = node.translation ?? [];
  const [sx = 1, sy = 1, sz = 1] = node.scale ?? [];
  const [x = 0, y = 0, z = 0, w = 1] = node.rotation ?? [];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  // Column-major, matching glTF. Scale is folded into the basis columns.
  return [
    (1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0,
    (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0,
    (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function mulMat(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] =
        a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function applyMat(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

/** Bounding box of a whole glTF scene, folding in node transforms. */
function boundsOf(doc) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let seen = false;

  const meshBounds = (index) => {
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], ok: false };
    for (const prim of doc.meshes[index].primitives ?? []) {
      const posIndex = prim.attributes?.POSITION;
      if (posIndex === undefined) continue;
      const acc = doc.accessors[posIndex];
      if (!acc.min || !acc.max) continue;
      for (let i = 0; i < 3; i += 1) {
        box.min[i] = Math.min(box.min[i], acc.min[i]);
        box.max[i] = Math.max(box.max[i], acc.max[i]);
      }
      box.ok = true;
    }
    return box;
  };

  const walk = (nodeIndex, parent) => {
    const node = doc.nodes[nodeIndex];
    const world = mulMat(parent, nodeMatrix(node));
    if (node.mesh !== undefined) {
      const box = meshBounds(node.mesh);
      if (box.ok) {
        for (let corner = 0; corner < 8; corner += 1) {
          const px = corner & 1 ? box.max[0] : box.min[0];
          const py = corner & 2 ? box.max[1] : box.min[1];
          const pz = corner & 4 ? box.max[2] : box.min[2];
          const [x, y, z] = applyMat(world, px, py, pz);
          seen = true;
          min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
          min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
          min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
        }
      }
    }
    for (const child of node.children ?? []) walk(child, world);
  };

  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const scenes = doc.scenes ?? [];
  const roots = scenes.length ? scenes[doc.scene ?? 0].nodes : doc.nodes.map((_, i) => i);
  for (const root of roots) walk(root, identity);

  if (!seen) return null;
  const round = (v) => Math.round(v * 1000) / 1000;
  return {
    min: min.map(round),
    max: max.map(round),
    size: max.map((v, i) => round(v - min[i])),
    center: max.map((v, i) => round((v + min[i]) / 2)),
  };
}

function trianglesOf(doc) {
  let total = 0;
  for (const mesh of doc.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      // mode 4 is TRIANGLES; anything else is not used by this project.
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      const countIndex = prim.indices !== undefined ? prim.indices : prim.attributes?.POSITION;
      if (countIndex === undefined) continue;
      total += doc.accessors[countIndex].count / 3;
    }
  }
  return Math.round(total);
}

function describeFile(path) {
  const buffer = readFileSync(path);
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const doc = parseGlbJson(ab);
  return { bounds: boundsOf(doc), triangles: trianglesOf(doc) };
}

async function convertObjToGlb(objPath, mtlPath, outPath) {
  const materialCreator = new MTLLoader().parse(readFileSync(mtlPath, 'utf8'), dirname(mtlPath));
  materialCreator.preload();

  const object = new OBJLoader().setMaterials(materialCreator).parse(readFileSync(objPath, 'utf8'));
  object.traverse((child) => {
    if (child.isMesh) {
      child.geometry.computeVertexNormals();
    }
  });

  const buffer = await new Promise((done, fail) => {
    new GLTFExporter().parse(object, done, fail, { binary: true, onlyVisible: false });
  });
  writeFileSync(outPath, Buffer.from(buffer));
}

/**
 * Converts an animated character glTF to GLB, keeping only the clips the bot FSM uses.
 *
 * The standing height is measured from the skinned mesh in the Idle pose: the authored
 * bind pose has raised arms, so its bounding box overstates the height by about 30%.
 */
async function convertCharacter(srcPath, outPath) {
  const text = readFileSync(srcPath, 'utf8');
  const gltf = await new Promise((done, fail) => new GLTFLoader().parse(text, '', done, fail));
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);

  const rest = [];
  scene.traverse((object) => {
    if (object.isBone) {
      rest.push({
        bone: object,
        position: object.position.clone(),
        quaternion: object.quaternion.clone(),
        scale: object.scale.clone(),
      });
    }
  });

  const clips = gltf.animations.filter((clip) => characterClips.includes(clip.name));
  const missing = characterClips.filter((name) => !clips.some((clip) => clip.name === name));
  if (missing.length > 0) throw new Error(`clips missing: ${missing.join(', ')}`);

  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(THREE.AnimationClip.findByName(clips, 'Idle')).play();
  mixer.setTime(0.5);
  scene.updateMatrixWorld(true);

  const box = new THREE.Box3();
  const vertex = new THREE.Vector3();
  scene.traverse((object) => {
    if (!object.isSkinnedMesh) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i);
      object.applyBoneTransform(i, vertex);
      box.expandByPoint(vertex);
    }
  });

  // Export from the authored rest pose, not from the sampled Idle pose.
  for (const entry of rest) {
    entry.bone.position.copy(entry.position);
    entry.bone.quaternion.copy(entry.quaternion);
    entry.bone.scale.copy(entry.scale);
  }
  scene.updateMatrixWorld(true);

  const exported = await new Promise((done, fail) => {
    new GLTFExporter().parse(scene, done, fail, { binary: true, animations: clips });
  });
  writeFileSync(outPath, Buffer.from(exported));

  const round = (v) => Math.round(v * 1000) / 1000;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return {
    height: round(size.y),
    animations: clips.map((clip) => clip.name),
    bounds: {
      min: box.min.toArray().map(round),
      max: box.max.toArray().map(round),
      size: size.toArray().map(round),
      center: center.toArray().map(round),
    },
  };
}

function copyAsset(srcRel, destAbs, label) {
  const src = p(srcRel);
  if (!existsSync(src)) {
    errors.push(`${label}: source not found: ${srcRel}`);
    return false;
  }
  ensureDir(dirname(destAbs));
  copyFileSync(src, destAbs);
  return true;
}

async function main() {
  for (const dir of [OUT_MODELS, OUT_TEXTURES, OUT_AUDIO]) {
    rmSync(dir, { recursive: true, force: true });
    ensureDir(dir);
  }

  const manifest = { models: {}, textures: {}, audio: {} };

  for (const [id, srcRel] of Object.entries(models)) {
    const dest = join(OUT_MODELS, `${id}.glb`);
    if (!copyAsset(srcRel, dest, id)) continue;
    const info = describeFile(dest);
    manifest.models[id] = {
      file: `models/${id}.glb`,
      format: 'glb',
      bounds: info.bounds,
      triangles: info.triangles,
    };
    console.log(
      `model  ${id.padEnd(22)} ${info.bounds ? info.bounds.size.join(' x ') : 'NO BOUNDS'} tris=${info.triangles}`,
    );
  }

  for (const [id, src] of Object.entries(objModels)) {
    const dest = join(OUT_MODELS, `${id}.glb`);
    try {
      await convertObjToGlb(p(src.obj), p(src.mtl), dest);
      const info = describeFile(dest);
      manifest.models[id] = {
        file: `models/${id}.glb`,
        format: 'glb',
        bounds: info.bounds,
        triangles: info.triangles,
      };
      console.log(
        `conv   ${id.padEnd(22)} ${info.bounds ? info.bounds.size.join(' x ') : 'NO BOUNDS'} tris=${info.triangles} <- ${basename(src.obj)}`,
      );
    } catch (err) {
      errors.push(`${id}: OBJ->GLB conversion failed: ${err.message}`);
      copyAsset(src.obj, join(OUT_MODELS, `${id}.obj`), id);
      copyAsset(src.mtl, join(OUT_MODELS, `${id}.mtl`), id);
      manifest.models[id] = { file: `models/${id}.obj`, format: 'obj', mtl: `models/${id}.mtl`, bounds: null };
    }
  }

  for (const [id, srcRel] of Object.entries(characters)) {
    const dest = join(OUT_MODELS, `${id}.glb`);
    try {
      const info = await convertCharacter(p(srcRel), dest);
      const described = describeFile(dest);
      manifest.models[id] = {
        file: `models/${id}.glb`,
        format: 'glb',
        bounds: info.bounds,
        triangles: described.triangles,
        height: info.height,
        animations: info.animations,
      };
      console.log(`char   ${id.padEnd(22)} height=${info.height} tris=${described.triangles} clips=${info.animations.join(',')}`);
    } catch (err) {
      errors.push(`${id}: character conversion failed: ${err.message}`);
    }
  }

  for (const [id, srcRel] of Object.entries(textures)) {
    const dest = join(OUT_TEXTURES, basename(srcRel));
    if (!copyAsset(srcRel, dest, id)) continue;
    manifest.textures[id] = `textures/${basename(srcRel)}`;
    console.log(`tex    ${id.padEnd(22)} ${basename(srcRel)}`);
  }

  for (const group of audioGroups) {
    const dir = p(group.dir);
    if (!existsSync(dir)) {
      errors.push(`audio ${group.id}: directory not found: ${group.dir}`);
      continue;
    }
    const matcher = new RegExp(group.pattern);
    const matched = readdirSync(dir).filter((name) => matcher.test(name)).sort();
    if (matched.length === 0) {
      errors.push(`audio ${group.id}: no files match ${group.pattern} in ${group.dir}`);
      continue;
    }
    const outDir = join(OUT_AUDIO, group.id);
    ensureDir(outDir);
    const files = [];
    for (const name of matched) {
      copyFileSync(join(dir, name), join(outDir, name));
      files.push(`audio/${group.id}/${name}`);
    }
    manifest.audio[group.id] = files;
    console.log(`audio  ${group.id.padEnd(22)} ${files.length} file(s)`);
  }

  manifest.generatedAt = new Date().toISOString();
  ensureDir(dirname(MANIFEST));
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nmanifest -> ${MANIFEST}`);

  if (errors.length > 0) {
    console.error('\nPROBLEMS:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
