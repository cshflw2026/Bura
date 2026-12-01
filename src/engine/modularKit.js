/**
 * 40-piece Adriatic Modular Architectural Kit + 3-LOD building assembler.
 * All geometries carry baked vertex-color AO and bottom-center ground alignment.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyVertexColorAO } from './materials.js';

export const MODULAR_PIECE_IDS = [
  'wall_stone_4m', 'wall_plaster_4m', 'wall_corner_stone', 'wall_parapet',
  'arch_ground_4m', 'arcade_pillar', 'door_arched', 'door_shopfront',
  'window_shuttered_l', 'window_shuttered_r', 'window_dormer', 'window_rose',
  'balcony_stone', 'balcony_iron_rail', 'cornice_trim', 'string_course',
  'roof_gable_4m', 'roof_hipped_4m', 'roof_ridge_cap', 'roof_terrace',
  'chimney_stone', 'chimney_cap', 'stairs_stone_run', 'stair_balustrade',
  'awning_cafe_striped', 'laundry_line', 'shutter_pair_open', 'flower_box',
  'quay_wall_8m', 'quay_coping', 'pier_deck_8m', 'pier_piling',
  'tower_base_6m', 'tower_shaft_6m', 'tower_belfry', 'tower_spire',
  'warehouse_bay_8m', 'container_20ft', 'crane_gantry_leg', 'lighthouse_shaft',
];

const PLASTER_PALETTE = [0xf0e7d5, 0xe7d4b6, 0xdec1a0, 0xe5ceb5, 0xd8c3a5];
const SHUTTER_PALETTE = [0x2c4f3e, 0x284566, 0x7c322b, 0x475a3e];

export function scaleBoxUVs(geo, w, h, d, tileMeters = 3.0) {
  const uv = geo.attributes.uv;
  const nrm = geo.attributes.normal;
  const pos = geo.attributes.position;
  if (!uv || !nrm || !pos) return geo;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (ny > 0.7) {
      uv.setXY(i, px / tileMeters, pz / tileMeters);
    } else if (nx > 0.7) {
      uv.setXY(i, pz / tileMeters, py / tileMeters);
    } else {
      uv.setXY(i, px / tileMeters, py / tileMeters);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function boxGeo(w, h, d, x = 0, y = 0, z = 0, colorHex = 0xffffff, bottomAo = 0.65, tileMeters = 3.6) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  scaleBoxUVs(g, w, h, d, tileMeters);
  applyVertexColorAO(g, colorHex, bottomAo, 1.0);
  return g;
}

function addToBucket(bucket, geo) {
  // Ensure consistent attributes for merging (position, normal, uv, color)
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!nonIndexed.attributes.color) {
    applyVertexColorAO(nonIndexed, 0xffffff, 0.85, 1.0);
  }
  bucket.push(nonIndexed);
}

/**
 * Build a complete multi-story Adriatic townhouse as a single LOD0 Group (batched by material!)
 * plus a simplified LOD1/LOD2 impostor mesh so draw calls stay low.
 */
