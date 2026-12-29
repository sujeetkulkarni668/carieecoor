import * as THREE from 'three';
import { AudioManager } from './AudioManager';
import { Targetable } from './CombatSystem';
import { EnemyHudMarker, GameState } from './GameState';
import {
  CollisionLayer,
  CompoundCollider,
  createEmptyHit,
  LocalShapeDef,
  SphereCollider,
  testSweptSphereVsCompound,
} from './PhysicsCollision';
import { RoadPath } from './RoadPath';
import { VFXManager } from './VFXManager';

const THREAT_RADIUS = 0.8;
const THREAT_COLLIDER_SHAPES: readonly LocalShapeDef[] = [
  { kind: 'sphere', offset: [0, 0, 0], radius: THREAT_RADIUS },
];

export interface AirborneThreat extends Targetable {
  id: number;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  collider: CompoundCollider;
  vel: THREE.Vector3;
  speed: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

/**
 * Random airborne collision threats (seeker pods / hunter drones) that spawn ahead
 * at varied lateral/altitude offsets and fly toward the player's vehicle.
 * Can be shot down with front guns, evaded by steering, or blocked by active shield.
 */
export class AirborneThreatManager {
  public readonly threats: AirborneThreat[] = [];
  private nextId = 1000;
  private spawnTimer = 4.5;
  private readonly _hit = createEmptyHit();
  private readonly _deltaCar = new THREE.Vector3();
  private readonly _relP0 = new THREE.Vector3();
  private readonly _contactPt = new THREE.Vector3();

  private readonly coreGeo = new THREE.OctahedronGeometry(0.62, 1);
  private readonly ringGeo = new THREE.TorusGeometry(0.85, 0.08, 8, 18);
  private readonly coreMat = new THREE.MeshStandardMaterial({
    color: 0xff2200,
    emissive: new THREE.Color(0xff4400),
    emissiveIntensity: 3.2,
    roughness: 0.25,
    metalness: 0.5,
  });
  private readonly shellMat = new THREE.MeshStandardMaterial({
    color: 0x222630,
    metalness: 0.85,
    roughness: 0.25,
  });

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {}

  public reset(): void {
    for (const t of this.threats) {
      this.scene.remove(t.mesh);
    }
    this.threats.length = 0;
    this.spawnTimer = 4.5;
  }

  public getTargets(): Targetable[] {
    return this.threats;
  }

  public get activeCount(): number {
    return this.threats.length;
  }

  public applyForwardShockwave(
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    state: GameState
  ): void {
    const toThreat = new THREE.Vector3();
    for (const t of this.threats) {
      toThreat.subVectors(t.pos, carPos);
      const dist = toThreat.length();
      if (dist > 0.1 && dist < 26 && toThreat.normalize().dot(carForward) > 0.4) {
        t.takeDamage(100);
        if (t.destroyed) state.addScore(120);
      }
    }
  }

  public update(
    dt: number,
    state: GameState,
    playerS: number,
    carPos: THREE.Vector3,
    prevCarPos: THREE.Vector3,
    carCollider: CompoundCollider,
    roadPath: RoadPath,
    onImpactPlayer: (damage: number) => void,
    onDebugContact?: (point: THREE.Vector3) => void
  ): void {
    const maxThreats = Math.min(3, 1 + Math.floor(state.wave / 2));
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.threats.length < maxThreats) {
      this.spawnThreat(playerS, roadPath, state.wave);
      this.spawnTimer = Math.max(2.8, 6.2 - state.wave * 0.45) + Math.random() * 2.0;
    }

    this._deltaCar.subVectors(carPos, prevCarPos);
    const desiredDir = new THREE.Vector3();

