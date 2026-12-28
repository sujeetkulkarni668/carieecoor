import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';

export type GraphicsQuality = 'high' | 'medium' | 'low';
export type SkyPreset = 'night' | 'sunset' | 'daylight' | 'overcast';

interface SkyTheme {
  zenithColor: number;
  midSkyColor: number;
  horizonColor: number;
  groundColor: number;
  fogColor: number;
  mistColor: number;
  fogDensity: number;
  sunColor: number;
  sunGlowColor: number;
  sunIntensity: number;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  cloudShadowColor: number;
  cloudLitColor: number;
  cloudDensity: number;
  cirrusIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  // CDL / Filmic 3-way color grading parameters
  lift: [number, number, number];
  gamma: [number, number, number];
  gain: [number, number, number];
  contrast: number;
  vibrance: number;
}

const SKY_THEMES: Record<SkyPreset, SkyTheme> = {
  sunset: {
    zenithColor: 0x224a7d,     // rich cobalt-cerulean Rayleigh zenith
    midSkyColor: 0x5c84b0,     // dusty alpine azure mid-sky
    horizonColor: 0xf4c992,    // luminous golden-apricot horizon
    groundColor: 0x3b3835,
    fogColor: 0xcabdb0,
    mistColor: 0xe6d4be,
    fogDensity: 0.00145,
    sunColor: 0xffebd0,
    sunGlowColor: 0xffb369,
    sunIntensity: 2.65,
    sunAzimuthDeg: 68,         // stronger cross-raking light eliminates straight-ahead glare on curved roads!
    sunElevationDeg: 26,
    cloudShadowColor: 0x5f738f,
    cloudLitColor: 0xffdfb5,
    cloudDensity: 0.56,
    cirrusIntensity: 0.42,
    hemiSky: 0x99c4ef,         // authentic cool sky-light shadow bounce
    hemiGround: 0x6f5f4c,      // warm ground irradiance bounce
    hemiIntensity: 1.24,
    rimColor: 0x98c7f5,
    rimIntensity: 0.55,
    exposure: 0.99,
    lift: [0.95, 0.98, 1.05],  // cool cerulean shadow depth
    gamma: [1.01, 1.00, 0.99],
    gain: [1.07, 1.02, 0.92],  // warm golden highlight emulsion
    contrast: 1.045,
    vibrance: 1.14,
  },
  daylight: {
    zenithColor: 0x1652a6,
    midSkyColor: 0x5ea2e8,
    horizonColor: 0xd4e8fc,
    groundColor: 0x3b444d,
    fogColor: 0xb6d0e8,
    mistColor: 0xdcebf7,
    fogDensity: 0.00135,
    sunColor: 0xfff8ec,
    sunGlowColor: 0xffe4b8,
    sunIntensity: 2.8,
    sunAzimuthDeg: 56,
    sunElevationDeg: 46,
    cloudShadowColor: 0x87a2be,
    cloudLitColor: 0xf7fbff,
    cloudDensity: 0.48,
    cirrusIntensity: 0.32,
    hemiSky: 0xc2e2ff,
    hemiGround: 0x5d6772,
    hemiIntensity: 1.16,
    rimColor: 0x9cd0ff,
    rimIntensity: 0.48,
    exposure: 0.96,
    lift: [0.96, 0.98, 1.03],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.03, 1.01, 0.97],
    contrast: 1.04,
    vibrance: 1.10,
  },
  overcast: {
    zenithColor: 0x334459,
    midSkyColor: 0x596b82,
    horizonColor: 0xa0aebf,
    groundColor: 0x2c323b,
    fogColor: 0x8392a3,
    mistColor: 0xb4c0ce,
    fogDensity: 0.0024,
    sunColor: 0xe3ecf5,
    sunGlowColor: 0xc4d3e3,
    sunIntensity: 1.85,
    sunAzimuthDeg: 50,
    sunElevationDeg: 36,
    cloudShadowColor: 0x4b5868,
    cloudLitColor: 0xd0d9e4,
    cloudDensity: 0.84,
    cirrusIntensity: 0.15,
    hemiSky: 0xb0c2d8,
    hemiGround: 0x4d545e,
    hemiIntensity: 1.22,
    rimColor: 0x8cb0d8,
    rimIntensity: 0.48,
    exposure: 1.03,
    lift: [0.96, 0.99, 1.02],
    gamma: [0.99, 1.00, 1.01],
    gain: [0.99, 1.01, 1.03],
    contrast: 1.04,
    vibrance: 0.96,
  },
  night: {
    zenithColor: 0x050b18,
    midSkyColor: 0x0f254b,
    horizonColor: 0x265c9e,
    groundColor: 0x0c111a,
    fogColor: 0x101c31,
    mistColor: 0x1f365c,
    fogDensity: 0.0023,
    sunColor: 0xd4eaff,
    sunGlowColor: 0x529ef2,
    sunIntensity: 1.85,
    sunAzimuthDeg: -42,
    sunElevationDeg: 34,
    cloudShadowColor: 0x0c182e,
    cloudLitColor: 0x3b6ca8,
    cloudDensity: 0.52,
    cirrusIntensity: 0.25,
    hemiSky: 0x76b6f0,
    hemiGround: 0x192332,
    hemiIntensity: 0.92,
    rimColor: 0x3c9aff,
    rimIntensity: 1.15,
    exposure: 1.12,
    lift: [0.92, 0.97, 1.08],
    gamma: [0.98, 1.00, 1.03],
    gain: [1.04, 1.02, 1.06],
    contrast: 1.065,
    vibrance: 1.10,
  },
};

