import { describe, expect, it } from 'vitest';

import { buildNavGraph, findPath, nearestNode, type NavGraph } from './nav.js';
import type { LevelDef, ModelBounds } from './types.js';

const line: NavGraph = {
  nodes: [
    { id: 0, x: 0, z: 0 },
    { id: 1, x: 6, z: 0 },
    { id: 2, x: 12, z: 0 },
  ],
  adjacency: [[1], [0, 2], [1]],
};

const boxBounds: ModelBounds = {
  min: [-2.5, 0, -2.5],
  max: [2.5, 3, 2.5],
  size: [5, 3, 5],
  center: [0, 1.5, 0],
};

const boundsById: Record<string, ModelBounds | null> = { box: boxBounds };

const openLevel: LevelDef = {
  id: 'test',
  name: 'test',
  bounds: { minX: -15, maxX: 15, minZ: -15, maxZ: 15 },
  ground: { texture: 'ground_concrete', size: 40, y: 0 },
  placements: [{ model: 'box', x: 0, z: 0, category: 'solid' }],
  playerSpawns: [{ x: -10, y: 0, z: 0 }],
  botSpawns: [{ x: 10, y: 0, z: 0 }],
  nav: { spacing: 10, maxEdge: 15, clearance: 1 },
};

describe('findPath', () => {
  it('returns the chain of node ids', () => {
    expect(findPath(line, 0, 2)).toEqual([0, 1, 2]);
  });

  it('returns a single node when already at the target', () => {
    expect(findPath(line, 1, 1)).toEqual([1]);
  });

  it('returns null when the target is unreachable', () => {
    const split: NavGraph = { nodes: line.nodes, adjacency: [[1], [0], []] };
    expect(findPath(split, 0, 2)).toBeNull();
  });

  it('returns null for unknown node ids', () => {
    expect(findPath(line, -1, 2)).toBeNull();
  });
});

describe('nearestNode', () => {
  it('picks the closest node', () => {
    expect(nearestNode(line, 5, 0)).toBe(1);
    expect(nearestNode(line, 11, 1)).toBe(2);
  });
});

describe('buildNavGraph', () => {
  it('drops nodes that sit inside a solid footprint plus clearance', () => {
    const nav = buildNavGraph(openLevel, boundsById);
    expect(nav.nodes.some((node) => node.x === 0 && node.z === 0)).toBe(false);
    expect(nav.nodes).toHaveLength(8);
  });

  it('renumbers ids so node.id matches its index', () => {
    const nav = buildNavGraph(openLevel, boundsById);
    nav.nodes.forEach((node, index) => expect(node.id).toBe(index));
  });

  it('routes around an obstacle instead of through it', () => {
    const nav = buildNavGraph(openLevel, boundsById);
    const from = nearestNode(nav, -10, 0);
    const to = nearestNode(nav, 10, 0);
    const path = findPath(nav, from, to);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(2);
    for (const id of path!) {
      const node = nav.nodes[id];
      expect(Math.hypot(node.x, node.z)).toBeGreaterThan(5);
    }
  });

  it('ignores ground tiles when collecting blockers', () => {
    const withGround: LevelDef = {
      ...openLevel,
      placements: [
        { model: 'box', x: 0, z: 0, category: 'ground' },
        { model: 'box', x: 0, z: 0, category: 'decor' },
      ],
    };
    const nav = buildNavGraph(withGround, boundsById);
    expect(nav.nodes).toHaveLength(9);
  });

  it('produces an empty graph when the whole map is blocked', () => {
    const walled: LevelDef = {
      ...openLevel,
      placements: [{ model: 'box', x: 0, z: 0, category: 'solid' }],
      nav: { spacing: 10, maxEdge: 15, clearance: 40 },
    };
    const nav = buildNavGraph(walled, boundsById);
    expect(nav.nodes).toHaveLength(0);
  });
});
