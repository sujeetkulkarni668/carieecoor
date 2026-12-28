import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges all static child meshes sharing the same material inside a Group
 * into a single draw call per material (10x-80x draw-call reduction on trees & buildings!).
 */
function mergeGroupByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const castFlags = new Map<THREE.Material, boolean>();
  const recvFlags = new Map<THREE.Material, boolean>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) return;

    let geo = mesh.geometry.clone();
    if (geo.index) {
      const nonIdx = geo.toNonIndexed();
      geo.dispose();
      geo = nonIdx;
    }
    const relMat = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
    geo.applyMatrix4(relMat);

    // Strip extra attributes so every geometry in bucket matches (position, normal, uv)
    const count = geo.attributes.position.count;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(geo.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        geo.deleteAttribute(key);
      }
    }

    let list = buckets.get(mat);
    if (!list) {
      list = [];
      buckets.set(mat, list);
    }
    list.push(geo);
    if (mesh.castShadow) castFlags.set(mat, true);
    if (mesh.receiveShadow) recvFlags.set(mat, true);
  });

  const mergedRoot = new THREE.Group();
  mergedRoot.name = root.name;

  for (const [mat, geos] of buckets.entries()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (merged) {
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = Boolean(castFlags.get(mat));
      m.receiveShadow = Boolean(recvFlags.get(mat));
      mergedRoot.add(m);
    }
    if (geos.length > 1) {
      geos.forEach((g) => g.dispose());
    }
  }
  return mergedRoot;
}

export type BuildingStyle =
  | 'glass_tower'
  | 'balcony_highrise'
  | 'spire_tower'
  | 'terrace_complex';

export interface EnvTextureSet {
  coolFacadeMap?: THREE.Texture;
  warmFacadeMap?: THREE.Texture;
  facadeEmissiveMap?: THREE.Texture;
  facadeRoughnessMap?: THREE.Texture;
  facadeNormal?: THREE.Texture;
  concreteMap?: THREE.Texture;
  concreteNormal?: THREE.Texture;
  rockMap?: THREE.Texture;
  rockNormal?: THREE.Texture;
  barkMap?: THREE.Texture;
  needleMap?: THREE.Texture;
}

