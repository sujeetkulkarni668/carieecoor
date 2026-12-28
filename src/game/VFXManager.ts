import * as THREE from 'three';

interface GpuParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  life: number;
  maxLife: number;
  startSize: number;
  endSize: number;
  gravity: number;
  active: boolean;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  rotSpeed: number;
  active: boolean;
}

interface SkidMark {
  mesh: THREE.Mesh;
  life: number;
  active: boolean;
}

const MAX_GPU_PARTICLES = 160;

export class VFXManager {
  private readonly particles: GpuParticle[] = [];
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly pointsMesh: THREE.Points;

  private readonly smokePuffs: SmokePuff[] = [];
  private readonly skidMarks: SkidMark[] = [];
  private readonly muzzleFlashes: { mesh: THREE.Mesh; timer: number }[] = [];
  private shockwaveRing: THREE.Mesh | null = null;
  private shockwaveTimer = 0;

  private readonly skidGeo = new THREE.PlaneGeometry(0.32, 1.35);

  constructor(private readonly scene: THREE.Scene) {
    // 1. Single-draw-call GPU-accelerated particle system (sparks, nitro, impacts, explosions)
    const positions = new Float32Array(MAX_GPU_PARTICLES * 3);
    const colors = new Float32Array(MAX_GPU_PARTICLES * 3);
    const sizes = new Float32Array(MAX_GPU_PARTICLES);
    const alphas = new Float32Array(MAX_GPU_PARTICLES);

    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.colAttr = new THREE.BufferAttribute(colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          // Smooth velvety Gaussian falloff (eliminates hard crystalline dots!)
          float falloff = exp(-r2 * 14.0) * smoothstep(0.25, 0.14, r2);
          gl_FragColor = vec4(vColor, vAlpha * falloff);
        }
      `,
    });

    this.pointsMesh = new THREE.Points(geo, mat);
    this.pointsMesh.frustumCulled = false;
    this.scene.add(this.pointsMesh);

    for (let i = 0; i < MAX_GPU_PARTICLES; i++) {
      this.particles.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color(1, 1, 1),
        life: 0,
        maxLife: 1,
        startSize: 1,
        endSize: 0,
        gravity: 0,
        active: false,
      });
    }

    // 2. Drift skid mark pool
    this.skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 120; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x090a0d,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.skidGeo, sMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.skidMarks.push({ mesh, life: 0, active: false });
    }

    // 3. Dual oriented layered starburst muzzle flash meshes (no flat solid eggs!)
    const flashGeo = new THREE.ConeGeometry(0.14, 0.56, 12, 1, true);
    flashGeo.rotateX(Math.PI / 2); // tip points along +Z -> lookAt forward aligns cone
    flashGeo.translate(0, 0, 0.24);
    for (let i = 0; i < 2; i++) {
      const flashMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uIntensity: { value: 1.0 },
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
          uniform float uIntensity;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float axis = clamp(vUv.y, 0.0, 1.0);
            float core = smoothstep(0.0, 0.24, axis) * smoothstep(1.0, 0.22, axis);
            float rim = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.35);
            vec3 col = mix(vec3(1.0, 0.94, 0.80), vec3(1.0, 0.44, 0.08), smoothstep(0.0, 0.70, axis));
            float alpha = core * rim * 1.05 * uIntensity;
            gl_FragColor = vec4(col * 1.4, alpha);
          }
        `,
      });
      const mesh = new THREE.Mesh(flashGeo, flashMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.muzzleFlashes.push({ mesh, timer: 0 });
    }

    // 4. Forward-arc shield shockwave ring
    const ringGeo = new THREE.RingGeometry(
      0.8,
      1.35,
      24,
      1,
      -Math.PI * 0.45,
      Math.PI * 0.9
    );
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x48f5ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.shockwaveRing = new THREE.Mesh(ringGeo, ringMat);
    this.shockwaveRing.visible = false;
    this.scene.add(this.shockwaveRing);
  }

  public setSkidTexture(tex: THREE.Texture): void {
    for (const s of this.skidMarks) {
      const m = s.mesh.material as THREE.MeshBasicMaterial;
      m.map = tex;
      m.color.setHex(0xffffff);
      m.needsUpdate = true;
    }
  }

  public setSmokeTexture(tex: THREE.Texture): void {
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: 0xe6dfd6,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokePuffs.push({
        sprite,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        startScale: 1,
        endScale: 3,
        rotSpeed: 0,
        active: false,
      });
    }
  }

  private spawnParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    maxLife: number,
    startSize: number,
    endSize: number,
    gravity = 0
  ): void {
    const p = this.particles.find((item) => !item.active);
    if (!p) return;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.startSize = startSize;
    p.endSize = endSize;
    p.gravity = gravity;
    p.vel.copy(vel);
    p.pos.copy(pos);
    p.color.setHex(color);
  }

  public spawnMuzzleFlash(idx: number, pos: THREE.Vector3, forwardDir?: THREE.Vector3): void {
    const mf = this.muzzleFlashes[idx % 2];
    if (!mf) return;
    mf.mesh.position.copy(pos);
    if (forwardDir) {
      mf.mesh.lookAt(pos.x + forwardDir.x, pos.y + forwardDir.y, pos.z + forwardDir.z);
    }
    mf.mesh.visible = true;
    mf.timer = 0.055;
  }

  public spawnNitroFlame(pos: THREE.Vector3, carSpeed: number): void {
    const spawnPos = pos.clone().add(new THREE.Vector3(0, 0, 0.42));
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.45,
      (Math.random() - 0.5) * 0.25,
      carSpeed * 0.25 + 14
    );
    const color = Math.random() > 0.5 ? 0x68d4ff : 0x2a7cff;
    this.spawnParticle(spawnPos, vel, color, 0.16, 0.62, 0.18, 0);
  }

  public spawnTireSmoke(pos: THREE.Vector3): void {
    const puff = this.smokePuffs.find((item) => !item.active);
    if (!puff) return;
    puff.active = true;
    puff.maxLife = 0.72 + Math.random() * 0.25;
    puff.life = puff.maxLife;
    puff.startScale = 1.05;
    puff.endScale = 3.5 + Math.random() * 0.6;
    puff.rotSpeed = (Math.random() - 0.5) * 1.2;
    puff.vel.set(
      (Math.random() - 0.5) * 1.8,
      0.5 + Math.random() * 0.5,
      (Math.random() - 0.5) * 1.5
    );
    puff.sprite.position.set(pos.x, 0.28, pos.z);
    puff.sprite.scale.setScalar(puff.startScale);
    puff.sprite.material.rotation = Math.random() * Math.PI * 2;
    puff.sprite.material.opacity = 0.34;
    puff.sprite.visible = true;
  }

  public spawnSkidMark(pos: THREE.Vector3, yaw: number): void {
    const s = this.skidMarks.find((item) => !item.active);
    if (!s) return;
    s.active = true;
    s.life = 1.6;
    s.mesh.position.set(pos.x, 0.025, pos.z);
    s.mesh.rotation.y = yaw;
    (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.48;
    s.mesh.visible = true;
  }

  public spawnBulletImpact(pos: THREE.Vector3, isMetal = true): void {
    for (let i = 0; i < 4; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 8,
        Math.random() * 5,
        (Math.random() - 0.5) * 8
      );
      this.spawnParticle(
        pos,
        vel,
        isMetal ? 0xffcc66 : 0x55e2ff,
        0.24,
        0.85,
        0.22,
        -12
      );
    }
  }

  public spawnSparks(pos: THREE.Vector3, count = 6): void {
    const n = Math.min(count, 8);
    for (let i = 0; i < n; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        2 + Math.random() * 7,
        (Math.random() - 0.5) * 12
      );
      this.spawnParticle(pos, vel, 0xffb855, 0.34, 0.85, 0.22, -18);
    }
  }

  public spawnExplosion(pos: THREE.Vector3, large = false): void {
    // Fewer, larger, silky overlapping fireball puffs (eliminates fragmented crystal dots!)
    const count = large ? 18 : 11;
    for (let i = 0; i < count; i++) {
      const speed = (large ? 14 : 9) * (0.28 + Math.random() * 0.65);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.abs(Math.cos(phi)) * speed * 0.65,
        Math.sin(phi) * Math.sin(theta) * speed
      );
      const col = i % 3 === 0 ? 0xff5a1f : i % 3 === 1 ? 0xffaa44 : 0xff8228;
      this.spawnParticle(
        pos,
        vel,
        col,
        large ? 0.72 : 0.48,
        large ? 3.8 : 2.5,
        large ? 1.2 : 0.75,
        -5
      );
    }
  }

  public spawnShieldShockwave(carPos: THREE.Vector3, yaw = 0): void {
    if (!this.shockwaveRing) return;
    this.shockwaveRing.position.set(carPos.x, 0.45, carPos.z);
    this.shockwaveRing.rotation.y = yaw + Math.PI / 2;
    this.shockwaveRing.scale.setScalar(1);
    this.shockwaveRing.visible = true;
    this.shockwaveTimer = 0.42;
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_GPU_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.alphaAttr.setX(i, 0);
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.alphaAttr.setX(i, 0);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      this.posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      this.colAttr.setXYZ(i, p.color.r, p.color.g, p.color.b);
      this.sizeAttr.setX(i, THREE.MathUtils.lerp(p.startSize, p.endSize, t));
      this.alphaAttr.setX(i, 1 - t);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;

    for (const s of this.smokePuffs) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      s.sprite.position.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(Math.exp(-1.8 * dt));
      const t = 1 - s.life / s.maxLife;
      const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
      s.sprite.scale.setScalar(sc);
      s.sprite.material.rotation += s.rotSpeed * dt;
      s.sprite.material.opacity = 0.42 * (1 - t);
    }

    for (const s of this.skidMarks) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(
        0.55,
        s.life * 0.4
      );
    }

    for (const mf of this.muzzleFlashes) {
      if (mf.timer > 0) {
        mf.timer -= dt;
        if (mf.timer <= 0) mf.mesh.visible = false;
      }
    }

    if (this.shockwaveTimer > 0 && this.shockwaveRing) {
      this.shockwaveTimer -= dt;
      const progress = 1 - this.shockwaveTimer / 0.42;
      this.shockwaveRing.scale.setScalar(1 + progress * 10);
      (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity =
        (1 - progress) * 0.85;
      if (this.shockwaveTimer <= 0) {
        this.shockwaveRing.visible = false;
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_GPU_PARTICLES; i++) {
      this.particles[i].active = false;
      this.alphaAttr.setX(i, 0);
    }
    this.alphaAttr.needsUpdate = true;

    for (const s of this.smokePuffs) {
      s.active = false;
      s.sprite.visible = false;
    }
    for (const s of this.skidMarks) {
      s.active = false;
      s.mesh.visible = false;
    }
  }
}
