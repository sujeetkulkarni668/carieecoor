import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { buildObstacleModel, ObstacleKind } from './models/PropModelBuilder';
import {
  BoxCollider,
  CollisionLayer,
  CompoundCollider,
  LocalShapeDef,
  SpatialHashGrid,
} from './PhysicsCollision';
import { RoadPath } from './RoadPath';

export interface ActiveObstacle {
  kind: ObstacleKind;
  mesh: THREE.Group;
  s: number;
  lateral: number;
  pos: THREE.Vector3;
  yaw: number;
  halfExtents: THREE.Vector3;
  collider: CompoundCollider;
  destroyed: boolean;
  damage: number;
}

interface ObstacleSpec {
  shapes: readonly LocalShapeDef[];
  maxX: number;
  topY: number;
  halfExtents: THREE.Vector3;
  damage: number;
}

/**
 * Exact shape-fitted compound colliders matching PropModelBuilder.ts dimensions:
 * - barrel: vertical cylinder (eliminates phantom square corners!)
 * - barrier: sloped 2-tier New Jersey profile
 * - roadblock: wide concrete foot + narrower upper steel wall
 * - barricade: twin legs + thin crossbeam + upper warning board (open air between legs!)
 * - wreck: sedan hull + narrower cabin greenhouse
 * - debris: 4 irregular concrete chunks matched as individual spheres
 */
