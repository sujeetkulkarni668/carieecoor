import * as THREE from 'three';
import { GameState } from './GameState';
import { PlayerCar } from './PlayerCar';
import { VFXManager } from './VFXManager';
import { AudioManager } from './AudioManager';
import {
  CompoundCollider,
  createEmptyHit,
  SphereCollider,
  testSweptSphereVsCompound,
  testSweptSphereVsSphere,
  WorldSphere,
} from './PhysicsCollision';

export const PLAYER_BULLET_RADIUS = 0.09;
export const ENEMY_PROJECTILE_RADIUS = 0.32;
export const BOSS_PROJECTILE_RADIUS = 0.44;

export interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  life: number;
  damage: number;
  fromPlayer: boolean;
  isBossProjectile: boolean;
  destroyed: boolean;
}

export interface Targetable {
  getHitSphere(): SphereCollider;
  getCollider(): CompoundCollider;
  getPrevPosition(): THREE.Vector3;
  takeDamage(amount: number): boolean;
  getPosition(): THREE.Vector3;
}

export class CombatSystem {
  public readonly projectiles: Projectile[] = [];
  private fireCooldown = 0;
  private dryFireCooldown = 0;

  private readonly playerBulletGeo = new THREE.BoxGeometry(0.12, 0.12, 1.85);
  private readonly playerBulletMat = new THREE.MeshBasicMaterial({
    color: 0x48f5ff,
  });
  private readonly enemyBulletGeo = new THREE.SphereGeometry(
    ENEMY_PROJECTILE_RADIUS,
    10,
    10
  );
  private readonly enemyBulletMat = new THREE.MeshBasicMaterial({
    color: 0xff3355,
  });
  private readonly bossBulletGeo = new THREE.SphereGeometry(
    BOSS_PROJECTILE_RADIUS,
    12,
    12
  );
  private readonly bossBulletMat = new THREE.MeshBasicMaterial({
    color: 0xff7722,
  });

