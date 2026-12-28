import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  flakeNormal?: THREE.Texture;
  clearcoatRoughness?: THREE.Texture;
  tireRoughness?: THREE.Texture;
  tireNormal?: THREE.Texture;
  grilleMap?: THREE.Texture;
  brakeDiscMap?: THREE.Texture;
  titaniumHeatMap?: THREE.Texture;
}

/**
 * Generates a wide, aggressive, exotic mid-engine hypercar body shell using
 * longitudinal spline cross-sections with muscular flared wheel arches,
 * sculpted door waist tuck, sharp low nose, and recessed rear fascia deck.
 */
function createHypercarBodyGeometry(): THREE.BufferGeometry {
  // [z, halfWidth, bottomY, waistY, shoulderY, topY, crownWidthFactor]
  const stations: [number, number, number, number, number, number, number][] = [
    [-2.42, 0.84, 0.16, 0.28, 0.40, 0.37, 0.76], // sharp wide front nose lip
    [-2.14, 1.04, 0.16, 0.40, 0.56, 0.50, 0.80], // sculpted front nose & headlight brow
    [-1.42, 1.15, 0.17, 0.52, 0.78, 0.60, 0.82], // wide high muscular front wheel arches (encloses tire!)
    [-0.78, 1.06, 0.17, 0.50, 0.70, 0.66, 0.76], // front cowl / base of A-pillars
    [-0.12, 1.00, 0.17, 0.48, 0.67, 0.67, 0.74], // sculpted door waist tuck
    [0.58,  1.10, 0.17, 0.51, 0.78, 0.73, 0.76], // side intake flare into rear haunches
    [1.36,  1.19, 0.19, 0.57, 0.87, 0.78, 0.82], // extra-wide rear wheel arch haunches
    [1.98,  1.12, 0.24, 0.56, 0.82, 0.74, 0.84], // tapered rear fenders
    [2.34,  1.02, 0.32, 0.55, 0.75, 0.72, 0.86], // rear fascia frame (raised for diffuser cavity)
  ];

  const zVals = stations.map((s) => s[0]);
  const hwCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[1])));
  const byCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[2])));
  const wyCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[3])));
  const syCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[4])));
  const tyCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[5])));
  const cwCurve = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[6])));

  const numZ = 72;
  const ringPts = 48;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= numZ; i++) {
    const t = i / numZ;
    const z = THREE.MathUtils.lerp(zVals[0], zVals[zVals.length - 1], t);
    const hw = hwCurve.getPoint(t).y;
    const by = byCurve.getPoint(t).y;
    const wy = wyCurve.getPoint(t).y;
    const sy = syCurve.getPoint(t).y;
    const ty = tyCurve.getPoint(t).y;
    const cw = cwCurve.getPoint(t).y;

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const absS = Math.abs(sinA);

      let x = 0;
      let y = 0;
      if (cosA <= 0) {
        // Undertray curving crisply up to lower sill
        const v = -cosA;
        x = Math.sign(sinA) * hw * Math.pow(absS, 0.56);
        y = THREE.MathUtils.lerp(wy, by, Math.pow(v, 0.68));
      } else {
        // Sculpted side wall -> crisp arched fender crest -> gently dipped center valley (hood/engine bay)
        const v = cosA;
        const shoulderBump = Math.exp(-Math.pow((v - 0.42) / 0.28, 2)) * (sy - ty) * 1.15;
        const widthAtV = THREE.MathUtils.lerp(hw, hw * cw, Math.pow(v, 1.55));
        x = Math.sign(sinA) * widthAtV * Math.pow(absS, 0.72);
        // Outer fender shoulder stands higher than hood/engine centerline (real exotic look!)
        const crownY = THREE.MathUtils.lerp(wy, ty, Math.pow(v, 0.65));
        y = crownY + shoulderBump;
      }

      positions.push(x, y, z);
      uvs.push(j / ringPts, t);
    }
  }

  const stride = ringPts + 1;
  for (let i = 0; i < numZ; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  let geo: THREE.BufferGeometry = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sleek flush fastback greenhouse canopy loft (NO bulbous sphere dome!).
 * Sweeps sharply from windshield cowl up to a crisp low roof and fastback deck.
 */
function createFastbackCanopyGeometry(): THREE.BufferGeometry {
  // [z, halfWidth, baseY, peakY]
  const stations: [number, number, number, number][] = [
    [-0.95, 0.76, 0.61, 0.66], // windshield base tucked into cowl
    [-0.45, 0.74, 0.63, 0.99], // aggressive raked windshield
    [0.02,  0.69, 0.65, 1.12], // low roof peak
    [0.48,  0.62, 0.68, 1.07], // roof trailing edge
    [1.05,  0.48, 0.71, 0.89], // fastback rear glass tapering cleanly
    [1.58,  0.34, 0.72, 0.76], // rear deck blend
  ];

  const hwC = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[1])));
  const byC = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[2])));
  const pyC = new THREE.SplineCurve(stations.map((s) => new THREE.Vector2(s[0], s[3])));

  const numZ = 32;
  const ringPts = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= numZ; i++) {
    const t = i / numZ;
    const z = THREE.MathUtils.lerp(stations[0][0], stations[stations.length - 1][0], t);
    const hw = hwC.getPoint(t).y;
    const by = byC.getPoint(t).y;
    const py = pyC.getPoint(t).y;

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI; // upper half arch from right (+x) to left (-x)
      const x = Math.cos(a) * hw;
      const sinA = Math.sin(a);
      // Slightly flattened roof crown with crisp shoulder tumblehome
      const y = THREE.MathUtils.lerp(by, py, Math.pow(sinA, 0.72));
      positions.push(x, y, z);
      uvs.push(j / ringPts, t);
    }
  }

  const stride = ringPts + 1;
  for (let i = 0; i < numZ; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  let geo: THREE.BufferGeometry = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  return geo;
}