export function buildBuildingModel(
  style: BuildingStyle,
  tex: EnvTextureSet = {}
): THREE.Group {
  const root = new THREE.Group();
  root.name = `Building_${style}`;

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xa29e96, // warm architectural precast concrete catching sunset light
    map: tex.concreteMap ?? null,
    normalMap: tex.concreteNormal ?? null,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.86,
    metalness: 0.06,
  });

  const warmStoneMat = new THREE.MeshStandardMaterial({
    color: 0xc29e80, // warm terracotta-limestone precast masonry distinct from concrete & steel
    map: tex.concreteMap ?? null,
    normalMap: tex.concreteNormal ?? null,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.88,
    metalness: 0.03,
  });

  const brushedAlumMat = new THREE.MeshStandardMaterial({
    color: 0x8f98a4,
    roughness: 0.32,
    metalness: 0.88,
  });

  const bronzeTrimMat = new THREE.MeshStandardMaterial({
    color: 0x7b5c42, // warm architectural bronze soffit / window trim
    roughness: 0.42,
    metalness: 0.72,
  });

  const planterGreenMat = new THREE.MeshStandardMaterial({
    color: 0x35522c,
    roughness: 0.92,
    metalness: 0.02,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x353d48,
    roughness: 0.38,
    metalness: 0.82,
  });

  const coolGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2d0df,
    map: tex.coolFacadeMap ?? null,
    emissive: new THREE.Color(0xffdfa8),
    emissiveMap: tex.facadeEmissiveMap ?? null,
    emissiveIntensity: 0.34,
    roughnessMap: tex.facadeRoughnessMap ?? null,
    normalMap: tex.facadeNormal ?? null,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.34,
    metalness: 0.28,
    clearcoat: 0.38,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.92,
  });

  const warmGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdcd6cc,
    map: tex.warmFacadeMap ?? null,
    emissive: new THREE.Color(0xffd79e),
    emissiveMap: tex.facadeEmissiveMap ?? null,
    emissiveIntensity: 0.36,
    roughnessMap: tex.facadeRoughnessMap ?? null,
    normalMap: tex.facadeNormal ?? null,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 0.34,
    metalness: 0.24,
    envMapIntensity: 1.0,
  });

  // Textured warm-lit recessed glass storefront lobby (NO flat solid beige rectangle!)
  const lobbyMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b424c,
    map: tex.warmFacadeMap ?? null,
    emissive: new THREE.Color(0xffc982),
    emissiveMap: tex.facadeEmissiveMap ?? null,
    emissiveIntensity: 0.72,
    roughnessMap: tex.facadeRoughnessMap ?? null,
    normalMap: tex.facadeNormal ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.18,
    metalness: 0.35,
    clearcoat: 0.85,
    clearcoatRoughness: 0.10,
  });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: new THREE.Color(0xff2214),
    emissiveIntensity: 2.8,
  });

  if (style === 'glass_tower') {
    const w = 14.5;
    const d = 14.5;
    const h = 48;

    // Detailed concrete podium with recessed warm lobby & canopy overhang
    const podium = new THREE.Mesh(
      new RoundedBoxGeometry(w + 2.8, 6.2, d + 2.8, 3, 0.22),
      concreteMat
    );
    podium.position.y = 3.1;
    podium.castShadow = true;
    podium.receiveShadow = true;
    root.add(podium);

    const lobby = new THREE.Mesh(
      new RoundedBoxGeometry(w + 2.9, 3.2, d + 1.2, 2, 0.08),
      lobbyMat
    );
    lobby.position.y = 1.65;
    root.add(lobby);

    const canopy = new THREE.Mesh(
      new RoundedBoxGeometry(w + 4.4, 0.45, d + 4.4, 2, 0.08),
      steelMat
    );
    canopy.position.y = 4.2;
    root.add(canopy);

    // Lower curtain-wall glass core
    const lowerCore = new THREE.Mesh(
      new RoundedBoxGeometry(w, h * 0.68, d, 3, 0.26),
      coolGlassMat
    );
    lowerCore.position.y = 6 + h * 0.34;
    lowerCore.castShadow = true;
    lowerCore.receiveShadow = true;
    root.add(lowerCore);

    // Stepped upper crown setback for varied skyscraper silhouette
    const upperCore = new THREE.Mesh(
      new RoundedBoxGeometry(w - 2.6, h * 0.36, d - 2.6, 3, 0.26),
      coolGlassMat
    );
    upperCore.position.y = 6 + h * 0.68 + h * 0.18;
    upperCore.castShadow = true;
    root.add(upperCore);

    // Structural belt truss & corner pilasters
    const belt = new THREE.Mesh(
      new RoundedBoxGeometry(w + 0.55, 1.4, d + 0.55, 2, 0.12),
      steelMat
    );
    belt.position.y = 6 + h * 0.68;
    root.add(belt);

    const pilGeo = new RoundedBoxGeometry(0.65, h * 0.68, 0.65, 2, 0.10);
    [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [-w / 2, d / 2],
      [w / 2, d / 2],
    ].forEach(([px, pz]) => {
      const pil = new THREE.Mesh(pilGeo, steelMat);
      pil.position.set(px, 6 + h * 0.34, pz);
      root.add(pil);
    });

    // Stepped rooftop parapet, skylight atrium roof, twin cooling chillers & communications mast
    const topY = 6 + h * 1.04;
    const parapet = new THREE.Mesh(
      new RoundedBoxGeometry(w - 2.2, 0.9, d - 2.2, 2, 0.14),
      brushedAlumMat
    );
    parapet.position.y = topY + 0.4;
    const skylight = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 4.2, 1.8, 4).rotateY(Math.PI / 4),
      coolGlassMat
    );
    skylight.position.set(1.2, topY + 1.2, 0.8);
    const mech = new THREE.Mesh(
      new RoundedBoxGeometry(6.8, 3.0, 5.8, 2, 0.18),
      concreteMat
    );
    mech.position.set(-1.5, topY + 1.5, -1.0);
    const fan1 = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.15, 0.75, 16),
      brushedAlumMat
    );
    fan1.position.set(-2.9, topY + 3.3, -1.0);
    const fan2 = fan1.clone();
    fan2.position.set(-0.2, topY + 3.3, -1.0);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.22, 9.2, 10),
      brushedAlumMat
    );
    mast.position.set(3.2, topY + 4.6, 2.2);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), beaconMat);
    beacon.position.set(3.2, topY + 9.3, 2.2);
    root.add(parapet, skylight, mech, fan1, fan2, mast, beacon);
  } else if (style === 'balcony_highrise') {
    const w = 13.5;
    const d = 12.2;
    const h = 36;

    const podium = new THREE.Mesh(
      new RoundedBoxGeometry(w + 1.8, 4.2, d + 1.8, 2, 0.18),
      warmStoneMat
    );
    podium.position.y = 2.1;
    podium.castShadow = true;
    podium.receiveShadow = true;
    root.add(podium);

    // Recessed warm storefront arcade band breaking up solid podium wall
    const arcade = new THREE.Mesh(
      new RoundedBoxGeometry(w + 1.9, 2.2, d - 1.2, 2, 0.06),
      lobbyMat
    );
    arcade.position.y = 1.25;
    root.add(arcade);

    const core = new THREE.Mesh(
      new RoundedBoxGeometry(w - 1.2, h, d - 1.2, 2, 0.18),
      warmGlassMat
    );
    core.position.y = 4.0 + h / 2;
    core.castShadow = true;
    core.receiveShadow = true;
    root.add(core);

    const pierGeo = new RoundedBoxGeometry(1.15, h + 1.2, 1.15, 2, 0.16);
    [
      [-w / 2 + 0.55, -d / 2 + 0.55],
      [w / 2 - 0.55, -d / 2 + 0.55],
      [-w / 2 + 0.55, d / 2 - 0.55],
      [w / 2 - 0.55, d / 2 - 0.55],
    ].forEach(([px, pz]) => {
      const pier = new THREE.Mesh(pierGeo, warmStoneMat);
      pier.position.set(px, 4.0 + h / 2, pz);
      pier.castShadow = true;
      root.add(pier);
    });

    // Articulated slab balconies with glass balustrades (fewer, taller floors for clean visual rhythm)
    const balcGeo = new RoundedBoxGeometry(w + 0.75, 0.34, d + 0.75, 2, 0.06);
    const railGeo = new RoundedBoxGeometry(w + 0.72, 0.92, 0.08, 2, 0.02);
    for (let y = 8.0; y < h + 3; y += 5.2) {
      const balc = new THREE.Mesh(balcGeo, concreteMat);
      balc.position.y = y;
      root.add(balc);

      const railF = new THREE.Mesh(railGeo, steelMat);
      railF.position.set(0, y + 0.62, d / 2 + 0.32);
      const railB = new THREE.Mesh(railGeo, steelMat);
      railB.position.set(0, y + 0.62, -d / 2 - 0.32);
      root.add(railF, railB);
    }

    const pent = new THREE.Mesh(
      new RoundedBoxGeometry(8.5, 4.2, 7.2, 2, 0.2),
      warmStoneMat
    );
    pent.position.y = h + 6.0;
    root.add(pent);
  } else if (style === 'spire_tower') {
    // Architectural tapered octagonal-ribbed landmark tower (NO bare smooth silo white blowout!)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(8.0, 9.2, 22, 12),
      coolGlassMat
    );
    base.position.y = 11;
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    const mid = new THREE.Mesh(
      new THREE.CylinderGeometry(6.0, 7.4, 24, 12),
      coolGlassMat
    );
    mid.position.y = 34;
    mid.castShadow = true;
    root.add(mid);

    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 5.2, 16, 12),
      warmGlassMat
    );
    crown.position.y = 54;
    root.add(crown);

    // 6 full-height exterior steel structural fins eliminating any cylindrical blowout streak
    const finGeo = new RoundedBoxGeometry(0.48, 56, 1.35, 2, 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(finGeo, steelMat);
      fin.position.set(Math.cos(a) * 6.8, 28, Math.sin(a) * 6.8);
      fin.rotation.y = -a + Math.PI / 2;
      fin.rotation.x = 0.04;
      root.add(fin);
    }

    // Recessed observation deck rings
    [22, 46, 62].forEach((ry, idx) => {
      const r = 8.1 - idx * 2.0;
      const deck = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.35, r + 0.25, 1.15, 16),
        steelMat
      );
      deck.position.y = ry;
      root.add(deck);
    });

    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10, 0.42, 15, 10),
      steelMat
    );
    spire.position.y = 69.5;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), beaconMat);
    beacon.position.y = 77.1;
    root.add(spire, beacon);
  } else {
    // 'terrace_complex': modern stepped hillside glass & warm sandstone complex
    const base = new THREE.Mesh(
      new RoundedBoxGeometry(17.5, 10, 15, 3, 0.24),
      warmStoneMat
    );
    base.position.y = 5;
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    const gallery = new THREE.Mesh(
      new RoundedBoxGeometry(17.6, 3.6, 11.4, 2, 0.08),
      lobbyMat
    );
    gallery.position.y = 2.2;
    const cornice = new THREE.Mesh(
      new RoundedBoxGeometry(18.4, 0.65, 15.8, 2, 0.12),
      bronzeTrimMat
    );
    cornice.position.y = 10.1;
    root.add(gallery, cornice);

    const mid = new THREE.Mesh(
      new RoundedBoxGeometry(14.5, 14, 12.5, 3, 0.24),
      warmGlassMat
    );
    mid.position.set(-1.0, 17, 0.6);
    mid.castShadow = true;
    root.add(mid);

    const top = new THREE.Mesh(
      new RoundedBoxGeometry(10.2, 15, 9.8, 3, 0.22),
      coolGlassMat
    );
    top.position.set(1.2, 31.5, -0.8);
    top.castShadow = true;
    root.add(top);

    const overhang1 = new THREE.Mesh(
      new RoundedBoxGeometry(16.4, 0.55, 14.2, 2, 0.1),
      bronzeTrimMat
    );
    overhang1.position.set(-1.0, 24.1, 0.6);
    const garden1 = new THREE.Mesh(
      new RoundedBoxGeometry(15.2, 0.75, 1.4, 2, 0.15),
      planterGreenMat
    );
    garden1.position.set(-1.0, 24.6, 6.4);
    const overhang2 = new THREE.Mesh(
      new RoundedBoxGeometry(11.6, 0.55, 11.2, 2, 0.1),
      bronzeTrimMat
    );
    overhang2.position.set(1.2, 39.2, -0.8);
    const garden2 = new THREE.Mesh(
      new RoundedBoxGeometry(10.6, 0.65, 1.2, 2, 0.15),
      planterGreenMat
    );
    garden2.position.set(1.2, 39.7, 4.2);
    const crownCap = new THREE.Mesh(
      new RoundedBoxGeometry(6.8, 2.2, 6.2, 2, 0.2),
      brushedAlumMat
    );
    crownCap.position.set(1.2, 40.3, -1.2);
    root.add(overhang1, garden1, overhang2, garden2, crownCap);
  }

  return mergeGroupByMaterial(root);
}

