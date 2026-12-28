import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CarModelRig {
  root: THREE.Group;
  chassis: THREE.Group;
  steerFL: THREE.Group;
  steerFR: THREE.Group;
  wheelFL: THREE.Group;
  wheelFR: THREE.Group;
  wheelRL: THREE.Group;
  wheelRR: THREE.Group;
  gunLeft: THREE.Group;
  gunRight: THREE.Group;
  muzzleLeft: THREE.Object3D;
  muzzleRight: THREE.Object3D;
  exhaustLeft: THREE.Object3D;
  exhaustRight: THREE.Object3D;
  flameLeft: THREE.Group;
  flameRight: THREE.Group;
  spoiler: THREE.Group;
}

export interface CarTextureSet {
  carbonMap?: THREE.Texture;
  carbonNormal?: THREE.Texture;
  carbonRoughness?: THREE.Texture;
  flakeNormal?: THREE.Texture;
  clearcoatRoughness?: THREE.Texture;
  tireMap?: THREE.Texture;
  tireRoughness?: THREE.Texture;
  tireNormal?: THREE.Texture;
  grilleMap?: THREE.Texture;
  grilleNormal?: THREE.Texture;
  brakeDiscMap?: THREE.Texture;
  brakeDiscNormal?: THREE.Texture;
  titaniumHeatMap?: THREE.Texture;
  badgeMap?: THREE.Texture;
  taillightLensMap?: THREE.Texture;
}

// =============================================================================
// Class-A Parametric Surface-Patch & Axis-Safe Extrusion Helpers
// Coordinate system: +X right, +Y up, -Z forward, +Z rear
// =============================================================================

type Vec3 = [number, number, number];

function v3(p: Vec3): THREE.Vector3 {
  return new THREE.Vector3(p[0], p[1], p[2]);
}

function applyBoxMetricUVs(geo: THREE.BufferGeometry, uvScale = 2.6): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));
    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x * uvScale;
      v = z * uvScale;
    } else if (nx >= ny && nx >= nz) {
      u = z * uvScale;
      v = y * uvScale;
    } else {
      u = x * uvScale;
      v = y * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function ensureWindingOutward(
  positions: number[],
  indices: number[],
  outwardHint: Vec3
): void {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3;
    const ib = indices[t + 1] * 3;
    const ic = indices[t + 2] * 3;
    const ux = positions[ib] - positions[ia];
    const uy = positions[ib + 1] - positions[ia + 1];
    const uz = positions[ib + 2] - positions[ia + 2];
    const vx = positions[ic] - positions[ia];
    const vy = positions[ic + 1] - positions[ia + 1];
    const vz = positions[ic + 2] - positions[ia + 2];
    sx += uy * vz - uz * vy;
    sy += uz * vx - ux * vz;
    sz += ux * vy - uy * vx;
  }
  const dot = sx * outwardHint[0] + sy * outwardHint[1] + sz * outwardHint[2];
  if (dot < 0) {
    for (let t = 0; t < indices.length; t += 3) {
      const tmp = indices[t + 1];
      indices[t + 1] = indices[t + 2];
      indices[t + 2] = tmp;
    }
  }
}

function finalizePatch(
  positions: number[],
  indices: number[],
  creaseAngleDeg = 40,
  uvScale = 2.5,
  uvsOverride?: number[],
  outwardHint?: Vec3
): THREE.BufferGeometry {
  if (outwardHint) {
    ensureWindingOutward(positions, indices, outwardHint);
  }
  let geo: THREE.BufferGeometry = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  if (uvsOverride && uvsOverride.length === (positions.length / 3) * 2) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvsOverride, 2));
    geo = mergeVertices(geo, 1e-4);
  } else {
    geo = mergeVertices(geo, 1e-4);
    applyBoxMetricUVs(geo, uvScale);
  }
  if (creaseAngleDeg > 0) {
    geo = toCreasedNormals(geo, THREE.MathUtils.degToRad(creaseAngleDeg));
  } else {
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Smooth CatmullRom bicubic loft surface with MANDATORY outwardHint check so
 * NO body panel can ever be accidentally backface-culled!
 */
function createLoftSurface(
  sections: Vec3[][],
  numU: number,
  numV: number,
  opts: {
    outwardHint?: Vec3;
    closedV?: boolean;
    creaseDeg?: number;
    uvScale?: number;
  } = {}
): THREE.BufferGeometry {
  const {
    outwardHint,
    closedV = false,
    creaseDeg = 38,
    uvScale = 1.6,
  } = opts;

  const resampled: THREE.Vector3[][] = sections.map((sec) => {
    const curve = new THREE.CatmullRomCurve3(sec.map(v3), closedV, 'centripetal', 0.5);
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= numV; j++) {
      pts.push(curve.getPoint(closedV ? (j % numV) / numV : j / numV));
    }
    return pts;
  });

  const grid: THREE.Vector3[][] = Array.from({ length: numU + 1 }, () => []);
  for (let j = 0; j <= numV; j++) {
    const colPts = resampled.map((row) => row[j]);
    const uCurve = new THREE.CatmullRomCurve3(colPts, false, 'centripetal', 0.5);
    for (let i = 0; i <= numU; i++) {
      grid[i].push(uCurve.getPoint(i / numU));
    }
  }

  const positions: number[] = [];
  const indices: number[] = [];
  const stride = numV + 1;

  for (let i = 0; i <= numU; i++) {
    for (let j = 0; j <= numV; j++) {
      const p = grid[i][j];
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let i = 0; i < numU; i++) {
    for (let j = 0; j < numV; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  return finalizePatch(positions, indices, creaseDeg, uvScale, undefined, outwardHint);
}

/**
 * Mirrors a +X BufferGeometry to -X with flipped triangle winding so both
 * sides keep guaranteed outward normals!
 */
function mirrorGeometryX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = src.clone();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
  }
  pos.needsUpdate = true;

  if (geo.attributes.normal) {
    const nrm = geo.attributes.normal;
    for (let i = 0; i < nrm.count; i++) {
      nrm.setX(i, -nrm.getX(i));
    }
    nrm.needsUpdate = true;
  }

  const idx = geo.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
  } else {
    const swapAttr = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      const itemSize = attr.itemSize;
      for (let i = 0; i < attr.count; i += 3) {
        for (let k = 0; k < itemSize; k++) {
          const v1 = attr.array[(i + 1) * itemSize + k];
          const v2 = attr.array[(i + 2) * itemSize + k];
          (attr.array as Float32Array)[(i + 1) * itemSize + k] = v2;
          (attr.array as Float32Array)[(i + 2) * itemSize + k] = v1;
        }
      }
      attr.needsUpdate = true;
    };
    swapAttr(geo.attributes.position);
    if (geo.attributes.normal) swapAttr(geo.attributes.normal);
    if (geo.attributes.uv) swapAttr(geo.attributes.uv);
  }
  return geo;
}

function addSymMesh(
  parent: THREE.Object3D,
  rightGeo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow = false,
  receiveShadow = false
): [THREE.Mesh, THREE.Mesh] {
  const mR = new THREE.Mesh(rightGeo, mat);
  mR.castShadow = castShadow;
  mR.receiveShadow = receiveShadow;
  parent.add(mR);

  const mL = new THREE.Mesh(mirrorGeometryX(rightGeo), mat);
  mL.castShadow = castShadow;
  mL.receiveShadow = receiveShadow;
  parent.add(mL);
  return [mL, mR];
}

/**
 * Axis-safe extrusion lying directly in the HORIZONTAL XZ plane (y = center).
 * Coordinates passed as [x, z] directly in car space — zero rotation ambiguity!
 */
function createExtrudedXZ(
  ptsXZ: [number, number][],
  thicknessY: number,
  bevel = 0.008,
  uvScale = 2.6
): THREE.BufferGeometry {
  // Note: ExtrudeGeometry extrudes in +Z from 2D (sx, sy).
  // Rotating X by +PI/2 maps: (sx, sy, sz) -> (sx, -sz, sy)!
  // So sx = x, sy = z gives exact world (x, y, z) coordinates!
  const shape = new THREE.Shape();
  shape.moveTo(ptsXZ[0][0], ptsXZ[0][1]);
  for (let i = 1; i < ptsXZ.length; i++) shape.lineTo(ptsXZ[i][0], ptsXZ[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thicknessY),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -thicknessY * 0.5);
  geo.rotateX(Math.PI / 2);
  applyBoxMetricUVs(geo, uvScale);
  return geo;
}

/**
 * Axis-safe extrusion lying directly in the VERTICAL YZ plane (x = center).
 * Coordinates passed as [z, y] directly in car space — zero rotation ambiguity!
 */
