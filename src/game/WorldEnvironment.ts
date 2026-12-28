import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AssetManager } from './AssetManager';
import {
  buildBuildingModel,
  buildCliffRockModel,
  buildConiferTreeModel,
  BuildingStyle,
  EnvTextureSet,
} from './models/EnvironmentModelBuilder';
import { RoadPath } from './RoadPath';

interface RoadChunk {
  group: THREE.Group;
  sStart: number;
  index: number;
  dynamicGeos: THREE.BufferGeometry[];
}

export class WorldEnvironment {
  public readonly roadPath = new RoadPath();
  private readonly chunkLen = 40;
  private readonly slicesPerChunk = 20; // 2m slices for silky-smooth road curves & barriers
  private readonly numChunks = 14; // 560m continuous curved horizon
  private readonly chunks: RoadChunk[] = [];

  private asphaltMat!: THREE.MeshStandardMaterial;
  private groundMat!: THREE.MeshStandardMaterial;
  private shoulderMat!: THREE.MeshStandardMaterial;
  private railMat!: THREE.MeshStandardMaterial;
  private guardSteelMat!: THREE.MeshStandardMaterial;
  private mountainMat!: THREE.MeshStandardMaterial;
  private distantPeakMat!: THREE.MeshStandardMaterial;
  private tunnelMat!: THREE.MeshStandardMaterial;
  private tunnelPortalMat!: THREE.MeshStandardMaterial;
  private lampGlowMat!: THREE.MeshStandardMaterial;
  private tunnelLightMat!: THREE.MeshStandardMaterial;
  private lineMat!: THREE.MeshBasicMaterial;
  private signMat!: THREE.MeshStandardMaterial;
  private chevronMat!: THREE.MeshStandardMaterial;
  private barkMat!: THREE.MeshStandardMaterial;
  private leafMat!: THREE.MeshStandardMaterial;
  private rockMat!: THREE.MeshStandardMaterial;
  private studMat!: THREE.MeshStandardMaterial;
  private grassMat!: THREE.MeshStandardMaterial;
  private godRayMat!: THREE.ShaderMaterial;
  private mistMat!: THREE.ShaderMaterial;
  private bridgeCableMat!: THREE.MeshStandardMaterial;

