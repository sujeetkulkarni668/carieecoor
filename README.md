# VELOCITY STRIKE

**Velocity Strike** is a 3D arcade car-combat survival game built with **Three.js**, **TypeScript**, **GLTF/GLB** models, physically based rendering (PBR), and **Web Audio API** synthesized sound.

## Features

- **Metallic-Blue Performance Hypercar**: Sculpted aerodynamic bodywork, carbon-fiber front splitter & rear diffuser, tinted cockpit glass, side mirrors, active rear spoiler, LED headlights/taillights, dual rear nitro exhausts, 4 separate wheels with front steering pivots and brake calipers, and dual hood-mounted autocannons.
- **Arcade Driving & Drift Physics**: Automatic forward acceleration with wave-based speed scaling, smooth free-width steering (no fixed 3-lane snapping), drifting with lateral slip, tire smoke, skid marks, nitro charging, and road narrowing pressure.
- **Combat & Weapons**: Dual world-space hood autocannons with muzzle flashes, swept projectile hit detection, ammo capacity, auto-reload, and destructible oil barrels.
- **4 Aerial Enemy Types**: Combat Drones, Surveillance Drones, Attack Drones, and Military Gunship Helicopters with distinct AI movement, rotor animations, world-space attacks, health, and explosions.
- **Obstacles & Pickups**: Concrete barriers, roadblocks, construction barricades, wrecked vehicles, road debris, and explosive barrels, plus Ammo, Nitro, and Shield pickups. Fair procedural placement always guarantees a navigable corridor.
- **Continuous 3D Highway**: Seamlessly recycled 8-segment highway featuring modern skyscrapers, distant mountains, overhead gantries, streetlights, highway bridges, and illuminated tunnels.
- **Web Audio API Synthesizer**: Procedural engine idle/acceleration, nitro whoosh, drift tire screech, gunfire, bullet impacts, explosions, rotor pulses, shield activation/break, collisions, and UI feedback with volume/mute controls.

## Controls

| Action | Default Key(s) |
| --- | --- |
| Steer Left | `A` / `ArrowLeft` |
| Steer Right | `D` / `ArrowRight` |
| Boost Speed | `W` / `ArrowUp` |
| Drift / Brake | `S` / `ArrowDown` |
| Fire Autocannons | `Space` |
| Activate Nitro | `Shift` |
| Activate Shield | `E` |
| Pause / Resume | `Escape` |

All controls can be rebound in the Main Menu.

## Installation & Launch

### Prerequisites
- **Node.js** 20+ (tested on Node v22.18.0) and **npm** 10+

### Setup & Run
```bash
npm install
npm run dev
```
Open `http://localhost:5173` in a modern WebGL2-capable browser (Chrome, Edge, Firefox).

### Production Build
```bash
npm run build
npm run preview
```

### Regenerating GLB Assets
```bash
node --experimental-strip-types scripts/export-glbs.ts
```

## Project Structure

- `src/game/Game.ts` — Main loop, state transitions, and system coordination
- `src/game/SceneManager.ts` — WebGLRenderer, ACESFilmicToneMapping, PMREM environment, lighting, fog
- `src/game/AssetManager.ts` — GLTF/GLB loader, manifest loader, procedural PBR texture generator
- `src/game/PlayerCar.ts` — Hypercar rig, wheel spin, steering pivots, suspension, shield dome
- `src/game/VehicleController.ts` — Driving, free-width steering, drift physics, nitro, road bounds
- `src/game/CameraController.ts` — Third-person chase camera with dynamic FOV and impact shake
- `src/game/CombatSystem.ts` — World-space dual guns, swept-segment hit detection, ammo/reload
- `src/game/EnemyManager.ts` — 4 enemy AI types, wave progression, HUD target markers
- `src/game/ObstacleManager.ts` — Fair procedural road obstacles and destructible barrels
- `src/game/PickupManager.ts` — Ammo, Nitro, and Shield pickups
- `src/game/PhysicsCollision.ts` — Oriented box vs AABB, swept segment vs sphere, sphere vs sphere
- `src/game/WorldEnvironment.ts` — Continuous procedural highway, narrowing, bridges, tunnels, city
- `src/game/VFXManager.ts` — Pooled particles, nitro flames, tire smoke, skid marks, shockwave
- `src/game/AudioManager.ts` — Web Audio API procedural sound synthesizer
- `src/game/UIManager.ts` — Arcade HUD, main menu, rebindable controls, audio settings, pause, game over