function createExtrudedYZ(
  ptsZY: [number, number][],
  thicknessX: number,
  bevel = 0.006,
  uvScale = 2.6
): THREE.BufferGeometry {
  // Rotating Y by -PI/2 maps: (sx, sy, sz) -> (-sz, sy, sx)!
  // So sx = z, sy = y gives exact world (x, y, z) coordinates!
  const shape = new THREE.Shape();
  shape.moveTo(ptsZY[0][0], ptsZY[0][1]);
  for (let i = 1; i < ptsZY.length; i++) shape.lineTo(ptsZY[i][0], ptsZY[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thicknessX),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -thicknessX * 0.5);
  geo.rotateY(-Math.PI / 2);
  applyBoxMetricUVs(geo, uvScale);
  return geo;
}

/**
 * Axis-safe extrusion lying directly in the VERTICAL XY plane (z = center).
 * Coordinates passed as [x, y] directly in car space.
 */
function createExtrudedXY(
  ptsXY: [number, number][],
  thicknessZ: number,
  bevel = 0.006,
  uvScale = 2.6
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(ptsXY[0][0], ptsXY[0][1]);
  for (let i = 1; i < ptsXY.length; i++) shape.lineTo(ptsXY[i][0], ptsXY[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thicknessZ),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -thicknessZ * 0.5);
  applyBoxMetricUVs(geo, uvScale);
  return geo;
}

/**
 * Builds a razor-sharp swept 3D beam segment (for Y-LED DRL blades, A-pillars, intake trim).
 */
function createSweptBar(
  points: Vec3[],
  rx: number,
  ry: number,
  segs = 18,
  radial = 8,
  uvScale = 3.0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(v3), false, 'centripetal', 0.5);
  const geo = new THREE.TubeGeometry(curve, segs, 1.0, radial, false);
  const pos = geo.attributes.position;
  const ring = radial + 1;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    for (let j = 0; j < ring; j++) {
      const idx = i * ring + j;
      const dx = pos.getX(idx) - c.x;
      const dy = pos.getY(idx) - c.y;
      const dz = pos.getZ(idx) - c.z;
      pos.setXYZ(idx, c.x + dx * rx, c.y + dy * ry, c.z + dz * rx);
    }
  }
  pos.needsUpdate = true;
  applyBoxMetricUVs(geo, uvScale);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a crisp chamfered spoke beam directly between exact 3D points p0 -> p1.
 * Used for concave split-5 Y-spoke alloy wheels — zero Euler errors, never overshoots rim!
 */
function createBeamBetween(
  p0: Vec3,
  p1: Vec3,
  widthTangent: number,
  thicknessAxial: number
): THREE.BufferGeometry {
  const a = v3(p0);
  const b = v3(p1);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);

  const geo = new RoundedBoxGeometry(thicknessAxial, widthTangent, len, 1, 0.003);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    dir.clone().normalize()
  );
  geo.applyQuaternion(q);
  geo.translate(mid.x, mid.y, mid.z);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Polar-mapped wheel arch fender + bevel lip flange + deep dark inner wheel-well liner.
 */
function createPolarFenderAndWell(params: {
  cx: number;
  cy: number;
  cz: number;
  archRx: number;
  archRy: number;
  outerLipX: number;
  archLipDepth: number;
  angStartDeg: number;
  angEndDeg: number;
  outerCurveFn: (t: number, angleRad: number) => Vec3;
  crestCurveFn: (t: number, angleRad: number) => Vec3;
  wellInnerX: number;
}): {
  fenderGeo: THREE.BufferGeometry;
  lipGeo: THREE.BufferGeometry;
  wellGeo: THREE.BufferGeometry;
} {
  const {
    cy,
    cz,
    archRx,
    archRy,
    outerLipX,
    archLipDepth,
    angStartDeg,
    angEndDeg,
    outerCurveFn,
    crestCurveFn,
    wellInnerX,
  } = params;

  const segs = 32;
  const fPos: number[] = [];
  const fIdx: number[] = [];
  const lipPos: number[] = [];
  const lipIdx: number[] = [];
  const wPos: number[] = [];
  const wIdx: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const deg = THREE.MathUtils.lerp(angStartDeg, angEndDeg, t);
    const a = THREE.MathUtils.degToRad(deg);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);

    const crownSwell = Math.pow(Math.max(0, sinA), 0.75) * 0.018;
    const az = cz - cosA * archRx;
    const ay = cy + sinA * archRy;
    const ax = outerLipX + crownSwell;

    const pArch: Vec3 = [ax, ay, az];
    const pBevel: Vec3 = [
      ax + 0.012 * Math.max(0, sinA) + 0.008,
      ay + sinA * 0.036,
      az - cosA * 0.030,
    ];
    const pCrest = crestCurveFn(t, a);
    const pInner = outerCurveFn(t, a);

    fPos.push(...pArch, ...pBevel, ...pCrest, ...pInner);

    lipPos.push(
      ax, ay, az,
      ax - archLipDepth, ay - sinA * 0.008, az + cosA * 0.008
    );

    wPos.push(
      ax - archLipDepth * 0.85, ay - sinA * 0.006, az + cosA * 0.006,
      wellInnerX, ay - sinA * 0.01, az + cosA * 0.01
    );
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j;
      const b = (i + 1) * 4 + j;
      const c = (i + 1) * 4 + (j + 1);
      const d = i * 4 + (j + 1);
      fIdx.push(a, d, b, b, d, c);
    }

    const la = i * 2;
    const lb = (i + 1) * 2;
    const lc = (i + 1) * 2 + 1;
    const ld = i * 2 + 1;
    lipIdx.push(la, lb, ld, lb, lc, ld);
    wIdx.push(la, lb, ld, lb, lc, ld);
  }

  return {
    fenderGeo: finalizePatch(fPos, fIdx, 40, 2.0, undefined, [1, 0.35, 0]),
    lipGeo: finalizePatch(lipPos, lipIdx, 48, 2.5),
    wellGeo: finalizePatch(wPos, wIdx, 50, 2.5),
  };
}

function createHexExhaustBarrel(
  outerR: number,
  innerR: number,
  length: number
): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * outerR * 1.12;
    const y = Math.sin(a) * outerR * 0.90;
    if (i === 0) outer.moveTo(x, y);
    else outer.lineTo(x, y);
  }
  outer.closePath();

  const hole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * innerR * 1.12;
    const y = Math.sin(a) * innerR * 0.90;
    if (i === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -length * 0.5);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = THREE.MathUtils.clamp((z + length * 0.5) / length, 0, 1);
    uvs[i * 2 + 1] = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createBrakeCaliperGeometry(
  rotorOuterR: number,
  width: number,
  arcSpanRad: number
): THREE.BufferGeometry {
  const innerR = rotorOuterR * 0.72;
  const outerR = rotorOuterR * 1.12;
  const shape = new THREE.Shape();
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(-arcSpanRad * 0.5, arcSpanRad * 0.5, i / steps);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(-arcSpanRad * 0.5, arcSpanRad * 0.5, i / steps);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.010,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSportTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rimR = radius * 0.695;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.99, -hw * 0.87),
    new THREE.Vector2(rimR * 1.07, -hw * 0.94),
    new THREE.Vector2(radius * 0.83, -hw * 0.99),
    new THREE.Vector2(radius * 0.93, -hw * 0.96),
    new THREE.Vector2(radius * 0.985, -hw * 0.84),
    new THREE.Vector2(radius, -hw * 0.62),
    new THREE.Vector2(radius * 1.002, 0),
    new THREE.Vector2(radius, hw * 0.62),
    new THREE.Vector2(radius * 0.985, hw * 0.84),
    new THREE.Vector2(radius * 0.93, hw * 0.96),
    new THREE.Vector2(radius * 0.83, hw * 0.99),
    new THREE.Vector2(rimR * 1.07, hw * 0.94),
    new THREE.Vector2(rimR * 0.99, hw * 0.87),
  ];
  const geo = new THREE.LatheGeometry(pts, 56);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRimBarrelGeometry(rimR: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.455;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.84, -hw),
    new THREE.Vector2(rimR * 0.99, -hw),
    new THREE.Vector2(rimR * 1.01, -hw * 0.94),
    new THREE.Vector2(rimR * 0.96, -hw * 0.86),
    new THREE.Vector2(rimR * 0.90, 0),
    new THREE.Vector2(rimR * 0.96, hw * 0.86),
    new THREE.Vector2(rimR * 1.01, hw * 0.94),
    new THREE.Vector2(rimR * 0.99, hw),
    new THREE.Vector2(rimR * 0.84, hw),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createWingAirfoilGeometry(span: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0.012);
  shape.bezierCurveTo(-0.07, 0.048, 0.07, 0.042, 0.20, 0.046);
  shape.lineTo(0.20, 0.028);
  shape.bezierCurveTo(0.07, 0.010, -0.07, -0.008, -0.18, -0.008);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: span,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.translate(0, 0, -span * 0.5);
  geo.rotateY(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nX = Math.abs(x) / (span * 0.5);
    pos.setZ(i, z + nX * nX * 0.055);
    pos.setY(i, pos.getY(i) + nX * nX * 0.014);
  }
  pos.needsUpdate = true;
  applyBoxMetricUVs(geo, 2.2);
  geo.computeVertexNormals();
  return geo;
}

