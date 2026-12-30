import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AssetManager } from './AssetManager';
import {
  buildHypercarModel,
  CarModelRig,
  CarTextureSet,
  extractCarRig,
} from './models/CarModelBuilder';
import {
  BoxCollider,
  CollisionLayer,
  CompoundCollider,
  LocalShapeDef,
} from './PhysicsCollision';

/**
 * Six-part fitted compound collider matching the sculpted hypercar body,
 * low nose/splitter, narrow canopy dome, rear haunches, and rear wing.
 * Local frame: -Z forward, +Y up (mirrors hypercar chassis rig).
 */
const PLAYER_COLLIDER_SHAPES: readonly LocalShapeDef[] = [
  // Front low nose & splitter wedge
  { kind: 'obb', offset: [0, 0.25, -1.92], halfExtents: [0.86, 0.14, 0.40] },
  // Front fenders, hood & dual hood-mounted gun housings
  { kind: 'obb', offset: [0, 0.44, -1.14], halfExtents: [1.02, 0.25, 0.56] },
  // Center cabin tub, doors & side skirts
  { kind: 'obb', offset: [0, 0.46, 0.18], halfExtents: [1.05, 0.28, 0.78] },
  // Narrow cockpit greenhouse / canopy roof (trimmed to roofline)
  { kind: 'obb', offset: [0, 0.89, 0.14], halfExtents: [0.58, 0.16, 0.56] },
  // Rear fenders, engine deck & diffuser
  { kind: 'obb', offset: [0, 0.48, 1.56], halfExtents: [1.06, 0.33, 0.74] },
  // Rear aerodynamic wing airfoil
  { kind: 'obb', offset: [0, 0.97, 2.00], halfExtents: [0.97, 0.10, 0.24] },
];

const PLAYER_SHIELD_SHAPES: readonly LocalShapeDef[] = [
  { kind: 'sphere', offset: [0, 0.72, 0], radius: 2.55 },
];

function loadTex(
  loader: THREE.TextureLoader,
  url: string,
  opts: { srgb?: boolean; repeat?: boolean; anisotropy?: number } = {}
): Promise<THREE.Texture | undefined> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        if (opts.repeat !== false) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
        }
        tex.anisotropy = opts.anisotropy ?? 8;
        if (opts.srgb) tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(undefined)
    );
  });
}

async function loadHypercarTextures(): Promise<CarTextureSet> {
  const loader = new THREE.TextureLoader();
  const base = './assets/textures/hypercar';
  const [
    carbonMap,
    carbonNormal,
    carbonRoughness,
    flakeNormal,
    tireMap,
    tireNormal,
    tireRoughness,
    grilleMap,
    grilleNormal,
    brakeDiscMap,
    brakeDiscNormal,
    titaniumHeatMap,
    badgeMap,
    taillightLensMap,
  ] = await Promise.all([
    loadTex(loader, `${base}/carbon_albedo.png`, { srgb: true }),
    loadTex(loader, `${base}/carbon_normal.png`),
    loadTex(loader, `${base}/carbon_roughness.png`),
    loadTex(loader, `${base}/paint_flake_normal.png`),
    loadTex(loader, `${base}/tire_albedo.png`, { srgb: true }),
    loadTex(loader, `${base}/tire_normal.png`),
    loadTex(loader, `${base}/tire_roughness.png`),
    loadTex(loader, `${base}/grille_albedo.png`, { srgb: true }),
    loadTex(loader, `${base}/grille_normal.png`),
    loadTex(loader, `${base}/brake_disc_albedo.png`, { srgb: true, repeat: false }),
    loadTex(loader, `${base}/brake_disc_normal.png`, { repeat: false }),
    loadTex(loader, `${base}/titanium_heat.png`, { srgb: true, repeat: false }),
    loadTex(loader, `${base}/badge_vs.png`, { srgb: true, repeat: false }),
    loadTex(loader, `${base}/taillight_lens.png`, { srgb: true }),
  ]);

  return {
    carbonMap,
    carbonNormal,
    carbonRoughness,
    flakeNormal,
    tireMap,
    tireNormal,
    tireRoughness,
    grilleMap,
    grilleNormal,
    brakeDiscMap,
    brakeDiscNormal,
    titaniumHeatMap,
    badgeMap,
    taillightLensMap,
  };
}

