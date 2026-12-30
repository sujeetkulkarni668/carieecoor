export type AdProvider =
  | 'crazygames'
  | 'poki'
  | 'gamedistribution'
  | 'gamepix'
  | 'yandex'
  | 'adsense'
  | 'none';

export interface AdManagerCallbacks {
  onAdStart: () => void;
  onAdEnd: () => void;
}

interface CrazyGamesSDKLike {
  init?: () => Promise<void>;
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
  };
  ad?: {
    requestAd?: (
      type: 'midgame' | 'rewarded',
      callbacks: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (error?: unknown) => void;
      }
    ) => void;
  };
}

interface PokiSDKLike {
  init?: () => Promise<void>;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  commercialBreak?: (onStart?: () => void) => Promise<void>;
  rewardedBreak?: (onStart?: () => void) => Promise<boolean>;
}

interface GDSDKLike {
  showAd?: (type?: 'interstitial' | 'rewarded') => Promise<void>;
}

interface GamePixSDKLike {
  interstitialAd?: () => Promise<{ success?: boolean }>;
  rewardAd?: () => Promise<{ success?: boolean }>;
}

interface YandexGamesInstanceLike {
  adv?: {
    showFullscreenAdv?: (opts: {
      callbacks?: {
        onOpen?: () => void;
        onClose?: (wasShown: boolean) => void;
        onError?: (err: unknown) => void;
      };
    }) => void;
    showRewardedVideo?: (opts: {
      callbacks?: {
        onOpen?: () => void;
        onRewarded?: () => void;
        onClose?: () => void;
        onError?: (err: unknown) => void;
      };
    }) => void;
  };
}

interface YaGamesSDKLike {
  init?: () => Promise<YandexGamesInstanceLike>;
}

type AdSenseBreakFn = (config: {
  type: 'start' | 'pause' | 'next' | 'browse' | 'reward';
  name?: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adViewed?: () => void;
  adDismissed?: () => void;
  adBreakDone?: () => void;
}) => void;

type PortalWindow = Window & {
  CrazyGames?: { SDK?: CrazyGamesSDKLike };
  PokiSDK?: PokiSDKLike;
  gdsdk?: GDSDKLike;
  GamePix?: GamePixSDKLike;
  YaGames?: YaGamesSDKLike;
  adBreak?: AdSenseBreakFn;
};

/**
 * Unified portal & ad-monetization adapter supporting:
 * - CrazyGames SDK v3
 * - Poki SDK
 * - GameDistribution (Azerion)
 * - GamePix
 * - Yandex Games
 * - Google AdSense H5 Games Ads
 * - Safe standalone no-op fallback (localhost / Vercel / itch.io)
 *
 * No external scripts are hard-loaded here so standalone builds stay clean and fast.
 * Include the target portal's official SDK script in `index.html` when publishing (see PORTAL_READINESS.md).
 */
export class AdManager {
  public provider: AdProvider = 'none';
  public hasActiveAd = false;
  public initialized = false;

  private yaSdk: YandexGamesInstanceLike | null = null;
  private gameplayActive = false;
  private lastInterstitialAt = 0;
  private firstRunAt = 0;
  private readonly interstitialCooldownMs = 75_000;
  private readonly initialGraceMs = 35_000;

  constructor(private readonly callbacks: AdManagerCallbacks) {}

  public get supportsRewarded(): boolean {
    return this.provider !== 'none';
  }

  public getStatus() {
    return {
      provider: this.provider,
      initialized: this.initialized,
      supportsRewarded: this.supportsRewarded,
      hasActiveAd: this.hasActiveAd,
      gameplayActive: this.gameplayActive,
    };
  }

  public async init(): Promise<AdProvider> {
    if (this.initialized) return this.provider;
    const w = window as PortalWindow;

    try {
      if (w.CrazyGames?.SDK) {
        if (w.CrazyGames.SDK.init) {
          await w.CrazyGames.SDK.init();
        }
        this.provider = 'crazygames';
      } else if (w.PokiSDK) {
        if (w.PokiSDK.init) {
          await w.PokiSDK.init();
        }
        this.provider = 'poki';
      } else if (w.gdsdk) {
        this.provider = 'gamedistribution';
      } else if (w.GamePix) {
        this.provider = 'gamepix';
      } else if (w.YaGames?.init) {
        this.yaSdk = await w.YaGames.init();
        this.provider = 'yandex';
      } else if (typeof w.adBreak === 'function') {
        this.provider = 'adsense';
      } else {
        this.provider = 'none';
      }
    } catch {
      this.provider = 'none';
    }

    this.initialized = true;
    this.firstRunAt = performance.now();
    return this.provider;
  }

