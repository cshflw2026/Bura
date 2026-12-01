/**
 * Composite procedural vehicles (8 types, ~3k tris each) with separate wheels,
 * working headlights/taillights, glass cabin, body roll, and damage states.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function bakeColorGeo(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const c = new THREE.Color(hex);
  const count = g.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function mergeSimpleParts(geos) {
  const norm = geos.map((src) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    return g;
  });
  const merged = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  return merged;
}

export const VEHICLE_SPECS = {
  hatchback: { length: 3.8, width: 1.76, height: 1.44, wheelRadius: 0.33, maxSpeed: 34, accel: 15, grip: 0.92, color: 0xc94f3a },
  sedan: { length: 4.35, width: 1.84, height: 1.42, wheelRadius: 0.34, maxSpeed: 38, accel: 16, grip: 0.9, color: 0x3b6980 },
  suv: { length: 4.65, width: 1.96, height: 1.72, wheelRadius: 0.4, maxSpeed: 35, accel: 14, grip: 0.88, color: 0x3f5443 },
  sports: { length: 4.3, width: 1.9, height: 1.24, wheelRadius: 0.34, maxSpeed: 48, accel: 22, grip: 0.96, color: 0xe6a832 },
  van: { length: 4.95, width: 1.98, height: 2.15, wheelRadius: 0.38, maxSpeed: 30, accel: 11, grip: 0.84, color: 0xe8e2d2 },
  motorcycle: { length: 2.1, width: 0.76, height: 1.12, wheelRadius: 0.32, maxSpeed: 44, accel: 21, grip: 0.94, color: 0x262a30 },
  police: { length: 4.4, width: 1.86, height: 1.46, wheelRadius: 0.34, maxSpeed: 43, accel: 19, grip: 0.93, color: 0x1e2c44 },
  speedboat: { length: 6.2, width: 2.2, height: 1.25, wheelRadius: 0.0, maxSpeed: 40, accel: 16, grip: 0.85, color: 0xf4f0e8 },
};

export function createVehicleMesh(type = 'sedan', colorOverride = null) {
  const spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
  const bodyColor = colorOverride ?? spec.color;

  const root = new THREE.Group();
  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.24,
    metalness: 0.38,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.72, metalness: 0.15 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.18, metalness: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2b38, roughness: 0.1, metalness: 0.8 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe4a8, emissiveIntensity: 0.2, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x991f1f, emissive: 0xff2b2b, emissiveIntensity: 0.2, roughness: 0.2 });

  const wheels = [];
  let sirenRed = null;
  let sirenBlue = null;

  if (type === 'speedboat') {
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 3.1);
    hullShape.quadraticCurveTo(1.15, 1.3, 1.05, -2.8);
    hullShape.lineTo(-1.05, -2.8);
    hullShape.quadraticCurveTo(-1.15, 1.3, 0, 3.1);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.translate(0, 0.58, 0);
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 4.6), new THREE.MeshStandardMaterial({ color: 0x1b6d7c, roughness: 0.35 }));
    stripe.position.set(0, 0.56, -0.35);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.12), glassMat);
    windshield.position.set(0, 0.95, 0.65);
    windshield.rotation.x = -0.48;

    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.8), trimMat);
    consoleBox.position.set(0, 0.72, 0.15);

    const outboard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 0.48), trimMat);
    outboard.position.set(0, 0.55, -2.95);

    chassisPivot.add(hull, stripe, windshield, consoleBox, outboard);
  } else if (type === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 1.45), paintMat);
    frame.position.set(0, 0.56, 0);
    frame.castShadow = true;
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.58), paintMat);
    tank.position.set(0, 0.82, 0.22);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.65), trimMat);
    seat.position.set(0, 0.78, -0.35);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.78, 8), chromeMat);
    fork.position.set(0, 0.64, 0.72);
    fork.rotation.x = -0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), headMat);
    head.position.set(0, 0.85, 0.84);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), tailMat);
    tail.position.set(0, 0.75, -0.82);
    chassisPivot.add(frame, tank, seat, fork, head, tail);

    for (const wz of [0.76, -0.76]) {
      const wg = new THREE.Group();
      wg.position.set(0, spec.wheelRadius, wz);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(spec.wheelRadius - 0.06, 0.07, 10, 18), trimMat);
      tire.rotation.y = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 10), chromeMat);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      root.add(wg);
      wheels.push(wg);
    }
  } else {
    const L = spec.length;
    const W = spec.width;
    const H = spec.height;
    const lowerH = H * 0.44;
    const baseY = spec.wheelRadius + lowerH * 0.5 - 0.06;

    const lowerBodyGeo = new THREE.BoxGeometry(W, lowerH, L);
    lowerBodyGeo.translate(0, baseY, 0);
    const cabinLen = type === 'van' ? L * 0.76 : type === 'hatchback' ? L * 0.58 : L * 0.52;
    const cabinH = H * 0.38;
    const cabinZ = type === 'van' ? -0.15 : -L * 0.05;
    const cabinGeo = new THREE.BoxGeometry(W * 0.86, cabinH, cabinLen);
    cabinGeo.translate(0, baseY + lowerH * 0.5 + cabinH * 0.48, cabinZ);
    const bodyMesh = new THREE.Mesh(mergeSimpleParts([lowerBodyGeo, cabinGeo]), paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, cabinH * 0.72, cabinLen * 0.94), glassMat);
    glassBand.position.set(0, baseY + lowerH * 0.5 + cabinH * 0.48, cabinZ);

    const fbGeo = new THREE.BoxGeometry(W * 0.98, 0.18, 0.16);
    fbGeo.translate(0, spec.wheelRadius, L * 0.5 + 0.04);
    const rbGeo = new THREE.BoxGeometry(W * 0.98, 0.18, 0.16);
    rbGeo.translate(0, spec.wheelRadius, -L * 0.5 - 0.04);
    const trimParts = [fbGeo, rbGeo];

    const grilleGeo = new THREE.BoxGeometry(W * 0.48, 0.2, 0.06);
    grilleGeo.translate(0, baseY + 0.02, L * 0.5 + 0.02);
    trimParts.push(grilleGeo);

    if (type === 'police') {
      const barGeo = new THREE.BoxGeometry(1.1, 0.08, 0.24);
      barGeo.translate(0, baseY + lowerH * 0.5 + cabinH + 0.04, cabinZ + 0.1);
      trimParts.push(barGeo);
    }
    const trimMesh = new THREE.Mesh(mergeSimpleParts(trimParts), trimMat);

    const hlGeoL = new THREE.BoxGeometry(0.32, 0.16, 0.06);
    hlGeoL.translate(W * 0.34, baseY + 0.06, L * 0.5 + 0.02);
    const hlGeoR = new THREE.BoxGeometry(0.32, 0.16, 0.06);
    hlGeoR.translate(-W * 0.34, baseY + 0.06, L * 0.5 + 0.02);
    const headlights = new THREE.Mesh(mergeSimpleParts([hlGeoL, hlGeoR]), headMat);

    const tlGeoL = new THREE.BoxGeometry(0.34, 0.14, 0.06);
    tlGeoL.translate(W * 0.34, baseY + 0.08, -L * 0.5 - 0.02);
    const tlGeoR = new THREE.BoxGeometry(0.34, 0.14, 0.06);
    tlGeoR.translate(-W * 0.34, baseY + 0.08, -L * 0.5 - 0.02);
    const taillights = new THREE.Mesh(mergeSimpleParts([tlGeoL, tlGeoR]), tailMat);

    chassisPivot.add(bodyMesh, glassBand, trimMesh, headlights, taillights);

    if (type === 'police') {
      const doorStripe = new THREE.Mesh(
        new THREE.BoxGeometry(W + 0.02, 0.34, L * 0.44),
        new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.3 })
      );
      doorStripe.position.set(0, baseY, 0.05);
      const barY = baseY + lowerH * 0.5 + cabinH + 0.04;
      sirenRed = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.1, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xff2b2b, emissiveIntensity: 0.2 })
      );
      sirenRed.position.set(0.28, barY + 0.06, cabinZ + 0.1);
      sirenBlue = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.1, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x2b7bff, emissive: 0x2b7bff, emissiveIntensity: 0.2 })
      );
      sirenBlue.position.set(-0.28, barY + 0.06, cabinZ + 0.1);
      chassisPivot.add(doorStripe, sirenRed, sirenBlue);
    }

    // 4 Separate Wheels (1 draw call per wheel with vertex-colored tire + silver rim)
    const wx = W * 0.47;
    const wzFront = L * 0.33;
    const wzRear = -L * 0.33;
    const tireGeo = new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, 0.24, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(spec.wheelRadius * 0.58, spec.wheelRadius * 0.58, 0.26, 8);
    rimGeo.rotateZ(Math.PI / 2);
    const wheelGeo = mergeGeometries([bakeColorGeo(tireGeo, 0x22262b), bakeColorGeo(rimGeo, 0xcfd5dc)], false);
    const wheelMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.42, vertexColors: true });

    for (const [x, z] of [[wx, wzFront], [-wx, wzFront], [wx, wzRear], [-wx, wzRear]]) {
      const wg = new THREE.Group();
      wg.position.set(x, spec.wheelRadius, z);
      const wheelMesh = new THREE.Mesh(wheelGeo, wheelMat);
      wg.add(wheelMesh);
      root.add(wg);
      wheels.push(wg);
    }
  }

  return {
    root,
    chassisPivot,
    wheels,
    spec,
    setLights(headlightsOn, braking, sirenActive, timeSec) {
      headMat.emissiveIntensity = headlightsOn ? 2.2 : 0.15;
      tailMat.emissiveIntensity = braking ? 2.8 : headlightsOn ? 0.9 : 0.15;
      if (sirenRed && sirenBlue) {
        if (sirenActive) {
          const pulse = Math.sin(timeSec * 14) > 0;
          sirenRed.material.emissiveIntensity = pulse ? 3.0 : 0.1;
          sirenBlue.material.emissiveIntensity = pulse ? 0.1 : 3.0;
        } else {
          sirenRed.material.emissiveIntensity = 0.1;
          sirenBlue.material.emissiveIntensity = 0.1;
        }
      }
    },
    setDamageState(hpRatio) {
      paintMat.roughness = THREE.MathUtils.lerp(0.75, 0.24, hpRatio);
      paintMat.clearcoat = hpRatio > 0.35 ? 0.75 : 0.1;
      chassisPivot.rotation.z = hpRatio < 0.3 ? 0.04 : 0;
    },
    dispose() {
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      paintMat.dispose();
      trimMat.dispose();
      chromeMat.dispose();
      glassMat.dispose();
      headMat.dispose();
      tailMat.dispose();
    },
  };
}
