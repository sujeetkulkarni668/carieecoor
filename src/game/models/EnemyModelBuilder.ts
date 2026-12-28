import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type EnemyType = 'combat' | 'surveillance' | 'attack' | 'helicopter';

export function buildEnemyModel(type: EnemyType): THREE.Group {
  switch (type) {
    case 'combat':
      return buildCombatDrone();
    case 'surveillance':
      return buildSurveillanceDrone();
    case 'attack':
      return buildAttackDrone();
    case 'helicopter':
      return buildMilitaryHelicopter();
  }
}

function buildCombatDrone(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CombatDrone';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a313c,
    metalness: 0.84,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x8f2434,
    metalness: 0.55,
    roughness: 0.34,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xff2644,
    emissive: new THREE.Color(0xff1434),
    emissiveIntensity: 1.75,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    metalness: 0.5,
    roughness: 0.4,
    transparent: true,
    opacity: 0.72,
  });

  // Sculpted beveled armored fuselage
  const pod = new THREE.Mesh(
    new RoundedBoxGeometry(1.18, 0.54, 1.48, 3, 0.14),
    bodyMat
  );
  pod.castShadow = true;
  root.add(pod);

  const hood = new THREE.Mesh(
    new RoundedBoxGeometry(0.92, 0.22, 1.12, 3, 0.08),
    accentMat
  );
  hood.position.set(0, 0.26, -0.05);
  root.add(hood);

  const visorBezel = new THREE.Mesh(
    new RoundedBoxGeometry(0.56, 0.22, 0.16, 2, 0.04),
    bodyMat
  );
  visorBezel.position.set(0, 0.02, 0.72);
  root.add(visorBezel);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), eyeMat);
  eye.position.set(0, 0.02, 0.75);
  root.add(eye);

  [-1, 1].forEach((side, idx) => {
    const arm = new THREE.Mesh(
      new RoundedBoxGeometry(0.88, 0.15, 0.28, 2, 0.04),
      accentMat
    );
    arm.position.set(side * 0.68, 0.12, 0);
    root.add(arm);

    const shroud = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.068, 12, 28).rotateX(Math.PI / 2),
      bodyMat
    );
    shroud.position.set(side * 1.1, 0.18, 0);
    root.add(shroud);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.14, 14),
      bodyMat
    );
    hub.position.set(side * 1.1, 0.18, 0);
    root.add(hub);

    const rotor = new THREE.Mesh(
      new RoundedBoxGeometry(0.84, 0.02, 0.13, 1, 0.008),
      rotorMat
    );
    rotor.name = `rotor_${idx}`;
    rotor.position.set(side * 1.1, 0.22, 0);
    root.add(rotor);

    const gun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.68, 12).rotateX(Math.PI / 2),
      bodyMat
    );
    gun.position.set(side * 0.55, -0.26, 0.34);
    root.add(gun);
  });

  return root;
}

function buildSurveillanceDrone(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'SurveillanceDrone';

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8d2de,
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 0.65,
    clearcoatRoughness: 0.15,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a2230,
    metalness: 0.72,
    roughness: 0.36,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x00d8ff,
    emissive: new THREE.Color(0x00c8ff),
    emissiveIntensity: 1.75,
  });

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 24, 18),
    shellMat
  );
  core.scale.set(1.05, 0.45, 1.18);
  core.castShadow = true;
  root.add(core);

  const gimbal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.20, 0.18, 18),
    darkMat
  );
  gimbal.position.set(0, -0.22, 0.22);
  root.add(gimbal);

  const scanner = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), lensMat);
  scanner.position.set(0, -0.25, 0.30);
  root.add(scanner);

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(angle) * 0.88;
    const z = Math.sin(angle) * 0.88;

    const arm = new THREE.Mesh(
      new RoundedBoxGeometry(0.92, 0.065, 0.095, 2, 0.02),
      darkMat
    );
    arm.position.set(x * 0.5, 0.06, z * 0.5);
    arm.rotation.y = -angle;
    root.add(arm);

    const guard = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.028, 8, 22).rotateX(Math.PI / 2),
      darkMat
    );
    guard.position.set(x, 0.12, z);
    root.add(guard);

    const rotor = new THREE.Mesh(
      new RoundedBoxGeometry(0.66, 0.02, 0.08, 1, 0.008),
      darkMat
    );
    rotor.name = `rotor_${i}`;
    rotor.position.set(x, 0.14, z);
    root.add(rotor);
  }

  return root;
}

