import {
  AudioSettings,
  ControlBindings,
  DEFAULT_CONTROLS,
  HudSnapshot,
} from './GameState';
import { MobileFullscreenSnapshot } from './input/MobileFullscreenManager';
import { MobileNitroMode, MobileSettings } from './input/MobileSettings';
import { ControlMode, PlatformType } from './input/PlatformDetector';
import { GraphicsQuality, SkyPreset } from './SceneManager';

export interface UIActions {
  onStart: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onControlsChange: (controls: ControlBindings) => void;
  onAudioChange: (settings: AudioSettings) => void;
  onQualityChange: (quality: GraphicsQuality) => void;
  onSkyChange: (sky: SkyPreset) => void;
  onControlModeChange: (mode: ControlMode) => void;
  onMobileSettingsChange: (settings: MobileSettings) => void;
  onCalibrateGyro: () => void;
  onRequestFullscreen: () => void;
  onToggleFullscreen: () => void;
  onDismissRotatePrompt: () => void;
  onUiClick: () => void;
}

export class UIManager {
  private readonly root: HTMLElement;
  private controls: ControlBindings = { ...DEFAULT_CONTROLS };
  private audioSettings: AudioSettings;
  private mobileSettings: MobileSettings;
  private controlMode: ControlMode;
  private readonly platform: PlatformType;
  private listeningAction: keyof ControlBindings | null = null;

  // Cached DOM nodes
  private hudEl!: HTMLElement;
  private mobileHudEl!: HTMLElement;
  private mobileSpeedVal!: HTMLElement;
  private mobileHpBar!: HTMLElement;
  private mobileHpVal!: HTMLElement;
  private mobileAmmoBar!: HTMLElement;
  private mobileAmmoVal!: HTMLElement;
  public touchZonesEl!: HTMLElement;
  private menuEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private gameOverEl!: HTMLElement;

  private pcSettingsSection!: HTMLElement;
  private mobileSettingsSection!: HTMLElement;
  private tabPcBtn!: HTMLButtonElement;
  private tabMobileBtn!: HTMLButtonElement;

  private speedVal!: HTMLElement;
  private scoreVal!: HTMLElement;
  private distVal!: HTMLElement;
  private waveTitle!: HTMLElement;
  private waveKills!: HTMLElement;
  private healthBar!: HTMLElement;
  private healthText!: HTMLElement;
  private nitroBar!: HTMLElement;
  private nitroText!: HTMLElement;
  private shieldBar!: HTMLElement;
  private shieldText!: HTMLElement;
  private ammoVal!: HTMLElement;
  private ammoSub!: HTMLElement;
  private bannerEl!: HTMLElement;
  private markersEl!: HTMLElement;
  private nitroVignette!: HTMLElement;
  private shieldVignette!: HTMLElement;
  private damageFlash!: HTMLElement;

  private goScore!: HTMLElement;
  private goDist!: HTMLElement;
  private goKills!: HTMLElement;
  private goBest!: HTMLElement;
  private mobGyroStatusEl!: HTMLElement;
  private rotateOverlayEl!: HTMLElement;
  private enterFullscreenBtn!: HTMLButtonElement;
  private pauseFullscreenBtn!: HTMLButtonElement;
  private lastFsSnap: MobileFullscreenSnapshot | null = null;
  private lastPhase: HudSnapshot['phase'] = 'menu';

  constructor(
    container: HTMLElement,
    initialAudio: AudioSettings,
    initialMobile: MobileSettings,
    initialMode: ControlMode,
    platform: PlatformType,
    private readonly actions: UIActions
  ) {
    this.root = container;
    this.audioSettings = { ...initialAudio };
    this.mobileSettings = { ...initialMobile };
    this.controlMode = initialMode;
    this.platform = platform;
    this.buildDOM();
    window.addEventListener('keydown', this.handleRebindKey);
  }

