import { GraphicsQuality } from '../SceneManager';

export type MobileNitroMode = 'hold' | 'tap' | 'double-tap';

export interface MobileSettings {
  gyroEnabled: boolean;
  gyroSensitivity: number;
  gyroNeutralDeg: number;
  steeringDeadZone: number;
  invertSteering: boolean;
  touchSensitivity: number;
  nitroMode: MobileNitroMode;
  leftZonePercent: number;
  vibrationEnabled: boolean;
  mobileQuality: GraphicsQuality;
}

export const DEFAULT_MOBILE_SETTINGS: MobileSettings = {
  gyroEnabled: true,
  gyroSensitivity: 1.25,
  gyroNeutralDeg: 0,
  steeringDeadZone: 0.06,
  invertSteering: false,
  touchSensitivity: 1.0,
  nitroMode: 'tap',
  leftZonePercent: 50,
  vibrationEnabled: true,
  mobileQuality: 'medium',
};

const STORAGE_KEY = 'velocity_strike_mobile_settings_v1';

export function loadMobileSettings(): MobileSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOBILE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MobileSettings>;
    return {
      ...DEFAULT_MOBILE_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_MOBILE_SETTINGS };
  }
}

export function saveMobileSettings(settings: MobileSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy errors
  }
}
