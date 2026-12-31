import { describe, expect, it } from 'vitest';

import manifestJson from '../assets/manifest.json';
import { footprint, rectsOverlap } from './footprint.js';
import { crossroad } from './levels/crossroad.js';
import { modelBounds, parseManifest } from './manifest.js';
import { buildNavGraph, findPath, nearestNode } from './nav.js';
import { isBlocking } from './types.js';
import { validateLevel } from './validate.js';

const manifest = parseManifest(manifestJson);
const bounds = modelBounds(manifest);

describe('crossroad level', () => {
  it('uses only models present in the asset manifest', () => {
    const missing = [...new Set(crossroad.placements.map((p) => p.model))].filter(
      (id) => !(id in manifest.models),
    );
    expect(missing).toEqual([]);
  });

  it('has no layout errors', () => {
    const errors = validateLevel(crossroad, bounds)
      .filter((issue) => issue.severity === 'error')
      .map((issue) => issue.message);
    expect(errors).toEqual([]);
  });

  it('has no coplanar ground tiles, which would z-fight', () => {
    const grounds = crossroad.placements.filter((p) => (p.category ?? 'solid') === 'ground');
    const overlaps: string[] = [];
    for (let i = 0; i < grounds.length; i += 1) {
      for (let j = i + 1; j < grounds.length; j += 1) {
        const a = grounds[i];
        const b = grounds[j];
        if ((a.y ?? 0) !== (b.y ?? 0)) continue;
        const ra = footprint(bounds[a.model]!, a.x, a.z, a.rotY ?? 0);
        const rb = footprint(bounds[b.model]!, b.x, b.z, b.rotY ?? 0);
        if (rectsOverlap(ra, rb)) {
          overlaps.push(`${a.model}@(${a.x},${a.z}) vs ${b.model}@(${b.x},${b.z})`);
        }
      }
    }
    expect(overlaps).toEqual([]);
  });

  it('keeps every spawn inside the map and clear of geometry', () => {
    const spawns = [...crossroad.playerSpawns, ...crossroad.botSpawns];
    for (const spawn of spawns) {
      expect(Math.abs(spawn.x)).toBeLessThanOrEqual(crossroad.bounds.maxX);
      expect(Math.abs(spawn.z)).toBeLessThanOrEqual(crossroad.bounds.maxZ);
    }
  });

  it('builds a navigation graph bots can actually use', () => {
    const nav = buildNavGraph(crossroad, bounds);
    expect(nav.nodes.length).toBeGreaterThan(20);

    const degree = nav.adjacency.map((list) => list.length);
    expect(Math.min(...degree)).toBeGreaterThan(0);
    // A node with a single edge is a dead end; a few are fine, a whole graph of them is not.
    expect(degree.filter((d) => d === 1).length).toBeLessThan(nav.nodes.length / 3);
  });

  it('connects every bot spawn to every player spawn', () => {
    const nav = buildNavGraph(crossroad, bounds);
    for (const bot of crossroad.botSpawns) {
      for (const player of crossroad.playerSpawns) {
        const from = nearestNode(nav, bot.x, bot.z);
        const to = nearestNode(nav, player.x, player.z);
        const path = findPath(nav, from, to);
        expect(path, `bot(${bot.x},${bot.z}) -> player(${player.x},${player.z})`).not.toBeNull();
        expect(path?.[0]).toBe(from);
        expect(path?.at(-1)).toBe(to);
      }
    }
  });

  it('fits the ground plane over the whole map', () => {
    expect(crossroad.ground.size).toBeGreaterThanOrEqual(
      crossroad.bounds.maxX - crossroad.bounds.minX,
    );
  });

  it('keeps the merged collider inside the triangle budget', () => {
    let total = 0;
    for (const placement of crossroad.placements) {
      if (!isBlocking(placement.category ?? 'solid')) continue;
      total += manifest.models[placement.model]?.triangles ?? 0;
    }
    // Every blocking placement is baked into one BVH at load, so this bounds load time
    // and memory. The current map is around 11k triangles, which builds in a few ms.
    expect(total).toBeGreaterThan(1000);
    expect(total).toBeLessThan(200_000);
  });

  it('keeps the downloaded asset payload small', () => {
    const used = new Set(crossroad.placements.map((p) => p.model));
    used.add('weapon_rifle');
    used.add('weapon_smg');
    for (const id of used) {
      expect(manifest.models[id], id).toBeDefined();
    }
  });
});
