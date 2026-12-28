import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { AudioManager } from './AudioManager';
import { GameState } from './GameState';
import { buildPickupModel, PickupKind } from './models/PropModelBuilder';
import { SphereCollider, testSphereVsSphere } from './PhysicsCollision';
import { RoadPath } from './RoadPath';
import { VFXManager } from './VFXManager';

interface ActivePickup {
  kind: 'ammo' | 'shield';
  mesh: THREE.Group;
  s: number;
  pos: THREE.Vector3;
  collected: boolean;
}

/**
 * Spawns Ammo Crates and Shield/Armor Cores along the curved highway.
 * Note: Nitro pickups are intentionally excluded — ONLY genuine drifting generates nitro.
 */
export class PickupManager {
  private readonly pickups: ActivePickup[] = [];
  private readonly templates = new Map<PickupKind, THREE.Group>();
  private nextSpawnS = 60;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {}

  public async init(assets: AssetManager): Promise<void> {
    const kinds: PickupKind[] = ['ammo', 'shield'];
    for (const k of kinds) {
      let model = await assets.loadGLB(`/assets/models/pickup_${k}.glb`);
      if (!model) model = buildPickupModel(k);
      this.templates.set(k, model);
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
    carPos: THREE.Vector3,
    state: GameState,
    roadPath: RoadPath
  ): void {
    while (this.nextSpawnS < playerS + 230) {
      this.spawnPickup(this.nextSpawnS, roadPath);
      this.nextSpawnS += 46 + Math.random() * 22;
    }

    const carSphere: SphereCollider = {
      center: new THREE.Vector3(carPos.x, 0.8, carPos.z),
      radius: 2.2,
    };

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.mesh.rotation.y += dt * 2.4;
      p.mesh.position.y = 0.85 + Math.sin(timeSec * 3.5 + p.s) * 0.2;

      const pickupSphere: SphereCollider = {
        center: p.pos,
        radius: 1.35,
      };

      if (!p.collected && testSphereVsSphere(carSphere, pickupSphere)) {
        p.collected = true;
        this.applyPickup(p.kind, state);
        this.vfx.spawnBulletImpact(p.pos, false);
        this.audio.playPickup();
      }

      if (p.collected || p.s < playerS - 20) {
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

    this.pickups.push({
      kind,
      mesh,
      s,
      pos,
      collected: false,
    });
  }
}
