import { shotInterval, type WeaponDef } from './definitions.js';

export type ReloadPhase = 'none' | 'magOut' | 'magIn' | 'end';

export type WeaponEvent =
  | { type: 'shot' }
  | { type: 'dry' }
  | { type: 'magOut' }
  | { type: 'magIn' }
  | { type: 'reloadEnd' }
  | { type: 'reloadDone' }
  | { type: 'draw' }
  | { type: 'drawDone' };

export interface WeaponState {
  readonly def: WeaponDef;
  mag: number;
  reserve: number;
  /** Seconds until the next shot is allowed. */
  cooldown: number;
  reloadPhase: ReloadPhase;
  reloadTimer: number;
  drawTimer: number;
  /** Accumulated aim kick in radians, recovered over time. */
  recoilPitch: number;
  recoilYaw: number;
}

/** Hard cap so a long burst cannot pitch the camera past vertical. */
const MAX_RECOIL_PITCH = 0.16;

export function createWeapon(def: WeaponDef, drawn = true): WeaponState {
  return {
    def,
    mag: def.magazine,
    reserve: def.reserve,
    cooldown: 0,
    reloadPhase: 'none',
    reloadTimer: 0,
    drawTimer: drawn ? 0 : def.drawTime,
    recoilPitch: 0,
    recoilYaw: 0,
  };
}

export function isReloading(state: WeaponState): boolean {
  return state.reloadPhase !== 'none';
}

export function isDeployed(state: WeaponState): boolean {
  return state.drawTimer <= 0;
}

export function canFire(state: WeaponState): boolean {
  return isDeployed(state) && !isReloading(state) && state.cooldown <= 0 && state.mag > 0;
}

/** Cone half-angle in radians for the current movement state. */
export function spreadFor(state: WeaponState, moving: boolean, airborne: boolean): number {
  if (airborne) return state.def.spread.air;
  return moving ? state.def.spread.move : state.def.spread.stand;
}

export function beginReload(state: WeaponState): boolean {
  if (isReloading(state) || !isDeployed(state)) return false;
  if (state.mag >= state.def.magazine || state.reserve <= 0) return false;
  state.reloadPhase = 'magOut';
  state.reloadTimer = state.def.reload.magOut;
  return true;
}

function finishReload(state: WeaponState): void {
  const needed = state.def.magazine - state.mag;
  const taken = Math.min(needed, state.reserve);
  state.mag += taken;
  state.reserve -= taken;
}

/**
 * Pulls the trigger. Returns null when the weapon is busy, `{ type: 'dry' }` on an empty
 * magazine (which also kicks off a reload, as players expect), or `{ type: 'shot' }`.
 */
export function triggerPull(
  state: WeaponState,
  random: () => number = Math.random,
): WeaponEvent | null {
  if (!isDeployed(state) || isReloading(state) || state.cooldown > 0) return null;

  if (state.mag <= 0) {
    beginReload(state);
    return { type: 'dry' };
  }

  state.mag -= 1;
  state.cooldown = shotInterval(state.def);
  state.recoilPitch = Math.min(MAX_RECOIL_PITCH, state.recoilPitch + state.def.recoil.pitch);
  state.recoilYaw += (random() * 2 - 1) * state.def.recoil.yaw;
  return { type: 'shot' };
}

/** Advances timers and reports the sound/gameplay events that crossed a boundary. */
export function updateWeapon(state: WeaponState, dt: number): WeaponEvent[] {
  const events: WeaponEvent[] = [];

  if (state.drawTimer > 0) {
    state.drawTimer -= dt;
    if (state.drawTimer <= 0) {
      state.drawTimer = 0;
      events.push({ type: 'drawDone' });
    }
  }

  if (isReloading(state)) {
    state.reloadTimer -= dt;
    // A long frame can span several phases, so drain them in order.
    let guard = 4;
    while (state.reloadTimer <= 0 && state.reloadPhase !== 'none' && guard > 0) {
      guard -= 1;
      if (state.reloadPhase === 'magOut') {
        state.reloadPhase = 'magIn';
        state.reloadTimer += state.def.reload.magIn;
        events.push({ type: 'magIn' });
      } else if (state.reloadPhase === 'magIn') {
        state.reloadPhase = 'end';
        state.reloadTimer += state.def.reload.end;
        events.push({ type: 'reloadEnd' });
      } else {
        state.reloadPhase = 'none';
        state.reloadTimer = 0;
        finishReload(state);
        events.push({ type: 'reloadDone' });
      }
    }
  }

  if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - dt);

  const recover = state.def.recoil.recoverPerSecond * dt;
  state.recoilPitch = Math.max(0, state.recoilPitch - recover);
  if (state.recoilYaw > 0) state.recoilYaw = Math.max(0, state.recoilYaw - recover);
  else if (state.recoilYaw < 0) state.recoilYaw = Math.min(0, state.recoilYaw + recover);

  return events;
}

/** Progress of the current reload, 0..1, for HUD bars. */
export function reloadProgress(state: WeaponState): number {
  if (!isReloading(state)) return 0;
  const total = state.def.reload.magOut + state.def.reload.magIn + state.def.reload.end;
  const remaining =
    state.reloadPhase === 'magOut'
      ? state.reloadTimer + state.def.reload.magIn + state.def.reload.end
      : state.reloadPhase === 'magIn'
        ? state.reloadTimer + state.def.reload.end
        : state.reloadTimer;
  return Math.min(1, Math.max(0, 1 - remaining / total));
}
