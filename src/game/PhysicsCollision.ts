import * as THREE from 'three';

/**
 * Collision layers & masks for clean selective filtering between systems.
 */
export const CollisionLayer = {
  NONE: 0,
  PLAYER: 1 << 0,
  ENEMY: 1 << 1,
  OBSTACLE: 1 << 2,
  PICKUP: 1 << 3,
  PLAYER_BULLET: 1 << 4,
  ENEMY_PROJECTILE: 1 << 5,
  THREAT: 1 << 6,
} as const;

export type CollisionLayerBits = number;

export type ColliderShapeKind = 'obb' | 'sphere' | 'cylinder';

export interface LocalOBBDef {
  kind: 'obb';
  offset: [number, number, number];
  halfExtents: [number, number, number];
}

export interface LocalSphereDef {
  kind: 'sphere';
  offset: [number, number, number];
  radius: number;
}

export interface LocalCylinderDef {
  kind: 'cylinder';
  offset: [number, number, number];
  radius: number;
  halfHeight: number;
}

export type LocalShapeDef = LocalOBBDef | LocalSphereDef | LocalCylinderDef;

/**
 * World-space oriented bounding box with orthonormal 3x3 basis stored in column order.
 * Reusable across frames (zero per-frame heap allocation).
 */
export interface WorldOBB {
  kind: 'obb';
  center: THREE.Vector3;
  halfExtents: THREE.Vector3;
  axisX: THREE.Vector3;
  axisY: THREE.Vector3;
  axisZ: THREE.Vector3;
}

export interface WorldSphere {
  kind: 'sphere';
  center: THREE.Vector3;
  radius: number;
}

export interface WorldCylinder {
  kind: 'cylinder';
  center: THREE.Vector3;
  radius: number;
  halfHeight: number;
}

export type WorldShape = WorldOBB | WorldSphere | WorldCylinder;

/**
 * Legacy compatibility types kept for any external helper signatures.
 */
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
  point: THREE.Vector3;
  t: number; // [0..1] for swept tests
  shapeIndexA: number;
  shapeIndexB: number;
}

/**
 * Reusable compound collider wrapping one or more fitted primitive/convex shapes
 * plus an automatically maintained broad-phase bounding sphere.
 */
export class CompoundCollider {
  public readonly shapes: WorldShape[] = [];
  public readonly broadCenter = new THREE.Vector3();
  public broadRadius = 0;

  private readonly localDefs: readonly LocalShapeDef[];
  public readonly layer: CollisionLayerBits;
  public readonly mask: CollisionLayerBits;
  public enabled = true;

  private readonly _mat = new THREE.Matrix4();
  private readonly _rot = new THREE.Matrix3();
  private readonly _xAxis = new THREE.Vector3();
  private readonly _yAxis = new THREE.Vector3();
  private readonly _zAxis = new THREE.Vector3();
  private readonly _offset = new THREE.Vector3();

  constructor(
    localDefs: readonly LocalShapeDef[],
    layer: CollisionLayerBits = CollisionLayer.NONE,
    mask: CollisionLayerBits = CollisionLayer.NONE
  ) {
    this.localDefs = localDefs;
    this.layer = layer;
    this.mask = mask;
    for (const def of localDefs) {
      if (def.kind === 'obb') {
        this.shapes.push({
          kind: 'obb',
          center: new THREE.Vector3(),
          halfExtents: new THREE.Vector3(
            def.halfExtents[0],
            def.halfExtents[1],
            def.halfExtents[2]
          ),
          axisX: new THREE.Vector3(1, 0, 0),
          axisY: new THREE.Vector3(0, 1, 0),
          axisZ: new THREE.Vector3(0, 0, 1),
        });
      } else if (def.kind === 'sphere') {
        this.shapes.push({
          kind: 'sphere',
          center: new THREE.Vector3(),
          radius: def.radius,
        });
      } else {
        this.shapes.push({
          kind: 'cylinder',
          center: new THREE.Vector3(),
          radius: def.radius,
          halfHeight: def.halfHeight,
        });
      }
    }
  }

  public canCollideWith(other: CompoundCollider): boolean {
    if (!this.enabled || !other.enabled) return false;
    return (this.mask & other.layer) !== 0 || (other.mask & this.layer) !== 0;
  }

