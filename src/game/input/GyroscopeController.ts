import { MobileSettings } from './MobileSettings';

export type GyroStatus = 'inactive' | 'active' | 'denied' | 'insecure_context';

export class GyroscopeController {
  private rawTiltDeg = 0;
  private smoothedSteer = 0;
  private hasData = false;
  private listening = false;
  public permissionDenied = false;

  constructor(private settings: MobileSettings) {
    // On Android & browsers that don't gate DeviceOrientation behind requestPermission(),
    // start listening immediately so sensor data is ready before clicking Launch.
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (
      this.settings.gyroEnabled &&
      (!DOE || typeof DOE.requestPermission !== 'function')
    ) {
      this.startListening();
    }
  }

  public setSettings(settings: MobileSettings): void {
    this.settings = settings;
    if (settings.gyroEnabled && !this.listening && !this.permissionDenied) {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (!DOE || typeof DOE.requestPermission !== 'function') {
        this.startListening();
      }
    }
  }

  public get isAvailable(): boolean {
    return this.hasData && !this.permissionDenied;
  }

  public getStatus(): GyroStatus {
    if (this.permissionDenied) return 'denied';
    if (this.hasData) return 'active';
    if (
      !window.isSecureContext &&
      location.hostname !== 'localhost' &&
      location.hostname !== '127.0.0.1'
    ) {
      return 'insecure_context';
    }
    return 'inactive';
  }

  public async requestPermissionAndStart(): Promise<boolean> {
    if (!this.settings.gyroEnabled) return false;

    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const DME = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (DOE && typeof DOE.requestPermission === 'function') {
      try {
        const res = await DOE.requestPermission();
        if (res !== 'granted') {
          this.permissionDenied = true;
          return false;
        }
      } catch {
        this.permissionDenied = true;
        return false;
      }
    } else if (DME && typeof DME.requestPermission === 'function') {
      try {
        await DME.requestPermission();
      } catch {
        // Ignore if only orientation is needed
      }
    }

    this.permissionDenied = false;
    this.startListening();
    return true;
  }

  public startListening(): void {
    if (this.listening) return;
    if (typeof window.DeviceOrientationEvent !== 'undefined') {
      window.addEventListener('deviceorientation', this.onDeviceOrientation);
      window.addEventListener(
        'deviceorientationabsolute' as keyof WindowEventMap,
        this.onDeviceOrientation as EventListener
      );
    }
    if (typeof window.DeviceMotionEvent !== 'undefined') {
      window.addEventListener('devicemotion', this.onDeviceMotion);
    }
    this.listening = true;
  }

  public calibrateNeutral(): number {
    this.settings.gyroNeutralDeg = this.rawTiltDeg;
    return this.rawTiltDeg;
  }

  private getScreenAngle(): number {
    return (
      screen.orientation?.angle ??
      ((window as unknown as { orientation?: number }).orientation || 0)
    );
  }

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (e.beta === null && e.gamma === null) return;
    this.hasData = true;

    const angle = this.getScreenAngle();
    // Positive tiltDeg = tilted RIGHT, Negative tiltDeg = tilted LEFT
    let tilt = 0;
    if (angle === 90) {
      tilt = e.beta ?? 0;
    } else if (angle === -90 || angle === 270) {
      tilt = -(e.beta ?? 0);
    } else if (angle === 180) {
      tilt = -(e.gamma ?? 0);
    } else {
      tilt = e.gamma ?? 0;
    }

    this.rawTiltDeg = tilt;
  };

  private onDeviceMotion = (e: DeviceMotionEvent): void => {
    // Fallback only if deviceorientation hasn't provided data yet
    if (this.hasData) return;
    const acc = e.accelerationIncludingGravity;
    if (!acc || (acc.x === null && acc.y === null)) return;

    const ax = acc.x ?? 0;
    const ay = acc.y ?? 0;
    const az = acc.z ?? 0;
    const angle = this.getScreenAngle();

    // Compute lateral tilt angle in degrees from gravity vector
    let lateralG = 0;
    if (angle === 90) {
      lateralG = -ay;
    } else if (angle === -90 || angle === 270) {
      lateralG = ay;
    } else if (angle === 180) {
      lateralG = -ax;
    } else {
      lateralG = ax;
    }

    const tiltDeg = (Math.atan2(lateralG, Math.max(0.5, Math.abs(az))) * 180) / Math.PI;
    this.rawTiltDeg = tiltDeg;
    this.hasData = true;
  };

  /**
   * Returns steering in [-1, 1] (+1 = steer left, -1 = steer right).
   */
  public getSteering(dt: number): number {
    if (!this.settings.gyroEnabled || !this.hasData || this.permissionDenied) {
      return 0;
    }

    // Positive deltaDeg = tilted right -> negative steer; Negative deltaDeg = tilted left -> positive steer
    const deltaDeg = this.rawTiltDeg - this.settings.gyroNeutralDeg;
    const maxDeg = 32 / Math.max(0.25, this.settings.gyroSensitivity);
    let norm = Math.max(-1, Math.min(1, -deltaDeg / maxDeg));

    if (this.settings.invertSteering) {
      norm = -norm;
    }

    const dz = this.settings.steeringDeadZone;
    if (Math.abs(norm) <= dz) {
      norm = 0;
    } else {
      norm = Math.sign(norm) * ((Math.abs(norm) - dz) / (1 - dz));
    }

    const alpha = 1 - Math.exp(-14 * dt);
    this.smoothedSteer += (norm - this.smoothedSteer) * alpha;
    return this.smoothedSteer;
  }

  public dispose(): void {
    if (this.listening) {
      window.removeEventListener('deviceorientation', this.onDeviceOrientation);
      window.removeEventListener(
        'deviceorientationabsolute' as keyof WindowEventMap,
        this.onDeviceOrientation as EventListener
      );
      window.removeEventListener('devicemotion', this.onDeviceMotion);
      this.listening = false;
    }
  }
}
