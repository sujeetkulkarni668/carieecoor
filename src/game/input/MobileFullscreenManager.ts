export type FullscreenResult = 'granted' | 'rejected' | 'unsupported';
export type OrientationLockState = 'idle' | 'locked' | 'rejected' | 'unsupported';

export interface MobileFullscreenSnapshot {
  isMobileOS: boolean;
  isLandscape: boolean;
  isFullscreen: boolean;
  isStandalone: boolean;
  fullscreenSupported: boolean;
  orientationLockSupported: boolean;
  lastFullscreenResult: FullscreenResult | 'idle';
  orientationLockState: OrientationLockState;
  showRotatePrompt: boolean;
  showEnterFullscreenOverlay: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

/**
 * Manages mobile-only immersive landscape fullscreen, orientation detection,
 * graceful Fullscreen API / orientation.lock handling, and viewport settle resizes.
 * Never bypasses browser security, never loops rejected requests, and leaves PC untouched.
 */
export class MobileFullscreenManager {
  private readonly targetEl: FullscreenElement;
  private readonly isMobileOS: boolean;
  private readonly onViewportResize: () => void;
  private readonly onStateChange: (snap: MobileFullscreenSnapshot) => void;

  private isLandscape = true;
  private isFullscreen = false;
  private isStandalone = false;
  private lastFullscreenResult: FullscreenResult | 'idle' = 'idle';
  private orientationLockState: OrientationLockState = 'idle';
  private requestInFlight = false;
  private portraitDismissed = false;
  private resizeTimers: number[] = [];
  private disposed = false;

  private readonly landscapeMQ: MediaQueryList | null =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(orientation: landscape)')
      : null;

  private readonly standaloneMQ: MediaQueryList | null =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)')
      : null;