export function buildAdriaticBuilding({
  width = 8,
  depth = 8,
  floors = 3,
  seed = 1,
  style = 'old_town', // 'old_town' | 'waterfront' | 'villa' | 'warehouse'
  hasArcade = false,
  hasAwning = false,
  materials,
}) {
  const lod = new THREE.LOD();
  const floorH = style === 'warehouse' ? 4.8 : 3.35;
  const totalH = floors * floorH;

  const limestoneBucket = [];
  const plasterBucket = [];
  const roofBucket = [];
  const shutterBucket = [];
  const ironBucket = [];
  const glassBucket = [];

  const plasterColor = PLASTER_PALETTE[Math.abs(seed) % PLASTER_PALETTE.length];
  const shutterColor = SHUTTER_PALETTE[Math.abs(seed * 7) % SHUTTER_PALETTE.length];
  const wallTint = style === 'old_town' && seed % 3 === 0 ? 0xe4d2b4 : plasterColor;

  if (style === 'warehouse') {
    const body = boxGeo(width, totalH, depth, 0, totalH * 0.5, 0, 0x6f767c, 0.58);
    addToBucket(plasterBucket, body);
    const roof = new THREE.ConeGeometry(Math.max(width, depth) * 0.72, 1.6, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
    roof.translate(0, totalH + 0.8, 0);
    applyVertexColorAO(roof, 0x5c6268, 0.75, 1.0);
    addToBucket(roofBucket, roof);
  } else {
    // Ground floor limestone base (or arcade arches)
    if (hasArcade) {
      const bays = Math.max(2, Math.round(width / 4));
      const bayW = width / bays;
      // Back wall recessed
      addToBucket(limestoneBucket, boxGeo(width, floorH, depth - 1.6, 0, floorH * 0.5, -0.8, 0xd8c3a0, 0.55));
      // Front columns & lintel
      for (let i = 0; i <= bays; i++) {
        const px = -width * 0.5 + i * bayW;
        const clampedX = i === 0 ? px + 0.35 : i === bays ? px - 0.35 : px;
        addToBucket(limestoneBucket, boxGeo(0.68, floorH - 0.65, 0.7, clampedX, (floorH - 0.65) * 0.5, depth * 0.5 - 0.35, 0xdfc9a6, 0.52));
      }
      addToBucket(limestoneBucket, boxGeo(width, 0.75, 0.85, 0, floorH - 0.37, depth * 0.5 - 0.42, 0xe4d2b4, 0.85));
    } else {
      addToBucket(limestoneBucket, boxGeo(width, floorH, depth, 0, floorH * 0.5, 0, 0xdcc7a4, 0.56));
    }

    // Upper plaster floors
    if (floors > 1) {
      const upperH = (floors - 1) * floorH;
      addToBucket(plasterBucket, boxGeo(width - 0.08, upperH, depth - 0.08, 0, floorH + upperH * 0.5, 0, wallTint, 0.74));
    }

    // String course & roof cornice
    for (let f = 1; f <= floors; f++) {
      addToBucket(limestoneBucket, boxGeo(width + 0.24, 0.22, depth + 0.24, 0, f * floorH, 0, 0xead8ba, 0.88));
    }

    // Windows, shutters & balconies on front and back facades
    const bays = Math.max(1, Math.floor(width / 3.2));
    const stepX = width / (bays + 0.4);
    for (let f = 0; f < floors; f++) {
      if (f === 0 && hasArcade) continue;
      const wy = f * floorH + 1.75;
      for (let b = 0; b < bays; b++) {
        const wx = (b - (bays - 1) * 0.5) * stepX;
        const fz = depth * 0.5 + 0.03;
        // Stone window sill & lintel
        addToBucket(limestoneBucket, boxGeo(1.18, 0.14, 0.18, wx, wy - 0.78, fz, 0xead8ba, 0.8));
        addToBucket(limestoneBucket, boxGeo(1.14, 0.14, 0.16, wx, wy + 0.78, fz, 0xead8ba, 0.9));
        // Emissive window glass
        addToBucket(glassBucket, boxGeo(0.92, 1.38, 0.06, wx, wy, fz - 0.02, 0xffffff, 1.0));
        // Paired louvered shutters
        addToBucket(shutterBucket, boxGeo(0.42, 1.38, 0.07, wx - 0.72, wy, fz + 0.02, shutterColor, 0.78));
        addToBucket(shutterBucket, boxGeo(0.42, 1.38, 0.07, wx + 0.72, wy, fz + 0.02, shutterColor, 0.78));

        // Balcony on floor 1 center bay
        if (f === 1 && b === Math.floor(bays / 2)) {
          addToBucket(limestoneBucket, boxGeo(1.85, 0.16, 0.75, wx, wy - 0.82, fz + 0.34, 0xe2cfb0, 0.75));
          addToBucket(ironBucket, boxGeo(1.85, 0.06, 0.06, wx, wy - 0.1, fz + 0.68, 0x22262a, 0.9));
          for (let rx = -0.8; rx <= 0.81; rx += 0.32) {
            addToBucket(ironBucket, boxGeo(0.05, 0.72, 0.05, wx + rx, wy - 0.45, fz + 0.68, 0x22262a, 0.8));
          }
        }
      }
    }

    // Ground door
    if (!hasArcade) {
      addToBucket(shutterBucket, boxGeo(1.2, 2.25, 0.12, 0, 1.12, depth * 0.5 + 0.04, 0x5c3a21, 0.65));
      addToBucket(limestoneBucket, boxGeo(1.5, 2.45, 0.14, 0, 1.22, depth * 0.5 + 0.01, 0xead8ba, 0.65));
    }

    // Striped waterfront cafe awning
    if (hasAwning) {
      const awningColor = seed % 2 === 0 ? 0xb8462c : 0x245675;
      const aw = boxGeo(width * 0.86, 0.14, 2.1, 0, 2.9, depth * 0.5 + 1.05, awningColor, 0.85);
      aw.rotateX(0.24);
      addToBucket(shutterBucket, aw);
      addToBucket(ironBucket, boxGeo(0.06, 2.6, 0.06, -width * 0.38, 1.3, depth * 0.5 + 1.9, 0x22262a, 0.6));
      addToBucket(ironBucket, boxGeo(0.06, 2.6, 0.06, width * 0.38, 1.3, depth * 0.5 + 1.9, 0x22262a, 0.6));
    }

    // Pitched terracotta hipped roof + stone chimney
    const roofH = style === 'villa' ? 1.8 : 2.35;
    const roofGeo = new THREE.ConeGeometry(1.0, roofH, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale((width + 0.8) / Math.SQRT2, 1, (depth + 0.8) / Math.SQRT2);
    roofGeo.translate(0, totalH + roofH * 0.5, 0);
    applyVertexColorAO(roofGeo, 0xca6a48, 0.72, 1.0);
    addToBucket(roofBucket, roofGeo);

    addToBucket(
      limestoneBucket,
      boxGeo(0.75, 1.35, 0.75, width * 0.24, totalH + roofH * 0.55, -depth * 0.15, 0xdcc7a4, 0.75)
    );
  }

  const hiGroup = new THREE.Group();
  const attachMerged = (bucket, mat, cast = true) => {
    if (bucket.length === 0) return;
    const merged = mergeGeometries(bucket, false);
    for (const g of bucket) g.dispose();
    if (!merged) return;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    hiGroup.add(m);
  };

  attachMerged(limestoneBucket, materials.limestone, true);
  attachMerged(plasterBucket, materials.plaster, true);
  attachMerged(roofBucket, materials.terracotta, true);
  attachMerged(shutterBucket, materials.woodShutter, false);
  attachMerged(ironBucket, materials.wroughtIron, false);
  attachMerged(glassBucket, materials.glassWindow, false);

  lod.addLevel(hiGroup, 0);

  // LOD1 / LOD2 distant impostor (2 merged boxes)
  const impGroup = new THREE.Group();
  const impBody = boxGeo(width, totalH, depth, 0, totalH * 0.5, 0, wallTint, 0.62);
  const impRoof = boxGeo(width + 0.5, 1.2, depth + 0.5, 0, totalH + 0.6, 0, 0xb85a3a, 0.8);
  const impBodyMesh = new THREE.Mesh(impBody, materials.plaster);
  const impRoofMesh = new THREE.Mesh(impRoof, materials.terracotta);
  impGroup.add(impBodyMesh, impRoofMesh);
  lod.addLevel(impGroup, 95);

  return lod;
}

/**
 * Build the Old Town Clock Tower landmark (Gradski Zvonik).
 */
export function buildClockTower(materials) {
  const g = new THREE.Group();
  const stone = [];
  const roof = [];
  const iron = [];
  const glass = [];

  addToBucket(stone, boxGeo(5.6, 16.0, 5.6, 0, 8.0, 0, 0xe2cfb0, 0.52));
  addToBucket(stone, boxGeo(6.1, 0.6, 6.1, 0, 16.1, 0, 0xead8ba, 0.8));
  // Belfry pillars
  for (const sx of [-2.0, 2.0]) {
    for (const sz of [-2.0, 2.0]) {
      addToBucket(stone, boxGeo(0.95, 4.4, 0.95, sx, 18.6, sz, 0xe6d3b3, 0.72));
    }
  }
  addToBucket(stone, boxGeo(5.8, 0.55, 5.8, 0, 21.0, 0, 0xead8ba, 0.85));
  // Clock faces
  addToBucket(glass, boxGeo(2.0, 2.0, 0.12, 0, 13.5, 2.84, 0xffffff, 1.0));
  addToBucket(glass, boxGeo(2.0, 2.0, 0.12, 0, 13.5, -2.84, 0xffffff, 1.0));
  addToBucket(iron, boxGeo(0.14, 0.8, 0.08, 0, 13.8, 2.91, 0x1e2226, 1.0));
  addToBucket(iron, boxGeo(0.6, 0.14, 0.08, 0.28, 13.5, 2.91, 0x1e2226, 1.0));

  const spire = new THREE.ConeGeometry(3.4, 5.2, 4);
  spire.rotateY(Math.PI / 4);
  spire.translate(0, 23.8, 0);
  applyVertexColorAO(spire, 0xb85a3a, 0.75, 1.0);
  addToBucket(roof, spire);

  const mk = (b, mat) => {
    const merged = mergeGeometries(b, false);
    b.forEach((x) => x.dispose());
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  mk(stone, materials.limestone);
  mk(roof, materials.terracotta);
  mk(iron, materials.wroughtIron);
  mk(glass, materials.glassWindow);
  return g;
}

/**
 * Build the Lighthouse Landmark (Svjetionik) for Lighthouse Island.
 */
export function buildLighthouse(materials) {
  const g = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(3.4, 4.2, 4.0, 12);
  baseGeo.translate(0, 2.0, 0);
  applyVertexColorAO(baseGeo, 0xd8c3a0, 0.55, 0.95);
  const baseMesh = new THREE.Mesh(baseGeo, materials.limestone);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;

  const towerGeo = new THREE.CylinderGeometry(1.9, 2.9, 18.0, 12);
  towerGeo.translate(0, 13.0, 0);
  applyVertexColorAO(towerGeo, 0xf2ead9, 0.72, 1.0);
  const towerMesh = new THREE.Mesh(towerGeo, materials.plaster);
  towerMesh.castShadow = true;
  towerMesh.receiveShadow = true;

  const galleryGeo = new THREE.CylinderGeometry(2.7, 2.5, 0.55, 12);
  galleryGeo.translate(0, 22.1, 0);
  const galleryMesh = new THREE.Mesh(galleryGeo, materials.wroughtIron);

  const lanternGeo = new THREE.CylinderGeometry(1.5, 1.5, 2.4, 10);
  lanternGeo.translate(0, 23.5, 0);
  const lanternMesh = new THREE.Mesh(lanternGeo, materials.lampEmissive);

  const capGeo = new THREE.ConeGeometry(2.0, 1.8, 10);
  capGeo.translate(0, 25.6, 0);
  const capMesh = new THREE.Mesh(capGeo, materials.wroughtIron);

  g.add(baseMesh, towerMesh, galleryMesh, lanternMesh, capMesh);
  return g;
}
