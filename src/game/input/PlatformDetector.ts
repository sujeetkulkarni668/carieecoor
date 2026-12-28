export type PlatformType = 'desktop' | 'laptop' | 'android' | 'ios';
export type ControlMode = 'desktop' | 'mobile';

export interface PlatformInfo {
  platform: PlatformType;
  defaultControlMode: ControlMode;
  hasTouch: boolean;
  isMobileOS: boolean;
}

export function detectPlatform(): PlatformInfo {
  const ua = navigator.userAgent || '';
  const hasTouch =
    'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;

  const isAndroid = /Android/i.test(ua);
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);

  if (isIOS) {
    return {
      platform: 'ios',
      defaultControlMode: 'mobile',
      hasTouch: true,
      isMobileOS: true,
    };
  }

  if (isAndroid) {
    return {
      platform: 'android',
      defaultControlMode: 'mobile',
      hasTouch: true,
      isMobileOS: true,
    };
  }

  // Distinguish laptop vs desktop heuristically (touchscreen or compact viewport or battery API)
  const isCompact = window.innerWidth <= 1536 && window.innerHeight <= 960;
  const platform: PlatformType =
    hasTouch || isCompact || 'getBattery' in navigator ? 'laptop' : 'desktop';

  return {
    platform,
    defaultControlMode: 'desktop',
    hasTouch,
    isMobileOS: false,
  };
}
