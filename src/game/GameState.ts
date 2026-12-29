import { ControlMode, PlatformType } from './input/PlatformDetector';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';

export interface ControlBindings {
  steerLeft: string[];
  steerRight: string[];
  accelerate: string[];
  driftBrake: string[];
  fire: string[];
  nitro: string[];
  shield: string[];
  pause: string[];
}

export const DEFAULT_CONTROLS: ControlBindings = {
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  accelerate: ['KeyW', 'ArrowUp'],
  driftBrake: ['KeyS', 'ArrowDown'],
  fire: ['Space'],
  nitro: ['ShiftLeft', 'ShiftRight'],
  shield: ['KeyE'],
  pause: ['Escape'],
};

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  engineVolume: number;
  musicVolume?: number;
  muted: boolean;
}

export interface EnemyHudMarker {
  id: number;
  type: 'combat' | 'surveillance' | 'attack' | 'helicopter' | 'threat';
  screenX: number;
  screenY: number;
  inFront: boolean;
  hpRatio: number;
  distance: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  platform: PlatformType;
  controlMode: ControlMode;
  speedKmh: number;
  health: number;
  maxHealth: number;
  ammo: number;
  maxAmmo: number;
  nitro: number;
  maxNitro: number;
  nitroActive: boolean;
  drifting: boolean;
  shieldEnergy: number;
  shieldActive: boolean;
  shieldTimer: number;
  shieldCooldown: number;
  score: number;
  highScore: number;
  distanceMeters: number;
  wave: number;
  enemiesDestroyed: number;
  incomingThreats: number;
  enemyMarkers: EnemyHudMarker[];
  bannerText: string | null;
  damageFlash: number;
}

export class GameState {
  public phase: GamePhase = 'menu';
  public health = 100;
  public maxHealth = 100;
  public ammo = 80;
  public maxAmmo = 80;

  public nitro = 45;
  public maxNitro = 100;
  public nitroActive = false;

  public shieldEnergy = 100;
  public shieldActive = false;
  public shieldTimer = 0;
  public shieldDuration = 4.5;
  public shieldCooldown = 0;
  public shieldCooldownDuration = 8.0;

  public score = 0;
  public highScore = 0;
  public distanceMeters = 0;
  public wave = 1;
  public enemiesDestroyed = 0;
  public damageFlash = 0;

  public bannerText: string | null = null;
  private bannerTimer = 0;

  constructor() {
    try {
      const saved = localStorage.getItem('velocity_strike_highscore');
      if (saved) this.highScore = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      // Ignore storage restrictions
    }
  }

  public resetRun(): void {
    this.health = this.maxHealth;
    this.ammo = this.maxAmmo;
    this.nitro = 45;
    this.nitroActive = false;
    this.shieldEnergy = 100;
    this.shieldActive = false;
    this.shieldTimer = 0;
    this.shieldCooldown = 0;
    this.score = 0;
    this.distanceMeters = 0;
    this.wave = 1;
    this.enemiesDestroyed = 0;
    this.damageFlash = 0;
    this.showBanner('WAVE 1 — ENGAGE', 2.4);
  }

  public showBanner(text: string, duration = 2.2): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  public updateTimers(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
      }
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 3.2);
    }
  }

  public addScore(points: number): void {
    this.score += Math.round(points);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem('velocity_strike_highscore', String(this.highScore));
      } catch {
        // Ignore storage errors
      }
    }
  }
}
