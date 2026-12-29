import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { AudioManager } from './AudioManager';
import { GameState } from './GameState';
import { buildPickupModel, PickupKind } from './models/PropModelBuilder';
import {
  CollisionLayer,
  CompoundCollider,
  createEmptyHit,
  LocalShapeDef,
  testCompoundVsCompound,
} from './PhysicsCollision';
import { RoadPath } from './RoadPath';
import { VFXManager } from './VFXManager';

/**
 * Tightly fitted trigger volumes matching PropModelBuilder.ts pickup visuals:
 * - ammo crate: 1.18 x 0.80 x 0.92 rotating OBB
 * - shield core+ring: 0.80 radius sphere
 */
const PICKUP_SHAPES: Record<'ammo' | 'shield', readonly LocalShapeDef[]> = {
  ammo: [
    { kind: 'obb', offset: [0, 0.02, 0], halfExtents: [0.59, 0.4, 0.46] },
  ],
  shield: [{ kind: 'sphere', offset: [0, 0, 0], radius: 0.8 }],
};

export interface ActivePickup {
  kind: 'ammo' | 'shield';
  mesh: THREE.Group;
  s: number;
  pos: THREE.Vector3;
  collider: CompoundCollider;
  collected: boolean;
}

/**
 * Spawns Ammo Crates and Shield/Armor Cores along the curved highway.
 * Note: Nitro pickups are intentionally excluded — ONLY genuine drifting generates nitro.
 */
export class PickupManager {
  public readonly pickups: ActivePickup[] = [];
  private readonly templates = new Map<PickupKind, THREE.Group>();
  private nextSpawnS = 60;
  private readonly _hit = createEmptyHit();
  private readonly _dispCar = new THREE.Vector3();
  private readonly _testPos = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {}

  public async init(_assets: AssetManager): Promise<void> {
    // Use bespoke 3D pickup models (glowing green medical plus + triple purple bullets)
    // directly so dynamic Fresnel rims, holographic ground rings, and animations stay intact.
    const kinds: PickupKind[] = ['ammo', 'shield'];
    for (const k of kinds) {
      this.templates.set(k, buildPickupModel(k));
    }
  }

  public reset(): void {
    for (const p of this.pickups) {
      this.scene.remove(p.mesh);
    }
    this.pickups.length = 0;
    this.nextSpawnS = 60;
  }

  public update(
    dt: number,
    timeSec: number,
    playerS: number,
    carCollider: CompoundCollider,
    prevCarPos: THREE.Vector3,
    carPos: THREE.Vector3,
    state: GameState,
    roadPath: RoadPath,
    onDebugContact?: (point: THREE.Vector3) => void
  ): void {
    while (this.nextSpawnS < playerS + 230) {
      this.spawnPickup(this.nextSpawnS, roadPath);
      this.nextSpawnS += 46 + Math.random() * 22;
    }

    this._dispCar.subVectors(carPos, prevCarPos);
    const dispLen = this._dispCar.length();
    const sweepSteps =
      dispLen > 0.45 ? Math.min(10, Math.ceil(dispLen / 0.45)) : 1;

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      const bobY = 0.85 + Math.sin(timeSec * 3.2 + p.s) * 0.16;
      p.mesh.position.y = bobY;
      p.pos.copy(p.mesh.position);

      // Rotate only the floating 3D icon so the holographic ground ring stays glued to the asphalt
      const body = p.mesh.getObjectByName('pickup_body');
      const ground = p.mesh.getObjectByName('ground_emitter');
      const orbit = p.mesh.getObjectByName('orbit_ring');
      if (body) {
        body.rotation.y += dt * 1.9;
      } else {
        p.mesh.rotation.y += dt * 2.4;
      }
      if (orbit) {
        orbit.rotation.z += dt * 1.4;
      }
      if (ground) {
        ground.position.y = 0.04 - bobY;
      }

      p.collider.syncFromPosYaw(p.pos, body ? body.rotation.y : p.mesh.rotation.y);

      if (!p.collected && p.collider.enabled) {
        let hit = false;
        if (sweepSteps === 1) {
          hit = testCompoundVsCompound(carCollider, p.collider, this._hit);
        } else {
          // Shift pickup opposite to car motion across sub-steps so high speed never skips a crate
          for (let step = 0; step <= sweepSteps; step++) {
            const alpha = step / sweepSteps;
            this._testPos
              .copy(p.pos)
              .addScaledVector(this._dispCar, 1 - alpha);
            p.collider.syncFromPosYaw(this._testPos, p.mesh.rotation.y);
            if (testCompoundVsCompound(carCollider, p.collider, this._hit)) {
              hit = true;
              break;
            }
          }
          p.collider.syncFromPosYaw(p.pos, p.mesh.rotation.y);
        }

        if (hit) {
          // Disable trigger immediately to guarantee strict single-claim semantics
          p.collected = true;
          p.collider.enabled = false;
          onDebugContact?.(this._hit.point);
          this.applyPickup(p.kind, state);
          this.vfx.spawnBulletImpact(p.pos, false);
          this.audio.playPickup();
        }
      }

      if (p.collected || p.s < playerS - 20) {
        p.collider.enabled = false;
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private applyPickup(kind: 'ammo' | 'shield', state: GameState): void {
    if (kind === 'ammo') {
      state.ammo = Math.min(state.maxAmmo, state.ammo + 38);
      state.addScore(50);
      state.showBanner('+38 AMMO COLLECTED', 1.2);
    } else {
      state.shieldEnergy = 100;
      state.shieldCooldown = 0;
      state.health = Math.min(state.maxHealth, state.health + 18);
      state.addScore(75);
      state.showBanner('ARMOR +18% & SHIELD READY', 1.2);
    }
  }

  private spawnPickup(s: number, roadPath: RoadPath): void {
    const kind: 'ammo' | 'shield' = Math.random() < 0.72 ? 'ammo' : 'shield';
    const template = this.templates.get(kind);
    const mesh = template ? template.clone(true) : buildPickupModel(kind);

    const samp = roadPath.sampleAt(s);
    const lat = (Math.random() * 2 - 1) * Math.max(2, samp.halfWidth - 2.4);
    const pos = new THREE.Vector3(
      samp.pos.x + samp.right.x * lat,
      0.85,
      samp.pos.z + samp.right.z * lat
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);

    const collider = new CompoundCollider(
      PICKUP_SHAPES[kind],
      CollisionLayer.PICKUP,
      CollisionLayer.PLAYER
    );
    collider.syncFromPosYaw(pos, 0);

    this.pickups.push({
      kind,
      mesh,
      s,
      pos,
      collider,
      collected: false,
    });
  }
}
