# Velocity Strike — Portal Upload & Monetization Guide

## Build & Upload Package
1. Run `npm run build` (or `node node_modules/vite/bin/vite.js build`).
2. Zip the **contents** of `dist/` (so `index.html` is at the zip root, not inside a nested `dist/` folder).
3. All asset loads now use relative paths (`./assets/...`), `vite.config.ts` sets `base: './'`, and the service worker skips registration inside embedded portal iframes (`window.self === window.top`).

## Enabling Ads for Your Chosen Portal
`src/game/ads/AdManager.ts` automatically detects and initializes whichever SDK script is present in `index.html`, handles gameplay start/stop, boss-kill `happytime`, audio muting/pausing during ads, midgame cooldowns (35 s initial grace, 75 s between breaks), and one rewarded revive per run (`Watch Ad — Revive`, hidden when no ad SDK is loaded).

Paste **one** official SDK `<script>` tag into `<head>` of `index.html` before building for that portal:

- **CrazyGames (SDK v3):**
  ```html
  <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
  ```
- **Poki:**
  ```html
  <script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>
  ```
- **GameDistribution (Azerion):**
  ```html
  <script>
    window["GD_OPTIONS"] = { gameId: "YOUR_GAME_ID" };
  </script>
  <script src="https://html5.api.gamedistribution.com/main.min.js"></script>
  ```
- **GamePix:**
  ```html
  <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"></script>
  ```
- **Yandex Games:**
  ```html
  <script src="/sdk.js"></script>
  ```
- **Google AdSense (H5 Games Ads, self-hosted):**
  Include your approved AdSense script and initialize `window.adsbygoogle = window.adsbygoogle || []` + `window.adBreak` per Google's H5 Games Ads documentation.

## Required Legal / Licensing Step Before Commercial Monetization
- **`public/assets/audio/bg_music.mp3`** (`3,465,717` bytes) has **no embedded author/license ID3 tags** (only `LAME3.100` encoder metadata). You **must** confirm you hold commercial monetization rights for this track — or replace it with a cleared royalty-free / CC0 track — before submitting to CrazyGames, Poki, GamePix, Lagged, Yandex, GameDistribution, or AdSense.
- All 3D models and procedural textures listed in `public/assets/asset-manifest.json` are project-owned original assets.
- Optional size trim: legacy unused models (`pickup_ammo.glb`, `pickup_shield.glb`, `obstacle_*.glb`) are still in `public/assets/models/` and can be removed later if you want a smaller zip archive.
