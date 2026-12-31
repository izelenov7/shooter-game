import { describe, expect, it } from 'vitest';

import { RIFLE } from './definitions.js';
import {
  beginReload,
  canFire,
  createWeapon,
  isReloading,
  reloadProgress,
  triggerPull,
  updateWeapon,
  type WeaponEvent,
} from './weapon.js';

const STEP = 1 / 60;

function drain(w: ReturnType<typeof createWeapon>, seconds: number): WeaponEvent[] {
  const events: WeaponEvent[] = [];
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) events.push(...updateWeapon(w, STEP));
  return events;
}

describe('rate of fire', () => {
  it('allows one shot per interval at 600 rpm', () => {
    const weapon = createWeapon(RIFLE);
    expect(triggerPull(weapon)?.type).toBe('shot');
    expect(triggerPull(weapon)).toBeNull();

    updateWeapon(weapon, 0.05);
    expect(triggerPull(weapon)).toBeNull();

    updateWeapon(weapon, 0.06);
    expect(triggerPull(weapon)?.type).toBe('shot');
  });

  it('spends one round per shot and stops at an empty magazine', () => {
    const weapon = createWeapon(RIFLE);
    for (let i = 0; i < RIFLE.magazine; i += 1) {
      expect(triggerPull(weapon)?.type).toBe('shot');
      updateWeapon(weapon, 0.11);
    }
    expect(weapon.mag).toBe(0);
    expect(canFire(weapon)).toBe(false);
  });
});

describe('reload', () => {
  it('walks through three phases and refills from the reserve', () => {
    const weapon = createWeapon(RIFLE);
    weapon.mag = 5;
    expect(beginReload(weapon)).toBe(true);

    const events = drain(weapon, 3);
    expect(events.map((e) => e.type)).toEqual(['magIn', 'reloadEnd', 'reloadDone']);
    expect(weapon.mag).toBe(RIFLE.magazine);
    expect(weapon.reserve).toBe(RIFLE.reserve - (RIFLE.magazine - 5));
    expect(isReloading(weapon)).toBe(false);
  });

  it('cannot fire while reloading', () => {
    const weapon = createWeapon(RIFLE);
    weapon.mag = 10;
    beginReload(weapon);
    expect(triggerPull(weapon)).toBeNull();
    expect(canFire(weapon)).toBe(false);
  });

  it('refuses to reload with a full magazine or an empty reserve', () => {
    const full = createWeapon(RIFLE);
    expect(beginReload(full)).toBe(false);

    const empty = createWeapon(RIFLE);
    empty.mag = 5;
    empty.reserve = 0;
    expect(beginReload(empty)).toBe(false);
  });

  it('never refills past the remaining reserve', () => {
    const weapon = createWeapon(RIFLE);
    weapon.mag = 25;
    weapon.reserve = 2;
    beginReload(weapon);
    drain(weapon, 3);
    expect(weapon.mag).toBe(27);
    expect(weapon.reserve).toBe(0);
  });

  it('reports progress between zero and one', () => {
    const weapon = createWeapon(RIFLE);
    weapon.mag = 5;
    expect(reloadProgress(weapon)).toBe(0);
    beginReload(weapon);
    drain(weapon, 1);
    const progress = reloadProgress(weapon);
    expect(progress).toBeGreaterThan(0.2);
    expect(progress).toBeLessThan(0.8);
  });
});

describe('dry fire', () => {
  it('reports dry and starts a reload on an empty magazine', () => {
    const weapon = createWeapon(RIFLE);
    weapon.mag = 0;
    expect(triggerPull(weapon)?.type).toBe('dry');
    expect(isReloading(weapon)).toBe(true);
  });
});

describe('recoil', () => {
  it('climbs while firing and recovers afterwards', () => {
    const weapon = createWeapon(RIFLE);
    for (let i = 0; i < 12; i += 1) {
      triggerPull(weapon, () => 0.5);
      updateWeapon(weapon, 0.11);
    }
    const peak = weapon.recoilPitch;
    expect(peak).toBeGreaterThan(0);

    drain(weapon, 2);
    expect(weapon.recoilPitch).toBeLessThan(peak);
    drain(weapon, 4);
    expect(weapon.recoilPitch).toBe(0);
  });

  it('is capped so a long burst cannot flip the camera', () => {
    const weapon = createWeapon(RIFLE);
    for (let i = 0; i < 200; i += 1) {
      weapon.cooldown = 0;
      triggerPull(weapon, () => 0.5);
    }
    expect(weapon.recoilPitch).toBeLessThan(0.2);
  });

  it('keeps horizontal recoil centred around zero', () => {
    const weapon = createWeapon(RIFLE);
    for (let i = 0; i < 30; i += 1) {
      weapon.cooldown = 0;
      triggerPull(weapon, () => (i % 2 === 0 ? 0 : 1));
    }
    expect(Math.abs(weapon.recoilYaw)).toBeLessThan(0.2);
  });
});
