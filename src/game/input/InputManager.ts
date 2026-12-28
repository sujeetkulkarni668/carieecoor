import { ControlBindings } from '../GameState';
import { DesktopInputController, UnifiedInputFrame } from './DesktopInputController';
import { MobileInputController } from './MobileInputController';
import {
  loadMobileSettings,
  MobileSettings,
  saveMobileSettings,
} from './MobileSettings';
import { ControlMode, detectPlatform, PlatformInfo } from './PlatformDetector';

export class InputManager {
  public readonly platformInfo: PlatformInfo;
  public controlMode: ControlMode;
  public mobileSettings: MobileSettings;

  public readonly desktop: DesktopInputController;
  public readonly mobile: MobileInputController;

  constructor(controls: ControlBindings) {
    this.platformInfo = detectPlatform();
    this.controlMode = this.platformInfo.defaultControlMode;
    this.mobileSettings = loadMobileSettings();

    this.desktop = new DesktopInputController(controls);
    this.mobile = new MobileInputController(this.mobileSettings);
  }

  public setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.desktop.clear();
    this.mobile.clear();
    this.mobile.setActive(false);
  }

  public updateMobileSettings(next: MobileSettings): void {
    this.mobileSettings = { ...next };
    saveMobileSettings(this.mobileSettings);
    this.mobile.setSettings(this.mobileSettings);
  }

  public setPlaying(isPlaying: boolean): void {
    this.mobile.setActive(isPlaying && this.controlMode === 'mobile');
    if (!isPlaying) {
      this.desktop.clear();
      this.mobile.clear();
    }
  }

  public sample(dt: number): UnifiedInputFrame {
    if (this.controlMode === 'mobile') {
      return this.mobile.sample(dt);
    }
    return this.desktop.sample();
  }

  public clear(): void {
    this.desktop.clear();
    this.mobile.clear();
  }

  public dispose(): void {
    this.desktop.dispose();
    this.mobile.dispose();
  }
}
