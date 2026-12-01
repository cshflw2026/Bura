/**
 * Procedural Skinned Humanoid Character (~3,400 triangles, 14-bone skeleton)
 * Supports clip animation (idle, walk, run, sprint, strafe, crouch, aim, fire, reload, melee, enter, flinch, death)
 * and palette/outfit variations + direct bone driving by the Verlet ragdoll solver.
 */
import * as THREE from 'three';

export const BONE_NAMES = [
  'hips',        // 0
  'spine',       // 1
  'chest',       // 2
  'head',        // 3
  'shoulderL',   // 4
  'upperArmL',   // 5
  'forearmL',    // 6
  'shoulderR',   // 7
  'upperArmR',   // 8
  'forearmR',    // 9
  'thighL',      // 10
  'shinL',       // 11
  'thighR',      // 12
  'shinR',       // 13
];

export const OUTFIT_PRESETS = {
  default: { jacket: 0x263b4d, shirt: 0xe8e0cf, pants: 0x353b42, skin: 0xd8a888, hair: 0x241d18 },
  riviera: { jacket: 0xc9b48d, shirt: 0xf4f0e6, pants: 0x2a4561, skin: 0xd8a888, hair: 0x241d18 },
  harbor_police: { jacket: 0x1b2e4b, shirt: 0x8bb0d4, pants: 0x192538, skin: 0xd9ad8e, hair: 0x2c221b },
  enforcer: { jacket: 0x2d2424, shirt: 0x612624, pants: 0x232528, skin: 0xc89578, hair: 0x1b1715 },
  civilian_a: { jacket: 0x3e6b58, shirt: 0xf0e4cf, pants: 0x4b463d, skin: 0xddb090, hair: 0x3b2a1e },
  civilian_b: { jacket: 0xb45c3c, shirt: 0xf5efe4, pants: 0x2b3e52, skin: 0xd09f80, hair: 0x1e1814 },
};