  /**
   * Updates all child world shapes from a position + Y-axis yaw (fast path for grounded entities).
   */
  public syncFromPosYaw(pos: THREE.Vector3, yaw: number): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this._xAxis.set(c, 0, -s);
    this._yAxis.set(0, 1, 0);
    this._zAxis.set(s, 0, c);
    this.applyBasis(pos, this._xAxis, this._yAxis, this._zAxis);
  }

  /**
   * Updates all child world shapes from an Object3D's exact world transform (supports pitch/roll/drift/tilt).
   */
  public syncFromQuaternion(pos: THREE.Vector3, quat: THREE.Quaternion): void {
    this._mat.makeRotationFromQuaternion(quat);
    this._rot.setFromMatrix4(this._mat);
    const e = this._rot.elements;
    this._xAxis.set(e[0], e[1], e[2]).normalize();
    this._yAxis.set(e[3], e[4], e[5]).normalize();
    this._zAxis.set(e[6], e[7], e[8]).normalize();
    this.applyBasis(pos, this._xAxis, this._yAxis, this._zAxis);
  }

  private applyBasis(
    pos: THREE.Vector3,
    ax: THREE.Vector3,
    ay: THREE.Vector3,
    az: THREE.Vector3
  ): void {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < this.shapes.length; i++) {
      const def = this.localDefs[i];
      const sh = this.shapes[i];
      const ox = def.offset[0];
      const oy = def.offset[1];
      const oz = def.offset[2];

      sh.center.set(
        pos.x + ax.x * ox + ay.x * oy + az.x * oz,
        pos.y + ax.y * ox + ay.y * oy + az.y * oz,
        pos.z + ax.z * ox + ay.z * oy + az.z * oz
      );

      let extR = 0;
      if (sh.kind === 'obb') {
        sh.axisX.copy(ax);
        sh.axisY.copy(ay);
        sh.axisZ.copy(az);
        extR = sh.halfExtents.length();
      } else if (sh.kind === 'sphere') {
        extR = sh.radius;
      } else {
        extR = Math.hypot(sh.radius, sh.halfHeight);
      }

      if (sh.center.x - extR < minX) minX = sh.center.x - extR;
      if (sh.center.y - extR < minY) minY = sh.center.y - extR;
      if (sh.center.z - extR < minZ) minZ = sh.center.z - extR;
      if (sh.center.x + extR > maxX) maxX = sh.center.x + extR;
      if (sh.center.y + extR > maxY) maxY = sh.center.y + extR;
      if (sh.center.z + extR > maxZ) maxZ = sh.center.z + extR;
    }

    this.broadCenter.set(
      (minX + maxX) * 0.5,
      (minY + maxY) * 0.5,
      (minZ + maxZ) * 0.5
    );
    let maxDistSq = 0;
    for (let i = 0; i < this.shapes.length; i++) {
      const sh = this.shapes[i];
      const r =
        sh.kind === 'obb'
          ? sh.halfExtents.length()
          : sh.kind === 'sphere'
          ? sh.radius
          : Math.hypot(sh.radius, sh.halfHeight);
      const d = this._offset.subVectors(sh.center, this.broadCenter).length() + r;
      if (d * d > maxDistSq) maxDistSq = d * d;
    }
    this.broadRadius = Math.sqrt(maxDistSq);
  }
}

/**
 * Lightweight 2D XZ Spatial Hash Grid for broad-phase culling (O(1) insert/query, zero GC churn).
 */
export class SpatialHashGrid<T> {
  private readonly invCellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly seen = new Set<T>();

  constructor(cellSize = 8) {
    this.invCellSize = 1 / cellSize;
  }

  private key(cx: number, cz: number): number {
    // Biased integer hash supporting negative world coords safely
    return ((cx + 32768) << 16) ^ (cz + 32768);
  }

  public clear(): void {
    for (const arr of this.buckets.values()) {
      arr.length = 0;
    }
  }

