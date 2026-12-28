import * as THREE from 'three';
import { GameState } from './GameState';
import { PlayerCar } from './PlayerCar';
import { VFXManager } from './VFXManager';
import { AudioManager } from './AudioManager';
import { SphereCollider, testSegmentVsSphere } from './PhysicsCollision';

export interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  fromPlayer: boolean;
  destroyed: boolean;
}

export interface Targetable {
  getHitSphere(): SphereCollider;
  takeDamage(amount: number): boolean;
  getPosition(): THREE.Vector3;
}

export class CombatSystem {
  private readonly projectiles: Projectile[] = [];
  private fireCooldown = 0;
  private dryFireCooldown = 0;

  private readonly playerBulletGeo = new THREE.BoxGeometry(0.12, 0.12, 1.85);
  private readonly playerBulletMat = new THREE.MeshBasicMaterial({
    color: 0x48f5ff,
  });
  private readonly enemyBulletGeo = new THREE.SphereGeometry(0.32, 10, 10);
  private readonly enemyBulletMat = new THREE.MeshBasicMaterial({
    color: 0xff3355,
  });

  private readonly _muzzleLeft = new THREE.Vector3();
  private readonly _muzzleRight = new THREE.Vector3();
  private readonly _forwardDir = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly vfx: VFXManager,
    private readonly audio: AudioManager
  ) {}

  public reset(): void {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.length = 0;
    this.fireCooldown = 0;
    this.dryFireCooldown = 0;
  }

  public spawnEnemyProjectile(
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    speed: number,
    damage: number
  ): void {
    const dir = new THREE.Vector3().subVectors(targetPos, origin).normalize();
    const mesh = new THREE.Mesh(this.enemyBulletGeo, this.enemyBulletMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.multiplyScalar(speed),
      life: 3.4,
      damage,
      fromPlayer: false,
      destroyed: false,
    });
  }

  public update(
    dt: number,
    state: GameState,
    car: PlayerCar,
    carForwardSpeed: number,
    fireHeld: boolean,
    targets: Targetable[],
    onPlayerHit: (damage: number) => void
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.dryFireCooldown = Math.max(0, this.dryFireCooldown - dt);

    // Strict limited ammo: NO automatic reload!
    if (fireHeld && this.fireCooldown <= 0) {
      if (state.ammo > 0) {
        this.firePlayerWeapon(car, carForwardSpeed);
        state.ammo--;
        this.fireCooldown = 0.095;
        if (state.ammo === 0) {
          state.showBanner('OUT OF AMMO — COLLECT AMMO CRATE', 2.0);
        }
      } else if (this.dryFireCooldown <= 0) {
        this.audio.playUiClick();
        this.dryFireCooldown = 0.35;
      }
    }

    const playerSphere: SphereCollider = {
      center: car.group.position.clone().add(new THREE.Vector3(0, 0.7, 0)),
      radius: state.shieldActive ? 2.8 : 1.55,
    };

    // Update projectile positions
    for (const p of this.projectiles) {
      if (p.destroyed) continue;
      p.prevPos.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.life -= dt;
      if (p.life <= 0 || p.pos.y < -0.5) {
        p.destroyed = true;
      }
    }

    // Swept collision checks:
    // 1. Player bullets vs eligible airborne targets
    // 2. Player bullets vs incoming enemy projectiles (interception!)
    // 3. Enemy projectiles vs player car
    for (const p of this.projectiles) {
      if (p.destroyed) continue;

      if (p.fromPlayer) {
        // Check enemy projectile interception first
        for (const ep of this.projectiles) {
          if (ep.destroyed || ep.fromPlayer) continue;
          const epSphere: SphereCollider = { center: ep.pos, radius: 0.75 };
          if (testSegmentVsSphere(p.prevPos, p.pos, epSphere)) {
            ep.destroyed = true;
            p.destroyed = true;
            this.vfx.spawnBulletImpact(ep.pos, false);
            this.audio.playImpact();
            state.addScore(25);
            break;
          }
        }
        if (p.destroyed) continue;

        // Check airborne enemies & airborne threats
        for (const t of targets) {
          if (testSegmentVsSphere(p.prevPos, p.pos, t.getHitSphere())) {
            this.vfx.spawnBulletImpact(p.pos, true);
            this.audio.playImpact();
            t.takeDamage(p.damage);
            p.destroyed = true;
            break;
          }
        }
      } else {
        // Enemy projectile vs player car
        if (testSegmentVsSphere(p.prevPos, p.pos, playerSphere)) {
          this.vfx.spawnBulletImpact(p.pos, false);
          onPlayerHit(p.damage);
          p.destroyed = true;
        }
      }
    }

    // Remove destroyed projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.destroyed) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  /**
   * Fires BOTH front-mounted autocannons simultaneously strictly along the car's
   * true world-space forward orientation from each gun's actual muzzle position.
   * Consumes ONE ammo unit per trigger activation (preserving existing ammo rules)
   * and splits per-bolt damage evenly (12 x 2 = 24 parity). ZERO auto-aim/homing.
   */
  private firePlayerWeapon(car: PlayerCar, carForwardSpeed: number): void {
    car.getMuzzleWorldPosition(true, this._muzzleLeft);
    car.getMuzzleWorldPosition(false, this._muzzleRight);
    car.getWorldForward(this._forwardDir);

    car.triggerGunRecoil(true);
    car.triggerGunRecoil(false);

    this.vfx.spawnMuzzleFlash(0, this._muzzleLeft, this._forwardDir);
    this.vfx.spawnMuzzleFlash(1, this._muzzleRight, this._forwardDir);
    this.audio.playGunfire();

    const bulletSpeed = carForwardSpeed + 175;
    const velocity = this._forwardDir.clone().multiplyScalar(bulletSpeed);
    const muzzles = [this._muzzleLeft, this._muzzleRight];

    for (const origin of muzzles) {
      const mesh = new THREE.Mesh(this.playerBulletGeo, this.playerBulletMat);
      mesh.position.copy(origin);
      mesh.lookAt(origin.clone().add(this._forwardDir));
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        pos: origin.clone(),
        prevPos: origin.clone(),
        vel: velocity.clone(),
        life: 1.35,
        damage: 12,
        fromPlayer: true,
        destroyed: false,
      });
    }
  }
}
