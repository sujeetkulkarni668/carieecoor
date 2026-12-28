import { UnifiedInputFrame } from './DesktopInputController';
import { GyroscopeController } from './GyroscopeController';
import { MobileSettings } from './MobileSettings';
import { TouchZoneController } from './TouchZoneController';

export class MobileInputController {
  public readonly gyro: GyroscopeController;
  public readonly touch: TouchZoneController;

  constructor(private settings: MobileSettings) {
    this.gyro = new GyroscopeController(settings);
    this.touch = new TouchZoneController(settings);
  }

  public attachTouchOverlay(el: HTMLElement): void {
    this.touch.attach(el);
  }

  public setActive(active: boolean): void {
    this.touch.setEnabled(active);
  }

  public setSettings(settings: MobileSettings): void {
    this.settings = settings;
    this.gyro.setSettings(settings);
    this.touch.setSettings(settings);
  }

  public async enableSensors(): Promise<boolean> {
    return this.gyro.requestPermissionAndStart();
  }

  public calibrateGyro(): number {
    return this.gyro.calibrateNeutral();
  }

  public sample(dt: number): UnifiedInputFrame {
    const gyroActive = this.settings.gyroEnabled && this.gyro.isAvailable;
    const touchFrame = this.touch.sample(!gyroActive);
    const steerInput = gyroActive
      ? this.gyro.getSteering(dt)
      : touchFrame.fallbackSteer;

    const triggerBurst =
      this.settings.nitroMode !== 'hold' && touchFrame.nitroShieldTriggered;
    const triggerHoldShield =
      this.settings.nitroMode === 'hold' && touchFrame.nitroShieldTriggered;

    return {
      steerInput,
      accelerateHeld: false,
      driftBrakeHeld: false,
      fireHeld: touchFrame.fireHeld,
      nitroHeld: touchFrame.nitroHeld,
      nitroBurstRequested: triggerBurst,
      shieldRequested: triggerBurst || triggerHoldShield,
      // Strict mobile rule: No nitro means no shield!
      requireNitroForShield: true,
    };
  }

  public clear(): void {
    this.touch.clear();
  }

  public dispose(): void {
    this.gyro.dispose();
    this.touch.dispose();
  }
}