/**
 * Lush, full alpine conifer pine tree with 9 dense staggered branch whorls,
 * natural silhouette taper, and curved bark trunk (zero stacked cones!).
 */
export function buildConiferTreeModel(
  needleMap?: THREE.Texture,
  barkMap?: THREE.Texture
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ConiferTree';

  const barkMat = new THREE.MeshStandardMaterial({
    color: barkMap ? 0xffffff : 0x453324,
    map: barkMap ?? null,
    roughness: 0.94,
    metalness: 0.02,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: needleMap ?? null,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    roughness: 0.80,
    metalness: 0.02,
  });

  // Tapered organic trunk with subtle root flare
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.42, 9.2, 12),
    barkMat
  );
  trunk.position.y = 4.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  root.add(trunk);

  const branchGeo = new THREE.CylinderGeometry(0.03, 0.08, 2.2, 7);
  const cardGeo = new THREE.PlaneGeometry(2.8, 2.0);

  const levels = 9;
  for (let l = 0; l < levels; l++) {
    const t = l / (levels - 1);
    const y = 2.0 + t * 6.8;
    const scale = (1.14 - t * 0.74) * (0.90 + ((l * 17) % 5) * 0.055);
    const branchesInRing = l < 4 ? 6 : l < 7 ? 5 : 4;

    for (let b = 0; b < branchesInRing; b++) {
      const jitter = Math.sin(l * 7.3 + b * 4.1);
      const angle = (b / branchesInRing) * Math.PI * 2 + l * 1.13 + jitter * 0.16;
      const limb = new THREE.Group();
      limb.position.set(0, y + jitter * 0.12, 0);
      limb.rotation.y = angle;
      limb.rotation.z = -0.14 * (1 - t) + jitter * 0.08; // heavier lower branch droop, upward upper tips

      if (l < 6) {
        const wood = new THREE.Mesh(branchGeo, barkMat);
        wood.rotation.z = -1.24;
        wood.position.set(0.85 * scale, -0.18, 0);
        wood.scale.setScalar(scale * 0.9);
        limb.add(wood);
      }

      // Crossed layered frond cards create lush 3D volume from every viewing angle
      const c1 = new THREE.Mesh(cardGeo, foliageMat);
      c1.position.set(1.22 * scale, -0.18, 0);
      c1.rotation.set(0.42, 0.12, -0.22);
      c1.scale.setScalar(scale);
      c1.castShadow = true;

      const c2 = new THREE.Mesh(cardGeo, foliageMat);
      c2.position.set(1.18 * scale, -0.05, 0);
      c2.rotation.set(-0.45, Math.PI * 0.45, 0.18);
      c2.scale.setScalar(scale * 0.96);

      const c3 = new THREE.Mesh(cardGeo, foliageMat);
      c3.position.set(0.65 * scale, 0.12, 0);
      c3.rotation.set(0.18, -0.28, -0.35);
      c3.scale.setScalar(scale * 0.75);

      limb.add(c1, c2, c3);
      root.add(limb);
    }
  }

  // Crown tuft at apex
  for (let i = 0; i < 3; i++) {
    const cap = new THREE.Mesh(cardGeo, foliageMat);
    cap.position.y = 9.0;
    cap.rotation.set(0.3, (i * Math.PI) / 3, 1.32);
    cap.scale.setScalar(0.55);
    root.add(cap);
  }

  return mergeGroupByMaterial(root);
}