  private readonly fsDisplayMQ: MediaQueryList | null =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: fullscreen)')
      : null;

  constructor(
    targetEl: HTMLElement,
    isMobileOS: boolean,
    onViewportResize: () => void,
    onStateChange: (snap: MobileFullscreenSnapshot) => void
  ) {
    this.targetEl = targetEl as FullscreenElement;
    this.isMobileOS = isMobileOS;
    this.onViewportResize = onViewportResize;
    this.onStateChange = onStateChange;

    this.isStandalone = this.detectStandalone();
    this.isLandscape = this.detectLandscape();
    this.isFullscreen = this.getFullscreenElement() !== null;

    if (!this.isMobileOS) {
      // Strictly no-op on PC/laptop so existing desktop behavior is untouched
      return;
    }

    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    document.addEventListener('fullscreenerror', this.handleFullscreenError);
    document.addEventListener('webkitfullscreenerror', this.handleFullscreenError);

    window.addEventListener('orientationchange', this.handleOrientationOrResize);
    window.addEventListener('resize', this.handleOrientationOrResize);
    window.visualViewport?.addEventListener('resize', this.handleOrientationOrResize);
    window.visualViewport?.addEventListener('scroll', this.handleViewportScroll);
    screen.orientation?.addEventListener?.('change', this.handleOrientationOrResize);
    this.landscapeMQ?.addEventListener?.('change', this.handleOrientationOrResize);
    this.standaloneMQ?.addEventListener?.('change', this.handleDisplayModeChange);
    this.fsDisplayMQ?.addEventListener?.('change', this.handleDisplayModeChange);
  }

  public get fullscreenSupported(): boolean {
    if (!this.isMobileOS) return false;
    const doc = document as FullscreenDocument & {
      webkitFullscreenEnabled?: boolean;
    };
    const enabled =
      typeof document.fullscreenEnabled === 'boolean'
        ? document.fullscreenEnabled
        : typeof doc.webkitFullscreenEnabled === 'boolean'
        ? doc.webkitFullscreenEnabled
        : true;
    const hasMethod =
      typeof this.targetEl.requestFullscreen === 'function' ||
      typeof this.targetEl.webkitRequestFullscreen === 'function';
    return enabled && hasMethod;
  }

  public get orientationLockSupported(): boolean {
    const ori = screen.orientation as LockableOrientation | undefined;
    return Boolean(ori && typeof ori.lock === 'function');
  }

  private getFullscreenElement(): Element | null {
    const doc = document as FullscreenDocument;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  private detectStandalone(): boolean {
    const nav = navigator as Navigator & { standalone?: boolean };
    return Boolean(
      this.standaloneMQ?.matches ||
        this.fsDisplayMQ?.matches ||
        nav.standalone === true
    );
  }

  private detectLandscape(): boolean {
    // Prefer screen.orientation.type when reliable, cross-checked against actual viewport ratio
    const vpW = window.visualViewport?.width ?? window.innerWidth;
    const vpH = window.visualViewport?.height ?? window.innerHeight;
    if (vpW > 0 && vpH > 0) {
      return vpW >= vpH;
    }
    const oriType = screen.orientation?.type;
    if (typeof oriType === 'string') {
      return oriType.startsWith('landscape');
    }
    return this.landscapeMQ ? this.landscapeMQ.matches : true;
  }

  public getSnapshot(): MobileFullscreenSnapshot {
    const vpW = Math.round(window.visualViewport?.width ?? window.innerWidth);
    const vpH = Math.round(window.visualViewport?.height ?? window.innerHeight);
    const showRotatePrompt =
      this.isMobileOS && !this.isLandscape && !this.portraitDismissed;
    const showEnterFullscreenOverlay =
      this.isMobileOS &&
      this.isLandscape &&
      !this.isFullscreen &&
      !this.isStandalone &&
      this.fullscreenSupported;

    return {
      isMobileOS: this.isMobileOS,
      isLandscape: this.isLandscape,
      isFullscreen: this.isFullscreen,
      isStandalone: this.isStandalone,
      fullscreenSupported: this.fullscreenSupported,
      orientationLockSupported: this.orientationLockSupported,
      lastFullscreenResult: this.lastFullscreenResult,
      orientationLockState: this.orientationLockState,
      showRotatePrompt,
      showEnterFullscreenOverlay,
      viewportWidth: vpW,
      viewportHeight: vpH,
    };
  }

  public emit(): void {
    this.onStateChange(this.getSnapshot());
  }

  /**
   * Call synchronously inside a legitimate user interaction (e.g. Play / Start tap
   * or "Tap to enter fullscreen" button) so browser activation stays valid.
   */
  public requestFullscreenAndLock(): void {
    if (!this.isMobileOS || this.requestInFlight) return;

    if (this.isStandalone) {
      this.lastFullscreenResult = 'granted';
      void this.tryLockLandscape();
      this.emit();
      return;
    }

    if (!this.fullscreenSupported) {
      this.lastFullscreenResult = 'unsupported';
      void this.tryLockLandscape();
      this.emit();
      return;
    }

    if (this.getFullscreenElement() !== null) {
      this.isFullscreen = true;
      this.lastFullscreenResult = 'granted';
      void this.tryLockLandscape();
      this.emit();
      return;
    }

    this.requestInFlight = true;
    try {
      let maybePromise: Promise<void> | void = undefined;
      if (typeof this.targetEl.requestFullscreen === 'function') {
        try {
          maybePromise = this.targetEl.requestFullscreen({
            navigationUI: 'hide',
          } as FullscreenOptions);
        } catch {
          // Some browsers throw synchronously on options dict; retry plain call once
          maybePromise = this.targetEl.requestFullscreen();
        }
      } else if (typeof this.targetEl.webkitRequestFullscreen === 'function') {
        maybePromise = this.targetEl.webkitRequestFullscreen();
      }

      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        (maybePromise as Promise<void>)
          .then(() => {
            if (this.disposed) return;
            this.requestInFlight = false;
            this.isFullscreen = this.getFullscreenElement() !== null;
            this.lastFullscreenResult = this.isFullscreen ? 'granted' : 'rejected';
            if (this.isFullscreen) {
              void this.tryLockLandscape();
            }
            this.scheduleSettledResizes();
            this.emit();
          })
          .catch(() => {
            if (this.disposed) return;
            this.requestInFlight = false;
            this.isFullscreen = this.getFullscreenElement() !== null;
            this.lastFullscreenResult = 'rejected';
            // Do not loop or bypass browser rejection — UI shows unobtrusive Tap-to-Enter chip
            this.emit();
          });
      } else {
        this.requestInFlight = false;
        this.isFullscreen = this.getFullscreenElement() !== null;
        this.lastFullscreenResult = this.isFullscreen ? 'granted' : 'idle';
        this.scheduleSettledResizes();
        this.emit();
      }
    } catch {
      this.requestInFlight = false;
      this.isFullscreen = this.getFullscreenElement() !== null;
      this.lastFullscreenResult = 'rejected';
      this.emit();
    }
  }

  public async exitFullscreen(): Promise<void> {
    if (!this.isMobileOS) return;
    const doc = document as FullscreenDocument;
    if (this.getFullscreenElement() === null) return;
    try {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore if browser already exited
    }
    this.isFullscreen = this.getFullscreenElement() !== null;
    this.scheduleSettledResizes();
    this.emit();
  }

  public dismissPortraitPromptForNow(): void {
    this.portraitDismissed = true;
    this.emit();
  }

  private async tryLockLandscape(): Promise<void> {
    if (!this.orientationLockSupported) {
      this.orientationLockState = 'unsupported';
      return;
    }
    try {
      await (screen.orientation as LockableOrientation).lock!('landscape');
      this.orientationLockState = 'locked';
    } catch {
      // Expected on browsers/modes that forbid orientation lock (e.g. without fullscreen or iOS Safari)
      this.orientationLockState = 'rejected';
    }
  }

  private handleFullscreenChange = (): void => {
    const nowFs = this.getFullscreenElement() !== null;
    this.isFullscreen = nowFs;
    if (nowFs) {
      this.lastFullscreenResult = 'granted';
    } else if (this.lastFullscreenResult === 'granted') {
      // User exited fullscreen via system gesture or browser control; never re-request automatically
      this.orientationLockState = 'idle';
    }
    this.scheduleSettledResizes();
    this.emit();
  };

  private handleFullscreenError = (): void => {
    this.requestInFlight = false;
    this.isFullscreen = this.getFullscreenElement() !== null;
    this.lastFullscreenResult = 'rejected';
    this.emit();
  };

  private handleDisplayModeChange = (): void => {
    this.isStandalone = this.detectStandalone();
    this.emit();
  };

  private handleViewportScroll = (): void => {
    // Guard against iOS/Android address-bar scroll drift during gameplay
    if (this.isMobileOS && (window.scrollX !== 0 || window.scrollY !== 0)) {
      window.scrollTo(0, 0);
    }
  };

  private handleOrientationOrResize = (): void => {
    const wasLandscape = this.isLandscape;
    this.isLandscape = this.detectLandscape();
    this.isFullscreen = this.getFullscreenElement() !== null;

    if (!wasLandscape && this.isLandscape) {
      // Rotating back to landscape auto-dismisses the portrait prompt and resets dismissal flag
      this.portraitDismissed = false;
      // Note: Do NOT attempt an automatic fullscreen request here without a user gesture;
      // if fullscreen wasn't already granted, the unobtrusive "Tap to enter fullscreen" pill handles it.
    }

    this.scheduleSettledResizes();
    this.emit();
  };

  private scheduleSettledResizes(): void {
    this.onViewportResize();
    for (const id of this.resizeTimers) {
      window.clearTimeout(id);
    }
    this.resizeTimers = [
      window.setTimeout(() => {
        if (this.disposed) return;
        this.isLandscape = this.detectLandscape();
        this.onViewportResize();
        this.emit();
      }, 150),
      window.setTimeout(() => {
        if (this.disposed) return;
        this.isLandscape = this.detectLandscape();
        this.onViewportResize();
        this.emit();
      }, 420),
    ];
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of this.resizeTimers) {
      window.clearTimeout(id);
    }
    this.resizeTimers.length = 0;

    if (!this.isMobileOS) return;
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('fullscreenerror', this.handleFullscreenError);
    document.removeEventListener('webkitfullscreenerror', this.handleFullscreenError);
    window.removeEventListener('orientationchange', this.handleOrientationOrResize);
    window.removeEventListener('resize', this.handleOrientationOrResize);
    window.visualViewport?.removeEventListener('resize', this.handleOrientationOrResize);
    window.visualViewport?.removeEventListener('scroll', this.handleViewportScroll);
    screen.orientation?.removeEventListener?.('change', this.handleOrientationOrResize);
    this.landscapeMQ?.removeEventListener?.('change', this.handleOrientationOrResize);
    this.standaloneMQ?.removeEventListener?.('change', this.handleDisplayModeChange);
    this.fsDisplayMQ?.removeEventListener?.('change', this.handleDisplayModeChange);
  }
}
