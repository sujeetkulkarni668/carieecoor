import * as THREE from 'three';

export interface BoxCollider {
  center: THREE.Vector3;
  halfExtents: THREE.Vector3;
  rotationY: number;
}

export interface SphereCollider {
  center: THREE.Vector3;
  radius: number;
}

export interface CollisionHit {
  hit: boolean;
  normal: THREE.Vector3;
  penetration: number;
}

const _rel = new THREE.Vector3();
const _local = new THREE.Vector3();

/**
 * Oriented 2D/3D Box vs Box (with Y rotation on box A) collision check.
 * Used for player car (rotated by yaw) vs road obstacles and barriers.
 */
export function testOrientedBoxVsAABB(
  boxA: BoxCollider,
  boxB: BoxCollider
): CollisionHit {
  // Vertical overlap check first
  const dy = boxA.center.y - boxB.center.y;
  const sumY = boxA.halfExtents.y + boxB.halfExtents.y;
  if (Math.abs(dy) >= sumY) {
    return { hit: false, normal: new THREE.Vector3(), penetration: 0 };
  }

  // Transform boxB center into boxA local XZ space
  _rel.subVectors(boxB.center, boxA.center);
  const cosA = Math.cos(-boxA.rotationY);
  const sinA = Math.sin(-boxA.rotationY);
  const localBx = _rel.x * cosA - _rel.z * sinA;
  const localBz = _rel.x * sinA + _rel.z * cosA;

  // Project boxB extents into boxA local space using relative rotation
  const relRot = boxB.rotationY - boxA.rotationY;
  const absCos = Math.abs(Math.cos(relRot));
  const absSin = Math.abs(Math.sin(relRot));
  const projBx = boxB.halfExtents.x * absCos + boxB.halfExtents.z * absSin;
  const projBz = boxB.halfExtents.x * absSin + boxB.halfExtents.z * absCos;

  const overlapX = boxA.halfExtents.x + projBx - Math.abs(localBx);
  if (overlapX <= 0) {
    return { hit: false, normal: new THREE.Vector3(), penetration: 0 };
  }

  const overlapZ = boxA.halfExtents.z + projBz - Math.abs(localBz);
  if (overlapZ <= 0) {
    return { hit: false, normal: new THREE.Vector3(), penetration: 0 };
  }

  const overlapY = sumY - Math.abs(dy);

  // Pick minimum penetration axis in XZ (since vehicles are grounded)
  const normal = new THREE.Vector3();
  let penetration = 0;

  if (overlapX < overlapZ) {
    penetration = overlapX;
    const sign = localBx >= 0 ? -1 : 1;
    // Rotate local X normal back to world space
    normal.set(
      sign * Math.cos(boxA.rotationY),
      0,
      sign * Math.sin(boxA.rotationY)
    );
  } else {
    penetration = overlapZ;
    const sign = localBz >= 0 ? -1 : 1;
    normal.set(
      -sign * Math.sin(boxA.rotationY),
      0,
      sign * Math.cos(boxA.rotationY)
    );
  }

  if (overlapY < penetration * 0.5) {
    penetration = overlapY;
  }

  return { hit: true, normal: normal.normalize(), penetration };
}

/**
 * Swept segment vs sphere test for fast-moving projectiles so bullets never tunnel.
 */
export function testSegmentVsSphere(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sphere: SphereCollider
): boolean {
  _rel.subVectors(p1, p0);
  const segLenSq = _rel.lengthSq();
  if (segLenSq < 1e-6) {
    return p0.distanceToSquared(sphere.center) <= sphere.radius * sphere.radius;
  }
  _local.subVectors(sphere.center, p0);
  const t = THREE.MathUtils.clamp(_local.dot(_rel) / segLenSq, 0, 1);
  const closestX = p0.x + _rel.x * t;
  const closestY = p0.y + _rel.y * t;
  const closestZ = p0.z + _rel.z * t;
  const dx = closestX - sphere.center.x;
  const dy = closestY - sphere.center.y;
  const dz = closestZ - sphere.center.z;
  return dx * dx + dy * dy + dz * dz <= sphere.radius * sphere.radius;
}

export function testSphereVsSphere(
  a: SphereCollider,
  b: SphereCollider
): boolean {
  const r = a.radius + b.radius;
  return a.center.distanceToSquared(b.center) <= r * r;
}
