import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface AssetManifestEntry {
  id: string;
  path: string;
  format: string;
  purpose: string;
  source: string;
  license: string;
  notes?: string;
}

export interface PBRTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltHeight: THREE.CanvasTexture;
  asphaltAo: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  concreteRoughness: THREE.CanvasTexture;
  rockNormal: THREE.DataTexture;
  rockMap: THREE.CanvasTexture;
  signMap: THREE.CanvasTexture;
  chevronMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  carbonNormal: THREE.DataTexture;
  flakeNormal: THREE.DataTexture;
  clearcoatRoughness: THREE.CanvasTexture;
  tireRoughness: THREE.CanvasTexture;
  tireNormal: THREE.DataTexture;
  grilleMap: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  buildingFacadeMap: THREE.CanvasTexture;
  buildingWarmFacadeMap: THREE.CanvasTexture;
  buildingEmissiveMap: THREE.CanvasTexture;
  buildingRoughnessMap: THREE.CanvasTexture;
  buildingNormal: THREE.DataTexture;
  contactShadowMap: THREE.CanvasTexture;
  brakeDiscMap: THREE.CanvasTexture;
  smokeSpriteMap: THREE.CanvasTexture;
  skidMarkMap: THREE.CanvasTexture;
  mistNoiseMap: THREE.CanvasTexture;
  titaniumHeatMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  leafMap: THREE.CanvasTexture;
  needleBranchMap: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
  laneLineMap: THREE.CanvasTexture;
}

/**
 * Tileable deterministic 2D value-noise + multi-octave fBM generator for
 * pixel-aligned, seamless, non-repetitive procedural PBR textures.
 */
function hash2D(ix: number, iy: number, period: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const n = Math.sin(px * 127.1 + py * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x: number, y: number, period: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, period);
  const b = hash2D(ix + 1, iy, period);
  const c = hash2D(ix, iy + 1, period);
  const d = hash2D(ix + 1, iy + 1, period);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}

