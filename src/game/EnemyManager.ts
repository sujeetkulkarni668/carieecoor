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
    // Flattened metallic ovoid sensor hull
    { kind: 'obb', offset: [0, 0.0, 0], halfExtents: [0.60, 0.27, 0.68] },
    // Lower gimbal & glowing cyan scanner camera dome (previously missed below core OBB!)
    { kind: 'sphere', offset: [0, -0.25, 0.28], radius: 0.21 },
    // Four diagonal arm bridges (hugging dark arms without filling corner air)
    { kind: 'sphere', offset: [0.34, 0.06, 0.34], radius: 0.14 },
    { kind: 'sphere', offset: [-0.34, 0.06, 0.34], radius: 0.14 },
    { kind: 'sphere', offset: [-0.34, 0.06, -0.34], radius: 0.14 },
    { kind: 'sphere', offset: [0.34, 0.06, -0.34], radius: 0.14 },
    // Four rotor guard discs & blades at 45 deg
    { kind: 'cylinder', offset: [0.622, 0.12, 0.622], radius: 0.42, halfHeight: 0.085 },
    { kind: 'cylinder', offset: [-0.622, 0.12, 0.622], radius: 0.42, halfHeight: 0.085 },
    { kind: 'cylinder', offset: [-0.622, 0.12, -0.622], radius: 0.42, halfHeight: 0.085 },
    { kind: 'cylinder', offset: [0.622, 0.12, -0.622], radius: 0.42, halfHeight: 0.085 },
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

/**
 * Minimum forward engagement distance (metres ahead of car) per enemy type so
 * the player's fixed-elevation hood autocannons (y = 0.668 + 0.042 * d) never
 * shoot cleanly underneath enemies solely because they hovered too close.
 */