/**
 * Angular, terraced, stratified cliff rock outcropping (NOT a smooth balloon blob!).
 * Uses stepped sedimentary ledges + planar fracture displacement + crisp rock strata shading.
 */
export function buildCliffRockModel(
  rockMap?: THREE.Texture,
  rockNormal?: THREE.Texture
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CliffRock';

  const makeOutcrop = (
    radius: number,
    seed: number,
    sx: number,
    sy: number,
    sz: number
  ): THREE.BufferGeometry => {
    let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, 3);
    geo = mergeVertices(geo, 1e-4);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Sharp ridged fracture planes (abs folding creates real granite cleavage!)
      const p1 = 1.0 - Math.abs(Math.sin(x * 0.85 + z * 0.65 + seed));
      const p2 = 1.0 - Math.abs(Math.cos(z * 1.15 - y * 0.92 + seed * 1.7));
      const p3 = 1.0 - Math.abs(Math.sin(x * 2.1 + y * 1.7 - z * 1.9 + seed));

      // Horizontal sedimentary step terracing
      const terrace = Math.floor((y + 2.0) * 1.9) / 1.9;
      const ledge = THREE.MathUtils.lerp(y, terrace, 0.28);

      const disp = 0.62 + p1 * 0.36 + p2 * 0.26 + p3 * 0.14;
      x *= disp * sx;
      y = Math.max(-0.35, ledge * sy * (0.85 + p1 * 0.18));
      z *= disp * sz;

      // Flatten top cap slightly like real roadside rock ledges
      if (y > radius * sy * 0.72) {
        y = radius * sy * 0.72 + (y - radius * sy * 0.72) * 0.32;
      }
      pos.setXYZ(i, x, y, z);
    }
    // Smooth welded vertex normals + high-res stratified normal map eliminate flat triangle facets!
    geo.computeVertexNormals();
    return geo;
  };

  const mat = new THREE.MeshStandardMaterial({
    color: rockMap ? 0xdad5cc : 0x6b665d,
    map: rockMap ?? null,
    normalMap: rockNormal ?? null,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.92,
    metalness: 0.04,
  });

  // Main jagged cliff slab + two secondary wedged boulders for natural formation
  const main = new THREE.Mesh(makeOutcrop(1.85, 0.4, 1.45, 0.95, 1.75), mat);
  main.castShadow = true;
  main.receiveShadow = true;
  root.add(main);

  const sub1 = new THREE.Mesh(makeOutcrop(1.15, 2.3, 1.25, 0.78, 1.35), mat);
  sub1.position.set(1.65, -0.05, 1.1);
  sub1.rotation.y = 0.8;
  sub1.castShadow = true;
  sub1.receiveShadow = true;
  root.add(sub1);

  const sub2 = new THREE.Mesh(makeOutcrop(0.85, 4.1, 1.3, 0.65, 1.1), mat);
  sub2.position.set(-1.35, -0.1, -1.2);
  sub2.rotation.y = -0.6;
  sub2.receiveShadow = true;
  root.add(sub2);

  return mergeGroupByMaterial(root);
}
