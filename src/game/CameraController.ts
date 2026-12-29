import * as THREE from 'three';
import { VehicleTelemetry } from './VehicleController';

export class CameraController {
  private currentPos = new THREE.Vector3(0, 1.8, 5.2);
  private currentLook = new THREE.Vector3(0, 0.85, -18);
  private shakeIntensity = 0;

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(1.0, this.shakeIntensity + amount);
  }

  public reset(carPos: THREE.Vector3): void {
    // 1.25x closer chase zoom while keeping the entire car + wheels framed even at 0 km/h
    this.currentPos.set(carPos.x, 1.56, carPos.z + 4.55);
    this.currentLook.set(carPos.x, 0.68, carPos.z - 16.0);
    this.shakeIntensity = 0;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    carPos: THREE.Vector3,
    telemetry: VehicleTelemetry
  ): void {
    const speedRatio = THREE.MathUtils.clamp((telemetry.forwardSpeed - 30) / 55, 0, 1);
    const targetFov = 62 + speedRatio * 10 + (telemetry.nitroActive ? 8 : 0);
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-7 * dt));
    camera.updateProjectionMatrix();

    // True 1.25x closer third-person chase zoom across ALL speeds:
    // Old effective distance at cruise (139 km/h = 38.6 m/s) was 4.70 + 38.6/10 = 8.56m.
    // New followDist 4.50m + stiffer lerp (18) yields ~6.64m at 139 km/h (~1.29x closer!)
    // while keeping the entire hypercar + wheels framed cleanly at 0 km/h, drifting & mobile.
    const followDist = telemetry.nitroActive ? 4.95 : 4.50;
    const followHeight = telemetry.nitroActive ? 1.52 : 1.58;
    const lateralLag = THREE.MathUtils.clamp(-telemetry.lateralSpeed * 0.024, -0.42, 0.42);

    const { tangent, right } = telemetry.roadSample;

    const desiredPos = new THREE.Vector3(
      carPos.x - tangent.x * followDist + right.x * lateralLag,
      followHeight,
      carPos.z - tangent.z * followDist + right.z * lateralLag
    );
    const desiredLook = new THREE.Vector3(
      carPos.x + tangent.x * 16.0 + right.x * (telemetry.lateralSpeed * 0.016),
      0.68,
      carPos.z + tangent.z * 16.0 + right.z * (telemetry.lateralSpeed * 0.016)
    );

    this.currentPos.lerp(desiredPos, 1 - Math.exp(-18.0 * dt));
    this.currentLook.lerp(desiredLook, 1 - Math.exp(-18.0 * dt));

    camera.position.copy(this.currentPos);

    if (this.shakeIntensity > 0.005) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.42;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.32;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 4.0);
    }

    camera.lookAt(this.currentLook);
  }
}
