/**
 * Curated asset list: the only files that leave `assets/` and enter the game build.
 * Paths are relative to the repository root. Edit this file, then run `npm run assets:prepare`.
 */

const URBAN = 'assets/URBAN/URBAN';
const GUNS = 'assets/Ultimate Gun Pack - July 2019/OBJ';
const AUDIO = 'assets/audio/audio/ogg';

/** Static level geometry, already in GLB. Key becomes the runtime model id. */
export const models = {
  road_straight: `${URBAN}/Roads/Road type 1/road_1_straight.glb`,
  road_corner: `${URBAN}/Roads/Road type 1/road_1_corner.glb`,
  road_junction: `${URBAN}/Roads/Road type 1/road_1_junction.glb`,
  road_tjunction: `${URBAN}/Roads/Road type 1/road_1_Tjunction.glb`,
  sidewalk_full: `${URBAN}/Roads/Road sides/road_side_full.glb`,
  sidewalk_corner: `${URBAN}/Roads/Road sides/road_side_corner.glb`,

  bldg_square_brick: `${URBAN}/Buildings Prebuild/flat_square_brick.glb`,
  bldg_square_brick_alt: `${URBAN}/Buildings Prebuild/flat_square_brick_alt.glb`,
  bldg_square_concrete: `${URBAN}/Buildings Prebuild/flat_square_concrete.glb`,
  bldg_lshape: `${URBAN}/Buildings Prebuild/flat_Lshape.glb`,
  bldg_hangar: `${URBAN}/Buildings Prebuild/Hangar1.glb`,

  wall_brick_4m: `${URBAN}/Walls & Fences/brick_fence/brick_wall.glb`,
  wall_brick_2m: `${URBAN}/Walls & Fences/brick_fence/brick_wall_small.glb`,
  wall_brick_corner: `${URBAN}/Walls & Fences/brick_fence/brick_Wall_corner.glb`,
  wall_brick_pole: `${URBAN}/Walls & Fences/brick_fence/brick_wall_pole.glb`,
  fence_metal: `${URBAN}/Walls & Fences/metal_fence/metalfence_both_sides_topbar.glb`,
  fence_metal_gate: `${URBAN}/Walls & Fences/metal_fence/metal_fence_gate_with_gate.glb`,

  prop_barrier: `${URBAN}/Cones & Barriers/Concrete Barriers/Jersey_barrier.glb`,
  prop_barrier_dirty: `${URBAN}/Cones & Barriers/Concrete Barriers/Jersey_barrier_dirty.glb`,
  prop_bollard: `${URBAN}/Cones & Barriers/Bollards/concrete_retro_bollard.glb`,
  prop_cone: `${URBAN}/Cones & Barriers/Cones/Construction_cone.glb`,
  prop_dumpster: `${URBAN}/Litter/Dumpsters/dumpster_lid_closed.glb`,
  prop_dumpster_blue: `${URBAN}/Litter/Dumpsters/dumpster_lid_closed_blue.glb`,
  prop_dumpster_red: `${URBAN}/Litter/Dumpsters/dumpster_lid_closed_red.glb`,
  prop_trashcan: `${URBAN}/Litter/TrashCan/trash_can.glb`,
  prop_trashbag: `${URBAN}/Litter/Trash/trashbag_2.glb`,
  prop_busstop: `${URBAN}/Bus stops/busstop.glb`,
};

/** Weapons ship as OBJ + MTL (materials are plain colours, no texture files). Converted to GLB. */
export const objModels = {
  weapon_rifle: { obj: `${GUNS}/AssaultRifle_1.obj`, mtl: `${GUNS}/AssaultRifle_1.mtl` },
  weapon_smg: { obj: `${GUNS}/SubmachineGun_1.obj`, mtl: `${GUNS}/SubmachineGun_1.mtl` },
};

/** Ground and detail textures. */
export const textures = {
  ground_concrete: `${URBAN}/textures/concrete_bare.jpg`,
  ground_sidewalk: `${URBAN}/textures/sidewalk.jpg`,
  ground_asphalt: `${URBAN}/textures/road2.png`,
};

/**
 * Animated characters (Quaternius Ultimate Animated Character Pack, CC0).
 * Converted glTF -> GLB with only the clips the bot state machine uses.
 * `height` is measured at prepare time from the skinned mesh in the Idle pose,
 * because the bind pose has raised arms and lies about the standing height.
 */
export const CHARACTERS_DIR = 'assets/Quaternius_UltimateAnimatedCharacters/glTF';
export const characters = {
  soldier_male: `${CHARACTERS_DIR}/Soldier_Male.gltf`,
  soldier_female: `${CHARACTERS_DIR}/Soldier_Female.gltf`,
  soldier_blue_male: `${CHARACTERS_DIR}/BlueSoldier_Male.gltf`,
  soldier_blue_female: `${CHARACTERS_DIR}/BlueSoldier_Female.gltf`,
};
export const characterClips = ['Idle', 'Walk', 'Run', 'Death', 'Shoot_OneHanded', 'RecieveHit'];


/**
 * Sound groups. `pattern` is matched against file names inside `dir`.
 * Player weapon uses the 7.62x39 set (AK), bots use 5.56 (M4/M16 family).
 * Reload and handling sounds only exist in the MP5 folder, so they are shared.
 */
export const audioGroups = [
  { id: 'rifle_fire_close', dir: `${AUDIO}/762`, pattern: '^762_Ext_Close-00[1-8]\\.ogg$' },
  { id: 'rifle_fire_mid', dir: `${AUDIO}/762`, pattern: '^762_Ext_Med-00[1-8]\\.ogg$' },
  { id: 'rifle_fire_far', dir: `${AUDIO}/762`, pattern: '^762_Ext_Far-00[1-8]\\.ogg$' },
  { id: 'rifle_shell_drop', dir: `${AUDIO}/762`, pattern: '^762Concrete_shell_drop0[1-5]\\.ogg$' },
  { id: 'smg_fire_close', dir: `${AUDIO}/556`, pattern: '^556_Ext_Close-00[1-8]\\.ogg$' },
  { id: 'smg_fire_mid', dir: `${AUDIO}/556`, pattern: '^556_Ext_Med-00[1-8]\\.ogg$' },
  { id: 'smg_fire_far', dir: `${AUDIO}/556`, pattern: '^556_Ext_Far-00[1-8]\\.ogg$' },
  { id: 'smg_shell_drop', dir: `${AUDIO}/556`, pattern: '^556Concrete_shell_drop0[1-5]\\.ogg$' },
  { id: 'reload_mag_out', dir: `${AUDIO}/Mp5`, pattern: '^Mp5_ReloadWetMagOut\\.ogg$' },
  { id: 'reload_mag_in', dir: `${AUDIO}/Mp5`, pattern: '^Mp5_ReloadWetMagIn\\.ogg$' },
  { id: 'reload_end', dir: `${AUDIO}/Mp5`, pattern: '^Mp5_ReloadWetEnd\\.ogg$' },
  { id: 'weapon_draw', dir: `${AUDIO}/Mp5`, pattern: '^MP5_Draw\\.ogg$' },
  { id: 'dry_fire', dir: `${AUDIO}/Mp5`, pattern: '^mp5_dryfire_0[1-3]\\.ogg$' },
];