const MIN_ENGAGE_DIST: Record<EnemyType, number> = {
  combat: 32,       // bullet y >= 1.96m vs combat hover 1.95..2.65m
  surveillance: 28, // bullet y >= 1.79m vs grey drone 1.70..2.34m (scanner down to 1.24m)
  attack: 32,       // bullet y >= 1.96m vs attack hover 1.90..3.70m
  helicopter: 35,   // bullet y >= 2.09m vs locked boss hover 2.40m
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

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {}

  public async init(assets: AssetManager): Promise<void> {
    const map: [EnemyType, string][] = [
      ['combat', './assets/models/combat_drone.glb'],
      ['surveillance', './assets/models/surveillance_drone.glb'],
      ['attack', './assets/models/attack_drone.glb'],
      ['helicopter', './assets/models/helicopter.glb'],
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

      this.animateRotors(e, dt);

      const t = timeSec + e.phaseOffset;
      const roadAhead = roadPath.sampleAt(playerS + e.targetAheadDist);
      const maxLat = Math.max(2.5, roadAhead.halfWidth - 1.8);

      let targetLat = Math.sin(t * 0.95) * maxLat;
      let targetY = e.hoverHeight + Math.sin(t * 2.2) * 0.35;
      let targetAhead = e.targetAheadDist;

      if (e.type === 'surveillance') {
        targetLat = Math.cos(t * 0.8) * maxLat;
        // Hover within the front autocannons' actual firing altitude (~1.93m at 30m)
        targetY = 2.02 + Math.sin(t * 1.8) * 0.32;
        targetAhead = 30;
      } else if (e.type === 'attack') {
        const dive = Math.sin(t * 2.0);
        targetLat = THREE.MathUtils.lerp(e.lateral, playerLateral, 0.04) + Math.sin(t * 2.6) * 2.8;
        targetY = 1.9 + (dive > 0 ? dive * 1.8 : 0);
        // Kept >= 32m ahead so attack drones stay inside fixed-elevation bullet arc
        targetAhead = 36 + Math.cos(t * 1.5) * 4;
      } else if (e.type === 'helicopter') {
        // Boss gunship: strictly locked altitude + 25% slower horizontal/depth speeds (0.75x)
        targetLat = Math.sin(t * (0.52 * 0.75)) * maxLat;
        targetY = e.hoverHeight;
        targetAhead = 42 + Math.sin(t * (0.65 * 0.75)) * 7;
      }

      const minDist = MIN_ENGAGE_DIST[e.type];
      targetAhead = Math.max(minDist, targetAhead);

      const speedScale = e.type === 'helicopter' ? 0.75 : 1.0;
      e.sOffset = Math.max(
        minDist,
        THREE.MathUtils.lerp(e.sOffset, targetAhead, 1 - Math.exp(-3.2 * speedScale * dt))
      );
      e.lateral = THREE.MathUtils.lerp(e.lateral, targetLat, 1 - Math.exp(-2.8 * speedScale * dt));

      e.prevPos.copy(e.pos);
      const worldPos = roadPath.roadToWorld(playerS + e.sOffset, e.lateral, 0);
      e.pos.x = worldPos.x;
      e.pos.z = worldPos.z;
      if (e.type === 'helicopter') {
        // Boss must never move vertically during spawn, combat, or evasive maneuvers
        e.pos.y = e.hoverHeight;
      } else {
        e.pos.y = THREE.MathUtils.lerp(e.pos.y, targetY, 1 - Math.exp(-4.0 * dt));
      }

      e.mesh.position.copy(e.pos);
      e.mesh.lookAt(carPos.x, carPos.y + 0.8, carPos.z);
      e.collider.syncFromQuaternion(e.pos, e.mesh.quaternion);

      // Distinct firing patterns & intervals per enemy type
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        const aimPos = carPos.clone().add(new THREE.Vector3(0, 0.65, 0));
        const projSpeed = carSpeed + (e.type === 'helicopter' ? 54 : 42);
        // Boss bullet damage: 14 * 0.70 (30% cut) * 0.80 (additional 20% cut) = 7.84; normal drones unchanged
        const dmg = e.type === 'helicopter' ? 14 * 0.7 * 0.8 : e.type === 'attack' ? 10 : 7;

        if (e.type === 'helicopter') {
          // Dual rocket-pod twin shot aligned to helicopter's facing right axis (destroyable boss orbs)
          const podRight = new THREE.Vector3(1, 0, 0).applyQuaternion(e.mesh.quaternion);
          const podL = e.pos.clone().addScaledVector(podRight, -0.68).add(new THREE.Vector3(0, -0.22, 0));
          const podR = e.pos.clone().addScaledVector(podRight, 0.68).add(new THREE.Vector3(0, -0.22, 0));
          combat.spawnEnemyProjectile(podL, aimPos, projSpeed, dmg, true);
          combat.spawnEnemyProjectile(podR, aimPos, projSpeed, dmg, true);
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

  private animateRotors(e: ActiveEnemy, dt: number): void {
    const main = e.mesh.getObjectByName('main_rotor');
    const tail = e.mesh.getObjectByName('tail_rotor');
    if (main) main.rotation.y += dt * 26;
    if (tail) tail.rotation.x += dt * 36;
    for (let i = 0; i < 4; i++) {
      const r = e.mesh.getObjectByName(`rotor_${i}`);
      if (r) r.rotation.y += dt * 32;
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

    const targetAheadDist =
      type === 'helicopter'
        ? 44
        : type === 'surveillance'
        ? 30
        : type === 'attack'
        ? 36
        : 34;

    const hoverHeight =
      type === 'helicopter'
        ? 2.4
        : type === 'surveillance'
        ? 2.02
        : type === 'attack'
        ? 2.2
        : 2.3;

    const samp = roadPath.sampleAt(playerS + targetAheadDist + 45);
    const lateral = (Math.random() * 2 - 1) * Math.max(2.5, samp.halfWidth - 2.0);
    // Spawn boss horizontally at its locked combat altitude (zero vertical entry drop)
    const pos = roadPath.roadToWorld(
      playerS + targetAheadDist + 45,
      lateral,
      type === 'helicopter' ? hoverHeight : hoverHeight + 4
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
      if (e.destroyed || e.hp <= 0) continue;
      // Anchor indicator & HP bar clearly above the enemy silhouette (not overlapping its body)
      const markerLift =
        e.type === 'helicopter' ? 1.85 : e.type === 'surveillance' ? 0.82 : 0.95;
      proj.set(e.pos.x, e.pos.y + markerLift, e.pos.z).project(camera);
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
        hpRatio: THREE.MathUtils.clamp(e.hp / Math.max(1, e.maxHp), 0, 1),
        distance: Math.round(carPos.distanceTo(e.pos)),
      });
    }
    return markers;
  }
}
