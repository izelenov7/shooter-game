import { expand, footprint, pointInRect, rectsOverlap, type Rect } from './footprint.js';
import { isBlocking, type LevelDef, type ModelBounds, type Placement } from './types.js';

export interface LevelIssue {
  severity: 'error' | 'warning';
  message: string;
}

interface IndexedPlacement {
  placement: Placement;
  rect: Rect;
}

/**
 * Static sanity check of a level definition: unknown models, placements outside the map,
 * interpenetrating solids and spawn points buried inside geometry.
 * Overlaps between placements flagged `allowOverlap` are intentional and skipped.
 */
export function validateLevel(
  level: LevelDef,
  boundsById: Record<string, ModelBounds | null>,
): LevelIssue[] {
  const issues: LevelIssue[] = [];
  const error = (message: string) => issues.push({ severity: 'error', message });
  const warn = (message: string) => issues.push({ severity: 'warning', message });

  const solids: IndexedPlacement[] = [];

  level.placements.forEach((placement, index) => {
    if (!(placement.model in boundsById)) {
      error(`placement #${index}: unknown model "${placement.model}"`);
      return;
    }
    const bounds = boundsById[placement.model];
    if (!bounds) {
      warn(`placement #${index}: model "${placement.model}" has no bounds, skipped in checks`);
      return;
    }

    const rect = footprint(bounds, placement.x, placement.z, placement.rotY ?? 0);

    if (isBlocking(placement.category ?? 'solid')) {
      if (
        rect.minX < level.bounds.minX ||
        rect.maxX > level.bounds.maxX ||
        rect.minZ < level.bounds.minZ ||
        rect.maxZ > level.bounds.maxZ
      ) {
        error(
          `placement #${index} (${placement.model} at ${placement.x}, ${placement.z}) ` +
            `sticks out of the map bounds`,
        );
      }
      solids.push({ placement, rect });
    }
  });

  for (let i = 0; i < solids.length; i += 1) {
    for (let j = i + 1; j < solids.length; j += 1) {
      const a = solids[i];
      const b = solids[j];
      if (a.placement.allowOverlap || b.placement.allowOverlap) continue;
      if (!rectsOverlap(a.rect, b.rect)) continue;
      error(
        `overlap: ${a.placement.model} at (${a.placement.x}, ${a.placement.z}) ` +
          `intersects ${b.placement.model} at (${b.placement.x}, ${b.placement.z})`,
      );
    }
  }

  const spawnAreas = solids.map((s) => ({ placement: s.placement, rect: expand(s.rect, 0.45) }));
  const checkSpawn = (label: string, x: number, z: number) => {
    const blocker = spawnAreas.find((entry) => pointInRect(x, z, entry.rect));
    if (blocker) {
      error(`${label} at (${x}, ${z}) is inside ${blocker.placement.model}`);
    }
    if (
      x < level.bounds.minX ||
      x > level.bounds.maxX ||
      z < level.bounds.minZ ||
      z > level.bounds.maxZ
    ) {
      error(`${label} at (${x}, ${z}) is outside the map bounds`);
    }
  };

  level.playerSpawns.forEach((spawn, i) => checkSpawn(`player spawn #${i}`, spawn.x, spawn.z));
  level.botSpawns.forEach((spawn, i) => checkSpawn(`bot spawn #${i}`, spawn.x, spawn.z));

  if (level.playerSpawns.length === 0) error('level has no player spawns');
  if (level.botSpawns.length === 0) error('level has no bot spawns');

  const needed = Math.max(
    level.bounds.maxX - level.bounds.minX,
    level.bounds.maxZ - level.bounds.minZ,
  );
  if (level.ground.size < needed) {
    warn(`ground plane ${level.ground.size} m is smaller than the map extent ${needed} m`);
  }

  return issues;
}
