/**
 * Procedural Adriatic street furniture, instanced cypress/olive vegetation with wind sway,
 * bougainvillea planters, harbor bollards, streetlamps, and bobbing moored boats.
 */
import * as THREE from 'three';
import { applyVertexColorAO } from './materials.js';

export function buildCypressBatch(positions, materials, scene) {
  if (positions.length === 0) return { group: new THREE.Group(), dispose() {} };
  const group = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.4, 6);
  trunkGeo.translate(0, 1.2, 0);
  const crownGeo = new THREE.ConeGeometry(1.15, 7.2, 7);
  crownGeo.translate(0, 5.2, 0);
  applyVertexColorAO(crownGeo, 0xffffff, 0.55, 1.0);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.trunk, positions.length);
  const crownInst = new THREE.InstancedMesh(crownGeo, materials.foliage, positions.length);
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  positions.forEach((p, i) => {
    const s = p.scale || 1.0;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY || 0, 0);
    dummy.scale.set(s * 0.92, s, s * 0.92);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    crownInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.32 + (i % 5) * 0.012, 0.42, 0.24 + (i % 3) * 0.04);
    crownInst.setColorAt(i, tint);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();

  group.add(trunkInst, crownInst);
  scene.add(group);
  return {
    group,
    crownInst,
    dispose() {
      trunkGeo.dispose();
      crownGeo.dispose();
      scene.remove(group);
    },
  };
}

export function buildOliveBatch(positions, materials, scene) {
  if (positions.length === 0) return { group: new THREE.Group(), dispose() {} };
  const group = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 1.9, 6);
  trunkGeo.translate(0, 0.95, 0);
  // Solid inner leaf core + outer foliage crown so no hollow gaps appear
  const innerGeo = new THREE.DodecahedronGeometry(1.35, 1);
  innerGeo.scale(1.25, 0.68, 1.18);
  innerGeo.translate(0, 2.48, 0);
  applyVertexColorAO(innerGeo, 0x4c6244, 0.55, 0.92);

  const canopyGeo = new THREE.DodecahedronGeometry(1.65, 1);
  canopyGeo.scale(1.32, 0.72, 1.24);
  canopyGeo.translate(0, 2.58, 0);
  applyVertexColorAO(canopyGeo, 0xffffff, 0.68, 1.0);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.trunk, positions.length);
  const innerInst = new THREE.InstancedMesh(innerGeo, materials.terrain, positions.length);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, materials.foliage, positions.length);
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  positions.forEach((p, i) => {
    const s = p.scale || 1.0;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY || i * 1.1, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    innerInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.25 + (i % 4) * 0.014, 0.28, 0.45 + (i % 3) * 0.04);
    canopyInst.setColorAt(i, tint);
    innerInst.setColorAt(i, tint.clone().multiplyScalar(0.7));
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  innerInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  if (innerInst.instanceColor) innerInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  innerInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();

  group.add(trunkInst, innerInst, canopyInst);
  scene.add(group);
  return {
    group,
    dispose() {
      trunkGeo.dispose();
      innerGeo.dispose();
      canopyGeo.dispose();
      scene.remove(group);
    },
  };
}

export function buildStreetLamp(materials, glowPoolMat = null) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 4.4, 7), materials.wroughtIron);
  post.position.y = 2.2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), materials.wroughtIron);
  arm.position.set(0.45, 4.35, 0);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.34, 6), materials.lampEmissive);
  lantern.position.set(0.85, 4.15, 0);
  g.add(post, arm, lantern);
  if (glowPoolMat) {
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.6, 18), glowPoolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0.85, 0.03, 0);
    g.add(pool);
  }
  return g;
}

export function buildCafeSet(materials, umbrellaColor = 0xe8dfd0) {
  const g = new THREE.Group();
  const tableTopGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.06, 12);
  applyVertexColorAO(tableTopGeo, 0xffffff, 0.85, 1.0);
  const tableTop = new THREE.Mesh(tableTopGeo, materials.woodShutter);
  tableTop.position.y = 0.76;
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.75, 8), materials.wroughtIron);
  tableLeg.position.y = 0.38;
  const poleGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.35, 6);
  applyVertexColorAO(poleGeo, 0xffffff, 0.85, 1.0);
  const pole = new THREE.Mesh(poleGeo, materials.woodShutter);
  pole.position.y = 1.2;

  const umbrellaGeo = new THREE.ConeGeometry(1.55, 0.52, 8);
  applyVertexColorAO(umbrellaGeo, umbrellaColor, 0.84, 1.0);
  const umbrellaMat =
    materials.cafeFabric || new THREE.MeshStandardMaterial({ color: umbrellaColor, roughness: 0.72 });
  const umbrella = new THREE.Mesh(umbrellaGeo, umbrellaMat);
  umbrella.position.y = 2.42;
  umbrella.castShadow = true;

  for (const angle of [0, Math.PI]) {
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), materials.wroughtIron);
    chair.position.set(Math.cos(angle) * 0.8, 0.22, Math.sin(angle) * 0.8);
    g.add(chair);
  }
  g.add(tableTop, tableLeg, pole, umbrella);
  return g;
}

export function buildBougainvilleaPlanter(materials) {
  const g = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(1.6, 0.65, 0.8);
  applyVertexColorAO(boxGeo, 0xe4d2b4, 0.68, 1.0);
  const box = new THREE.Mesh(boxGeo, materials.limestone);
  box.position.y = 0.325;
  box.castShadow = true;
  const bushMat = materials.shrub || new THREE.MeshStandardMaterial({ color: 0x3b6036, roughness: 0.85 });
  const blossomMat = materials.blossom || new THREE.MeshStandardMaterial({ color: 0xc82b6e, roughness: 0.65 });
  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), bushMat);
  bush.scale.set(1.3, 0.75, 0.8);
  bush.position.y = 0.78;
  for (let i = -1; i <= 1; i++) {
    const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), blossomMat);
    fl.position.set(i * 0.42, 0.95 + (i === 0 ? 0.1 : 0), (i % 2) * 0.12);
    g.add(fl);
  }
  g.add(box, bush);
  return g;
}

export function buildHarborBollard(materials) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.18, 8), materials.wroughtIron);
  base.position.y = 0.09;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.56, 8), materials.wroughtIron);
  shaft.position.y = 0.45;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), materials.wroughtIron);
  cap.position.y = 0.74;
  g.add(base, shaft, cap);
  return g;
}

export function buildFishingBoat(materials, hullColor = 0xf2ece1, trimColor = 0x1d5e7a) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.55, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.45, metalness: 0.08 });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 2.7);
  hullShape.quadraticCurveTo(1.05, 1.2, 0.95, -2.2);
  hullShape.lineTo(-0.95, -2.2);
  hullShape.quadraticCurveTo(-1.05, 1.2, 0, 2.7);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.75,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 0.55, 0);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;

  const gunwale = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 3.8), trimMat);
  gunwale.position.set(0, 0.62, -0.2);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.25), hullMat);
  cabin.position.set(0, 1.05, 0.35);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.38, 0.75), materials.glassWindow);
  glass.position.set(0, 1.18, 0.52);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 6), materials.woodShutter);
  mast.position.set(0, 2.1, 0.4);

  g.add(hull, gunwale, cabin, glass, mast);
  return g;
}
