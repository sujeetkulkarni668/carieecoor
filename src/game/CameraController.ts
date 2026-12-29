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
    // 1.15x closer chase zoom relative to baseline 2d97cae (4.85m / 1.68m)
    this.currentPos.set(carPos.x, 1.62, carPos.z + 4.60);
    this.currentLook.set(carPos.x, 0.74, carPos.z - 17.5);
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

    // 1.15x closer third-person chase zoom relative to baseline 2d97cae:
    // Baseline cruise (139 km/h = 38.61 m/s) effective distance was 4.70 + 38.61/10 = 8.56m.
    // With followDist 4.50m and lerp stiffness 13.0, effective distance is ~7.47m (8.56 / 7.47 = 1.15x).
    const followDist = telemetry.nitroActive ? 5.05 : 4.50;
    const followHeight = telemetry.nitroActive ? 1.56 : 1.62;
    const lateralLag = THREE.MathUtils.clamp(-telemetry.lateralSpeed * 0.032, -0.50, 0.50);

    const { tangent, right } = telemetry.roadSample;

    const desiredPos = new THREE.Vector3(
      carPos.x - tangent.x * followDist + right.x * lateralLag,
      followHeight,
      carPos.z - tangent.z * followDist + right.z * lateralLag
    );
    const desiredLook = new THREE.Vector3(
      carPos.x + tangent.x * 17.5 + right.x * (telemetry.lateralSpeed * 0.020),
      0.74,
      carPos.z + tangent.z * 17.5 + right.z * (telemetry.lateralSpeed * 0.020)
    );

    this.currentPos.lerp(desiredPos, 1 - Math.exp(-13.0 * dt));
    this.currentLook.lerp(desiredLook, 1 - Math.exp(-15.5 * dt));

    camera.position.copy(this.currentPos);

    if (this.shakeIntensity > 0.005) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.42;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.32;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 4.0);
    }

    camera.lookAt(this.currentLook);
  }
}