/**
 * True cambered carbon airfoil geometry for the swan-neck rear wing.
 */
function createAirfoilWingGeometry(span: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0.01);
  shape.quadraticCurveTo(0.0, 0.052, 0.20, 0.036); // slightly upturned trailing gurney flap
  shape.lineTo(0.20, 0.018);
  shape.quadraticCurveTo(0.0, 0.008, -0.18, -0.008);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: span,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.translate(0, 0, -span / 2);
  geo.rotateY(Math.PI / 2); // span along X, chord along Z
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smoothly curved, beveled LatheGeometry performance tire with rounded shoulder profile.
 */
function createSmoothTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.69;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(innerR, -hw * 0.86),
    new THREE.Vector2(radius * 0.84, -hw * 0.96),
    new THREE.Vector2(radius * 0.92, -hw),
    new THREE.Vector2(radius * 0.985, -hw * 0.90),
    new THREE.Vector2(radius, -hw * 0.66),
    new THREE.Vector2(radius, hw * 0.66),
    new THREE.Vector2(radius * 0.985, hw * 0.90),
    new THREE.Vector2(radius * 0.92, hw),
    new THREE.Vector2(radius * 0.84, hw * 0.96),
    new THREE.Vector2(innerR, hw * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted swept flying buttress connecting the roof trailing edge cleanly
 * back onto the wide muscular rear haunch (signature exotic hypercar silhouette).
 */
function createFlyingButtressGeometry(side: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.56, 1.04, 0.25),
    new THREE.Vector3(side * 0.66, 0.99, 0.72),
    new THREE.Vector3(side * 0.74, 0.89, 1.28),
    new THREE.Vector3(side * 0.78, 0.80, 1.88),
  ]);
  const geo = new THREE.TubeGeometry(curve, 24, 0.085, 12, false);
  // Flatten vertically into a crisp aerodynamic fin
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const t = THREE.MathUtils.clamp((pz - 0.25) / 1.63, 0, 1);
    const center = curve.getPoint(t);
    const dx = px - center.x;
    const dy = py - center.y;
    pos.setXYZ(i, center.x + dx * 0.92, center.y + dy * 0.42, pz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved swan-neck spoiler pylon swooping gracefully up from rear deck over the wing.
 */
function createSwanNeckPylonGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, 0);
  shape.quadraticCurveTo(-0.08, 0.16, 0.06, 0.30);
  shape.quadraticCurveTo(0.14, 0.36, 0.22, 0.31);
  shape.lineTo(0.18, 0.24);
  shape.quadraticCurveTo(0.06, 0.27, -0.02, 0.14);
  shape.lineTo(-0.08, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, -0.018);
  geo.rotateY(Math.PI / 2); // chord along Z
  geo.computeVertexNormals();
  return geo;
}