function fbm2D(x: number, y: number, basePeriod: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    value += amp * smoothNoise2D(x * freq, y * freq, basePeriod * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return value / norm;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildNormalFromHeight(
  heights: Float32Array,
  size: number,
  strength: number,
  rx: number,
  ry: number,
  anisotropy = 12
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export class AssetManager {
  private loader = new GLTFLoader();
  private modelCache = new Map<string, THREE.Group>();
  public readonly textures: PBRTextures;
  public manifest: AssetManifestEntry[] = [];

  constructor() {
    const asphaltSet = this.createAlignedAsphaltSet();
    const rockSet = this.createStratifiedRockSet();
    const buildingSet = this.createArchitecturalFacadeSet();

    this.textures = {
      asphaltMap: asphaltSet.albedo,
      asphaltRoughness: asphaltSet.roughness,
      asphaltNormal: asphaltSet.normal,
      asphaltHeight: asphaltSet.height,
      asphaltAo: asphaltSet.ao,
      concreteMap: this.createConcreteTexture(false),
      concreteNormal: this.createFbmNormalMap(256, 6, 0.50, 3, 1),
      concreteRoughness: this.createConcreteTexture(true),
      rockNormal: rockSet.normal,
      rockMap: rockSet.albedo,
      signMap: this.createHighwaySignTexture(),
      chevronMap: this.createChevronSignTexture(),
      carbonMap: this.createCarbonTexture(),
      carbonNormal: this.createCarbonNormalMap(128),
      flakeNormal: this.createMicroSmoothPaintNormalMap(256),
      clearcoatRoughness: this.createClearcoatRoughnessTexture(),
      tireRoughness: this.createTireRoughnessTexture(),
      tireNormal: this.createTireNormalMap(256),
      grilleMap: this.createHoneycombTexture(),
      hazardMap: this.createHazardTexture(),
      buildingFacadeMap: buildingSet.coolFacade,
      buildingWarmFacadeMap: buildingSet.warmFacade,
      buildingEmissiveMap: buildingSet.emissive,
      buildingRoughnessMap: buildingSet.roughness,
      buildingNormal: buildingSet.normal,
      contactShadowMap: this.createContactShadowTexture(),
      brakeDiscMap: this.createBrakeDiscTexture(),
      smokeSpriteMap: this.createSmokeSpriteTexture(),
      skidMarkMap: this.createSkidMarkTexture(),
      mistNoiseMap: this.createMistNoiseTexture(),
      titaniumHeatMap: this.createTitaniumHeatTexture(),
      barkMap: this.createBarkTexture(),
      leafMap: this.createLeafTexture(),
      needleBranchMap: this.createNeedleBranchTexture(),
      grassTuftMap: this.createGrassTuftTexture(),
      laneLineMap: this.createLaneLineTexture(),
    };
  }

  public async loadManifest(): Promise<void> {
    try {
      const res = await fetch('./assets/asset-manifest.json');
      if (res.ok) {
        const data = await res.json();
        this.manifest = data.assets ?? [];
      }
    } catch {
      // Optional
    }
  }

  public async loadGLB(url: string): Promise<THREE.Group | null> {
    const cached = this.modelCache.get(url);
    if (cached) {
      return cached.clone(true);
    }
    try {
      const gltf = await this.loader.loadAsync(url);
      this.modelCache.set(url, gltf.scene);
      return gltf.scene.clone(true);
    } catch {
      return null;
    }
  }

  /**
   * Pixel-aligned 1024px asphalt PBR texture suite:
   * - Real aggregate speckle (warm granite + cool basalt chips)
   * - Longitudinal polished tire-track wear lanes
   * - Natural rain-damp sheen + subtle puddles (darkening albedo & dropping roughness physically)
   * - Hairline sealed tar cracks & subtle repair patches
   * - Tangent-space normal derived from the exact same heightfield (zero alignment mismatch)
   */
  private createAlignedAsphaltSet() {
    const size = 1024;
    const normSize = 512;
    const albCanvas = document.createElement('canvas');
    const rghCanvas = document.createElement('canvas');
    const hgtCanvas = document.createElement('canvas');
    const aoCanvas = document.createElement('canvas');
    albCanvas.width = albCanvas.height = size;
    rghCanvas.width = rghCanvas.height = size;
    hgtCanvas.width = hgtCanvas.height = 256;
    aoCanvas.width = aoCanvas.height = 256;

    const albCtx = albCanvas.getContext('2d')!;
    const rghCtx = rghCanvas.getContext('2d')!;
    const albImg = albCtx.createImageData(size, size);
    const rghImg = rghCtx.createImageData(size, size);
    const aD = albImg.data;
    const rD = rghImg.data;

    const heights = new Float32Array(normSize * normSize);
    const rand = seededRand(4207);
    void rand;

    // Precompute longitudinal wheel-track centers across 4 lanes
    const laneTrackX = [0.16, 0.27, 0.39, 0.49, 0.51, 0.61, 0.73, 0.84];

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;

        // Multi-scale smooth aggregate & damp sheen (ZERO per-pixel random salt-and-pepper noise!)
        const macroWet = fbm2D(u * 3, v * 2, 3, 4);
        const streakWet = fbm2D(u * 6, v * 2, 6, 3);
        const midPatch = fbm2D(u * 8, v * 8, 8, 3);
        const fineGrain = fbm2D(u * 32, v * 32, 32, 2);

        // Distance to nearest longitudinal tire track
        let trackWear = 0;
        for (let t = 0; t < laneTrackX.length; t++) {
          const d = Math.abs(u - laneTrackX[t]);
          if (d < 0.056) {
            const w = 1 - d / 0.056;
            trackWear = Math.max(trackWear, w * w);
          }
        }

        // Physical shoulder grime near outer edges
        const edgeDist = Math.min(u, 1 - u);
        const edgeGrime = 1 - THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.13);

        // Smooth continuous damp gradient along worn tracks & rain patches
        const wetField = macroWet * 0.70 + streakWet * 0.18 + trackWear * 0.12;
        const wetness = THREE.MathUtils.smoothstep(wetField, 0.48, 0.80);
        const puddle = THREE.MathUtils.smoothstep(wetField, 0.72, 0.94);

        // Smooth aggregate height (zero crystalline pixel sparkle!)
        const chipHeight = THREE.MathUtils.clamp(
          0.50 + (fineGrain - 0.5) * 0.24 + (midPatch - 0.5) * 0.14,
          0,
          1
        );

        // Albedo: uniform refined charcoal asphalt with silky transitions
        let baseLum = 76 + (midPatch - 0.5) * 12 + (fineGrain - 0.5) * 10;
        baseLum *= 1.0 - trackWear * 0.10;
        baseLum *= 1.0 - wetness * 0.15 - puddle * 0.06;
        const warmDust = edgeGrime * (0.40 + midPatch * 0.40);

        const r = THREE.MathUtils.clamp(baseLum + warmDust * 16, 36, 132);
        const g = THREE.MathUtils.clamp(baseLum + 1 + warmDust * 12, 36, 132);
        const b = THREE.MathUtils.clamp(baseLum + 3 + warmDust * 5 + wetness * 2, 38, 134);

        aD[idx] = Math.round(r);
        aD[idx + 1] = Math.round(g);
        aD[idx + 2] = Math.round(b);
        aD[idx + 3] = 255;

        // Roughness: silky continuous variation (0.38..0.88) without mirror glare patches
        let rough = 0.84 + (fineGrain - 0.5) * 0.06 + (midPatch - 0.5) * 0.05;
        rough = THREE.MathUtils.lerp(rough, 0.64, trackWear * 0.40);
        rough = THREE.MathUtils.lerp(rough, 0.48, wetness * 0.60);
        rough = THREE.MathUtils.lerp(rough, 0.38, puddle * 0.65);
        rough = THREE.MathUtils.clamp(rough + edgeGrime * 0.06, 0.36, 0.94);
        const rv = Math.round(rough * 255);
        rD[idx] = rD[idx + 1] = rD[idx + 2] = rv;
        rD[idx + 3] = 255;

        // Populate downsampled height buffer for pixel-aligned normal map
        if ((x & 1) === 0 && (y & 1) === 0) {
          const hx = x >> 1;
          const hy = y >> 1;
          heights[hy * normSize + hx] = chipHeight * (1 - puddle * 0.92);
        }
      }
    }

    albCtx.putImageData(albImg, 0, 0);
    rghCtx.putImageData(rghImg, 0, 0);

    // Subtle hairline sealed tar cracks (thin, natural, low-contrast)
    const drawCracks = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
      const cr = seededRand(9911);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let c = 0; c < 7; c++) {
        let cx = cr() * size;
        let cy = cr() * size;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 10; s++) {
          cx += (cr() - 0.5) * 26;
          cy += 18 + cr() * 34;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    };
    drawCracks(albCtx, 'rgba(18, 20, 24, 0.42)', 1.15);
    drawCracks(rghCtx, 'rgba(205, 205, 205, 0.70)', 2.2); // matte cracks — NEVER sparkle white!

    // Subtle weathered asphalt repair patches
    const pr = seededRand(5521);
    for (let p = 0; p < 3; p++) {
      const px = 80 + pr() * (size - 240);
      const py = 60 + pr() * (size - 260);
      const pw = 54 + pr() * 88;
      const ph = 75 + pr() * 140;
      albCtx.fillStyle = 'rgba(20, 23, 28, 0.24)';
      albCtx.fillRect(px, py, pw, ph);
      albCtx.strokeStyle = 'rgba(10, 12, 16, 0.35)';
      albCtx.lineWidth = 1.5;
      albCtx.strokeRect(px, py, pw, ph);
      rghCtx.fillStyle = 'rgba(145, 145, 145, 0.28)';
      rghCtx.fillRect(px, py, pw, ph);
    }

    // Subtle rubber skid streaks along lane tracks
    const sr = seededRand(7723);
    for (let i = 0; i < 6; i++) {
      const tx = laneTrackX[Math.floor(sr() * laneTrackX.length)] * size;
      albCtx.fillStyle = 'rgba(8, 9, 12, 0.16)';
      albCtx.fillRect(tx - 6, sr() * size * 0.4, 12, 180 + sr() * 260);
    }

    // Height canvas (256px)
    const hgtCtx = hgtCanvas.getContext('2d')!;
    const hImg = hgtCtx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const hv = Math.round(heights[(y * 2) * normSize + (x * 2)] * 255);
        const idx = (y * 256 + x) * 4;
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;
      }
    }
    hgtCtx.putImageData(hImg, 0, 0);

    // AO canvas (soft dark curb ambient occlusion fading smoothly inward)
    const aoCtx = aoCanvas.getContext('2d')!;
    const aoGrad = aoCtx.createLinearGradient(0, 0, 256, 0);
    aoGrad.addColorStop(0.0, '#444444');
    aoGrad.addColorStop(0.09, '#c8c8c8');
    aoGrad.addColorStop(0.18, '#ffffff');
    aoGrad.addColorStop(0.82, '#ffffff');
    aoGrad.addColorStop(0.91, '#c8c8c8');
    aoGrad.addColorStop(1.0, '#444444');
    aoCtx.fillStyle = aoGrad;
    aoCtx.fillRect(0, 0, 256, 256);

    const albedo = new THREE.CanvasTexture(albCanvas);
    albedo.wrapS = THREE.RepeatWrapping;
    albedo.wrapT = THREE.RepeatWrapping;
    albedo.repeat.set(1, 3);
    albedo.anisotropy = 16;
    albedo.colorSpace = THREE.SRGBColorSpace;

    const roughness = new THREE.CanvasTexture(rghCanvas);
    roughness.wrapS = THREE.RepeatWrapping;
    roughness.wrapT = THREE.RepeatWrapping;
    roughness.repeat.set(1, 3);
    roughness.anisotropy = 16;

    const height = new THREE.CanvasTexture(hgtCanvas);
    height.wrapS = THREE.RepeatWrapping;
    height.wrapT = THREE.RepeatWrapping;
    height.repeat.set(1, 3);
    height.anisotropy = 8;

    const ao = new THREE.CanvasTexture(aoCanvas);
    ao.wrapS = THREE.ClampToEdgeWrapping;
    ao.wrapT = THREE.RepeatWrapping;

    const normal = buildNormalFromHeight(heights, normSize, 0.45, 1, 3, 12);

    return { albedo, roughness, normal, height, ao };
  }

  private createStratifiedRockSet() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const normSize = 256;
    const heights = new Float32Array(normSize * normSize);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Horizontal sedimentary strata warped by multi-octave fBM
        const warp = fbm2D(u * 4, v * 4, 4, 3) * 0.22;
        const strata = Math.sin((v + warp) * Math.PI * 14) * 0.5 + 0.5;
        const fractures = Math.abs(fbm2D(u * 8, v * 16, 8, 4) * 2 - 1);
        const grain = fbm2D(u * 40, v * 40, 40, 2);

        const h = THREE.MathUtils.clamp(strata * 0.45 + (1 - fractures) * 0.35 + grain * 0.2, 0, 1);
        const idx = (y * size + x) * 4;

        // Warm weathered coastal granite-sandstone slate palette (sunlit-friendly)
        const moss = THREE.MathUtils.smoothstep(fbm2D(u * 6 + 1.3, v * 6, 6, 3), 0.62, 0.78);
        const baseR = 72 + strata * 34 + grain * 24 - fractures * 26;
        const baseG = 69 + strata * 29 + grain * 22 - fractures * 24;
        const baseB = 64 + strata * 22 + grain * 18 - fractures * 22;

        d[idx] = Math.round(THREE.MathUtils.clamp(THREE.MathUtils.lerp(baseR, 56, moss * 0.45), 24, 175));
        d[idx + 1] = Math.round(THREE.MathUtils.clamp(THREE.MathUtils.lerp(baseG, 74, moss * 0.45), 24, 168));
        d[idx + 2] = Math.round(THREE.MathUtils.clamp(THREE.MathUtils.lerp(baseB, 42, moss * 0.45), 22, 152));
        d[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          heights[(y >> 1) * normSize + (x >> 1)] = h;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    const albedo = new THREE.CanvasTexture(canvas);
    albedo.wrapS = THREE.RepeatWrapping;
    albedo.wrapT = THREE.RepeatWrapping;
    albedo.anisotropy = 8;
    albedo.colorSpace = THREE.SRGBColorSpace;

    const normal = buildNormalFromHeight(heights, normSize, 1.0, 1, 1, 8);
    return { albedo, normal };
  }

  private createArchitecturalFacadeSet() {
    const w = 512;
    const h = 512;
    const coolCanvas = document.createElement('canvas');
    const warmCanvas = document.createElement('canvas');
    const emisCanvas = document.createElement('canvas');
    const rghCanvas = document.createElement('canvas');
    coolCanvas.width = warmCanvas.width = emisCanvas.width = rghCanvas.width = w;
    coolCanvas.height = warmCanvas.height = emisCanvas.height = rghCanvas.height = h;

    const coolCtx = coolCanvas.getContext('2d')!;
    const warmCtx = warmCanvas.getContext('2d')!;
    const emisCtx = emisCanvas.getContext('2d')!;
    const rghCtx = rghCanvas.getContext('2d')!;

    coolCtx.fillStyle = '#1b2735';
    coolCtx.fillRect(0, 0, w, h);
    warmCtx.fillStyle = '#2d3138';
    warmCtx.fillRect(0, 0, w, h);
    emisCtx.fillStyle = '#000000';
    emisCtx.fillRect(0, 0, w, h);
    rghCtx.fillStyle = '#383838'; // reflective glass
    rghCtx.fillRect(0, 0, w, h);

    const rand = seededRand(1337);
    const cols = 12;
    const rows = 16;
    const cw = w / cols;
    const rh = h / rows;

    const normSize = 256;
    const heights = new Float32Array(normSize * normSize);
    heights.fill(0.3);

    for (let r = 0; r < rows; r++) {
      const y0 = Math.floor(r * rh);
      // Spandrel floor band
      coolCtx.fillStyle = '#26313e';
      coolCtx.fillRect(0, y0, w, 7);
      warmCtx.fillStyle = '#5c5952'; // limestone / precast concrete spandrel
      warmCtx.fillRect(0, y0, w, 8);
      rghCtx.fillStyle = '#d4d4d4'; // matte spandrel
      rghCtx.fillRect(0, y0, w, 8);

      for (let c = 0; c < cols; c++) {
        const x0 = Math.floor(c * cw);
        const hVal = rand();
        const shade = rand();
        const blind = rand();

        // Recessed interior room hint (subtle blinds, ceiling slab, depth shading)
        const cGrad = coolCtx.createLinearGradient(0, y0 + 7, 0, y0 + rh);
        if (shade > 0.65) {
          cGrad.addColorStop(0, '#3a5572');
          cGrad.addColorStop(0.55, '#1e3146');
          cGrad.addColorStop(1, '#12202e');
        } else if (shade > 0.3) {
          cGrad.addColorStop(0, '#2c4157');
          cGrad.addColorStop(0.6, '#19293a');
          cGrad.addColorStop(1, '#111b26');
        } else {
          cGrad.addColorStop(0, '#44596f');
          cGrad.addColorStop(0.5, '#25364a');
          cGrad.addColorStop(1, '#172330');
        }
        coolCtx.fillStyle = cGrad;
        coolCtx.fillRect(x0 + 3, y0 + 7, cw - 6, rh - 9);

        // Warm residential/limestone glass panes
        const wGrad = warmCtx.createLinearGradient(0, y0 + 8, 0, y0 + rh);
        if (shade > 0.5) {
          wGrad.addColorStop(0, '#4b5563');
          wGrad.addColorStop(0.6, '#27313d');
          wGrad.addColorStop(1, '#1d242c');
        } else {
          wGrad.addColorStop(0, '#6a6258');
          wGrad.addColorStop(0.4, '#363b42');
          wGrad.addColorStop(1, '#20262e');
        }
        warmCtx.fillStyle = wGrad;
        warmCtx.fillRect(x0 + 3, y0 + 8, cw - 6, rh - 10);

        // Subtle interior venetian blinds
        if (blind > 0.6) {
          const bh = (rh - 12) * (0.25 + rand() * 0.45);
          coolCtx.fillStyle = 'rgba(195, 198, 204, 0.14)';
          coolCtx.fillRect(x0 + 4, y0 + 7, cw - 8, bh);
          warmCtx.fillStyle = 'rgba(220, 208, 190, 0.18)';
          warmCtx.fillRect(x0 + 4, y0 + 8, cw - 8, bh);
        }

        // Restrained scattered interior office lighting (realistic golden-hour dusk balance)
        if (hVal > 0.84) {
          emisCtx.fillStyle = hVal > 0.94 ? '#ffd29a' : '#b8d0e0';
          emisCtx.fillRect(x0 + 5, y0 + 9, cw - 10, rh - 14);
        }

        // Vertical aluminum mullion bar
        coolCtx.fillStyle = '#202832';
        coolCtx.fillRect(x0, y0, 3, rh);
        warmCtx.fillStyle = '#474540';
        warmCtx.fillRect(x0, y0, 3, rh);
        rghCtx.fillStyle = '#999999';
        rghCtx.fillRect(x0, y0, 3, rh);
      }
    }

    // Build crisp recessed window normal heightfield
    for (let y = 0; y < normSize; y++) {
      const localY = (y * 2) % rh;
      const onSpandrel = localY < 8;
      for (let x = 0; x < normSize; x++) {
        const localX = (x * 2) % cw;
        const onMullion = localX < 3 || localX > cw - 3;
        heights[y * normSize + x] = onSpandrel ? 0.92 : onMullion ? 0.78 : 0.15;
      }
    }

    const wrap = (c: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    return {
      coolFacade: wrap(coolCanvas, true),
      warmFacade: wrap(warmCanvas, true),
      emissive: wrap(emisCanvas, true),
      roughness: wrap(rghCanvas, false),
      normal: buildNormalFromHeight(heights, normSize, 0.60, 1, 1, 8),
    };
  }

  private createConcreteTexture(roughnessOnly: boolean): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n = fbm2D(u * 8, v * 8, 8, 4);
        const fine = fbm2D(u * 32, v * 32, 32, 3);
        const stain = 1.0 - THREE.MathUtils.smoothstep(v, 0.55, 1.0) * 0.22;
        const idx = (y * size + x) * 4;
        if (roughnessOnly) {
          const val = Math.round((0.72 + n * 0.18 + fine * 0.08) * 255);
          d[idx] = d[idx + 1] = d[idx + 2] = val;
        } else {
          // Warm sunlit weathered highway concrete
          const lum = (118 + n * 38 + fine * 18) * stain;
          d[idx] = Math.round(lum * 1.02);
          d[idx + 1] = Math.round(lum * 1.0);
          d[idx + 2] = Math.round(lum * 0.95);
        }
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle expansion joint seams
    if (!roughnessOnly) {
      ctx.strokeStyle = 'rgba(42, 42, 40, 0.4)';
      ctx.lineWidth = 2;
      for (let x = 128; x < size; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.anisotropy = 8;
    if (!roughnessOnly) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createHighwaySignTexture(): THREE.CanvasTexture {
    const w = 1024;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0d5139';
    ctx.fillRect(0, 0, w, h);

    // Subtle metallic sheen gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#dde7e2';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(14, 14, w - 28, h - 28, 18);
    ctx.stroke();

    ctx.fillStyle = '#eef4f0';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('PACIFIC RIDGE HWY', 56, 108);
    ctx.font = 'bold 42px sans-serif';
    ctx.fillStyle = '#d3e5db';
    ctx.fillText('SECTOR 01  •  TUNNEL AHEAD', 56, 182);

    // Clean vector downward arrow
    ctx.fillStyle = '#eef4f0';
    ctx.beginPath();
    ctx.moveTo(w - 135, 86);
    ctx.lineTo(w - 95, 86);
    ctx.lineTo(w - 95, 138);
    ctx.lineTo(w - 65, 138);
    ctx.lineTo(w - 115, 194);
    ctx.lineTo(w - 165, 138);
    ctx.lineTo(w - 135, 138);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createChevronSignTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e8edf2';
    ctx.beginPath();
    ctx.moveTo(50, 28);
    ctx.lineTo(132, 28);
    ctx.lineTo(212, 128);
    ctx.lineTo(132, 228);
    ctx.lineTo(50, 228);
    ctx.lineTo(130, 128);
    ctx.closePath();
    ctx.fill();
    // Accent red-crimson trim (inspired by crisp motorsport curve markers)
    ctx.fillStyle = '#c4283a';
    ctx.fillRect(0, 0, 20, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createFbmNormalMap(
    size: number,
    basePeriod: number,
    strength: number,
    rx: number,
    ry: number
  ): THREE.DataTexture {
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        heights[y * size + x] = fbm2D(
          (x / size) * basePeriod,
          (y / size) * basePeriod,
          basePeriod,
          4
        );
      }
    }
    return buildNormalFromHeight(heights, size, strength, rx, ry, 8);
  }

  /**
   * Ultra-subtle silky metallic flake normal so car clearcoat reflections glide
   * continuously across curves with ZERO pixel noise/sparkle.
   */
  private createMicroSmoothPaintNormalMap(size: number): THREE.DataTexture {
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        heights[y * size + x] = fbm2D((x / size) * 24, (y / size) * 24, 24, 2);
      }
    }
    return buildNormalFromHeight(heights, size, 0.14, 6, 6, 8);
  }

  private createClearcoatRoughnessTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = fbm2D((x / size) * 6, (y / size) * 6, 6, 2);
        const v = Math.round((0.02 + n * 0.03) * 255);
        const idx = (y * size + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createCarbonTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0e1116';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? '#2b323f' : '#181c24';
        ctx.fillRect(x, y, 4, 4);
        ctx.fillRect(x + 4, y + 4, 4, 4);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createCarbonNormalMap(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const cellX = Math.floor(x / 4) % 2;
        const cellY = Math.floor(y / 4) % 2;
        const slope = cellX === cellY ? 0.16 : -0.16;
        const idx = (y * size + x) * 4;
        data[idx] = Math.round((0.5 + slope) * 255);
        data[idx + 1] = Math.round((0.5 - slope) * 255);
        data[idx + 2] = 246;
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  private createHoneycombTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#040608';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#2c333f';
    ctx.lineWidth = 3;
    const r = 12;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < size / dy + 2; row++) {
      for (let col = -1; col < size / dx + 2; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = cx + r * Math.cos(a);
          const py = cy + r * Math.sin(a);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createHazardTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffaa14';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#15181d';
    for (let i = -size; i < size * 2; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 24, 0);
      ctx.lineTo(i - size + 24, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createTireRoughnessTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#cfcfcf';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#909090';
    for (let y = 0; y < size; y += 16) {
      ctx.fillRect(0, y, size, 4);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createTireNormalMap(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const groove = (y % 16) < 4 || Math.abs(x - size / 2) < 6 ? -0.35 : 0.0;
        const idx = (y * size + x) * 4;
        data[idx] = 128;
        data[idx + 1] = Math.round((0.5 + groove) * 255);
        data[idx + 2] = 244;
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Pure physical ambient occlusion underbody contact shadow — ZERO artificial
   * baked blue blob ring floating behind the car.
   */
  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.scale(0.84, 1.0);
    const grad = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.46);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.94)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.68)');
    grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBrakeDiscTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#737c88';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#535b66';
    for (let r = 36; r < 120; r += 6) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#181b21';
    for (let a = 0; a < 14; a++) {
      const ang = (a * Math.PI * 2) / 14;
      for (let r = 54; r <= 106; r += 16) {
        ctx.beginPath();
        ctx.arc(
          128 + Math.cos(ang + r * 0.012) * r,
          128 + Math.sin(ang + r * 0.012) * r,
          3.2,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSmokeSpriteTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    // Velvety multi-layered soft Gaussian smoke puff (zero discrete overlapping circles!)
    const core = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.48);
    core.addColorStop(0.0, 'rgba(244, 240, 234, 0.46)');
    core.addColorStop(0.32, 'rgba(232, 228, 222, 0.28)');
    core.addColorStop(0.65, 'rgba(212, 208, 202, 0.10)');
    core.addColorStop(1.0, 'rgba(192, 188, 182, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, size * 0.48, 0, Math.PI * 2);
    ctx.fill();

    const rand = seededRand(8801);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + rand() * 0.35;
      const dist = 16 + rand() * 22;
      const cx = size * 0.5 + Math.cos(angle) * dist;
      const cy = size * 0.5 + Math.sin(angle) * dist;
      const r = size * 0.30;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      grad.addColorStop(0.0, 'rgba(238, 234, 228, 0.22)');
      grad.addColorStop(0.6, 'rgba(215, 211, 206, 0.08)');
      grad.addColorStop(1.0, 'rgba(195, 192, 188, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSkidMarkTexture(): THREE.CanvasTexture {
    const w = 64;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);

    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0, 'rgba(8,8,10,0)');
    vGrad.addColorStop(0.2, 'rgba(8,8,10,0.85)');
    vGrad.addColorStop(0.8, 'rgba(8,8,10,0.85)');
    vGrad.addColorStop(1, 'rgba(8,8,10,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(6, 0, 14, h);
    ctx.fillRect(25, 0, 14, h);
    ctx.fillRect(44, 0, 14, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createLaneLineTexture(): THREE.CanvasTexture {
    const w = 64;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const wear = fbm2D((x / w) * 8, (y / h) * 8, 8, 3);
        const lum = 205 + wear * 34;
        const idx = (y * w + x) * 4;
        img.data[idx] = Math.round(lum);
        img.data[idx + 1] = Math.round(lum * 0.99);
        img.data[idx + 2] = Math.round(lum * 0.95);
        img.data[idx + 3] = Math.round((0.78 + wear * 0.22) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createMistNoiseTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      // Soft vertical fade so mist sheets never show hard top/bottom plane edges
      const vertFade = Math.sin(v * Math.PI);
      const vMask = Math.pow(Math.max(0, vertFade), 1.45);
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const horizFade = Math.sin(u * Math.PI);
        const hMask = Math.pow(Math.max(0, horizFade), 0.7);
        const n = fbm2D(u * 4, v * 3, 4, 4);
        const a = THREE.MathUtils.clamp((n - 0.18) * 1.45 * vMask * hMask, 0, 1);
        const idx = (y * size + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = 255;
        d[idx + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  /**
   * Authentic heat-blued anodized burnt titanium gradient for exhaust tips.
   */
  private createTitaniumHeatTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 64;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#7c828c');  // raw brushed titanium barrel
    grad.addColorStop(0.55, '#9d8a72'); // warm straw-gold heat band
    grad.addColorStop(0.76, '#6e4c82'); // subtle purple heat transition
    grad.addColorStop(0.92, '#2858a8'); // rich anodized burnt-blue tip
    grad.addColorStop(1.0, '#1e3e78');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBarkTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = fbm2D((x / size) * 16, (y / size) * 4, 16, 4);
        const idx = (y * size + x) * 4;
        d[idx] = Math.round(48 + n * 38);
        d[idx + 1] = Math.round(35 + n * 26);
        d[idx + 2] = Math.round(24 + n * 18);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createLeafTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = seededRand(3003);
    ctx.fillStyle = '#244527';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 220; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 6 + rand() * 11;
      ctx.fillStyle =
        i % 3 === 0 ? '#376131' : i % 3 === 1 ? '#1e3a21' : '#4a7239';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Lush multi-layered conifer pine frond card with sunlit warm-olive tips,
   * dense interior foliage mass, and crisp alpha silhouette.
   */
  private createNeedleBranchTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    const rand = seededRand(6151);

    // Central woody twig & side shoots
    ctx.strokeStyle = '#3f2e20';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size * 0.9, size * 0.5);
    ctx.stroke();

    // Sub-twigs
    ctx.lineWidth = 3;
    for (let s = 0; s < 6; s++) {
      const sx = 28 + s * 34;
      const span = (1 - s / 8) * 90;
      ctx.beginPath();
      ctx.moveTo(sx, size * 0.5);
      ctx.lineTo(sx + 24, size * 0.5 - span);
      ctx.moveTo(sx, size * 0.5);
      ctx.lineTo(sx + 24, size * 0.5 + span);
      ctx.stroke();
    }

    // Dense interior needles (rich dark evergreen base)
    for (let i = 0; i < 650; i++) {
      const t = rand();
      const x = 10 + t * (size - 24);
      const side = rand() > 0.5 ? 1 : -1;
      const envelope = Math.sin(t * Math.PI * 0.92 + 0.15) * (size * 0.44);
      const len = (0.35 + rand() * 0.72) * envelope;
      const angle = side * (0.35 + rand() * 0.88);
      const lumPick = rand();
      ctx.strokeStyle =
        lumPick > 0.78
          ? '#4b6835' // soft sunlit olive-pine cluster
          : lumPick > 0.46
          ? '#34512b' // smooth mid alpine green
          : lumPick > 0.18
          ? '#284023' // rich forest tone
          : '#20351d'; // gentle shaded core
      ctx.lineWidth = 4.6 + rand() * 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, size * 0.5 + (rand() - 0.5) * 14);
      ctx.lineTo(
        x + Math.cos(angle) * len * 0.52,
        size * 0.5 + Math.sin(angle) * len
      );
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createGrassTuftTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    const rand = seededRand(9021);

    for (let i = 0; i < 46; i++) {
      const bx = 22 + rand() * 84;
      const tipX = bx + (rand() - 0.5) * 58;
      const tipY = 14 + rand() * 62;
      const pick = rand();
      ctx.strokeStyle =
        pick > 0.7
          ? '#6f7842' // sunlit dry golden-sage tip
          : pick > 0.38
          ? '#4b5e31'
          : '#314222';
      ctx.lineWidth = 2.4 + rand() * 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, size);
      ctx.quadraticCurveTo((bx + tipX) * 0.5, (size + tipY) * 0.45, tipX, tipY);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public dispose(): void {
    Object.values(this.textures).forEach((t) => t.dispose());
    this.modelCache.forEach((group) => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
    });
    this.modelCache.clear();
  }
}