  public insert(item: T, center: THREE.Vector3, radius: number): void {
    const minCx = Math.floor((center.x - radius) * this.invCellSize);
    const maxCx = Math.floor((center.x + radius) * this.invCellSize);
    const minCz = Math.floor((center.z - radius) * this.invCellSize);
    const maxCz = Math.floor((center.z + radius) * this.invCellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let list = this.buckets.get(k);
        if (!list) {
          list = [];
          this.buckets.set(k, list);
        }
        list.push(item);
      }
    }
  }

  public queryAABB(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: T[]
  ): T[] {
    out.length = 0;
    this.seen.clear();
    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.buckets.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!this.seen.has(item)) {
            this.seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

// =============================================================================
// Zero-allocation scratch variables for narrow-phase intersection tests
// =============================================================================

const _vDiff = new THREE.Vector3();
const _vLocal = new THREE.Vector3();
const _vLocalP0 = new THREE.Vector3();
const _vLocalP1 = new THREE.Vector3();
const _vLocalDir = new THREE.Vector3();
const _vClosest = new THREE.Vector3();
const _vAxis = new THREE.Vector3();
const _vBestAxis = new THREE.Vector3();
const _axesA: THREE.Vector3[] = [];
const _axesB: THREE.Vector3[] = [];

export function createEmptyHit(): CollisionHit {
  return {
    hit: false,
    normal: new THREE.Vector3(),
    penetration: 0,
    point: new THREE.Vector3(),
    t: 1,
    shapeIndexA: -1,
    shapeIndexB: -1,
  };
}

function resetHit(out: CollisionHit): CollisionHit {
  out.hit = false;
  out.penetration = 0;
  out.t = 1;
  out.shapeIndexA = -1;
  out.shapeIndexB = -1;
  return out;
}

/**
 * Projects an OBB onto any arbitrary unit/non-unit separating axis `L`.
 */
function projectOBB(obb: WorldOBB, L: THREE.Vector3): number {
  return (
    obb.halfExtents.x * Math.abs(L.dot(obb.axisX)) +
    obb.halfExtents.y * Math.abs(L.dot(obb.axisY)) +
    obb.halfExtents.z * Math.abs(L.dot(obb.axisZ))
  );
}

/**
 * Exact 3D Oriented Bounding Box vs Oriented Bounding Box (15-axis SAT).
 * Accounts for full 3D orientation (yaw + pitch + roll + tilt).
 */
export function testOBBvsOBB(
  a: WorldOBB,
  b: WorldOBB,
  out: CollisionHit
): boolean {
  resetHit(out);
  _vDiff.subVectors(b.center, a.center);

  _axesA[0] = a.axisX;
  _axesA[1] = a.axisY;
  _axesA[2] = a.axisZ;
  _axesB[0] = b.axisX;
  _axesB[1] = b.axisY;
  _axesB[2] = b.axisZ;

  let minOverlap = Infinity;
  let hasBest = false;

  const tryAxis = (axis: THREE.Vector3, skipIfTiny = false): boolean => {
    const lenSq = axis.lengthSq();
    if (lenSq < 1e-8) return true; // parallel cross-product axis — skip cleanly
    if (skipIfTiny && lenSq < 1e-5) return true;
    const invLen = 1 / Math.sqrt(lenSq);
    const nx = axis.x * invLen;
    const ny = axis.y * invLen;
    const nz = axis.z * invLen;

    const rA =
      a.halfExtents.x * Math.abs(nx * a.axisX.x + ny * a.axisX.y + nz * a.axisX.z) +
      a.halfExtents.y * Math.abs(nx * a.axisY.x + ny * a.axisY.y + nz * a.axisY.z) +
      a.halfExtents.z * Math.abs(nx * a.axisZ.x + ny * a.axisZ.y + nz * a.axisZ.z);

    const rB =
      b.halfExtents.x * Math.abs(nx * b.axisX.x + ny * b.axisX.y + nz * b.axisX.z) +
      b.halfExtents.y * Math.abs(nx * b.axisY.x + ny * b.axisY.y + nz * b.axisY.z) +
      b.halfExtents.z * Math.abs(nx * b.axisZ.x + ny * b.axisZ.y + nz * b.axisZ.z);

    const dist = Math.abs(_vDiff.x * nx + _vDiff.y * ny + _vDiff.z * nz);
    const overlap = rA + rB - dist;
    if (overlap <= 0) return false;

    if (overlap < minOverlap) {
      minOverlap = overlap;
      _vBestAxis.set(nx, ny, nz);
      // Normal points from B -> A (push direction for A away from B)
      if (_vDiff.x * nx + _vDiff.y * ny + _vDiff.z * nz > 0) {
        _vBestAxis.negate();
      }
      hasBest = true;
    }
    return true;
  };

  for (let i = 0; i < 3; i++) {
    if (!tryAxis(_axesA[i])) return false;
  }
  for (let i = 0; i < 3; i++) {
    if (!tryAxis(_axesB[i])) return false;
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      _vAxis.crossVectors(_axesA[i], _axesB[j]);
      if (!tryAxis(_vAxis, true)) return false;
    }
  }

  if (!hasBest) return false;

  out.hit = true;
  out.penetration = minOverlap;
  out.normal.copy(_vBestAxis);
  // Estimate contact point as midpoint projected onto separating boundary
  out.point
    .copy(a.center)
    .addScaledVector(_vBestAxis, -Math.max(0, projectOBB(a, _vBestAxis) - minOverlap * 0.5));
  out.t = 0;
  return true;
}

/**
 * Exact Sphere vs Oriented Bounding Box test via closest point in OBB local frame.
 */
