import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** Swept sphere used for character movement: a segment plus a radius. */
export interface Capsule {
  segment: THREE.Line3;
  radius: number;
}

export interface WorldRayHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
}

const scratchBox = new THREE.Box3();
const scratchTriPoint = new THREE.Vector3();
const scratchCapsulePoint = new THREE.Vector3();
const scratchDelta = new THREE.Vector3();

/**
 * Static world collision built on a BVH over one merged, world-space triangle soup.
 * Characters collide through `resolveCapsule`, bullets and line of sight through `raycast`.
 */
export class WorldCollider {
  readonly bvh: MeshBVH;
  private readonly ray = new THREE.Ray();

  constructor(
    readonly geometry: THREE.BufferGeometry,
    /** Height of the flat analytic floor that closes the map from below. */
    readonly floorY: number,
  ) {
    this.bvh = new MeshBVH(geometry, { targetLeafSize: 10 });
  }

  get triangleCount(): number {
    const position = this.geometry.getAttribute('position');
    return position ? position.count / 3 : 0;
  }

  /**
   * Closest hit against static geometry. DoubleSide because some kit pieces are
   * single-quad panels and a bullet must not pass through their back face.
   */
  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    near = 0,
  ): WorldRayHit | null {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction);
    const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, near, maxDistance);
    if (!hit) return null;
    const normal = hit.face
      ? hit.face.normal.clone().normalize()
      : direction.clone().negate();
    return { point: hit.point.clone(), normal, distance: hit.distance };
  }

  /**
   * Distance to the analytic floor along a ray, or null when the ray never reaches it.
   * Lets bullets impact the ground without adding a giant plane to the BVH.
   */
  raycastFloor(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null {
    if (Math.abs(direction.y) < 1e-8) return null;
    const t = (this.floorY - origin.y) / direction.y;
    if (t < 0 || t > maxDistance) return null;
    return t;
  }

  /** True when static geometry blocks the straight line between two points. */
  isLineBlocked(from: THREE.Vector3, to: THREE.Vector3, padding = 0.05): boolean {
    scratchDelta.subVectors(to, from);
    const distance = scratchDelta.length();
    if (distance < 1e-6) return false;
    scratchDelta.divideScalar(distance);
    const hit = this.raycast(from, scratchDelta, distance - padding, padding);
    return hit !== null;
  }

  /**
   * Pushes a capsule out of every triangle it overlaps. Mutates the capsule segment.
   * Does not handle the floor; callers clamp against `floorY` themselves.
   */
  resolveCapsule(capsule: Capsule): void {
    scratchBox.makeEmpty();
    scratchBox.expandByPoint(capsule.segment.start);
    scratchBox.expandByPoint(capsule.segment.end);
    scratchBox.expandByScalar(capsule.radius + 0.05);

    this.bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(scratchBox),
      intersectsTriangle: (triangle) => {
        const distance = triangle.closestPointToSegment(
          capsule.segment,
          scratchTriPoint,
          scratchCapsulePoint,
        );
        if (distance < capsule.radius) {
          const depth = capsule.radius - distance;
          scratchDelta.subVectors(scratchCapsulePoint, scratchTriPoint);
          if (scratchDelta.lengthSq() < 1e-12) {
            scratchDelta.set(0, 1, 0);
          } else {
            scratchDelta.normalize();
          }
          capsule.segment.start.addScaledVector(scratchDelta, depth);
          capsule.segment.end.addScaledVector(scratchDelta, depth);
          // The capsule moved, so the broad-phase box must follow it.
          scratchBox.expandByPoint(capsule.segment.start);
          scratchBox.expandByPoint(capsule.segment.end);
        }
        return false;
      },
    });
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
