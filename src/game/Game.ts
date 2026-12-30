import * as THREE from 'three';
import { AirborneThreatManager } from './AirborneThreatManager';
import { AdManager } from './ads/AdManager';
import { AssetManager } from './AssetManager';
import { AudioManager } from './AudioManager';
import { CameraController } from './CameraController';
import { CollisionDebugRenderer } from './CollisionDebugRenderer';
import { CombatSystem, Targetable } from './CombatSystem';
import { EnemyManager } from './EnemyManager';
import {
  AudioSettings,
  ControlBindings,
  DEFAULT_CONTROLS,
  GameState,
} from './GameState';
import { InputManager } from './input/InputManager';
import { MobileFullscreenManager } from './input/MobileFullscreenManager';
import { ActiveObstacle, ObstacleManager } from './ObstacleManager';
import {
  createEmptyHit,
  testCompoundVsCompound,
} from './PhysicsCollision';
import { PickupManager } from './PickupManager';
import { PlayerCar } from './PlayerCar';
import { SceneManager } from './SceneManager';
import { UIManager } from './UIManager';
import { VehicleController } from './VehicleController';
import { VFXManager } from './VFXManager';
import { WorldEnvironment } from './WorldEnvironment';

export class Game {
  private readonly state = new GameState();
  private controls: ControlBindings = { ...DEFAULT_CONTROLS };

  private readonly sceneMgr: SceneManager;
  private readonly assets = new AssetManager();
  private readonly audio = new AudioManager();
  private readonly vfx: VFXManager;
  private readonly world: WorldEnvironment;
  private readonly car = new PlayerCar();
  private readonly inputMgr: InputManager;
  private readonly fullscreenMgr: MobileFullscreenManager;
  private readonly vehicle = new VehicleController();
  private readonly cameraCtrl = new CameraController();
  private readonly combat: CombatSystem;
  private readonly enemies: EnemyManager;
  private readonly threats: AirborneThreatManager;
  private readonly obstacles: ObstacleManager;
  private readonly pickups: PickupManager;
  private readonly collisionDebug: CollisionDebugRenderer;
  private readonly ads: AdManager;
  private readonly ui: UIManager;

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private skidCooldown = 0;
  private adPaused = false;
  private revivedThisRun = false;
  private readonly _tmpV1 = new THREE.Vector3();
  private readonly _tmpV2 = new THREE.Vector3();
  private readonly _forwardDir = new THREE.Vector3();
  private readonly _nearbyObstacles: ActiveObstacle[] = [];
  private readonly _collisionHit = createEmptyHit();
  private readonly _onDebugContact = (pt: THREE.Vector3): void => {
    this.collisionDebug.recordContact(pt);
  };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.sceneMgr = new SceneManager(canvas);
    this.vfx = new VFXManager(this.sceneMgr.scene);
    this.world = new WorldEnvironment(this.sceneMgr.scene);
    this.inputMgr = new InputManager(this.controls);
    this.combat = new CombatSystem(this.sceneMgr.scene, this.vfx, this.audio);
    this.enemies = new EnemyManager(this.sceneMgr.scene, this.vfx, this.audio);
    this.threats = new AirborneThreatManager(
      this.sceneMgr.scene,
      this.vfx,
      this.audio
    );
    this.obstacles = new ObstacleManager(this.sceneMgr.scene);
    this.pickups = new PickupManager(this.sceneMgr.scene, this.vfx, this.audio);
    this.collisionDebug = new CollisionDebugRenderer(this.sceneMgr.scene);
    this.ads = new AdManager({
      onAdStart: () => {
        this.adPaused = true;
        this.inputMgr.setPlaying(false);
        this.audio.setAdMuted(true);
        this.audio.updateDrivingAudio(false, 0, false, false);
      },
      onAdEnd: () => {
        this.adPaused = false;
        this.audio.setAdMuted(false);
        this.lastTime = performance.now();
        if (this.state.phase === 'playing') {
          this.inputMgr.setPlaying(true);
        }
      },
    });

    if (this.inputMgr.controlMode === 'mobile') {
      this.sceneMgr.setQuality(this.inputMgr.mobileSettings.mobileQuality);
      this.world.godRaysEnabled =
        this.inputMgr.mobileSettings.mobileQuality !== 'low';
    }