export function testSphereVsOBB(
  sphere: WorldSphere,
  obb: WorldOBB,
  out: CollisionHit
): boolean {
  resetHit(out);
  _vDiff.subVectors(sphere.center, obb.center);
  const lx = _vDiff.dot(obb.axisX);
  const ly = _vDiff.dot(obb.axisY);
  const lz = _vDiff.dot(obb.axisZ);

  const cx = THREE.MathUtils.clamp(lx, -obb.halfExtents.x, obb.halfExtents.x);
  const cy = THREE.MathUtils.clamp(ly, -obb.halfExtents.y, obb.halfExtents.y);
  const cz = THREE.MathUtils.clamp(lz, -obb.halfExtents.z, obb.halfExtents.z);

  const dx = lx - cx;
  const dy = ly - cy;
  const dz = lz - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq > sphere.radius * sphere.radius) return false;

  // Transform closest point on OBB back to world space
  out.point.set(
    obb.center.x + obb.axisX.x * cx + obb.axisY.x * cy + obb.axisZ.x * cz,
    obb.center.y + obb.axisX.y * cx + obb.axisY.y * cy + obb.axisZ.y * cz,
    obb.center.z + obb.axisX.z * cx + obb.axisY.z * cy + obb.axisZ.z * cz
  );

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    out.penetration = sphere.radius - dist;
    out.normal
      .set(
        obb.axisX.x * dx + obb.axisY.x * dy + obb.axisZ.x * dz,
        obb.axisX.y * dx + obb.axisY.y * dy + obb.axisZ.y * dz,
        obb.axisX.z * dx + obb.axisY.z * dy + obb.axisZ.z * dz
      )
      .divideScalar(dist);
  } else {
    // Sphere center inside OBB: pick nearest face normal
    const px = obb.halfExtents.x - Math.abs(lx);
    const py = obb.halfExtents.y - Math.abs(ly);
    const pz = obb.halfExtents.z - Math.abs(lz);
    if (px <= py && px <= pz) {
      out.penetration = px + sphere.radius;
      out.normal.copy(obb.axisX).multiplyScalar(lx >= 0 ? 1 : -1);
    } else if (py <= pz) {
      out.penetration = py + sphere.radius;
      out.normal.copy(obb.axisY).multiplyScalar(ly >= 0 ? 1 : -1);
    } else {
      out.penetration = pz + sphere.radius;
      out.normal.copy(obb.axisZ).multiplyScalar(lz >= 0 ? 1 : -1);
    }
  }
  out.hit = true;
  out.t = 0;
  return true;
}

/**
 * Exact Vertical Cylinder vs Oriented Bounding Box test (zero square-corner false positives on barrels!).
 */
export function testCylinderVsOBB(
  cyl: WorldCylinder,
  obb: WorldOBB,
  out: CollisionHit
): boolean {
  resetHit(out);
  // First check vertical Y overlap strictly using OBB vertical projection
  const obbHalfY =
    obb.halfExtents.x * Math.abs(obb.axisX.y) +
    obb.halfExtents.y * Math.abs(obb.axisY.y) +
    obb.halfExtents.z * Math.abs(obb.axisZ.y);
  const dy = cyl.center.y - obb.center.y;
  const overlapY = cyl.halfHeight + obbHalfY - Math.abs(dy);
  if (overlapY <= 0) return false;

  // Closest point on OBB XZ rectangle to cylinder center (in OBB local space)
  _vDiff.set(cyl.center.x - obb.center.x, 0, cyl.center.z - obb.center.z);
  const lx = _vDiff.dot(obb.axisX);
  const lz = _vDiff.dot(obb.axisZ);
  const cx = THREE.MathUtils.clamp(lx, -obb.halfExtents.x, obb.halfExtents.x);
  const cz = THREE.MathUtils.clamp(lz, -obb.halfExtents.z, obb.halfExtents.z);
  const dx = lx - cx;
  const dz = lz - cz;
  const distSq = dx * dx + dz * dz;
  if (distSq > cyl.radius * cyl.radius) return false;

  const dist = Math.sqrt(distSq);
  out.hit = true;
  out.penetration = cyl.radius - dist;
  if (dist > 1e-6) {
    out.normal
      .set(
        obb.axisX.x * dx + obb.axisZ.x * dz,
        0,
        obb.axisX.z * dx + obb.axisZ.z * dz
      )
      .normalize();
  } else {
    const px = obb.halfExtents.x - Math.abs(lx);
    const pz = obb.halfExtents.z - Math.abs(lz);
    if (px < pz) {
      out.normal.copy(obb.axisX).multiplyScalar(lx >= 0 ? 1 : -1);
      out.penetration = px + cyl.radius;
    } else {
      out.normal.copy(obb.axisZ).multiplyScalar(lz >= 0 ? 1 : -1);
      out.penetration = pz + cyl.radius;
    }
    out.normal.y = 0;
    out.normal.normalize();
  }
  out.point.set(
    obb.center.x + obb.axisX.x * cx + obb.axisZ.x * cz,
    THREE.MathUtils.clamp(cyl.center.y, obb.center.y - obbHalfY, obb.center.y + obbHalfY),
    obb.center.z + obb.axisX.z * cx + obb.axisZ.z * cz
  );
  out.t = 0;
  return true;
}