  // Shared prop geometries (disposed cleanly on dispose())
  private readonly dashGeo = new THREE.PlaneGeometry(0.18, 3.2).rotateX(-Math.PI / 2);
  private readonly edgeLineGeo = new THREE.PlaneGeometry(0.20, 2.08).rotateX(-Math.PI / 2);
  private readonly poleGeo = new THREE.CylinderGeometry(0.08, 0.13, 7.6, 12);
  private readonly armGeo = this.createGooseneckArmGeometry();
  private readonly bulbGeo = new RoundedBoxGeometry(0.92, 0.11, 0.34, 2, 0.035);
  private readonly postGeo = new RoundedBoxGeometry(0.14, 0.94, 0.16, 2, 0.02);
  private readonly mistGeo = new THREE.PlaneGeometry(118, 34);
  private readonly peakGeo = this.createSmoothMountainGeometry(155, 118, 66);
  private readonly farPeakGeo = this.createSmoothMountainGeometry(220, 150, 96);
  private readonly gantryPillarGeo = new THREE.CylinderGeometry(0.22, 0.28, 8.2, 16);
  private readonly trussStrutGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.34, 6);
  private readonly pylonGeo = new RoundedBoxGeometry(1.5, 29, 1.9, 3, 0.28);
  private readonly tunnelLightGeo = new RoundedBoxGeometry(3.6, 0.14, 1.35, 2, 0.04);
  private readonly tunnelRibGeo = new THREE.TorusGeometry(10.6, 0.34, 12, 40, Math.PI);
  private readonly studGeo = new RoundedBoxGeometry(0.16, 0.045, 0.24, 1, 0.015);
  private readonly grassGeo = this.createCrossedGrassGeometry();
  private readonly chevronGeo = new RoundedBoxGeometry(1.1, 1.1, 0.08, 2, 0.02);
  private readonly chevronPostGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.65, 8);
  private readonly trunkGeo = new THREE.CylinderGeometry(0.12, 0.30, 4.4, 8);
  private readonly pineTierLowGeo = new THREE.ConeGeometry(1.9, 5.2, 7);
  private readonly rockLowGeo = new THREE.IcosahedronGeometry(1.9, 1);
  private readonly godRayGeo = new THREE.ConeGeometry(6.5, 52, 16, 1, true);

  private readonly buildingTemplates: THREE.Group[] = [];
  private coniferTemplate: THREE.Group | null = null;
  private cliffRockTemplate: THREE.Group | null = null;

  public godRaysEnabled = true;

  constructor(private readonly scene: THREE.Scene) {}

  private createGooseneckArmGeometry(): THREE.BufferGeometry {
    // Real curved highway streetlight arm sweeping smoothly outward & slightly up to Cobra-head luminaire
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.15, -0.45, 0),
      new THREE.Vector3(0.75, 0.22, 0),
      new THREE.Vector3(-0.25, 0.34, 0),
      new THREE.Vector3(-1.05, 0.20, 0),
    ]);
    return new THREE.TubeGeometry(curve, 16, 0.062, 10, false);
  }

  private createCrossedGrassGeometry(): THREE.BufferGeometry {
    const p1 = new THREE.PlaneGeometry(1.15, 0.78);
    const p2 = new THREE.PlaneGeometry(1.15, 0.78);
    p2.rotateY(Math.PI / 2);
    const pos1 = p1.attributes.position.array as Float32Array;
    const pos2 = p2.attributes.position.array as Float32Array;
    const uv1 = p1.attributes.uv.array as Float32Array;
    const uv2 = p2.attributes.uv.array as Float32Array;
    const n1 = p1.attributes.normal.array as Float32Array;
    const n2 = p2.attributes.normal.array as Float32Array;

    const pos = new Float32Array(pos1.length + pos2.length);
    pos.set(pos1, 0);
    pos.set(pos2, pos1.length);
    const uv = new Float32Array(uv1.length + uv2.length);
    uv.set(uv1, 0);
    uv.set(uv2, uv1.length);
    const norm = new Float32Array(n1.length + n2.length);
    norm.set(n1, 0);
    norm.set(n2, n1.length);

    const idx1 = Array.from(p1.index!.array);
    const idx2 = Array.from(p2.index!.array).map((v) => v + 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setIndex([...idx1, ...idx2]);
    p1.dispose();
    p2.dispose();
    return geo;
  }

  /**
   * Sculpted multi-ridge alpine massif with vertex colors blending warm sunlit
   * slate rock faces, pine-covered lower slopes, and cool atmospheric shadows.
   */
  private createSmoothMountainGeometry(
    width: number,
    depth: number,
    maxHeight: number
  ): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(width, depth, 52, 40);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const lowSlopeCol = new THREE.Color(0x2f432b);   // alpine pine & moss base
    const midRockCol = new THREE.Color(0x5e5c56);    // weathered warm granite cliff
    const ridgeCapCol = new THREE.Color(0x88847b);   // sunlit high slate crest
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const fx = Math.max(0, 1 - Math.abs(x) / (width * 0.5));
      const fz = Math.max(0, 1 - Math.abs(z) / (depth * 0.5));
      const env = Math.pow(fx * fz, 0.72);
      const r1 = 1.0 - Math.abs(Math.sin(x * 0.032 + z * 0.024));
      const r2 = 1.0 - Math.abs(Math.cos(x * 0.068 - z * 0.058));
      const detail = Math.sin(x * 0.14 + z * 0.11) * 0.08;
      const hNorm = THREE.MathUtils.clamp(env * (0.42 + r1 * 0.44 + r2 * 0.22 + detail), 0, 1);
      const h = hNorm * maxHeight - 2.2;
      pos.setY(i, h);

      if (hNorm < 0.36) {
        tmpCol.copy(lowSlopeCol).lerp(midRockCol, THREE.MathUtils.smoothstep(hNorm, 0.16, 0.36));
      } else {
        tmpCol.copy(midRockCol).lerp(ridgeCapCol, THREE.MathUtils.smoothstep(hNorm, 0.48, 0.88));
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  public init(assets: AssetManager): void {
    // Silky smooth dielectric wet/dry asphalt PBR (removed parallax shift hack to eliminate grazing shimmer!)
    this.asphaltMat = new THREE.MeshStandardMaterial({
      map: assets.textures.asphaltMap,
      roughnessMap: assets.textures.asphaltRoughness,
      normalMap: assets.textures.asphaltNormal,
      aoMap: assets.textures.asphaltAo,
      aoMapIntensity: 0.58,
      normalScale: new THREE.Vector2(0.045, 0.045),
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.48,
    });

    // Smooth olive coastal terrain ground
    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0x3b4432,
      roughnessMap: assets.textures.concreteRoughness,
      normalMap: assets.textures.rockNormal,
      normalScale: new THREE.Vector2(0.08, 0.08),
      roughness: 0.96,
      metalness: 0.01,
    });

    // Warm compacted gravel/shoulder verge right outside barriers
    this.shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x6f685c,
      map: assets.textures.concreteMap,
      roughness: 0.94,
      metalness: 0.02,
    });

    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xd0cac0,
      map: assets.textures.concreteMap,
      normalMap: assets.textures.concreteNormal,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: assets.textures.concreteRoughness,
      metalness: 0.04,
      roughness: 0.88,
    });

    this.guardSteelMat = new THREE.MeshStandardMaterial({
      color: 0x6c7580,
      metalness: 0.65,
      roughness: 0.48,
    });

    this.mountainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: assets.textures.rockMap,
      normalMap: assets.textures.rockNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.96,
      metalness: 0.01,
    });

    this.distantPeakMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xbcb8b0,
      roughness: 0.98,
      metalness: 0.0,
    });

    // Smooth matte concrete tunnel shell (single continuous curved mesh eliminates seam streaks!)
    this.tunnelMat = new THREE.MeshStandardMaterial({
      map: assets.textures.concreteMap,
      normalMap: assets.textures.concreteNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      color: 0x9fa2a6,
      emissive: new THREE.Color(0x282e36),
      emissiveIntensity: 0.38,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    this.tunnelPortalMat = new THREE.MeshStandardMaterial({
      map: assets.textures.concreteMap,
      normalMap: assets.textures.concreteNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      color: 0xaba59b,
      roughness: 0.88,
      metalness: 0.04,
    });

    this.lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff0d4,
      emissive: new THREE.Color(0xffcf94),
      emissiveIntensity: 1.65,
    });

    this.tunnelLightMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e8,
      emissive: new THREE.Color(0xffdca8),
      emissiveIntensity: 1.75,
    });

    this.lineMat = new THREE.MeshBasicMaterial({
      color: 0xebeef0,
      map: assets.textures.laneLineMap,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.signMat = new THREE.MeshStandardMaterial({
      map: assets.textures.signMap,
      roughness: 0.34,
      metalness: 0.14,
    });

    this.chevronMat = new THREE.MeshStandardMaterial({
      map: assets.textures.chevronMap,
      roughness: 0.38,
      metalness: 0.12,
    });

    this.barkMat = new THREE.MeshStandardMaterial({
      map: assets.textures.barkMap,
      roughness: 0.94,
      metalness: 0.02,
    });

    // Sunlit pine foliage with natural muted evergreen tone
    this.leafMat = new THREE.MeshStandardMaterial({
      color: 0x3b5332,
      map: assets.textures.leafMap,
      roughness: 0.84,
      metalness: 0.02,
    });
    this.leafMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 sunDirSSS = normalize(vec3(0.35, 0.35, -0.85));
        vec3 viewDirSSS = normalize(vViewPosition);
        float backLight = pow(clamp(dot(viewDirSSS, -sunDirSSS), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += vec3(0.18, 0.24, 0.08) * backLight * 0.65;
        #include <dithering_fragment>
        `
      );
    };

    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0xdad5cc,
      map: assets.textures.rockMap,
      normalMap: assets.textures.rockNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: assets.textures.concreteRoughness,
      roughness: 0.94,
      metalness: 0.02,
    });

    this.studMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffb44a),
      emissiveIntensity: 1.2,
      roughness: 0.28,
    });

    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: assets.textures.grassTuftMap,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.02,
    });

    // Subtle golden sunlit volumetric shafts angled toward the low golden-hour sun
    this.godRayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xffd7a1) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.2);
          float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float alpha = edgeFade * vertFade * 0.034;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    // Ground-hugging animated valley & mountain-base mist shader (soft aerial depth without washing foreground!)
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: assets.textures.mistNoiseMap },
        uColor: { value: new THREE.Color(0xe6d4be) },
        uTime: { value: 0 },
        uOpacity: { value: 0.24 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 drift1 = vec2(vUv.x * 0.9 + uTime * 0.012, vUv.y);
          vec2 drift2 = vec2(vUv.x * 0.9 - uTime * 0.008 + 0.15, vUv.y);
          float a1 = texture2D(uMap, clamp(drift1, 0.01, 0.99)).a;
          float a2 = texture2D(uMap, clamp(drift2, 0.01, 0.99)).a;
          float mask = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float alpha = (a1 * 0.6 + a2 * 0.4) * mask * uOpacity;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    this.bridgeCableMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      metalness: 0.85,
      roughness: 0.32,
    });

    // Build all 4 rich textured architectural building templates + lush conifer + angular stratified cliff rock
    const envTex: EnvTextureSet = {
      coolFacadeMap: assets.textures.buildingFacadeMap,
      warmFacadeMap: assets.textures.buildingWarmFacadeMap,
      facadeEmissiveMap: assets.textures.buildingEmissiveMap,
      facadeRoughnessMap: assets.textures.buildingRoughnessMap,
      facadeNormal: assets.textures.buildingNormal,
      concreteMap: assets.textures.concreteMap,
      concreteNormal: assets.textures.concreteNormal,
      rockMap: assets.textures.rockMap,
      rockNormal: assets.textures.rockNormal,
      barkMap: assets.textures.barkMap,
      needleMap: assets.textures.needleBranchMap,
    };

    const styles: BuildingStyle[] = [
      'glass_tower',
      'balcony_highrise',
      'spire_tower',
      'terrace_complex',
    ];
    for (const st of styles) {
      this.buildingTemplates.push(buildBuildingModel(st, envTex));
    }

    this.coniferTemplate = buildConiferTreeModel(
      assets.textures.needleBranchMap,
      assets.textures.barkMap
    );

    this.cliffRockTemplate = buildCliffRockModel(
      assets.textures.rockMap,
      assets.textures.rockNormal
    );
    this.cliffRockTemplate.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).material = this.rockMat;
      }
    });

    this.reset();
  }

  public getRoadHalfWidthAtS(s: number): number {
    return this.roadPath.getHalfWidthAt(s);
  }

  public setMistColor(hex: number): void {
    if (this.mistMat) {
      this.mistMat.uniforms.uColor.value.setHex(hex);
    }
  }

  public setMistTime(timeSec: number): void {
    if (this.mistMat) {
      this.mistMat.uniforms.uTime.value = timeSec;
    }
  }

  public isInsideTunnelAt(s: number): boolean {
    for (const c of this.chunks) {
      const cycle = c.index % 14;
      if ((cycle === 10 || cycle === 11) && s >= c.sStart - 2 && s <= c.sStart + this.chunkLen + 2) {
        return true;
      }
    }
    return false;
  }

  /**
   * Prevents mountains, rocks, and buildings placed along curving sections from
   * ever clipping back over another part of the highway spine.
   */
  private hasRoadClearance(x: number, z: number, minClear: number, refS: number): boolean {
    const start = Math.max(0, refS - 440);
    const end = refS + 440;
    const minSq = minClear * minClear;
    for (let s = start; s <= end; s += 20) {
      const p = this.roadPath.sampleAt(s).pos;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  }

  public reset(): void {
    for (const c of this.chunks) {
      this.disposeChunk(c);
      this.scene.remove(c.group);
    }
    this.chunks.length = 0;
    this.roadPath.reset();

    for (let i = 0; i < this.numChunks; i++) {
      const sStart = -40 + i * this.chunkLen;
      const chunk = this.buildChunk(sStart, i);
      this.chunks.push(chunk);
      this.scene.add(chunk.group);
    }
  }

  public update(playerS: number): void {
    let maxIdx = 0;
    let maxS = -Infinity;
    for (const c of this.chunks) {
      if (c.index > maxIdx) maxIdx = c.index;
      if (c.sStart > maxS) maxS = c.sStart;
    }

    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (c.sStart + this.chunkLen < playerS - 55) {
        this.disposeChunk(c);
        this.scene.remove(c.group);
        maxS += this.chunkLen;
        maxIdx += 1;
        const nextChunk = this.buildChunk(maxS, maxIdx);
        this.chunks[i] = nextChunk;
        this.scene.add(nextChunk.group);
      }
    }
  }

  private buildChunk(sStart: number, index: number): RoadChunk {
    const group = new THREE.Group();
    const dynamicGeos: THREE.BufferGeometry[] = [];
    const sliceLen = this.chunkLen / this.slicesPerChunk;

    // 1. Smooth Curved Asphalt Road Ribbon (with uv2 for aoMap!)
    const roadGeo = this.createCurvedRibbonGeometry(
      sStart,
      sliceLen,
      (hw) => [-hw, hw],
      0
    );
    roadGeo.setAttribute('uv2', roadGeo.attributes.uv.clone());
    dynamicGeos.push(roadGeo);
    const roadMesh = new THREE.Mesh(roadGeo, this.asphaltMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    // Warm compacted gravel shoulder verges bridging asphalt curbs seamlessly to terrain
    [-1, 1].forEach((side) => {
      const shGeo = this.createCurvedRibbonGeometry(
        sStart,
        sliceLen,
        (hw) => (side < 0 ? [-hw - 7.5, -hw] : [hw, hw + 7.5]),
        -0.04
      );
      dynamicGeos.push(shGeo);
      const shMesh = new THREE.Mesh(shGeo, this.shoulderMat);
      shMesh.receiveShadow = true;
      group.add(shMesh);
    });

    // Wide surrounding coastal valley terrain ribbon
    const groundGeo = this.createCurvedRibbonGeometry(
      sStart,
      sliceLen,
      () => [-160, 160],
      -0.12
    );
    dynamicGeos.push(groundGeo);
    const groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    groundMesh.receiveShadow = true;
    group.add(groundMesh);

    // Continuous chamfered concrete Jersey barriers + steel top crash rail following road curve
    [-1, 1].forEach((side) => {
      const railGeo = this.createCurvedBarrierGeometry(sStart, sliceLen, side);
      dynamicGeos.push(railGeo);
      const rail = new THREE.Mesh(railGeo, this.railMat);
      rail.castShadow = true;
      rail.receiveShadow = true;
      group.add(rail);

      const steelGeo = this.createCurvedSteelRailGeometry(sStart, sliceLen, side);
      dynamicGeos.push(steelGeo);
      const sRail = new THREE.Mesh(steelGeo, this.guardSteelMat);
      group.add(sRail);
    });

    // Determine biome before instancing so exterior poles, grass, signs & posts never pierce tunnel interiors
    const midSample = this.roadPath.sampleAt(sStart + this.chunkLen * 0.5);
    const cycle = index % 14;
    const isTunnel = cycle === 10 || cycle === 11;
    const isBridge = cycle === 5 || cycle === 6;

    // 2. GPU-Instanced Lane Markings, Shoulder Studs, Streetlights, Grass & Curve Chevrons
    const dummy = new THREE.Object3D();
    const dashMatrices: THREE.Matrix4[] = [];
    const edgeMatrices: THREE.Matrix4[] = [];
    const poleMatrices: THREE.Matrix4[] = [];
    const armMatrices: THREE.Matrix4[] = [];
    const bulbMatrices: THREE.Matrix4[] = [];
    const studMatrices: THREE.Matrix4[] = [];
    const studColors: THREE.Color[] = [];
    const grassMatrices: THREE.Matrix4[] = [];
    const grassColors: THREE.Color[] = [];
    const chevMatrices: THREE.Matrix4[] = [];
    const chevPostMatrices: THREE.Matrix4[] = [];
    const postMatrices: THREE.Matrix4[] = [];

    for (let i = 0; i < this.slicesPerChunk; i++) {
      const sMid = sStart + (i + 0.5) * sliceLen;
      const sample = this.roadPath.sampleAt(sMid);

      // Dashed interior lane dividers
      if (i % 4 === 0) {
        [0, -3.55, 3.55].forEach((lat) => {
          if (Math.abs(lat) < sample.halfWidth - 1.3) {
            dummy.position.set(
              sample.pos.x + sample.right.x * lat,
              0.015,
              sample.pos.z + sample.right.z * lat
            );
            dummy.rotation.set(0, sample.yaw, 0);
            dummy.scale.set(1, 1, 0.85);
            dummy.updateMatrix();
            dashMatrices.push(dummy.matrix.clone());
          }
        });
      }

      // Single clean continuous solid shoulder lines (fixed duplicate bug!)
      [-1, 1].forEach((side) => {
        const edgeLat = side * (sample.halfWidth - 0.50);
        dummy.position.set(
          sample.pos.x + sample.right.x * edgeLat,
          0.015,
          sample.pos.z + sample.right.z * edgeLat
        );
        dummy.rotation.set(0, sample.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        edgeMatrices.push(dummy.matrix.clone());
      });

      // Highway cat's-eye reflector studs
      if (i % 3 === 0) {
        [-1, 1].forEach((side) => {
          const sLat = side * (sample.halfWidth - 0.50);
          dummy.position.set(
            sample.pos.x + sample.right.x * sLat,
            0.024,
            sample.pos.z + sample.right.z * sLat
          );
          dummy.rotation.set(0, sample.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          studMatrices.push(dummy.matrix.clone());
          studColors.push(new THREE.Color(side < 0 ? 0xffb347 : 0xeaf4ff));
        });
      }

      // Rich roadside grass & scrub tufts along gravel verges (exterior only)
      if (!isTunnel && i % 2 === 0) {
        for (let g = 0; g < 2; g++) {
          const side = g === 0 ? -1 : 1;
          const gLat = side * (sample.halfWidth + 1.45 + ((i * 7 + g * 5) % 6) * 0.85);
          dummy.position.set(
            sample.pos.x + sample.right.x * gLat,
            0.34,
            sample.pos.z + sample.right.z * gLat
          );
          dummy.rotation.set(0.05 * (g - 0.5), i * 1.3 + g * 0.9, 0.04);
          const sc = 0.82 + ((i * 5 + g * 11) % 7) * 0.16;
          dummy.scale.set(sc, sc * 1.1, sc);
          dummy.updateMatrix();
          grassMatrices.push(dummy.matrix.clone());
          const shade = 0.78 + ((i * 3 + g * 7) % 5) * 0.08;
          grassColors.push(new THREE.Color(shade, shade * 1.02, shade * 0.92));
        }
      }

      // Motorsport chevron curve warning signs on outside of sweeping/sharp curves (exterior only)
      if (!isTunnel && Math.abs(sample.curvature) > 0.0028 && i % 5 === 0) {
        const outside = sample.curvature > 0 ? 1 : -1;
        const cLat = outside * (sample.halfWidth + 1.35);
        dummy.position.set(
          sample.pos.x + sample.right.x * cLat,
          1.62,
          sample.pos.z + sample.right.z * cLat
        );
        // Flip horizontal orientation for left vs right curve
        dummy.rotation.set(0, sample.yaw + (outside > 0 ? -0.18 : Math.PI + 0.18), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chevMatrices.push(dummy.matrix.clone());

        dummy.position.set(
          sample.pos.x + sample.right.x * cLat,
          0.82,
          sample.pos.z + sample.right.z * cLat
        );
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        chevPostMatrices.push(dummy.matrix.clone());
      }

      // Real curved gooseneck streetlights with angled Cobra-head LED luminaire hoods (exterior only)
      if (!isTunnel && (i === 4 || i === 14)) {
        [-1, 1].forEach((side) => {
          const baseLat = side * (sample.halfWidth + 1.15);
          dummy.position.set(
            sample.pos.x + sample.right.x * baseLat,
            3.8,
            sample.pos.z + sample.right.z * baseLat
          );
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poleMatrices.push(dummy.matrix.clone());

          const armLat = side * (sample.halfWidth + 0.02);
          dummy.position.set(
            sample.pos.x + sample.right.x * armLat,
            7.65,
            sample.pos.z + sample.right.z * armLat
          );
          // Rotate arm 180deg for left-side poles so curve always reaches INWARD over the carriageway
          dummy.rotation.set(0, sample.yaw + (side < 0 ? Math.PI : 0), 0);
          dummy.updateMatrix();
          armMatrices.push(dummy.matrix.clone());

          const bulbLat = side * (sample.halfWidth - 1.05);
          dummy.position.set(
            sample.pos.x + sample.right.x * bulbLat,
            7.82,
            sample.pos.z + sample.right.z * bulbLat
          );
          dummy.rotation.set(0, sample.yaw, side * 0.08);
          dummy.updateMatrix();
          bulbMatrices.push(dummy.matrix.clone());
        });
      }

      // Steel guardrail I-beam posts seated flush inside the concrete barrier & steel rail (exterior only)
      if (!isTunnel && i % 3 === 0) {
        [-1, 1].forEach((side) => {
          const pLat = side * (sample.halfWidth + 0.20);
          dummy.position.set(
            sample.pos.x + sample.right.x * pLat,
            0.50,
            sample.pos.z + sample.right.z * pLat
          );
          dummy.rotation.set(0, sample.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());
        });
      }
    }

    const addInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      colors?: THREE.Color[],
      castShadow = false,
      receiveShadow = false
    ) => {
      if (matrices.length === 0) return null;
      const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let idx = 0; idx < matrices.length; idx++) {
        inst.setMatrixAt(idx, matrices[idx]);
        if (colors && colors[idx]) inst.setColorAt(idx, colors[idx]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      group.add(inst);
      return inst;
    };

    addInstanced(this.dashGeo, this.lineMat, dashMatrices);
    addInstanced(this.edgeLineGeo, this.lineMat, edgeMatrices);
    addInstanced(this.poleGeo, this.guardSteelMat, poleMatrices);
    addInstanced(this.armGeo, this.guardSteelMat, armMatrices);
    addInstanced(this.bulbGeo, this.lampGlowMat, bulbMatrices);
    addInstanced(this.studGeo, this.studMat, studMatrices, studColors);
    addInstanced(this.grassGeo, this.grassMat, grassMatrices, grassColors);
    addInstanced(this.chevronGeo, this.chevronMat, chevMatrices);
    addInstanced(this.chevronPostGeo, this.guardSteelMat, chevPostMatrices);
    addInstanced(this.postGeo, this.guardSteelMat, postMatrices);

    // 3. Biome Architecture relative to chunk midpoint
    if (isTunnel) {
      // ONE smooth continuous curved concrete arch shell per chunk (zero overlapping slice seams, 20x fewer draw calls!)
      const archGeo = this.createCurvedTunnelArchGeometry(sStart, sliceLen, 2.4);
      dynamicGeos.push(archGeo);
      const archMesh = new THREE.Mesh(archGeo, this.tunnelMat);
      archMesh.receiveShadow = true;
      group.add(archMesh);

      const ribMatrices: THREE.Matrix4[] = [];
      const lightMatrices: THREE.Matrix4[] = [];

      for (let i = 0; i < this.slicesPerChunk; i++) {
        const sSlice = sStart + (i + 0.5) * sliceLen;
        const sSamp = this.roadPath.sampleAt(sSlice);
        const radius = sSamp.halfWidth + 2.4;

        // Sculpted concrete portal fascia collar at very entrance of tunnel
        if (cycle === 10 && i === 0) {
          const portalRingGeo = new THREE.TorusGeometry(radius + 0.55, 0.95, 16, 40, Math.PI);
          dynamicGeos.push(portalRingGeo);
          const portalRing = new THREE.Mesh(portalRingGeo, this.tunnelPortalMat);
          portalRing.position.copy(sSamp.pos);
          portalRing.rotation.y = sSamp.yaw;
          portalRing.castShadow = true;
          group.add(portalRing);

          [-1, 1].forEach((side) => {
            const buttressGeo = new RoundedBoxGeometry(2.6, radius * 1.15, 2.6, 3, 0.25);
            dynamicGeos.push(buttressGeo);
            const buttress = new THREE.Mesh(buttressGeo, this.tunnelPortalMat);
            const bLat = side * (radius + 1.0);
            buttress.position.set(
              sSamp.pos.x + sSamp.right.x * bLat,
              radius * 0.57,
              sSamp.pos.z + sSamp.right.z * bLat
            );
            buttress.rotation.y = sSamp.yaw;
            group.add(buttress);
          });
        }

        if (i % 4 === 0) {
          const rScale = radius / 10.6;
          dummy.position.copy(sSamp.pos);
          dummy.rotation.set(0, sSamp.yaw, 0);
          dummy.scale.set(rScale, rScale, 1);
          dummy.updateMatrix();
          ribMatrices.push(dummy.matrix.clone());

          dummy.position.set(sSamp.pos.x, radius - 0.32, sSamp.pos.z);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lightMatrices.push(dummy.matrix.clone());
        }
      }

      addInstanced(this.tunnelRibGeo, this.tunnelPortalMat, ribMatrices);
      addInstanced(this.tunnelLightGeo, this.tunnelLightMat, lightMatrices);

      // Interior warm tunnel illumination lights (2 per chunk for clean interior visibility without black void)
      const ptLight = new THREE.PointLight(0xffdfb0, 26, 48, 1.5);
      ptLight.position.set(midSample.pos.x, 7.6, midSample.pos.z);
      group.add(ptLight);

      // Rock hillside shoulders flanking tunnel safely outside arch radius + 4m (ZERO clipping into tunnel!)
      [-1, 1].forEach((side) => {
        if (this.cliffRockTemplate) {
          const lat = side * (midSample.halfWidth + 28);
          const hx = midSample.pos.x + midSample.right.x * lat;
          const hz = midSample.pos.z + midSample.right.z * lat;
          if (!this.hasRoadClearance(hx, hz, midSample.halfWidth + 18, midSample.s)) return;
          const hillside = this.cliffRockTemplate.clone(true);
          hillside.position.set(hx, -0.8, hz);
          hillside.scale.set(4.2, 6.2, 6.5);
          hillside.rotation.y = midSample.yaw + (side > 0 ? Math.PI : 0);
          group.add(hillside);
        }
      });
    } else {
      // Varied Architectural Skyline Buildings (4 distinct textured styles)
      for (let b = 0; b < 3; b++) {
        const bSample = this.roadPath.sampleAt(sStart + (b + 0.5) * 13);
        const side = (index + b) % 2 === 0 ? -1 : 1;
        const styleIdx = (index * 3 + b) % this.buildingTemplates.length;
        const lat = side * (bSample.halfWidth + 24 + ((b * 11 + index * 5) % 18));
        const bx = bSample.pos.x + bSample.right.x * lat;
        const bz = bSample.pos.z + bSample.right.z * lat;
        if (!this.hasRoadClearance(bx, bz, bSample.halfWidth + 18, bSample.s)) continue;

        const bldg = this.buildingTemplates[styleIdx].clone(true);
        const scaleXZ = 0.92 + ((index * 5 + b * 7) % 24) / 100;
        const scaleY = 0.80 + ((index * 7 + b * 13) % 52) / 100;
        bldg.scale.set(scaleXZ, scaleY, scaleXZ);
        bldg.position.set(bx, 0, bz);
        bldg.rotation.y = bSample.yaw + (side > 0 ? Math.PI : 0);
        group.add(bldg);
      }

      // Lush Multi-Branch Conifer Pines & Angular Stratified Cliff Rock Formations with LOD
      for (let t = 0; t < 3; t++) {
        const tSamp = this.roadPath.sampleAt(sStart + 6 + t * 13);
        const side = (index + t) % 2 === 0 ? -1 : 1;
        const treeLat = side * (tSamp.halfWidth + 5.8 + (t % 2) * 3.8);

        if (this.coniferTemplate) {
          const treeLod = new THREE.LOD();
          treeLod.position.set(
            tSamp.pos.x + tSamp.right.x * treeLat,
            0,
            tSamp.pos.z + tSamp.right.z * treeLat
          );
          treeLod.rotation.y = index * 1.1 + t * 2.2;
          const treeScale = 0.92 + ((index + t * 3) % 4) * 0.16;
          treeLod.scale.setScalar(treeScale);

          const treeHi = this.coniferTemplate.clone(true);
          const treeLo = new THREE.Group();
          const trunkLo = new THREE.Mesh(this.trunkGeo, this.barkMat);
          trunkLo.position.y = 2.2;
          const tierLo = new THREE.Mesh(this.pineTierLowGeo, this.leafMat);
          tierLo.position.y = 5.0;
          treeLo.add(trunkLo, tierLo);

          treeLod.addLevel(treeHi, 0);
          treeLod.addLevel(treeLo, 195);
          group.add(treeLod);
        }

        if (t < 2) {
          const rockLat = -side * (tSamp.halfWidth + 10.6 + t * 2.5);
          if (this.cliffRockTemplate) {
            const rockLod = new THREE.LOD();
            rockLod.position.set(
              tSamp.pos.x + tSamp.right.x * rockLat,
              -0.45,
              tSamp.pos.z + tSamp.right.z * rockLat
            );
            rockLod.rotation.set(0.04 * t, index * 0.9 + t * 1.4, 0.03);
            const rScale = 1.05 + ((index + t) % 3) * 0.25;
            rockLod.scale.set(rScale * 1.08, rScale * 0.92, rScale * 1.25);

            const rockHi = this.cliffRockTemplate.clone(true);
            const rockLo = new THREE.Mesh(this.rockLowGeo, this.rockMat);
            rockLod.addLevel(rockHi, 0);
            rockLod.addLevel(rockLo, 115);
            group.add(rockLod);
          }
        }
      }

      // Subtle warm golden sunlight shafts aligned with low sun azimuth
      if (this.godRaysEnabled && index % 3 === 0) {
        const ray = new THREE.Mesh(this.godRayGeo, this.godRayMat);
        ray.position.set(
          midSample.pos.x + midSample.right.x * 10,
          18,
          midSample.pos.z + midSample.right.z * 10
        );
        ray.rotation.z = 0.62;
        ray.rotation.x = 0.28;
        group.add(ray);
      }

      // Layered Alpine Mountain Range framing left, right & distant vista (with road-clearance guard!)
      if (index % 2 === 0) {
        [-1, 1].forEach((side) => {
          const lat = side * 124;
          const px = midSample.pos.x + midSample.right.x * lat;
          const pz = midSample.pos.z + midSample.right.z * lat;
          if (!this.hasRoadClearance(px, pz, 98, midSample.s)) return;
          const peak = new THREE.Mesh(this.peakGeo, this.mountainMat);
          peak.position.set(px, -2, pz);
          peak.rotation.y = midSample.yaw + side * 0.22;
          group.add(peak);
        });
      }
      if (index % 4 === 1) {
        [-1, 1].forEach((side) => {
          const lat = side * 230;
          const px = midSample.pos.x + midSample.right.x * lat;
          const pz = midSample.pos.z + midSample.right.z * lat;
          if (!this.hasRoadClearance(px, pz, 152, midSample.s)) return;
          const farPeak = new THREE.Mesh(this.farPeakGeo, this.distantPeakMat);
          farPeak.position.set(px, -4, pz);
          farPeak.rotation.y = midSample.yaw;
          group.add(farPeak);
        });
      }

      // Ground-hugging drifting valley mist banks along alpine mountain bases (soft dreamy depth!)
      if (index % 2 === 1) {
        [-1, 1].forEach((side) => {
          const farMist = new THREE.Mesh(this.mistGeo, this.mistMat);
          farMist.position.set(
            midSample.pos.x + midSample.right.x * (side * 66),
            14.0,
            midSample.pos.z + midSample.right.z * (side * 66)
          );
          farMist.rotation.y = midSample.yaw + side * 0.45;
          group.add(farMist);
        });
      }
      // Soft atmospheric mist veils drifting across skyline corridor gaps
      if (index % 3 === 2 && !isBridge) {
        const side = index % 2 === 0 ? -1 : 1;
        const hazeBand = new THREE.Mesh(this.mistGeo, this.mistMat);
        hazeBand.position.set(
          midSample.pos.x + midSample.right.x * (side * 16),
          7.8,
          midSample.pos.z + midSample.right.z * (side * 16)
        );
        hazeBand.scale.set(0.64, 0.48, 1);
        hazeBand.rotation.y = midSample.yaw;
        group.add(hazeBand);
      }

      // Real tubular steel truss overhead highway gantry (upper/lower chords + diagonal struts + clear sign!)
      if (index % 4 === 1 && !isBridge) {
        const hw = midSample.halfWidth + 1.25;
        [-hw, hw].forEach((lat) => {
          const p = new THREE.Mesh(this.gantryPillarGeo, this.guardSteelMat);
          p.position.set(
            midSample.pos.x + midSample.right.x * lat,
            4.1,
            midSample.pos.z + midSample.right.z * lat
          );
          p.rotation.y = midSample.yaw;
          group.add(p);
        });
        const span = hw * 2 + 1.1;
        const chordGeo = new THREE.CylinderGeometry(0.14, 0.14, span, 10).rotateZ(Math.PI / 2);
        dynamicGeos.push(chordGeo);
        const lowerChord = new THREE.Mesh(chordGeo, this.guardSteelMat);
        lowerChord.position.set(midSample.pos.x, 7.25, midSample.pos.z);
        lowerChord.rotation.y = midSample.yaw;
        const upperChord = new THREE.Mesh(chordGeo, this.guardSteelMat);
        upperChord.position.set(midSample.pos.x, 8.35, midSample.pos.z);
        upperChord.rotation.y = midSample.yaw;
        group.add(lowerChord, upperChord);

        const strutCount = Math.floor(span / 1.8);
        const strutMatrices: THREE.Matrix4[] = [];
        for (let st = 0; st < strutCount; st++) {
          const lat = -span * 0.48 + (st + 0.5) * (span * 0.96 / strutCount);
          dummy.position.set(
            midSample.pos.x + midSample.right.x * lat,
            7.8,
            midSample.pos.z + midSample.right.z * lat
          );
          dummy.rotation.order = 'YXZ';
          dummy.rotation.set(0, midSample.yaw, st % 2 === 0 ? 0.62 : -0.62);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          strutMatrices.push(dummy.matrix.clone());
        }
        addInstanced(this.trussStrutGeo, this.guardSteelMat, strutMatrices);

        const signGeo = new RoundedBoxGeometry(7.6, 1.9, 0.18, 2, 0.05);
        dynamicGeos.push(signGeo);
        const sign = new THREE.Mesh(signGeo, this.signMat);
        sign.position.set(
          midSample.pos.x - midSample.tangent.x * 0.46,
          7.75,
          midSample.pos.z - midSample.tangent.z * 0.46
        );
        sign.rotation.y = midSample.yaw;
        group.add(sign);
      }

      // Real arched twin-leg suspension bridge portal + merged stay cables (1 draw call for all cables!)
      if (isBridge) {
        const hw = midSample.halfWidth + 1.65;
        const cableGeos: THREE.BufferGeometry[] = [];
        const upAxis = new THREE.Vector3(0, 1, 0);
        [-hw, hw].forEach((lat) => {
          const pylon = new THREE.Mesh(this.pylonGeo, this.tunnelPortalMat);
          pylon.position.set(
            midSample.pos.x + midSample.right.x * lat,
            14.5,
            midSample.pos.z + midSample.right.z * lat
          );
          pylon.rotation.y = midSample.yaw;
          pylon.castShadow = true;
          group.add(pylon);

          const side = lat < 0 ? -1 : 1;
          const anchorLat = side * (midSample.halfWidth + 1.25);
          [-1, 1].forEach((dir) => {
            [0, 1, 2].forEach((ci) => {
              const deckDist = 9.0 + ci * 4.8;
              const towerY = 22.2 - ci * 2.1;
              const sDeck = THREE.MathUtils.clamp(
                midSample.s + dir * deckDist,
                sStart + 0.5,
                sStart + this.chunkLen - 0.5
              );
              const deckSamp = this.roadPath.sampleAt(sDeck);
              const deckLat = side * (deckSamp.halfWidth + 0.31);

              const pTop = new THREE.Vector3(
                midSample.pos.x + midSample.right.x * anchorLat,
                towerY,
                midSample.pos.z + midSample.right.z * anchorLat
              );
              const pBot = new THREE.Vector3(
                deckSamp.pos.x + deckSamp.right.x * deckLat,
                0.88,
                deckSamp.pos.z + deckSamp.right.z * deckLat
              );
              const cableVec = new THREE.Vector3().subVectors(pBot, pTop);
              const cableLen = cableVec.length();
              if (cableLen < 0.1) return;

              const cGeo = new THREE.CylinderGeometry(0.068, 0.068, cableLen, 8);
              const q = new THREE.Quaternion().setFromUnitVectors(upAxis, cableVec.clone().normalize());
              const m4 = new THREE.Matrix4().compose(
                pTop.clone().addScaledVector(cableVec, 0.5),
                q,
                new THREE.Vector3(1, 1, 1)
              );
              cGeo.applyMatrix4(m4);
              cableGeos.push(cGeo);
            });
          });
        });
        if (cableGeos.length > 0) {
          const mergedCables = mergeGeometries(cableGeos, false);
          cableGeos.forEach((g) => g.dispose());
          if (mergedCables) {
            dynamicGeos.push(mergedCables);
            group.add(new THREE.Mesh(mergedCables, this.bridgeCableMat));
          }
        }

        // Curved concrete upper cross-arch beam spanning between the twin towers
        const archPortalGeo = new THREE.TorusGeometry(hw, 0.85, 10, 28, Math.PI);
        dynamicGeos.push(archPortalGeo);
        const archPortal = new THREE.Mesh(archPortalGeo, this.tunnelPortalMat);
        archPortal.position.set(midSample.pos.x, 19.5, midSample.pos.z);
        archPortal.rotation.y = midSample.yaw;
        group.add(archPortal);

        const crossGeo = new RoundedBoxGeometry(hw * 2 + 1.6, 1.35, 1.4, 2, 0.18);
        dynamicGeos.push(crossGeo);
        const cross = new THREE.Mesh(crossGeo, this.tunnelPortalMat);
        cross.position.set(midSample.pos.x, 22.8, midSample.pos.z);
        cross.rotation.y = midSample.yaw;
        group.add(cross);
      }
    }

    return { group, sStart, index, dynamicGeos };
  }

  private createCurvedTunnelArchGeometry(
    sStart: number,
    sliceLen: number,
    margin: number
  ): THREE.BufferGeometry {
    const radialSegs = 28;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const stride = radialSegs + 1;

    for (let i = 0; i <= this.slicesPerChunk; i++) {
      const s = sStart + i * sliceLen;
      const samp = this.roadPath.sampleAt(s);
      const radius = samp.halfWidth + margin;
      const v = (s - sStart) / this.chunkLen;

      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const ang = u * Math.PI; // 0 (right base) -> PI/2 (crown) -> PI (left base)
        const lx = Math.cos(ang) * radius;
        const ly = Math.sin(ang) * radius;
        positions.push(
          samp.pos.x + samp.right.x * lx,
          ly,
          samp.pos.z + samp.right.z * lx
        );
        uvs.push(u * 4, v * 2);
      }
    }

    for (let i = 0; i < this.slicesPerChunk; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, b, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createCurvedRibbonGeometry(
    sStart: number,
    sliceLen: number,
    getBounds: (halfWidth: number) => [number, number],
    y: number
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= this.slicesPerChunk; i++) {
      const s = sStart + i * sliceLen;
      const samp = this.roadPath.sampleAt(s);
      const [leftLat, rightLat] = getBounds(samp.halfWidth);

      positions.push(
        samp.pos.x + samp.right.x * leftLat,
        y,
        samp.pos.z + samp.right.z * leftLat,
        samp.pos.x + samp.right.x * rightLat,
        y,
        samp.pos.z + samp.right.z * rightLat
      );
      normals.push(0, 1, 0, 0, 1, 0);
      const v = (s - sStart) / this.chunkLen;
      uvs.push(0, v, 1, v);

      if (i < this.slicesPerChunk) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeTangents();
    return geo;
  }

  private createCurvedBarrierGeometry(
    sStart: number,
    sliceLen: number,
    side: number
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const h = 0.88;
    const w = 0.62;

    for (let i = 0; i <= this.slicesPerChunk; i++) {
      const s = sStart + i * sliceLen;
      const samp = this.roadPath.sampleAt(s);
      const innerLat = side * samp.halfWidth;
      const outerLat = side * (samp.halfWidth + w);
      const chamferInner = side * (samp.halfWidth + 0.16);
      const chamferOuter = side * (samp.halfWidth + w - 0.10);
      const v = (s - sStart) / this.chunkLen;

      positions.push(
        samp.pos.x + samp.right.x * innerLat, 0, samp.pos.z + samp.right.z * innerLat,
        samp.pos.x + samp.right.x * outerLat, 0, samp.pos.z + samp.right.z * outerLat,
        samp.pos.x + samp.right.x * chamferOuter, h, samp.pos.z + samp.right.z * chamferOuter,
        samp.pos.x + samp.right.x * chamferInner, h, samp.pos.z + samp.right.z * chamferInner
      );
      uvs.push(0, v * 4, 1, v * 4, 0.7, v * 4, 0.3, v * 4);

      if (i < this.slicesPerChunk) {
        const a = i * 4;
        const b = (i + 1) * 4;
        if (side < 0) {
          // Left barrier: top face (+Y), inner face facing road (+X), outer face (-X)
          indices.push(a + 3, b + 2, a + 2, a + 3, b + 3, b + 2);
          indices.push(a + 0, b + 3, a + 3, a + 0, b + 0, b + 3);
          indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
        } else {
          // Right barrier: top face (+Y), inner face facing road (-X), outer face (+X)
          indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
          indices.push(a + 0, a + 3, b + 3, a + 0, b + 3, b + 0);
          indices.push(a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createCurvedSteelRailGeometry(
    sStart: number,
    sliceLen: number,
    side: number
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const indices: number[] = [];
    const y0 = 0.90;
    const y1 = 1.06;

    for (let i = 0; i <= this.slicesPerChunk; i++) {
      const s = sStart + i * sliceLen;
      const samp = this.roadPath.sampleAt(s);
      const innerLat = side * (samp.halfWidth + 0.14);
      const outerLat = side * (samp.halfWidth + 0.26);

      positions.push(
        samp.pos.x + samp.right.x * innerLat, y0, samp.pos.z + samp.right.z * innerLat,
        samp.pos.x + samp.right.x * outerLat, y0, samp.pos.z + samp.right.z * outerLat,
        samp.pos.x + samp.right.x * outerLat, y1, samp.pos.z + samp.right.z * outerLat,
        samp.pos.x + samp.right.x * innerLat, y1, samp.pos.z + samp.right.z * innerLat
      );

      if (i < this.slicesPerChunk) {
        const a = i * 4;
        const b = (i + 1) * 4;
        if (side < 0) {
          indices.push(a + 3, b + 2, a + 2, a + 3, b + 3, b + 2);
          indices.push(a + 0, b + 3, a + 3, a + 0, b + 0, b + 3);
          indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
        } else {
          indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
          indices.push(a + 0, a + 3, b + 3, a + 0, b + 3, b + 0);
          indices.push(a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private disposeChunk(chunk: RoadChunk): void {
    for (const g of chunk.dynamicGeos) {
      g.dispose();
    }
    chunk.dynamicGeos.length = 0;
  }

  public dispose(): void {
    for (const c of this.chunks) {
      this.disposeChunk(c);
    }
    this.dashGeo.dispose();
    this.edgeLineGeo.dispose();
    this.studGeo.dispose();
    this.grassGeo.dispose();
    this.chevronGeo.dispose();
    this.chevronPostGeo.dispose();
    this.poleGeo.dispose();
    this.armGeo.dispose();
    this.bulbGeo.dispose();
    this.postGeo.dispose();
    this.mistGeo.dispose();
    this.peakGeo.dispose();
    this.farPeakGeo.dispose();
    this.gantryPillarGeo.dispose();
    this.trussStrutGeo.dispose();
    this.pylonGeo.dispose();
    this.tunnelLightGeo.dispose();
    this.tunnelRibGeo.dispose();
    this.trunkGeo.dispose();
    this.pineTierLowGeo.dispose();
    this.rockLowGeo.dispose();
    this.godRayGeo.dispose();
  }
}
