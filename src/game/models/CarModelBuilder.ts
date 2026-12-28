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

  // --- Physically Calibrated PBR Materials ---
  const paintMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarPaintBlue',
    color: new THREE.Color(0x0c59f0),
    metalness: 0.66,
    roughness: 0.18,
    normalMap: tex.flakeNormal ?? null,
    normalScale: new THREE.Vector2(0.018, 0.018),
    clearcoat: 1.0,
    clearcoatRoughness: 0.078,
    clearcoatRoughnessMap: tex.clearcoatRoughness ?? null,
    ior: 1.54,
    reflectivity: 0.94,
    envMapIntensity: 1.15,
    iridescence: 0.06,
    iridescenceIOR: 1.38,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarCarbon',
    color: new THREE.Color(tex.carbonMap ? 0x7c8490 : 0x161920),
    map: tex.carbonMap ?? null,
    normalMap: tex.carbonNormal ?? null,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap: tex.carbonRoughness ?? null,
    metalness: 0.18,
    roughness: 0.48,
    clearcoat: 0.46,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.55,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarGlossBlack',
    color: new THREE.Color(0x080a0e),
    metalness: 0.22,
    roughness: 0.12,
    clearcoat: 0.88,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.05,
  });

  const matteWellMat = new THREE.MeshStandardMaterial({
    name: 'HypercarInnerWell',
    color: new THREE.Color(0x06070a),
    metalness: 0.04,
    roughness: 0.94,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarGlass',
    color: new THREE.Color(0x091322),
    metalness: 0.06,
    roughness: 0.045,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.84,
    ior: 1.52,
    envMapIntensity: 1.25,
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
    color: new THREE.Color(0x20252e),
    metalness: 0.90,
    roughness: 0.26,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    name: 'HypercarTitanium',
    color: new THREE.Color(0x747e8f),
    metalness: 0.95,
    roughness: 0.20,
  });

  const heatTitaniumMat = new THREE.MeshStandardMaterial({
    name: 'HypercarExhaustTitanium',
    color: new THREE.Color(tex.titaniumHeatMap ? 0xffffff : 0x5c7299),
    map: tex.titaniumHeatMap ?? null,
    metalness: 0.94,
    roughness: 0.18,
  });

  const exhaustBoreMat = new THREE.MeshStandardMaterial({
    name: 'HypercarExhaustBore',
    color: new THREE.Color(0x06080c),
    emissive: new THREE.Color(0x0a3880),
    emissiveIntensity: 0.12,
    roughness: 0.65,
    metalness: 0.35,
  });

  const drlWhiteMat = new THREE.MeshStandardMaterial({
    name: 'HypercarDRLWhite',
    color: new THREE.Color(0xf8fcff),
    emissive: new THREE.Color(0xdff4ff),
    emissiveIntensity: 2.05,
    roughness: 0.10,
  });

  const amberMarkerMat = new THREE.MeshStandardMaterial({
    name: 'HypercarAmberMarker',
    color: new THREE.Color(0xff9c24),
    emissive: new THREE.Color(0xff7e00),
    emissiveIntensity: 2.2,
    roughness: 0.14,
  });

  const redAccentMat = new THREE.MeshStandardMaterial({
    name: 'HypercarRedAccent',
    color: new THREE.Color(0xcc0818),
    emissive: new THREE.Color(0xff0016),
    emissiveIntensity: 1.55,
    roughness: 0.14,
  });

  const tailLedMat = new THREE.MeshStandardMaterial({
    name: 'HypercarTailLED',
    color: new THREE.Color(tex.taillightLensMap ? 0xffffff : 0xe61020),
    map: tex.taillightLensMap ?? null,
    emissive: new THREE.Color(0xe60c1c),
    emissiveMap: tex.taillightLensMap ?? null,
    emissiveIntensity: 2.3,
    roughness: 0.12,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    name: 'HypercarGoldCap',
    color: new THREE.Color(0xe4b83e),
    metalness: 0.94,
    roughness: 0.22,
  });

  const caliperRedMat = new THREE.MeshPhysicalMaterial({
    name: 'HypercarCaliperRed',
    color: new THREE.Color(0xe0121e),
    metalness: 0.26,
    roughness: 0.17,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    name: 'HypercarRimBlack',
    color: new THREE.Color(0x1b2029),
    metalness: 0.90,
    roughness: 0.24,
  });

  const rimLipMat = new THREE.MeshStandardMaterial({
    name: 'HypercarRimMachined',
    color: new THREE.Color(0x525a68),
    metalness: 0.92,
    roughness: 0.22,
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
  // 2. Sculpted V-Nose Center Hood, Upper Fascia Brow & Dual Carbon Extractor Ducts
  // ===========================================================================
  // Swept central electric-blue nose spine plunging cleanly to sharp V-tip at z = -2.41
  const centerHoodGeo = createLoftSurface(
    [
      [[-0.14, 0.305, -2.39], [0.0, 0.312, -2.415], [0.14, 0.305, -2.39]],
      [[-0.25, 0.388, -2.14], [0.0, 0.402, -2.19], [0.25, 0.388, -2.14]],
      [[-0.22, 0.478, -1.80], [0.0, 0.492, -1.83], [0.22, 0.478, -1.80]],
      [[-0.22, 0.562, -1.40], [0.0, 0.576, -1.41], [0.22, 0.562, -1.40]],
      [[-0.48, 0.630, -0.96], [0.0, 0.642, -0.98], [0.48, 0.630, -0.96]],
    ],
    22,
    12,
    { creaseDeg: 34, uvScale: 1.5, outwardHint: [0, 1, -0.15] }
  );
  const centerHoodMesh = new THREE.Mesh(centerHoodGeo, paintMat);
  centerHoodMesh.castShadow = true;
  centerHoodMesh.receiveShadow = true;
  chassis.add(centerHoodMesh);

  // Full upper sculpted front nose fascia connecting center beak straight across to fender corners
  const noseBrowR = createLoftSurface(
    [
      [[0.12, 0.306, -2.39], [0.36, 0.335, -2.31], [0.58, 0.368, -2.19], [0.80, 0.398, -2.05]],
      [[0.22, 0.390, -2.15], [0.44, 0.420, -2.10], [0.66, 0.445, -2.02], [0.88, 0.475, -1.92]],
      [[0.20, 0.472, -1.84], [0.42, 0.495, -1.82], [0.66, 0.562, -1.78], [0.88, 0.618, -1.74]],
    ],
    16,
    14,
    { creaseDeg: 36, uvScale: 1.5, outwardHint: [0.15, 1, -0.3] }
  );
  addSymMesh(chassis, noseBrowR, paintMat, true, true);

  // Outer sculpted hood shoulder deck bridging smoothly from nose brow all the way back to cowl & fender!
  const hoodBridgeR = createLoftSurface(
    [
      [[0.46, 0.440, -2.06], [0.68, 0.495, -1.98], [0.89, 0.540, -1.88]],
      [[0.52, 0.505, -1.82], [0.71, 0.580, -1.78], [0.90, 0.648, -1.72]],
      [[0.52, 0.580, -1.42], [0.70, 0.652, -1.40], [0.89, 0.720, -1.38]],
      [[0.44, 0.628, -0.96], [0.68, 0.654, -0.95], [0.90, 0.674, -0.94]],
    ],
    20,
    12,
    { creaseDeg: 38, uvScale: 1.5, outwardHint: [0.1, 1, 0] }
  );
  addSymMesh(chassis, hoodBridgeR, paintMat, true, true);

  // Solid lower hood duct tray floor (textured radiator grille) nestled cleanly below center & outer hood
  const ductFloorR = createLoftSurface(
    [
      [[0.16, 0.415, -1.96], [0.39, 0.425, -1.94], [0.58, 0.450, -1.90]],
      [[0.18, 0.510, -1.44], [0.39, 0.510, -1.44], [0.58, 0.522, -1.42]],
      [[0.24, 0.598, -1.00], [0.43, 0.604, -1.00], [0.60, 0.610, -1.00]],
    ],
    14,
    8,
    { creaseDeg: 30, uvScale: 3.4, outwardHint: [0, 1, -0.15] }
  );
  addSymMesh(chassis, ductFloorR, grilleMat);

  // Dark inner hood valley pan sealing underneath hood extractor ducts
  // NOTE: In right-handed Three.js, NEGATIVE rotation.x tilts -Z (front) DOWNWARD along the nose slope!
  const hoodUnderPan = new THREE.Mesh(
    new RoundedBoxGeometry(1.18, 0.04, 1.00, 1, 0.01),
    matteWellMat
  );
  hoodUnderPan.position.set(0, 0.495, -1.44);
  hoodUnderPan.rotation.x = -0.19;
  chassis.add(hoodUnderPan);

  // Sleek recessed 2x2 twill carbon-fibre hood extractor surrounds & angled aero vanes!
  [-1, 1].forEach((side) => {
    const sideFrameOuter = new THREE.Mesh(
      new RoundedBoxGeometry(0.064, 0.022, 0.78, 2, 0.007),
      carbonMat
    );
    sideFrameOuter.position.set(side * 0.555, 0.548, -1.44);
    sideFrameOuter.rotation.x = -0.18;
    sideFrameOuter.rotation.y = side * -0.05;
    chassis.add(sideFrameOuter);

    const sideFrameInner = new THREE.Mesh(
      new RoundedBoxGeometry(0.052, 0.020, 0.76, 2, 0.006),
      carbonMat
    );
    sideFrameInner.position.set(side * 0.215, 0.538, -1.44);
    sideFrameInner.rotation.x = -0.18;
    sideFrameInner.rotation.y = side * -0.02;
    chassis.add(sideFrameInner);

    // Three sleek recessed carbon extractor louvers spanning across the center-side duct
    for (let k = 0; k < 3; k++) {
      const zOff = -1.70 + k * 0.24;
      const yOff = 0.492 + k * 0.044;
      const louver = new THREE.Mesh(
        new RoundedBoxGeometry(0.32, 0.014, 0.052, 2, 0.004),
        carbonMat
      );
      louver.position.set(side * 0.385, yOff, zOff);
      louver.rotation.x = -0.34;
      louver.rotation.y = side * -0.08;
      chassis.add(louver);
    }

    // Center carbon cowl panel flush ahead of windshield
    const cowlWing = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, 0.022, 0.18, 2, 0.006),
      carbonMat
    );
    cowlWing.position.set(side * 0.33, 0.625, -0.96);
    cowlWing.rotation.x = -0.12;
    cowlWing.rotation.y = side * -0.08;
    chassis.add(cowlWing);

    // Signature thin crimson fender brow slash vent behind Y-LED headlight
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.80, 0.578, -1.66],
            [side * 0.84, 0.628, -1.48],
            [side * 0.86, 0.662, -1.32],
          ],
          0.007,
          0.007,
          10,
          6
        ),
        redAccentMat
      )
    );
  });

  // Signature crimson illuminated edge strip along central hood heat-extractor mouth!
  const hoodRedStrip = new THREE.Mesh(
    new RoundedBoxGeometry(0.34, 0.014, 0.028, 2, 0.004),
    redAccentMat
  );
  hoodRedStrip.position.set(0, 0.498, -1.78);
  hoodRedStrip.rotation.x = -0.22;
  chassis.add(hoodRedStrip);

  // Flush Velocity Strike geometric shield badge on nose spine
  const badgePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.125), badgeMat);
  badgePlane.position.set(0, 0.365, -2.290);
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
  // 4. Aggressive V-Swept Carbon Front Splitter, Corner Ducts & Diagonal Aero Vanes
  // ===========================================================================
  const splitterGeo = createExtrudedXZ(
    [
      [-1.08, -2.14],
      [-0.90, -2.28],
      [-0.46, -2.41],
      [0.0, -2.46],
      [0.46, -2.41],
      [0.90, -2.28],
      [1.08, -2.14],
      [1.08, -1.80],
      [-1.08, -1.80],
    ],
    0.030,
    0.009,
    2.4
  );
  const splitterMesh = new THREE.Mesh(splitterGeo, carbonMat);
  splitterMesh.position.set(0, 0.130, 0);
  splitterMesh.castShadow = true;
  splitterMesh.receiveShadow = true;
  chassis.add(splitterMesh);

  // Signature razor-sharp crimson LED pin-stripe tracing the V-swept front splitter edge!
  chassis.add(
    new THREE.Mesh(
      createSweptBar(
        [
          [-1.085, 0.134, -2.14],
          [-0.90, 0.134, -2.285],
          [-0.46, 0.134, -2.415],
          [0.0, 0.134, -2.465],
          [0.46, 0.134, -2.415],
          [0.90, 0.134, -2.285],
          [1.085, 0.134, -2.14],
        ],
        0.0065,
        0.0075,
        36,
        6
      ),
      redAccentMat
    )
  );

  // Deep recessed front radiator grille mouth strictly underneath nose brow
  const frontRadiator = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.18, 0.08),
    grilleMat
  );
  frontRadiator.position.set(0, 0.23, -2.08);
  chassis.add(frontRadiator);

  // Subtle horizontal splitter bar + 4 recessed short vertical carbon divider fins
  const centerBar = new THREE.Mesh(
    new RoundedBoxGeometry(0.98, 0.018, 0.11, 2, 0.006),
    carbonMat
  );
  centerBar.position.set(0, 0.200, -2.25);
  chassis.add(centerBar);

  [-0.34, -0.115, 0.115, 0.34].forEach((fx) => {
    const fin = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-2.30, 0.140],
          [-2.08, 0.140],
          [-2.08, 0.275],
          [-2.24, 0.260],
        ],
        0.018,
        0.005,
        3.0
      ),
      carbonMat
    );
    fin.position.set(fx, 0, 0);
    chassis.add(fin);
  });

  // Dramatic corner intake carbon winglets, diagonal intake ramps & painted outer cheek strakes!
  [-1, 1].forEach((side) => {
    // Low swept carbon front splitter endplate winglet (along Z, zero wrong rotations!)
    const winglet = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-2.14, 0.140],
          [-1.80, 0.140],
          [-1.80, 0.295],
          [-1.96, 0.265],
          [-2.10, 0.185],
        ],
        0.020,
        0.006,
        3.0
      ),
      carbonMat
    );
    winglet.position.set(side * 1.072, 0, 0);
    winglet.rotation.z = side * -0.06;
    chassis.add(winglet);

    // Thin crimson accent pin-stripe tracing front corner winglet leading edge
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 1.085, 0.148, -2.11],
            [side * 1.085, 0.258, -1.96],
            [side * 1.080, 0.292, -1.80],
          ],
          0.006,
          0.007,
          10,
          6
        ),
        redAccentMat
      )
    );

    // Diagonal red LED accent strip inside outer front brake-duct cavity
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.68, 0.155, -2.22],
            [side * 0.80, 0.215, -2.18],
            [side * 0.90, 0.275, -2.12],
          ],
          0.0065,
          0.007,
          8,
          6
        ),
        redAccentMat
      )
    );

    // Bold diagonal woven-carbon intake ramp/vane sweeping from lower headlight beak down to splitter!
    const vaneR = createLoftSurface(
      [
        [[0.46, 0.305, -2.28], [0.43, 0.245, -2.21], [0.42, 0.145, -2.14]],
        [[0.68, 0.255, -2.24], [0.66, 0.200, -2.14], [0.66, 0.145, -2.06]],
        [[0.92, 0.160, -2.16], [0.91, 0.155, -2.06], [0.90, 0.145, -1.96]],
      ],
      10,
      8,
      { creaseDeg: 32, uvScale: 2.8, outwardHint: [0.35, 0.45, -0.82] }
    );
    const vaneMesh = new THREE.Mesh(
      side > 0 ? vaneR : mirrorGeometryX(vaneR),
      carbonMat
    );
    vaneMesh.castShadow = true;
    chassis.add(vaneMesh);

    // Crisp flush painted outer corner cheek blade welded seamlessly into front bumper corner!
    const cheekBladeR = createLoftSurface(
      [
        [[0.94, 0.378, -1.98], [1.015, 0.365, -1.95]],
        [[0.985, 0.280, -2.06], [1.048, 0.270, -2.02]],
        [[1.025, 0.165, -2.14], [1.072, 0.165, -2.06]],
      ],
      8,
      4,
      { creaseDeg: 34, uvScale: 1.5, outwardHint: [0.55, 0.15, -0.82] }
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

  // Sleek low-profile tapered woven-carbon roof air scoop (axis-safe YZ extrusion!)
  const roofScoop = new THREE.Mesh(
    createExtrudedYZ(
      [
        [-0.02, 1.072],
        [0.54, 1.005],
        [0.44, 1.078],
        [0.02, 1.132],
      ],
      0.22,
      0.012,
      2.8
    ),
    carbonMat
  );
  roofScoop.position.set(0, 0, 0);
  chassis.add(roofScoop);

  const scoopInlet = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.042, 0.04), matteWellMat);
  scoopInlet.position.set(0, 1.106, -0.005);
  chassis.add(scoopInlet);

  // Sleek carbon A-pillars, roofline rails, side window beltline & sharp wing mirrors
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
          0.026,
          0.022,
          24,
          8
        ),
        carbonMat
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
          0.016,
          0.014,
          14,
          8
        ),
        glossBlackMat
      )
    );

    // Swept carbon mirror stalk + sleek electric-blue mirror blade
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 0.85, 0.695, -0.56],
            [side * 0.98, 0.760, -0.54],
            [side * 1.08, 0.782, -0.50],
          ],
          0.014,
          0.020,
          10,
          8
        ),
        carbonMat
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
  // 7. Sculpted Angled Side Doors, Seamless Carbon Intake Throat & Side Skirts
  // ===========================================================================
  // Dramatic Lamborghini-style swept door panel raking back cleanly into the sculpted intake!
  const doorSkinR = createLoftSurface(
    [
      [[0.85, 0.672, -0.96], [1.04, 0.560, -0.96], [1.055, 0.19, -0.96]],
      [[0.82, 0.694, -0.44], [0.955, 0.520, -0.46], [0.995, 0.18, -0.45]],
      [[0.785, 0.718, 0.04], [0.875, 0.510, 0.06], [0.935, 0.175, -0.02]],
      [[0.735, 0.758, 0.50], [0.76, 0.515, 0.44], [0.80, 0.185, 0.16]],
    ],
    20,
    12,
    { creaseDeg: 40, uvScale: 1.5, outwardHint: [1, 0.15, 0] }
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
    { creaseDeg: 35, uvScale: 1.5, outwardHint: [0.3, 1, 0] }
  );
  addSymMesh(chassis, doorSillR, paintMat, true, true);

  // Deep angular side air intake with SOLID sculpted carbon scoop throat (no floating gaps/tubes!)
  [-1, 1].forEach((side) => {
    // Deep matte honeycomb radiator backing wall sealing intake cavity completely
    const sideRad = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.56, 0.88),
      grilleMat
    );
    sideRad.position.set(side * 0.77, 0.46, 0.54);
    sideRad.rotation.y = side * 0.06;
    chassis.add(sideRad);

    // Solid sculpted carbon outer scoop shroud wall wrapping smoothly onto rear fender edge!
    const scoopWallR = createLoftSurface(
      [
        [[0.80, 0.17, 0.16], [0.96, 0.17, 0.24], [1.08, 0.18, 0.60], [1.115, 0.22, 0.96]],
        [[0.78, 0.46, 0.34], [0.94, 0.46, 0.46], [1.07, 0.47, 0.76], [1.120, 0.48, 0.98]],
        [[0.72, 0.76, 0.48], [0.88, 0.78, 0.60], [1.01, 0.79, 0.80], [1.07, 0.78, 0.99]],
      ],
      14,
      14,
      { creaseDeg: 36, uvScale: 2.6, outwardHint: [0.82, 0.15, -0.55] }
    );
    const scoopMesh = new THREE.Mesh(
      side > 0 ? scoopWallR : mirrorGeometryX(scoopWallR),
      carbonMat
    );
    scoopMesh.castShadow = true;
    chassis.add(scoopMesh);

    // Signature twin glowing crimson gill slats visible directly inside the open side intake mouth!
    [0.0, 0.11].forEach((off, gi) => {
      chassis.add(
        new THREE.Mesh(
          createSweptBar(
            [
              [side * (0.96 - gi * 0.03), 0.28, 0.44 + off],
              [side * (0.95 - gi * 0.03), 0.48, 0.49 + off],
              [side * (0.93 - gi * 0.03), 0.68, 0.44 + off],
            ],
            0.0085,
            0.0095,
            10,
            6
          ),
          redAccentMat
        )
      );
    });

    // Upper carbon brow lip bridging door rear crease smoothly over top of side intake into rear haunch!
    const browR = createLoftSurface(
      [
        [[0.66, 0.78, 0.44], [0.80, 0.80, 0.56], [0.96, 0.81, 0.74], [1.07, 0.79, 0.94]],
        [[0.62, 0.79, 0.68], [0.76, 0.82, 0.78], [0.92, 0.83, 0.92], [1.06, 0.81, 1.06]],
      ],
      10,
      12,
      { creaseDeg: 36, uvScale: 1.5, outwardHint: [0.25, 0.96, 0] }
    );
    const browMesh = new THREE.Mesh(
      side > 0 ? browR : mirrorGeometryX(browR),
      paintMat
    );
    browMesh.castShadow = true;
    chassis.add(browMesh);

    // Sleek diagonal carbon aero splitter vane recessed tightly INSIDE intake mouth!
    const intVane = new THREE.Mesh(
      createExtrudedYZ(
        [
          [0.34, 0.41],
          [0.84, 0.55],
          [0.84, 0.58],
          [0.34, 0.44],
        ],
        0.16,
        0.006,
        2.8
      ),
      carbonMat
    );
    intVane.position.set(side * 0.90, 0, 0);
    chassis.add(intVane);

    // Longitudinal full-length woven carbon aero side skirt blade in XZ plane
    const skirtGeo = createExtrudedXZ(
      side > 0
        ? [[0.76, -0.96], [1.10, -0.94], [1.13, 0.94], [0.76, 0.96]]
        : [[-1.10, -0.94], [-0.76, -0.96], [-0.76, 0.96], [-1.13, 0.94]],
      0.036,
      0.009,
      2.4
    );
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(0, 0.135, 0);
    skirt.castShadow = true;
    chassis.add(skirt);

    // Sleek upturned rear side-skirt winglet fin hugging flush onto skirt edge ahead of rear wheel
    const skirtFinRear = new THREE.Mesh(
      createExtrudedYZ(
        [
          [0.54, 0.145],
          [0.92, 0.145],
          [0.91, 0.305],
          [0.68, 0.235],
          [0.54, 0.180],
        ],
        0.022,
        0.006,
        2.8
      ),
      carbonMat
    );
    skirtFinRear.position.set(side * 1.118, 0, 0);
    skirtFinRear.rotation.z = side * -0.06;
    chassis.add(skirtFinRear);

    // Compact front side-skirt strake just behind front wheel
    const skirtFinFront = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-0.94, 0.145],
          [-0.72, 0.145],
          [-0.74, 0.230],
          [-0.94, 0.190],
        ],
        0.020,
        0.005,
        2.8
      ),
      carbonMat
    );
    skirtFinFront.position.set(side * 1.092, 0, 0);
    chassis.add(skirtFinFront);

    // Signature crisp crimson LED pin-stripe along outer carbon side skirt & winglet edge!
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 1.102, 0.140, -0.94],
            [side * 1.118, 0.140, 0.0],
            [side * 1.132, 0.140, 0.92],
          ],
          0.006,
          0.007,
          16,
          6
        ),
        redAccentMat
      )
    );
    chassis.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 1.130, 0.150, 0.56],
            [side * 1.128, 0.242, 0.70],
            [side * 1.125, 0.302, 0.90],
          ],
          0.0055,
          0.006,
          8,
          6
        ),
        redAccentMat
      )
    );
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

  // 6 sleek angled woven-carbon louvers down the rear engine bay
  for (let i = 0; i < 6; i++) {
    const w = 0.86 - i * 0.032;
    const louver = new THREE.Mesh(
      new RoundedBoxGeometry(w, 0.016, 0.085, 2, 0.005),
      carbonMat
    );
    louver.position.set(0, 0.860 - i * 0.022, 0.88 + i * 0.16);
    louver.rotation.x = 0.28;
    chassis.add(louver);
  }

  // Sleek low-profile central carbon aero dorsal spine fin tapering smoothly down engine deck
  const dorsalFin = new THREE.Mesh(
    createExtrudedYZ(
      [
        [0.52, 0.960],
        [1.92, 0.785],
        [1.82, 0.840],
        [0.52, 1.045],
      ],
      0.022,
      0.006,
      2.8
    ),
    carbonMat
  );
  chassis.add(dorsalFin);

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

  // Sculpted carbon rear diffuser + 6 slim tapered ground-effect strakes + recessed F1 rain light
  const diffuserDeck = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.044, 0.68, 3, 0.015), carbonMat);
  diffuserDeck.position.set(0, 0.25, 2.05);
  diffuserDeck.rotation.x = -0.25;
  diffuserDeck.castShadow = true;
  chassis.add(diffuserDeck);

  const diffuserFrame = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.034, 0.22, 2, 0.010), carbonMat);
  diffuserFrame.position.set(0, 0.355, 2.28);
  chassis.add(diffuserFrame);

  [-0.78, -0.50, -0.24, 0.24, 0.50, 0.78].forEach((fx) => {
    const fin = new THREE.Mesh(
      createExtrudedYZ(
        [
          [1.88, 0.145],
          [2.32, 0.265],
          [2.30, 0.355],
          [1.88, 0.215],
        ],
        0.020,
        0.005,
        2.8
      ),
      carbonMat
    );
    fin.position.set(fx, 0, 0);
    chassis.add(fin);
  });

  // Recessed triangular F1 rain light mounted inside center diffuser housing (never floating!)
  const rainBacking = new THREE.Mesh(
    new RoundedBoxGeometry(0.16, 0.12, 0.08, 2, 0.015),
    carbonMat
  );
  rainBacking.position.set(0, 0.285, 2.27);
  chassis.add(rainBacking);

  const rainLight = new THREE.Mesh(
    createExtrudedXY(
      [
        [-0.044, 0.325],
        [0.044, 0.325],
        [0.0, 0.250],
      ],
      0.024,
      0.005,
      1.0
    ),
    tailLedMat
  );
  rainLight.position.set(0, 0, 2.312);
  chassis.add(rainLight);

  // Sleek low-profile high-mount carbon rear wing matching reference silhouette!
  const spoiler = new THREE.Group();
  spoiler.name = 'spoiler';
  spoiler.position.set(0, 0.89, 2.00);

  const mainWing = new THREE.Mesh(createWingAirfoilGeometry(2.02), carbonMat);
  mainWing.position.set(0, 0.16, 0.08);
  mainWing.rotation.x = -0.10;
  mainWing.castShadow = true;
  spoiler.add(mainWing);

  // Sculpted angled swept trapezoidal carbon endplates (zero barn doors!)
  [-1, 1].forEach((side) => {
    const endplate = new THREE.Mesh(
      createExtrudedYZ(
        [
          [-0.14, 0.05],
          [0.24, 0.08],
          [0.34, 0.25],
          [0.06, 0.26],
          [-0.10, 0.17],
        ],
        0.022,
        0.006,
        2.8
      ),
      carbonMat
    );
    endplate.position.set(side * 1.012, 0, 0);
    endplate.rotation.z = side * -0.08;
    endplate.castShadow = true;
    spoiler.add(endplate);

    const stripe = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.016, 0.28, 2, 0.005), paintMat);
    stripe.position.set(side * 1.022, 0.19, 0.10);
    stripe.rotation.x = -0.08;
    spoiler.add(stripe);

    // Glowing crimson accent tracing outer trailing/lower edge of rear carbon wing endplate!
    spoiler.add(
      new THREE.Mesh(
        createSweptBar(
          [
            [side * 1.026, 0.056, -0.12],
            [side * 1.026, 0.084, 0.23],
            [side * 1.026, 0.246, 0.33],
          ],
          0.006,
          0.007,
          12,
          6
        ),
        redAccentMat
      )
    );
  });

  // Swept tapered swan-neck / pedestal carbon pylons anchored deeply inside engine deck valley!
  const pylonGeo = createExtrudedYZ(
    [
      [-0.26, -0.22],
      [-0.04, -0.22],
      [0.14, 0.17],
      [0.02, 0.18],
      [-0.12, -0.02],
    ],
    0.030,
    0.007,
    2.8
  );
  [-0.36, 0.36].forEach((px) => {
    const pylon = new THREE.Mesh(pylonGeo, carbonMat);
    pylon.position.set(px, 0, 0);
    pylon.castShadow = true;
    spoiler.add(pylon);
  });
  chassis.add(spoiler);

  // ===========================================================================
  // 10. DUAL HEAVY SINGLE-BORE HOOD AUTOCANNONS (Exact Reference Match!)
  //     - Fixed integrated carbon mounting cradles welded onto hood shoulders
  //       with dual glowing red vent slits directly behind each headlight
  //     - Recoiling chunky gunmetal/carbon receiver housings + red status strips
  //     - Thick fluted single-bore barrels + slotted muzzle brakes
  //     - Elevated/spaced symmetrically so BOTH read clearly from chase & front!
  // ===========================================================================
  const buildHeavyCannonAssembly = (
    name: string,
    muzzleName: string,
    x: number,
    side: number
  ) => {
    // 1. Fixed sculpted carbon hood mounting cradle / recoil sled (does NOT recoil!)
    const cradle = new THREE.Group();
    cradle.position.set(x, 0.590, -1.32);

    // Sloped flush carbon base pad embedded straight into hood shoulder deck
    const basePad = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.072, 0.72, 3, 0.020),
      carbonMat
    );
    basePad.rotation.x = -0.17;
    basePad.position.set(0, -0.012, -0.04);
    basePad.castShadow = true;
    cradle.add(basePad);

    // Side carbon armor cheek rails cradling the upper heavy cannon housing
    [-0.095, 0.095].forEach((ox) => {
      const cheek = new THREE.Mesh(
        new RoundedBoxGeometry(0.032, 0.075, 0.44, 2, 0.009),
        carbonMat
      );
      cheek.position.set(ox, 0.046, 0.06);
      cradle.add(cheek);
    });

    // Twin front recessed glowing crimson vent strips embedded in the cradle apron (signature detail!)
    const apronLight = new THREE.Mesh(
      new RoundedBoxGeometry(0.145, 0.016, 0.055, 2, 0.005),
      redAccentMat
    );
    apronLight.position.set(0, 0.002, -0.355);
    apronLight.rotation.x = -0.26;
    cradle.add(apronLight);

    const apronSlot2 = new THREE.Mesh(
      new RoundedBoxGeometry(0.11, 0.012, 0.042, 2, 0.004),
      redAccentMat
    );
    apronSlot2.position.set(0, 0.038, -0.245);
    apronSlot2.rotation.x = -0.22;
    cradle.add(apronSlot2);

    chassis.add(cradle);

    // 2. Recoiling heavy autocannon upper assembly (exact name & z=-1.24 baseline for PlayerCar!)
    const gun = new THREE.Group();
    gun.name = name;
    gun.position.set(x, 0.720, -1.24);

    // Twin heavy hydraulic steel recoil struts seating receiver directly onto cradle
    [-0.052, 0.052].forEach((sx) => {
      const strut = new THREE.Mesh(
        new RoundedBoxGeometry(0.028, 0.13, 0.24, 2, 0.006),
        gunMetalMat
      );
      strut.position.set(sx, -0.075, -0.02);
      gun.add(strut);
    });

    // Chunky armored main cylindrical gunmetal receiver drum
    const receiverCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.070, 0.36, 20).rotateX(Math.PI / 2),
      gunMetalMat
    );
    receiverCore.castShadow = true;
    gun.add(receiverCore);

    // Top & outer-flank beveled carbon-fibre receiver armor cowls
    const topArmor = new THREE.Mesh(
      new RoundedBoxGeometry(0.118, 0.042, 0.32, 2, 0.012),
      carbonMat
    );
    topArmor.position.set(0, 0.058, 0.02);
    topArmor.castShadow = true;
    gun.add(topArmor);

    const sideArmor = new THREE.Mesh(
      new RoundedBoxGeometry(0.162, 0.074, 0.26, 2, 0.014),
      gunMetalMat
    );
    sideArmor.position.set(0, 0.002, 0.04);
    gun.add(sideArmor);

    // Machined metallic clamping collars around the receiver housing
    [-0.14, -0.02, 0.11].forEach((cz) => {
      const clamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.026, 20).rotateX(Math.PI / 2),
        titaniumMat
      );
      clamp.position.set(0, 0, cz);
      gun.add(clamp);
    });

    // Rear power/ammo breech cap visible directly from rear chase camera!
    const breechCap = new THREE.Mesh(
      new RoundedBoxGeometry(0.112, 0.098, 0.065, 2, 0.016),
      carbonMat
    );
    breechCap.position.set(0, 0.006, 0.195);
    gun.add(breechCap);

    // Small glowing crimson indicator strips on outer receiver flank & rear breech cap!
    const sideLed = new THREE.Mesh(
      new RoundedBoxGeometry(0.014, 0.022, 0.11, 2, 0.004),
      redAccentMat
    );
    sideLed.position.set(side * 0.084, 0.012, 0.04);
    gun.add(sideLed);

    const rearLed = new THREE.Mesh(
      new RoundedBoxGeometry(0.088, 0.022, 0.016, 2, 0.004),
      redAccentMat
    );
    rearLed.position.set(0, 0.024, 0.228);
    gun.add(rearLed);

    // Heavy stepped single-bore fluted gunmetal cannon barrel pointing strictly forward (-Z)
    const coolingSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.050, 0.056, 0.22, 20).rotateX(Math.PI / 2),
      gunMetalMat
    );
    coolingSleeve.position.set(0, -0.002, -0.28);
    coolingSleeve.castShadow = true;
    gun.add(coolingSleeve);

    // Mid-barrel machined collar ring
    const barrelRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.026, 20).rotateX(Math.PI / 2),
      titaniumMat
    );
    barrelRing.position.set(0, -0.002, -0.39);
    gun.add(barrelRing);

    // Main heavy forward gun barrel
    const mainBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.040, 0.044, 0.42, 20).rotateX(Math.PI / 2),
      gunMetalMat
    );
    mainBarrel.position.set(0, -0.002, -0.58);
    mainBarrel.castShadow = true;
    gun.add(mainBarrel);

    // Subtle longitudinal machined steel barrel ribs (fluting detail!)
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + Math.PI / 4;
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.011, 0.011, 0.34),
        titaniumMat
      );
      rib.position.set(Math.cos(a) * 0.040, Math.sin(a) * 0.040 - 0.002, -0.56);
      rib.rotation.z = a;
      gun.add(rib);
    }

    // Chunky chamfered slotted muzzle brake with machined titanium front rim & deep hollow bore
    const muzzleBrake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.048, 0.095, 18).rotateX(Math.PI / 2),
      gunMetalMat
    );
    muzzleBrake.position.set(0, -0.002, -0.805);
    gun.add(muzzleBrake);

    const muzzleLip = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.0085, 8, 20),
      titaniumMat
    );
    muzzleLip.position.set(0, -0.002, -0.852);
    gun.add(muzzleLip);

    const borePlug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.06, 16).rotateX(Math.PI / 2),
      matteWellMat
    );
    borePlug.position.set(0, -0.002, -0.835);
    gun.add(borePlug);

    const muzzle = new THREE.Object3D();
    muzzle.name = muzzleName;
    muzzle.position.set(0, -0.002, -0.885);
    gun.add(muzzle);

    chassis.add(gun);
  };

  buildHeavyCannonAssembly('gun_left', 'muzzle_left', -0.68, -1);
  buildHeavyCannonAssembly('gun_right', 'muzzle_right', 0.68, 1);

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
