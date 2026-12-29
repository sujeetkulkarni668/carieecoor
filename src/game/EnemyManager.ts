import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { AudioManager } from './AudioManager';
import { CombatSystem, Targetable } from './CombatSystem';
import { EnemyHudMarker, GameState } from './GameState';
import { buildEnemyModel, EnemyType } from './models/EnemyModelBuilder';
import {
  CollisionLayer,
  CompoundCollider,
  LocalShapeDef,
  SphereCollider,
} from './PhysicsCollision';
import { RoadPath } from './RoadPath';
import { VFXManager } from './VFXManager';

/**
 * Fitted compound collider shapes per enemy type matching EnemyModelBuilder.ts (+Z faces player).
 */
const ENEMY_COLLIDER_SHAPES: Record<EnemyType, readonly LocalShapeDef[]> = {
  combat: [
    // Armored fuselage pod + top hood + underslung cannons
    { kind: 'obb', offset: [0, 0.04, 0.02], halfExtents: [0.59, 0.33, 0.76] },
    // Left & right shrouded ducted rotors
    { kind: 'cylinder', offset: [-1.1, 0.18, 0], radius: 0.52, halfHeight: 0.08 },
    { kind: 'cylinder', offset: [1.1, 0.18, 0], radius: 0.52, halfHeight: 0.08 },
  ],
  surveillance: [
    // Flattened ovoid sensor hull + gimbal
    { kind: 'obb', offset: [0, -0.02, 0], halfExtents: [0.58, 0.28, 0.66] },
    // Four rotor guard discs at 45 deg
    { kind: 'cylinder', offset: [0.622, 0.12, 0.622], radius: 0.39, halfHeight: 0.06 },
    { kind: 'cylinder', offset: [-0.622, 0.12, 0.622], radius: 0.39, halfHeight: 0.06 },
    { kind: 'cylinder', offset: [-0.622, 0.12, -0.622], radius: 0.39, halfHeight: 0.06 },
    { kind: 'cylinder', offset: [0.622, 0.12, -0.622], radius: 0.39, halfHeight: 0.06 },
  ],
  attack: [
    // Aft dart fuselage body
    { kind: 'obb', offset: [0, 0.01, -0.45], halfExtents: [0.58, 0.26, 0.62] },
    // Tapered forward nose cone
    { kind: 'obb', offset: [0, 0.02, 0.55], halfExtents: [0.32, 0.18, 0.56] },
    // Swept delta wing tips
    { kind: 'obb', offset: [0, -0.02, -0.5], halfExtents: [1.54, 0.1, 0.24] },
  ],
  helicopter: [
    // Main gunship cabin + side engine turbines
    { kind: 'obb', offset: [0, 0.0, 0.22], halfExtents: [0.88, 0.72, 2.38] },
    // Forward canopy nose + chin EO/IR turret
    { kind: 'obb', offset: [0, -0.04, 2.42], halfExtents: [0.68, 0.54, 0.56] },
    // Stub weapon wings & rocket pods
    { kind: 'obb', offset: [0, -0.14, 0.42], halfExtents: [2.16, 0.22, 0.54] },
    // Narrow tail boom (leaves open air underneath!)
    { kind: 'obb', offset: [0, 0.26, -3.7], halfExtents: [0.26, 0.3, 1.92] },
    // Vertical tail stabilizer fin
    { kind: 'obb', offset: [0, 0.86, -5.36], halfExtents: [0.16, 0.68, 0.42] },
  ],
};

export interface ActiveEnemy extends Targetable {
  id: number;
  type: EnemyType;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  collider: CompoundCollider;
  sOffset: number;
  lateral: number;
  hp: number;
  maxHp: number;
  hitRadius: number;
  fireTimer: number;
  phaseOffset: number;
  hoverHeight: number;
  targetAheadDist: number;
  destroyed: boolean;
}

export class EnemyManager {
  public readonly enemies: ActiveEnemy[] = [];
  private nextId = 1;
  private spawnTimer = 2.0;
  private rotorSoundTimer = 0;

  private readonly templates = new Map<EnemyType, THREE.Group>();
  private readonly glowHaloTex: THREE.CanvasTexture;
  private readonly droneRingGeo = new THREE.TorusGeometry(1.0, 0.022, 8, 36);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {
    this.glowHaloTex = this.createRedWarningGlowTexture();
  }