    this.ui = new UIManager(
      uiRoot,
      this.audio.settings,
      this.inputMgr.mobileSettings,
      this.inputMgr.controlMode,
      this.inputMgr.platformInfo.platform,
      {
        onStart: () => this.startGame(),
        onResume: () => this.resumeGame(),
        onPause: () => this.pauseGame(),
        onRestart: () => {
          void this.restartWithAd();
        },
        onRewardedRevive: () => {
          void this.reviveWithRewardedAd();
        },
        onMainMenu: () => this.returnToMenu(),
        onControlsChange: (c) => {
          this.controls = c;
          this.inputMgr.desktop.setControls(c);
        },
        onAudioChange: (s: AudioSettings) => {
          this.audio.settings = s;
          this.audio.applyVolumes();
        },
        onQualityChange: (q) => {
          this.sceneMgr.setQuality(q);
          this.world.godRaysEnabled = q !== 'low';
        },
        onSkyChange: (sky) => {
          this.sceneMgr.applySkyPreset(sky);
        },
        onControlModeChange: (mode) => {
          this.inputMgr.setControlMode(mode);
          if (mode === 'mobile') {
            this.sceneMgr.setQuality(this.inputMgr.mobileSettings.mobileQuality);
            this.world.godRaysEnabled =
              this.inputMgr.mobileSettings.mobileQuality !== 'low';
          }
        },
        onMobileSettingsChange: (s) => {
          this.inputMgr.updateMobileSettings(s);
        },
        onCalibrateGyro: () => {
          void this.inputMgr.mobile.enableSensors().then(() => {
            const neutral = this.inputMgr.mobile.calibrateGyro();
            this.inputMgr.updateMobileSettings({
              ...this.inputMgr.mobileSettings,
              gyroNeutralDeg: neutral,
            });
          });
        },
        onRequestFullscreen: () => {
          this.fullscreenMgr.requestFullscreenAndLock();
        },
        onToggleFullscreen: () => {
          const snap = this.fullscreenMgr.getSnapshot();
          if (snap.isFullscreen) {
            void this.fullscreenMgr.exitFullscreen();
          } else {
            this.fullscreenMgr.requestFullscreenAndLock();
          }
        },
        onDismissRotatePrompt: () => {
          this.fullscreenMgr.dismissPortraitPromptForNow();
        },
        onUiClick: () => {
          this.audio.unlock();
          this.audio.playUiClick();
        },
      }
    );

    this.fullscreenMgr = new MobileFullscreenManager(
      document.documentElement,
      this.inputMgr.platformInfo.isMobileOS,
      () => this.sceneMgr.onResize(),
      (snap) => this.ui.updateFullscreenState(snap)
    );
    this.fullscreenMgr.emit();

