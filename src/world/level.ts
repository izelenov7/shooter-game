import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { WorldCollider } from './collider.js';
import { modelBounds } from './manifest.js';
import { buildNavGraph, type NavGraph } from './nav.js';
import { isBlocking, type AssetManifest, type LevelDef, type ModelBounds, type Placement } from './types.js';
import { validateLevel, type LevelIssue } from './validate.js';

const UP = new THREE.Vector3(0, 1, 0);
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);

interface ModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Source node transform pre-multiplied by the normalisation offset. */
  matrix: THREE.Matrix4;
}

export interface BuiltLevel {
  def: LevelDef;
  visual: THREE.Group;
  collider: WorldCollider;
  nav: NavGraph;
  floorY: number;
  issues: LevelIssue[];
  stats: {
    placements: number;
    triangles: number;
    navNodes: number;
    navEdges: number;
    loadMs: number;
  };
}

/**
 * Manifest paths are relative to `public/assets/`, so the deployed URL needs the
 * `assets/` segment between the base and the entry. Getting this wrong makes the dev
 * server answer a 404 with index.html, which the GLTF loader then fails to parse as JSON.
 */
export function assetUrl(relative: string): string {
  return `${import.meta.env.BASE_URL}assets/${relative}`;
}

const scratchPosition = new THREE.Vector3();
const scratchQuaternion = new THREE.Quaternion();
const scratchMatrix = new THREE.Matrix4();
const scratchVertex = new THREE.Vector3();

function composePlacement(placement: Placement, target: THREE.Matrix4): THREE.Matrix4 {
  const position = scratchPosition.set(placement.x, placement.y ?? 0, placement.z);
  scratchQuaternion.setFromAxisAngle(UP, placement.rotY ?? 0);
  return target.compose(position, scratchQuaternion, UNIT_SCALE);
}

/**
 * Loads one model and flattens it into geometry/material parts whose transform puts the
 * footprint centre at the origin and the base on y = 0. Source models are authored with
 * arbitrary offsets inside their original Blender scene, so this normalisation is what
 * makes level layout coordinates mean what they say.
 */
async function loadModelParts(
  loader: GLTFLoader,
  url: string,
  bounds: ModelBounds,
): Promise<ModelPart[]> {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const normalise = new THREE.Matrix4().makeTranslation(
    -bounds.center[0],
    -bounds.min[1],
    -bounds.center[2],
  );

  const parts: ModelPart[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.getAttribute('position')) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    parts.push({
      geometry: mesh.geometry,
      material,
      matrix: new THREE.Matrix4().multiplyMatrices(normalise, mesh.matrixWorld),
    });
  });
  return parts;
}

function buildGround(def: LevelDef, manifest: AssetManifest): THREE.Mesh {
  const texturePath = manifest.textures[def.ground.texture];
  let map: THREE.Texture | null = null;
  if (texturePath) {
    map = new THREE.TextureLoader().load(assetUrl(texturePath));
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.repeat.set(def.ground.size / 4, def.ground.size / 4);
  }

  const geometry = new THREE.PlaneGeometry(def.ground.size, def.ground.size);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : 0x6d716c,
    map,
    roughness: 0.96,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = def.ground.y;
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  return mesh;
}

function buildColliderGeometry(
  def: LevelDef,
  parts: Map<string, ModelPart[]>,
): THREE.BufferGeometry {
  const positions: number[] = [];

  for (const placement of def.placements) {
    if (!isBlocking(placement.category ?? 'solid')) continue;
    const modelParts = parts.get(placement.model);
    if (!modelParts) continue;

    composePlacement(placement, scratchMatrix);
    for (const part of modelParts) {
      const world = new THREE.Matrix4().multiplyMatrices(scratchMatrix, part.matrix);
      const attribute = part.geometry.getAttribute('position') as THREE.BufferAttribute;
      const index = part.geometry.getIndex();
      const count = index ? index.count : attribute.count;
      for (let i = 0; i < count; i += 1) {
        const source = index ? index.getX(i) : i;
        scratchVertex.fromBufferAttribute(attribute, source).applyMatrix4(world);
        positions.push(scratchVertex.x, scratchVertex.y, scratchVertex.z);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Loads every model a level needs, then instances, merges and validates it. */
export async function buildLevel(def: LevelDef, manifest: AssetManifest): Promise<BuiltLevel> {
  const started = performance.now();
  const bounds = modelBounds(manifest);
  const issues = validateLevel(def, bounds);
  for (const issue of issues) {
    const label = `[level ${def.id}]`;
    if (issue.severity === 'error') console.error(`${label} ${issue.message}`);
    else console.warn(`${label} ${issue.message}`);
  }

  const loader = new GLTFLoader();
  const used = [...new Set(def.placements.map((p) => p.model))];
  const parts = new Map<string, ModelPart[]>();

  await Promise.all(
    used.map(async (id) => {
      const entry = manifest.models[id];
      if (!entry) {
        console.error(`[level ${def.id}] no manifest entry for model "${id}"`);
        return;
      }
      if (entry.format !== 'glb' || !entry.bounds) {
        console.warn(`[level ${def.id}] model "${id}" is ${entry.format} without bounds, skipped`);
        return;
      }
      parts.set(id, await loadModelParts(loader, assetUrl(entry.file), entry.bounds));
    }),
  );

  const placementsByModel = new Map<string, Placement[]>();
  for (const placement of def.placements) {
    const list = placementsByModel.get(placement.model);
    if (list) list.push(placement);
    else placementsByModel.set(placement.model, [placement]);
  }

  const visual = new THREE.Group();
  visual.name = `level:${def.id}`;
  visual.add(buildGround(def, manifest));

  for (const [modelId, list] of placementsByModel) {
    const modelParts = parts.get(modelId);
    if (!modelParts) continue;

    for (const part of modelParts) {
      const instanced = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      instanced.name = `${modelId}`;
      // Instances span the whole map, so per-mesh frustum culling would only cost time.
      instanced.frustumCulled = false;
      instanced.castShadow = true;
      instanced.receiveShadow = true;
      list.forEach((placement, index) => {
        composePlacement(placement, scratchMatrix);
        scratchMatrix.multiply(part.matrix);
        instanced.setMatrixAt(index, scratchMatrix);
      });
      instanced.instanceMatrix.needsUpdate = true;
      visual.add(instanced);
    }
  }

  const colliderGeometry = buildColliderGeometry(def, parts);
  const collider = new WorldCollider(colliderGeometry, def.ground.y);
  const nav = buildNavGraph(def, bounds);

  return {
    def,
    visual,
    collider,
    nav,
    floorY: def.ground.y,
    issues,
    stats: {
      placements: def.placements.length,
      triangles: collider.triangleCount,
      navNodes: nav.nodes.length,
      navEdges: nav.adjacency.reduce((sum, list) => sum + list.length, 0) / 2,
      loadMs: Math.round(performance.now() - started),
    },
  };
}
