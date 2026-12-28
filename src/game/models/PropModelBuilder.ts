import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type ObstacleKind =
  | 'barrel'
  | 'barrier'
  | 'roadblock'
  | 'barricade'
  | 'wreck'
  | 'debris';

export type PickupKind = 'ammo' | 'nitro' | 'shield';

export function buildObstacleModel(
  kind: ObstacleKind,
  hazardMap?: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x828486,
    roughness: 0.9,
    metalness: 0.05,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardMap ?? null,
    roughness: 0.52,
    metalness: 0.2,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x353b45,
    metalness: 0.82,
    roughness: 0.34,
  });

  switch (kind) {
    case 'barrel': {
      const barrelMat = new THREE.MeshStandardMaterial({
        color: 0xc93520,
        metalness: 0.42,
        roughness: 0.38,
      });
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.2, 24),
        barrelMat
      );
      cyl.position.y = 0.6;
      cyl.castShadow = true;
      group.add(cyl);

      // Rolled stiffening ribs
      [0.2, 0.98, 1.18].forEach((ry) => {
        const rib = new THREE.Mesh(
          new THREE.TorusGeometry(0.455, 0.024, 10, 24).rotateX(Math.PI / 2),
          barrelMat
        );
        rib.position.y = ry;
        group.add(rib);
      });

      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.462, 0.462, 0.22, 24),
        hazardMat
      );
      band.position.y = 0.6;
      group.add(band);
      break;
    }
    case 'barrier': {
      // Authentic extruded sloped New Jersey highway barrier profile
      const nj = new THREE.Shape();
      nj.moveTo(-0.36, 0);
      nj.lineTo(0.36, 0);
      nj.lineTo(0.36, 0.14);
      nj.lineTo(0.20, 0.34);
      nj.lineTo(0.11, 0.96);
      nj.lineTo(-0.11, 0.96);
      nj.lineTo(-0.20, 0.34);
      nj.lineTo(-0.36, 0.14);
      nj.closePath();

      const njGeo = new THREE.ExtrudeGeometry(nj, {
        depth: 2.55,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      njGeo.translate(0, 0, -1.275);
      njGeo.rotateY(Math.PI / 2);
      const base = new THREE.Mesh(njGeo, concreteMat);
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const strip = new THREE.Mesh(
        new RoundedBoxGeometry(2.58, 0.16, 0.28, 2, 0.03),
        hazardMat
      );
      strip.position.y = 0.80;
      group.add(strip);
      break;
    }
    case 'roadblock': {
      // Sculpted steel Jersey roadblock frame + chamfered cross-beam
      const baseFoot = new THREE.Mesh(
        new RoundedBoxGeometry(3.45, 0.24, 0.95, 3, 0.06),
        concreteMat
      );
      baseFoot.position.y = 0.12;
      baseFoot.castShadow = true;
      group.add(baseFoot);

      const frame = new THREE.Mesh(
        new RoundedBoxGeometry(3.35, 0.95, 0.62, 3, 0.09),
        steelMat
      );
      frame.position.y = 0.62;
      frame.castShadow = true;
      group.add(frame);

      const panel = new THREE.Mesh(
        new RoundedBoxGeometry(3.18, 0.36, 0.68, 2, 0.04),
        hazardMat
      );
      panel.position.y = 0.84;
      group.add(panel);
      break;
    }
    case 'barricade': {
      [-1.1, 1.1].forEach((x) => {
        const leg = new THREE.Mesh(
          new RoundedBoxGeometry(0.16, 1.1, 0.72, 2, 0.04),
          steelMat
        );
        leg.position.set(x, 0.55, 0);
        leg.castShadow = true;
        group.add(leg);
      });
      const board = new THREE.Mesh(
        new RoundedBoxGeometry(2.75, 0.44, 0.14, 2, 0.03),
        hazardMat
      );
      board.position.y = 0.82;
      board.castShadow = true;
      group.add(board);

      const lower = new THREE.Mesh(
        new RoundedBoxGeometry(2.55, 0.18, 0.12, 2, 0.025),
        steelMat
      );
      lower.position.y = 0.38;
      group.add(lower);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0xffaa00,
          emissive: 0xff8800,
          emissiveIntensity: 3.0,
        })
      );
      beacon.position.set(0, 1.15, 0);
      group.add(beacon);
      break;
    }
    case 'wreck': {
      // Sculpted extruded sedan fastback silhouette with oxidized matte steel, dark shattered glass & flat tires
      const rustMat = new THREE.MeshStandardMaterial({
        color: 0x4f3e34,
        metalness: 0.28,
        roughness: 0.88,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x1a222a,
        metalness: 0.4,
        roughness: 0.25,
      });
      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x141517,
        roughness: 0.94,
      });

      const prof = new THREE.Shape();
      prof.moveTo(-2.05, 0.26);
      prof.lineTo(2.05, 0.26);
      prof.lineTo(1.98, 0.68);
      prof.lineTo(1.25, 0.78);
      prof.lineTo(0.65, 1.24);
      prof.lineTo(-0.55, 1.26);
      prof.lineTo(-1.18, 0.76);
      prof.lineTo(-2.00, 0.66);
      prof.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(prof, {
        depth: 1.72,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.08,
        bevelSegments: 3,
      });
      bodyGeo.translate(0, 0, -0.86);
      bodyGeo.rotateY(Math.PI / 2);
      const hull = new THREE.Mesh(bodyGeo, rustMat);
      hull.rotation.z = 0.08;
      hull.castShadow = true;
      hull.receiveShadow = true;
      group.add(hull);

      const glassBand = new THREE.Mesh(
        new RoundedBoxGeometry(1.76, 0.34, 1.65, 2, 0.04),
        glassMat
      );
      glassBand.position.set(0, 0.98, -0.04);
      glassBand.rotation.z = 0.08;
      group.add(glassBand);

      const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 20).rotateZ(
        Math.PI / 2
      );
      [
        [-0.92, 0.30, -1.25],
        [0.92, 0.30, -1.25],
        [-0.92, 0.30, 1.25],
        [0.92, 0.30, 1.25],
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, wy, wz);
        group.add(w);
      });
      break;
    }
    case 'debris': {
      for (let i = 0; i < 4; i++) {
        const chunkGeo = new THREE.IcosahedronGeometry(0.45 + (i % 2) * 0.18, 2);
        const pos = chunkGeo.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const px = pos.getX(k);
          const py = pos.getY(k);
          const pz = pos.getZ(k);
          const s = 1 + 0.22 * Math.abs(Math.sin(px * 4 + i) * Math.cos(pz * 4));
          pos.setXYZ(k, px * s, py * s * 0.68, pz * s);
        }
        chunkGeo.computeVertexNormals();
        const chunk = new THREE.Mesh(chunkGeo, concreteMat);
        chunk.position.set((i - 1.5) * 0.55, 0.30, ((i * 7) % 3 - 1) * 0.3);
        chunk.rotation.set(i * 0.4, i * 0.7, 0);
        chunk.castShadow = true;
        group.add(chunk);
      }
      break;
    }
  }

  return group;
}