/**
 * Cinema-grade ACES/CDL post-processing shader:
 * - Subtle exhaust heat haze
 * - Restrained speed-dependent radial edge motion blur
 * - True 3-Way Lift / Gamma / Gain film color grading
 * - Highlight desaturation roll-off (prevents clipped neon skies)
 * - Selective luminance vibrance
 * - Subtle warm halation + clean lens vignette
 */
const CinematicFXShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeedNorm: { value: 0 },
    uNitro: { value: 0 },
    uMotionBlurStrength: { value: 1.0 },
    uHeatHazeStrength: { value: 1.0 },
    uThrusterScreen: { value: new THREE.Vector2(0.5, 0.35) },
    uLift: { value: new THREE.Vector3(0.95, 0.98, 1.05) },
    uGamma: { value: new THREE.Vector3(1.01, 1.00, 0.99) },
    uGain: { value: new THREE.Vector3(1.07, 1.02, 0.92) },
    uContrast: { value: 1.045 },
    uVibrance: { value: 1.14 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSpeedNorm;
    uniform float uNitro;
    uniform float uMotionBlurStrength;
    uniform float uHeatHazeStrength;
    uniform vec2 uThrusterScreen;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uContrast;
    uniform float uVibrance;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    vec3 applyFilmicCDL(vec3 col, vec2 uv) {
      col = max(col, vec3(0.0));

      // 1. Soft filmic highlight compression prior to grading
      vec3 mapped = col / (1.0 + col * 0.055);
      float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));

      // 2. True 3-Way CDL Wheels: Shadow Lift, Midtone Gamma, Highlight Gain
      float shadowW = 1.0 - smoothstep(0.02, 0.36, luma);
      float highW = smoothstep(0.45, 0.96, luma);
      float midW = clamp(1.0 - shadowW - highW, 0.0, 1.0);
      vec3 wheelMul = mix(vec3(1.0), uLift, shadowW * 0.58)
                    * mix(vec3(1.0), uGamma, midW * 0.55)
                    * mix(vec3(1.0), uGain, highW * 0.62);
      mapped *= wheelMul;

      // 3. Highlight desaturation roll-off (smooth film emulsion shoulder)
      float outLuma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      float desatMask = smoothstep(0.76, 1.12, outLuma);
      mapped = mix(mapped, vec3(outLuma), desatMask * 0.24);

      // 4. Selective luminance vibrance (protects neutrals & lifts rich hues)
      float maxC = max(mapped.r, max(mapped.g, mapped.b));
      float minC = min(mapped.r, min(mapped.g, mapped.b));
      float sat = maxC - minC;
      float vibAmt = (uVibrance - 1.0) * (1.0 - sat * 0.62);
      mapped = mix(vec3(outLuma), mapped, clamp(1.0 + vibAmt, 0.75, 1.32));

      // 5. Filmic S-curve contrast centered on mid-gray
      mapped = (mapped - 0.5) * uContrast + 0.5;
      mapped = clamp(mapped, 0.0, 1.25);

      // 6. Gentle optical lens vignette
      vec2 vDist = uv - 0.5;
      float vig = 1.0 - dot(vDist, vDist) * 0.22;
      return mapped * clamp(vig, 0.80, 1.0);
    }

    void main() {
      vec2 uv = vUv;

      // 1. Subtle Exhaust Heat Haze behind thrusters
      if (uHeatHazeStrength > 0.01) {
        vec2 delta = uv - uThrusterScreen;
        delta.x *= 1.5;
        float plumeDist = length(delta - vec2(0.0, -0.025));
        float hazeMask = smoothstep(0.11, 0.018, plumeDist) * (0.28 + 0.72 * uNitro);
        if (hazeMask > 0.001) {
          float n1 = noise(uv * 42.0 + vec2(0.0, -uTime * 18.0));
          float n2 = noise(uv * 78.0 + vec2(uTime * 5.0, -uTime * 24.0));
          vec2 offset = vec2(n1 - 0.5, n2 - 0.5) * 0.0055 * hazeMask * uHeatHazeStrength;
          uv = clamp(uv + offset, 0.001, 0.999);
        }
      }

      // 2. Restrained Velocity-Dependent Radial Motion Blur (keeps center hypercar razor sharp)
      vec4 outCol;
      float blurAmt = (uSpeedNorm * 0.0065 + uNitro * 0.010) * uMotionBlurStrength;
      if (blurAmt > 0.0005) {
        vec2 center = vec2(0.5, 0.44);
        vec2 dir = uv - center;
        float r = length(dir);
        float edgeMask = smoothstep(0.24, 0.72, r);
        vec2 stepVec = dir * blurAmt * edgeMask;

        vec4 acc = texture2D(tDiffuse, uv) * 0.36;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 0.35, 0.001, 0.999)) * 0.24;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 0.70, 0.001, 0.999)) * 0.19;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 1.05, 0.001, 0.999)) * 0.13;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 1.40, 0.001, 0.999)) * 0.08;
        outCol = acc;
      } else {
        outCol = texture2D(tDiffuse, uv);
      }

      outCol.rgb = applyFilmicCDL(outCol.rgb, vUv);
      gl_FragColor = outCol;
    }
  `,
};

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly composer: EffectComposer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly csm: CSM;
  public readonly lightProbe: THREE.LightProbe;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunDirection = new THREE.Vector3(0.35, 0.29, -0.89).normalize();

  private readonly bloomPass: UnrealBloomPass;
  private readonly cinematicPass: ShaderPass;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyDomeMesh!: THREE.Mesh;
  private skyDomeMat!: THREE.ShaderMaterial;
  private onMistColorChange?: (hex: number) => void;

  private readonly cubeRT: THREE.WebGLCubeRenderTarget;
  private readonly cubeCamera: THREE.CubeCamera;
  private reflectionFrame = 0;
  public quality: GraphicsQuality = 'high';
  public skyPreset: SkyPreset = 'sunset';

  private readonly _projPos = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcabdb0);
    this.scene.fog = new THREE.FogExp2(0xcabdb0, 0.00145);

    this.camera = new THREE.PerspectiveCamera(
      58,
      window.innerWidth / window.innerHeight,
      0.3,
      580
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.99;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // SkyLight hemisphere irradiance bounce (zenith cerulean sky + warm ground bounce)
    this.hemiLight = new THREE.HemisphereLight(0x99c4ef, 0x6f5f4c, 1.24);
    this.scene.add(this.hemiLight);

    // Subtle cool sky counter-fill opposite the sun (prevents flat/dead shadow faces)
    this.sunLight = new THREE.DirectionalLight(0xa0caf5, 0.34);
    this.sunLight.position.set(-28, 36, 26);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Primary Sun via Cascaded Shadow Maps (3 cascades covering 0-210m cleanly)
    this.csm = new CSM({
      maxFar: 210,
      cascades: 3,
      mode: 'practical',
      parent: this.scene,
      shadowMapSize: 2048,
      lightDirection: this.sunDirection.clone().negate(),
      lightIntensity: 1.32,
      camera: this.camera,
    });
    this.csm.fade = true;
    for (const l of this.csm.lights) {
      l.shadow.bias = -0.00025;
      l.shadow.normalBias = 0.06;
    }

    // 9-band Spherical Harmonics Global Illumination Irradiance Probe
    this.lightProbe = new THREE.LightProbe();
    this.lightProbe.intensity = 0.80;
    this.scene.add(this.lightProbe);

    // Crisp opposite sky-rim accent separating hypercar silhouette from dark foliage
    this.rimLight = new THREE.DirectionalLight(0x98c7f5, 0.55);
    this.rimLight.position.set(-20, 12, 18);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    this.buildSkyDome();

    // Unified EffectComposer with WebGL2 4x MSAA render target
    const composerRT = new THREE.WebGLRenderTarget(
      window.innerWidth,
      window.innerHeight,
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );
    this.composer = new EffectComposer(this.renderer, composerRT);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.12,
      0.26,
      2.65
    );
    this.composer.addPass(this.bloomPass);

    this.cinematicPass = new ShaderPass(CinematicFXShader);
    this.composer.addPass(this.cinematicPass);

    this.composer.addPass(new OutputPass());

    this.applySkyPreset('sunset');

    // Optimized real-time reflection probe
    this.cubeRT = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    this.cubeCamera = new THREE.CubeCamera(1.5, 480, this.cubeRT);
    this.scene.add(this.cubeCamera);

    window.addEventListener('resize', this.onResize);
  }

  public setMistListener(fn: (hex: number) => void): void {
    this.onMistColorChange = fn;
    fn(SKY_THEMES[this.skyPreset].mistColor);
  }

  public getMistColor(): number {
    return SKY_THEMES[this.skyPreset].mistColor;
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(480, 40, 28);
    this.skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenithColor: { value: new THREE.Color(0x224a7d) },
        midSkyColor: { value: new THREE.Color(0x5c84b0) },
        horizonColor: { value: new THREE.Color(0xf4c992) },
        groundColor: { value: new THREE.Color(0x3b3835) },
        sunColor: { value: new THREE.Color(0xffebd0) },
        sunGlowColor: { value: new THREE.Color(0xffb369) },
        cloudShadowColor: { value: new THREE.Color(0x5f738f) },
        cloudLitColor: { value: new THREE.Color(0xffdfb5) },
        uCloudDensity: { value: 0.56 },
        uCirrusIntensity: { value: 0.42 },
        uSunDir: { value: this.sunDirection.clone() },
        uTime: { value: 0 },
        uCloudSteps: { value: 4.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 zenithColor;
        uniform vec3 midSkyColor;
        uniform vec3 horizonColor;
        uniform vec3 groundColor;
        uniform vec3 sunColor;
        uniform vec3 sunGlowColor;
        uniform vec3 cloudShadowColor;
        uniform vec3 cloudLitColor;
        uniform float uCloudDensity;
        uniform float uCirrusIntensity;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uCloudSteps;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float fbmCloud(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p = rot * p * 2.06 + vec2(3.7, 1.9);
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = dir.y;
          vec3 col = groundColor;

          if (h > -0.04) {
            float hc = max(0.0, h);
            // Physical Rayleigh optical-depth gradient: rich zenith -> dusty azure -> warm glowing horizon
            float opticalDepth = exp(-hc * 4.8);
            float midMix = smoothstep(0.0, 0.24, hc);
            float zenMix = smoothstep(0.20, 0.78, hc);
            col = mix(horizonColor, midSkyColor, midMix);
            col = mix(col, zenithColor, zenMix);

            // Henyey-Greenstein Mie forward solar scattering halo + soft solar corona
            float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
            float wideMie = pow(sunDot, 4.0) * 0.24 * (0.55 + opticalDepth * 0.75);
            float midMie = pow(sunDot, 24.0) * 0.30;
            float tightCorona = pow(sunDot, 190.0) * 0.52;
            float sunDisc = smoothstep(0.9988, 0.9996, sunDot) * 1.45;
            col += sunGlowColor * (wideMie + midMie) + sunColor * (tightCorona + sunDisc);

            // Warm aerial horizon band intensified toward the solar azimuth
            float horizonBand = exp(-hc * 10.5) * (0.28 + 0.52 * pow(sunDot, 2.0));
            col = mix(col, horizonColor * 1.08, clamp(horizonBand, 0.0, 0.68));

            // High-altitude wispy cirrus streaks catching golden light
            if (uCirrusIntensity > 0.01 && hc > 0.04) {
              vec2 cUv = (dir.xz / max(0.14, hc + 0.12)) * vec2(0.85, 2.15) + vec2(uTime * 0.004, -uTime * 0.006);
              float cirrus = fbmCloud(cUv * 1.6);
              float cMask = smoothstep(0.56, 0.84, cirrus) * smoothstep(0.04, 0.20, hc) * uCirrusIntensity;
              vec3 cCol = mix(cloudLitColor, sunColor, pow(sunDot, 3.0) * 0.55);
              col = mix(col, cCol, cMask * 0.45);
            }

            // Sculpted volumetric cumulus deck with sun-offset self-shadowing & silver lining
            if (uCloudSteps > 0.5 && hc > 0.025) {
              float hgPhase = 0.28 + 0.72 * pow(sunDot, 5.0);
              vec3 cloudAcc = vec3(0.0);
              float trans = 1.0;

              int steps = int(uCloudSteps);
              for (int s = 0; s < 5; s++) {
                if (s >= steps) break;
                float layerAlt = 0.78 + float(s) * 0.34;
                vec2 cloudUv = (dir.xz / max(0.075, hc + 0.06)) * layerAlt * 0.50 + vec2(uTime * 0.008, -uTime * 0.012);
                float d = fbmCloud(cloudUv);
                float threshold = mix(0.62, 0.38, uCloudDensity);
                float density = smoothstep(threshold, threshold + 0.30, d) * smoothstep(0.025, 0.16, hc);

                vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.15;
                float dLit = fbmCloud(cloudUv + sunStep);
                float lightFactor = clamp(1.0 - (dLit - d) * 4.0, 0.14, 1.0);
                vec3 litCol = mix(cloudShadowColor, cloudLitColor * (1.0 + hgPhase * 0.52), lightFactor);
                litCol += sunGlowColor * hgPhase * (1.0 - density * 0.65) * 0.28;

                float stepAlpha = density * 0.34;
                cloudAcc += trans * litCol * stepAlpha;
                trans *= (1.0 - stepAlpha);
              }
              col = col * trans + cloudAcc;
            }
          } else {
            col = mix(horizonColor * 0.34, groundColor, smoothstep(-0.04, -0.24, h));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDomeMesh = new THREE.Mesh(skyGeo, this.skyDomeMat);
    this.skyDomeMesh.frustumCulled = false;
    this.scene.add(this.skyDomeMesh);
  }

  public applySkyPreset(preset: SkyPreset): void {
    this.skyPreset = preset;
    const t = SKY_THEMES[preset];

    const az = THREE.MathUtils.degToRad(t.sunAzimuthDeg);
    const el = THREE.MathUtils.degToRad(t.sunElevationDeg);
    this.sunDirection.set(
      Math.sin(az) * Math.cos(el),
      Math.sin(el),
      -Math.cos(az) * Math.cos(el)
    ).normalize();

    this.skyDomeMat.uniforms.zenithColor.value.setHex(t.zenithColor);
    this.skyDomeMat.uniforms.midSkyColor.value.setHex(t.midSkyColor);
    this.skyDomeMat.uniforms.horizonColor.value.setHex(t.horizonColor);
    this.skyDomeMat.uniforms.groundColor.value.setHex(t.groundColor);
    this.skyDomeMat.uniforms.sunColor.value.setHex(t.sunColor);
    this.skyDomeMat.uniforms.sunGlowColor.value.setHex(t.sunGlowColor);
    this.skyDomeMat.uniforms.cloudShadowColor.value.setHex(t.cloudShadowColor);
    this.skyDomeMat.uniforms.cloudLitColor.value.setHex(t.cloudLitColor);
    this.skyDomeMat.uniforms.uCloudDensity.value = t.cloudDensity;
    this.skyDomeMat.uniforms.uCirrusIntensity.value = t.cirrusIntensity;
    this.skyDomeMat.uniforms.uSunDir.value.copy(this.sunDirection);

    this.scene.background = new THREE.Color(t.fogColor);
    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);
    this.onMistColorChange?.(t.mistColor);

    this.csm.lightDirection.copy(this.sunDirection).negate();
    for (const light of this.csm.lights) {
      light.color.setHex(t.sunColor);
      light.intensity = t.sunIntensity * 0.48;
    }

    this.sunLight.color.setHex(t.hemiSky);
    this.sunLight.intensity = 0.32;

    this.hemiLight.color.setHex(t.hemiSky);
    this.hemiLight.groundColor.setHex(t.hemiGround);
    this.hemiLight.intensity = t.hemiIntensity;
    this.rimLight.color.setHex(t.rimColor);
    this.rimLight.intensity = t.rimIntensity;
    this.renderer.toneMappingExposure = t.exposure;

    // 9-band Spherical Harmonics synced to zenith blue, golden horizon sun, and warm ground bounce
    const skyC = new THREE.Color(t.hemiSky);
    const gndC = new THREE.Color(t.hemiGround);
    const sunC = new THREE.Color(t.sunColor);
    const horC = new THREE.Color(t.horizonColor);
    const avg = skyC.clone().lerp(gndC, 0.46).lerp(horC, 0.16);
    this.lightProbe.sh.coefficients[0].set(avg.r * 0.92, avg.g * 0.92, avg.b * 0.92);
    this.lightProbe.sh.coefficients[1].set(
      (skyC.r - gndC.r) * 0.38,
      (skyC.g - gndC.g) * 0.38,
      (skyC.b - gndC.b) * 0.38
    );
    this.lightProbe.sh.coefficients[2].set(
      sunC.r * this.sunDirection.z * 0.18,
      sunC.g * this.sunDirection.z * 0.18,
      sunC.b * this.sunDirection.z * 0.18
    );
    this.lightProbe.sh.coefficients[3].set(
      sunC.r * this.sunDirection.x * 0.22,
      sunC.g * this.sunDirection.x * 0.22,
      sunC.b * this.sunDirection.x * 0.22
    );

    if (this.cinematicPass) {
      this.cinematicPass.uniforms.uLift.value.set(t.lift[0], t.lift[1], t.lift[2]);
      this.cinematicPass.uniforms.uGamma.value.set(t.gamma[0], t.gamma[1], t.gamma[2]);
      this.cinematicPass.uniforms.uGain.value.set(t.gain[0], t.gain[1], t.gain[2]);
      this.cinematicPass.uniforms.uContrast.value = t.contrast;
      this.cinematicPass.uniforms.uVibrance.value = t.vibrance;
    }

    this.rebuildPMREM(t);
  }

  /**
   * Pure atmospheric PMREM baked directly from the upgraded Rayleigh+Mie sky dome
   * with natural warm horizon bounce and subtle directional solar lobe.
   */
  private rebuildPMREM(t: SkyTheme): void {
    this.envRT?.dispose();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(t.groundColor);

    const envSkyGeo = new THREE.SphereGeometry(50, 32, 20);
    const envSkyMat = this.skyDomeMat.clone();
    envSkyMat.uniforms.uCloudSteps.value = 2.0;
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));

    this.envRT = pmrem.fromScene(envScene, 0.032);
    this.scene.environment = this.envRT.texture;

    envSkyGeo.dispose();
    envSkyMat.dispose();
    pmrem.dispose();
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    const pr =
      q === 'high'
        ? Math.min(window.devicePixelRatio, 2)
        : q === 'medium'
        ? Math.min(window.devicePixelRatio, 1.5)
        : 1;
    this.renderer.setPixelRatio(pr);
    this.onResize();

    this.bloomPass.enabled = q !== 'low';
    this.cinematicPass.uniforms.uMotionBlurStrength.value =
      q === 'high' ? 1.0 : q === 'medium' ? 0.55 : 0.0;
    this.cinematicPass.uniforms.uHeatHazeStrength.value =
      q === 'high' ? 1.0 : q === 'medium' ? 0.65 : 0.0;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.skyDomeMat.uniforms.uCloudSteps.value =
      q === 'high' ? 4.0 : q === 'medium' ? 2.0 : 0.0;
    for (const light of this.csm.lights) {
      light.castShadow = q !== 'low';
    }
    if (q !== 'high' && this.envRT) {
      this.scene.environment = this.envRT.texture;
    }
  }

  public updateSunTarget(playerPos: THREE.Vector3, forwardDir: THREE.Vector3, inTunnel = false): void {
    const t = SKY_THEMES[this.skyPreset];
    const shade = inTunnel ? 0.16 : 1.0;
    for (const light of this.csm.lights) {
      light.intensity = THREE.MathUtils.lerp(light.intensity, t.sunIntensity * 0.48 * shade, 0.25);
    }
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 0.32 * shade, 0.25);
    this.rimLight.intensity = THREE.MathUtils.lerp(this.rimLight.intensity, t.rimIntensity * (inTunnel ? 0.45 : 1.0), 0.25);

    this.sunLight.position.set(
      playerPos.x - this.sunDirection.x * 36,
      36,
      playerPos.z - this.sunDirection.z * 36
    );
    this.sunLight.target.position.set(
      playerPos.x + forwardDir.x * 28,
      0,
      playerPos.z + forwardDir.z * 28
    );
    this.sunLight.target.updateMatrixWorld();

    this.rimLight.position.set(playerPos.x - 18, 12, playerPos.z + 20);
    this.rimLight.target.position.copy(playerPos);
    this.rimLight.target.updateMatrixWorld();

    this.skyDomeMesh.position.copy(playerPos);
  }

  public updateCinematicFX(
    timeSec: number,
    speedNorm: number,
    nitroActive: boolean,
    carGroup: THREE.Object3D
  ): void {
    this.skyDomeMat.uniforms.uTime.value = timeSec;
    this.csm.update();

    this.cinematicPass.uniforms.uTime.value = timeSec;
    this.cinematicPass.uniforms.uSpeedNorm.value = speedNorm;
    this.cinematicPass.uniforms.uNitro.value = nitroActive ? 1.0 : 0.0;

    this._projPos.set(0, 0.65, 2.35);
    carGroup.localToWorld(this._projPos);
    this._projPos.project(this.camera);
    this.cinematicPass.uniforms.uThrusterScreen.value.set(
      this._projPos.x * 0.5 + 0.5,
      this._projPos.y * 0.5 + 0.5
    );

    if (this.quality === 'high') {
      const interval = 24;
      this.reflectionFrame++;
      if (this.reflectionFrame === 1 || this.reflectionFrame % interval === 0) {
        const wasVisible = carGroup.visible;
        carGroup.visible = false;
        this.cubeCamera.position.set(
          carGroup.position.x,
          carGroup.position.y + 0.95,
          carGroup.position.z
        );
        this.cubeCamera.update(this.renderer, this.scene);
        carGroup.visible = wasVisible;
        this.scene.environment = this.cubeRT.texture;
      }
    }
  }

  public onResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    const rect = parent?.getBoundingClientRect();
    const vpW = window.visualViewport?.width ?? window.innerWidth;
    const vpH = window.visualViewport?.height ?? window.innerHeight;
    const w = Math.max(1, Math.round(rect && rect.width > 0 ? rect.width : vpW));
    const h = Math.max(1, Math.round(rect && rect.height > 0 ? rect.height : vpH));

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.csm.updateFrustums();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.envRT?.dispose();
    this.cubeRT.dispose();
    this.csm.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
