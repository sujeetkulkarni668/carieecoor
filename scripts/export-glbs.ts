import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import fs from 'node:fs';
import path from 'node:path';
import { buildHypercarModel } from '../src/game/models/CarModelBuilder.ts';
import { buildEnemyModel, type EnemyType } from '../src/game/models/EnemyModelBuilder.ts';
import {
  buildObstacleModel,
  buildPickupModel,
  type ObstacleKind,
  type PickupKind,
} from '../src/game/models/PropModelBuilder.ts';
import {
  buildBuildingModel,
  buildCliffRockModel,
  buildConiferTreeModel,
  type BuildingStyle,
} from '../src/game/models/EnvironmentModelBuilder.ts';

if (typeof globalThis.FileReader === 'undefined') {
  (globalThis as unknown as { FileReader: unknown }).FileReader = class FileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onload: ((ev: unknown) => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
        this.onload?.({ target: this });
      });
    }
    readAsDataURL(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        this.onloadend?.();
        this.onload?.({ target: this });
      });
    }
  };
}

const outDir = path.resolve('public/assets/models');
fs.mkdirSync(outDir, { recursive: true });

const exporter = new GLTFExporter();

interface ManifestEntry {
  id: string;
  path: string;
  format: string;
  purpose: string;
  source: string;
  license: string;
  sizeBytes: number;
}

const manifest: ManifestEntry[] = [];

async function exportModel(
  id: string,
  filename: string,
  purpose: string,
  group: import('three').Group
) {
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true }
    );
  });
  const outPath = path.join(outDir, filename);
  const bytes = Buffer.from(buffer);
  fs.writeFileSync(outPath, bytes);
  manifest.push({
    id,
    path: `/assets/models/${filename}`,
    format: 'GLB (glTF 2.0 Binary)',
    purpose,
    source: 'Original procedural 3D geometry created for Velocity Strike',
    license: 'Original / Project-owned (MIT)',
    sizeBytes: bytes.byteLength,
  });
  console.log(`Exported ${filename} (${bytes.byteLength} bytes)`);
}

await exportModel(
  'player_hypercar',
  'hypercar.glb',
  'Player metallic-blue performance hypercar with articulated wheels, steering pivots, hood guns, spoiler, and exhausts',
  buildHypercarModel()
);

const enemyTypes: [EnemyType, string][] = [
  ['combat', 'Combat drone gunship'],
  ['surveillance', 'Surveillance recon drone'],
  ['attack', 'Aggressive interceptor attack drone'],
  ['helicopter', 'Military gunship helicopter with main and tail rotors'],
];
for (const [type, purpose] of enemyTypes) {
  await exportModel(
    `enemy_${type}`,
    `${type === 'helicopter' ? 'helicopter' : `${type}_drone`}.glb`,
    purpose,
    buildEnemyModel(type)
  );
}

const obstacleKinds: [ObstacleKind, string][] = [
  ['barrel', 'Explosive / oil barrel road obstacle'],
  ['barrier', 'Concrete highway barrier'],
  ['roadblock', 'Steel highway roadblock'],
  ['barricade', 'Construction barricade with warning beacon'],
  ['wreck', 'Wrecked vehicle road hazard'],
  ['debris', 'Concrete road debris cluster'],
];
for (const [kind, purpose] of obstacleKinds) {
  await exportModel(
    `obstacle_${kind}`,
    `obstacle_${kind}.glb`,
    purpose,
    buildObstacleModel(kind)
  );
}

const pickupKinds: [PickupKind, string][] = [
  ['ammo', 'Ammunition crate pickup'],
  ['nitro', 'Nitro canister pickup'],
  ['shield', 'Energy shield core pickup'],
];
for (const [kind, purpose] of pickupKinds) {
  await exportModel(
    `pickup_${kind}`,
    `pickup_${kind}.glb`,
    purpose,
    buildPickupModel(kind)
  );
}

const buildingStyles: [BuildingStyle, string][] = [
  ['glass_tower', 'Stepped glass curtain-wall skyscraper with recessed lobby, structural belt truss, and rooftop HVAC'],
  ['balcony_highrise', 'Warm concrete and glass residential high-rise with protruding slab balconies and balustrades'],
  ['spire_tower', 'Tapered landmark spire tower with 6 exterior steel fins and observation decks'],
  ['terrace_complex', 'Stepped terrace modern hillside complex with warm sandstone podium and overhangs'],
];
for (const [style, purpose] of buildingStyles) {
  await exportModel(
    `building_${style}`,
    `building_${style}.glb`,
    purpose,
    buildBuildingModel(style)
  );
}

await exportModel(
  'env_conifer_tree',
  'conifer_tree.glb',
  'Multi-branch conifer pine tree with wooden limbs and foliage cards',
  buildConiferTreeModel()
);

await exportModel(
  'env_cliff_rock',
  'cliff_rock.glb',
  'Multi-octave displaced stratified cliff rock',
  buildCliffRockModel()
);

const manifestPath = path.resolve('public/assets/asset-manifest.json');
fs.writeFileSync(
  manifestPath,
  JSON.stringify(
    {
      project: 'Velocity Strike',
      generatedAt: new Date().toISOString(),
      sourceAudit: {
        inspectedDirectory:
          'C:\\Program Files\\WindowsApps\\A278AB0D.Asphalt9_54.1.0.0_x64__h6adky7gbf63m',
        finding:
          'Contains proprietary .pack archives and executables belonging to Asphalt 9. Per legal and technical restrictions, no proprietary archives were extracted or reused. All assets in Velocity Strike are 100% original.',
      },
      assets: manifest,
    },
    null,
    2
  )
);
console.log(`Wrote manifest: ${manifestPath}`);