// =============================================================================
// Main Builder — Velocity Strike Hypercar V3 (Watertight, Reference-Matched)
// =============================================================================

export function buildHypercarModel(tex: CarTextureSet = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'HypercarRoot';

  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  root.add(chassis);

  // --- Restrained, Production-Grade Automotive PBR Materials ---
  const paintMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarPaintBlue',
    color: new THREE.Color(0x0944c4), // deep metallic electric blue
    metalness: 0.68,
    roughness: 0.25,
    normalMap: tex.flakeNormal ?? null,
    normalScale: new THREE.Vector2(0.012, 0.012),
    clearcoat: 0.90,
    clearcoatRoughness: 0.135,
    clearcoatRoughnessMap: tex.clearcoatRoughness ?? null,
    ior: 1.50,
    reflectivity: 0.86,
    envMapIntensity: 0.78,
    iridescence: 0.02,
    iridescenceIOR: 1.38,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarCarbon',
    color: new THREE.Color(tex.carbonMap ? 0x525760 : 0x15181e), // subtle fine satin prepreg carbon
    map: tex.carbonMap ?? null,
    normalMap: tex.carbonNormal ?? null,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: tex.carbonRoughness ?? null,
    metalness: 0.14,
    roughness: 0.50,
    clearcoat: 0.35,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.38,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarGlossBlack',
    color: new THREE.Color(0x0a0d12),
    metalness: 0.18,
    roughness: 0.16,
    clearcoat: 0.78,
    clearcoatRoughness: 0.10,
    envMapIntensity: 0.75,
  });

  const matteWellMat = new THREE.MeshStandardMaterial({
    name: 'HypercarInnerWell',
    color: new THREE.Color(0x07080b),
    metalness: 0.03,
    roughness: 0.95,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarGlass',
    color: new THREE.Color(0x0b1624),
    metalness: 0.05,
    roughness: 0.06,
    clearcoat: 0.95,
    clearcoatRoughness: 0.045,
    transparent: true,
    opacity: 0.72,
    ior: 1.52,
    envMapIntensity: 1.05,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    name: 'HypercarGrille',
    color: new THREE.Color(tex.grilleMap ? 0xffffff : 0x0b0e13),
    map: tex.grilleMap ?? null,
    normalMap: tex.grilleNormal ?? null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    metalness: 0.52,
    roughness: 0.54,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    name: 'HypercarInterior',
    color: new THREE.Color(0x13161c),
    metalness: 0.05,
    roughness: 0.82,
  });

  const engineMetalMat = new THREE.MeshStandardMaterial({
    name: 'HypercarEngineMetal',
    color: new THREE.Color(0x8892a2),
    metalness: 0.90,
    roughness: 0.26,
  });

  const gunMetalMat = new THREE.MeshStandardMaterial({
    name: 'HypercarGunmetal',
    color: new THREE.Color(0x252a33),
    metalness: 0.84,
    roughness: 0.34,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    name: 'HypercarTitanium',
    color: new THREE.Color(0x5d6675),
    metalness: 0.86,
    roughness: 0.30,
  });

  const heatTitaniumMat = new THREE.MeshStandardMaterial({
    name: 'HypercarExhaustTitanium',
    color: new THREE.Color(0x525864), // restrained brushed dark titanium/stainless
    map: null,
    metalness: 0.78,
    roughness: 0.42,
  });

  const exhaustBoreMat = new THREE.MeshStandardMaterial({
    name: 'HypercarExhaustBore',
    color: new THREE.Color(0x06080c),
    emissive: new THREE.Color(0x0a3880),
    emissiveIntensity: 0.0,
    roughness: 0.72,
    metalness: 0.28,
  });

  const drlWhiteMat = new THREE.MeshStandardMaterial({
    name: 'HypercarDRLWhite',
    color: new THREE.Color(0xf6faff),
    emissive: new THREE.Color(0xdbefff),
    emissiveIntensity: 1.75,
    roughness: 0.12,
  });

  const amberMarkerMat = new THREE.MeshStandardMaterial({
    name: 'HypercarAmberMarker',
    color: new THREE.Color(0xe6881c),
    emissive: new THREE.Color(0xc96500),
    emissiveIntensity: 0.95,
    roughness: 0.20,
  });

  const tailLedMat = new THREE.MeshStandardMaterial({
    name: 'HypercarTailLED',
    color: new THREE.Color(tex.taillightLensMap ? 0xffffff : 0xd0101e),
    map: tex.taillightLensMap ?? null,
    emissive: new THREE.Color(0xc90c1a),
    emissiveMap: tex.taillightLensMap ?? null,
    emissiveIntensity: 1.75,
    roughness: 0.16,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    name: 'HypercarGoldCap',
    color: new THREE.Color(0xb89238),
    metalness: 0.88,
    roughness: 0.28,
  });

  const caliperRedMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarCaliperRed',
    color: new THREE.Color(0xb8141c),
    metalness: 0.20,
    roughness: 0.22,
    clearcoat: 0.82,
    clearcoatRoughness: 0.12,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    name: 'HypercarRimBlack',
    color: new THREE.Color(0x1a1e26),
    metalness: 0.84,
    roughness: 0.28,
  });

  const rimLipMat = new THREE.MeshStandardMaterial({
    name: 'HypercarRimMachined',
    color: new THREE.Color(0x3e4550),
    metalness: 0.86,
    roughness: 0.28,
  });

  const badgeMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarBadgeVS',
    color: new THREE.Color(0xffffff),
    map: tex.badgeMap ?? null,
    transparent: true,
    alphaTest: 0.2,
    metalness: 0.68,
    roughness: 0.22,
    clearcoat: 0.9,
  });

  // ===========================================================================
  // 1. Solid Recessed Inner Core & Wheel-Well Backing Tub (Never Shows Through!)
  // ===========================================================================
  const floorpan = new THREE.Mesh(
    new RoundedBoxGeometry(1.56, 0.10, 4.10, 2, 0.025),
    matteWellMat
  );
  floorpan.position.set(0, 0.19, -0.04);
  floorpan.castShadow = true;
  chassis.add(floorpan);

  // Inner cabin firewall & cockpit floor wall (strictly inside outer skin!)
  const firewallRear = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 0.12), matteWellMat);
  firewallRear.position.set(0, 0.48, 0.60);
  chassis.add(firewallRear);

  const frontInnerWall = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.22, 0.14), matteWellMat);
  frontInnerWall.position.set(0, 0.27, -1.88);
  chassis.add(frontInnerWall);

  // Side wheel-well inner tubs preventing see-through across axles
  [-1, 1].forEach((side) => {
    const fTub = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.46, 0.88), matteWellMat);
    fTub.position.set(side * 0.66, 0.40, -1.40);
    chassis.add(fTub);

    const rTub = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.50, 0.96), matteWellMat);
    rTub.position.set(side * 0.67, 0.42, 1.36);
    chassis.add(rTub);
  });

  // ===========================================================================
  // 2. Smooth Continuous Sculpted Hood & Minimal Functional Cowl Vent
  // ===========================================================================
  // One wide, fluid electric-blue hood spanning cleanly from nose tip to windshield cowl
  const centerHoodGeo = createLoftSurface(
    [
      [[-0.18, 0.308, -2.37], [0.0, 0.314, -2.40], [0.18, 0.308, -2.37]],
      [[-0.44, 0.395, -2.14], [0.0, 0.406, -2.18], [0.44, 0.395, -2.14]],
      [[-0.56, 0.486, -1.80], [0.0, 0.496, -1.83], [0.56, 0.486, -1.80]],
      [[-0.58, 0.570, -1.40], [0.0, 0.578, -1.41], [0.58, 0.570, -1.40]],
      [[-0.64, 0.630, -0.96], [0.0, 0.640, -0.98], [0.64, 0.630, -0.96]],
    ],
    26,
    18,
    { creaseDeg: 46, uvScale: 1.5, outwardHint: [0, 1, -0.15] }
  );
  const centerHoodMesh = new THREE.Mesh(centerHoodGeo, paintMat);
  centerHoodMesh.castShadow = true;
  centerHoodMesh.receiveShadow = true;
  chassis.add(centerHoodMesh);

  // Full upper sculpted front nose fascia blending seamlessly into headlight brow & fender corners
  const noseBrowR = createLoftSurface(
    [
      [[0.16, 0.308, -2.37], [0.38, 0.336, -2.30], [0.59, 0.368, -2.19], [0.80, 0.398, -2.05]],
      [[0.40, 0.395, -2.14], [0.56, 0.422, -2.08], [0.72, 0.446, -2.00], [0.88, 0.475, -1.91]],
      [[0.52, 0.486, -1.80], [0.64, 0.515, -1.78], [0.76, 0.565, -1.76], [0.88, 0.618, -1.73]],
    ],
    16,
    14,
    { creaseDeg: 44, uvScale: 1.5, outwardHint: [0.15, 1, -0.3] }
  );
  addSymMesh(chassis, noseBrowR, paintMat, true, true);

  // Outer sculpted hood shoulder deck bridging smoothly from nose brow back to cowl & fender crest
  const hoodBridgeR = createLoftSurface(
    [
      [[0.50, 0.460, -2.04], [0.70, 0.502, -1.97], [0.89, 0.542, -1.88]],
      [[0.53, 0.508, -1.80], [0.71, 0.580, -1.77], [0.90, 0.648, -1.72]],
      [[0.54, 0.576, -1.42], [0.70, 0.650, -1.40], [0.89, 0.718, -1.38]],
      [[0.54, 0.630, -0.96], [0.72, 0.654, -0.95], [0.90, 0.674, -0.94]],
    ],
    22,
    12,
    { creaseDeg: 46, uvScale: 1.5, outwardHint: [0.1, 1, 0] }
  );
  addSymMesh(chassis, hoodBridgeR, paintMat, true, true);

  // Single restrained, functional recessed dark radiator outlet vent centered ahead of windshield cowl
  const hoodVentRecess = new THREE.Mesh(
    new RoundedBoxGeometry(0.62, 0.018, 0.24, 2, 0.008),
    grilleMat
  );
  hoodVentRecess.position.set(0, 0.606, -1.20);
  hoodVentRecess.rotation.x = -0.15;
  chassis.add(hoodVentRecess);

  const hoodVentTrim = new THREE.Mesh(
    new RoundedBoxGeometry(0.68, 0.014, 0.036, 2, 0.005),
    glossBlackMat
  );
  hoodVentTrim.position.set(0, 0.622, -1.07);
  hoodVentTrim.rotation.x = -0.14;
  chassis.add(hoodVentTrim);

  // Clean flush dark satin wiper cowl strip meeting bottom edge of windshield
  const cowlStrip = new THREE.Mesh(
    new RoundedBoxGeometry(1.44, 0.020, 0.14, 2, 0.006),
    glossBlackMat
  );
  cowlStrip.position.set(0, 0.636, -0.97);
  cowlStrip.rotation.x = -0.12;
  chassis.add(cowlStrip);

  // Flush Velocity Strike geometric shield badge on nose spine
  const badgePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.115), badgeMat);
  badgePlane.position.set(0, 0.365, -2.285);
  badgePlane.rotation.x = -Math.PI / 2 + 0.39;
  chassis.add(badgePlane);

  // ===========================================================================
  // 3. Polar-Arc Front Fenders (Flatter Aggressive Wedge Crown) & Well Liners
  // ===========================================================================
  const fCenterZ = -1.40;
  const fCenterY = 0.360;
  const frontFender = createPolarFenderAndWell({
    cx: 0.85,
    cy: fCenterY,
    cz: fCenterZ,
    archRx: 0.415,
    archRy: 0.422,
    outerLipX: 1.095,
    archLipDepth: 0.072,
    angStartDeg: -8,
    angEndDeg: 192,
    wellInnerX: 0.63,
    crestCurveFn: (_t, a) => {
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const fwdDrop = cosA > 0 ? cosA * 0.14 : 0;
      return [
        1.062 - Math.max(0, sinA) * 0.032,
        THREE.MathUtils.clamp(fCenterY + sinA * 0.448 - fwdDrop * 0.24 + (sinA < 0 ? 0.03 : 0), 0.21, 0.80),
        fCenterZ - cosA * 0.56 - fwdDrop * 0.10,
      ];
    },
    outerCurveFn: (_t, a) => {
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      return [
        0.84 - Math.max(0, sinA) * 0.04,
        THREE.MathUtils.clamp(fCenterY + sinA * 0.422 - Math.max(0, cosA) * 0.08, 0.21, 0.775),
        fCenterZ - cosA * 0.64,
      ];
    },
  });
  addSymMesh(chassis, frontFender.fenderGeo, paintMat, true, true);
  addSymMesh(chassis, frontFender.lipGeo, glossBlackMat);
  addSymMesh(chassis, frontFender.wellGeo, matteWellMat);

  // Smooth painted front bumper cheek connecting headlight outer edge to wheel arch nose edge
  const frontCheekR = createLoftSurface(
    [
      [[0.79, 0.398, -2.06], [0.94, 0.375, -2.00], [1.045, 0.340, -1.91]],
      [[0.86, 0.485, -1.89], [0.98, 0.470, -1.85], [1.068, 0.440, -1.80]],
      [[0.85, 0.618, -1.72], [0.98, 0.625, -1.69], [1.072, 0.575, -1.67]],
    ],
    14,
    10,
    { creaseDeg: 38, uvScale: 1.5, outwardHint: [0.8, 0.3, -0.5] }
  );
  addSymMesh(chassis, frontCheekR, paintMat, true, true);

  // Flush horizontal amber LED front fender side marker embedded on bumper cheek
  [-1, 1].forEach((side) => {
    const marker = new THREE.Mesh(
      new RoundedBoxGeometry(0.010, 0.012, 0.115, 2, 0.004),
      amberMarkerMat
    );
    marker.position.set(side * 1.046, 0.460, -1.855);
    marker.rotation.y = side * -0.24;
    marker.rotation.x = 0.06;
    chassis.add(marker);
  });

  // ===========================================================================
  // 4. Clean Proportionate Carbon Front Splitter & Recessed Cooling Intake
  // ===========================================================================
  const splitterGeo = createExtrudedXZ(
    [
      [-1.06, -2.08],
      [-0.88, -2.22],
      [-0.44, -2.35],
      [0.0, -2.40],
      [0.44, -2.35],
      [0.88, -2.22],
      [1.06, -2.08],
      [1.06, -1.80],
      [-1.06, -1.80],
    ],
    0.024,
    0.008,
    5.0
  );
  const splitterMesh = new THREE.Mesh(splitterGeo, carbonMat);
  splitterMesh.position.set(0, 0.136, 0);
  splitterMesh.castShadow = true;
  splitterMesh.receiveShadow = true;
  chassis.add(splitterMesh);

  // Clean recessed dark radiator cooling grille opening tucked cleanly behind nose brow
  const frontRadiator = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.16, 0.08),
    grilleMat
  );
  frontRadiator.position.set(0, 0.228, -2.01);
  chassis.add(frontRadiator);

  // Single clean horizontal intake trim bar + two subtle vertical support struts
  const centerBar = new THREE.Mesh(
    new RoundedBoxGeometry(1.16, 0.014, 0.09, 2, 0.005),
    glossBlackMat
  );
  centerBar.position.set(0, 0.205, -2.20);
  chassis.add(centerBar);

  [-0.28, 0.28].forEach((fx) => {
    const strut = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-2.23, 0.146],
          [-2.07, 0.146],
          [-2.07, 0.268],
          [-2.19, 0.258],
        ],
        0.016,
        0.004,
        4.5
      ),
      glossBlackMat
    );
    strut.position.set(fx, 0, 0);
    chassis.add(strut);
  });

  // Subtle low-profile painted outer front bumper cheeks closing corner brake ducts cleanly
  [-1, 1].forEach((side) => {
    const endTab = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-2.07, 0.146],
          [-1.80, 0.146],
          [-1.80, 0.215],
          [-2.00, 0.185],
        ],
        0.016,
        0.005,
        5.0
      ),
      carbonMat
    );
    endTab.position.set(side * 1.056, 0, 0);
    chassis.add(endTab);

    const cheekBladeR = createLoftSurface(
      [
        [[0.94, 0.378, -1.98], [1.015, 0.365, -1.95]],
        [[0.985, 0.280, -2.06], [1.048, 0.270, -2.02]],
        [[1.020, 0.165, -2.10], [1.066, 0.165, -2.03]],
      ],
      8,
      4,
      { creaseDeg: 40, uvScale: 1.5, outwardHint: [0.55, 0.15, -0.82] }
    );
    const cheekMesh = new THREE.Mesh(
      side > 0 ? cheekBladeR : mirrorGeometryX(cheekBladeR),
      paintMat
    );
    cheekMesh.castShadow = true;
    chassis.add(cheekMesh);
  });

  // ===========================================================================
  // 5. Recessed Headlight Pockets & Razor-Sharp White Y-Shaped LED DRL Blades
  // ===========================================================================
  [-1, 1].forEach((side) => {
    // Sleek flush dark gloss-black recessed backing tucked BEHIND the Y-LEDs (not sticking out!)
    const pocket = new THREE.Mesh(
      createExtrudedXY(
        [
          [0.0, 0.0],
          [0.42, 0.05],
          [0.34, 0.16],
          [0.04, 0.06],
        ],
        0.028,
        0.005,
        2.0
      ),
      glossBlackMat
    );
    pocket.position.set(side * 0.56, 0.338, -2.11);
    pocket.rotation.y = side * -0.44;
    pocket.rotation.x = -0.22;
    pocket.scale.x = side;
    chassis.add(pocket);

    // Twin small crystalline LED projector dots nestled cleanly inside dark headlight triangle
    [0.07, 0.17].forEach((px, pi) => {
      const proj = new THREE.Mesh(
        new THREE.CylinderGeometry(0.020 - pi * 0.002, 0.022, 0.032, 16).rotateX(Math.PI / 2),
        drlWhiteMat
      );
      proj.position.set(side * (0.60 + px), 0.376 + pi * 0.015, -2.165 + pi * 0.048);
      proj.rotation.y = side * -0.34;
      chassis.add(proj);
    });

    // Razor-sharp slim Y-trident white LED DRL signature (EXACT reference detail!)
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.40, 0.345, -2.295],
            [side * 0.62, 0.365, -2.225],
            [side * 0.82, 0.392, -2.120],
          ],
          0.010,
          0.014,
          14,
          8
        ),
        drlWhiteMat
      )
    );
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.80, 0.392, -2.126],
            [side * 0.90, 0.452, -2.012],
            [side * 0.955, 0.508, -1.892],
          ],
          0.010,
          0.014,
          12,
          8
        ),
        drlWhiteMat
      )
    );
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.80, 0.390, -2.126],
            [side * 0.905, 0.330, -2.085],
            [side * 0.968, 0.275, -2.045],
          ],
          0.009,
          0.013,
          12,
          8
        ),
        drlWhiteMat
      )
    );
  });

  // ===========================================================================
  // 6. Sleek Wedge Canopy Glass, Carbon A-Pillars, Flush Roof Scoop & Mirrors
  // ===========================================================================
  const canopyGeo = createLoftSurface(
    [
      [[-0.75, 0.630, -0.96], [-0.46, 0.646, -1.03], [0.0, 0.652, -1.06], [0.46, 0.646, -1.03], [0.75, 0.630, -0.96]],
      [[-0.76, 0.710, -0.58], [-0.56, 0.858, -0.57], [0.0, 0.892, -0.57], [0.56, 0.858, -0.57], [0.76, 0.710, -0.58]],
      [[-0.72, 0.725, -0.14], [-0.51, 1.055, -0.10], [0.0, 1.086, -0.08], [0.51, 1.055, -0.10], [0.72, 0.725, -0.14]],
      [[-0.67, 0.742, 0.34], [-0.48, 1.044, 0.34], [0.0, 1.074, 0.34], [0.48, 1.044, 0.34], [0.67, 0.742, 0.34]],
      [[-0.58, 0.762, 0.86], [-0.42, 0.938, 0.86], [0.0, 0.966, 0.86], [0.42, 0.938, 0.86], [0.58, 0.762, 0.86]],
    ],
    28,
    24,
    { creaseDeg: 45, uvScale: 1.5, outwardHint: [0, 1, 0] }
  );
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.castShadow = true;
  chassis.add(canopyMesh);

  // Dark interior cockpit shell glimpsed subtly through dark tinted glass
  const dashCowl = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.14, 0.36, 2, 0.04), interiorMat);
  dashCowl.position.set(0, 0.66, -0.60);
  chassis.add(dashCowl);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.015, 8, 20), glossBlackMat);
  steeringWheel.position.set(-0.28, 0.72, -0.43);
  steeringWheel.rotation.x = -0.35;
  chassis.add(steeringWheel);

  [-0.26, 0.26].forEach((sx) => {
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.40, 0.15, 2, 0.04), interiorMat);
    seat.position.set(sx, 0.68, 0.16);
    seat.rotation.x = -0.32;
    chassis.add(seat);
  });

  // Electric-blue center roof cap seamlessly meeting windshield header & flying buttresses
  const roofCenterGeo = createLoftSurface(
    [
      [[-0.36, 1.062, -0.06], [0.0, 1.092, -0.06], [0.36, 1.062, -0.06]],
      [[-0.34, 1.050, 0.34], [0.0, 1.080, 0.34], [0.34, 1.050, 0.34]],
      [[-0.28, 0.985, 0.68], [0.0, 1.006, 0.68], [0.28, 0.985, 0.68]],
    ],
    14,
    10,
    { creaseDeg: 35, uvScale: 1.5, outwardHint: [0, 1, 0] }
  );
  const roofCenter = new THREE.Mesh(roofCenterGeo, paintMat);
  roofCenter.castShadow = true;
  chassis.add(roofCenter);

  // Clean low-profile body-color roof air intake scoop
  const roofScoop = new THREE.Mesh(
    createExtrudedYZ(
      [
        [0.0, 1.072],
        [0.52, 1.008],
        [0.44, 1.066],
        [0.04, 1.112],
      ],
      0.19,
      0.012,
      1.5
    ),
    paintMat
  );
  chassis.add(roofScoop);

  const scoopInlet = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.032, 0.04), matteWellMat);
  scoopInlet.position.set(0, 1.092, 0.01);
  chassis.add(scoopInlet);

  // Clean gloss-black A-pillars, roofline rails, side window beltline & sculpted wing mirrors
  [-1, 1].forEach((side) => {
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.72, 0.640, -0.95],
            [side * 0.59, 0.868, -0.55],
            [side * 0.49, 1.055, -0.08],
            [side * 0.47, 1.045, 0.34],
            [side * 0.44, 0.950, 0.78],
          ],
          0.024,
          0.020,
          24,
          8
        ),
        glossBlackMat
      )
    );

    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.77, 0.642, -0.90],
            [side * 0.74, 0.715, -0.18],
            [side * 0.68, 0.755, 0.42],
          ],
          0.015,
          0.013,
          14,
          8
        ),
        glossBlackMat
      )
    );

    // Swept satin-black mirror stalk + sleek electric-blue mirror blade
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.85, 0.695, -0.56],
            [side * 0.98, 0.760, -0.54],
            [side * 1.08, 0.782, -0.50],
          ],
          0.013,
          0.018,
          10,
          8
        ),
        glossBlackMat
      )
    );
    const mirrorCap = new THREE.Mesh(
      new RoundedBoxGeometry(0.21, 0.052, 0.115, 3, 0.022),
      paintMat
    );
    mirrorCap.position.set(side * 1.10, 0.796, -0.50);
    mirrorCap.rotation.y = side * -0.26;
    mirrorCap.rotation.z = side * 0.08;
    chassis.add(mirrorCap);

    const mirrorLower = new THREE.Mesh(
      new RoundedBoxGeometry(0.19, 0.028, 0.10, 2, 0.010),
      glossBlackMat
    );
    mirrorLower.position.set(side * 1.09, 0.770, -0.50);
    mirrorLower.rotation.y = side * -0.26;
    chassis.add(mirrorLower);
  });

  // ===========================================================================
  // 7. Smooth Sculpted Doors, Functional Body-Color Side Intakes & Clean Skirts
  // ===========================================================================
  const doorSkinR = createLoftSurface(
    [
      [[0.84, 0.672, -1.02], [1.045, 0.560, -1.01], [1.06, 0.19, -1.00]],
      [[0.82, 0.694, -0.44], [0.955, 0.520, -0.46], [0.995, 0.18, -0.45]],
      [[0.785, 0.718, 0.04], [0.875, 0.510, 0.06], [0.935, 0.175, -0.02]],
      [[0.735, 0.758, 0.50], [0.76, 0.515, 0.44], [0.80, 0.185, 0.16]],
    ],
    22,
    14,
    { creaseDeg: 48, uvScale: 1.5, outwardHint: [1, 0.15, 0] }
  );
  addSymMesh(chassis, doorSkinR, paintMat, true, true);

  // Inner dark recessed upper door sill bridging door top into canopy edge (zero gaps!)
  const doorSillR = createLoftSurface(
    [
      [[0.74, 0.635, -0.96], [0.85, 0.672, -0.96]],
      [[0.75, 0.712, -0.44], [0.82, 0.694, -0.44]],
      [[0.72, 0.728, 0.04], [0.785, 0.718, 0.04]],
      [[0.68, 0.750, 0.50], [0.735, 0.758, 0.50]],
    ],
    14,
    4,
    { creaseDeg: 42, uvScale: 1.5, outwardHint: [0.3, 1, 0] }
  );
  addSymMesh(chassis, doorSillR, paintMat, true, true);

  // Integrated body-color side air intake duct + clean low-profile satin carbon side skirt
  [-1, 1].forEach((side) => {
    const sideRad = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.54, 0.84),
      grilleMat
    );
    sideRad.position.set(side * 0.77, 0.46, 0.54);
    sideRad.rotation.y = side * 0.06;
    chassis.add(sideRad);

    // Body-painted sculpted outer scoop fairing blending seamlessly into rear fender haunch
    const scoopWallR = createLoftSurface(
      [
        [[0.80, 0.17, 0.16], [0.96, 0.17, 0.24], [1.08, 0.18, 0.60], [1.115, 0.22, 0.96]],
        [[0.78, 0.46, 0.34], [0.94, 0.46, 0.46], [1.07, 0.47, 0.76], [1.120, 0.48, 0.98]],
        [[0.72, 0.76, 0.48], [0.88, 0.78, 0.60], [1.01, 0.79, 0.80], [1.07, 0.78, 0.99]],
      ],
      18,
      16,
      { creaseDeg: 72, uvScale: 1.5, outwardHint: [0.82, 0.15, -0.55] }
    );
    const scoopMesh = new THREE.Mesh(
      side > 0 ? scoopWallR : mirrorGeometryX(scoopWallR),
      paintMat
    );
    scoopMesh.castShadow = true;
    scoopMesh.receiveShadow = true;
    chassis.add(scoopMesh);

    const browR = createLoftSurface(
      [
        [[0.66, 0.78, 0.44], [0.80, 0.80, 0.56], [0.96, 0.81, 0.74], [1.07, 0.79, 0.94]],
        [[0.62, 0.79, 0.68], [0.76, 0.82, 0.78], [0.92, 0.83, 0.92], [1.06, 0.81, 1.06]],
      ],
      12,
      12,
      { creaseDeg: 46, uvScale: 1.5, outwardHint: [0.25, 0.96, 0] }
    );
    const browMesh = new THREE.Mesh(
      side > 0 ? browR : mirrorGeometryX(browR),
      paintMat
    );
    browMesh.castShadow = true;
    chassis.add(browMesh);

    // Single subtle satin-black horizontal splitter vane tucked strictly INSIDE intake cavity
    const intVane = new THREE.Mesh(
      createExtrudedYZ(
        [
          [0.36, 0.44],
          [0.64, 0.465],
          [0.64, 0.49],
          [0.36, 0.465],
        ],
        0.10,
        0.004,
        5.0
      ),
      glossBlackMat
    );
    intVane.position.set(side * 0.79, 0, 0);
    chassis.add(intVane);

    // Clean continuous low-profile satin carbon side skirt between wheel arches
    const skirtGeo = createExtrudedXZ(
      side > 0
        ? [[0.76, -0.96], [1.09, -0.94], [1.115, 0.94], [0.76, 0.96]]
        : [[-1.09, -0.94], [-0.76, -0.96], [-0.76, 0.96], [-1.115, 0.94]],
      0.032,
      0.008,
      5.0
    );
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(0, 0.138, 0);
    skirt.castShadow = true;
    chassis.add(skirt);
  });

  // ===========================================================================
  // 8. Polar-Arc Wide Rear Haunches & Tapering Muscular Rear Bumper Cheeks
  // ===========================================================================
  const rCenterZ = 1.36;
  const rCenterY = 0.390;
  const rearFender = createPolarFenderAndWell({
    cx: 0.92,
    cy: rCenterY,
    cz: rCenterZ,
    archRx: 0.440,
    archRy: 0.442,
    outerLipX: 1.138,
    archLipDepth: 0.068,
    angStartDeg: -8,
    angEndDeg: 192,
    wellInnerX: 0.65,
    crestCurveFn: (_t, a) => {
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      return [
        1.078 - Math.max(0, sinA) * 0.068,
        THREE.MathUtils.clamp(rCenterY + sinA * 0.495 + (cosA > 0 ? 0.02 : 0), 0.25, 0.875),
        rCenterZ - cosA * 0.61,
      ];
    },
    outerCurveFn: (_t, a) => {
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      return [
        0.74 + (cosA < 0 ? Math.abs(cosA) * 0.14 : 0),
        THREE.MathUtils.clamp(rCenterY + sinA * 0.442, 0.25, 0.86),
        rCenterZ - cosA * 0.78,
      ];
    },
  });
  addSymMesh(chassis, rearFender.fenderGeo, paintMat, true, true);
  addSymMesh(chassis, rearFender.lipGeo, glossBlackMat);
  addSymMesh(chassis, rearFender.wellGeo, matteWellMat);

  // Muscular painted rear shoulder deck flaring seamlessly from rear wheel crest back to rear fascia corners!
  const rearShoulderR = createLoftSurface(
    [
      [[0.68, 0.835, 1.50], [0.99, 0.858, 1.56], [1.115, 0.655, 1.76]],
      [[0.65, 0.805, 1.92], [0.94, 0.808, 1.96], [1.07, 0.605, 2.02]],
      [[0.58, 0.775, 2.27], [0.88, 0.768, 2.26], [1.005, 0.550, 2.24]],
    ],
    16,
    12,
    { creaseDeg: 48, uvScale: 1.5, outwardHint: [0.45, 0.88, 0.2] }
  );
  addSymMesh(chassis, rearShoulderR, paintMat, true, true);

  // Smooth rear bumper outer cheeks wrapping cleanly inward to rear diffuser corners (seals wheel rear arch!)
  const rearCheekR = createLoftSurface(
    [
      [[1.08, 0.64, 1.74], [1.125, 0.42, 1.76], [1.10, 0.23, 1.76]],
      [[1.04, 0.58, 2.08], [1.07, 0.41, 2.08], [1.03, 0.25, 2.06]],
      [[0.995, 0.55, 2.29], [0.97, 0.41, 2.30], [0.91, 0.27, 2.31]],
    ],
    14,
    10,
    { creaseDeg: 44, uvScale: 1.5, outwardHint: [0.88, 0, 0.45] }
  );
  addSymMesh(chassis, rearCheekR, paintMat, true, true);

  // ===========================================================================
  // 9. Twin Flying Buttresses, Louvered Engine Deck, Rear Fascia & Swan-Neck Wing
  // ===========================================================================
  const buttressR = createLoftSurface(
    [
      [[0.36, 1.008, 0.36], [0.49, 1.032, 0.38], [0.62, 0.910, 0.42]],
      [[0.46, 0.928, 0.92], [0.60, 0.945, 0.92], [0.75, 0.805, 0.94]],
      [[0.54, 0.850, 1.52], [0.68, 0.860, 1.52], [0.81, 0.775, 1.56]],
      [[0.58, 0.785, 2.20], [0.74, 0.790, 2.22], [0.88, 0.768, 2.24]],
    ],
    20,
    10,
    { creaseDeg: 42, uvScale: 1.5, outwardHint: [0.35, 0.92, 0.1] }
  );
  addSymMesh(chassis, buttressR, paintMat, true, true);

  // Engine bay recessed dark floor + metallic twin V12 intake plenums glimpsed beneath carbon louvers
  const engineFloor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 1.48), matteWellMat);
  engineFloor.position.set(0, 0.72, 1.38);
  engineFloor.rotation.x = 0.09;
  chassis.add(engineFloor);

  [-0.20, 0.20].forEach((px) => {
    const plenum = new THREE.Mesh(
      new RoundedBoxGeometry(0.14, 0.055, 0.72, 2, 0.02),
      engineMetalMat
    );
    plenum.position.set(px, 0.77, 1.24);
    plenum.rotation.x = 0.09;
    chassis.add(plenum);
  });

  // 4 clean flush satin-dark cooling louvers across the rear engine bay
  for (let i = 0; i < 4; i++) {
    const w = 0.84 - i * 0.036;
    const louver = new THREE.Mesh(
      new RoundedBoxGeometry(w, 0.015, 0.095, 2, 0.005),
      glossBlackMat
    );
    louver.position.set(0, 0.848 - i * 0.028, 0.94 + i * 0.24);
    louver.rotation.x = 0.22;
    chassis.add(louver);
  }

  // Full-width sculpted painted upper rear trailing deck lip
  const rearDeckGeo = createLoftSurface(
    [
      [[-0.90, 0.768, 2.18], [-0.46, 0.785, 2.22], [0.0, 0.792, 2.23], [0.46, 0.785, 2.22], [0.90, 0.768, 2.18]],
      [[-0.92, 0.764, 2.31], [-0.48, 0.780, 2.34], [0.0, 0.785, 2.35], [0.48, 0.780, 2.34], [0.92, 0.764, 2.31]],
      [[-0.90, 0.715, 2.32], [-0.46, 0.730, 2.34], [0.0, 0.734, 2.35], [0.46, 0.730, 2.34], [0.90, 0.715, 2.32]],
    ],
    10,
    18,
    { creaseDeg: 38, uvScale: 1.5, outwardHint: [0, 0.75, 0.65] }
  );
  const rearDeckMesh = new THREE.Mesh(rearDeckGeo, paintMat);
  rearDeckMesh.castShadow = true;
  chassis.add(rearDeckMesh);

  // Full-width dark recessed hexagonal mesh rear grille bay
  const rearGrille = new THREE.Mesh(new RoundedBoxGeometry(1.88, 0.36, 0.10, 2, 0.02), grilleMat);
  rearGrille.position.set(0, 0.555, 2.24);
  chassis.add(rearGrille);

  const rearBezel = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.085, 0.09, 2, 0.02), glossBlackMat);
  rearBezel.position.set(0, 0.67, 2.295);
  chassis.add(rearBezel);

  // Signature recessed Y-shaped / trident red LED taillights
  [-1, 1].forEach((side) => {
    const tHousing = new THREE.Mesh(
      createExtrudedXY(
        [
          [0.0, 0.0],
          [0.54, 0.03],
          [0.54, 0.17],
          [0.0, 0.15],
        ],
        0.042,
        0.008,
        2.0
      ),
      glossBlackMat
    );
    tHousing.position.set(side * 0.43, 0.535, 2.288);
    tHousing.scale.x = side;
    chassis.add(tHousing);

    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.40, 0.625, 2.345],
            [side * 0.59, 0.625, 2.342],
            [side * 0.74, 0.620, 2.334],
          ],
          0.017,
          0.021,
          12,
          8
        ),
        tailLedMat
      )
    );
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.73, 0.622, 2.336],
            [side * 0.85, 0.665, 2.316],
            [side * 0.94, 0.690, 2.286],
          ],
          0.015,
          0.019,
          10,
          8
        ),
        tailLedMat
      )
    );
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.73, 0.618, 2.336],
            [side * 0.84, 0.565, 2.318],
            [side * 0.92, 0.518, 2.290],
          ],
          0.015,
          0.019,
          10,
          8
        ),
        tailLedMat
      )
    );
  });

  chassis.add(
    new THREE.Mesh(
      createSweptBar(
        [
          [-0.36, 0.672, 2.340],
          [0.0, 0.676, 2.346],
          [0.36, 0.672, 2.340],
        ],
        0.010,
        0.012,
        12,
        8
      ),
      tailLedMat
    )
  );

  // Dual high-mounted chamfered hexagonal heat-blued titanium exhausts
  const exhaustShroud = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.22, 0.16, 3, 0.04), carbonMat);
  exhaustShroud.position.set(0, 0.555, 2.26);
  chassis.add(exhaustShroud);

  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xdffbff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x2468ff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const hexBarrelGeo = createHexExhaustBarrel(0.098, 0.076, 0.22);
  [-0.185, 0.185].forEach((ex, idx) => {
    const isLeft = idx === 0;
    const nozzleGroup = new THREE.Group();
    nozzleGroup.name = isLeft ? 'exhaust_left' : 'exhaust_right';
    nozzleGroup.position.set(ex, 0.555, 2.31);

    nozzleGroup.add(new THREE.Mesh(hexBarrelGeo, heatTitaniumMat));

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.070, 0.070, 0.14, 18).rotateX(Math.PI / 2),
      exhaustBoreMat
    );
    bore.position.z = -0.02;
    nozzleGroup.add(bore);

    const flameGroup = new THREE.Group();
    flameGroup.name = isLeft ? 'flame_left' : 'flame_right';
    flameGroup.position.z = 0.09;

    const coreCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.062, 1.35, 18).rotateX(Math.PI / 2),
      flameCoreMat
    );
    coreCone.position.z = 0.67;
    flameGroup.add(coreCone);

    const outerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.112, 2.05, 22).rotateX(Math.PI / 2),
      flameOuterMat
    );
    outerCone.position.z = 1.02;
    flameGroup.add(outerCone);

    nozzleGroup.add(flameGroup);
    chassis.add(nozzleGroup);
  });

  // Balanced satin-carbon rear diffuser + 4 cleanly spaced tapered strakes + recessed F1 rain light
  const diffuserDeck = new THREE.Mesh(new RoundedBoxGeometry(1.76, 0.042, 0.66, 3, 0.014), carbonMat);
  diffuserDeck.position.set(0, 0.25, 2.05);
  diffuserDeck.rotation.x = -0.25;
  diffuserDeck.castShadow = true;
  chassis.add(diffuserDeck);

  const diffuserFrame = new THREE.Mesh(new RoundedBoxGeometry(1.84, 0.030, 0.20, 2, 0.010), carbonMat);
  diffuserFrame.position.set(0, 0.352, 2.28);
  chassis.add(diffuserFrame);

  [-0.68, -0.26, 0.26, 0.68].forEach((fx) => {
    const fin = new THREE.Mesh(
      createExtrudedYZ(
        [
          [1.90, 0.155],
          [2.30, 0.262],
          [2.28, 0.348],
          [1.90, 0.215],
        ],
        0.020,
        0.005,
        5.0
      ),
      carbonMat
    );
    fin.position.set(fx, 0, 0);
    chassis.add(fin);
  });

  // Recessed triangular F1 rain light mounted inside center diffuser housing
  const rainBacking = new THREE.Mesh(
    new RoundedBoxGeometry(0.15, 0.11, 0.08, 2, 0.014),
    glossBlackMat
  );
  rainBacking.position.set(0, 0.285, 2.27);
  chassis.add(rainBacking);

  const rainLight = new THREE.Mesh(
    createExtrudedXY(
      [
        [-0.040, 0.320],
        [0.040, 0.320],
        [0.0, 0.255],
      ],
      0.022,
      0.004,
      1.0
    ),
    tailLedMat
  );
  rainLight.position.set(0, 0, 2.310);
  chassis.add(rainLight);

  // Proportionate, clean carbon-fibre rear wing (no stripes or neon outlines)
  const spoiler = new THREE.Group();
  spoiler.name = 'spoiler';
  spoiler.position.set(0, 0.89, 2.00);

  const mainWing = new THREE.Mesh(createWingAirfoilGeometry(1.94), carbonMat);
  mainWing.position.set(0, 0.13, 0.08);
  mainWing.rotation.x = -0.09;
  mainWing.castShadow = true;
  spoiler.add(mainWing);

  [-1, 1].forEach((side) => {
    const endplate = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-0.12, 0.055],
          [0.24, 0.085],
          [0.30, 0.215],
          [0.04, 0.220],
          [-0.10, 0.155],
        ],
        0.018,
        0.005,
        5.0
      ),
      carbonMat
    );
    endplate.position.set(side * 0.972, 0, 0);
    endplate.castShadow = true;
    spoiler.add(endplate);
  });

  // Clean dark-anodized swept aluminum wing pylons anchored inside rear engine deck
  const pylonGeo = createExtrudedYZ(
    [
      [-0.24, -0.22],
      [-0.05, -0.22],
      [0.12, 0.14],
      [0.01, 0.15],
      [-0.12, -0.02],
    ],
    0.026,
    0.006,
    4.5
  );
  [-0.36, 0.36].forEach((px) => {
    const pylon = new THREE.Mesh(pylonGeo, glossBlackMat);
    pylon.position.set(px, 0, 0);
    pylon.castShadow = true;
    spoiler.add(pylon);
  });
  chassis.add(spoiler);

  // ===========================================================================
  // 10. SIMPLIFIED DUAL FRONT-MOUNTED GUNMETAL AUTOCANNONS
  //     Clean machined mounting pedestals flush with the hood shoulders,
  //     streamlined dark gunmetal receivers & single smooth barrels (no clutter/LEDs).
  // ===========================================================================
  const buildHeavyCannonAssembly = (
    name: string,
    muzzleName: string,
    x: number
  ) => {
    // 1. Clean low-profile flush mounting bracket recessed straight into hood shoulder
    const cradle = new THREE.Group();
    cradle.position.set(x, 0.598, -1.24);

    const baseMount = new THREE.Mesh(
      new RoundedBoxGeometry(0.132, 0.048, 0.28, 3, 0.016),
      glossBlackMat
    );
    baseMount.rotation.x = -0.16;
    baseMount.position.set(0, -0.016, 0.02);
    baseMount.castShadow = true;
    cradle.add(baseMount);

    const pivotPin = new THREE.Mesh(
      new RoundedBoxGeometry(0.082, 0.068, 0.16, 2, 0.010),
      gunMetalMat
    );
    pivotPin.position.set(0, 0.024, 0.02);
    cradle.add(pivotPin);

    chassis.add(cradle);

    // 2. Clean recoiling single-bore dark gunmetal autocannon (preserves z=-1.24 baseline!)
    const gun = new THREE.Group();
    gun.name = name;
    gun.position.set(x, 0.668, -1.24);

    // Streamlined chamfered cylindrical receiver housing
    const receiverCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.052, 0.34, 24).rotateX(Math.PI / 2),
      gunMetalMat
    );
    receiverCore.castShadow = true;
    gun.add(receiverCore);

    // Minimal rear breech end-cap & subtle top machined rail
    const breechCap = new THREE.Mesh(
      new RoundedBoxGeometry(0.092, 0.078, 0.06, 2, 0.014),
      gunMetalMat
    );
    breechCap.position.set(0, 0.002, 0.17);
    gun.add(breechCap);

    const topRail = new THREE.Mesh(
      new RoundedBoxGeometry(0.068, 0.024, 0.24, 2, 0.008),
      titaniumMat
    );
    topRail.position.set(0, 0.044, 0.01);
    gun.add(topRail);

    // Single stepped barrel shroud / cooling collar
    const coolingSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.041, 0.20, 20).rotateX(Math.PI / 2),
      gunMetalMat
    );
    coolingSleeve.position.set(0, 0, -0.25);
    coolingSleeve.castShadow = true;
    gun.add(coolingSleeve);

    // Clean smooth forward gun barrel pointing parallel along longitudinal axis (-Z)
    const mainBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.029, 0.031, 0.42, 20).rotateX(Math.PI / 2),
      gunMetalMat
    );
    mainBarrel.position.set(0, 0, -0.54);
    mainBarrel.castShadow = true;
    gun.add(mainBarrel);

    // Crisp recessed muzzle tip & dark hollow bore
    const muzzleBrake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.033, 0.075, 20).rotateX(Math.PI / 2),
      titaniumMat
    );
    muzzleBrake.position.set(0, 0, -0.76);
    gun.add(muzzleBrake);

    const borePlug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.023, 0.023, 0.05, 16).rotateX(Math.PI / 2),
      matteWellMat
    );
    borePlug.position.set(0, 0, -0.78);
    gun.add(borePlug);

    const muzzle = new THREE.Object3D();
    muzzle.name = muzzleName;
    muzzle.position.set(0, 0, -0.825);
    gun.add(muzzle);

    chassis.add(gun);
  };

  buildHeavyCannonAssembly('gun_left', 'muzzle_left', -0.62);
  buildHeavyCannonAssembly('gun_right', 'muzzle_right', 0.62);

  // ===========================================================================
  // 11. Concave Forged Split-5 Y-Spoke Wheels (Strictly Inside Rim!), Rotors & RED Calipers
  // ===========================================================================
  const tireMat = new THREE.MeshStandardMaterial({
    name: 'HypercarTire',
    color: new THREE.Color(tex.tireMap ? 0xffffff : 0x13151a),
    map: tex.tireMap ?? null,
    roughnessMap: tex.tireRoughness ?? null,
    normalMap: tex.tireNormal ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.86,
    metalness: 0.05,
  });

  const brakeDiscMat = new THREE.MeshStandardMaterial({
    name: 'HypercarBrakeDisc',
    color: new THREE.Color(tex.brakeDiscMap ? 0xffffff : 0x7b828d),
    map: tex.brakeDiscMap ?? null,
    normalMap: tex.brakeDiscNormal ?? null,
    normalScale: new THREE.Vector2(0.8, 0.8),
    metalness: 0.88,
    roughness: 0.30,
  });

  const buildWheel = (
    pivotName: string | null,
    wheelName: string,
    x: number,
    z: number,
    radius: number,
    width: number,
    isLeft: boolean,
    isFront: boolean
  ) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = wheelName;

    const tire = new THREE.Mesh(createSportTireGeometry(radius, width), tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    wheelGroup.add(tire);

    const rimR = radius * 0.695;
    wheelGroup.add(new THREE.Mesh(createRimBarrelGeometry(rimR, width), rimMat));

    const lipSign = isLeft ? -1 : 1;
    const outerFaceX = lipSign * width * 0.440;
    const outerLip = new THREE.Mesh(
      new THREE.TorusGeometry(rimR * 0.962, 0.0085, 10, 48).rotateY(Math.PI / 2),
      rimLipMat
    );
    outerLip.position.x = outerFaceX;
    wheelGroup.add(outerLip);

    // Deep concave center hub dish + anodized GOLD center-lock hex nut
    const hubX = lipSign * width * 0.19;
    const hubRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.076, 0.072, 18).rotateZ(Math.PI / 2),
      rimMat
    );
    hubRing.position.x = hubX;
    wheelGroup.add(hubRing);

    const centerLock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, 0.076, 6).rotateZ(Math.PI / 2),
      goldMat
    );
    centerLock.position.x = hubX + lipSign * 0.018;
    wheelGroup.add(centerLock);

    // TRUE concave split-5 Y-spoke alloy geometry — built with exact 3D vectors strictly INSIDE rim!
    const rimTargetR = rimR * 0.915;
    const outerSpokeX = lipSign * width * 0.41;
    const forkR = rimTargetR * 0.36;
    const forkX = THREE.MathUtils.lerp(hubX, outerSpokeX, 0.25);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const pHub: Vec3 = [hubX + lipSign * 0.01, Math.cos(a) * 0.056, Math.sin(a) * 0.056];
      const pFork: Vec3 = [forkX, Math.cos(a) * forkR, Math.sin(a) * forkR];
      // Short muscular trunk segment from center hub to Y-junction
      wheelGroup.add(new THREE.Mesh(createBeamBetween(pHub, pFork, 0.024, 0.022), rimMat));
      // Twin crisp diverging Y-arms landing cleanly on the inner rim barrel!
      [-1, 1].forEach((sideFork) => {
        const aTip = a + sideFork * 0.23;
        const pTip: Vec3 = [
          outerSpokeX,
          Math.cos(aTip) * rimTargetR,
          Math.sin(aTip) * rimTargetR,
        ];
        wheelGroup.add(new THREE.Mesh(createBeamBetween(pFork, pTip, 0.017, 0.019), rimMat));
      });
    }

    // Perforated cross-drilled carbon-ceramic brake rotor
    const rotorR = rimR * 0.80;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(rotorR, rotorR, 0.030, 32).rotateZ(Math.PI / 2),
      brakeDiscMat
    );
    disc.position.x = lipSign * width * 0.01;
    wheelGroup.add(disc);

    // Large glossy vivid RED 6-piston Brembo caliper (stationary!)
    const caliper = new THREE.Mesh(
      createBrakeCaliperGeometry(rotorR, 0.088, 1.08),
      caliperRedMat
    );
    caliper.rotation.x = isFront ? 0.12 : Math.PI - 0.12;
    caliper.position.x = lipSign * width * 0.06;

    if (pivotName) {
      const pivot = new THREE.Group();
      pivot.name = pivotName;
      pivot.position.set(x, radius, z);
      pivot.add(wheelGroup);
      pivot.add(caliper);
      root.add(pivot);
    } else {
      const anchor = new THREE.Group();
      anchor.position.set(x, radius, z);
      anchor.add(wheelGroup);
      anchor.add(caliper);
      root.add(anchor);
    }
  };

  buildWheel('steer_fl', 'wheel_fl', -0.84, -1.40, 0.360, 0.26, true, true);
  buildWheel('steer_fr', 'wheel_fr', 0.84, -1.40, 0.360, 0.26, false, true);
  buildWheel(null, 'wheel_rl', -0.92, 1.36, 0.390, 0.35, true, false);
  buildWheel(null, 'wheel_rr', 0.92, 1.36, 0.390, 0.35, false, false);

  return root;
}

export function extractCarRig(root: THREE.Group): CarModelRig {
  const find = (name: string) => root.getObjectByName(name) as THREE.Group;
  return {
    root,
    chassis: find('chassis') ?? root,
    steerFL: find('steer_fl'),
    steerFR: find('steer_fr'),
    wheelFL: find('wheel_fl'),
    wheelFR: find('wheel_fr'),
    wheelRL: find('wheel_rl'),
    wheelRR: find('wheel_rr'),
    gunLeft: find('gun_left'),
    gunRight: find('gun_right'),
    muzzleLeft: root.getObjectByName('muzzle_left') ?? root,
    muzzleRight: root.getObjectByName('muzzle_right') ?? root,
    exhaustLeft: root.getObjectByName('exhaust_left') ?? root,
    exhaustRight: root.getObjectByName('exhaust_right') ?? root,
    flameLeft: find('flame_left'),
    flameRight: find('flame_right'),
    spoiler: find('spoiler'),
  };
}
