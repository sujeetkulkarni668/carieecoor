import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import {
  buildHypercarModel,
  CarModelRig,
  CarTextureSet,
  extractCarRig,
} from './models/CarModelBuilder';
import { BoxCollider } from './PhysicsCollision';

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
  const base = '/assets/textures/hypercar';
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
    let model = await assets.loadGLB('/assets/models/hypercar.glb');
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
            p.color.setHex(0x0c59f0);
            p.metalness = 0.66;
            p.roughness = 0.18;
            p.normalMap = carTex.flakeNormal ?? assets.textures.flakeNormal;
            p.normalScale = new THREE.Vector2(0.018, 0.018);
            p.clearcoat = 1.0;
            p.clearcoatRoughness = 0.078;
            p.clearcoatRoughnessMap = assets.textures.clearcoatRoughness;
            p.ior = 1.54;
            p.reflectivity = 0.94;
            p.envMapIntensity = 1.15;
            p.iridescence = 0.06;
            p.iridescenceIOR = 1.38;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarCarbon': {
            const p = mat as THREE.MeshPhysicalMaterial;
            if (carTex.carbonMap) {
              p.color.setHex(0x7c8490);
              p.map = carTex.carbonMap;
            }
            p.normalMap = carTex.carbonNormal ?? assets.textures.carbonNormal;
            p.normalScale = new THREE.Vector2(0.42, 0.42);
            if (carTex.carbonRoughness) p.roughnessMap = carTex.carbonRoughness;
            p.metalness = 0.18;
            p.roughness = 0.48;
            p.clearcoat = 0.46;
            p.clearcoatRoughness = 0.22;
            p.envMapIntensity = 0.55;
            p.needsUpdate = true;
            break;
          }
          case 'HypercarGlass': {
            const p = mat as THREE.MeshPhysicalMaterial;
            p.color.setHex(0x091322);
            p.metalness = 0.06;
            p.roughness = 0.045;
            p.clearcoat = 1.0;
            p.clearcoatRoughness = 0.05;
            p.transparent = true;
            p.opacity = 0.84;
            p.envMapIntensity = 1.25;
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
            mat.normalScale = new THREE.Vector2(0.55, 0.55);
            mat.roughness = 0.86;
            mat.metalness = 0.05;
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
            mat.color.setHex(0xffffff);
            mat.map = carTex.titaniumHeatMap ?? assets.textures.titaniumHeatMap;
            mat.metalness = 0.94;
            mat.roughness = 0.18;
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
            mat.emissive.setHex(0xe60c1c);
            mat.emissiveIntensity = 2.3;
            mat.needsUpdate = true;
            this.tailLedMats.push(mat);
            break;
          }
          case 'HypercarRedAccent': {
            mat.color.setHex(0xcc0818);
            mat.emissive.setHex(0xff0016);
            mat.emissiveIntensity = 1.55;
            mat.roughness = 0.14;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarDRLWhite': {
            mat.color.setHex(0xf8fcff);
            mat.emissive.setHex(0xdff4ff);
            mat.emissiveIntensity = 2.05;
            mat.roughness = 0.10;
            mat.needsUpdate = true;
            break;
          }
          case 'HypercarExhaustBore': {
            this.exhaustBoreMats.push(mat);
            break;
          }
          default:
            break;
        }
      });
    }

    this.rig = extractCarRig(model);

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
      const target = braking ? 3.8 : 2.3;
      tm.emissiveIntensity = THREE.MathUtils.lerp(tm.emissiveIntensity, target, 1 - Math.exp(-14 * dt));
    }
    for (const bm of this.exhaustBoreMats) {
      const target = nitroActive ? 1.8 : 0.12;
      bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, target, 1 - Math.exp(-16 * dt));
    }

    // Exhaust plasma shock-diamond plumes
    const flicker = 0.90 + Math.sin(timeSec * 62) * 0.10;
    for (const fm of this.flameMats) {
      fm.uniforms.uTime.value = timeSec;
      fm.uniforms.uNitro.value = nitroActive ? 1.0 : forwardSpeed > 1 ? 0.08 : 0.0;
    }
    const baseLen = forwardSpeed < 1 ? 0.01 : nitroActive ? 1.65 : 0.07;
    const baseRad = nitroActive ? 1.15 : 0.24;
    if (this.rig.flameLeft) {
      this.rig.flameLeft.visible = nitroActive || forwardSpeed >= 18;
      this.rig.flameLeft.scale.set(baseRad, baseRad, baseLen * flicker);
    }
    if (this.rig.flameRight) {
      this.rig.flameRight.visible = nitroActive || forwardSpeed >= 18;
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
    } else {
      this.shieldMesh.visible = false;
    }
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
