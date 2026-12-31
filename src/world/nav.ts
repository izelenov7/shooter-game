import { expand, footprint, pointInRect, segmentIntersectsRect, type Rect } from './footprint.js';
import { isBlocking, type LevelDef, type ModelBounds } from './types.js';

export interface NavNode {
  id: number;
  x: number;
  z: number;
}

export interface NavGraph {
  nodes: NavNode[];
  /** For each node id, the ids of nodes reachable in one straight walk. */
  adjacency: number[][];
}

/**
 * Builds a 2D navigation graph for bots.
 *
 * Candidate nodes form a regular grid over the level; nodes too close to a solid
 * footprint are dropped, then two nodes are linked when they are within `maxEdge`
 * and the straight line between them does not cross any solid footprint.
 */
export function buildNavGraph(
  level: LevelDef,
  boundsById: Record<string, ModelBounds | null>,
): NavGraph {
  const blockers: Rect[] = [];
  for (const placement of level.placements) {
    if (!isBlocking(placement.category ?? 'solid')) continue;
    const bounds = boundsById[placement.model];
    if (!bounds) continue;
    const rect = footprint(bounds, placement.x, placement.z, placement.rotY ?? 0);
    blockers.push(expand(rect, level.nav.clearance));
  }

  const { minX, maxX, minZ, maxZ } = level.bounds;
  const { spacing } = level.nav;
  const margin = spacing / 2;

  const candidates: { x: number; z: number }[] = [];
  for (let x = minX + margin; x <= maxX - margin + 1e-6; x += spacing) {
    for (let z = minZ + margin; z <= maxZ - margin + 1e-6; z += spacing) {
      if (blockers.some((rect) => pointInRect(x, z, rect))) continue;
      candidates.push({ x, z });
    }
  }

  const nodes: NavNode[] = candidates.map((c, id) => ({ id, x: c.x, z: c.z }));
  const adjacency: number[][] = nodes.map(() => []);
  const maxEdgeSq = level.nav.maxEdge * level.nav.maxEdge;

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (dx * dx + dz * dz > maxEdgeSq) continue;
      if (blockers.some((rect) => segmentIntersectsRect(a.x, a.z, b.x, b.z, rect))) continue;
      adjacency[i].push(j);
      adjacency[j].push(i);
    }
  }

  const connected = adjacency.map((list) => list.length > 0);
  const remap = new Map<number, number>();
  const kept: NavNode[] = [];
  nodes.forEach((node, index) => {
    if (!connected[index]) return;
    remap.set(index, kept.length);
    // Ids are renumbered so that node.id always equals its index in `nodes`,
    // which is what adjacency, nearestNode and findPath rely on.
    kept.push({ id: kept.length, x: node.x, z: node.z });
  });

  const keptAdjacency: number[][] = kept.map(() => []);
  nodes.forEach((_, index) => {
    const to = remap.get(index);
    if (to === undefined) return;
    for (const other of adjacency[index]) {
      const mapped = remap.get(other);
      if (mapped !== undefined) keptAdjacency[to].push(mapped);
    }
  });

  return { nodes: kept, adjacency: keptAdjacency };
}

export function nearestNode(graph: NavGraph, x: number, z: number): number {
  let best = -1;
  let bestDist = Infinity;
  for (const node of graph.nodes) {
    const dx = node.x - x;
    const dz = node.z - z;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = node.id;
    }
  }
  return best;
}

/** Breadth-first shortest path in hops. Returns node ids including both ends, or null. */
export function findPath(graph: NavGraph, from: number, to: number): number[] | null {
  if (from === to) return [from];
  if (from < 0 || to < 0) return null;

  const previous = new Int32Array(graph.nodes.length).fill(-1);
  const visited = new Uint8Array(graph.nodes.length);
  const queue: number[] = [from];
  visited[from] = 1;

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of graph.adjacency[current]) {
      if (visited[next]) continue;
      visited[next] = 1;
      previous[next] = current;
      if (next === to) {
        const path = [next];
        let cursor = current;
        while (cursor !== -1 && cursor !== from) {
          path.push(cursor);
          cursor = previous[cursor];
        }
        path.push(from);
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}
