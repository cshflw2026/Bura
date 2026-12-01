/**
 * Phase 1 Graphics Prototype Scene:
 * Stari Grad + Luka i Riva at golden hour with tiled limestone cobble,
 * sculpted hillside backdrop, cypress/olive groves, cafe tables, bougainvillea planters,
 * warm night streetlamp pools, moored boats, composite car, and Marko Vidak.
 */
import * as THREE from 'three';
import { createProceduralTextures } from './textures.js';
import { MaterialLibrary, applyVertexColorAO } from './materials.js';
import { SkyRig } from './sky.js';
import { AdriaticWater } from './water.js';
import { buildAdriaticBuilding, buildClockTower, scaleBoxUVs } from './modularKit.js';
import {
  buildCypressBatch,
  buildOliveBatch,
  buildStreetLamp,
  buildHarborBollard,
  buildFishingBoat,
  buildCafeSet,
  buildBougainvilleaPlanter,
} from './props.js';
import { createSkinnedCharacter } from './characters.js';
import { createVehicleMesh } from './vehicles.js';

function createLampGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 190, 95, 0.72)');
  g.addColorStop(0.45, 'rgba(255, 155, 65, 0.25)');
  g.addColorStop(1, 'rgba(255, 150, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PrototypeScene {
  constructor(gameRenderer) {
    this.gr = gameRenderer;
    this.scene = gameRenderer.scene;
    this.camera = gameRenderer.camera;

    this.textures = createProceduralTextures(gameRenderer.renderer);
    this.materials = new MaterialLibrary(this.textures);
    this.sky = new SkyRig(this.scene);
    this.water = new AdriaticWater(this.scene, { minX: -200, maxX: 200, minZ: -200, maxZ: 22 });

    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.disposables = [];

    this.lampGlowTex = createLampGlowTexture();
    this.lampGlowMat = new THREE.MeshBasicMaterial({
      map: this.lampGlowTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.isNight = false;
    this.timeHours = 17.75;
    this.targetTimeHours = 17.75;
    this.elapsed = 0;

    this._buildStreet();
    this.camera.position.set(22, 5.4, 28);
    this.camera.lookAt(-3, 4.2, -2);
  }

  _buildStreet() {
    const m = this.materials;

    // 1. Cobblestone Waterfront Promenade (Riva) + Quay Wall with world-scale UVs
    const promGeo = new THREE.BoxGeometry(170, 1.6, 16);
    promGeo.translate(0, 0.8, 14);
    scaleBoxUVs(promGeo, 170, 1.6, 16, 4.0);
    applyVertexColorAO(promGeo, 0xebdfc8, 0.74, 1.0);
    const promMesh = new THREE.Mesh(promGeo, m.cobble);
    promMesh.receiveShadow = true;
    this.group.add(promMesh);
    this.disposables.push(promGeo);

    const quayWallGeo = new THREE.BoxGeometry(170, 2.0, 1.2);
    quayWallGeo.translate(0, 0.65, 22.1);
    scaleBoxUVs(quayWallGeo, 170, 2.0, 1.2, 3.2);
    applyVertexColorAO(quayWallGeo, 0xd8c29d, 0.45, 0.96);
    const quayWall = new THREE.Mesh(quayWallGeo, m.limestone);
    quayWall.receiveShadow = true;
    quayWall.castShadow = true;
    this.group.add(quayWall);
    this.disposables.push(quayWallGeo);

    // 2. Coastal Asphalt Road with crisp 9.5m repeated road stripe tiling
    const roadGeo = new THREE.BoxGeometry(170, 0.14, 9.5);
    roadGeo.translate(0, 1.56, 1.5);
    const uv = roadGeo.attributes.uv;
    const nrm = roadGeo.attributes.normal;
    const pos = roadGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(nrm.getY(i)) > 0.7) {
        // Map road Z across [0..1] for centered lane dashes and repeat along X
        uv.setXY(i, (pos.getZ(i) + 3.25) / 9.5, pos.getX(i) / 11.0);
      }
    }
    uv.needsUpdate = true;
    const roadMesh = new THREE.Mesh(roadGeo, m.asphalt);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);
    this.disposables.push(roadGeo);

    // 3. Old Town Elevated Stone Terrace & Plaza
    const plazaGeo = new THREE.BoxGeometry(170, 1.75, 48);
    plazaGeo.translate(0, 0.875, -27);
    scaleBoxUVs(plazaGeo, 170, 1.75, 48, 4.0);
    applyVertexColorAO(plazaGeo, 0xe2d5be, 0.76, 1.0);
    const plazaMesh = new THREE.Mesh(plazaGeo, m.cobble);
    plazaMesh.receiveShadow = true;
    this.group.add(plazaMesh);
    this.disposables.push(plazaGeo);

    // 4. Sculpted Adriatic Limestone & Olive Scrub Hillside Ridge
    const hillGeo = new THREE.PlaneGeometry(240, 110, 48, 24);
    hillGeo.rotateX(-Math.PI / 2);
    const hPos = hillGeo.attributes.position;
    const hCol = new Float32Array(hPos.count * 3);
    const cRock = new THREE.Color(0xcab693);
    const cScrub = new THREE.Color(0x6c7c50);
    const cTmp = new THREE.Color();
    for (let i = 0; i < hPos.count; i++) {
      const x = hPos.getX(i);
      const z = hPos.getZ(i) - 86;
      hPos.setZ(i, z);
      const distFromTown = Math.max(0, -34 - z);
      const ridge = Math.sin(x * 0.045) * 4.5 + Math.cos(x * 0.11 + z * 0.08) * 2.2;
      const y = Math.min(34, distFromTown * 0.42 + ridge * (distFromTown / 45));
      hPos.setY(i, Math.max(0.5, y));
      const rockMix = Math.max(0, Math.min(1, 0.35 + Math.sin(x * 0.16 + y * 0.3) * 0.35));
      cTmp.copy(cScrub).lerp(cRock, rockMix);
      hCol[i * 3] = cTmp.r;
      hCol[i * 3 + 1] = cTmp.g;
      hCol[i * 3 + 2] = cTmp.b;
    }
    hillGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));
    hillGeo.computeVertexNormals();
    const hillMesh = new THREE.Mesh(hillGeo, m.terrain);
    hillMesh.receiveShadow = true;
    this.group.add(hillMesh);
    this.disposables.push(hillGeo);

    // 5. Modular Adriatic Buildings
    const buildingSpecs = [
      { x: -34, z: -10, w: 12, d: 9, floors: 3, seed: 11, hasArcade: true, hasAwning: true },
      { x: -21, z: -9.5, w: 10, d: 9, floors: 4, seed: 22, hasArcade: false, hasAwning: true },
      { x: -9, z: -10, w: 11, d: 9, floors: 3, seed: 33, hasArcade: true, hasAwning: false },
      { x: 14, z: -10, w: 12, d: 9, floors: 3, seed: 44, hasArcade: true, hasAwning: true },
      { x: 28, z: -9.5, w: 11, d: 9, floors: 4, seed: 55, hasArcade: false, hasAwning: false },
      { x: -24, z: -26, w: 12, d: 10, floors: 4, seed: 66, hasArcade: false, hasAwning: false },
      { x: -2, z: -27, w: 14, d: 10, floors: 3, seed: 77, hasArcade: true, hasAwning: false },
      { x: 18, z: -26, w: 11, d: 10, floors: 4, seed: 88, hasArcade: false, hasAwning: false },
    ];
    for (const bs of buildingSpecs) {
      const b = buildAdriaticBuilding({
        width: bs.w,
        depth: bs.d,
        floors: bs.floors,
        seed: bs.seed,
        hasArcade: bs.hasArcade,
        hasAwning: bs.hasAwning,
        materials: m,
      });
      b.position.set(bs.x, 1.72, bs.z);
      this.group.add(b);
    }

    // Old Town Clock Tower
    const tower = buildClockTower(m);
    tower.position.set(2.5, 1.72, -13.5);
    this.group.add(tower);

    // 6. Streetlamps (with warm glow discs), Bollards, Cafe Tables & Bougainvillea Planters
    for (let x = -36; x <= 36; x += 18) {
      const lamp = buildStreetLamp(m, this.lampGlowMat);
      lamp.position.set(x, 1.6, 8.2);
      lamp.rotation.y = Math.PI / 2;
      this.group.add(lamp);

      const bollard = buildHarborBollard(m);
      bollard.position.set(x + 6, 1.6, 21.4);
      this.group.add(bollard);
    }

    for (const [cx, cz, col] of [
      [-16, 11.2, 0xf2e9d8],
      [-11.5, 11.2, 0xb8462c],
      [11, 11.2, 0xf2e9d8],
      [15.5, 11.2, 0x245675],
    ]) {
      const cafe = buildCafeSet(m, col);
      cafe.position.set(cx, 1.6, cz);
      this.group.add(cafe);
    }

    for (const px of [-24, -4, 8, 22]) {
      const planter = buildBougainvilleaPlanter(m);
      planter.position.set(px, 1.6, 18.8);
      this.group.add(planter);
    }

    // 7. Instanced Cypress & Olive Trees
    this.cypressBatch = buildCypressBatch(
      [
        { x: -42, y: 1.7, z: -12, scale: 1.15 },
        { x: -15, y: 1.7, z: -20, scale: 1.2 },
        { x: 9, y: 1.7, z: -22, scale: 1.25 },
        { x: 38, y: 1.7, z: -13, scale: 1.15 },
        { x: -34, y: 13.0, z: -56, scale: 1.4 },
        { x: -8, y: 14.0, z: -58, scale: 1.5 },
        { x: 18, y: 13.5, z: -55, scale: 1.45 },
        { x: 38, y: 14.0, z: -60, scale: 1.35 },
      ],
      m,
      this.scene
    );
    this.oliveBatch = buildOliveBatch(
      [
        { x: -29, y: 1.6, z: 10.5, scale: 0.95 },
        { x: -5, y: 1.6, z: 10.5, scale: 1.0 },
        { x: 21, y: 1.6, z: 10.5, scale: 0.92 },
      ],
      m,
      this.scene
    );

    // 8. Moored Adriatic Fishing Boats framed prominently in the harbor foreground
    this.boats = [];
    const boat1 = buildFishingBoat(m, 0xf2ece1, 0x1c5c78);
    boat1.position.set(-2.5, 0.0, 26.2);
    boat1.rotation.y = Math.PI * 0.48;
    this.group.add(boat1);
    this.boats.push(boat1);

    const boat2 = buildFishingBoat(m, 0xe8dec9, 0x87332a);
    boat2.position.set(14.5, 0.0, 27.0);
    boat2.rotation.y = -Math.PI * 0.52;
    this.group.add(boat2);
    this.boats.push(boat2);

    // 9. Hero Composite Vehicle
    this.heroCar = createVehicleMesh('sports', 0xc94f3a);
    this.heroCar.root.position.set(-4, 1.63, 2.2);
    this.heroCar.root.rotation.y = Math.PI * 0.46;
    this.group.add(this.heroCar.root);

    // 10. Hero Skinned Character (Marko Vidak)
    this.heroChar = createSkinnedCharacter('default');
    this.heroChar.root.position.set(3.5, 1.6, 12.2);
    this.heroChar.root.rotation.y = -0.35;
    this.group.add(this.heroChar.root);
  }

  toggleDayNight() {
    this.isNight = !this.isNight;
    this.targetTimeHours = this.isNight ? 23.2 : 17.75;
    return this.isNight;
  }

  update(dt) {
    this.elapsed += dt;
    this.timeHours = THREE.MathUtils.damp(this.timeHours, this.targetTimeHours, 3.2, dt);

    const camAngle = Math.sin(this.elapsed * 0.14) * 0.25;
    const targetCamX = 15 + Math.sin(camAngle) * 12;
    const targetCamZ = 28.5 + Math.cos(camAngle) * 4.0;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 3.0, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 3.0, dt);
    this.camera.position.y = 5.5;
    this.camera.lookAt(-2, 4.2, -1);

    const { nightFactor } = this.sky.update(this.timeHours, this.camera.position, 'clear');
    this.materials.setNightAndWetness(nightFactor, 0);
    this.lampGlowMat.opacity = nightFactor * 0.9;
    this.water.update(this.elapsed, this.sky, this.gr.tierConfig?.waterNormals ?? true);

    this.boats.forEach((b, idx) => {
      b.position.y = Math.sin(this.elapsed * 1.6 + idx * 1.7) * 0.08;
      b.rotation.z = Math.sin(this.elapsed * 1.2 + idx) * 0.035;
      b.rotation.x = Math.cos(this.elapsed * 1.4 + idx) * 0.02;
    });

    this.heroCar.setLights(nightFactor > 0.35, false, false, this.elapsed);
    this.heroChar.update(dt, 'idle', 0, false);
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.isMesh) obj.geometry?.dispose();
    });
    for (const g of this.disposables) g.dispose();
    this.lampGlowTex.dispose();
    this.lampGlowMat.dispose();
    this.cypressBatch?.dispose();
    this.oliveBatch?.dispose();
    this.heroCar?.dispose();
    this.heroChar?.dispose();
    this.water.dispose();
    this.sky.dispose();
    this.materials.dispose();
    this.scene.remove(this.group);
  }
}