export function buildHypercarModel(tex: CarTextureSet = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'HypercarRoot';

  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  root.add(chassis);

  // --- Liquid-Smooth Deep Sapphire-Cobalt Metallic Hypercar Paint ---
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x062b88),
    metalness: 0.70,
    roughness: 0.26,
    normalMap: tex.flakeNormal ?? null,
    normalScale: new THREE.Vector2(0.010, 0.010),
    clearcoat: 1.0,
    clearcoatRoughness: 0.14,
    clearcoatRoughnessMap: tex.clearcoatRoughness ?? null,
    ior: 1.50,
    reflectivity: 0.82,
    envMapIntensity: 0.70,
  });

  // Gloss dark trim for window surrounds, rear recess & aero lips
  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x090c11),
    metalness: 0.20,
    roughness: 0.18,
    clearcoat: 0.55,
    clearcoatRoughness: 0.12,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x13171d),
    map: tex.carbonMap ?? null,
    normalMap: tex.carbonNormal ?? null,
    normalScale: new THREE.Vector2(0.24, 0.24),
    metalness: 0.24,
    roughness: 0.40,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x060d18),
    metalness: 0.10,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    transparent: true,
    opacity: 0.94,
    envMapIntensity: 1.05,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x07090d,
    map: tex.grilleMap ?? null,
    metalness: 0.38,
    roughness: 0.62,
  });

  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x222730,
    metalness: 0.88,
    roughness: 0.28,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x626b7a,
    metalness: 0.94,
    roughness: 0.22,
  });

  const heatTitaniumMat = new THREE.MeshStandardMaterial({
    color: tex.titaniumHeatMap ? 0xffffff : 0x5c6d8e,
    map: tex.titaniumHeatMap ?? null,
    metalness: 0.92,
    roughness: 0.20,
  });

  const brushedAlumMat = new THREE.MeshStandardMaterial({
    color: 0xb4bcc8,
    metalness: 0.90,
    roughness: 0.30,
  });

  const rimAccentMat = new THREE.MeshStandardMaterial({
    color: 0x1678f2,
    emissive: new THREE.Color(0x0a4aa8),
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.20,
  });

  const exhaustInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x06080d,
    emissive: new THREE.Color(0x0f62d6),
    emissiveIntensity: 0.55,
    roughness: 0.45,
    metalness: 0.4,
  });

  const whiteLedMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: new THREE.Color(0xcceeff),
    emissiveIntensity: 2.2,
    roughness: 0.12,
  });

  const blueLedMat = new THREE.MeshStandardMaterial({
    color: 0x1ca8ff,
    emissive: new THREE.Color(0x0080ff),
    emissiveIntensity: 1.8,
    roughness: 0.16,
  });

  const tailLedMat = new THREE.MeshStandardMaterial({
    color: 0xd91224,
    emissive: new THREE.Color(0xcf0d1e),
    emissiveIntensity: 2.0,
    roughness: 0.14,
  });

  // --- 1. Sculpted Lofted Monocoque Body Shell ---
  const bodyMesh = new THREE.Mesh(createHypercarBodyGeometry(), paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);

  // Sleek low fastback glass canopy (zero bubble dome!)
  const canopyMesh = new THREE.Mesh(createFastbackCanopyGeometry(), glassMat);
  canopyMesh.castShadow = true;
  chassis.add(canopyMesh);

  // Painted roof centerline spine tucked smoothly inside the fastback canopy crown
  const roofCap = new THREE.Mesh(
    new RoundedBoxGeometry(0.56, 0.048, 0.68, 4, 0.022),
    paintMat
  );
  roofCap.position.set(0, 1.09, 0.16);
  roofCap.rotation.x = 0.08;
  chassis.add(roofCap);

  // Flush structural carbon A-pillars hugging the exact fastback canopy surface (zero gap!)
  [-1, 1].forEach((side) => {
    const aPillarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.69, 0.66, -0.84),
      new THREE.Vector3(side * 0.63, 0.86, -0.44),
      new THREE.Vector3(side * 0.51, 1.04, -0.02),
    ]);
    const aPillar = new THREE.Mesh(
      new THREE.TubeGeometry(aPillarCurve, 14, 0.026, 8, false),
      carbonMat
    );
    chassis.add(aPillar);
  });

  // Subtle dark wheel-hub backplates tucked completely inside wheel rims (NO floating bicycle hoops!)
  [
    [-0.84, 0.37, -1.38, 0.24],
    [0.84, 0.37, -1.38, 0.24],
    [-0.86, 0.39, 1.38, 0.26],
    [0.86, 0.39, 1.38, 0.26],
  ].forEach(([wx, wy, wz, wr]) => {
    const backplate = new THREE.Mesh(
      new THREE.CylinderGeometry(wr, wr, 0.06, 20).rotateZ(Math.PI / 2),
      glossBlackMat
    );
    backplate.position.set(wx, wy, wz);
    chassis.add(backplate);
  });

  // Sculpted front center splitter nose bridge pillar & hood power-dome crease
  const nosePillar = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.20, 0.26, 3, 0.03),
    paintMat
  );
  nosePillar.position.set(0, 0.25, -2.26);
  chassis.add(nosePillar);

  [-0.24, 0.24].forEach((cx) => {
    const crease = new THREE.Mesh(
      new RoundedBoxGeometry(0.06, 0.03, 0.92, 2, 0.014),
      paintMat
    );
    crease.position.set(cx, 0.50, -1.52);
    crease.rotation.x = 0.16;
    crease.rotation.y = cx < 0 ? 0.12 : -0.12;
    chassis.add(crease);
  });

  // Carbon roof intake scoop integrated seamlessly onto roof peak
  const roofScoop = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.075, 0.54, 4, 0.025),
    glossBlackMat
  );
  roofScoop.position.set(0, 1.13, 0.34);
  roofScoop.rotation.x = -0.10;
  chassis.add(roofScoop);

  // Twin sculpted painted flying buttresses sweeping back to rear haunches
  [-1, 1].forEach((side) => {
    const buttress = new THREE.Mesh(createFlyingButtressGeometry(side), paintMat);
    buttress.castShadow = true;
    chassis.add(buttress);
  });

  // Recessed dark louvered mid-engine bay deck between the flying buttresses
  const engineGlass = new THREE.Mesh(
    new RoundedBoxGeometry(0.84, 0.04, 1.02, 3, 0.015),
    glossBlackMat
  );
  engineGlass.position.set(0, 0.80, 1.24);
  engineGlass.rotation.x = 0.11;
  chassis.add(engineGlass);

  for (let i = 0; i < 6; i++) {
    const louver = new THREE.Mesh(
      new RoundedBoxGeometry(0.76 - i * 0.03, 0.022, 0.075, 2, 0.008),
      carbonMat
    );
    louver.position.set(0, 0.87 - i * 0.018, 0.92 + i * 0.14);
    louver.rotation.x = 0.34;
    chassis.add(louver);
  }

  // Hood recessed aero heat-extractor vent
  const hoodVent = new THREE.Mesh(
    new RoundedBoxGeometry(0.72, 0.05, 0.52, 3, 0.02),
    grilleMat
  );
  hoodVent.position.set(0, 0.52, -1.42);
  hoodVent.rotation.x = 0.18;
  chassis.add(hoodVent);

  // --- 2. Sculpted Deep Side Intake Scoops & Carbon Side Skirts ---
  [-1, 1].forEach((side) => {
    const scoop = new THREE.Mesh(
      new RoundedBoxGeometry(0.16, 0.30, 0.84, 3, 0.04),
      grilleMat
    );
    scoop.position.set(side * 0.92, 0.43, 0.52);
    scoop.rotation.y = side * 0.14;
    chassis.add(scoop);

    const intakeBlade = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, 0.32, 0.065, 3, 0.02),
      carbonMat
    );
    intakeBlade.position.set(side * 0.99, 0.43, 0.18);
    intakeBlade.rotation.x = 0.24;
    chassis.add(intakeBlade);

    // Wide sculpted carbon side skirt blade
    const skirt = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, 0.05, 2.02, 3, 0.018),
      carbonMat
    );
    skirt.position.set(side * 1.05, 0.15, 0.02);
    chassis.add(skirt);

    const skirtFin = new THREE.Mesh(
      new RoundedBoxGeometry(0.05, 0.16, 0.32, 2, 0.014),
      carbonMat
    );
    skirtFin.position.set(side * 1.13, 0.21, 0.86);
    chassis.add(skirtFin);
  });

  // --- 3. Front Splitter, Grille, Canards & Sleek LED Headlights ---
  const frontGrille = new THREE.Mesh(
    new RoundedBoxGeometry(1.48, 0.14, 0.10, 3, 0.025),
    grilleMat
  );
  frontGrille.position.set(0, 0.24, -2.22);
  chassis.add(frontGrille);

  const splitter = new THREE.Mesh(
    new RoundedBoxGeometry(2.14, 0.048, 0.56, 4, 0.018),
    carbonMat
  );
  splitter.position.set(0, 0.14, -2.22);
  splitter.castShadow = true;
  chassis.add(splitter);

  [-1, 1].forEach((side) => {
    const canard = new THREE.Mesh(
      new RoundedBoxGeometry(0.05, 0.17, 0.42, 3, 0.015),
      carbonMat
    );
    canard.position.set(side * 1.06, 0.22, -2.20);
    canard.rotation.z = side * -0.18;
    chassis.add(canard);

    const fang = new THREE.Mesh(
      new RoundedBoxGeometry(0.032, 0.18, 0.05, 2, 0.01),
      blueLedMat
    );
    fang.position.set(side * 0.54, 0.25, -2.29);
    fang.rotation.z = side * 0.46;
    chassis.add(fang);

    const headBlade = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, 0.028, 0.12, 2, 0.01),
      whiteLedMat
    );
    headBlade.position.set(side * 0.72, 0.45, -2.14);
    headBlade.rotation.y = side * -0.26;
    headBlade.rotation.z = side * 0.08;
    chassis.add(headBlade);
  });

  // --- 4. Deep Recessed Exotic Rear Fascia, Chevron Blade Taillights & Sloped Diffuser ---
  // Gloss dark recessed rear bay background
  const rearCavity = new THREE.Mesh(
    new RoundedBoxGeometry(1.88, 0.36, 0.14, 3, 0.03),
    glossBlackMat
  );
  rearCavity.position.set(0, 0.56, 2.26);
  chassis.add(rearCavity);

  // Full-width sculpted painted upper rear deck lip framing the cavity
  const rearDeckLip = new THREE.Mesh(
    new RoundedBoxGeometry(1.94, 0.075, 0.22, 4, 0.025),
    paintMat
  );
  rearDeckLip.position.set(0, 0.75, 2.27);
  chassis.add(rearDeckLip);

  // Left & Right wide rear honeycomb heat extraction vents
  [-0.64, 0.64].forEach((vx) => {
    const rearVent = new THREE.Mesh(
      new RoundedBoxGeometry(0.56, 0.22, 0.06, 3, 0.015),
      grilleMat
    );
    rearVent.position.set(vx, 0.54, 2.32);
    chassis.add(rearVent);
  });

  // Recessed smoked taillight housings + precision-mitered crimson LED chevron signature (zero overshoot!)
  [-1, 1].forEach((side) => {
    const housing = new THREE.Mesh(
      new RoundedBoxGeometry(0.76, 0.10, 0.075, 3, 0.02),
      glossBlackMat
    );
    housing.position.set(side * 0.62, 0.67, 2.325);
    housing.rotation.z = side * -0.06;
    chassis.add(housing);

    // Swept upper LED blade meeting outer corner flush at x=±0.94, y=0.65
    const tailBlade = new THREE.Mesh(
      new RoundedBoxGeometry(0.64, 0.026, 0.045, 2, 0.01),
      tailLedMat
    );
    tailBlade.position.set(side * 0.62, 0.67, 2.352);
    tailBlade.rotation.z = side * -0.06;
    chassis.add(tailBlade);

    // Mitered angled corner return blade curving smoothly down to lower chevron
    const outerBlade = new THREE.Mesh(
      new RoundedBoxGeometry(0.026, 0.145, 0.045, 2, 0.01),
      tailLedMat
    );
    outerBlade.position.set(side * 0.92, 0.585, 2.352);
    outerBlade.rotation.z = side * 0.22;
    chassis.add(outerBlade);

    // Lower return chevron blade meeting outer corner cleanly (NO sticking out!)
    const lowerBlade = new THREE.Mesh(
      new RoundedBoxGeometry(0.26, 0.022, 0.045, 2, 0.008),
      tailLedMat
    );
    lowerBlade.position.set(side * 0.785, 0.525, 2.352);
    lowerBlade.rotation.z = side * 0.08;
    chassis.add(lowerBlade);

    // Painted outer rear bumper cheek framing diffuser
    const cheek = new THREE.Mesh(
      new RoundedBoxGeometry(0.22, 0.42, 0.26, 4, 0.04),
      paintMat
    );
    cheek.position.set(side * 0.98, 0.44, 2.18);
    chassis.add(cheek);
  });

  // Subtle center thin red light bar joining the left/right blade clusters
  const centerBridge = new THREE.Mesh(
    new RoundedBoxGeometry(0.62, 0.018, 0.04, 2, 0.006),
    tailLedMat
  );
  centerBridge.position.set(0, 0.65, 2.345);
  chassis.add(centerBridge);

  // Sloped upward-angled carbon aerodynamic rear diffuser (NO vertical boxy cowcatcher!)
  const diffuserFloor = new THREE.Mesh(
    new RoundedBoxGeometry(1.76, 0.06, 0.68, 3, 0.02),
    carbonMat
  );
  diffuserFloor.position.set(0, 0.22, 2.12);
  diffuserFloor.rotation.x = -0.24; // cleanly angled upward to rear exit
  chassis.add(diffuserFloor);

  // 6 sleek tapered aerodynamic diffuser strakes
  [-0.78, -0.50, -0.26, 0.26, 0.50, 0.78].forEach((fx) => {
    const fin = new THREE.Mesh(
      new RoundedBoxGeometry(0.024, 0.22, 0.48, 2, 0.008),
      carbonMat
    );
    fin.position.set(fx, 0.24, 2.18);
    fin.rotation.x = -0.22;
    chassis.add(fin);
  });

  // High-mount center F1 rain light strip between exhaust & diffuser
  const rainLight = new THREE.Mesh(
    new RoundedBoxGeometry(0.055, 0.085, 0.04, 2, 0.01),
    tailLedMat
  );
  rainLight.position.set(0, 0.26, 2.35);
  chassis.add(rainLight);

  // --- 5. Aerodynamic Side Mirrors ---
  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(
      new RoundedBoxGeometry(0.22, 0.032, 0.055, 2, 0.01),
      carbonMat
    );
    stalk.position.set(side * 0.99, 0.72, -0.56);
    stalk.rotation.z = side * 0.14;
    chassis.add(stalk);

    const mirror = new THREE.Mesh(
      new RoundedBoxGeometry(0.22, 0.075, 0.14, 4, 0.028),
      paintMat
    );
    mirror.position.set(side * 1.11, 0.755, -0.56);
    mirror.rotation.y = side * -0.24;
    chassis.add(mirror);
  });

  // --- 6. Sculpted Cambered Carbon Swan-Neck Rear Spoiler ---
  const spoiler = new THREE.Group();
  spoiler.name = 'spoiler';
  spoiler.position.set(0, 0.90, 2.04);

  const wingGeo = createAirfoilWingGeometry(1.96);
  const wingMesh = new THREE.Mesh(wingGeo, carbonMat);
  wingMesh.position.set(0, 0.14, 0.04);
  wingMesh.rotation.x = -0.08; // aggressive downforce pitch
  wingMesh.castShadow = true;
  spoiler.add(wingMesh);

  // Sculpted angled carbon wing endplates
  [-0.99, 0.99].forEach((ex) => {
    const endplate = new THREE.Mesh(
      new RoundedBoxGeometry(0.032, 0.22, 0.44, 3, 0.01),
      carbonMat
    );
    endplate.position.set(ex, 0.14, 0.04);
    endplate.rotation.z = ex < 0 ? 0.10 : -0.10;
    spoiler.add(endplate);
  });

  // Twin curved swan-neck struts mounting cleanly down into the rear deck
  const pylonGeo = createSwanNeckPylonGeometry();
  [-0.42, 0.42].forEach((px) => {
    const pylon = new THREE.Mesh(pylonGeo, glossBlackMat);
    pylon.position.set(px, -0.12, -0.06);
    spoiler.add(pylon);
  });
  chassis.add(spoiler);

  // --- 7. Twin High-Mount Machined Titanium Exhaust Housings ---
  const exhaustShroud = new THREE.Mesh(
    new RoundedBoxGeometry(0.68, 0.22, 0.22, 4, 0.05),
    carbonMat
  );
  exhaustShroud.position.set(0, 0.44, 2.26);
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

  [-0.175, 0.175].forEach((x, idx) => {
    const isLeft = idx === 0;
    const nozzleGroup = new THREE.Group();
    nozzleGroup.name = isLeft ? 'exhaust_left' : 'exhaust_right';
    nozzleGroup.position.set(x, 0.44, 2.31);

    // Outer chamfered heat-blued titanium barrel
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.102, 0.118, 0.28, 32).rotateX(Math.PI / 2),
      heatTitaniumMat
    );
    nozzleGroup.add(housing);

    // Beveled brushed anodized lip torus ring
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(0.098, 0.015, 12, 32),
      heatTitaniumMat
    );
    lip.position.z = 0.135;
    nozzleGroup.add(lip);

    // Dark recessed burner core with subtle inner blue afterburner ring
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.16, 28).rotateX(Math.PI / 2),
      exhaustInteriorMat
    );
    bore.position.z = 0.07;
    nozzleGroup.add(bore);

    const flameGroup = new THREE.Group();
    flameGroup.name = isLeft ? 'flame_left' : 'flame_right';
    flameGroup.position.z = 0.12;

    const coreCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 1.35, 20).rotateX(Math.PI / 2),
      flameCoreMat
    );
    coreCone.position.z = 0.67;
    flameGroup.add(coreCone);

    const outerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.125, 2.05, 24).rotateX(Math.PI / 2),
      flameOuterMat
    );
    outerCone.position.z = 1.02;
    flameGroup.add(outerCone);

    nozzleGroup.add(flameGroup);
    chassis.add(nozzleGroup);
  });

  // --- 8. Dual Hood-Mounted 6-Barrel Rotary Gatling Autocannons ---
  const buildGatlingGun = (name: string, muzzleName: string, x: number) => {
    const gun = new THREE.Group();
    gun.name = name;
    gun.position.set(x, 0.61, -1.24);

    const receiver = new THREE.Mesh(
      new RoundedBoxGeometry(0.21, 0.14, 0.48, 3, 0.028),
      gunMetalMat
    );
    receiver.castShadow = true;
    gun.add(receiver);

    const rail = new THREE.Mesh(
      new RoundedBoxGeometry(0.225, 0.032, 0.22, 2, 0.008),
      blueLedMat
    );
    rail.position.set(0, 0.012, 0.04);
    gun.add(rail);

    const barrelGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.72, 10).rotateX(
      Math.PI / 2
    );
    const ringRadius = 0.050;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const b = new THREE.Mesh(barrelGeo, titaniumMat);
      b.position.set(
        Math.cos(a) * ringRadius,
        0.01 + Math.sin(a) * ringRadius,
        -0.56
      );
      gun.add(b);
    }

    [-0.36, -0.78].forEach((bz) => {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.080, 0.080, 0.055, 18).rotateX(Math.PI / 2),
        gunMetalMat
      );
      collar.position.set(0, 0.01, bz);
      gun.add(collar);
    });

    const muzzle = new THREE.Object3D();
    muzzle.name = muzzleName;
    muzzle.position.set(0, 0.01, -0.94);
    gun.add(muzzle);

    chassis.add(gun);
  };

  buildGatlingGun('gun_left', 'muzzle_left', -0.56);
  buildGatlingGun('gun_right', 'muzzle_right', 0.56);

  // --- 9. Concave Forged 10-Spoke Wheels, Ceramic Brakes & Calipers (All 4 Wheels!) ---
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    roughnessMap: tex.tireRoughness ?? null,
    normalMap: tex.tireNormal ?? null,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.84,
    metalness: 0.06,
  });
  const blackRimMat = new THREE.MeshStandardMaterial({
    color: 0x191d25,
    metalness: 0.92,
    roughness: 0.19,
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x7a828f,
    map: tex.brakeDiscMap ?? null,
    metalness: 0.85,
    roughness: 0.30,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0x1174f0,
    metalness: 0.45,
    roughness: 0.24,
  });

  const buildWheel = (
    pivotName: string | null,
    wheelName: string,
    x: number,
    z: number,
    radius: number,
    width: number,
    isLeft: boolean
  ) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = wheelName;

    const tire = new THREE.Mesh(createSmoothTireGeometry(radius, width), tireMat);
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rimRadius = radius * 0.69;
    const outerX = isLeft ? -width * 0.47 : width * 0.47;

    // Deep concave rim barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.92, 40).rotateZ(
        Math.PI / 2
      ),
      blackRimMat
    );
    wheelGroup.add(barrel);

    // Subtle anodized sapphire metallic rim lip (NO neon glowing halo!)
    const pinstripe = new THREE.Mesh(
      new THREE.TorusGeometry(rimRadius * 0.97, 0.009, 10, 44).rotateY(Math.PI / 2),
      rimAccentMat
    );
    pinstripe.position.x = outerX;
    wheelGroup.add(pinstripe);

    // Center-lock forged brushed-aluminum hub nut
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.068, 0.08, 12).rotateZ(Math.PI / 2),
      brushedAlumMat
    );
    hub.position.x = outerX * 0.72;
    wheelGroup.add(hub);

    // Concave Y-split 10-spoke pattern angled inward toward center hub
    const spokeGeo = new RoundedBoxGeometry(0.022, rimRadius * 0.92, 0.026, 2, 0.006);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      [-0.18, 0.18].forEach((offset) => {
        const spoke = new THREE.Mesh(spokeGeo, blackRimMat);
        const sa = a + offset;
        spoke.position.set(
          outerX * 0.85,
          Math.cos(sa) * rimRadius * 0.48,
          Math.sin(sa) * rimRadius * 0.48
        );
        spoke.rotation.x = sa;
        spoke.rotation.z = isLeft ? -0.18 : 0.18; // concave dish angle
        wheelGroup.add(spoke);
      });
    }

    // Perforated brake disc
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(rimRadius * 0.79, rimRadius * 0.79, 0.04, 32).rotateZ(
        Math.PI / 2
      ),
      discMat
    );
    disc.position.x = isLeft ? -0.02 : 0.02;
    wheelGroup.add(disc);

    const caliper = new THREE.Mesh(
      new RoundedBoxGeometry(0.085, 0.18, 0.12, 2, 0.02),
      caliperMat
    );
    caliper.position.set(isLeft ? -width * 0.16 : width * 0.16, 0.07, 0.16);

    if (pivotName) {
      const pivot = new THREE.Group();
      pivot.name = pivotName;
      pivot.position.set(x, radius, z);
      pivot.add(wheelGroup);
      pivot.add(caliper);
      root.add(pivot);
    } else {
      const hubAnchor = new THREE.Group();
      hubAnchor.position.set(x, radius, z);
      hubAnchor.add(wheelGroup);
      hubAnchor.add(caliper);
      root.add(hubAnchor);
    }
  };

  buildWheel('steer_fl', 'wheel_fl', -0.99, -1.38, 0.37, 0.31, true);
  buildWheel('steer_fr', 'wheel_fr', 0.99, -1.38, 0.37, 0.31, false);
  buildWheel(null, 'wheel_rl', -1.02, 1.38, 0.39, 0.36, true);
  buildWheel(null, 'wheel_rr', 1.02, 1.38, 0.39, 0.36, false);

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
