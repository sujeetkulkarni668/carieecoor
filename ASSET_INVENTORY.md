# Asset Inventory & Provenance — VELOCITY STRIKE

## Source Directory Audit

- **Inspected Directory**: `C:\Program Files\WindowsApps\A278AB0D.Asphalt9_54.1.0.0_x64__h6adky7gbf63m`
- **Observed Contents**:
  - Proprietary `.pack` archives (`gin.pack`, `lm.pack`, `main.pack`, `mdc.pack`, `mde.pack`, `prb.pack`, `sk.pack`, `so.pack`, `tex.pack`, `tex_lowres.pack`, `obb.pack`)
  - Game executables (`Asphalt9_gdk_x64_rtl.exe`, `gamelaunchhelper.exe`), runtime DLLs, and Microsoft Store app icons (`LogoFile480x480.png`, `SplashScreen.png`, etc.).
- **Compliance & Decision**:
  - Per project legal and technical restrictions, no proprietary archives were extracted, modified, or bypassed, and no copyrighted Asphalt 9 assets were reused.
  - All 3D models, PBR textures, UI styles, and Web Audio sound effects in **Velocity Strike** are **100% original** assets created specifically for this project.

## Asset Manifest (`public/assets/asset-manifest.json`)

| ID | Path | Format | Purpose | Source & License |
| --- | --- | --- | --- | --- |
| `player_hypercar` | `/assets/models/hypercar.glb` | GLB (glTF 2.0) | Metallic-blue hypercar with articulated wheels, steering pivots, hood guns, spoiler, exhausts | Original (`CarModelBuilder.ts`), Project-owned (MIT) |
| `enemy_combat` | `/assets/models/combat_drone.glb` | GLB (glTF 2.0) | Combat drone gunship | Original (`EnemyModelBuilder.ts`), Project-owned (MIT) |
| `enemy_surveillance` | `/assets/models/surveillance_drone.glb` | GLB (glTF 2.0) | Surveillance recon drone | Original (`EnemyModelBuilder.ts`), Project-owned (MIT) |
| `enemy_attack` | `/assets/models/attack_drone.glb` | GLB (glTF 2.0) | Aggressive interceptor attack drone | Original (`EnemyModelBuilder.ts`), Project-owned (MIT) |
| `enemy_helicopter` | `/assets/models/helicopter.glb` | GLB (glTF 2.0) | Military gunship helicopter with main & tail rotors | Original (`EnemyModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_barrel` | `/assets/models/obstacle_barrel.glb` | GLB (glTF 2.0) | Destructible explosive oil barrel | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_barrier` | `/assets/models/obstacle_barrier.glb` | GLB (glTF 2.0) | Concrete highway barrier | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_roadblock` | `/assets/models/obstacle_roadblock.glb` | GLB (glTF 2.0) | Steel highway roadblock | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_barricade` | `/assets/models/obstacle_barricade.glb` | GLB (glTF 2.0) | Construction barricade with beacon | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_wreck` | `/assets/models/obstacle_wreck.glb` | GLB (glTF 2.0) | Wrecked vehicle road hazard | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `obstacle_debris` | `/assets/models/obstacle_debris.glb` | GLB (glTF 2.0) | Concrete road debris cluster | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `pickup_ammo` | `/assets/models/pickup_ammo.glb` | GLB (glTF 2.0) | Ammunition crate pickup | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `pickup_nitro` | `/assets/models/pickup_nitro.glb` | GLB (glTF 2.0) | Nitro canister pickup | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `pickup_shield` | `/assets/models/pickup_shield.glb` | GLB (glTF 2.0) | Energy shield core pickup | Original (`PropModelBuilder.ts`), Project-owned (MIT) |
| `building_glass_tower` | `/assets/models/building_glass_tower.glb` | GLB (glTF 2.0) | Stepped glass curtain-wall skyscraper with recessed lobby & HVAC | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |
| `building_balcony_highrise` | `/assets/models/building_balcony_highrise.glb` | GLB (glTF 2.0) | Warm concrete and glass residential high-rise with balconies | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |
| `building_spire_tower` | `/assets/models/building_spire_tower.glb` | GLB (glTF 2.0) | Tapered landmark spire tower with 6 steel structural fins | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |
| `building_terrace_complex` | `/assets/models/building_terrace_complex.glb` | GLB (glTF 2.0) | Stepped sandstone-and-glass terrace hillside complex | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |
| `env_conifer_tree` | `/assets/models/conifer_tree.glb` | GLB (glTF 2.0) | Multi-branch 9-whorl alpine conifer pine tree | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |
| `env_cliff_rock` | `/assets/models/cliff_rock.glb` | GLB (glTF 2.0) | Terraced stratified cliff rock outcropping formation | Original (`EnvironmentModelBuilder.ts`), Project-owned (MIT) |

## Procedural Textures & Audio

- **Textures** (`src/game/AssetManager.ts`): Pixel-aligned 1024px asphalt albedo/roughness/normal/height/AO suite, stratified rock albedo/normal, architectural facade cool/warm/emissive/roughness/normal maps, carbon-fiber weave, micro-smooth paint normal, tire tread maps, crisp highway signage & curve chevrons, lush pine frond alpha cards, grass tufts, smoke sprite, treaded skid mark, and pure AO contact shadow generated at runtime via HTML5 Canvas.
- **Audio** (`src/game/AudioManager.ts`): All engine, nitro, drift, gunfire, impact, explosion, rotor, shield, collision, and UI sound effects synthesized in real time via Web Audio API.