function buildAttackDrone(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'AttackDrone';

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0x20242d,
    metalness: 0.85,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xff4500,
    emissive: new THREE.Color(0xff2800),
    emissiveIntensity: 1.6,
  });

  // Sleek sculpted interceptor fuselage (20-segment smooth dart profile!)
  const fuselage = new THREE.Mesh(
    new THREE.ConeGeometry(0.58, 2.35, 20).rotateX(Math.PI / 2),
    hullMat
  );
  fuselage.scale.set(1.15, 0.58, 1.0);
  fuselage.castShadow = true;
  root.add(fuselage);

  // Swept beveled delta wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.55);
  wingShape.lineTo(1.55, -0.35);
  wingShape.lineTo(1.38, -0.62);
  wingShape.lineTo(0, -0.25);
  wingShape.lineTo(-1.38, -0.62);
  wingShape.lineTo(-1.55, -0.35);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, 0.02, -0.1);
  wings.castShadow = true;
  root.add(wings);

  [-0.95, 0.95].forEach((x) => {
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 0.95, 16).rotateX(Math.PI / 2),
      hullMat
    );
    pod.position.set(x, -0.11, 0.08);
    root.add(pod);

    const nozzle = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.022, 8, 16),
      trimMat
    );
    nozzle.position.set(x, -0.11, -0.39);
    root.add(nozzle);
  });

  const visor = new THREE.Mesh(
    new RoundedBoxGeometry(0.54, 0.14, 0.38, 3, 0.05),
    trimMat
  );
  visor.position.set(0, 0.19, 0.42);
  root.add(visor);

  return root;
}

function buildMilitaryHelicopter(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'MilitaryHelicopter';

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x3b4437, // authentic satin military olive-drab composite armor
    metalness: 0.34,
    roughness: 0.56,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    metalness: 0.82,
    roughness: 0.32,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1624,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 0.95,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.9,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffaa00,
    emissive: new THREE.Color(0xff6600),
    emissiveIntensity: 1.65,
  });

  // Sculpted streamlined gunship fuselage (NOT raw box!)
  const fuselage = new THREE.Mesh(
    new RoundedBoxGeometry(1.58, 1.44, 4.35, 4, 0.34),
    armorMat
  );
  fuselage.castShadow = true;
  root.add(fuselage);

  // Curved nose canopy + EO/IR chin sensor turret ball
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.84, 24, 18),
    glassMat
  );
  nose.scale.set(0.88, 0.72, 1.32);
  nose.position.set(0, -0.02, 2.08);
  root.add(nose);

  const turret = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), darkMat);
  turret.position.set(0, -0.58, 2.28);
  root.add(turret);

  // Side engine turbine nacelles
  [-0.92, 0.92].forEach((x) => {
    const turbine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.36, 1.85, 18).rotateX(Math.PI / 2),
      darkMat
    );
    turbine.position.set(x, 0.36, 0.25);
    root.add(turbine);
  });

  // Beveled stub weapon wings
  const stubWing = new THREE.Mesh(
    new RoundedBoxGeometry(4.4, 0.16, 0.95, 3, 0.06),
    armorMat
  );
  stubWing.position.set(0, -0.1, 0.4);
  stubWing.castShadow = true;
  root.add(stubWing);

  [-1.82, 1.82].forEach((x) => {
    const rocketPod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 1.28, 18).rotateX(Math.PI / 2),
      darkMat
    );
    rocketPod.position.set(x, -0.32, 0.5);
    root.add(rocketPod);
  });

  // Tapered tail boom
  const tailBoom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.38, 3.85, 14).rotateX(Math.PI / 2),
    armorMat
  );
  tailBoom.position.set(0, 0.26, -3.7);
  root.add(tailBoom);

  const tailFin = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 1.42, 0.82, 2, 0.05),
    armorMat
  );
  tailFin.position.set(0, 0.86, -5.42);
  tailFin.rotation.x = -0.25;
  root.add(tailFin);

  const hStab = new THREE.Mesh(
    new RoundedBoxGeometry(1.9, 0.09, 0.46, 2, 0.03),
    armorMat
  );
  hStab.position.set(0, 0.32, -5.15);
  root.add(hStab);

  // Skids + struts
  [-0.88, 0.88].forEach((x) => {
    const skid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.6, 12).rotateX(Math.PI / 2),
      darkMat
    );
    skid.position.set(x, -1.08, 0.35);
    root.add(skid);

    [-0.75, 1.15].forEach((sz) => {
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8),
        darkMat
      );
      strut.position.set(x * 0.85, -0.82, sz);
      strut.rotation.z = x < 0 ? -0.35 : 0.35;
      root.add(strut);
    });
  });

  // Main 4-blade rotor assembly
  const mainRotor = new THREE.Group();
  mainRotor.name = 'main_rotor';
  mainRotor.position.set(0, 0.98, 0.1);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.2, 0.45, 14),
    darkMat
  );
  mainRotor.add(mast);
  const blade1 = new THREE.Mesh(
    new RoundedBoxGeometry(7.0, 0.04, 0.28, 1, 0.015),
    darkMat
  );
  blade1.position.y = 0.2;
  const blade2 = blade1.clone();
  blade2.rotation.y = Math.PI / 2;
  mainRotor.add(blade1, blade2);
  root.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.name = 'tail_rotor';
  tailRotor.position.set(0.24, 1.15, -5.42);
  const tBlade1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.04, 1.38, 0.14, 1, 0.012),
    darkMat
  );
  const tBlade2 = tBlade1.clone();
  tBlade2.rotation.x = Math.PI / 2;
  tailRotor.add(tBlade1, tBlade2);
  root.add(tailRotor);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), beaconMat);
  beacon.position.set(0, -0.78, 0.8);
  root.add(beacon);

  return root;
}