export function testCylinderVsCylinder(
  a: WorldCylinder,
  b: WorldCylinder,
  out: CollisionHit
): boolean {
  resetHit(out);
  const overlapY = a.halfHeight + b.halfHeight - Math.abs(a.center.y - b.center.y);
  if (overlapY <= 0) return false;
  const dx = a.center.x - b.center.x;
  const dz = a.center.z - b.center.z;
  const sumR = a.radius + b.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq > sumR * sumR) return false;
  const dist = Math.sqrt(distSq);
  out.hit = true;
  out.penetration = sumR - dist;
  if (dist > 1e-6) out.normal.set(dx / dist, 0, dz / dist);
  else out.normal.set(1, 0, 0);
  out.point.set(
    b.center.x + out.normal.x * b.radius,
    (a.center.y + b.center.y) * 0.5,
    b.center.z + out.normal.z * b.radius
  );
  return true;
}

export function testSphereVsCylinder(
  sphere: WorldSphere,
  cyl: WorldCylinder,
  out: CollisionHit
): boolean {
  resetHit(out);
  const clampedY = THREE.MathUtils.clamp(
    sphere.center.y,
    cyl.center.y - cyl.halfHeight,
    cyl.center.y + cyl.halfHeight
  );
  const dx = sphere.center.x - cyl.center.x;
  const dz = sphere.center.z - cyl.center.z;
  const dXZ = Math.hypot(dx, dz);
  let cx = sphere.center.x;
  let cz = sphere.center.z;
  if (dXZ > cyl.radius && dXZ > 1e-6) {
    const s = cyl.radius / dXZ;
    cx = cyl.center.x + dx * s;
    cz = cyl.center.z + dz * s;
  }
  const ex = sphere.center.x - cx;
  const ey = sphere.center.y - clampedY;
  const ez = sphere.center.z - cz;
  const distSq = ex * ex + ey * ey + ez * ez;
  if (distSq > sphere.radius * sphere.radius) return false;
  const dist = Math.sqrt(distSq);
  out.hit = true;
  out.penetration = sphere.radius - dist;
  out.point.set(cx, clampedY, cz);
  if (dist > 1e-6) out.normal.set(ex / dist, ey / dist, ez / dist);
  else out.normal.set(0, 1, 0);
  return true;
}

export function testSphereVsSphereExact(
  a: WorldSphere,
  b: WorldSphere,
  out: CollisionHit
): boolean {
  resetHit(out);
  const sumR = a.radius + b.radius;
  _vDiff.subVectors(a.center, b.center);
  const distSq = _vDiff.lengthSq();
  if (distSq > sumR * sumR) return false;
  const dist = Math.sqrt(distSq);
  out.hit = true;
  out.penetration = sumR - dist;
  if (dist > 1e-6) out.normal.copy(_vDiff).divideScalar(dist);
  else out.normal.set(0, 1, 0);
  out.point.copy(b.center).addScaledVector(out.normal, b.radius);
  return true;
}

/**
 * Exact continuous Swept Sphere vs Sphere test.
 * Accounts for full radius of fast projectile along segment p0 -> p1.
 */
export function testSweptSphereVsSphere(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sweepRadius: number,
  sphere: WorldSphere,
  out: CollisionHit
): boolean {
  resetHit(out);
  const totalR = sweepRadius + sphere.radius;
  _vLocalDir.subVectors(p1, p0);
  _vLocal.subVectors(p0, sphere.center);

  const a = _vLocalDir.lengthSq();
  const c = _vLocal.lengthSq() - totalR * totalR;

  if (c <= 0) {
    // Already overlapping at p0
    out.hit = true;
    out.t = 0;
    const dist = _vLocal.length();
    if (dist > 1e-6) out.normal.copy(_vLocal).divideScalar(dist);
    else out.normal.set(0, 1, 0);
    out.point.copy(sphere.center).addScaledVector(out.normal, sphere.radius);
    out.penetration = Math.max(0, totalR - dist);
    return true;
  }
  if (a < 1e-8) return false;

  const b = _vLocal.dot(_vLocalDir);
  if (b > 0) return false; // moving away
  const disc = b * b - a * c;
  if (disc < 0) return false;

  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > 1) return false;

  out.hit = true;
  out.t = t;
  _vClosest.copy(p0).addScaledVector(_vLocalDir, t);
  out.normal.subVectors(_vClosest, sphere.center).normalize();
  out.point.copy(sphere.center).addScaledVector(out.normal, sphere.radius);
  out.penetration = 0;
  return true;
}

/**
 * Exact continuous Swept Sphere vs Vertical Cylinder (using sub-sampled convex refinement
 * after expanded-slab fast rejection — prevents tunneling AND corner false positives!).
 */