  private buildDOM(): void {
    const platformLabel =
      this.platform === 'ios'
        ? 'iOS Mobile'
        : this.platform === 'android'
        ? 'Android Mobile'
        : this.platform === 'laptop'
        ? 'Laptop'
        : 'Desktop PC';

    this.root.innerHTML = `
      <div class="nitro-vignette" id="nitro-vignette"></div>
      <div class="shield-vignette" id="shield-vignette"></div>
      <div class="damage-flash" id="damage-flash"></div>
      <div class="enemy-indicators" id="enemy-indicators"></div>
      <div class="wave-banner" id="wave-banner"></div>

      <!-- Mobile-only unobtrusive Fullscreen recovery chip -->
      <button class="fs-chip hidden" id="btn-enter-fullscreen" type="button" aria-label="Enter Fullscreen">
        ⛶ Tap for Fullscreen
      </button>

      <!-- Mobile-only Portrait Rotation Prompt -->
      <div class="rotate-overlay hidden" id="rotate-overlay">
        <div class="rotate-card">
          <div class="rotate-icon-wrap" aria-hidden="true">
            <svg class="rotate-phone-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <rect x="20" y="8" width="24" height="44" rx="4" />
              <line x1="29" y1="45" x2="35" y2="45" />
            </svg>
          </div>
          <div class="rotate-title">ROTATE TO LANDSCAPE</div>
          <div class="rotate-sub">Turn your phone sideways for immersive fullscreen racing.</div>
          <button class="rotate-dismiss-btn" id="btn-rotate-dismiss" type="button">Continue in Portrait</button>
        </div>
      </div>

      <!-- Invisible Mobile Touch Zones Overlay -->
      <div class="mobile-touch-zones hidden" id="mobile-touch-zones"></div>

      <!-- Mobile Simplified HUD (Speed + minimal red HP & purple Ammo bars) -->
      <div class="mobile-hud hidden" id="mobile-hud">
        <button class="mobile-pause-btn" id="btn-mobile-pause" aria-label="Pause">II</button>
        <div class="mobile-vitals">
          <div class="mobile-bar-row">
            <div class="mobile-bar-track">
              <div class="mobile-bar-fill hp" id="mobile-hp-bar"></div>
            </div>
            <span class="mobile-bar-count hp" id="mobile-hp-val">100</span>
          </div>
          <div class="mobile-bar-row">
            <div class="mobile-bar-track">
              <div class="mobile-bar-fill ammo" id="mobile-ammo-bar"></div>
            </div>
            <span class="mobile-bar-count ammo" id="mobile-ammo-val">80</span>
          </div>
        </div>
        <div class="mobile-speed-box">
          <div class="mobile-speed-num" id="mobile-speed-val">0</div>
          <div class="mobile-speed-unit">KM/H</div>
        </div>
      </div>

      <!-- Desktop Full HUD -->
      <div id="hud" class="hidden">
        <div class="hud-top">
          <div class="hud-card hud-score-block">
            <div class="stat-item">
              <span class="stat-label">Score</span>
              <span class="stat-value accent" id="hud-score">0</span>
            </div>
            <div class="stat-item">
              <span class="stat-label">Distance</span>
              <span class="stat-value" id="hud-dist">0 m</span>
            </div>
          </div>

          <div class="hud-card wave-badge">
            <span class="wave-title" id="hud-wave">WAVE 1</span>
            <span class="wave-sub" id="hud-kills">0 DESTROYED</span>
          </div>
        </div>

        <div class="hud-bottom">
          <div class="hud-card hud-vitals">
            <div class="bar-row">
              <div class="bar-header"><span>Armor</span><span id="hud-hp-txt">100%</span></div>
              <div class="bar-track"><div class="bar-fill health" id="hud-hp-bar"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-header"><span>Nitro</span><span id="hud-nitro-txt">65%</span></div>
              <div class="bar-track"><div class="bar-fill nitro" id="hud-nitro-bar"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-header"><span>Shield [Space×2 / E]</span><span id="hud-shield-txt">READY</span></div>
              <div class="bar-track"><div class="bar-fill shield" id="hud-shield-bar"></div></div>
            </div>
          </div>

          <div class="hud-right-cluster">
            <div class="hud-card ammo-card">
              <div class="stat-label">Autocannons</div>
              <div class="ammo-count" id="hud-ammo">80 <span>/ 80</span></div>
              <div class="stat-label" id="hud-ammo-sub">READY</div>
            </div>
            <div class="hud-card speed-card">
              <div class="speed-value" id="hud-speed">0</div>
              <div class="speed-unit">KM/H</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Main Menu -->
      <div class="overlay-screen" id="screen-menu">
        <div class="menu-panel">
          <div class="game-logo">VELOCITY STRIKE</div>
          <div class="game-subtitle">Detected: ${platformLabel}</div>

          <div class="mode-tabs">
            <button class="mode-tab ${this.controlMode === 'desktop' ? 'active' : ''}" id="tab-pc">PC / Laptop Controls</button>
            <button class="mode-tab ${this.controlMode === 'mobile' ? 'active' : ''}" id="tab-mobile">Mobile Controls</button>
          </div>

          <div id="section-pc" class="${this.controlMode === 'desktop' ? '' : 'hidden'}">
            <div class="controls-grid" id="controls-list"></div>
            <div class="audio-row">
              <span>Desktop Graphics Quality</span>
              <select id="gfx-quality" class="key-cap" style="padding: 6px 12px;">
                <option value="high" selected>High (AAA)</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div id="section-mobile" class="${this.controlMode === 'mobile' ? '' : 'hidden'}">
            <div class="audio-row">
              <span>Gyroscope Steering</span>
              <input type="checkbox" id="mob-gyro-enabled" ${this.mobileSettings.gyroEnabled ? 'checked' : ''} />
            </div>
            <div class="audio-row">
              <span>Sensor Status</span>
              <span id="mob-gyro-status" style="font-size:12px;color:#00e5ff;">Checking...</span>
            </div>
            <div class="audio-row">
              <span>Gyro Sensitivity (<span id="mob-gyro-sens-v">${this.mobileSettings.gyroSensitivity.toFixed(2)}</span>)</span>
              <input type="range" id="mob-gyro-sens" min="0.4" max="2.5" step="0.05" value="${this.mobileSettings.gyroSensitivity}" />
            </div>
            <div class="audio-row">
              <span>Neutral Tilt Calibration</span>
              <button class="key-cap" id="btn-calibrate-gyro">Calibrate Neutral</button>
            </div>
            <div class="audio-row">
              <span>Steering Dead Zone (<span id="mob-deadzone-v">${this.mobileSettings.steeringDeadZone.toFixed(2)}</span>)</span>
              <input type="range" id="mob-deadzone" min="0.01" max="0.25" step="0.01" value="${this.mobileSettings.steeringDeadZone}" />
            </div>
            <div class="audio-row">
              <span>Invert Steering</span>
              <input type="checkbox" id="mob-invert" ${this.mobileSettings.invertSteering ? 'checked' : ''} />
            </div>
            <div class="audio-row">
              <span>Touch Sensitivity (<span id="mob-touch-sens-v">${this.mobileSettings.touchSensitivity.toFixed(2)}</span>)</span>
              <input type="range" id="mob-touch-sens" min="0.5" max="2.0" step="0.05" value="${this.mobileSettings.touchSensitivity}" />
            </div>
            <div class="audio-row">
              <span>Nitro + Shield Mode (Left Half)</span>
              <select id="mob-nitro-mode" class="key-cap" style="padding: 6px 12px;">
                <option value="tap" ${this.mobileSettings.nitroMode === 'tap' ? 'selected' : ''}>Tap</option>
                <option value="hold" ${this.mobileSettings.nitroMode === 'hold' ? 'selected' : ''}>Hold</option>
                <option value="double-tap" ${this.mobileSettings.nitroMode === 'double-tap' ? 'selected' : ''}>Double-Tap</option>
              </select>
            </div>
            <div class="audio-row">
              <span>Zone Split: Left <span id="mob-split-v">${this.mobileSettings.leftZonePercent}% / ${100 - this.mobileSettings.leftZonePercent}%</span> Right</span>
              <input type="range" id="mob-zone-split" min="30" max="70" step="5" value="${this.mobileSettings.leftZonePercent}" />
            </div>
            <div class="audio-row">
              <span>Touch Vibration</span>
              <input type="checkbox" id="mob-vibration" ${this.mobileSettings.vibrationEnabled ? 'checked' : ''} />
            </div>
            <div class="audio-row">
              <span>Mobile Graphics Quality</span>
              <select id="mob-quality" class="key-cap" style="padding: 6px 12px;">
                <option value="high" ${this.mobileSettings.mobileQuality === 'high' ? 'selected' : ''}>High</option>
                <option value="medium" ${this.mobileSettings.mobileQuality === 'medium' ? 'selected' : ''}>Medium</option>
                <option value="low" ${this.mobileSettings.mobileQuality === 'low' ? 'selected' : ''}>Low</option>
              </select>
            </div>
          </div>

          <div class="audio-row">
            <span>Environment Sky</span>
            <select id="gfx-sky" class="key-cap" style="padding: 6px 12px;">
              <option value="sunset" selected>Golden Sunset</option>
              <option value="daylight">Clear Daylight</option>
              <option value="overcast">Dramatic Overcast</option>
              <option value="night">Night Neon</option>
            </select>
          </div>
          <div class="audio-row">
            <span>Master Volume</span>
            <input type="range" id="vol-master" min="0" max="1" step="0.05" value="${this.audioSettings.masterVolume}" />
          </div>
          <div class="audio-row">
            <span>SFX Volume</span>
            <input type="range" id="vol-sfx" min="0" max="1" step="0.05" value="${this.audioSettings.sfxVolume}" />
          </div>
          <div class="audio-row">
            <span>Engine Volume</span>
            <input type="range" id="vol-engine" min="0" max="1" step="0.05" value="${this.audioSettings.engineVolume}" />
          </div>

          <div class="btn-row">
            <button class="btn btn-primary" id="btn-start">Launch Mission</button>
            <button class="btn" id="btn-mute">${this.audioSettings.muted ? 'Unmute Audio' : 'Mute Audio'}</button>
          </div>
        </div>
      </div>

      <!-- Pause Screen -->
      <div class="overlay-screen hidden" id="screen-pause">
        <div class="menu-panel">
          <div class="game-logo" style="font-size: 34px;">PAUSED</div>
          <div class="game-subtitle">Mission Suspended</div>
          <div class="btn-row">
            <button class="btn btn-primary" id="btn-resume">Resume</button>
            <button class="btn hidden" id="btn-pause-fullscreen" type="button">Enter Fullscreen</button>
            <button class="btn" id="btn-pause-restart">Restart</button>
            <button class="btn btn-danger" id="btn-pause-menu">Main Menu</button>
          </div>
        </div>
      </div>

      <!-- Game Over Screen -->
      <div class="overlay-screen hidden" id="screen-gameover">
        <div class="menu-panel">
          <div class="game-logo" style="font-size: 38px;">VEHICLE DESTROYED</div>
          <div class="game-subtitle">Mission Terminated</div>
          <div class="summary-grid">
            <div class="summary-box">
              <div class="stat-label">Final Score</div>
              <div class="stat-value accent" id="go-score">0</div>
            </div>
            <div class="summary-box">
              <div class="stat-label">Distance Survived</div>
              <div class="stat-value" id="go-dist">0 m</div>
            </div>
            <div class="summary-box">
              <div class="stat-label">Hostiles Destroyed</div>
              <div class="stat-value" id="go-kills">0</div>
            </div>
            <div class="summary-box">
              <div class="stat-label">Best Score</div>
              <div class="stat-value accent" id="go-best">0</div>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" id="btn-retry">Play Again</button>
            <button class="btn" id="btn-go-menu">Main Menu</button>
          </div>
        </div>
      </div>
    `;

    this.hudEl = this.root.querySelector('#hud')!;
    this.mobileHudEl = this.root.querySelector('#mobile-hud')!;
    this.mobileSpeedVal = this.root.querySelector('#mobile-speed-val')!;
    this.mobileHpBar = this.root.querySelector('#mobile-hp-bar')!;
    this.mobileHpVal = this.root.querySelector('#mobile-hp-val')!;
    this.mobileAmmoBar = this.root.querySelector('#mobile-ammo-bar')!;
    this.mobileAmmoVal = this.root.querySelector('#mobile-ammo-val')!;
    this.touchZonesEl = this.root.querySelector('#mobile-touch-zones')!;
    this.menuEl = this.root.querySelector('#screen-menu')!;
    this.pauseEl = this.root.querySelector('#screen-pause')!;
    this.gameOverEl = this.root.querySelector('#screen-gameover')!;

    this.pcSettingsSection = this.root.querySelector('#section-pc')!;
    this.mobileSettingsSection = this.root.querySelector('#section-mobile')!;
    this.tabPcBtn = this.root.querySelector('#tab-pc')!;
    this.tabMobileBtn = this.root.querySelector('#tab-mobile')!;

    this.speedVal = this.root.querySelector('#hud-speed')!;
    this.scoreVal = this.root.querySelector('#hud-score')!;
    this.distVal = this.root.querySelector('#hud-dist')!;
    this.waveTitle = this.root.querySelector('#hud-wave')!;
    this.waveKills = this.root.querySelector('#hud-kills')!;
    this.healthBar = this.root.querySelector('#hud-hp-bar')!;
    this.healthText = this.root.querySelector('#hud-hp-txt')!;
    this.nitroBar = this.root.querySelector('#hud-nitro-bar')!;
    this.nitroText = this.root.querySelector('#hud-nitro-txt')!;
    this.shieldBar = this.root.querySelector('#hud-shield-bar')!;
    this.shieldText = this.root.querySelector('#hud-shield-txt')!;
    this.ammoVal = this.root.querySelector('#hud-ammo')!;
    this.ammoSub = this.root.querySelector('#hud-ammo-sub')!;
    this.bannerEl = this.root.querySelector('#wave-banner')!;
    this.markersEl = this.root.querySelector('#enemy-indicators')!;
    this.nitroVignette = this.root.querySelector('#nitro-vignette')!;
    this.shieldVignette = this.root.querySelector('#shield-vignette')!;
    this.damageFlash = this.root.querySelector('#damage-flash')!;

    this.goScore = this.root.querySelector('#go-score')!;
    this.goDist = this.root.querySelector('#go-dist')!;
    this.goKills = this.root.querySelector('#go-kills')!;
    this.goBest = this.root.querySelector('#go-best')!;
    this.mobGyroStatusEl = this.root.querySelector('#mob-gyro-status')!;
    this.rotateOverlayEl = this.root.querySelector('#rotate-overlay')!;
    this.enterFullscreenBtn = this.root.querySelector('#btn-enter-fullscreen')!;
    this.pauseFullscreenBtn = this.root.querySelector('#btn-pause-fullscreen')!;

    this.renderControlsList();
    this.bindEvents();
  }