export function buildPickupModel(kind: PickupKind): THREE.Group {
  const group = new THREE.Group();

  const colorMap: Record<PickupKind, number> = {
    ammo: 0x00e5ff,
    nitro: 0xff7700,
    shield: 0x44ffaa,
  };
  const col = colorMap[kind];

  const glowMat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: new THREE.Color(col),
    emissiveIntensity: 2.5,
    roughness: 0.2,
    metalness: 0.3,
  });

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1a2433,
    metalness: 0.84,
    roughness: 0.28,
  });

  if (kind === 'ammo') {
    const crate = new THREE.Mesh(
      new RoundedBoxGeometry(1.12, 0.76, 0.86, 3, 0.08),
      bodyMat
    );
    crate.castShadow = true;
    group.add(crate);

    const lid = new THREE.Mesh(
      new RoundedBoxGeometry(1.18, 0.16, 0.92, 2, 0.04),
      bodyMat
    );
    lid.position.y = 0.34;
    group.add(lid);

    const band = new THREE.Mesh(
      new RoundedBoxGeometry(1.16, 0.16, 0.90, 2, 0.03),
      glowMat
    );
    group.add(band);
  } else if (kind === 'nitro') {
    const tank = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.65, 10, 20),
      glowMat
    );
    tank.rotation.z = 0.28;
    group.add(tank);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.05, 10, 28),
      glowMat
    );
    group.add(ring);
  } else {
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.52, 1),
      glowMat
    );
    group.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.055, 10, 28),
      glowMat
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  }

  return group;
}