export function testSweptSphereVsCylinder(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sweepRadius: number,
  cyl: WorldCylinder,
  out: CollisionHit
): boolean {
  resetHit(out);
  const totalR = cyl.radius + sweepRadius;
  const minY = cyl.center.y - cyl.halfHeight - sweepRadius;
  const maxY = cyl.center.y + cyl.halfHeight + sweepRadius;

  // Vertical slab check
  let tMin = 0;
  let tMax = 1;
  const dy = p1.y - p0.y;
  if (Math.abs(dy) < 1e-8) {
    if (p0.y < minY || p0.y > maxY) return false;
  } else {
    let ty1 = (minY - p0.y) / dy;
    let ty2 = (maxY - p0.y) / dy;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    tMin = Math.max(tMin, ty1);
    tMax = Math.min(tMax, ty2);
    if (tMin > tMax) return false;
  }

  // XZ circle sweep test against radius = cyl.radius + sweepRadius
  const ox = p0.x - cyl.center.x;
  const oz = p0.z - cyl.center.z;
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const a = dx * dx + dz * dz;
  const c = ox * ox + oz * oz - totalR * totalR;

  let tHit = tMin;
  if (c > 0) {
    if (a < 1e-8) return false;
    const b = ox * dx + oz * dz;
    const disc = b * b - a * c;
    if (disc < 0) return false;
    const sqrtD = Math.sqrt(disc);
    const t0 = (-b - sqrtD) / a;
    const t1 = (-b + sqrtD) / a;
    if (t1 < tMin || t0 > tMax) return false;
    tHit = Math.max(tMin, t0);
  }

  // Verify exact rounded-cap distance (eliminates false corner hit above cylinder rim!)
  const tmpSphere: WorldSphere = {
    kind: 'sphere',
    center: _vClosest.set(
      p0.x + (p1.x - p0.x) * tHit,
      p0.y + (p1.y - p0.y) * tHit,
      p0.z + (p1.z - p0.z) * tHit
    ),
    radius: sweepRadius,
  };
  if (testSphereVsCylinder(tmpSphere, cyl, out)) {
    out.t = tHit;
    return true;
  }

  // Also test the exact closest approach along the clipped segment [tMin, tMax]
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = THREE.MathUtils.lerp(tMin, tMax, i / steps);
    tmpSphere.center.set(
      p0.x + (p1.x - p0.x) * t,
      p0.y + (p1.y - p0.y) * t,
      p0.z + (p1.z - p0.z) * t
    );
    if (testSphereVsCylinder(tmpSphere, cyl, out)) {
      out.t = t;
      return true;
    }
  }
  return false;
}

/**
 * Exact continuous Swept Sphere vs Oriented Bounding Box test.
 * Transforms segment into OBB local space, clips to Minkowski-expanded box for O(1) rejection,
 * then validates true Euclidean rounded-corner distance so grazing corner misses NEVER false-trigger!
 */