  private switchControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.tabPcBtn.classList.toggle('active', mode === 'desktop');
    this.tabMobileBtn.classList.toggle('active', mode === 'mobile');
    this.pcSettingsSection.classList.toggle('hidden', mode !== 'desktop');
    this.mobileSettingsSection.classList.toggle('hidden', mode !== 'mobile');
    this.actions.onControlModeChange(mode);
  }

  private renderControlsList(): void {
    const list = this.root.querySelector('#controls-list')!;
    const labels: [keyof ControlBindings, string][] = [
      ['steerLeft', 'Steer Left'],
      ['steerRight', 'Steer Right'],
      ['accelerate', 'Boost Speed'],
      ['driftBrake', 'Drift / Brake'],
      ['fire', 'Fire (Space×2: Nitro+Shield)'],
      ['nitro', 'Activate Nitro'],
      ['shield', 'Activate Shield'],
      ['pause', 'Pause'],
    ];

    list.innerHTML = labels
      .map(([key, label]) => {
        const capText =
          this.listeningAction === key
            ? 'PRESS KEY...'
            : this.controls[key].map((c) => this.formatKey(c)).join(' / ');
        return `
          <div class="control-row">
            <span>${label}</span>
            <button class="key-cap" data-bind="${key}">${capText}</button>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll<HTMLButtonElement>('.key-cap').forEach((btn) => {
      btn.onclick = () => {
        this.actions.onUiClick();
        this.listeningAction = btn.dataset.bind as keyof ControlBindings;
        this.renderControlsList();
      };
    });
  }

  private formatKey(code: string): string {
    return code
      .replace(/^Key/, '')
      .replace(/^Arrow/, '')
      .replace('ShiftLeft', 'Shift')
      .replace('ShiftRight', 'RShift');
  }

  private handleRebindKey = (e: KeyboardEvent): void => {
    if (!this.listeningAction) return;
    e.preventDefault();
    this.controls[this.listeningAction] = [e.code];
    this.listeningAction = null;
    this.actions.onControlsChange({ ...this.controls });
    this.renderControlsList();
  };

  private bindEvents(): void {
    this.tabPcBtn.addEventListener('click', () => {
      this.actions.onUiClick();
      this.switchControlMode('desktop');
    });
    this.tabMobileBtn.addEventListener('click', () => {
      this.actions.onUiClick();
      this.switchControlMode('mobile');
    });

    this.root.querySelector('#btn-mobile-pause')!.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onPause();
    });

    this.root.querySelector('#btn-start')!.addEventListener('click', () => {
      // Request fullscreen synchronously inside the user gesture before unlocking audio/resetting state
      this.actions.onRequestFullscreen();
      this.actions.onUiClick();
      this.actions.onStart();
    });
    this.enterFullscreenBtn.addEventListener('click', () => {
      this.actions.onRequestFullscreen();
      this.actions.onUiClick();
    });
    this.pauseFullscreenBtn.addEventListener('click', () => {
      this.actions.onToggleFullscreen();
      this.actions.onUiClick();
    });
    this.root.querySelector('#btn-rotate-dismiss')!.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onDismissRotatePrompt();
    });
    this.root.querySelector('#btn-resume')!.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onResume();
    });
    this.root.querySelector('#btn-pause-restart')!.addEventListener('click', () => {
      this.actions.onRequestFullscreen();
      this.actions.onUiClick();
      this.actions.onRestart();
    });
    this.root.querySelector('#btn-pause-menu')!.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onMainMenu();
    });
    this.root.querySelector('#btn-retry')!.addEventListener('click', () => {
      this.actions.onRequestFullscreen();
      this.actions.onUiClick();
      this.actions.onRestart();
    });
    this.root.querySelector('#btn-go-menu')!.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onMainMenu();
    });

    const muteBtn = this.root.querySelector('#btn-mute') as HTMLButtonElement;
    muteBtn.addEventListener('click', () => {
      this.audioSettings.muted = !this.audioSettings.muted;
      muteBtn.textContent = this.audioSettings.muted
        ? 'Unmute Audio'
        : 'Mute Audio';
      this.actions.onAudioChange({ ...this.audioSettings });
      this.actions.onUiClick();
    });

    const bindSlider = (id: string, key: 'masterVolume' | 'sfxVolume' | 'engineVolume') => {
      const el = this.root.querySelector(id) as HTMLInputElement;
      el.addEventListener('input', () => {
        this.audioSettings[key] = parseFloat(el.value);
        this.actions.onAudioChange({ ...this.audioSettings });
      });
    };
    bindSlider('#vol-master', 'masterVolume');
    bindSlider('#vol-sfx', 'sfxVolume');
    bindSlider('#vol-engine', 'engineVolume');

    const gfxEl = this.root.querySelector('#gfx-quality') as HTMLSelectElement;
    gfxEl.addEventListener('change', () => {
      this.actions.onUiClick();
      this.actions.onQualityChange(gfxEl.value as GraphicsQuality);
    });

    const skyEl = this.root.querySelector('#gfx-sky') as HTMLSelectElement;
    skyEl.addEventListener('change', () => {
      this.actions.onUiClick();
      this.actions.onSkyChange(skyEl.value as SkyPreset);
    });

    // Mobile settings bindings
    const emitMobile = () => this.actions.onMobileSettingsChange({ ...this.mobileSettings });

    const mobGyroChk = this.root.querySelector('#mob-gyro-enabled') as HTMLInputElement;
    mobGyroChk.addEventListener('change', () => {
      this.mobileSettings.gyroEnabled = mobGyroChk.checked;
      emitMobile();
    });

    const mobGyroSens = this.root.querySelector('#mob-gyro-sens') as HTMLInputElement;
    const mobGyroSensV = this.root.querySelector('#mob-gyro-sens-v')!;
    mobGyroSens.addEventListener('input', () => {
      this.mobileSettings.gyroSensitivity = parseFloat(mobGyroSens.value);
      mobGyroSensV.textContent = this.mobileSettings.gyroSensitivity.toFixed(2);
      emitMobile();
    });

    const calBtn = this.root.querySelector('#btn-calibrate-gyro') as HTMLButtonElement;
    calBtn.addEventListener('click', () => {
      this.actions.onUiClick();
      this.actions.onCalibrateGyro();
      calBtn.textContent = 'Calibrated!';
      setTimeout(() => (calBtn.textContent = 'Calibrate Neutral'), 1200);
    });

    const mobDz = this.root.querySelector('#mob-deadzone') as HTMLInputElement;
    const mobDzV = this.root.querySelector('#mob-deadzone-v')!;
    mobDz.addEventListener('input', () => {
      this.mobileSettings.steeringDeadZone = parseFloat(mobDz.value);
      mobDzV.textContent = this.mobileSettings.steeringDeadZone.toFixed(2);
      emitMobile();
    });

    const mobInv = this.root.querySelector('#mob-invert') as HTMLInputElement;
    mobInv.addEventListener('change', () => {
      this.mobileSettings.invertSteering = mobInv.checked;
      emitMobile();
    });

    const mobTouchSens = this.root.querySelector('#mob-touch-sens') as HTMLInputElement;
    const mobTouchSensV = this.root.querySelector('#mob-touch-sens-v')!;
    mobTouchSens.addEventListener('input', () => {
      this.mobileSettings.touchSensitivity = parseFloat(mobTouchSens.value);
      mobTouchSensV.textContent = this.mobileSettings.touchSensitivity.toFixed(2);
      emitMobile();
    });

    const mobNitroMode = this.root.querySelector('#mob-nitro-mode') as HTMLSelectElement;
    mobNitroMode.addEventListener('change', () => {
      this.mobileSettings.nitroMode = mobNitroMode.value as MobileNitroMode;
      emitMobile();
    });

    const mobSplit = this.root.querySelector('#mob-zone-split') as HTMLInputElement;
    const mobSplitV = this.root.querySelector('#mob-split-v')!;
    mobSplit.addEventListener('input', () => {
      this.mobileSettings.leftZonePercent = parseInt(mobSplit.value, 10);
      mobSplitV.textContent = `${this.mobileSettings.leftZonePercent}% / ${100 - this.mobileSettings.leftZonePercent}%`;
      emitMobile();
    });

    const mobVib = this.root.querySelector('#mob-vibration') as HTMLInputElement;
    mobVib.addEventListener('change', () => {
      this.mobileSettings.vibrationEnabled = mobVib.checked;
      emitMobile();
    });

    const mobQual = this.root.querySelector('#mob-quality') as HTMLSelectElement;
    mobQual.addEventListener('change', () => {
      this.mobileSettings.mobileQuality = mobQual.value as GraphicsQuality;
      emitMobile();
      if (this.controlMode === 'mobile') {
        this.actions.onQualityChange(this.mobileSettings.mobileQuality);
      }
    });
  }

  public setGyroStatus(text: string, color = '#00e5ff'): void {
    if (this.mobGyroStatusEl) {
      this.mobGyroStatusEl.textContent = text;
      this.mobGyroStatusEl.style.color = color;
    }
  }

  public updateFullscreenState(snap: MobileFullscreenSnapshot): void {
    this.lastFsSnap = snap;
    this.syncFullscreenUI();
  }

  private syncFullscreenUI(): void {
    const snap = this.lastFsSnap;
    if (!snap || !snap.isMobileOS) {
      this.rotateOverlayEl.classList.add('hidden');
      this.enterFullscreenBtn.classList.add('hidden');
      this.pauseFullscreenBtn.classList.add('hidden');
      return;
    }

    this.rotateOverlayEl.classList.toggle('hidden', !snap.showRotatePrompt);
    // Keep the menu & pause logos unobstructed (Launch Mission and Pause button already trigger fullscreen);
    // show the unobtrusive top-center recovery pill during gameplay & game over when not fullscreen.
    const showChip =
      snap.showEnterFullscreenOverlay &&
      (this.lastPhase === 'playing' || this.lastPhase === 'gameover');
    this.enterFullscreenBtn.classList.toggle('hidden', !showChip);

    const canToggleInPause = snap.fullscreenSupported && !snap.isStandalone;
    this.pauseFullscreenBtn.classList.toggle('hidden', !canToggleInPause);
    if (canToggleInPause) {
      this.pauseFullscreenBtn.textContent = snap.isFullscreen
        ? 'Exit Fullscreen'
        : 'Enter Fullscreen';
    }
  }

  public update(snap: HudSnapshot): void {
    if (this.lastPhase !== snap.phase) {
      this.lastPhase = snap.phase;
      this.syncFullscreenUI();
    }
    const isPlaying = snap.phase === 'playing';
    const isMobile = snap.controlMode === 'mobile';

    this.hudEl.classList.toggle('hidden', !isPlaying || isMobile);
    this.mobileHudEl.classList.toggle('hidden', !isPlaying || !isMobile);
    this.menuEl.classList.toggle('hidden', snap.phase !== 'menu');
    this.pauseEl.classList.toggle('hidden', snap.phase !== 'paused');
    this.gameOverEl.classList.toggle('hidden', snap.phase !== 'gameover');

    if (snap.phase === 'gameover') {
      this.goScore.textContent = snap.score.toLocaleString();
      this.goDist.textContent = `${Math.round(snap.distanceMeters)} m`;
      this.goKills.textContent = String(snap.enemiesDestroyed);
      this.goBest.textContent = snap.highScore.toLocaleString();
      this.nitroVignette.classList.remove('active');
      this.shieldVignette.classList.remove('active');
      this.damageFlash.classList.remove('active');
      this.markersEl.innerHTML = '';
      this.bannerEl.classList.remove('visible');
      return;
    }

    if (!isPlaying) {
      this.nitroVignette.classList.remove('active');
      this.shieldVignette.classList.remove('active');
      this.damageFlash.classList.remove('active');
      this.markersEl.innerHTML = '';
      return;
    }

    this.nitroVignette.classList.toggle('active', snap.nitroActive);
    this.shieldVignette.classList.toggle('active', snap.shieldActive);
    this.damageFlash.classList.toggle('active', snap.damageFlash > 0.15);

    if (isMobile) {
      // Mobile HUD: Speed + minimal red HP bar & purple ammo bar
      this.mobileSpeedVal.textContent = String(snap.speedKmh);
      const hpPct = Math.max(0, Math.min(100, (snap.health / Math.max(1, snap.maxHealth)) * 100));
      this.mobileHpBar.style.width = `${hpPct.toFixed(1)}%`;
      this.mobileHpVal.textContent = String(Math.ceil(Math.max(0, snap.health)));
      const ammoPct = Math.max(0, Math.min(100, (snap.ammo / Math.max(1, snap.maxAmmo)) * 100));
      this.mobileAmmoBar.style.width = `${ammoPct.toFixed(1)}%`;
      this.mobileAmmoVal.textContent = String(snap.ammo);
      this.markersEl.innerHTML = '';
      this.bannerEl.classList.remove('visible');
      return;
    }

    // Desktop HUD: Full telemetry
    this.speedVal.textContent = String(snap.speedKmh);
    this.scoreVal.textContent = snap.score.toLocaleString();
    this.distVal.textContent = `${Math.round(snap.distanceMeters)} m`;
    this.waveTitle.textContent = `WAVE ${snap.wave}`;
    this.waveKills.textContent = `${snap.enemiesDestroyed} DESTROYED`;

    const hpPct = Math.max(0, Math.round((snap.health / snap.maxHealth) * 100));
    this.healthBar.style.width = `${hpPct}%`;
    this.healthText.textContent = `${hpPct}%`;

    const nitroPct = Math.max(0, Math.round((snap.nitro / snap.maxNitro) * 100));
    this.nitroBar.style.width = `${nitroPct}%`;
    this.nitroText.textContent = snap.nitroActive
      ? 'ACTIVE'
      : snap.drifting
      ? 'DRIFT +NITRO'
      : `${nitroPct}%`;

    if (snap.shieldActive) {
      this.shieldBar.style.width = `${Math.round(snap.shieldEnergy)}%`;
      this.shieldText.textContent = `ACTIVE ${snap.shieldTimer.toFixed(1)}s`;
    } else if (snap.shieldCooldown > 0) {
      const pct = Math.max(0, 100 - Math.round((snap.shieldCooldown / 8) * 100));
      this.shieldBar.style.width = `${pct}%`;
      this.shieldText.textContent = `CD ${snap.shieldCooldown.toFixed(1)}s`;
    } else {
      this.shieldBar.style.width = '100%';
      this.shieldText.textContent = 'READY';
    }

    this.ammoVal.innerHTML = `${snap.ammo} <span>/ ${snap.maxAmmo}</span>`;
    if (snap.ammo === 0) {
      this.ammoSub.textContent = 'OUT OF AMMO';
      this.ammoSub.style.color = '#ff3355';
    } else {
      this.ammoSub.textContent = 'MANUAL FIRE';
      this.ammoSub.style.color = '#8ab4d8';
    }

    if (snap.bannerText) {
      this.bannerEl.textContent = snap.bannerText;
      this.bannerEl.classList.add('visible');
    } else {
      this.bannerEl.classList.remove('visible');
    }

    this.markersEl.innerHTML = snap.enemyMarkers
      .map(
        (m) => `
      <div class="enemy-marker" style="left:${m.screenX.toFixed(1)}px;top:${m.screenY.toFixed(1)}px;">
        <div class="enemy-diamond ${m.type === 'helicopter' || m.type === 'threat' ? 'heli' : ''}"></div>
        <div class="enemy-hp-mini"><div style="width:${Math.round(m.hpRatio * 100)}%"></div></div>
      </div>
    `
      )
      .join('');
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleRebindKey);
  }
}
