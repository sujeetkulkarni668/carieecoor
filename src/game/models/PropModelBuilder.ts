import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type ObstacleKind =
  | 'barrel'
  | 'barrier'
  | 'roadblock'
  | 'barricade'
  | 'wreck'
  | 'debris';

export type PickupKind = 'ammo' | 'nitro' | 'shield';

export function buildObstacleModel(
  kind: ObstacleKind,
  hazardMap?: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  // High-contrast materials tuned so every obstacle separates cleanly from charcoal asphalt
  // across sunlit highways, shadows, tunnels, and nighttime scenes.
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xa0a6ac,
    roughness: 0.86,
    metalness: 0.05,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardMap ?? null,
    emissive: new THREE.Color(0xff8c12),
    emissiveMap: hazardMap ?? null,
    emissiveIntensity: hazardMap ? 0.78 : 0.0,
    roughness: 0.42,
    metalness: 0.16,
  });
  const amberAccentMat = new THREE.MeshStandardMaterial({
    color: 0xffaa22,
    emissive: new THREE.Color(0xff8800),
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.2,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x525c6a,
    metalness: 0.74,
    roughness: 0.36,
  });

  switch (kind) {
    case 'barrel': {
      const barrelMat = new THREE.MeshStandardMaterial({
        color: 0xee5516,
        emissive: new THREE.Color(0x521800),
        emissiveIntensity: 0.55,
        metalness: 0.35,
        roughness: 0.34,
      });
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.2, 24),
        barrelMat
      );
      cyl.position.y = 0.6;
      cyl.castShadow = true;
      group.add(cyl);

      // Rolled stiffening ribs catching rim highlights
      const ribMat = new THREE.MeshStandardMaterial({
        color: 0xb8360a,
        metalness: 0.55,
        roughness: 0.32,
      });
      [0.2, 0.98, 1.18].forEach((ry) => {
        const rib = new THREE.Mesh(
          new THREE.TorusGeometry(0.455, 0.025, 10, 24).rotateX(Math.PI / 2),
          ribMat
        );
        rib.position.y = ry;
        group.add(rib);
      });

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.464, 0.464, 0.28, 24),
        hazardMat
      );
      band.position.y = 0.62;
      group.add(band);

      // Crisp reflective amber rim disc on lid for high-speed downward readability
      const capRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.026, 8, 24).rotateX(Math.PI / 2),
        amberAccentMat
      );
      capRing.position.y = 1.205;
      group.add(capRing);
      break;
    }
    case 'barrier': {
      // Authentic extruded sloped New Jersey highway barrier profile
      const nj = new THREE.Shape();
      nj.moveTo(-0.36, 0);
      nj.lineTo(0.36, 0);
      nj.lineTo(0.36, 0.14);
      nj.lineTo(0.20, 0.34);
      nj.lineTo(0.11, 0.96);
      nj.lineTo(-0.11, 0.96);
      nj.lineTo(-0.20, 0.34);
      nj.lineTo(-0.36, 0.14);
      nj.closePath();

      const njGeo = new THREE.ExtrudeGeometry(nj, {
        depth: 2.55,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      njGeo.translate(0, 0, -1.275);
      njGeo.rotateY(Math.PI / 2);
      const base = new THREE.Mesh(njGeo, concreteMat);
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Full-width reflective amber/black crest strip (clearly visible from low chase angles)
      const strip = new THREE.Mesh(
        new RoundedBoxGeometry(2.60, 0.30, 0.34, 2, 0.03),
        hazardMat
      );
      strip.position.y = 0.72;
      group.add(strip);

      // End edge reflector tabs delineating barrier width cleanly
      [-1.24, 1.24].forEach((x) => {
        const tab = new THREE.Mesh(
          new RoundedBoxGeometry(0.10, 0.18, 0.33, 1, 0.02),
          amberAccentMat
        );
        tab.position.set(x, 0.90, 0);
        group.add(tab);
      });
      break;
    }
    case 'roadblock': {
      // Sculpted steel Jersey roadblock frame + chamfered cross-beam
      const baseFoot = new THREE.Mesh(
        new RoundedBoxGeometry(3.45, 0.24, 0.95, 3, 0.06),
        concreteMat
      );
      baseFoot.position.y = 0.12;
      baseFoot.castShadow = true;
      group.add(baseFoot);

      const frame = new THREE.Mesh(
        new RoundedBoxGeometry(3.35, 0.95, 0.62, 3, 0.09),
        steelMat
      );
      frame.position.y = 0.62;
      frame.castShadow = true;
      group.add(frame);

      const panel = new THREE.Mesh(
        new RoundedBoxGeometry(3.26, 0.44, 0.69, 2, 0.04),
        hazardMat
      );
      panel.position.y = 0.80;
      group.add(panel);

      // Twin edge amber warning lamps framing full roadblock span
      [-1.52, 1.52].forEach((x) => {
        const lamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.11, 0.14, 12),
          amberAccentMat
        );
        lamp.position.set(x, 1.15, 0);
        lamp.name = 'hazard_light';
        group.add(lamp);
      });
      break;
    }
    case 'barricade': {
      [-1.1, 1.1].forEach((x) => {
        const leg = new THREE.Mesh(
          new RoundedBoxGeometry(0.16, 1.1, 0.72, 2, 0.04),
          steelMat
        );
        leg.position.set(x, 0.55, 0);
        leg.castShadow = true;
        group.add(leg);

        const collar = new THREE.Mesh(
          new RoundedBoxGeometry(0.18, 0.18, 0.74, 1, 0.02),
          amberAccentMat
        );
        collar.position.set(x, 0.24, 0);
        group.add(collar);
      });
      const board = new THREE.Mesh(
        new RoundedBoxGeometry(2.75, 0.46, 0.15, 2, 0.03),
        hazardMat
      );
      board.position.y = 0.82;
      board.castShadow = true;
      group.add(board);

      const lower = new THREE.Mesh(
        new RoundedBoxGeometry(2.55, 0.18, 0.13, 2, 0.025),
        hazardMat
      );
      lower.position.y = 0.38;
      group.add(lower);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 10),
        amberAccentMat
      );
      beacon.position.set(0, 1.15, 0);
      beacon.name = 'hazard_light';
      group.add(beacon);
      break;
    }
    case 'wreck': {
      // Sculpted extruded sedan fastback silhouette with warmer rust-copper contrast & hazard blinkers
      const rustMat = new THREE.MeshStandardMaterial({
        color: 0x8a5e44,
        emissive: new THREE.Color(0x1f0d05),
        emissiveIntensity: 0.35,
        metalness: 0.32,
        roughness: 0.76,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x1a2634,
        metalness: 0.55,
        roughness: 0.22,
      });
      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x16181c,
        roughness: 0.94,
      });

      const prof = new THREE.Shape();
      prof.moveTo(-2.05, 0.26);
      prof.lineTo(2.05, 0.26);
      prof.lineTo(1.98, 0.68);
      prof.lineTo(1.25, 0.78);
      prof.lineTo(0.65, 1.24);
      prof.lineTo(-0.55, 1.26);
      prof.lineTo(-1.18, 0.76);
      prof.lineTo(-2.00, 0.66);
      prof.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(prof, {
        depth: 1.72,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.08,
        bevelSegments: 3,
      });
      bodyGeo.translate(0, 0, -0.86);
      bodyGeo.rotateY(Math.PI / 2);
      const hull = new THREE.Mesh(bodyGeo, rustMat);
      hull.rotation.z = 0.08;
      hull.castShadow = true;
      hull.receiveShadow = true;
      group.add(hull);

      const glassBand = new THREE.Mesh(
        new RoundedBoxGeometry(1.76, 0.34, 1.65, 2, 0.04),
        glassMat
      );
      glassBand.position.set(0, 0.98, -0.04);
      glassBand.rotation.z = 0.08;
      group.add(glassBand);

      // Subtle amber hazard blinkers on front & rear corners for dark/tunnel readability
      [-0.72, 0.72].forEach((bx) => {
        [-2.06, 2.06].forEach((bz) => {
          const blinker = new THREE.Mesh(
            new RoundedBoxGeometry(0.24, 0.10, 0.08, 1, 0.02),
            amberAccentMat
          );
          blinker.position.set(bx, 0.56, bz);
          blinker.name = 'hazard_light';
          group.add(blinker);
        });
      });

      const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 20).rotateZ(
        Math.PI / 2
      );
      [
        [-0.92, 0.30, -1.25],
        [0.92, 0.30, -1.25],
        [-0.92, 0.30, 1.25],
        [0.92, 0.30, 1.25],
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, wy, wz);
        group.add(w);
      });
      break;
    }
    case 'debris': {
      // Pale warm limestone rubble stands out immediately against dark wet asphalt
      const paleRockMat = new THREE.MeshStandardMaterial({
        color: 0xbcb6aa,
        emissive: new THREE.Color(0x282118),
        emissiveIntensity: 0.28,
        roughness: 0.86,
        metalness: 0.04,
      });
      for (let i = 0; i < 4; i++) {
        const chunkGeo = new THREE.IcosahedronGeometry(0.45 + (i % 2) * 0.18, 2);
        const pos = chunkGeo.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const px = pos.getX(k);
          const py = pos.getY(k);
          const pz = pos.getZ(k);
          const s = 1 + 0.22 * Math.abs(Math.sin(px * 4 + i) * Math.cos(pz * 4));
          pos.setXYZ(k, px * s, py * s * 0.68, pz * s);
        }
        chunkGeo.computeVertexNormals();
        const chunk = new THREE.Mesh(chunkGeo, paleRockMat);
        chunk.position.set((i - 1.5) * 0.55, 0.30, ((i * 7) % 3 - 1) * 0.3);
        chunk.rotation.set(i * 0.4, i * 0.7, 0);
        chunk.castShadow = true;
        group.add(chunk);
      }
      // Subtle low amber hazard marker discs on the outer rock chunks
      [
        [-0.825, 0.58, -0.3],
        [0.825, 0.66, -0.3],
      ].forEach(([fx, fy, fz]) => {
        const flare = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, 0.07, 12),
          amberAccentMat
        );
        flare.position.set(fx, fy, fz);
        flare.name = 'hazard_light';
        group.add(flare);
      });
      break;
    }
  }

  return group;
}

