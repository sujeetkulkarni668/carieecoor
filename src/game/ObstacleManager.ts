import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { buildObstacleModel, ObstacleKind } from './models/PropModelBuilder';
import { BoxCollider } from './PhysicsCollision';
import { RoadPath } from './RoadPath';

export interface ActiveObstacle {
  kind: ObstacleKind;
  mesh: THREE.Group;
  s: number;
  lateral: number;
  pos: THREE.Vector3;
  yaw: number;
  halfExtents: THREE.Vector3;
  destroyed: boolean;
  damage: number;
}

const OBSTACLE_SPECS: Record<
  ObstacleKind,
  { halfExtents: THREE.Vector3; damage: number }
> = {
  barrel: {
    halfExtents: new THREE.Vector3(0.5, 0.65, 0.5),
    damage: 14,
  },
  barrier: {
    halfExtents: new THREE.Vector3(1.3, 0.5, 0.4),
    damage: 18,
  },
  roadblock: {
    halfExtents: new THREE.Vector3(1.7, 0.6, 0.45),
    damage: 22,
  },
  barricade: {
    halfExtents: new THREE.Vector3(1.35, 0.6, 0.35),
    damage: 15,
  },
  wreck: {
    halfExtents: new THREE.Vector3(1.0, 0.7, 2.05),
    damage: 26,
  },
  debris: {
    halfExtents: new THREE.Vector3(1.1, 0.45, 0.7),
    damage: 12,
  },
};

/**
 * Ground obstacles placed along the curved road.
 * Strictly indestructible by player bullets — must be dodged by steering!
 */
export class ObstacleManager {
  public readonly obstacles: ActiveObstacle[] = [];
  private readonly templates = new Map<ObstacleKind, THREE.Group>();
  private nextSpawnS = 80;

  private readonly beaconGeo = new THREE.SphereGeometry(0.14, 8, 8);
  private readonly beaconMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });

  constructor(private readonly scene: THREE.Scene) {}

  public async init(assets: AssetManager): Promise<void> {
    const kinds: ObstacleKind[] = [
      'barrel',
      'barrier',
      'roadblock',
      'barricade',
      'wreck',
      'debris',
    ];
    for (const k of kinds) {
      let model = await assets.loadGLB(`/assets/models/obstacle_${k}.glb`);
      if (!model) model = buildObstacleModel(k, assets.textures.hazardMap);
      this.templates.set(k, model);
    }
  }

  public reset(): void {
    for (const o of this.obstacles) {
      this.scene.remove(o.mesh);
    }
    this.obstacles.length = 0;
    this.nextSpawnS = 80;
  }

  public update(playerS: number, wave: number, roadPath: RoadPath): void {
    // Spawn ahead up to 260m along the curved road
    while (this.nextSpawnS < playerS + 260) {
      this.spawnFairRow(this.nextSpawnS, wave, roadPath);
      const spacing = Math.max(26, 44 - wave * 2.2) + Math.random() * 14;
      this.nextSpawnS += spacing;
    }

    // Cleanup passed or hit obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.destroyed || o.s < playerS - 24) {
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
      }
    }
  }

  /**
   * Procedurally spawns 1-2 obstacles aligned to the road curve while always
   * guaranteeing a >= 5.2m clear navigable corridor.
   */
  private spawnFairRow(s: number, wave: number, roadPath: RoadPath): void {
    const samp = roadPath.sampleAt(s);
    const safeUsableHalf = Math.max(2.6, samp.halfWidth - 1.4);
    const corridorCenter = (Math.random() * 2 - 1) * (safeUsableHalf - 2.6);
    const corridorHalf = 2.6;

    const kinds: ObstacleKind[] = [
      'barrel',
      'barrier',
      'barricade',
      'debris',
      'roadblock',
      'wreck',
    ];
    const count = wave >= 2 && Math.random() > 0.45 ? 2 : 1;

    for (let c = 0; c < count; c++) {
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const spec = OBSTACLE_SPECS[kind];
      const lat = (Math.random() * 2 - 1) * (safeUsableHalf - spec.halfExtents.x);

      if (Math.abs(lat - corridorCenter) < corridorHalf + spec.halfExtents.x) {
        continue;
      }

      const rowS = s + c * 4.0;
      const rowSamp = roadPath.sampleAt(rowS);
      const pos = new THREE.Vector3(
        rowSamp.pos.x + rowSamp.right.x * lat,
        0,
        rowSamp.pos.z + rowSamp.right.z * lat
      );

      const template = this.templates.get(kind);
      const mesh = template ? template.clone(true) : buildObstacleModel(kind);

      // Add high-visibility amber warning beacon on top for high-speed readability
      const beacon = new THREE.Mesh(this.beaconGeo, this.beaconMat);
      beacon.position.set(0, spec.halfExtents.y * 2 + 0.16, 0);
      mesh.add(beacon);

      mesh.position.copy(pos);
      mesh.rotation.y = rowSamp.yaw;
      this.scene.add(mesh);

      this.obstacles.push({
        kind,
        mesh,
        s: rowS,
        lateral: lat,
        pos,
        yaw: rowSamp.yaw,
        halfExtents: spec.halfExtents,
        destroyed: false,
        damage: spec.damage,
      });
    }
  }

  public getCollider(o: ActiveObstacle): BoxCollider {
    return {
      center: new THREE.Vector3(o.pos.x, o.pos.y + o.halfExtents.y, o.pos.z),
      halfExtents: o.halfExtents,
      rotationY: o.yaw,
    };
  }
}
