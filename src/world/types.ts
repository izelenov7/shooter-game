/** Shape of the generated `src/assets/manifest.json`. */
export interface ModelBounds {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
  center: [number, number, number];
}

export interface ManifestModel {
  file: string;
  format: 'glb' | 'obj';
  mtl?: string;
  bounds: ModelBounds | null;
  /** Triangle count of the whole model, used for budget checks. */
  triangles?: number;
  /** Standing height in model units, measured from the Idle pose (characters only). */
  height?: number;
  /** Animation clip names kept in the file (characters only). */
  animations?: string[];
}

export interface AssetManifest {
  generatedAt: string;
  models: Record<string, ManifestModel>;
  textures: Record<string, string>;
  audio: Record<string, string[]>;
}

/**
 * `ground` tiles are flat and excluded from the collider, `solid` blocks movement and
 * bullets, `prop` is a smaller solid used as cover, `decor` is visual only.
 */
export type PlacementCategory = 'ground' | 'solid' | 'prop' | 'decor';

/** Categories that stop movement, bullets and navigation nodes. */
export const BLOCKING_CATEGORIES: ReadonlySet<PlacementCategory> = new Set([
  'solid',
  'prop',
]);

export function isBlocking(category: PlacementCategory): boolean {
  return BLOCKING_CATEGORIES.has(category);
}

export interface Placement {
  model: string;
  /** Centre of the model footprint on the X axis, in metres. */
  x: number;
  /** Centre of the model footprint on the Z axis, in metres. */
  z: number;
  /** Vertical offset of the model base. Defaults to 0. */
  y?: number;
  /** Rotation around the Y axis, radians. Defaults to 0. */
  rotY?: number;
  category?: PlacementCategory;
  /**
   * Marks intentional interpenetration, e.g. perimeter walls that cross at a corner.
   * The level validator skips overlap reports for such placements.
   */
  allowOverlap?: boolean;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
}

export interface LevelBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface NavSettings {
  /** Distance between candidate navigation nodes, metres. */
  spacing: number;
  /** Longest allowed edge between two nodes, metres. */
  maxEdge: number;
  /** How far a node must stay from a solid footprint, metres. */
  clearance: number;
}

export interface LevelDef {
  id: string;
  name: string;
  bounds: LevelBounds;
  ground: {
    /** Manifest texture id. */
    texture: string;
    /** Square ground plane size in metres; must cover the level bounds. */
    size: number;
    /** Height of the walkable floor. */
    y: number;
  };
  placements: Placement[];
  playerSpawns: SpawnPoint[];
  botSpawns: SpawnPoint[];
  nav: NavSettings;
}
