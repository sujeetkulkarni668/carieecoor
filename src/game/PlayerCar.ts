import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import {
  buildHypercarModel,
  CarModelRig,
  extractCarRig,
} from './models/CarModelBuilder';
import { BoxCollider } from './PhysicsCollision';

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

  private wheelSpin = 0;
  private gunRecoilLeft = 0;
  private gunRecoilRight = 0;
  private readonly wheelRadius = 0.37;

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
    let model = await assets.loadGLB('/assets/models/hypercar.glb');
    if (!model) {
      model = buildHypercarModel({
        carbonMap: assets.textures.carbonMap,
        carbonNormal: assets.textures.carbonNormal,
        flakeNormal: assets.textures.flakeNormal,
        clearcoatRoughness: assets.textures.clearcoatRoughness,
        tireRoughness: assets.textures.tireRoughness,
        tireNormal: assets.textures.tireNormal,
        grilleMap: assets.textures.grilleMap,
        brakeDiscMap: assets.textures.brakeDiscMap,
        titaniumHeatMap: assets.textures.titaniumHeatMap,
      });
    } else {
      // Restore silky micro-smooth clearcoat & carbon/tire PBR maps without noisy flake override
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mat = mesh.material;
          if (mat instanceof THREE.MeshPhysicalMaterial && mat.clearcoat > 0.9) {
            // Paint or glass clearcoat
            if (mat.transparent) {
              mat.envMapIntensity = 1.05;
            } else {
              mat.normalMap = assets.textures.flakeNormal;
              mat.normalScale = new THREE.Vector2(0.010, 0.010);
              mat.roughness = 0.26;
              mat.clearcoatRoughness = 0.14;
              mat.clearcoatRoughnessMap = assets.textures.clearcoatRoughness;
              mat.envMapIntensity = 0.70;
            }
            mat.needsUpdate = true;
          } else if (mat instanceof THREE.MeshPhysicalMaterial && mat.clearcoat > 0.15) {
            mat.map = assets.textures.carbonMap;
            mat.normalMap = assets.textures.carbonNormal;
            mat.normalScale = new THREE.Vector2(0.24, 0.24);
            mat.needsUpdate = true;
          }
        }
      });
    }

    this.rig = extractCarRig(model);

    // Apply runtime heat-blued anodized titanium map onto exhaust barrels & lips (GLB doesn't embed canvas textures)
    [this.rig.exhaustLeft, this.rig.exhaustRight].forEach((ex) => {
      if (!ex) return;
      ex.children.forEach((child, idx) => {
        if ((child as THREE.Mesh).isMesh && idx < 2) {
          const mat = (child as THREE.Mesh).material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.color.setHex(0xffffff);
            mat.map = assets.textures.titaniumHeatMap;
            mat.metalness = 0.92;
            mat.roughness = 0.20;
            mat.needsUpdate = true;
          }
        }
      });
    });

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

    // Crisp physical ambient-occlusion underbody contact shadow (no artificial floating blue oval!)
    const shadowGeo = new THREE.PlaneGeometry(3.2, 5.5);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: assets.textures.contactShadowMap,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.set(0, 0.016, 0);
    this.group.add(this.contactShadow);

    // Dynamic rear exhaust light: off/minimal on cruise, blazing electric blue reflection on wet road during nitro!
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

    if (this.rig.steerFL) this.rig.steerFL.rotation.y = steerAngle;
    if (this.rig.steerFR) this.rig.steerFR.rotation.y = steerAngle;

    const targetRoll = THREE.MathUtils.clamp(-lateralAccel * 0.0042, -0.08, 0.08);
    const targetPitch = THREE.MathUtils.clamp(longAccel * 0.002, -0.045, 0.055);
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

    // Active swan-neck spoiler lift
    if (this.rig.spoiler) {
      const lift = nitroActive ? 0.11 : Math.min(0.05, forwardSpeed * 0.0007);
      this.rig.spoiler.position.y = 0.90 + lift;
    }

    // Exhaust plasma shock-diamond plumes
    const flicker = 0.90 + Math.sin(timeSec * 62) * 0.10;
    for (const fm of this.flameMats) {
      fm.uniforms.uTime.value = timeSec;
      fm.uniforms.uNitro.value = nitroActive ? 1.0 : forwardSpeed > 1 ? 0.14 : 0.0;
    }
    const baseLen = forwardSpeed < 1 ? 0.01 : nitroActive ? 1.65 : 0.18;
    const baseRad = nitroActive ? 1.18 : 0.48;
    if (this.rig.flameLeft) {
      this.rig.flameLeft.visible = forwardSpeed >= 1;
      this.rig.flameLeft.scale.set(baseRad, baseRad, baseLen * flicker);
    }
    if (this.rig.flameRight) {
      this.rig.flameRight.visible = forwardSpeed >= 1;
      this.rig.flameRight.scale.set(baseRad, baseRad, baseLen * (1.9 - flicker));
    }
    if (this.thrusterLight) {
      this.thrusterLight.intensity = nitroActive ? 7.5 * flicker : 0.0;
    }

    this.gunRecoilLeft = Math.max(0, this.gunRecoilLeft - dt * 0.9);
    this.gunRecoilRight = Math.max(0, this.gunRecoilRight - dt * 0.9);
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
      out.copy(this.group.position).add(new THREE.Vector3(left ? -0.56 : 0.56, 0.68, -2.18));
    }
    return out;
  }

  public getExhaustWorldPosition(left: boolean, out: THREE.Vector3): THREE.Vector3 {
    const obj = left ? this.rig?.exhaustLeft : this.rig?.exhaustRight;
    if (obj) {
      obj.getWorldPosition(out);
    } else {
      out.copy(this.group.position).add(new THREE.Vector3(left ? -0.175 : 0.175, 0.44, 2.40));
    }
    return out;
  }
}
