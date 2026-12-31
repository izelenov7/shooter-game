import { describe, expect, it } from 'vitest';

import { RIFLE } from './definitions.js';
import {
  applyZone,
  damageAtDistance,
  damageForShot,
  zoneForHeight,
  type DamageProfile,
} from './damage.js';

const profile: DamageProfile = {
  base: 40,
  min: 20,
  falloffStart: 10,
  falloffEnd: 30,
  head: 3,
  limb: 0.8,
};

describe('damageAtDistance', () => {
  it('holds full damage inside the falloff start', () => {
    expect(damageAtDistance(profile, 0)).toBe(40);
    expect(damageAtDistance(profile, 10)).toBe(40);
  });

  it('interpolates linearly between the two distances', () => {
    expect(damageAtDistance(profile, 20)).toBeCloseTo(30, 6);
    expect(damageAtDistance(profile, 15)).toBeCloseTo(35, 6);
  });

  it('clamps at the minimum beyond the falloff end', () => {
    expect(damageAtDistance(profile, 30)).toBe(20);
    expect(damageAtDistance(profile, 500)).toBe(20);
  });

  it('never returns a negative value for a min-damage profile', () => {
    expect(damageAtDistance({ ...profile, min: 0 }, 1000)).toBe(0);
  });
});

describe('applyZone', () => {
  it('scales head and limb hits', () => {
    expect(applyZone(30, 'head', profile)).toBe(90);
    expect(applyZone(30, 'limb', profile)).toBeCloseTo(24, 6);
    expect(applyZone(30, 'body', profile)).toBe(30);
  });
});

describe('zoneForHeight', () => {
  it('treats the top of a standing capsule as the head', () => {
    expect(zoneForHeight(1.7, 1.8)).toBe('head');
    expect(zoneForHeight(1.8, 1.8)).toBe('head');
  });

  it('treats the torso and legs as the body', () => {
    expect(zoneForHeight(1.5, 1.8)).toBe('body');
    expect(zoneForHeight(0.2, 1.8)).toBe('body');
  });
});

describe('damageForShot', () => {
  it('combines distance falloff and the zone multiplier', () => {
    expect(damageForShot(profile, 20, 'head')).toBeCloseTo(90, 6);
    expect(damageForShot(profile, 20, 'body')).toBeCloseTo(30, 6);
  });

  it('kills a 100 HP target in three rifle body shots at close range', () => {
    const perShot = damageForShot(RIFLE.damage, 5, 'body');
    expect(perShot).toBe(RIFLE.damage.base);
    expect(Math.ceil(100 / perShot)).toBe(3);
  });
});
