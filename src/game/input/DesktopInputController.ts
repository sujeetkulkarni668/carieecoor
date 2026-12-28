import { ControlBindings } from '../GameState';

export interface UnifiedInputFrame {
  steerInput: number;       // continuous [-1, 1] (+1 left, -1 right)
  accelerateHeld: boolean;
  driftBrakeHeld: boolean;
  fireHeld: boolean;
  nitroHeld: boolean;
  nitroBurstRequested: boolean;
  shieldRequested: boolean;
  requireNitroForShield: boolean;
}

export class DesktopInputController {
  private readonly keysDown = new Set<string>();
  public doublePressWindowMs = 300;
  private lastSpaceDownTime = -9999;
  private pendingDoubleSpace = false;
  private pendingShieldKey = false;

  constructor(private controls: ControlBindings) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public setControls(controls: ControlBindings): void {
    this.controls = controls;
  }

  private isActionHeld(codes: string[]): boolean {
    for (const c of codes) {
      if (this.keysDown.has(c)) return true;
    }
    return false;
  }

  public sample(): UnifiedInputFrame {
    const steerLeft = this.isActionHeld(this.controls.steerLeft);
    const steerRight = this.isActionHeld(this.controls.steerRight);
    const steerInput = (steerLeft ? 1 : 0) - (steerRight ? 1 : 0);

    const doubleSpace = this.pendingDoubleSpace;
    const shieldKey = this.pendingShieldKey;
    this.pendingDoubleSpace = false;
    this.pendingShieldKey = false;

    return {
      steerInput,
      accelerateHeld: this.isActionHeld(this.controls.accelerate),
      driftBrakeHeld: this.isActionHeld(this.controls.driftBrake),
      fireHeld: this.isActionHeld(this.controls.fire),
      nitroHeld: this.isActionHeld(this.controls.nitro),
      nitroBurstRequested: doubleSpace,
      shieldRequested: doubleSpace || shieldKey,
      requireNitroForShield: false,
    };
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keysDown.add(e.code);
    if (!e.repeat && e.code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpaceDownTime <= this.doublePressWindowMs) {
        this.lastSpaceDownTime = -9999;
        this.pendingDoubleSpace = true;
      } else {
        this.lastSpaceDownTime = now;
      }
    }
    if (!e.repeat && this.controls.shield.includes(e.code)) {
      this.pendingShieldKey = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  public clear(): void {
    this.keysDown.clear();
    this.pendingDoubleSpace = false;
    this.pendingShieldKey = false;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }
}
