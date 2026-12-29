import * as THREE from 'three';
import { CompoundCollider, WorldShape } from './PhysicsCollision';

interface ContactMark {
  mesh: THREE.Mesh;
  timer: number;
}

/**
 * Toggleable wireframe collision debugger (`F3` or `game.setCollisionDebug(true)`).
 * Zero overhead when disabled (all helper meshes hidden and skipped).
 */
export class CollisionDebugRenderer {
  public enabled = false;
  public readonly group = new THREE.Group();

  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly boxEdges = new THREE.EdgesGeometry(this.boxGeo);
  private readonly sphereGeo = new THREE.SphereGeometry(1, 14, 10);
  private readonly cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
  private readonly cylEdges = new THREE.EdgesGeometry(this.cylGeo, 20);
  private readonly contactGeo = new THREE.OctahedronGeometry(0.24, 0);

  private readonly matPlayer = new THREE.LineBasicMaterial({ color: 0x00f0ff, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly matEnemy = new THREE.LineBasicMaterial({ color: 0xff3366, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly matObstacle = new THREE.LineBasicMaterial({ color: 0xffaa00, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly matPickup = new THREE.LineBasicMaterial({ color: 0x00ff88, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly matThreat = new THREE.LineBasicMaterial({ color: 0xff6600, depthTest: false, transparent: true, opacity: 0.9 });
  private readonly matProj = new THREE.LineBasicMaterial({ color: 0xffff44, depthTest: false, transparent: true, opacity: 0.85 });
  private readonly matContact = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 });

  private readonly boxPool: THREE.LineSegments[] = [];
  private readonly spherePool: THREE.LineSegments[] = [];
  private readonly cylPool: THREE.LineSegments[] = [];
  private readonly rayPool: THREE.Line[] = [];
  private readonly contactMarks: ContactMark[] = [];

  private boxUsed = 0;
  private sphereUsed = 0;
  private cylUsed = 0;
  private rayUsed = 0;

  private readonly _mat4 = new THREE.Matrix4();
  private readonly _quat = new THREE.Quaternion();
  private readonly _wireSphereEdges = new THREE.EdgesGeometry(this.sphereGeo, 12);

  constructor(private readonly scene: THREE.Scene) {
    this.group.visible = false;
    this.group.renderOrder = 999;
    this.scene.add(this.group);

    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(this.contactGeo, this.matContact);
      m.visible = false;
      m.renderOrder = 1000;
      this.group.add(m);
      this.contactMarks.push({ mesh: m, timer: 0 });
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
    if (!enabled) {
      this.hideAllPools();
    }
  }

  public recordContact(point: THREE.Vector3): void {
    if (!this.enabled) return;
    const slot =
      this.contactMarks.find((c) => c.timer <= 0) ?? this.contactMarks[0];
    slot.mesh.position.copy(point);
    slot.mesh.visible = true;
    slot.timer = 0.55;
  }

  public beginFrame(dt: number): void {
    if (!this.enabled) return;
    this.boxUsed = 0;
    this.sphereUsed = 0;
    this.cylUsed = 0;
    this.rayUsed = 0;

    for (const cm of this.contactMarks) {
      if (cm.timer > 0) {
        cm.timer -= dt;
        cm.mesh.scale.setScalar(0.8 + cm.timer * 1.1);
        if (cm.timer <= 0) cm.mesh.visible = false;
      }
    }
  }

  public drawCompound(
    col: CompoundCollider,
    kind: 'player' | 'enemy' | 'obstacle' | 'pickup' | 'threat'
  ): void {
    if (!this.enabled || !col.enabled) return;
    const mat =
      kind === 'player'
        ? this.matPlayer
        : kind === 'enemy'
        ? this.matEnemy
        : kind === 'obstacle'
        ? this.matObstacle
        : kind === 'pickup'
        ? this.matPickup
        : this.matThreat;
    for (let i = 0; i < col.shapes.length; i++) {
      this.drawShape(col.shapes[i], mat);
    }
  }

  public drawTrajectory(p0: THREE.Vector3, p1: THREE.Vector3, radius: number): void {
    if (!this.enabled) return;
    let line = this.rayPool[this.rayUsed];
    if (!line) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      line = new THREE.Line(geo, this.matProj);
      line.renderOrder = 999;
      this.group.add(line);
      this.rayPool.push(line);
    }
    this.rayUsed++;
    const pos = line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, p0.x, p0.y, p0.z);
    pos.setXYZ(1, p1.x, p1.y, p1.z);
    pos.needsUpdate = true;
    line.visible = true;

    this.drawSphere(p1, radius, this.matProj);
  }

  private drawShape(sh: WorldShape, mat: THREE.LineBasicMaterial): void {
    if (sh.kind === 'obb') {
      let mesh = this.boxPool[this.boxUsed];
      if (!mesh) {
        mesh = new THREE.LineSegments(this.boxEdges, mat);
        mesh.renderOrder = 999;
        this.group.add(mesh);
        this.boxPool.push(mesh);
      }
      this.boxUsed++;
      mesh.material = mat;
      mesh.position.copy(sh.center);
      this._mat4.makeBasis(sh.axisX, sh.axisY, sh.axisZ);
      this._quat.setFromRotationMatrix(this._mat4);
      mesh.quaternion.copy(this._quat);
      mesh.scale.set(sh.halfExtents.x * 2, sh.halfExtents.y * 2, sh.halfExtents.z * 2);
      mesh.visible = true;
    } else if (sh.kind === 'sphere') {
      this.drawSphere(sh.center, sh.radius, mat);
    } else {
      let mesh = this.cylPool[this.cylUsed];
      if (!mesh) {
        mesh = new THREE.LineSegments(this.cylEdges, mat);
        mesh.renderOrder = 999;
        this.group.add(mesh);
        this.cylPool.push(mesh);
      }
      this.cylUsed++;
      mesh.material = mat;
      mesh.position.copy(sh.center);
      mesh.quaternion.identity();
      mesh.scale.set(sh.radius, sh.halfHeight * 2, sh.radius);
      mesh.visible = true;
    }
  }

  private drawSphere(
    center: THREE.Vector3,
    radius: number,
    mat: THREE.LineBasicMaterial
  ): void {
    let mesh = this.spherePool[this.sphereUsed];
    if (!mesh) {
      mesh = new THREE.LineSegments(this._wireSphereEdges, mat);
      mesh.renderOrder = 999;
      this.group.add(mesh);
      this.spherePool.push(mesh);
    }
    this.sphereUsed++;
    mesh.material = mat;
    mesh.position.copy(center);
    mesh.quaternion.identity();
    mesh.scale.setScalar(radius);
    mesh.visible = true;
  }

  public endFrame(): void {
    if (!this.enabled) return;
    for (let i = this.boxUsed; i < this.boxPool.length; i++) this.boxPool[i].visible = false;
    for (let i = this.sphereUsed; i < this.spherePool.length; i++) this.spherePool[i].visible = false;
    for (let i = this.cylUsed; i < this.cylPool.length; i++) this.cylPool[i].visible = false;
    for (let i = this.rayUsed; i < this.rayPool.length; i++) this.rayPool[i].visible = false;
  }

  private hideAllPools(): void {
    this.boxPool.forEach((m) => (m.visible = false));
    this.spherePool.forEach((m) => (m.visible = false));
    this.cylPool.forEach((m) => (m.visible = false));
    this.rayPool.forEach((m) => (m.visible = false));
    this.contactMarks.forEach((m) => {
      m.timer = 0;
      m.mesh.visible = false;
    });
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.boxGeo.dispose();
    this.boxEdges.dispose();
    this.sphereGeo.dispose();
    this._wireSphereEdges.dispose();
    this.cylGeo.dispose();
    this.cylEdges.dispose();
    this.contactGeo.dispose();
    this.matPlayer.dispose();
    this.matEnemy.dispose();
    this.matObstacle.dispose();
    this.matPickup.dispose();
    this.matThreat.dispose();
    this.matProj.dispose();
    this.matContact.dispose();
  }
}