function createPlasmaPlumeMaterial(isCore: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uNitro: { value: 0 },
      uIsCore: { value: isCore ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNitro;
      uniform float uIsCore;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        // Cone UV.y runs base->tip or tip->base; smooth edge + shock diamond modulation
        float axis = clamp(vUv.y, 0.0, 1.0);
        float tipFade = smoothstep(0.0, 0.14, axis) * smoothstep(1.0, 0.25, axis);
        float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.15);
        float shock = 0.72 + 0.28 * sin(axis * 28.0 - uTime * 48.0);
        vec3 coreCol = mix(vec3(0.14, 0.56, 1.0), vec3(0.86, 0.96, 1.0), smoothstep(0.45, 0.96, axis));
        vec3 outerCol = mix(vec3(0.38, 0.10, 0.96), vec3(0.05, 0.44, 0.98), smoothstep(0.1, 0.85, axis));
        vec3 col = mix(outerCol, coreCol, uIsCore) * (0.95 + uNitro * 0.85) * shock;
        float alpha = fresnel * tipFade * mix(0.65, 0.92, uIsCore) * (0.22 + 0.78 * uNitro);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export class PlayerCar {
  public readonly group = new THREE.Group();
  public rig!: CarModelRig;
  public readonly shieldMesh: THREE.Mesh;
  private readonly shieldMat: THREE.MeshPhysicalMaterial;
  private contactShadow!: THREE.Mesh;
  private thrusterLight!: THREE.PointLight;
  private readonly flameMats: THREE.ShaderMaterial[] = [];
  private tailLedMats: THREE.MeshStandardMaterial[] = [];
  private exhaustBoreMats: THREE.MeshStandardMaterial[] = [];

  private wheelSpin = 0;
  private gunRecoilLeft = 0;
  private gunRecoilRight = 0;
  private readonly wheelRadius = 0.372;

  public readonly chassisCollider = new CompoundCollider(
    PLAYER_COLLIDER_SHAPES,
    CollisionLayer.PLAYER,
    CollisionLayer.ENEMY |
      CollisionLayer.OBSTACLE |
      CollisionLayer.PICKUP |
      CollisionLayer.ENEMY_PROJECTILE |
      CollisionLayer.THREAT
  );
  public readonly shieldCollider = new CompoundCollider(
    PLAYER_SHIELD_SHAPES,
    CollisionLayer.PLAYER,
    CollisionLayer.ENEMY_PROJECTILE | CollisionLayer.THREAT
  );
  private readonly prevPosition = new THREE.Vector3();
  private hasPrevPosition = false;
  private readonly _syncPos = new THREE.Vector3();
  private readonly _syncQuat = new THREE.Quaternion();

  constructor() {
    const shieldGeo = new THREE.SphereGeometry(2.95, 32, 24);
    shieldGeo.scale(0.86, 0.56, 1.08);
    this.shieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x38f8ff,
      emissive: new THREE.Color(0x00aaff),
      emissiveIntensity: 1.0,
      transparent: true,
      opacity: 0.0,
      roughness: 0.08,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.shieldMesh.position.set(0, 0.72, 0);
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);
  }

  public async init(assets: AssetManager): Promise<void> {
    const carTex = await loadHypercarTextures();
    let model = await assets.loadGLB('./assets/models/hypercar.glb');
    if (!model) {
      model = buildHypercarModel({
        ...carTex,
        clearcoatRoughness: assets.textures.clearcoatRoughness,
      });
    } else {
      // Bind crisp high-resolution PBR textures by material name after GLB load
      model.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material;
        if (!(mat instanceof THREE.MeshStandardMaterial)) return;

        switch (mat.name) {
          case 'HypercarPaintBlue': {
            const p = mat as THREE.MeshPhysicalMaterial;
            p.color.setHex(0x0944c4);
            p.metalness = 0.68;
            p.roughness = 0.25;
            p.normalMap = carTex.flakeNormal ?? assets.textures.flakeNormal;
            p.normalScale = new THREE.Vector2(0.012, 0.012);
            p.clearcoat = 0.90;
            p.clearcoatRoughness = 0.135;
            p.clearcoatRoughnessMap = assets.textures.clearcoatRoughness;
            p.ior = 1.50;
            p.reflectivity = 0.86;
            p.envMapIntensity = 0.78;
            p.iridescence = 0.02;
            p.iridescenceIOR = 1.38;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarCarbon': {
            const p = mat as THREE.MeshPhysicalMaterial;
            if (carTex.carbonMap) {
              p.color.setHex(0x525760);
              p.map = carTex.carbonMap;
            }
            p.normalMap = carTex.carbonNormal ?? assets.textures.carbonNormal;
            p.normalScale = new THREE.Vector2(0.22, 0.22);
            if (carTex.carbonRoughness) p.roughnessMap = carTex.carbonRoughness;
            p.metalness = 0.14;
            p.roughness = 0.50;
            p.clearcoat = 0.35;
            p.clearcoatRoughness = 0.24;
            p.envMapIntensity = 0.38;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarGlass': {
            const p = mat as THREE.MeshPhysicalMaterial;
            p.color.setHex(0x0b1624);
            p.metalness = 0.05;
            p.roughness = 0.06;
            p.clearcoat = 0.95;
            p.clearcoatRoughness = 0.045;
            p.transparent = true;
            p.opacity = 0.72;
            p.envMapIntensity = 1.05;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarGlossBlack': {
            const p = mat as THREE.MeshPhysicalMaterial;
            p.color.setHex(0x0a0d12);
            p.metalness = 0.18;
            p.roughness = 0.16;
            p.clearcoat = 0.78;
            p.clearcoatRoughness = 0.10;
            p.envMapIntensity = 0.75;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarGunmetal': {
            mat.color.setHex(0x252a33);
            mat.metalness = 0.84;
            mat.roughness = 0.34;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarTitanium': {
            mat.color.setHex(0x5d6675);
            mat.metalness = 0.86;
            mat.roughness = 0.30;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarRimBlack': {
            mat.color.setHex(0x1a1e26);
            mat.metalness = 0.84;
            mat.roughness = 0.28;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarRimMachined': {
            mat.color.setHex(0x3e4550);
            mat.metalness = 0.86;
            mat.roughness = 0.28;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarGoldCap': {
            mat.color.setHex(0xb89238);
            mat.metalness = 0.88;
            mat.roughness = 0.28;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarCaliperRed': {
            const p = mat as THREE.MeshPhysicalMaterial;
            p.color.setHex(0xb8141c);
            p.metalness = 0.20;
            p.roughness = 0.22;
            p.clearcoat = 0.82;
            p.clearcoatRoughness = 0.12;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarGrille': {
            if (carTex.grilleMap) {
              mat.color.setHex(0xffffff);
              mat.map = carTex.grilleMap;
            }
            if (carTex.grilleNormal) {
              mat.normalMap = carTex.grilleNormal;
              mat.normalScale = new THREE.Vector2(0.75, 0.75);
            }
            mat.metalness = 0.52;
            mat.roughness = 0.54;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarTire': {
            if (carTex.tireMap) {
              mat.color.setHex(0xffffff);
              mat.map = carTex.tireMap;
            }
            mat.roughnessMap = carTex.tireRoughness ?? assets.textures.tireRoughness;
            mat.normalMap = carTex.tireNormal ?? assets.textures.tireNormal;
            mat.normalScale = new THREE.Vector2(0.42, 0.42);
            mat.roughness = 0.88;
            mat.metalness = 0.04;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarBrakeDisc': {
            if (carTex.brakeDiscMap) {
              mat.color.setHex(0xffffff);
              mat.map = carTex.brakeDiscMap;
            }
            if (carTex.brakeDiscNormal) {
              mat.normalMap = carTex.brakeDiscNormal;
              mat.normalScale = new THREE.Vector2(0.8, 0.8);
            }
            mat.metalness = 0.88;
            mat.roughness = 0.30;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarExhaustTitanium': {
            mat.color.setHex(0x525864);
            mat.map = null;
            mat.metalness = 0.78;
            mat.roughness = 0.42;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarBadgeVS': {
            if (carTex.badgeMap) {
              mat.color.setHex(0xffffff);
              mat.map = carTex.badgeMap;
              mat.transparent = true;
              mat.alphaTest = 0.2;
              mat.needsUpdate = true;
            }
            break;
          }
          case 'HypercarTailLED': {
            if (carTex.taillightLensMap) {
              mat.color.setHex(0xffffff);
              mat.map = carTex.taillightLensMap;
              mat.emissiveMap = carTex.taillightLensMap;
            }
            mat.emissive.setHex(0xc90c1a);
            mat.emissiveIntensity = 1.75;
            mat.roughness = 0.16;
            mat.needsUpdate = true;
            this.tailLedMats.push(mat);
            break;
          }
          case 'HypercarDRLWhite': {
            mat.color.setHex(0xf6faff);
            mat.emissive.setHex(0xdbefff);
            mat.emissiveIntensity = 1.75;
            mat.roughness = 0.12;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarAmberMarker': {
            mat.color.setHex(0xe6881c);
            mat.emissive.setHex(0xc96500);
            mat.emissiveIntensity = 0.95;
            mat.roughness = 0.20;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarExhaustBore': {
            mat.emissiveIntensity = 0.0;
            this.exhaustBoreMats.push(mat);
            break;
          }
          default:
            break;
        }
      });
    }

    this.rig = extractCarRig(model);

    // Batch static chassis meshes by material (~150 draw calls -> ~10!), preserving all
    // articulated children (gun_left, gun_right, spoiler, exhaust_left, exhaust_right).
    const skipSet = new Set<THREE.Object3D>([
      this.rig.gunLeft,
      this.rig.gunRight,
      this.rig.spoiler,
      this.rig.exhaustLeft,
      this.rig.exhaustRight,
    ].filter(Boolean) as THREE.Object3D[]);

    const isInsideSkipped = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== this.rig.chassis) {
        if (skipSet.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };

    this.rig.chassis.updateMatrixWorld(true);
    const invChassis = new THREE.Matrix4().copy(this.rig.chassis.matrixWorld).invert();
    const toRemove: THREE.Mesh[] = [];
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const castFlags = new Map<THREE.Material, boolean>();
    const recvFlags = new Map<THREE.Material, boolean>();

    this.rig.chassis.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      if (isInsideSkipped(obj)) return;
      const mesh = obj as THREE.Mesh;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) return;
      let geo = mesh.geometry.clone();
      if (geo.index) {
        const nonIdx = geo.toNonIndexed();
        geo.dispose();
        geo = nonIdx;
      }
      const rel = new THREE.Matrix4().multiplyMatrices(invChassis, mesh.matrixWorld);
      geo.applyMatrix4(rel);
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
      toRemove.push(mesh);
    });

    for (const m of toRemove) {
      m.parent?.remove(m);
    }
    for (const [mat, geos] of buckets.entries()) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (merged) {
        const m = new THREE.Mesh(merged, mat);
        m.castShadow = Boolean(castFlags.get(mat));
        m.receiveShadow = Boolean(recvFlags.get(mat));
        this.rig.chassis.add(m);
      }
      if (geos.length > 1) geos.forEach((g) => g.dispose());
    }

    // Ensure dynamic materials are tracked even on procedural fallback
    if (this.tailLedMats.length === 0 || this.exhaustBoreMats.length === 0) {
      model.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mat = (obj as THREE.Mesh).material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (mat.name === 'HypercarTailLED' && !this.tailLedMats.includes(mat)) {
            this.tailLedMats.push(mat);
          } else if (mat.name === 'HypercarExhaustBore' && !this.exhaustBoreMats.includes(mat)) {
            this.exhaustBoreMats.push(mat);
          }
        }
      });
    }

    // Upgrade exhaust flame meshes to animated shock-diamond plasma shaders at runtime
    const coreFlameMat = createPlasmaPlumeMaterial(true);
    const outerFlameMat = createPlasmaPlumeMaterial(false);
    this.flameMats.push(coreFlameMat, outerFlameMat);
    [this.rig.flameLeft, this.rig.flameRight].forEach((fg) => {
      if (!fg) return;
      fg.children.forEach((child, idx) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = idx === 0 ? coreFlameMat : outerFlameMat;
        }
      });
    });

    this.group.add(this.rig.root);

    // Crisp physical ambient-occlusion underbody contact shadow fitted to hypercar V2 footprint
    const shadowGeo = new THREE.PlaneGeometry(3.15, 5.45);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: assets.textures.contactShadowMap,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.set(0, 0.014, -0.02);
    this.group.add(this.contactShadow);

    // Dynamic rear exhaust light: off/minimal on cruise, electric blue reflection on wet road during nitro!
    this.thrusterLight = new THREE.PointLight(0x2892ff, 0.0, 18, 1.9);
    this.thrusterLight.position.set(0, 0.65, 3.0);
    this.group.add(this.thrusterLight);
  }

  public triggerGunRecoil(left: boolean): void {
    if (left) this.gunRecoilLeft = 0.12;
    else this.gunRecoilRight = 0.12;
  }

  public updateVisuals(
    dt: number,
    forwardSpeed: number,
    steerAngle: number,
    driftAngle: number,
    lateralAccel: number,
    longAccel: number,
    shieldActive: boolean,
    nitroActive: boolean,
    timeSec: number
  ): void {
    if (!this.rig) return;

    this.wheelSpin -= (forwardSpeed * dt) / this.wheelRadius;
    const wheels = [
      this.rig.wheelFL,
      this.rig.wheelFR,
      this.rig.wheelRL,
      this.rig.wheelRR,
    ];
    for (const w of wheels) {
      if (w) w.rotation.x = this.wheelSpin;
    }

    // Track-stiff front wheel steering cap so tires stay tucked inside fenders during full lock + roll
    const visualSteer = steerAngle * 0.50;
    if (this.rig.steerFL) this.rig.steerFL.rotation.y = visualSteer;
    if (this.rig.steerFR) this.rig.steerFR.rotation.y = visualSteer;

    const targetRoll = THREE.MathUtils.clamp(-lateralAccel * 0.0032, -0.045, 0.045);
    const targetPitch = THREE.MathUtils.clamp(longAccel * 0.0018, -0.038, 0.045);
    const heave = Math.sin(timeSec * 22) * Math.min(1, forwardSpeed / 70) * 0.005;

    this.rig.chassis.rotation.z = THREE.MathUtils.lerp(
      this.rig.chassis.rotation.z,
      targetRoll,
      1 - Math.exp(-12 * dt)
    );
    this.rig.chassis.rotation.x = THREE.MathUtils.lerp(
      this.rig.chassis.rotation.x,
      targetPitch,
      1 - Math.exp(-10 * dt)
    );
    this.rig.chassis.position.y = heave;
    this.rig.root.rotation.y = driftAngle;
    if (this.contactShadow) {
      this.contactShadow.rotation.y = driftAngle;
    }

    // Active rear wing aero lift & pitch response
    if (this.rig.spoiler) {
      const lift = nitroActive ? 0.09 : Math.min(0.04, forwardSpeed * 0.0005);
      this.rig.spoiler.position.y = 0.89 + lift;
    }

    // Dynamic taillight braking/drift glow & exhaust afterburner interior glow
    const braking = longAccel < -4.0 || Math.abs(driftAngle) > 0.14;
    for (const tm of this.tailLedMats) {
      const target = braking ? 3.4 : 1.75;
      tm.emissiveIntensity = THREE.MathUtils.lerp(tm.emissiveIntensity, target, 1 - Math.exp(-14 * dt));
    }
    for (const bm of this.exhaustBoreMats) {
      const target = nitroActive ? 1.6 : 0.0;
      bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, target, 1 - Math.exp(-16 * dt));
    }

    // Exhaust plasma shock-diamond plumes
    const flicker = 0.90 + Math.sin(timeSec * 62) * 0.10;
    for (const fm of this.flameMats) {
      fm.uniforms.uTime.value = timeSec;
      fm.uniforms.uNitro.value = nitroActive ? 1.0 : forwardSpeed > 1 ? 0.08 : 0.0;
    }
    const baseLen = forwardSpeed < 1 ? 0.01 : nitroActive ? 1.55 : 0.0;
    const baseRad = nitroActive ? 1.05 : 0.01;
    if (this.rig.flameLeft) {
      this.rig.flameLeft.visible = nitroActive;
      this.rig.flameLeft.scale.set(baseRad, baseRad, baseLen * flicker);
    }
    if (this.rig.flameRight) {
      this.rig.flameRight.visible = nitroActive;
      this.rig.flameRight.scale.set(baseRad, baseRad, baseLen * (1.9 - flicker));
    }
    if (this.thrusterLight) {
      this.thrusterLight.intensity = nitroActive ? 7.5 * flicker : 0.0;
    }

    this.gunRecoilLeft = Math.max(0, this.gunRecoilLeft - dt * 1.15);
    this.gunRecoilRight = Math.max(0, this.gunRecoilRight - dt * 1.15);
    if (this.rig.gunLeft) this.rig.gunLeft.position.z = -1.24 + this.gunRecoilLeft;
    if (this.rig.gunRight) this.rig.gunRight.position.z = -1.24 + this.gunRecoilRight;

    if (shieldActive) {
      this.shieldMesh.visible = true;
      this.shieldMat.opacity = 0.24 + Math.sin(timeSec * 10) * 0.06;
      this.shieldMesh.rotation.y += dt * 1.4;
      this.shieldCollider.enabled = true;
    } else {
      this.shieldMesh.visible = false;
      this.shieldCollider.enabled = false;
    }
  }

  public resetColliderHistory(): void {
    this.hasPrevPosition = false;
    this.syncColliders(true);
  }

  /**
   * Syncs the 6-part hypercar compound collider to the chassis' exact world transform
   * (road yaw + drift yaw + suspension pitch, roll & heave) and records previous position
   * for continuous relative swept collision tests.
   */
  public syncColliders(snapPrev = false): void {
    if (snapPrev || !this.hasPrevPosition) {
      this.prevPosition.copy(this.group.position);
      this.hasPrevPosition = true;
    }

    this.group.updateMatrixWorld(true);
    if (this.rig?.chassis) {
      this.rig.chassis.getWorldPosition(this._syncPos);
      this.rig.chassis.getWorldQuaternion(this._syncQuat);
      this.chassisCollider.syncFromQuaternion(this._syncPos, this._syncQuat);
    } else {
      this.chassisCollider.syncFromPosYaw(
        this.group.position,
        this.group.rotation.y
      );
    }
    this.shieldCollider.syncFromPosYaw(
      this.group.position,
      this.group.rotation.y + (this.rig ? this.rig.root.rotation.y : 0)
    );
  }

  /**
   * Captures current car position as prevPosition BEFORE moving `group.position` this frame.
   */
  public recordPrevPosition(): void {
    this.prevPosition.copy(this.group.position);
    this.hasPrevPosition = true;
  }

  public getCompoundCollider(): CompoundCollider {
    return this.chassisCollider;
  }

  public getShieldCollider(): CompoundCollider {
    return this.shieldCollider;
  }

  public getPrevPosition(): THREE.Vector3 {
    return this.prevPosition;
  }

  public getCollider(): BoxCollider {
    return {
      center: new THREE.Vector3(
        this.group.position.x,
        this.group.position.y + 0.65,
        this.group.position.z
      ),
      halfExtents: new THREE.Vector3(1.08, 0.58, 2.34),
      rotationY: this.group.rotation.y + (this.rig ? this.rig.root.rotation.y : 0),
    };
  }

  public getWorldForward(out: THREE.Vector3): THREE.Vector3 {
    const yaw = this.group.rotation.y + (this.rig ? this.rig.root.rotation.y : 0);
    return out.set(-Math.sin(yaw), 0.042, -Math.cos(yaw)).normalize();
  }

  public getMuzzleWorldPosition(left: boolean, out: THREE.Vector3): THREE.Vector3 {
    const obj = left ? this.rig?.muzzleLeft : this.rig?.muzzleRight;
    if (obj) {
      obj.getWorldPosition(out);
    } else {
      out.copy(this.group.position).add(new THREE.Vector3(left ? -0.56 : 0.56, 0.56, -1.92));
    }
    return out;
  }

  public getExhaustWorldPosition(left: boolean, out: THREE.Vector3): THREE.Vector3 {
    const obj = left ? this.rig?.exhaustLeft : this.rig?.exhaustRight;
    if (obj) {
      obj.getWorldPosition(out);
    } else {
      out.copy(this.group.position).add(new THREE.Vector3(left ? -0.185 : 0.185, 0.555, 2.31));
    }
    return out;
  }
}