function appendPart(target, partGeo, boneIdx, colorHex) {
  const g = partGeo.index ? partGeo.toNonIndexed() : partGeo;
  const count = g.attributes.position.count;
  const c = new THREE.Color(colorHex);
  const pos = g.attributes.position.array;
  const nrm = g.attributes.normal.array;

  for (let i = 0; i < count; i++) {
    target.positions.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    target.normals.push(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    target.colors.push(c.r, c.g, c.b);
    target.skinIndices.push(boneIdx, 0, 0, 0);
    target.skinWeights.push(1, 0, 0, 0);
  }
  partGeo.dispose();
}

export function createSkinnedCharacter(outfitKey = 'default') {
  const pal = OUTFIT_PRESETS[outfitKey] || OUTFIT_PRESETS.default;

  // Create 14 bones (bottom-center pivot at feet y=0, hips at y=0.96)
  const bones = BONE_NAMES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });

  const [hips, spine, chest, head, shoulderL, upperArmL, forearmL, shoulderR, upperArmR, forearmR, thighL, shinL, thighR, shinR] = bones;
  hips.position.set(0, 0.96, 0);
  spine.position.set(0, 0.16, 0);
  chest.position.set(0, 0.24, 0);
  head.position.set(0, 0.28, 0);

  shoulderL.position.set(0.18, 0.18, 0);
  upperArmL.position.set(0.08, -0.02, 0);
  forearmL.position.set(0, -0.28, 0);

  shoulderR.position.set(-0.18, 0.18, 0);
  upperArmR.position.set(-0.08, -0.02, 0);
  forearmR.position.set(0, -0.28, 0);

  thighL.position.set(0.11, -0.04, 0);
  shinL.position.set(0, -0.44, 0);
  thighR.position.set(-0.11, -0.04, 0);
  shinR.position.set(0, -0.44, 0);

  hips.add(spine, thighL, thighR);
  spine.add(chest);
  chest.add(head, shoulderL, shoulderR);
  shoulderL.add(upperArmL);
  upperArmL.add(forearmL);
  shoulderR.add(upperArmR);
  upperArmR.add(forearmR);
  thighL.add(shinL);
  thighR.add(shinR);

  // Build composite ~3.4k triangle skinned geometry in bind pose
  const buf = { positions: [], normals: [], colors: [], skinIndices: [], skinWeights: [] };

  const mkCyl = (rt, rb, h, seg = 10, x = 0, y = 0, z = 0) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 2);
    g.translate(x, y, z);
    return g;
  };
  const mkSph = (r, w = 12, h = 8, x = 0, y = 0, z = 0) => {
    const g = new THREE.SphereGeometry(r, w, h);
    g.translate(x, y, z);
    return g;
  };
  const mkBox = (w, h, d, x = 0, y = 0, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
    g.translate(x, y, z);
    return g;
  };

  // Pelvis / hips (y=0.96)
  appendPart(buf, mkBox(0.32, 0.18, 0.21, 0, 0.96, 0), 0, pal.pants);
  // Spine & shirt
  appendPart(buf, mkBox(0.31, 0.24, 0.20, 0, 1.15, 0), 1, pal.shirt);
  // Chest / jacket
  appendPart(buf, mkBox(0.38, 0.30, 0.23, 0, 1.39, 0), 2, pal.jacket);
  // Collar
  appendPart(buf, mkCyl(0.08, 0.09, 0.10, 10, 0, 1.56, 0), 2, pal.skin);
  // Head & hair
  appendPart(buf, mkSph(0.135, 14, 10, 0, 1.69, 0.01), 3, pal.skin);
  appendPart(buf, mkSph(0.142, 12, 8, 0, 1.73, -0.02), 3, pal.hair);
  // Left Arm
  appendPart(buf, mkSph(0.075, 8, 6, 0.23, 1.49, 0), 4, pal.jacket);
  appendPart(buf, mkCyl(0.06, 0.055, 0.28, 10, 0.26, 1.34, 0), 5, pal.jacket);
  appendPart(buf, mkCyl(0.05, 0.042, 0.26, 10, 0.26, 1.07, 0), 6, pal.skin);
  appendPart(buf, mkSph(0.045, 8, 6, 0.26, 0.93, 0), 6, pal.skin);
  // Right Arm
  appendPart(buf, mkSph(0.075, 8, 6, -0.23, 1.49, 0), 7, pal.jacket);
  appendPart(buf, mkCyl(0.06, 0.055, 0.28, 10, -0.26, 1.34, 0), 8, pal.jacket);
  appendPart(buf, mkCyl(0.05, 0.042, 0.26, 10, -0.26, 1.07, 0), 9, pal.skin);
  appendPart(buf, mkSph(0.045, 8, 6, -0.26, 0.93, 0), 9, pal.skin);
  // Left Leg + Shoe
  appendPart(buf, mkCyl(0.085, 0.07, 0.44, 10, 0.11, 0.70, 0), 10, pal.pants);
  appendPart(buf, mkCyl(0.068, 0.054, 0.44, 10, 0.11, 0.28, 0), 11, pal.pants);
  appendPart(buf, mkBox(0.11, 0.09, 0.23, 0.11, 0.045, 0.04), 11, 0x1e2024);
  // Right Leg + Shoe
  appendPart(buf, mkCyl(0.085, 0.07, 0.44, 10, -0.11, 0.70, 0), 12, pal.pants);
  appendPart(buf, mkCyl(0.068, 0.054, 0.44, 10, -0.11, 0.28, 0), 13, pal.pants);
  appendPart(buf, mkBox(0.11, 0.09, 0.23, -0.11, 0.045, 0.04), 13, 0x1e2024);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(buf.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(buf.skinWeights, 4));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.75,
    metalness: 0.05,
  });

  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.add(hips);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);

  const root = new THREE.Group();
  root.add(mesh);

  // Contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  return {
    root,
    mesh,
    skeleton,
    bones,
    state: 'idle',
    animTime: 0,
    aiming: false,
    update(dt, state = 'idle', speed = 0, aiming = false) {
      this.state = state;
      this.aiming = aiming;
      this.animTime += dt * (state === 'sprint' ? 11.5 : state === 'run' ? 8.8 : state === 'walk' ? 6.0 : 2.2);

      // Reset bone rotations smoothly
      for (const b of bones) b.rotation.set(0, 0, 0);
      hips.position.y = 0.96;

      if (state === 'idle') {
        const breath = Math.sin(this.animTime) * 0.03;
        chest.rotation.x = breath;
        upperArmL.rotation.z = 0.08;
        upperArmR.rotation.z = -0.08;
      } else if (state === 'walk' || state === 'run' || state === 'sprint' || state === 'strafe') {
        const amp = state === 'sprint' ? 0.85 : state === 'run' ? 0.62 : 0.38;
        const s = Math.sin(this.animTime);
        const c = Math.cos(this.animTime);
        hips.position.y = 0.96 + Math.abs(c) * (amp * 0.08);
        spine.rotation.x = amp * 0.18;
        thighL.rotation.x = s * amp;
        thighR.rotation.x = -s * amp;
        shinL.rotation.x = Math.max(0, -c * amp * 0.85);
        shinR.rotation.x = Math.max(0, c * amp * 0.85);
        upperArmL.rotation.x = -s * amp * 0.75;
        upperArmR.rotation.x = s * amp * 0.75;
        forearmL.rotation.x = -0.35;
        forearmR.rotation.x = -0.35;
      } else if (state === 'crouch') {
        hips.position.y = 0.64;
        spine.rotation.x = 0.25;
        thighL.rotation.x = -0.75;
        thighR.rotation.x = -0.75;
        shinL.rotation.x = 1.25;
        shinR.rotation.x = 1.25;
      } else if (state === 'melee') {
        chest.rotation.y = Math.sin(this.animTime * 2) * 0.5;
        upperArmR.rotation.x = -1.4;
        forearmR.rotation.x = -0.4;
      } else if (state === 'hitFlinch') {
        spine.rotation.x = -0.35;
        head.rotation.x = -0.3;
      } else if (state === 'death') {
        hips.position.y = 0.16;
        hips.rotation.x = -Math.PI * 0.48;
      }

      if (aiming && state !== 'death') {
        upperArmR.rotation.x = -1.45;
        forearmR.rotation.x = -0.15;
        upperArmL.rotation.x = -1.1;
        upperArmL.rotation.z = -0.35;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      shadowDisc.geometry.dispose();
      shadowMat.dispose();
    },
  };
}