  public gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    const w = window as PortalWindow;
    try {
      if (this.provider === 'crazygames') w.CrazyGames?.SDK?.game?.gameplayStart?.();
      else if (this.provider === 'poki') w.PokiSDK?.gameplayStart?.();
    } catch {
      // Non-fatal
    }
  }

  public gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    const w = window as PortalWindow;
    try {
      if (this.provider === 'crazygames') w.CrazyGames?.SDK?.game?.gameplayStop?.();
      else if (this.provider === 'poki') w.PokiSDK?.gameplayStop?.();
    } catch {
      // Non-fatal
    }
  }

  public happyTime(): void {
    const w = window as PortalWindow;
    try {
      if (this.provider === 'crazygames') w.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // Non-fatal
    }
  }

  public async showInterstitial(): Promise<boolean> {
    if (this.provider === 'none' || this.hasActiveAd) return false;
    const now = performance.now();
    if (now - this.firstRunAt < this.initialGraceMs) return false;
    if (this.lastInterstitialAt > 0 && now - this.lastInterstitialAt < this.interstitialCooldownMs) {
      return false;
    }

    this.lastInterstitialAt = now;
    return this.runAdGuard(async () => {
      const w = window as PortalWindow;
      switch (this.provider) {
        case 'crazygames':
          return new Promise<boolean>((resolve) => {
            const req = w.CrazyGames?.SDK?.ad?.requestAd;
            if (!req) return resolve(false);
            req('midgame', {
              adStarted: () => {},
              adFinished: () => resolve(true),
              adError: () => resolve(false),
            });
          });
        case 'poki':
          if (!w.PokiSDK?.commercialBreak) return false;
          await w.PokiSDK.commercialBreak();
          return true;
        case 'gamedistribution':
          if (!w.gdsdk?.showAd) return false;
          await w.gdsdk.showAd('interstitial');
          return true;
        case 'gamepix': {
          if (!w.GamePix?.interstitialAd) return false;
          const res = await w.GamePix.interstitialAd();
          return Boolean(res?.success);
        }
        case 'yandex':
          return new Promise<boolean>((resolve) => {
            const show = this.yaSdk?.adv?.showFullscreenAdv;
            if (!show) return resolve(false);
            show({
              callbacks: {
                onClose: (wasShown) => resolve(Boolean(wasShown)),
                onError: () => resolve(false),
              },
            });
          });
        case 'adsense':
          return new Promise<boolean>((resolve) => {
            const adBreak = w.adBreak;
            if (!adBreak) return resolve(false);
            let done = false;
            let timer = 0;
            const finish = (ok: boolean) => {
              if (done) return;
              done = true;
              if (timer) window.clearTimeout(timer);
              resolve(ok);
            };
            adBreak({
              type: 'next',
              name: 'restart-mission',
              beforeAd: () => {
                if (timer) {
                  window.clearTimeout(timer);
                  timer = 0;
                }
              },
              adBreakDone: () => finish(true),
            });
            timer = window.setTimeout(() => finish(false), 6000);
          });
        default:
          return false;
      }
    });
  }

  public async showRewarded(): Promise<boolean> {
    if (this.provider === 'none' || this.hasActiveAd) return false;
    return this.runAdGuard(async () => {
      const w = window as PortalWindow;
      switch (this.provider) {
        case 'crazygames':
          return new Promise<boolean>((resolve) => {
            const req = w.CrazyGames?.SDK?.ad?.requestAd;
            if (!req) return resolve(false);
            req('rewarded', {
              adStarted: () => {},
              adFinished: () => resolve(true),
              adError: () => resolve(false),
            });
          });
        case 'poki':
          if (!w.PokiSDK?.rewardedBreak) return false;
          return Boolean(await w.PokiSDK.rewardedBreak());
        case 'gamedistribution':
          if (!w.gdsdk?.showAd) return false;
          await w.gdsdk.showAd('rewarded');
          return true;
        case 'gamepix': {
          if (!w.GamePix?.rewardAd) return false;
          const res = await w.GamePix.rewardAd();
          return Boolean(res?.success);
        }
        case 'yandex':
          return new Promise<boolean>((resolve) => {
            const show = this.yaSdk?.adv?.showRewardedVideo;
            if (!show) return resolve(false);
            let rewarded = false;
            show({
              callbacks: {
                onRewarded: () => {
                  rewarded = true;
                },
                onClose: () => resolve(rewarded),
                onError: () => resolve(false),
              },
            });
          });
        case 'adsense':
          return new Promise<boolean>((resolve) => {
            const adBreak = w.adBreak;
            if (!adBreak) return resolve(false);
            let rewarded = false;
            let done = false;
            let timer = 0;
            const finish = (ok: boolean) => {
              if (done) return;
              done = true;
              if (timer) window.clearTimeout(timer);
              resolve(ok);
            };
            adBreak({
              type: 'reward',
              name: 'revive-run',
              beforeReward: (showAdFn) => {
                if (timer) {
                  window.clearTimeout(timer);
                  timer = 0;
                }
                showAdFn();
              },
              adViewed: () => {
                rewarded = true;
              },
              adDismissed: () => finish(false),
              adBreakDone: () => finish(rewarded),
            });
            timer = window.setTimeout(() => finish(rewarded), 8000);
          });
        default:
          return false;
      }
    });
  }

  private async runAdGuard(exec: () => Promise<boolean>): Promise<boolean> {
    this.hasActiveAd = true;
    const wasGameplay = this.gameplayActive;
    if (wasGameplay) this.gameplayStop();
    this.callbacks.onAdStart();
    try {
      return await exec();
    } catch {
      return false;
    } finally {
      this.hasActiveAd = false;
      this.callbacks.onAdEnd();
      if (wasGameplay) this.gameplayStart();
    }
  }
}