  /**
   * Restrained radial crimson identification halo placed behind each enemy drone
   * so drones separate clearly from skyscrapers, hills, fog, and dark skies.
   */
  private createRedWarningGlowTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, h * 0.14, h, h, h);
    grad.addColorStop(0.0, 'rgba(255, 36, 62, 0.72)');
    grad.addColorStop(0.28, 'rgba(255, 22, 48, 0.42)');
    grad.addColorStop(0.58, 'rgba(210, 12, 34, 0.14)');
    grad.addColorStop(1.0, 'rgba(180, 0, 20, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private attachWarningAura(mesh: THREE.Group, type: EnemyType): void {
    const aura = new THREE.Group();
    aura.name = 'enemy_glow_aura';

    const isHeli = type === 'helicopter';
    const haloScale =
      type === 'helicopter' ? 6.4 : type === 'attack' ? 4.6 : type === 'combat' ? 4.3 : 3.8;
    const baseOpacity = isHeli ? 0.34 : 0.72;

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowHaloTex,
      color: 0xff2640,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.name = 'aura_halo';
    halo.scale.set(haloScale, haloScale * (isHeli ? 0.68 : 0.86), 1);
    halo.position.set(0, 0.06, isHeli ? -1.1 : -0.45);
    halo.userData.baseOpacity = baseOpacity;
    aura.add(halo);

    // Subtle soft atmospheric red contour ring behind each drone (never looks like a UI crosshair)
    if (!isHeli) {
      const ringRadius = type === 'attack' ? 1.26 : type === 'combat' ? 1.20 : 1.06;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff2b44,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const ring = new THREE.Mesh(this.droneRingGeo, ringMat);
      ring.name = 'aura_ring';
      ring.scale.setScalar(ringRadius);
      ring.position.set(0, 0.04, -0.38);
      ring.userData.baseOpacity = 0.22;
      aura.add(ring);
    }

    mesh.add(aura);
  }

  public async init(assets: AssetManager): Promise<void> {
    const map: [EnemyType, string][] = [
      ['combat', '/assets/models/combat_drone.glb'],
      ['surveillance', '/assets/models/surveillance_drone.glb'],
      ['attack', '/assets/models/attack_drone.glb'],
      ['helicopter', '/assets/models/helicopter.glb'],
    ];
    for (const [type, path] of map) {
      let model = await assets.loadGLB(path);
      if (!model) model = buildEnemyModel(type);
      this.templates.set(type, model);
    }
  }

  public reset(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.mesh);
    }
    this.enemies.length = 0;
    this.spawnTimer = 1.6;
  }

  public getTargets(): Targetable[] {
    return this.enemies;
  }

  public applyForwardShockwave(
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    state: GameState
  ): void {
    const toEnemy = new THREE.Vector3();
    for (const e of this.enemies) {
      toEnemy.subVectors(e.pos, carPos);
      const dist = toEnemy.length();
      if (dist > 0.1 && dist < 26) {
        const dot = toEnemy.normalize().dot(carForward);
        if (dot > 0.45) {
          e.takeDamage(e.type === 'helicopter' ? 65 : 100);
          if (e.destroyed) {
            state.addScore(e.type === 'helicopter' ? 600 : 180);
          }
        }
      }
    }
  }

  public update(
    dt: number,
    timeSec: number,
    state: GameState,
    playerS: number,
    playerLateral: number,
    carPos: THREE.Vector3,
    carSpeed: number,
    roadPath: RoadPath,
    combat: CombatSystem
  ): void {
    // Wave progression based on distance
    const targetWave = 1 + Math.floor(state.distanceMeters / 650);
    if (targetWave > state.wave) {
      state.wave = targetWave;
      state.showBanner(
        state.wave % 2 === 0
          ? `WAVE ${state.wave} — GUNSHIP ALERT`
          : `WAVE ${state.wave} — INTENSIFYING`,
        2.5
      );
      if (state.wave % 2 === 0 && !this.hasHelicopter()) {
        this.spawnEnemy('helicopter', playerS, roadPath, state.wave);
      }
    }

    const maxActive = Math.min(7, 2 + state.wave);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < maxActive) {
      const roll = Math.random();
      let type: EnemyType = 'combat';
      if (roll < 0.35) type = 'combat';
      else if (roll < 0.62) type = 'surveillance';
      else if (roll < 0.90 || state.wave < 2) type = 'attack';
      else if (!this.hasHelicopter()) type = 'helicopter';

      this.spawnEnemy(type, playerS, roadPath, state.wave);
      this.spawnTimer = Math.max(1.5, 3.8 - state.wave * 0.25);
    }

    if (this.enemies.length > 0) {
      this.rotorSoundTimer -= dt;
      if (this.rotorSoundTimer <= 0) {
        this.audio.playRotorPulse(this.hasHelicopter());
        this.rotorSoundTimer = this.hasHelicopter() ? 0.16 : 0.28;
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.destroyed) {
        this.scene.remove(e.mesh);
        this.enemies.splice(i, 1);
        continue;
      }

      this.animateRotors(e, dt, timeSec);

      const t = timeSec + e.phaseOffset;
      const roadAhead = roadPath.sampleAt(playerS + e.targetAheadDist);
      const maxLat = Math.max(2.5, roadAhead.halfWidth - 1.8);

      let targetLat = Math.sin(t * 0.95) * maxLat;
      let targetY = e.hoverHeight + Math.sin(t * 2.2) * 0.35;
      let targetAhead = e.targetAheadDist;

      if (e.type === 'surveillance') {
        targetLat = Math.cos(t * 0.8) * maxLat;
        targetY = 2.9 + Math.sin(t * 1.8) * 0.45;
      } else if (e.type === 'attack') {
        const dive = Math.sin(t * 2.0);
        targetLat = THREE.MathUtils.lerp(e.lateral, playerLateral, 0.04) + Math.sin(t * 2.6) * 2.8;
        targetY = 1.9 + (dive > 0 ? dive * 1.8 : 0);
        targetAhead = 22 + Math.cos(t * 1.5) * 6;
      } else if (e.type === 'helicopter') {
        targetLat = Math.sin(t * 0.52) * maxLat;
        targetY = 3.8 + Math.sin(t * 1.2) * 0.5;
        targetAhead = 42 + Math.sin(t * 0.65) * 7;
      }

      e.sOffset = THREE.MathUtils.lerp(e.sOffset, targetAhead, 1 - Math.exp(-3.2 * dt));
      e.lateral = THREE.MathUtils.lerp(e.lateral, targetLat, 1 - Math.exp(-2.8 * dt));

      e.prevPos.copy(e.pos);
      const worldPos = roadPath.roadToWorld(playerS + e.sOffset, e.lateral, 0);
      e.pos.x = worldPos.x;
      e.pos.z = worldPos.z;
      e.pos.y = THREE.MathUtils.lerp(e.pos.y, targetY, 1 - Math.exp(-4.0 * dt));

      e.mesh.position.copy(e.pos);
      e.mesh.lookAt(carPos.x, carPos.y + 0.8, carPos.z);
      e.collider.syncFromQuaternion(e.pos, e.mesh.quaternion);

      // Distinct firing patterns & intervals per enemy type
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        const aimPos = carPos.clone().add(new THREE.Vector3(0, 0.65, 0));
        const projSpeed = carSpeed + (e.type === 'helicopter' ? 54 : 42);
        const dmg = e.type === 'helicopter' ? 14 : e.type === 'attack' ? 10 : 7;

        if (e.type === 'helicopter') {
          // Dual rocket-pod twin shot
          combat.spawnEnemyProjectile(e.pos.clone().add(new THREE.Vector3(-1.2, -0.3, 0)), aimPos, projSpeed, dmg);
          combat.spawnEnemyProjectile(e.pos.clone().add(new THREE.Vector3(1.2, -0.3, 0)), aimPos, projSpeed, dmg);
          e.fireTimer = 1.35;
        } else if (e.type === 'attack') {
          combat.spawnEnemyProjectile(e.pos.clone(), aimPos, projSpeed + 6, dmg);
          e.fireTimer = 1.5;
        } else if (e.type === 'combat') {
          combat.spawnEnemyProjectile(e.pos.clone(), aimPos, projSpeed, dmg);
          e.fireTimer = 2.1;
        } else {
          // Surveillance drone fires occasional light tracer
          combat.spawnEnemyProjectile(e.pos.clone(), aimPos, projSpeed - 4, 5);
          e.fireTimer = 3.2;
        }
      }
    }
  }

  private hasHelicopter(): boolean {
    return this.enemies.some((e) => e.type === 'helicopter');
  }

  private animateRotors(e: ActiveEnemy, dt: number, timeSec: number): void {
    const main = e.mesh.getObjectByName('main_rotor');
    const tail = e.mesh.getObjectByName('tail_rotor');
    if (main) main.rotation.y += dt * 26;
    if (tail) tail.rotation.x += dt * 36;
    for (let i = 0; i < 4; i++) {
      const r = e.mesh.getObjectByName(`rotor_${i}`);
      if (r) r.rotation.y += dt * 32;
    }

    // Gentle tactical pulse on red identification aura
    const aura = e.mesh.getObjectByName('enemy_glow_aura');
    if (aura) {
      const pulse = 0.88 + Math.sin(timeSec * 4.8 + e.phaseOffset) * 0.12;
      const halo = aura.getObjectByName('aura_halo') as THREE.Sprite | undefined;
      if (halo) {
        (halo.material as THREE.SpriteMaterial).opacity =
          (halo.userData.baseOpacity ?? 0.55) * pulse;
      }
      const ring = aura.getObjectByName('aura_ring') as THREE.Mesh | undefined;
      if (ring) {
        (ring.material as THREE.MeshBasicMaterial).opacity =
          (ring.userData.baseOpacity ?? 0.52) * pulse;
      }
    }
  }

  private spawnEnemy(
    type: EnemyType,
    playerS: number,
    roadPath: RoadPath,
    wave: number
  ): void {
    const template = this.templates.get(type);
    const mesh = template ? template.clone(true) : buildEnemyModel(type);
    this.attachWarningAura(mesh, type);

    const targetAheadDist =
      type === 'helicopter'
        ? 44
        : type === 'surveillance'
        ? 30
        : type === 'attack'
        ? 25
        : 32;

    const hoverHeight =
      type === 'helicopter'
        ? 3.8
        : type === 'surveillance'
        ? 2.9
        : type === 'attack'
        ? 2.2
        : 2.3;

    const samp = roadPath.sampleAt(playerS + targetAheadDist + 45);
    const lateral = (Math.random() * 2 - 1) * Math.max(2.5, samp.halfWidth - 2.0);
    const pos = roadPath.roadToWorld(
      playerS + targetAheadDist + 45,
      lateral,
      hoverHeight + 4
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);

    const baseHp =
      type === 'helicopter'
        ? 170 + wave * 28
        : type === 'attack'
        ? 64 + wave * 8
        : type === 'combat'
        ? 52 + wave * 6
        : 40 + wave * 4;

    const collider = new CompoundCollider(
      ENEMY_COLLIDER_SHAPES[type],
      CollisionLayer.ENEMY,
      CollisionLayer.PLAYER | CollisionLayer.PLAYER_BULLET
    );
    collider.syncFromQuaternion(pos, mesh.quaternion);

    const enemy: ActiveEnemy = {
      id: this.nextId++,
      type,
      mesh,
      pos,
      prevPos: pos.clone(),
      collider,
      sOffset: targetAheadDist + 45,
      lateral,
      hp: baseHp,
      maxHp: baseHp,
      hitRadius: type === 'helicopter' ? 3.2 : 1.75,
      fireTimer: 1.4 + Math.random() * 1.0,
      phaseOffset: Math.random() * Math.PI * 2,
      hoverHeight,
      targetAheadDist,
      destroyed: false,
      getHitSphere: (): SphereCollider => ({
        center: enemy.collider.broadCenter,
        radius: enemy.collider.broadRadius,
      }),
      getCollider: () => enemy.collider,
      getPrevPosition: () => enemy.prevPos,
      getPosition: () => enemy.pos,
      takeDamage: (amount: number): boolean => {
        if (enemy.destroyed) return false;
        enemy.hp -= amount;
        if (enemy.hp <= 0) {
          enemy.destroyed = true;
          enemy.collider.enabled = false;
          const isLarge = enemy.type === 'helicopter';
          this.vfx.spawnExplosion(enemy.pos, isLarge);
          this.audio.playExplosion(isLarge);
          return true;
        }
        return false;
      },
    };

    this.enemies.push(enemy);
  }

  public getHudMarkers(
    camera: THREE.Camera,
    carPos: THREE.Vector3
  ): EnemyHudMarker[] {
    const markers: EnemyHudMarker[] = [];
    const proj = new THREE.Vector3();
    for (const e of this.enemies) {
      proj.copy(e.pos).project(camera);
      const inFront = proj.z < 1;
      if (!inFront) continue;
      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      if (
        sx < 20 ||
        sx > window.innerWidth - 20 ||
        sy < 20 ||
        sy > window.innerHeight - 20
      ) {
        continue;
      }
      markers.push({
        id: e.id,
        type: e.type,
        screenX: sx,
        screenY: sy,
        inFront,
        hpRatio: Math.max(0, e.hp / e.maxHp),
        distance: Math.round(carPos.distanceTo(e.pos)),
      });
    }
    return markers;
  }
}
