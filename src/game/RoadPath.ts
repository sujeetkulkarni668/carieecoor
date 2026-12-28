import * as THREE from 'three';

export interface RoadSample {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3; // unit forward along road
  right: THREE.Vector3;   // unit right across road
  yaw: number;            // atan2(-tangent.x, -tangent.z) so rotation.y = yaw faces tangent
  halfWidth: number;
  curvature: number;
}

interface RoadNode {
  s: number;
  x: number;
  z: number;
  yaw: number;
  curvature: number;
}

/**
 * Generates an infinite, smooth procedurally curved highway spine using
 * arc-length parameterized nodes (every 10m) with smooth curvature transitions:
 * straight sections, gentle curves, sharp curves, and long sweeping turns.
 */
export class RoadPath {
  private readonly stepLen = 10;
  private readonly nodes: RoadNode[] = [];
  private targetCurvature = 0;
  private currentCurvature = 0;
  private sectionRemaining = 120; // start with a 120m straightaway

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.nodes.length = 0;
    this.targetCurvature = 0;
    this.currentCurvature = 0;
    this.sectionRemaining = 110;

    // Start at (0, 0) heading -Z (yaw = 0)
    this.nodes.push({ s: 0, x: 0, z: 0, yaw: 0, curvature: 0 });
    this.extendTo(800);
  }

  public extendTo(targetS: number): void {
    while (this.nodes[this.nodes.length - 1].s < targetS) {
      const prev = this.nodes[this.nodes.length - 1];
      this.sectionRemaining -= this.stepLen;

      if (this.sectionRemaining <= 0) {
        this.pickNextSection(prev.s);
      }

      // Smoothly interpolate curvature so there are never sudden snaps
      this.currentCurvature = THREE.MathUtils.lerp(
        this.currentCurvature,
        this.targetCurvature,
        0.18
      );

      const midYaw = prev.yaw + this.currentCurvature * (this.stepLen * 0.5);
      const nextYaw = prev.yaw + this.currentCurvature * this.stepLen;

      // Forward at yaw=0 is (0, -1), rotating by yaw around Y gives (-sin(yaw), -cos(yaw))
      const dx = -Math.sin(midYaw) * this.stepLen;
      const dz = -Math.cos(midYaw) * this.stepLen;

      this.nodes.push({
        s: prev.s + this.stepLen,
        x: prev.x + dx,
        z: prev.z + dz,
        yaw: nextYaw,
        curvature: this.currentCurvature,
      });
    }
  }

  private pickNextSection(currentS: number): void {
    const roll = Math.random();
    const dir = Math.random() < 0.5 ? 1 : -1;
    // Scale max curvature gently with distance, but keep all turns drivable
    const difficulty = Math.min(1, currentS / 2500);

    if (roll < 0.25) {
      // Straightaway
      this.targetCurvature = 0;
      this.sectionRemaining = 90 + Math.random() * 80;
    } else if (roll < 0.55) {
      // Gentle curve
      this.targetCurvature = dir * (0.0035 + Math.random() * 0.0025);
      this.sectionRemaining = 120 + Math.random() * 100;
    } else if (roll < 0.82) {
      // Long sweeping turn
      this.targetCurvature = dir * (0.006 + Math.random() * 0.003);
      this.sectionRemaining = 160 + Math.random() * 120;
    } else {
      // Sharp curve (still fair and drift-friendly)
      this.targetCurvature = dir * (0.0095 + difficulty * 0.0035);
      this.sectionRemaining = 80 + Math.random() * 60;
    }
  }

  public getHalfWidthAt(s: number): number {
    const clampedS = Math.max(0, s);
    const wave = 0.5 + 0.5 * Math.sin(clampedS * 0.0075);
    return 7.2 + wave * 3.4; // 7.2m to 10.6m
  }

  public sampleAt(s: number): RoadSample {
    if (s <= 0) {
      // Extrapolate straight behind s=0 for camera/start area
      return {
        s,
        pos: new THREE.Vector3(0, 0, -s),
        tangent: new THREE.Vector3(0, 0, -1),
        right: new THREE.Vector3(1, 0, 0),
        yaw: 0,
        halfWidth: this.getHalfWidthAt(0),
        curvature: 0,
      };
    }

    const lastS = this.nodes[this.nodes.length - 1].s;
    if (s + 300 > lastS) {
      this.extendTo(s + 600);
    }

    const idx = Math.min(
      this.nodes.length - 2,
      Math.max(0, Math.floor(s / this.stepLen))
    );
    const n0 = this.nodes[idx];
    const n1 = this.nodes[idx + 1];
    const t = THREE.MathUtils.clamp((s - n0.s) / this.stepLen, 0, 1);

    const x = THREE.MathUtils.lerp(n0.x, n1.x, t);
    const z = THREE.MathUtils.lerp(n0.z, n1.z, t);
    const yaw = THREE.MathUtils.lerp(n0.yaw, n1.yaw, t);
    const curvature = THREE.MathUtils.lerp(n0.curvature, n1.curvature, t);

    const tangent = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    return {
      s,
      pos: new THREE.Vector3(x, 0, z),
      tangent,
      right,
      yaw,
      halfWidth: this.getHalfWidthAt(s),
      curvature,
    };
  }

  /**
   * Converts road-relative (s, lateral) coordinates to world-space position.
   */
  public roadToWorld(s: number, lateral: number, y = 0): THREE.Vector3 {
    const sample = this.sampleAt(s);
    return new THREE.Vector3(
      sample.pos.x + sample.right.x * lateral,
      y,
      sample.pos.z + sample.right.z * lateral
    );
  }
}