    this.inputMgr.mobile.attachTouchOverlay(this.ui.touchZonesEl);
    window.addEventListener('keydown', this.onGlobalKeyDown);
  }

  public async init(): Promise<void> {
    void this.ads.init().then(() => {
      this.syncReviveButton();
    });
    await this.assets.loadManifest();
    this.vfx.setSmokeTexture(this.assets.textures.smokeSpriteMap);
    this.vfx.setSkidTexture(this.assets.textures.skidMarkMap);
    this.world.init(this.assets);
    this.sceneMgr.setMistListener((hex) => this.world.setMistColor(hex));
    await this.car.init(this.assets);
    this.sceneMgr.scene.add(this.car.group);
    await Promise.all([
      this.enemies.init(this.assets),
      this.obstacles.init(this.assets),
      this.pickups.init(this.assets),
    ]);

    this.cameraCtrl.reset(this.car.group.position);
    this.lastTime = performance.now();
    (window as unknown as { __vsGame?: Game }).__vsGame = this;
    this.loop(this.lastTime);
  }

  public setCollisionDebug(enabled: boolean): void {
    this.collisionDebug.setEnabled(enabled);
  }

  public isCollisionDebugEnabled(): boolean {
    return this.collisionDebug.enabled;
  }

  public getQATelemetry() {
    return {
      phase: this.state.phase,
      platform: this.inputMgr.platformInfo.platform,
      controlMode: this.inputMgr.controlMode,
      s: this.vehicle.s,
      lateral: this.vehicle.lateral,
      roadYaw: this.vehicle.roadYaw,
      curvature: this.world.roadPath.sampleAt(this.vehicle.s).curvature,
      speedKmh: Math.round(this.vehicle.forwardSpeed * 3.6),
      health: this.state.health,
      ammo: this.state.ammo,
      nitro: this.state.nitro,
      nitroActive: this.state.nitroActive,
      drifting: this.vehicle.drifting,
      shieldActive: this.state.shieldActive,
      shieldTimer: this.state.shieldTimer,
      shieldCooldown: this.state.shieldCooldown,
      score: this.state.score,
      distance: this.state.distanceMeters,
      wave: this.state.wave,
      fullscreen: this.fullscreenMgr.getSnapshot(),
    };
  }

  public getAdStatus() {
    return {
      ...this.ads.getStatus(),
      adPaused: this.adPaused,
      revivedThisRun: this.revivedThisRun,
    };
  }

  private syncReviveButton(): void {
    this.ui.setReviveAvailable(this.ads.supportsRewarded && !this.revivedThisRun);
  }

  private async restartWithAd(): Promise<void> {
    if (this.adPaused) return;
    await this.ads.showInterstitial();
    this.startGame();
  }

  private async reviveWithRewardedAd(): Promise<void> {
    if (this.adPaused || this.state.phase !== 'gameover' || this.revivedThisRun) return;
    const rewarded = await this.ads.showRewarded();
    if (!rewarded) return;
    this.revivedThisRun = true;
    this.state.health = Math.round(this.state.maxHealth * 0.6);
    this.state.ammo = this.state.maxAmmo;
    this.state.shieldActive = true;
    this.state.shieldTimer = this.state.shieldDuration;
    this.state.shieldEnergy = 100;
    this.state.phase = 'playing';
    this.combat.reset();
    this.threats.reset();
    this.audio.resumeBgMusic();
    this.inputMgr.setPlaying(true);
    this.lastTime = performance.now();
    this.syncReviveButton();
    this.ads.gameplayStart();
  }

  private startGame(): void {
    this.audio.unlock();
    this.audio.startBgMusic(true);
    if (this.inputMgr.controlMode === 'mobile') {
      void this.inputMgr.mobile.enableSensors();
    }
    this.revivedThisRun = false;
    this.syncReviveButton();
    this.state.resetRun();
    this.state.phase = 'playing';
    this.inputMgr.setPlaying(true);
    this.ads.gameplayStart();
    this.world.reset();
    this.vehicle.reset(this.world.roadPath);
    this.car.group.position.copy(this.vehicle.position);
    this.car.group.rotation.y = this.vehicle.roadYaw;
    this.car.resetColliderHistory();
    this.combat.reset();
    this.enemies.reset();
    this.threats.reset();
    this.obstacles.reset();
    this.pickups.reset();
    this.vfx.clear();
    this.cameraCtrl.reset(this.car.group.position);
  }

  private pauseGame(): void {
    if (this.state.phase !== 'playing' || this.adPaused) return;
    this.state.phase = 'paused';
    this.inputMgr.setPlaying(false);
    this.ads.gameplayStop();
    this.audio.pauseBgMusic();
    this.audio.updateDrivingAudio(false, 0, false, false);
  }

  private resumeGame(): void {
    if (this.state.phase !== 'paused' || this.adPaused) return;
    this.audio.unlock();
    this.audio.resumeBgMusic();
    this.state.phase = 'playing';
    this.inputMgr.setPlaying(true);
    this.ads.gameplayStart();
    this.lastTime = performance.now();
  }

  private returnToMenu(): void {
    this.state.phase = 'menu';
    this.inputMgr.setPlaying(false);
    this.ads.gameplayStop();
    this.world.reset();
    this.vehicle.reset(this.world.roadPath);
    this.car.group.position.copy(this.vehicle.position);
    this.car.group.rotation.y = 0;
    this.car.resetColliderHistory();
    this.combat.reset();
    this.enemies.reset();
    this.threats.reset();
    this.obstacles.reset();
    this.pickups.reset();
    this.vfx.clear();
    this.audio.stopBgMusic();
    this.audio.updateDrivingAudio(false, 0, false, false);
  }

  private onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (this.adPaused) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (e.code === 'F3' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault();
      this.collisionDebug.setEnabled(!this.collisionDebug.enabled);
      return;
    }
    if (this.controls.pause.includes(e.code)) {
      if (this.state.phase === 'playing') this.pauseGame();
      else if (this.state.phase === 'paused') this.resumeGame();
    }
  };

  private tryActivateShield(): void {
    if (this.state.shieldActive || this.state.shieldCooldown > 0) return;
    this.state.shieldActive = true;
    this.state.shieldTimer = this.state.shieldDuration;
    this.state.shieldEnergy = 100;
    this.audio.playShieldActivate();
    this.car.getWorldForward(this._forwardDir);
    const totalYaw =
      this.car.group.rotation.y +
      (this.car.rig ? this.car.rig.root.rotation.y : 0);
    this.vfx.spawnShieldShockwave(this.car.group.position, totalYaw);
    this.enemies.applyForwardShockwave(
      this.car.group.position,
      this._forwardDir,
      this.state
    );
    this.threats.applyForwardShockwave(
      this.car.group.position,
      this._forwardDir,
      this.state
    );
  }

  private applyDamageToPlayer(amount: number): void {
    if (this.state.phase !== 'playing') return;
    if (this.state.shieldActive) {
      this.vfx.spawnSparks(
        this.car.group.position.clone().add(new THREE.Vector3(0, 0.9, 0)),
        8
      );
      return;
    }

    this.state.health = Math.max(0, this.state.health - amount);
    this.state.damageFlash = 1.0;
    this.cameraCtrl.addShake(0.65);

    if (this.state.health <= 0) {
      this.state.phase = 'gameover';
      this.inputMgr.setPlaying(false);
      this.ads.gameplayStop();
      this.syncReviveButton();
      this.vfx.spawnExplosion(this.car.group.position, true);
      this.audio.playExplosion(true);
      this.audio.playGameOver();
      this.audio.stopBgMusic();
      this.audio.updateDrivingAudio(false, 0, false, false);
    }
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.adPaused) {
      this.lastTime = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state.phase === 'playing') {
      this.elapsed += dt;
      this.stepGameplay(dt);
    } else if (this.state.phase === 'menu') {
      this.elapsed += dt;
      const angle = -0.78 + Math.sin(this.elapsed * 0.35) * 0.25;
      this.sceneMgr.camera.position.set(
        Math.sin(angle) * 6.0,
        1.75,
        -Math.cos(angle) * 6.0
      );
      this.sceneMgr.camera.lookAt(0, 0.62, 0.1);
      this.car.updateVisuals(dt, 0, -0.18, 0, 0, 0, false, false, this.elapsed);
      this.sceneMgr.updateCinematicFX(this.elapsed, 0, false, this.car.group);
    }

    this.sceneMgr.render();
    this.pushHud();
    if (this.state.phase === 'menu') {
      const gs = this.inputMgr.mobile.gyro.getStatus();
      if (gs === 'active') {
        this.ui.setGyroStatus('ACTIVE', '#00e676');
      } else if (gs === 'denied') {
        this.ui.setGyroStatus('PERMISSION DENIED', '#ff3355');
      } else if (gs === 'insecure_context') {
        this.ui.setGyroStatus('NEEDS HTTPS ON LAN', '#ffb800');
      } else {
        this.ui.setGyroStatus('WAITING / TAP LAUNCH', '#8ab4d8');
      }
    }
  };

  private stepGameplay(dt: number): void {
    this.state.updateTimers(dt);

    if (this.state.shieldActive) {
      this.state.shieldTimer -= dt;
      this.state.shieldEnergy = Math.max(
        0,
        (this.state.shieldTimer / this.state.shieldDuration) * 100
      );
      if (this.state.shieldTimer <= 0) {
        this.state.shieldActive = false;
        this.state.shieldCooldown = this.state.shieldCooldownDuration;
        this.audio.playShieldBreak();
      }
    } else if (this.state.shieldCooldown > 0) {
      this.state.shieldCooldown = Math.max(0, this.state.shieldCooldown - dt);
    }

    const input = this.inputMgr.sample(dt);

    if (input.nitroBurstRequested && this.state.nitro > 1.5) {
      this.vehicle.triggerNitroBurst(2.6);
    }
    if (input.shieldRequested) {
      // On mobile, shield ONLY activates alongside nitro (no nitro => no shield)
      if (!input.requireNitroForShield || this.state.nitro > 1.5) {
        this.tryActivateShield();
      }
    }

    const telemetry = this.vehicle.update(
      dt,
      this.state,
      this.world.roadPath,
      input,
      () => this.audio.playNitroActivate()
    );

    this.car.recordPrevPosition();
    this.car.group.position.copy(this.vehicle.position);
    this.car.group.rotation.y = telemetry.roadYaw;
    this.car.updateVisuals(
      dt,
      telemetry.forwardSpeed,
      telemetry.steerAngle,
      telemetry.driftAngle,
      telemetry.lateralAccel,
      telemetry.longAccel,
      this.state.shieldActive,
      telemetry.nitroActive,
      this.elapsed
    );
    this.car.syncColliders();

    this.world.update(telemetry.s);
    this.world.setMistTime(this.elapsed);
    this.car.getWorldForward(this._forwardDir);
    this.sceneMgr.updateSunTarget(
      this.vehicle.position,
      this._forwardDir,
      this.world.isInsideTunnelAt(telemetry.s)
    );
    this.cameraCtrl.update(
      dt,
      this.sceneMgr.camera,
      this.vehicle.position,
      telemetry
    );

    const speedNorm = THREE.MathUtils.clamp(
      (telemetry.forwardSpeed - 25) / 60,
      0,
      1
    );
    this.audio.updateDrivingAudio(
      true,
      speedNorm,
      telemetry.drifting,
      telemetry.nitroActive
    );

    this.sceneMgr.updateCinematicFX(
      this.elapsed,
      speedNorm,
      telemetry.nitroActive,
      this.car.group
    );

    if (telemetry.nitroActive) {
      this.car.getExhaustWorldPosition(true, this._tmpV1);
      this.car.getExhaustWorldPosition(false, this._tmpV2);
      this.vfx.spawnNitroFlame(this._tmpV1, telemetry.forwardSpeed);
      this.vfx.spawnNitroFlame(this._tmpV2, telemetry.forwardSpeed);
    }

    if (telemetry.drifting) {
      this.skidCooldown -= dt;
      if (this.skidCooldown <= 0) {
        this.skidCooldown = 0.03;
        const totalYaw = telemetry.roadYaw + telemetry.driftAngle;
        const cosY = Math.cos(totalYaw);
        const sinY = Math.sin(totalYaw);
        const rearZ = 1.38;
        const trackX = 1.0;

        const leftRear = new THREE.Vector3(
          this.vehicle.position.x + (-trackX * cosY + rearZ * sinY),
          0.06,
          this.vehicle.position.z + (trackX * sinY + rearZ * cosY)
        );
        const rightRear = new THREE.Vector3(
          this.vehicle.position.x + (trackX * cosY + rearZ * sinY),
          0.06,
          this.vehicle.position.z + (-trackX * sinY + rearZ * cosY)
        );

        this.vfx.spawnSkidMark(leftRear, totalYaw);
        this.vfx.spawnSkidMark(rightRear, totalYaw);
        this.vfx.spawnTireSmoke(leftRear);
        this.vfx.spawnTireSmoke(rightRear);
      }
    }

    this.obstacles.update(
      telemetry.s,
      this.state.wave,
      this.world.roadPath,
      this.elapsed
    );
    const carCollider = this.car.getCompoundCollider();
    this.pickups.update(
      dt,
      this.elapsed,
      telemetry.s,
      carCollider,
      this.car.getPrevPosition(),
      this.vehicle.position,
      this.state,
      this.world.roadPath,
      this._onDebugContact
    );

    const prevEnemies = this.enemies.enemies.filter((e) => !e.destroyed).length;
    const hadHeli = this.enemies.enemies.some((e) => !e.destroyed && e.type === 'helicopter');
    this.enemies.update(
      dt,
      this.elapsed,
      this.state,
      telemetry.s,
      telemetry.lateral,
      this.vehicle.position,
      telemetry.forwardSpeed,
      this.world.roadPath,
      this.combat
    );
    const afterEnemies = this.enemies.enemies.filter((e) => !e.destroyed).length;
    const hasHeli = this.enemies.enemies.some((e) => !e.destroyed && e.type === 'helicopter');
    if (hadHeli && !hasHeli) {
      this.ads.happyTime();
    }
    if (afterEnemies < prevEnemies) {
      const killed = prevEnemies - afterEnemies;
      this.state.enemiesDestroyed += killed;
      this.state.addScore(killed * 220);
    }

    const combatPlayerCollider = this.state.shieldActive
      ? this.car.getShieldCollider()
      : carCollider;
    this.threats.update(
      dt,
      this.state,
      telemetry.s,
      this.vehicle.position,
      this.car.getPrevPosition(),
      combatPlayerCollider,
      this.world.roadPath,
      (dmg) => this.applyDamageToPlayer(dmg),
      this._onDebugContact
    );

    const targets: Targetable[] = [
      ...this.enemies.getTargets(),
      ...this.threats.getTargets(),
    ];
    this.combat.update(
      dt,
      this.state,
      this.car,
      telemetry.forwardSpeed,
      input.fireHeld,
      targets,
      (dmg) => this.applyDamageToPlayer(dmg),
      this._onDebugContact
    );

    // Stage A broad-phase query via XZ SpatialHashGrid -> Stage B exact compound narrow-phase
    this.obstacles.queryNearby(
      carCollider.broadCenter,
      carCollider.broadRadius,
      this._nearbyObstacles
    );
    for (let i = 0; i < this._nearbyObstacles.length; i++) {
      const obs = this._nearbyObstacles[i];
      if (obs.destroyed || !obs.collider.enabled) continue;
      if (
        testCompoundVsCompound(carCollider, obs.collider, this._collisionHit)
      ) {
        obs.destroyed = true;
        obs.collider.enabled = false;
        this._onDebugContact(this._collisionHit.point);
        this.vfx.spawnSparks(this._collisionHit.point, 14);
        this.audio.playCollision();
        this.vehicle.applyImpactImpulse(
          this._collisionHit.normal.x,
          this._collisionHit.normal.z,
          telemetry.roadSample,
          0.62
        );
        this.applyDamageToPlayer(obs.damage);
      }
    }

    this.renderCollisionDebug(dt);
    this.vfx.update(dt);
  }

  private renderCollisionDebug(dt: number): void {
    if (!this.collisionDebug.enabled) return;
    this.collisionDebug.beginFrame(dt);
    this.collisionDebug.drawCompound(this.car.getCompoundCollider(), 'player');
    if (this.state.shieldActive) {
      this.collisionDebug.drawCompound(this.car.getShieldCollider(), 'player');
    }
    for (const obs of this.obstacles.obstacles) {
      if (!obs.destroyed) this.collisionDebug.drawCompound(obs.collider, 'obstacle');
    }
    for (const pk of this.pickups.pickups) {
      if (!pk.collected) this.collisionDebug.drawCompound(pk.collider, 'pickup');
    }
    for (const en of this.enemies.enemies) {
      if (!en.destroyed) this.collisionDebug.drawCompound(en.collider, 'enemy');
    }
    for (const th of this.threats.threats) {
      if (!th.destroyed) this.collisionDebug.drawCompound(th.collider, 'threat');
    }
    for (const pr of this.combat.projectiles) {
      if (!pr.destroyed) {
        this.collisionDebug.drawTrajectory(pr.prevPos, pr.pos, pr.radius);
      }
    }
    this.collisionDebug.endFrame();
  }

  private pushHud(): void {
    const speedKmh =
      this.state.phase === 'playing'
        ? Math.round(this.vehicle.forwardSpeed * 3.6)
        : 0;
    const markers =
      this.state.phase === 'playing'
        ? [
            ...this.enemies.getHudMarkers(
              this.sceneMgr.camera,
              this.vehicle.position
            ),
            ...this.threats.getHudMarkers(
              this.sceneMgr.camera,
              this.vehicle.position
            ),
          ]
        : [];

    this.ui.update({
      phase: this.state.phase,
      platform: this.inputMgr.platformInfo.platform,
      controlMode: this.inputMgr.controlMode,
      speedKmh,
      health: this.state.health,
      maxHealth: this.state.maxHealth,
      ammo: this.state.ammo,
      maxAmmo: this.state.maxAmmo,
      nitro: this.state.nitro,
      maxNitro: this.state.maxNitro,
      nitroActive: this.state.nitroActive,
      drifting: this.vehicle.drifting,
      shieldEnergy: this.state.shieldEnergy,
      shieldActive: this.state.shieldActive,
      shieldTimer: this.state.shieldTimer,
      shieldCooldown: this.state.shieldCooldown,
      score: this.state.score,
      highScore: this.state.highScore,
      distanceMeters: this.state.distanceMeters,
      wave: this.state.wave,
      enemiesDestroyed: this.state.enemiesDestroyed,
      incomingThreats: this.threats.activeCount,
      enemyMarkers: markers,
      bannerText: this.state.bannerText,
      damageFlash: this.state.damageFlash,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onGlobalKeyDown);
    this.inputMgr.dispose();
    this.fullscreenMgr.dispose();
    this.ui.dispose();
    this.assets.dispose();
    this.world.dispose();
    this.threats.dispose();
    this.collisionDebug.dispose();
    this.audio.stopBgMusic();
    this.sceneMgr.dispose();
  }
}