let _pickupGlowTexCache: Record<string, THREE.CanvasTexture> = {};
let _pickupCurtainTexCache: Record<string, THREE.CanvasTexture> = {};

function getRadialGroundGlowTex(hexColor: string): THREE.CanvasTexture {
  if (_pickupGlowTexCache[hexColor]) return _pickupGlowTexCache[hexColor];
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0.0, `${hexColor}66`);
  grad.addColorStop(0.45, `${hexColor}33`);
  grad.addColorStop(0.72, `${hexColor}12`);
  grad.addColorStop(1.0, `${hexColor}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp luminous holographic ring baked cleanly around the glow pool
  ctx.strokeStyle = `${hexColor}cc`;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffffffcc';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  // Four subtle broken arc ticks matching the futuristic emitter rings
  ctx.strokeStyle = `${hexColor}bb`;
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI * 0.5) + 0.18;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.80, a0, a0 + 0.52);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _pickupGlowTexCache[hexColor] = tex;
  return tex;
}

function getVerticalCurtainTex(hexColor: string): THREE.CanvasTexture {
  if (_pickupCurtainTexCache[hexColor]) return _pickupCurtainTexCache[hexColor];
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0.0, `${hexColor}66`);
  grad.addColorStop(0.35, `${hexColor}22`);
  grad.addColorStop(1.0, `${hexColor}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _pickupCurtainTexCache[hexColor] = tex;
  return tex;
}

function createFresnelRimMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vNormalV), normalize(vViewPos)));
        float alpha = pow(clamp(edge, 0.0, 1.0), 1.8) * 0.85;
        gl_FragColor = vec4(uColor * 1.45, alpha);
      }
    `,
  });
}

function buildGroundEmitter(hexColor: string, colorNum: number, radius: number): THREE.Group {
  const groundAnchor = new THREE.Group();
  groundAnchor.name = 'ground_emitter';

  const discGeo = new THREE.PlaneGeometry(radius * 2.5, radius * 2.5);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({
    map: getRadialGroundGlowTex(hexColor),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  groundAnchor.add(disc);

  // Soft vertical energy curtain rising slightly from the asphalt emitter ring
  const curtainGeo = new THREE.CylinderGeometry(
    radius * 0.84,
    radius * 0.88,
    0.72,
    28,
    1,
    true
  );
  const curtainMat = new THREE.MeshBasicMaterial({
    map: getVerticalCurtainTex(hexColor),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const curtain = new THREE.Mesh(curtainGeo, curtainMat);
  curtain.position.y = 0.36;
  groundAnchor.add(curtain);

  // Crisp subtle glowing ring right above the decal
  const ringMat = new THREE.MeshBasicMaterial({
    color: colorNum,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.85, 0.018, 8, 40).rotateX(Math.PI / 2),
    ringMat
  );
  ring.position.y = 0.02;
  groundAnchor.add(ring);

  return groundAnchor;
}

/**
 * Shared 3D cartridge profile matching `Glowing Purple Ammo Pickup.png`
 * (rimmed base, recessed extractor groove, cylindrical brass case, shoulder, ogive tip).
 */
function buildBulletGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.088, 0.0),
    new THREE.Vector2(0.095, 0.012),
    new THREE.Vector2(0.095, 0.044),
    new THREE.Vector2(0.082, 0.052), // extractor groove
    new THREE.Vector2(0.082, 0.078),
    new THREE.Vector2(0.098, 0.088),
    new THREE.Vector2(0.096, 0.315), // brass casing body
    new THREE.Vector2(0.082, 0.345), // neck shoulder
    new THREE.Vector2(0.080, 0.372),
    new THREE.Vector2(0.072, 0.435), // ogive tip curve
    new THREE.Vector2(0.052, 0.495),
    new THREE.Vector2(0.024, 0.542),
    new THREE.Vector2(0.0, 0.568),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.translate(0, -0.284, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildAmmoTripleMesh(): THREE.Group {
  const body = new THREE.Group();
  body.name = 'pickup_body';

  const bulletGeo = buildBulletGeometry();
  const casingMat = new THREE.MeshPhysicalMaterial({
    color: 0xb6956c, // warm bronzed brass-titanium casing
    metalness: 0.90,
    roughness: 0.28,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
  });
  const bandGeo = new THREE.TorusGeometry(0.086, 0.016, 10, 28).rotateX(
    Math.PI / 2
  );
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xf0ccff,
    emissive: new THREE.Color(0xae38ff),
    emissiveIntensity: 2.35,
    roughness: 0.16,
    metalness: 0.1,
  });
  const rimMat = createFresnelRimMaterial(0xc055ff);

  // Subtle metallic ogive tip cap collar accent
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x625a75,
    metalness: 0.92,
    roughness: 0.20,
  });
  const tipCapGeo = new THREE.CylinderGeometry(0.018, 0.080, 0.19, 24);

  // Exact triangular arrangement from reference:
  // 1 top-center, 2 symmetric lower left & right
  const layout: [number, number, number][] = [
    [0, 0.17, 0],
    [-0.31, -0.14, 0],
    [0.31, -0.14, 0],
  ];

  for (const [bx, by, bz] of layout) {
    const round = new THREE.Group();
    round.position.set(bx, by, bz);

    const mesh = new THREE.Mesh(bulletGeo, casingMat);
    mesh.castShadow = true;
    round.add(mesh);

    const tip = new THREE.Mesh(tipCapGeo, tipMat);
    tip.position.y = 0.18;
    round.add(tip);

    // Purple emissive collar seated inside extractor groove
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = -0.220;
    round.add(band);

    // Sharp purple Fresnel contour outline
    const halo = new THREE.Mesh(bulletGeo, rimMat);
    halo.scale.set(1.11, 1.05, 1.11);
    round.add(halo);

    body.add(round);
  }

  // Thin tilted violet orbital halo encircling the three-bullet trio
  const orbitGroup = new THREE.Group();
  orbitGroup.name = 'orbit_ring';
  const orbitMat = new THREE.MeshBasicMaterial({
    color: 0xc974ff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orbit = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.011, 8, 44),
    orbitMat
  );
  orbit.rotation.set(Math.PI * 0.44, 0.25, 0.38);
  orbitGroup.add(orbit);

  const moteGeo = new THREE.SphereGeometry(0.022, 8, 8);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xe6a8ff,
    blending: THREE.AdditiveBlending,
  });
  [0.2, 2.3, 4.4].forEach((ang) => {
    const m = new THREE.Mesh(moteGeo, moteMat);
    m.position.set(Math.cos(ang) * 0.56, Math.sin(ang) * 0.56, 0);
    orbit.add(m);
  });
  body.add(orbitGroup);

  return body;
}

/**
 * 3D Beveled Glowing Green Medical Plus matching `Neon Medical Power-Up on Mountain Road.png`.
 */
function buildMedicalPlusMesh(): THREE.Group {
  const body = new THREE.Group();
  body.name = 'pickup_body';

  const makeCrossShape = (armLen: number, armW: number): THREE.Shape => {
    const s = new THREE.Shape();
    s.moveTo(-armW, armLen);
    s.lineTo(armW, armLen);
    s.lineTo(armW, armW);
    s.lineTo(armLen, armW);
    s.lineTo(armLen, -armW);
    s.lineTo(armW, -armW);
    s.lineTo(armW, -armLen);
    s.lineTo(-armW, -armLen);
    s.lineTo(-armW, -armW);
    s.lineTo(-armLen, -armW);
    s.lineTo(-armLen, armW);
    s.lineTo(-armW, armW);
    s.closePath();
    return s;
  };

  // Rich translucent emerald-green crystal core (matches Neon Medical Power-Up reference)
  const coreShape = makeCrossShape(0.50, 0.178);
  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.038,
    bevelSize: 0.025,
    bevelSegments: 4,
  });
  coreGeo.translate(0, 0, -0.09);
  coreGeo.computeVertexNormals();

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0x05c438,
    emissive: new THREE.Color(0x00b034),
    emissiveIntensity: 0.96,
    metalness: 0.10,
    roughness: 0.10,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.92,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.castShadow = true;
  body.add(coreMesh);

  // Crisp thin luminous green neon perimeter bevel edge (never washed-out white!)
  const outerShape = makeCrossShape(0.532, 0.200);
  outerShape.holes.push(
    new THREE.Path(makeCrossShape(0.494, 0.172).getPoints())
  );
  const frameGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  frameGeo.translate(0, 0, -0.075);
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x4bff7a,
    emissive: new THREE.Color(0x16ff52),
    emissiveIntensity: 1.85,
    roughness: 0.14,
    metalness: 0.05,
  });
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  body.add(frameMesh);

  // Restrained Fresnel emerald rim halo around the cross
  const haloMat = createFresnelRimMaterial(0x2bff6c);
  const halo = new THREE.Mesh(coreGeo, haloMat);
  halo.scale.set(1.08, 1.08, 1.18);
  body.add(halo);

  // Minimal floating green power motes (6 clean points, zero noisy clutter)
  const orbitGroup = new THREE.Group();
  orbitGroup.name = 'orbit_ring';
  const moteGeo = new THREE.SphereGeometry(0.024, 8, 8);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0x8effad,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = new THREE.Mesh(moteGeo, moteMat);
    m.position.set(
      Math.cos(a) * (0.58 + (i % 2) * 0.1),
      ((i % 3) - 1) * 0.26,
      Math.sin(a) * 0.34
    );
    orbitGroup.add(m);
  }
  body.add(orbitGroup);

  return body;
}

export function buildPickupModel(kind: PickupKind): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'ammo') {
    const body = buildAmmoTripleMesh();
    const ground = buildGroundEmitter('#b042ff', 0xc974ff, 0.88);
    ground.position.y = -0.82;
    group.add(body, ground);
    group.userData.body = body;
    group.userData.groundAnchor = ground;
    group.userData.orbitRing = body.getObjectByName('orbit_ring');
  } else if (kind === 'shield') {
    const body = buildMedicalPlusMesh();
    const ground = buildGroundEmitter('#1aff5e', 0x4dff82, 0.90);
    ground.position.y = -0.82;
    group.add(body, ground);
    group.userData.body = body;
    group.userData.groundAnchor = ground;
    group.userData.orbitRing = body.getObjectByName('orbit_ring');
  } else {
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xff7700,
      emissive: new THREE.Color(0xff7700),
      emissiveIntensity: 2.3,
      roughness: 0.2,
      metalness: 0.3,
    });
    const tank = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.65, 10, 20),
      glowMat
    );
    tank.rotation.z = 0.28;
    group.add(tank);
  }

  return group;
}
