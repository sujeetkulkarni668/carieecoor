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
    this.currentPos.set(carPos.x, 1.56, carPos.z + 4.85);
    this.currentLook.set(carPos.x, 0.82, carPos.z - 19);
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

    // Low aggressive Asphalt-style chase framing: hero car fills lower-center, strong road perspective
    const followDist = telemetry.nitroActive ? 5.25 : 4.65;
    const followHeight = telemetry.nitroActive ? 1.50 : 1.56;
    const lateralLag = -telemetry.lateralSpeed * 0.048;

    const { tangent, right } = telemetry.roadSample;

    const desiredPos = new THREE.Vector3(
      carPos.x - tangent.x * followDist + right.x * lateralLag,
      followHeight,
      carPos.z - tangent.z * followDist + right.z * lateralLag
    );
    const desiredLook = new THREE.Vector3(
      carPos.x + tangent.x * 19 + right.x * (telemetry.lateralSpeed * 0.028),
      0.82,
      carPos.z + tangent.z * 19 + right.z * (telemetry.lateralSpeed * 0.028)
    );

    this.currentPos.lerp(desiredPos, 1 - Math.exp(-10 * dt));
    this.currentLook.lerp(desiredLook, 1 - Math.exp(-13 * dt));

    camera.position.copy(this.currentPos);

    if (this.shakeIntensity > 0.005) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.42;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.32;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 4.0);
    }

    camera.lookAt(this.currentLook);
  }
}
