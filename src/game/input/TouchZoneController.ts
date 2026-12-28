import { MobileSettings } from './MobileSettings';

export interface TouchZoneFrame {
  fireHeld: boolean;
  nitroHeld: boolean;
  nitroShieldTriggered: boolean;
  fallbackSteer: number;
}

interface ActivePointer {
  id: number;
  zone: 'left' | 'right';
  startX: number;
  currentX: number;
}

export class TouchZoneController {
  private readonly pointers = new Map<number, ActivePointer>();
  private enabled = false;
  private lastLeftTapTime = -9999;
  private pendingNitroShieldTrigger = false;
  private readonly doubleTapWindowMs = 320;
  private overlayEl: HTMLElement | null = null;

  constructor(private settings: MobileSettings) {}

  public attach(overlayEl: HTMLElement): void {
    this.overlayEl = overlayEl;
    overlayEl.addEventListener('pointerdown', this.onPointerDown);
    overlayEl.addEventListener('pointermove', this.onPointerMove);
    overlayEl.addEventListener('pointerup', this.onPointerUp);
    overlayEl.addEventListener('pointercancel', this.onPointerUp);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.overlayEl) {
      this.overlayEl.classList.toggle('hidden', !enabled);
    }
    if (!enabled) {
      this.pointers.clear();
      this.pendingNitroShieldTrigger = false;
    }
  }

  public setSettings(settings: MobileSettings): void {
    this.settings = settings;
  }

  private vibrate(ms: number): void {
    if (this.settings.vibrationEnabled && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore browser vibration restrictions
      }
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    // Unambiguous input ownership: ignore desktop mouse clicks
    if (e.pointerType === 'mouse') return;
    e.preventDefault();

    const rect = this.overlayEl?.getBoundingClientRect();
    const w = rect && rect.width > 0 ? rect.width : window.innerWidth || 1;
    const localX = rect ? e.clientX - rect.left : e.clientX;
    const splitX = w * (this.settings.leftZonePercent / 100);
    const zone: 'left' | 'right' = localX <= splitX ? 'left' : 'right';

    this.pointers.set(e.pointerId, {
      id: e.pointerId,
      zone,
      startX: e.clientX,
      currentX: e.clientX,
    });

    if (zone === 'left') {
      const now = performance.now();
      if (this.settings.nitroMode === 'tap') {
        this.pendingNitroShieldTrigger = true;
        this.vibrate(22);
      } else if (this.settings.nitroMode === 'double-tap') {
        if (now - this.lastLeftTapTime <= this.doubleTapWindowMs) {
          this.lastLeftTapTime = -9999;
          this.pendingNitroShieldTrigger = true;
          this.vibrate(25);
        } else {
          this.lastLeftTapTime = now;
        }
      } else if (this.settings.nitroMode === 'hold') {
        this.pendingNitroShieldTrigger = true;
        this.vibrate(18);
      }
    } else {
      this.vibrate(10);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerType === 'mouse') return;
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.currentX = e.clientX;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') return;
    this.pointers.delete(e.pointerId);
  };

  public sample(allowTouchSteerFallback: boolean): TouchZoneFrame {
    let fireHeld = false;
    let leftHeld = false;
    let fallbackSteer = 0;

    for (const p of this.pointers.values()) {
      if (p.zone === 'right') {
        fireHeld = true;
      } else {
        leftHeld = true;
      }

      if (allowTouchSteerFallback) {
        const dx = p.currentX - p.startX;
        const maxDrag = 90 / Math.max(0.4, this.settings.touchSensitivity);
        // Drag left (negative dx) => +steerLeft; drag right => -steerRight
        const steer = Math.max(-1, Math.min(1, -dx / maxDrag));
        if (Math.abs(steer) > Math.abs(fallbackSteer)) {
          fallbackSteer = steer;
        }
      }
    }

    if (this.settings.invertSteering && allowTouchSteerFallback) {
      fallbackSteer = -fallbackSteer;
    }

    const nitroShieldTriggered = this.pendingNitroShieldTrigger;
    this.pendingNitroShieldTrigger = false;

    return {
      fireHeld,
      nitroHeld: this.settings.nitroMode === 'hold' && leftHeld,
      nitroShieldTriggered,
      fallbackSteer,
    };
  }

  public clear(): void {
    this.pointers.clear();
    this.pendingNitroShieldTrigger = false;
  }

  public dispose(): void {
    if (this.overlayEl) {
      this.overlayEl.removeEventListener('pointerdown', this.onPointerDown);
      this.overlayEl.removeEventListener('pointermove', this.onPointerMove);
      this.overlayEl.removeEventListener('pointerup', this.onPointerUp);
      this.overlayEl.removeEventListener('pointercancel', this.onPointerUp);
    }
  }
}
