import type { DamageProfile } from './damage.js';

export type FireMode = 'auto' | 'semi';

/** Manifest audio group ids. `close`/`mid`/`far` are picked by distance to the listener. */
export interface WeaponSounds {
  close: string;
  mid: string;
  far: string;
  shell: string;
  magOut: string;
  magIn: string;
  end: string;
  draw: string;
  dry: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  /** Manifest model id. */
  model: string;
  fireMode: FireMode;
  rpm: number;
  magazine: number;
  reserve: number;
  range: number;
  damage: DamageProfile;
  /** Reload phase durations in seconds: magazine out, magazine in, bolt release. */
  reload: { magOut: number; magIn: number; end: number };
  drawTime: number;
  /** Cone half-angle in radians for standing, moving and airborne fire. */
  spread: { stand: number; move: number; air: number };
  /** Per-shot kick in radians plus how fast the kick decays. */
  recoil: { pitch: number; yaw: number; recoverPerSecond: number };
  sounds: WeaponSounds;
  /**
   * Viewmodel placement. `length` normalises the model so the barrel is this many metres
   * long regardless of the source scale; offset is the model centre in camera space.
   */
  view: {
    length: number;
    offset: [number, number, number];
    rotation: [number, number, number];
  };
}

/** 7.62x39 assault rifle: the player weapon, hits hard, climbs under sustained fire. */
export const RIFLE: WeaponDef = {
  id: 'rifle',
  name: 'AK-47',
  model: 'weapon_rifle',
  fireMode: 'auto',
  rpm: 600,
  magazine: 30,
  reserve: 90,
  range: 220,
  damage: { base: 34, min: 21, falloffStart: 22, falloffEnd: 55, head: 3, limb: 0.85 },
  reload: { magOut: 0.6, magIn: 0.9, end: 0.7 },
  drawTime: 0.55,
  spread: { stand: 0.0085, move: 0.026, air: 0.05 },
  recoil: { pitch: 0.0125, yaw: 0.005, recoverPerSecond: 0.085 },
  sounds: {
    close: 'rifle_fire_close',
    mid: 'rifle_fire_mid',
    far: 'rifle_fire_far',
    shell: 'rifle_shell_drop',
    magOut: 'reload_mag_out',
    magIn: 'reload_mag_in',
    end: 'reload_end',
    draw: 'weapon_draw',
    dry: 'dry_fire',
  },
  view: {
    length: 0.95,
    // Target for the bore axis in view space: 24 cm below the eye, 20 cm to the right.
    offset: [0.2, -0.24, -0.52],
    rotation: [0, Math.PI / 2, -0.05],
  },
};

/** 5.56 SMG: the bot weapon, faster and softer, spreads wider while moving. */
export const SMG: WeaponDef = {
  id: 'smg',
  name: 'MP5',
  model: 'weapon_smg',
  fireMode: 'auto',
  rpm: 750,
  magazine: 30,
  reserve: 120,
  range: 180,
  damage: { base: 25, min: 14, falloffStart: 14, falloffEnd: 38, head: 2.4, limb: 0.85 },
  reload: { magOut: 0.5, magIn: 0.75, end: 0.55 },
  drawTime: 0.45,
  spread: { stand: 0.014, move: 0.034, air: 0.06 },
  recoil: { pitch: 0.0085, yaw: 0.004, recoverPerSecond: 0.1 },
  sounds: {
    close: 'smg_fire_close',
    mid: 'smg_fire_mid',
    far: 'smg_fire_far',
    shell: 'smg_shell_drop',
    magOut: 'reload_mag_out',
    magIn: 'reload_mag_in',
    end: 'reload_end',
    draw: 'weapon_draw',
    dry: 'dry_fire',
  },
  view: {
    length: 0.78,
    offset: [0.2, -0.24, -0.5],
    rotation: [0, Math.PI / 2, -0.04],
  },
};

export const WEAPONS: Record<string, WeaponDef> = {
  [RIFLE.id]: RIFLE,
  [SMG.id]: SMG,
};

/** Seconds between two shots at the given rate of fire. */
export function shotInterval(def: WeaponDef): number {
  return 60 / def.rpm;
}

export function reloadTotal(def: WeaponDef): number {
  return def.reload.magOut + def.reload.magIn + def.reload.end;
}