  private readonly _muzzleLeft = new THREE.Vector3();
  private readonly _muzzleRight = new THREE.Vector3();
  private readonly _forwardDir = new THREE.Vector3();
  private readonly _hit = createEmptyHit();
  private readonly _deltaTarget = new THREE.Vector3();
  private readonly _relP0 = new THREE.Vector3();
  private readonly _contactPt = new THREE.Vector3();
  private readonly _epSphere: WorldSphere = {
    kind: 'sphere',
    center: new THREE.Vector3(),
    radius: ENEMY_PROJECTILE_RADIUS,
  };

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
    damage: number,
    isBossProjectile = false
  ): void {
    const dir = new THREE.Vector3().subVectors(targetPos, origin).normalize();
    const mesh = new THREE.Mesh(
      isBossProjectile ? this.bossBulletGeo : this.enemyBulletGeo,
      isBossProjectile ? this.bossBulletMat : this.enemyBulletMat
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: dir.multiplyScalar(speed),
      radius: isBossProjectile ? BOSS_PROJECTILE_RADIUS : ENEMY_PROJECTILE_RADIUS,
      life: 3.4,
      damage,
      fromPlayer: false,
      isBossProjectile,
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
    onPlayerHit: (damage: number) => void,
    onDebugContact?: (point: THREE.Vector3) => void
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

    const playerCollider = state.shieldActive
      ? car.getShieldCollider()
      : car.getCompoundCollider();
    const carDelta = this._deltaTarget.subVectors(
      car.group.position,
      car.getPrevPosition()
    );
    const carDeltaX = carDelta.x;
    const carDeltaY = carDelta.y;
    const carDeltaZ = carDelta.z;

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

    // Two-pass continuous relative-motion swept-sphere collision checks:
    // Pass 1: Player bullets ALWAYS intercept enemy/boss projectiles FIRST
    //         (prevents older-index enemy bullets hitting the car on the same frame they are shot down!)
    //         and then test enemy/threat compound colliders.
    for (const p of this.projectiles) {
      if (p.destroyed || !p.fromPlayer) continue;

      // Enemy & boss projectile interception with exact relative displacement
      for (const ep of this.projectiles) {
        if (ep.destroyed || ep.fromPlayer) continue;
        this._relP0.set(
          p.prevPos.x + (ep.pos.x - ep.prevPos.x),
          p.prevPos.y + (ep.pos.y - ep.prevPos.y),
          p.prevPos.z + (ep.pos.z - ep.prevPos.z)
        );
        this._epSphere.center.copy(ep.pos);
        this._epSphere.radius = ep.radius;
        if (
          testSweptSphereVsSphere(
            this._relP0,
            p.pos,
            p.radius,
            this._epSphere,
            this._hit
          )
        ) {
          this._contactPt.set(
            this._hit.point.x - (ep.pos.x - ep.prevPos.x) * (1 - this._hit.t),
            this._hit.point.y - (ep.pos.y - ep.prevPos.y) * (1 - this._hit.t),
            this._hit.point.z - (ep.pos.z - ep.prevPos.z) * (1 - this._hit.t)
          );
          ep.destroyed = true;
          p.destroyed = true;
          onDebugContact?.(this._contactPt);
          this.vfx.spawnBulletImpact(this._contactPt, ep.isBossProjectile);
          if (ep.isBossProjectile) {
            this.vfx.spawnSparks(this._contactPt, 10);
          }
          this.audio.playImpact();
          state.addScore(ep.isBossProjectile ? 40 : 25);
          break;
        }
      }
      if (p.destroyed) continue;

      // Airborne enemies & threats (compound narrow-phase)
      for (const t of targets) {
        const tCol = t.getCollider();
        if (!tCol.enabled) continue;
        const tPos = t.getPosition();
        const tPrev = t.getPrevPosition();
        const dtx = tPos.x - tPrev.x;
        const dty = tPos.y - tPrev.y;
        const dtz = tPos.z - tPrev.z;
        this._relP0.set(p.prevPos.x + dtx, p.prevPos.y + dty, p.prevPos.z + dtz);
        if (
          testSweptSphereVsCompound(
            this._relP0,
            p.pos,
            p.radius,
            tCol,
            this._hit
          )
        ) {
          this._contactPt.set(
            this._hit.point.x - dtx * (1 - this._hit.t),
            this._hit.point.y - dty * (1 - this._hit.t),
            this._hit.point.z - dtz * (1 - this._hit.t)
          );
          onDebugContact?.(this._contactPt);
          this.vfx.spawnBulletImpact(this._contactPt, true);
          this.audio.playImpact();
          t.takeDamage(p.damage);
          p.destroyed = true;
          break;
        }
      }
    }

    // Pass 2: Surviving enemy/boss projectiles vs player 6-part hypercar compound collider (or shield dome)
    for (const p of this.projectiles) {
      if (p.destroyed || p.fromPlayer) continue;
      this._relP0.set(
        p.prevPos.x + carDeltaX,
        p.prevPos.y + carDeltaY,
        p.prevPos.z + carDeltaZ
      );
      if (
        testSweptSphereVsCompound(
          this._relP0,
          p.pos,
          p.radius,
          playerCollider,
          this._hit
        )
      ) {
        this._contactPt.set(
          this._hit.point.x - carDeltaX * (1 - this._hit.t),
          this._hit.point.y - carDeltaY * (1 - this._hit.t),
          this._hit.point.z - carDeltaZ * (1 - this._hit.t)
        );
        onDebugContact?.(this._contactPt);
        this.vfx.spawnBulletImpact(this._contactPt, false);
        onPlayerHit(p.damage);
        p.destroyed = true;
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
        radius: PLAYER_BULLET_RADIUS,
        life: 1.35,
        damage: 12,
        fromPlayer: true,
        isBossProjectile: false,
        destroyed: false,
      });
    }
  }
}