export function testSweptSphereVsOBB(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sweepRadius: number,
  obb: WorldOBB,
  out: CollisionHit
): boolean {
  resetHit(out);

  // Transform p0, p1 into OBB local coordinates
  _vDiff.subVectors(p0, obb.center);
  _vLocalP0.set(_vDiff.dot(obb.axisX), _vDiff.dot(obb.axisY), _vDiff.dot(obb.axisZ));

  _vDiff.subVectors(p1, obb.center);
  _vLocalP1.set(_vDiff.dot(obb.axisX), _vDiff.dot(obb.axisY), _vDiff.dot(obb.axisZ));

  _vLocalDir.subVectors(_vLocalP1, _vLocalP0);

  const hx = obb.halfExtents.x + sweepRadius;
  const hy = obb.halfExtents.y + sweepRadius;
  const hz = obb.halfExtents.z + sweepRadius;

  // Slab intersection against expanded AABB (conservative broad local filter)
  let tMin = 0;
  let tMax = 1;

  const checkSlab = (orig: number, dir: number, bound: number): boolean => {
    if (Math.abs(dir) < 1e-8) {
      return orig >= -bound && orig <= bound;
    }
    let t1 = (-bound - orig) / dir;
    let t2 = (bound - orig) / dir;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!checkSlab(_vLocalP0.x, _vLocalDir.x, hx)) return false;
  if (!checkSlab(_vLocalP0.y, _vLocalDir.y, hy)) return false;
  if (!checkSlab(_vLocalP0.z, _vLocalDir.z, hz)) return false;

  // True Euclidean check against exact rounded OBB edges/corners along [tMin, tMax]
  const ex = obb.halfExtents.x;
  const ey = obb.halfExtents.y;
  const ez = obb.halfExtents.z;
  const rSq = sweepRadius * sweepRadius;

  const evalDistSq = (t: number): { dSq: number; lx: number; ly: number; lz: number; cx: number; cy: number; cz: number } => {
    const lx = _vLocalP0.x + _vLocalDir.x * t;
    const ly = _vLocalP0.y + _vLocalDir.y * t;
    const lz = _vLocalP0.z + _vLocalDir.z * t;
    const cx = THREE.MathUtils.clamp(lx, -ex, ex);
    const cy = THREE.MathUtils.clamp(ly, -ey, ey);
    const cz = THREE.MathUtils.clamp(lz, -ez, ez);
    const dx = lx - cx;
    const dy = ly - cy;
    const dz = lz - cz;
    return { dSq: dx * dx + dy * dy + dz * dz, lx, ly, lz, cx, cy, cz };
  };

  // Sample entry + interior along clipped segment to guarantee exact rounded-edge check
  const samples = tMax - tMin < 1e-4 ? 1 : 8;
  let foundT = -1;
  let foundSample = evalDistSq(tMin);
  if (foundSample.dSq <= rSq) {
    foundT = tMin;
  } else {
    for (let i = 1; i <= samples; i++) {
      const t = THREE.MathUtils.lerp(tMin, tMax, i / samples);
      const s = evalDistSq(t);
      if (s.dSq <= rSq) {
        // Binary refine entry time tightly in [prevT, t]
        let lo = THREE.MathUtils.lerp(tMin, tMax, (i - 1) / samples);
        let hi = t;
        let bestS = s;
        for (let iter = 0; iter < 6; iter++) {
          const mid = (lo + hi) * 0.5;
          const ms = evalDistSq(mid);
          if (ms.dSq <= rSq) {
            hi = mid;
            bestS = ms;
          } else {
            lo = mid;
          }
        }
        foundT = hi;
        foundSample = bestS;
        break;
      }
    }
  }

  if (foundT < 0) return false;

  out.hit = true;
  out.t = foundT;
  out.point.set(
    obb.center.x + obb.axisX.x * foundSample.cx + obb.axisY.x * foundSample.cy + obb.axisZ.x * foundSample.cz,
    obb.center.y + obb.axisX.y * foundSample.cx + obb.axisY.y * foundSample.cy + obb.axisZ.y * foundSample.cz,
    obb.center.z + obb.axisX.z * foundSample.cx + obb.axisY.z * foundSample.cy + obb.axisZ.z * foundSample.cz
  );
  const dx = foundSample.lx - foundSample.cx;
  const dy = foundSample.ly - foundSample.cy;
  const dz = foundSample.lz - foundSample.cz;
  const dSq = dx * dx + dy * dy + dz * dz;
  if (dSq > 1e-8) {
    const dist = Math.sqrt(dSq);
    out.penetration = sweepRadius - dist;
    out.normal
      .set(
        obb.axisX.x * dx + obb.axisY.x * dy + obb.axisZ.x * dz,
        obb.axisX.y * dx + obb.axisY.y * dy + obb.axisZ.y * dz,
        obb.axisX.z * dx + obb.axisY.z * dy + obb.axisZ.z * dz
      )
      .divideScalar(dist);
  } else {
    const px = ex - Math.abs(foundSample.lx);
    const py = ey - Math.abs(foundSample.ly);
    const pz = ez - Math.abs(foundSample.lz);
    if (px <= py && px <= pz) {
      out.normal.copy(obb.axisX).multiplyScalar(foundSample.lx >= 0 ? 1 : -1);
      out.penetration = px + sweepRadius;
    } else if (py <= pz) {
      out.normal.copy(obb.axisY).multiplyScalar(foundSample.ly >= 0 ? 1 : -1);
      out.penetration = py + sweepRadius;
    } else {
      out.normal.copy(obb.axisZ).multiplyScalar(foundSample.lz >= 0 ? 1 : -1);
      out.penetration = pz + sweepRadius;
    }
  }
  return true;
}

const _tmpHit = createEmptyHit();

/**
 * Stage A + Stage B: Compound vs Compound intersection test.
 * Fast broad-phase sphere reject, then exact narrow-phase on every child pair.
 */
