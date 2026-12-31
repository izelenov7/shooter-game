export type HitZone = 'head' | 'body' | 'limb';

export interface DamageProfile {
  /** Damage at point blank. */
  base: number;
  /** Damage beyond `falloffEnd`. */
  min: number;
  /** Distance in metres where damage starts to drop. */
  falloffStart: number;
  /** Distance in metres where damage settles at `min`. */
  falloffEnd: number;
  head: number;
  limb: number;
}

/** Linear damage falloff between the two distances, clamped on both ends. */
export function damageAtDistance(profile: DamageProfile, distance: number): number {
  if (distance <= profile.falloffStart) return profile.base;
  if (distance >= profile.falloffEnd) return profile.min;
  const t = (distance - profile.falloffStart) / (profile.falloffEnd - profile.falloffStart);
  return profile.base + (profile.min - profile.base) * t;
}

export function applyZone(
  damage: number,
  zone: HitZone,
  profile: DamageProfile,
): number {
  if (zone === 'head') return damage * profile.head;
  if (zone === 'limb') return damage * profile.limb;
  return damage;
}

/**
 * Maps a hit height above an entity's feet to a zone.
 * Capsule hitboxes only distinguish head from body; `limb` exists for future
 * skinned models with real per-bone hitboxes.
 */
export function zoneForHeight(
  heightAboveFeet: number,
  totalHeight: number,
  headRatio = 0.14,
): HitZone {
  if (heightAboveFeet >= totalHeight * (1 - headRatio)) return 'head';
  return 'body';
}

export function damageForShot(
  profile: DamageProfile,
  distance: number,
  zone: HitZone,
): number {
  return applyZone(damageAtDistance(profile, distance), zone, profile);
}