const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  barrel: {
    shapes: [
      { kind: 'cylinder', offset: [0, 0.6, 0], radius: 0.465, halfHeight: 0.6 },
    ],
    maxX: 0.465,
    topY: 1.2,
    halfExtents: new THREE.Vector3(0.465, 0.6, 0.465),
    damage: 14,
  },
  barrier: {
    shapes: [
      { kind: 'obb', offset: [0, 0.17, 0], halfExtents: [1.3, 0.17, 0.38] },
      { kind: 'obb', offset: [0, 0.65, 0], halfExtents: [1.3, 0.32, 0.18] },
    ],
    maxX: 1.3,
    topY: 0.97,
    halfExtents: new THREE.Vector3(1.3, 0.49, 0.38),
    damage: 18,
  },
  roadblock: {
    shapes: [
      { kind: 'obb', offset: [0, 0.12, 0], halfExtents: [1.73, 0.12, 0.48] },
      { kind: 'obb', offset: [0, 0.62, 0], halfExtents: [1.68, 0.48, 0.34] },
    ],
    maxX: 1.73,
    topY: 1.1,
    halfExtents: new THREE.Vector3(1.73, 0.55, 0.48),
    damage: 22,
  },
  barricade: {
    shapes: [
      { kind: 'obb', offset: [-1.1, 0.55, 0], halfExtents: [0.09, 0.55, 0.36] },
      { kind: 'obb', offset: [1.1, 0.55, 0], halfExtents: [0.09, 0.55, 0.36] },
      { kind: 'obb', offset: [0, 0.82, 0], halfExtents: [1.38, 0.22, 0.08] },
      { kind: 'obb', offset: [0, 0.38, 0], halfExtents: [1.28, 0.09, 0.07] },
    ],
    maxX: 1.38,
    topY: 1.1,
    halfExtents: new THREE.Vector3(1.38, 0.55, 0.36),
    damage: 15,
  },
  wreck: {
    shapes: [
      { kind: 'obb', offset: [0, 0.44, 0], halfExtents: [0.96, 0.34, 2.08] },
      { kind: 'obb', offset: [0, 1.02, 0.02], halfExtents: [0.9, 0.26, 1.15] },
    ],
    maxX: 0.96,
    topY: 1.28,
    halfExtents: new THREE.Vector3(0.96, 0.64, 2.08),
    damage: 26,
  },
  debris: {
    shapes: [
      { kind: 'sphere', offset: [-0.825, 0.29, -0.3], radius: 0.52 },
      { kind: 'sphere', offset: [-0.275, 0.31, 0.0], radius: 0.68 },
      { kind: 'sphere', offset: [0.275, 0.29, 0.3], radius: 0.52 },
      { kind: 'sphere', offset: [0.825, 0.31, -0.3], radius: 0.68 },
    ],
    maxX: 1.5,
    topY: 0.72,
    halfExtents: new THREE.Vector3(1.5, 0.46, 0.8),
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
  private readonly spatialGrid = new SpatialHashGrid<ActiveObstacle>(8);
  private nextSpawnS = 80;

  private readonly beaconGeo = new THREE.SphereGeometry(0.14, 10, 10);
  private readonly beaconMat = new THREE.MeshBasicMaterial({ color: 0xffb326 });
  private readonly haloTex: THREE.CanvasTexture;

  constructor(private readonly scene: THREE.Scene) {
    this.haloTex = this.createBeaconHaloTexture();
  }

  private createBeaconHaloTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const h = size * 0.5;
    const g = ctx.createRadialGradient(h, h, 2, h, h, h);
    g.addColorStop(0.0, 'rgba(255, 195, 70, 0.90)');
    g.addColorStop(0.32, 'rgba(255, 138, 18, 0.42)');
    g.addColorStop(1.0, 'rgba(255, 100, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public async init(assets: AssetManager): Promise<void> {
    // Build obstacles directly from PropModelBuilder so high-contrast safety amber/orange
    // striping, bevels, and emissive edge markers stay crisp across tunnels & night scenes.
    const kinds: ObstacleKind[] = [
      'barrel',
      'barrier',
      'roadblock',
      'barricade',
      'wreck',
      'debris',
    ];
    for (const k of kinds) {
      this.templates.set(k, buildObstacleModel(k, assets.textures.hazardMap));
    }
  }

  public reset(): void {
    for (const o of this.obstacles) {
      this.scene.remove(o.mesh);
    }
    this.obstacles.length = 0;
    this.nextSpawnS = 80;
  }

  public update(
    playerS: number,
    wave: number,
    roadPath: RoadPath,
    timeSec = 0
  ): void {
    // Spawn ahead up to 260m along the curved road
    while (this.nextSpawnS < playerS + 260) {
      this.spawnFairRow(this.nextSpawnS, wave, roadPath);
      const spacing = Math.max(26, 44 - wave * 2.2) + Math.random() * 14;
      this.nextSpawnS += spacing;
    }

    // Restrained beacon pulse so obstacles pop cleanly at high speed & in dark tunnels
    const pulse = 0.72 + Math.sin(timeSec * 6.5) * 0.28;

    // Cleanup passed or hit obstacles and refresh broad-phase spatial hash
    this.spatialGrid.clear();
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.destroyed || o.s < playerS - 24) {
        o.collider.enabled = false;
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
      } else {
        const halo = o.mesh.getObjectByName('obstacle_halo') as THREE.Sprite | undefined;
        if (halo) {
          (halo.material as THREE.SpriteMaterial).opacity = 0.56 * pulse;
        }
        this.spatialGrid.insert(o, o.collider.broadCenter, o.collider.broadRadius);
      }
    }
  }

  /**
   * Stage A broad-phase query returning only obstacles whose spatial cells intersect
   * the player's broad bounding volume. Narrow-phase compound test confirms contact.
   */
  public queryNearby(
    center: THREE.Vector3,
    radius: number,
    out: ActiveObstacle[]
  ): ActiveObstacle[] {
    return this.spatialGrid.queryAABB(
      center.x - radius,
      center.x + radius,
      center.z - radius,
      center.z + radius,
      out
    );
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
      const lat = (Math.random() * 2 - 1) * (safeUsableHalf - spec.maxX);

      if (Math.abs(lat - corridorCenter) < corridorHalf + spec.maxX) {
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

      // Add restrained amber warning beacon + soft halo for high-speed tunnel/night readability
      const beacon = new THREE.Mesh(this.beaconGeo, this.beaconMat);
      beacon.position.set(0, spec.topY + 0.16, 0);
      mesh.add(beacon);

      const haloMat = new THREE.SpriteMaterial({
        map: this.haloTex,
        color: 0xffaa28,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: true,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.name = 'obstacle_halo';
      halo.scale.set(1.45, 1.45, 1);
      halo.position.set(0, spec.topY + 0.16, 0);
      mesh.add(halo);

      mesh.position.copy(pos);
      mesh.rotation.y = rowSamp.yaw;
      this.scene.add(mesh);

      const collider = new CompoundCollider(
        spec.shapes,
        CollisionLayer.OBSTACLE,
        CollisionLayer.PLAYER
      );
      collider.syncFromPosYaw(pos, rowSamp.yaw);

      this.obstacles.push({
        kind,
        mesh,
        s: rowS,
        lateral: lat,
        pos,
        yaw: rowSamp.yaw,
        halfExtents: spec.halfExtents,
        collider,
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