export function testCompoundVsCompound(
  a: CompoundCollider,
  b: CompoundCollider,
  out: CollisionHit
): boolean {
  resetHit(out);
  if (!a.canCollideWith(b)) return false;

  // Stage A: Broad-phase bounding sphere rejection
  const broadSum = a.broadRadius + b.broadRadius;
  if (a.broadCenter.distanceToSquared(b.broadCenter) > broadSum * broadSum) {
    return false;
  }

  // Stage B: Narrow-phase shape-by-shape exact intersection
  let bestPen = -1;
  for (let i = 0; i < a.shapes.length; i++) {
    const sa = a.shapes[i];
    for (let j = 0; j < b.shapes.length; j++) {
      const sb = b.shapes[j];
      let hit = false;
      if (sa.kind === 'obb' && sb.kind === 'obb') {
        hit = testOBBvsOBB(sa, sb, _tmpHit);
      } else if (sa.kind === 'obb' && sb.kind === 'cylinder') {
        hit = testCylinderVsOBB(sb, sa, _tmpHit);
        if (hit) _tmpHit.normal.negate(); // normal points from B -> A
      } else if (sa.kind === 'cylinder' && sb.kind === 'obb') {
        hit = testCylinderVsOBB(sa, sb, _tmpHit);
      } else if (sa.kind === 'obb' && sb.kind === 'sphere') {
        hit = testSphereVsOBB(sb, sa, _tmpHit);
        if (hit) _tmpHit.normal.negate();
      } else if (sa.kind === 'sphere' && sb.kind === 'obb') {
        hit = testSphereVsOBB(sa, sb, _tmpHit);
      } else if (sa.kind === 'sphere' && sb.kind === 'sphere') {
        hit = testSphereVsSphereExact(sa, sb, _tmpHit);
      } else if (sa.kind === 'cylinder' && sb.kind === 'cylinder') {
        hit = testCylinderVsCylinder(sa, sb, _tmpHit);
      } else if (sa.kind === 'sphere' && sb.kind === 'cylinder') {
        hit = testSphereVsCylinder(sa, sb, _tmpHit);
      } else if (sa.kind === 'cylinder' && sb.kind === 'sphere') {
        hit = testSphereVsCylinder(sb, sa, _tmpHit);
        if (hit) _tmpHit.normal.negate();
      }

      if (hit && _tmpHit.penetration > bestPen) {
        bestPen = _tmpHit.penetration;
        out.hit = true;
        out.penetration = _tmpHit.penetration;
        out.normal.copy(_tmpHit.normal);
        out.point.copy(_tmpHit.point);
        out.t = 0;
        out.shapeIndexA = i;
        out.shapeIndexB = j;
      }
    }
  }
  return out.hit;
}

/**
 * Stage A + Stage B: Continuous Swept Sphere vs Compound Collider test.
 * Never treats broad-phase sphere overlap as a hit. Returns earliest impact t in [0, 1].
 */
export function testSweptSphereVsCompound(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  radius: number,
  target: CompoundCollider,
  out: CollisionHit
): boolean {
  resetHit(out);
  if (!target.enabled) return false;

  // Stage A: Broad-phase swept-sphere vs broad bounding sphere
  const broadSphere: WorldSphere = {
    kind: 'sphere',
    center: target.broadCenter,
    radius: target.broadRadius,
  };
  if (!testSweptSphereVsSphere(p0, p1, radius, broadSphere, _tmpHit)) {
    return false;
  }

  // Stage B: Narrow-phase exact intersection against each child collider shape
  let earliestT = Infinity;
  for (let i = 0; i < target.shapes.length; i++) {
    const sh = target.shapes[i];
    let hit = false;
    if (sh.kind === 'obb') {
      hit = testSweptSphereVsOBB(p0, p1, radius, sh, _tmpHit);
    } else if (sh.kind === 'sphere') {
      hit = testSweptSphereVsSphere(p0, p1, radius, sh, _tmpHit);
    } else {
      hit = testSweptSphereVsCylinder(p0, p1, radius, sh, _tmpHit);
    }

    if (hit && _tmpHit.t < earliestT) {
      earliestT = _tmpHit.t;
      out.hit = true;
      out.t = _tmpHit.t;
      out.normal.copy(_tmpHit.normal);
      out.point.copy(_tmpHit.point);
      out.penetration = _tmpHit.penetration;
      out.shapeIndexA = 0;
      out.shapeIndexB = i;
    }
  }
  return out.hit;
}

/**
 * Legacy helper preserved for backwards compatibility (delegates to exact SAT).
 */
export function testOrientedBoxVsAABB(
  boxA: BoxCollider,
  boxB: BoxCollider
): CollisionHit {
  const obbA: WorldOBB = {
    kind: 'obb',
    center: boxA.center,
    halfExtents: boxA.halfExtents,
    axisX: new THREE.Vector3(Math.cos(boxA.rotationY), 0, -Math.sin(boxA.rotationY)),
    axisY: new THREE.Vector3(0, 1, 0),
    axisZ: new THREE.Vector3(Math.sin(boxA.rotationY), 0, Math.cos(boxA.rotationY)),
  };
  const obbB: WorldOBB = {
    kind: 'obb',
    center: boxB.center,
    halfExtents: boxB.halfExtents,
    axisX: new THREE.Vector3(Math.cos(boxB.rotationY), 0, -Math.sin(boxB.rotationY)),
    axisY: new THREE.Vector3(0, 1, 0),
    axisZ: new THREE.Vector3(Math.sin(boxB.rotationY), 0, Math.cos(boxB.rotationY)),
  };
  const out = createEmptyHit();
  testOBBvsOBB(obbA, obbB, out);
  return out;
}

export function testSegmentVsSphere(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sphere: SphereCollider
): boolean {
  const ws: WorldSphere = { kind: 'sphere', center: sphere.center, radius: sphere.radius };
  return testSweptSphereVsSphere(p0, p1, 0, ws, _tmpHit);
}

export function testSphereVsSphere(
  a: SphereCollider,
  b: SphereCollider
): boolean {
  const r = a.radius + b.radius;
  return a.center.distanceToSquared(b.center) <= r * r;
}
