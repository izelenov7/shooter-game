import type { LevelDef, Placement } from '../types.js';

const HALF_PI = Math.PI / 2;

const MAP_HALF = 34;
/** Outer face of the perimeter wall lands exactly on the map bound. */
const WALL_LINE = MAP_HALF - 0.15;
/** Road and sidewalk tiles are 0.32 m thick; sinking them keeps their top on the floor at y = 0. */
const TILE_SINK = -0.32;
/** 17 four-metre segments span the full 68 m side. */
const PERIMETER_SPAN = 17;

const placements: Placement[] = [];

function place(model: string, x: number, z: number, extra: Partial<Placement> = {}): void {
  placements.push({ model, x, z, ...extra });
}

// --- Streets: a cross with a junction in the middle -------------------------------
// `road_straight` runs along Z at rotY = 0 (verified from its curb geometry), so the
// east-west street needs a quarter turn and the north-south one does not.
for (const x of [-24, -8, 8, 24]) {
  place('road_straight', x, 0, { y: TILE_SINK, rotY: HALF_PI, category: 'ground' });
}
place('road_junction', 0, 0, { y: TILE_SINK, category: 'ground' });
for (const z of [-24, -8, 8, 24]) {
  place('road_straight', 0, z, { y: TILE_SINK, category: 'ground' });
}

// --- Sidewalks framing both streets ------------------------------------------------
for (const x of [-24, -8, 8, 24]) {
  for (const z of [-9.5, 9.5]) {
    place('sidewalk_full', x, z, { y: TILE_SINK, rotY: HALF_PI, category: 'ground' });
  }
}
for (const z of [-24, -8, 8, 24]) {
  for (const x of [-9.5, 9.5]) {
    place('sidewalk_full', x, z, { y: TILE_SINK, category: 'ground' });
  }
}
for (const x of [-9.5, 9.5]) {
  for (const z of [-9.5, 9.5]) {
    place('sidewalk_corner', x, z, { y: TILE_SINK, category: 'ground' });
  }
}

// --- Perimeter: brick wall all around, corners interpenetrate on purpose ----------
for (let i = 0; i < PERIMETER_SPAN; i += 1) {
  const t = -32 + i * 4;
  place('wall_brick_4m', t, -WALL_LINE, { category: 'solid', allowOverlap: true });
  place('wall_brick_4m', t, WALL_LINE, { category: 'solid', allowOverlap: true });
  place('wall_brick_4m', -WALL_LINE, t, { rotY: HALF_PI, category: 'solid', allowOverlap: true });
  place('wall_brick_4m', WALL_LINE, t, { rotY: HALF_PI, category: 'solid', allowOverlap: true });
}

// --- City blocks in three corners, depot yard in the fourth ------------------------
place('bldg_square_brick', 25, -25, { category: 'solid' });
place('bldg_square_brick_alt', -25, -25, { category: 'solid' });
place('bldg_square_concrete', 25, 25, { category: 'solid' });
place('bldg_hangar', -26, 26, { category: 'solid' });

// L-shaped yard wall south-west, between the hangar and the crossroad.
for (const x of [-17, -13]) {
  place('wall_brick_4m', x, 14, { category: 'solid', allowOverlap: true });
}
for (const z of [16, 20]) {
  place('wall_brick_4m', -19, z, { rotY: HALF_PI, category: 'solid', allowOverlap: true });
}
place('fence_metal', -15, 20, { rotY: HALF_PI, category: 'solid' });
place('fence_metal_gate', -15, 17, { rotY: HALF_PI, category: 'solid' });

// --- Cover on the streets ----------------------------------------------------------
for (const [x, z] of [
  [-16, -3],
  [-13, 3],
  [16, 3],
  [19, -3],
]) {
  place('prop_barrier', x, z, { category: 'prop' });
}
for (const [x, z] of [
  [-3, -16],
  [3, -19],
  [-3, 16],
  [3, 19],
]) {
  place('prop_barrier_dirty', x, z, { rotY: HALF_PI, category: 'prop' });
}

place('prop_dumpster', 13, -13, { category: 'prop' });
place('prop_dumpster_blue', 28, -13, { category: 'prop' });
place('prop_dumpster_red', -28, 13, { category: 'prop' });
place('prop_dumpster', -14.5, 25, { rotY: HALF_PI, category: 'prop' });

place('prop_busstop', 24, 9.5, { category: 'prop' });
place('prop_busstop', -24, -9.5, { rotY: Math.PI, category: 'prop' });

for (const [x, z] of [
  [11, -20],
  [11, -24],
  [-11, 20],
  [-11, 24],
]) {
  place('prop_bollard', x, z, { category: 'prop' });
}

for (const [x, z] of [
  [10.5, 12],
  [-11, -12],
  [12, -10.5],
  [-12, 10.5],
]) {
  place('prop_trashcan', x, z, { category: 'prop' });
}

// --- Small dressing, no collision --------------------------------------------------
for (const [x, z] of [
  [7, -7],
  [8.5, -6],
  [6, -8.5],
  [-7, 7],
  [-8.5, 6],
  [-6, 8.5],
]) {
  place('prop_cone', x, z, { category: 'decor' });
}
for (const [x, z] of [
  [11.5, 12.8],
  [-12.5, -11.5],
  [13.5, -10.8],
  [-13.8, 11.2],
]) {
  place('prop_trashbag', x, z, { category: 'decor' });
}

export const crossroad: LevelDef = {
  id: 'crossroad',
  name: 'Перекрёсток',
  bounds: { minX: -MAP_HALF, maxX: MAP_HALF, minZ: -MAP_HALF, maxZ: MAP_HALF },
  ground: { texture: 'ground_concrete', size: MAP_HALF * 2 + 12, y: -0.02 },
  placements,
  playerSpawns: [
    { x: 0, y: 0, z: 28 },
    { x: 8, y: 0, z: 26 },
    { x: -8, y: 0, z: 26 },
  ],
  botSpawns: [
    { x: 0, y: 0, z: -28 },
    { x: -24, y: 0, z: 0 },
    { x: 24, y: 0, z: 0 },
  ],
  nav: { spacing: 6, maxEdge: 9, clearance: 0.9 },
};
