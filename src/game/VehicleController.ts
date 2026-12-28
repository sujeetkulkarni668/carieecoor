import * as THREE from 'three';
import { GameState } from './GameState';
import { UnifiedInputFrame } from './input/DesktopInputController';
import { RoadPath, RoadSample } from './RoadPath';

export interface VehicleTelemetry {
  s: number;
  lateral: number;
  roadYaw: number;
  forwardSpeed: number;
  speedKmh: number;
  lateralSpeed: number;
  steerAngle: number;
  driftAngle: number;
  drifting: boolean;
  genuineDriftActive: boolean;
  nitroActive: boolean;
  lateralAccel: number;
  longAccel: number;
  roadSample: RoadSample;
}

export class VehicleController {
  public s = 0;
  public lateral = 0;
  public position = new THREE.Vector3(0, 0, 0);
  public roadYaw = 0;

  public forwardSpeed = 38;
  public lateralSpeed = 0;
  public steerAngle = 0;
  public driftAngle = 0;
  public drifting = false;
  private driftSustainedTime = 0;

  private prevLateralSpeed = 0;
  private prevForwardSpeed = 38;
  private lastNitroActive = false;
  private nitroLatchTimer = 0;

  public reset(roadPath: RoadPath): void {
    this.s = 0;
    this.lateral = 0;
    this.forwardSpeed = 38;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.driftAngle = 0;
    this.drifting = false;
    this.driftSustainedTime = 0;
    this.prevLateralSpeed = 0;
    this.prevForwardSpeed = 38;
    this.lastNitroActive = false;
    this.nitroLatchTimer = 0;
    const samp = roadPath.sampleAt(0);
    this.position.copy(samp.pos);
    this.roadYaw = samp.yaw;
  }

  public triggerNitroBurst(duration = 2.6): void {
    this.nitroLatchTimer = Math.max(this.nitroLatchTimer, duration);
  }

  public applyImpactImpulse(
    worldNormalX: number,
    worldNormalZ: number,
    roadSample: RoadSample,
    speedLossFactor = 0.62
  ): void {
    this.forwardSpeed = Math.max(18, this.forwardSpeed * speedLossFactor);
    const latPush =
      worldNormalX * roadSample.right.x + worldNormalZ * roadSample.right.z;
    this.lateralSpeed += latPush * 13;
  }

  public update(
    dt: number,
    state: GameState,
    roadPath: RoadPath,
    input: UnifiedInputFrame,
    onNitroStart: () => void
  ): VehicleTelemetry {
    const steerInput = THREE.MathUtils.clamp(input.steerInput, -1, 1);

    if (this.nitroLatchTimer > 0) {
      this.nitroLatchTimer = Math.max(0, this.nitroLatchTimer - dt);
    }

    const wantsNitro = input.nitroHeld || this.nitroLatchTimer > 0;
    if (wantsNitro && state.nitro > 1.5) {
      state.nitroActive = true;
      state.nitro = Math.max(0, state.nitro - dt * 24);
      if (!this.lastNitroActive) {
        onNitroStart();
      }
      if (state.nitro <= 0.5) {
        this.nitroLatchTimer = 0;
      }
    } else {
      state.nitroActive = false;
      if (state.nitro <= 1.5) this.nitroLatchTimer = 0;
    }
    this.lastNitroActive = state.nitroActive;

    const waveBonus = Math.min(20, (state.wave - 1) * 2.4);
    let targetSpeed = 40 + waveBonus;
    if (input.accelerateHeld) targetSpeed += 12;
    if (input.driftBrakeHeld) targetSpeed -= 7;
    if (state.nitroActive) targetSpeed += 28;

    const accelRate = state.nitroActive
      ? 32
      : targetSpeed > this.forwardSpeed
      ? 14
      : 18;
    this.prevForwardSpeed = this.forwardSpeed;
    this.forwardSpeed = THREE.MathUtils.lerp(
      this.forwardSpeed,
      targetSpeed,
      1 - Math.exp(-accelRate * dt * 0.22)
    );

    const targetSteer = steerInput * 0.38;
    this.steerAngle = THREE.MathUtils.lerp(
      this.steerAngle,
      targetSteer,
      1 - Math.exp(-13 * dt)
    );

    const wantsDrift =
      input.driftBrakeHeld &&
      Math.abs(steerInput) > 0.05 &&
      this.forwardSpeed > 24;
    this.drifting = wantsDrift;

    if (this.drifting) {
      this.driftSustainedTime += dt;
    } else {
      this.driftSustainedTime = 0;
    }

    const maxLatSpeed = this.drifting ? 24.5 : 18.0;
    const targetLatSpeed = -steerInput * maxLatSpeed;
    const latResponsiveness = this.drifting ? 5.6 : 9.2;
    this.prevLateralSpeed = this.lateralSpeed;
    this.lateralSpeed = THREE.MathUtils.lerp(
      this.lateralSpeed,
      targetLatSpeed,
      1 - Math.exp(-latResponsiveness * dt)
    );

    const preSample = roadPath.sampleAt(this.s);
    const curvePull = preSample.curvature * this.forwardSpeed * 11.5;
    this.lateralSpeed += curvePull * dt;

    const targetDriftAngle = this.drifting
      ? steerInput * 0.34
      : steerInput * 0.08;
    this.driftAngle = THREE.MathUtils.lerp(
      this.driftAngle,
      targetDriftAngle,
      1 - Math.exp(-8 * dt)
    );

    const genuineDriftActive =
      this.drifting &&
      this.driftSustainedTime > 0.18 &&
      Math.abs(this.lateralSpeed) > 6.5 &&
      this.forwardSpeed > 24;

    if (genuineDriftActive) {
      state.nitro = Math.min(state.maxNitro, state.nitro + dt * 16.5);
    }

    const ds = this.forwardSpeed * dt;
    this.s += ds;
    this.lateral += this.lateralSpeed * dt;

    const roadSample = roadPath.sampleAt(this.s);
    const maxPlayableLat = Math.max(2.4, roadSample.halfWidth - 1.3);
    if (this.lateral < -maxPlayableLat) {
      this.lateral = -maxPlayableLat;
      this.lateralSpeed = Math.max(0, this.lateralSpeed * -0.25);
    } else if (this.lateral > maxPlayableLat) {
      this.lateral = maxPlayableLat;
      this.lateralSpeed = Math.min(0, this.lateralSpeed * -0.25);
    }

    this.position.set(
      roadSample.pos.x + roadSample.right.x * this.lateral,
      0,
      roadSample.pos.z + roadSample.right.z * this.lateral
    );
    this.roadYaw = roadSample.yaw;

    state.distanceMeters += ds;
    state.addScore(ds * 0.8);

    const lateralAccel =
      (this.lateralSpeed - this.prevLateralSpeed) / Math.max(dt, 0.001);
    const longAccel =
      (this.forwardSpeed - this.prevForwardSpeed) / Math.max(dt, 0.001);

    return {
      s: this.s,
      lateral: this.lateral,
      roadYaw: this.roadYaw,
      forwardSpeed: this.forwardSpeed,
      speedKmh: Math.round(this.forwardSpeed * 3.6),
      lateralSpeed: this.lateralSpeed,
      steerAngle: this.steerAngle,
      driftAngle: this.driftAngle,
      drifting: this.drifting,
      genuineDriftActive,
      nitroActive: state.nitroActive,
      lateralAccel,
      longAccel,
      roadSample,
    };
  }
}