    for (let i = this.threats.length - 1; i >= 0; i--) {
      const t = this.threats[i];
      if (t.destroyed) {
        this.scene.remove(t.mesh);
        this.threats.splice(i, 1);
        continue;
      }

      // Steer smoothly toward player's current position (homing seeker pod)
      const targetPt = new THREE.Vector3(carPos.x, 0.85, carPos.z);
      desiredDir.subVectors(targetPt, t.pos);
      const dist = desiredDir.length();
      if (dist > 0.01) {
        desiredDir.divideScalar(dist);
        const currentDir = t.vel.clone().normalize();
        // Limited turn rate so player can genuinely evade by steering!
        currentDir.lerp(desiredDir, 1 - Math.exp(-2.2 * dt)).normalize();
        t.vel.copy(currentDir).multiplyScalar(t.speed);
      }

      t.prevPos.copy(t.pos);
      t.pos.addScaledVector(t.vel, dt);
      t.mesh.position.copy(t.pos);
      t.mesh.rotation.z += dt * 4.5;
      t.mesh.rotation.y += dt * 2.2;
      t.collider.syncFromPosYaw(t.pos, 0);

      // Exact continuous relative-motion swept sphere vs compound player collider (or shield dome)
      this._relP0.copy(t.prevPos).add(this._deltaCar);
      if (
        testSweptSphereVsCompound(
          this._relP0,
          t.pos,
          THREAT_RADIUS,
          carCollider,
          this._hit
        )
      ) {
        this._contactPt
          .copy(this._hit.point)
          .addScaledVector(this._deltaCar, -(1 - this._hit.t));
        t.destroyed = true;
        t.collider.enabled = false;
        this.vfx.spawnExplosion(this._contactPt, false);
        this.audio.playExplosion(false);
        onDebugContact?.(this._contactPt);
        onImpactPlayer(16);
      } else if (dist > 180 || t.pos.y < -1) {
        t.destroyed = true;
        t.collider.enabled = false;
      }

      if (t.destroyed) {
        this.scene.remove(t.mesh);
        this.threats.splice(i, 1);
      }
    }
  }

  private spawnThreat(playerS: number, roadPath: RoadPath, wave: number): void {
    const aheadDist = 90 + Math.random() * 45;
    const samp = roadPath.sampleAt(playerS + aheadDist);
    const lat = (Math.random() * 2 - 1) * Math.max(3, samp.halfWidth - 1.2);
    const altitude = 1.6 + Math.random() * 2.2;
    const pos = roadPath.roadToWorld(playerS + aheadDist, lat, altitude);

    const group = new THREE.Group();
    const core = new THREE.Mesh(this.coreGeo, this.coreMat);
    const ring = new THREE.Mesh(this.ringGeo, this.shellMat);
    group.add(core, ring);
    group.position.copy(pos);
    this.scene.add(group);

    const speed = 22 + Math.min(18, wave * 2.2) + Math.random() * 8;
    const vel = samp.tangent.clone().multiplyScalar(-speed);

    const collider = new CompoundCollider(
      THREAT_COLLIDER_SHAPES,
      CollisionLayer.THREAT,
      CollisionLayer.PLAYER | CollisionLayer.PLAYER_BULLET
    );
    collider.syncFromPosYaw(pos, 0);

    const threat: AirborneThreat = {
      id: this.nextId++,
      mesh: group,
      pos,
      prevPos: pos.clone(),
      collider,
      vel,
      speed,
      hp: 26 + wave * 4,
      maxHp: 26 + wave * 4,
      destroyed: false,
      getHitSphere: (): SphereCollider => ({
        center: threat.collider.broadCenter,
        radius: threat.collider.broadRadius,
      }),
      getCollider: () => threat.collider,
      getPrevPosition: () => threat.prevPos,
      getPosition: () => threat.pos,
      takeDamage: (amount: number): boolean => {
        if (threat.destroyed) return false;
        threat.hp -= amount;
        if (threat.hp <= 0) {
          threat.destroyed = true;
          threat.collider.enabled = false;
          this.vfx.spawnExplosion(threat.pos, false);
          this.audio.playExplosion(false);
          return true;
        }
        return false;
      },
    };

    this.threats.push(threat);
  }

  public getHudMarkers(
    camera: THREE.Camera,
    carPos: THREE.Vector3
  ): EnemyHudMarker[] {
    const markers: EnemyHudMarker[] = [];
    const proj = new THREE.Vector3();
    for (const t of this.threats) {
      proj.copy(t.pos).project(camera);
      if (proj.z >= 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < 20 || sx > window.innerWidth - 20 || sy < 20 || sy > window.innerHeight - 20) {
        continue;
      }
      markers.push({
        id: t.id,
        type: 'threat',
        screenX: sx,
        screenY: sy,
        inFront: true,
        hpRatio: Math.max(0, t.hp / t.maxHp),
        distance: Math.round(carPos.distanceTo(t.pos)),
      });
    }
    return markers;
  }

  public dispose(): void {
    this.coreGeo.dispose();
    this.ringGeo.dispose();
    this.coreMat.dispose();
    this.shellMat.dispose();
  }
}
