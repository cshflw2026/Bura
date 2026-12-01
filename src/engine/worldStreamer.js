/**
 * Chunked 3D World Streamer (128m chunks), Road/Bridge/Landmark builders,
 * Distant Skyline Impostors, Weather (Clear / Overcast / Rain), and amortized load queue.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHUNK_SIZE, ChunkPlanner, getChunkKey, parseChunkKey } from '../sim/chunks.js';
import { BRIDGE_SPAN, getBridgeDeckHeight, getDistrictAt, getGroundHeight } from '../sim/districts.js';
import { applyVertexColorAO } from './materials.js';
import { buildAdriaticBuilding, buildClockTower, buildLighthouse, scaleBoxUVs } from './modularKit.js';
import {
  buildBougainvilleaPlanter,
  buildCafeSet,
  buildCypressBatch,
  buildHarborBollard,
  buildOliveBatch,
  buildStreetLamp,
} from './props.js';

const CONTAINER_COLORS = [0xb8442a, 0x245978, 0x3f6b4e, 0xd49635];

function disposeObjectGeometries(rootObj) {
  rootObj.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      obj.geometry.dispose();
    }
  });
}

function bakeStaticIntoBuckets(rootObj, buckets) {
  rootObj.updateMatrixWorld(true);
  rootObj.traverse((child) => {
    if (!child.isMesh || !child.geometry || !child.material) return;
    const mat = child.material;
    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { material: mat, geos: [], castShadow: false, receiveShadow: false };
      buckets.set(mat, bucket);
    }
    const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    g.applyMatrix4(child.matrixWorld);

    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (mat.vertexColors) {
      if (!g.attributes.color) {
        const col = new Float32Array(count * 3);
        col.fill(1.0);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
    } else if (g.attributes.color) {
      g.deleteAttribute('color');
    }
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
        g.deleteAttribute(attrName);
      }
    }

    bucket.castShadow = bucket.castShadow || child.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || child.receiveShadow;
    bucket.geos.push(g);
  });
}

function flushBucketsToGroup(buckets, targetGroup) {
  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    targetGroup.add(mesh);
  }
}

export class WorldStreamer {
  constructor(scene, materials, layout, physicsWorld = null) {
    this.scene = scene;
    this.materials = materials;
    this.layout = layout;
    this.physics = physicsWorld;
    this.planner = new ChunkPlanner();

    this.chunkGroups = new Map(); // chunkKey -> { group, disposables }
    this.loadQueue = [];
    this.globalGroup = new THREE.Group();
    this.scene.add(this.globalGroup);
    this.globalDisposables = [];

    // Pre-index layout entities by chunkKey for O(1) streaming
    this.buildingsByChunk = new Map();
    this.treesByChunk = new Map();
    this.propsByChunk = new Map();
    this._indexEntities();

    this._buildGlobalRoadsAndBridge();
    this._buildLandmarksAndSkyline();
    this._initRainSystem();

    this.weather = 'clear';
    this.wetness = 0;
  }

  _indexEntities() {
    const addTo = (map, item) => {
      const k = item.chunkKey || getChunkKey(item.x, item.z);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    };
    for (const b of this.layout.buildings) addTo(this.buildingsByChunk, b);
    for (const t of this.layout.trees) addTo(this.treesByChunk, t);
    for (const p of this.layout.props) addTo(this.propsByChunk, p);
  }

  _buildGlobalRoadsAndBridge() {
    const m = this.materials;
    const roadGroup = new THREE.Group();
    const { roadGraph } = this.layout;

    for (const edge of roadGraph.edges) {
      const a = roadGraph.nodeMap.get(edge.from);
      const b = roadGraph.nodeMap.get(edge.to);
      if (edge.isBridge) continue; // Bridge built separately with arch

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const segs = Math.max(2, Math.ceil(len / 24));
      const yaw = Math.atan2(dx, dz);

      for (let i = 0; i < segs; i++) {
        const t0 = i / segs;
        const t1 = (i + 1) / segs;
        const x0 = a.x + dx * t0;
        const z0 = a.z + dz * t0;
        const x1 = a.x + dx * t1;
        const z1 = a.z + dz * t1;
        const y0 = getGroundHeight(this.layout.seed, x0, z0);
        const y1 = getGroundHeight(this.layout.seed, x1, z1);
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        const pitch = -Math.atan2(y1 - y0, segLen);

        const geo = new THREE.PlaneGeometry(edge.width, segLen + 0.8);
        geo.rotateX(-Math.PI / 2);
        const uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) {
          uv.setXY(k, uv.getX(k), uv.getY(k) * (segLen / 12));
        }
        const mesh = new THREE.Mesh(geo, m.asphalt);
        mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.09, (z0 + z1) * 0.5);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = yaw;
        mesh.rotation.x = pitch;
        mesh.receiveShadow = true;
        roadGroup.add(mesh);
        this.globalDisposables.push(geo);
      }
    }

    // Arched South Bridge to Lighthouse Island
    const segs = 12;
    const spanLen = BRIDGE_SPAN.zEnd - BRIDGE_SPAN.zStart;
    const segLen = spanLen / segs;
    for (let i = 0; i < segs; i++) {
      const z0 = BRIDGE_SPAN.zStart + i * segLen;
      const z1 = z0 + segLen;
      const h0 = getBridgeDeckHeight(BRIDGE_SPAN.x, z0) ?? 1.8;
      const h1 = getBridgeDeckHeight(BRIDGE_SPAN.x, z1) ?? 1.8;
      const pitch = -Math.atan2(h1 - h0, segLen);

      const deckGeo = new THREE.BoxGeometry(BRIDGE_SPAN.halfWidth * 2, 0.75, segLen + 0.35);
      scaleBoxUVs(deckGeo, BRIDGE_SPAN.halfWidth * 2, 0.75, segLen, 4);
      applyVertexColorAO(deckGeo, 0xd8c3a0, 0.68, 1.0);
      const deck = new THREE.Mesh(deckGeo, m.limestone);
      deck.position.set(BRIDGE_SPAN.x, (h0 + h1) * 0.5 - 0.38, (z0 + z1) * 0.5);
      deck.rotation.x = pitch;
      deck.receiveShadow = true;
      deck.castShadow = true;

      const roadTopGeo = new THREE.PlaneGeometry(BRIDGE_SPAN.halfWidth * 1.75, segLen + 0.35);
      roadTopGeo.rotateX(-Math.PI / 2);
      const roadTop = new THREE.Mesh(roadTopGeo, m.asphalt);
      roadTop.position.set(BRIDGE_SPAN.x, (h0 + h1) * 0.5 + 0.04, (z0 + z1) * 0.5);
      roadTop.rotation.x = pitch;
      roadTop.receiveShadow = true;

      roadGroup.add(deck, roadTop);
      this.globalDisposables.push(deckGeo, roadTopGeo);

      if (i % 2 === 0 && i > 0) {
        const pierGeo = new THREE.BoxGeometry(2.4, h0 + 5, 2.4);
        applyVertexColorAO(pierGeo, 0xc9b38c, 0.45, 0.95);
        const pier = new THREE.Mesh(pierGeo, m.limestone);
        pier.position.set(BRIDGE_SPAN.x, (h0 - 5) * 0.5, z0);
        pier.castShadow = true;
        roadGroup.add(pier);
        this.globalDisposables.push(pierGeo);
      }
    }

    const roadBuckets = new Map();
    bakeStaticIntoBuckets(roadGroup, roadBuckets);
    disposeObjectGeometries(roadGroup);
    flushBucketsToGroup(roadBuckets, this.globalGroup);
    this.globalDisposables.length = 0;
  }

  _buildLandmarksAndSkyline() {
    const m = this.materials;
    for (const lm of this.layout.landmarks) {
      if (lm.type === 'clock_tower') {
        const tower = buildClockTower(m);
        tower.position.set(lm.x, lm.y, lm.z);
        this.globalGroup.add(tower);
      } else if (lm.type === 'lighthouse') {
        const lh = buildLighthouse(m);
        lh.position.set(lm.x, lm.y, lm.z);
        this.globalGroup.add(lh);
      } else if (lm.type === 'pier') {
        const pierGeo = new THREE.BoxGeometry(9.0, 0.7, 48);
        scaleBoxUVs(pierGeo, 9.0, 0.7, 48, 3.5);
        applyVertexColorAO(pierGeo, 0xd8c3a0, 0.65, 1.0);
        const pier = new THREE.Mesh(pierGeo, m.cobble);
        pier.position.set(lm.x, lm.y, lm.z);
        pier.receiveShadow = true;
        this.globalGroup.add(pier);
        this.globalDisposables.push(pierGeo);
      } else if (lm.type === 'crane') {
        const cg = new THREE.Group();
        cg.position.set(lm.x, lm.y, lm.z);
        const legGeo = new THREE.BoxGeometry(1.4, 24, 1.4);
        applyVertexColorAO(legGeo, 0xb8442a, 0.62, 1.0);
        for (const lx of [-6, 6]) {
          for (const lz of [-4, 4]) {
            const leg = new THREE.Mesh(legGeo, m.industrialSteel);
            leg.position.set(lx, 12, lz);
            leg.castShadow = true;
            cg.add(leg);
          }
        }
        const boomGeo = new THREE.BoxGeometry(5.5, 2.2, 34);
        applyVertexColorAO(boomGeo, 0xc95234, 0.75, 1.0);
        const boom = new THREE.Mesh(boomGeo, m.industrialSteel);
        boom.position.set(0, 24.5, 8);
        boom.castShadow = true;
        cg.add(boom);
        this.globalGroup.add(cg);
        this.globalDisposables.push(legGeo, boomGeo);
      }
    }

    // Distant coastal mountain ring silhouettes on horizon
    const rimGeo = new THREE.CylinderGeometry(960, 1080, 75, 36, 1, true);
    rimGeo.translate(0, 26, 0);
    applyVertexColorAO(rimGeo, 0x627358, 0.45, 0.9);
    const rim = new THREE.Mesh(rimGeo, m.terrain);
    this.globalGroup.add(rim);
    this.globalDisposables.push(rimGeo);
  }

  _initRainSystem() {
    const count = 320;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 18;
      const rz = (Math.random() - 0.5) * 44;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.12;
      positions[i * 6 + 4] = ry - 1.1;
      positions[i * 6 + 5] = rz;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xc2d4e4, transparent: true, opacity: 0.45 });
    this.rainMesh = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainMesh.visible = false;
    this.rainMesh.frustumCulled = false;
    this.scene.add(this.rainMesh);
  }

  _buildChunk(chunkKey) {
    if (this.chunkGroups.has(chunkKey)) return;
    const m = this.materials;
    const group = new THREE.Group();
    const disposables = [];
    const { centerX, centerZ } = parseChunkKey(chunkKey);

    // 1. Terrain Heightfield Mesh (16x16 grid per 128m chunk)
    const segs = 16;
    const tGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    tGeo.rotateX(-Math.PI / 2);
    const pos = tGeo.attributes.position;
    const uv = tGeo.attributes.uv;
    const colors = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      const wy = getGroundHeight(this.layout.seed, wx, wz);
      pos.setY(i, wy);
      uv.setXY(i, wx / 7.5, wz / 7.5);

      const dist = getDistrictAt(wx, wz);
      if (wy < 0.2) {
        cTmp.setHex(0x9b8a6b); // wet seabed sand
      } else if (dist === 'harbor' || dist === 'old_town') {
        cTmp.setHex(0xb4a488); // warm travertine / cobble paving
      } else if (dist === 'industrial') {
        cTmp.setHex(0x696e74); // concrete yard
      } else if (dist === 'island') {
        cTmp.setHex(wy > 6 ? 0x5d6e44 : 0xb29a74);
      } else {
        cTmp.setHex(wy > 18 ? 0x52633c : 0x6b784a);
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    uv.needsUpdate = true;
    tGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    tGeo.computeVertexNormals();
    const tMesh = new THREE.Mesh(tGeo, m.terrain);
    tMesh.position.set(centerX, 0, centerZ);
    tMesh.receiveShadow = true;
    group.add(tMesh);
    disposables.push(tGeo);

    // 2. Buildings in this chunk (extract LOD0 into per-material chunk batch)
    const chunkBuckets = new Map();
    const bList = this.buildingsByChunk.get(chunkKey) || [];
    for (const bs of bList) {
      const b = buildAdriaticBuilding({
        width: bs.width,
        depth: bs.depth,
        floors: bs.floors,
        seed: bs.seed,
        style: bs.style,
        hasArcade: bs.hasArcade,
        hasAwning: bs.hasAwning,
        materials: m,
      });
      b.position.set(bs.x, bs.y, bs.z);
      b.rotation.y = bs.rotY || 0;
      b.updateMatrixWorld(true);
      const hiGroup = b.levels[0]?.object;
      if (hiGroup) bakeStaticIntoBuckets(hiGroup, chunkBuckets);
      disposeObjectGeometries(b);

      if (bs.hasPool) {
        const poolGeo = new THREE.BoxGeometry(5.6, 0.2, 3.4);
        const pool = new THREE.Mesh(poolGeo, m.poolWater);
        pool.position.set(bs.x + bs.width * 0.65, bs.y + 0.15, bs.z + 2);
        bakeStaticIntoBuckets(pool, chunkBuckets);
        poolGeo.dispose();
      }
    }

    // 3. Props in this chunk (static props batched by material; explosive barrels stay individual)
    const pList = this.propsByChunk.get(chunkKey) || [];
    for (const p of pList) {
      let obj = null;
      if (p.type === 'lamp') obj = buildStreetLamp(m);
      else if (p.type === 'bollard') obj = buildHarborBollard(m);
      else if (p.type === 'cafe') obj = buildCafeSet(m, 0xf2e9d8);
      else if (p.type === 'planter') obj = buildBougainvilleaPlanter(m);
      else if (p.type === 'container') {
        const cGeo = new THREE.BoxGeometry(6.1, 2.6, 2.44);
        applyVertexColorAO(cGeo, CONTAINER_COLORS[p.colorIndex % 4], 0.65, 1.0);
        obj = new THREE.Mesh(cGeo, m.industrialSteel);
        obj.position.y = 1.3;
        obj.castShadow = true;
      } else if (p.type === 'barrel') {
        const bGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 10);
        applyVertexColorAO(bGeo, 0xc83728, 0.6, 1.0);
        obj = new THREE.Mesh(bGeo, m.industrialSteel);
        obj.position.set(p.x, p.y + 0.55, p.z);
        obj.rotation.y = p.rotY || 0;
        obj.userData.explosiveBarrelId = p.id;
        group.add(obj);
        continue;
      }
      if (obj) {
        obj.position.x = p.x;
        obj.position.y += p.y;
        obj.position.z = p.z;
        obj.rotation.y = p.rotY || 0;
        bakeStaticIntoBuckets(obj, chunkBuckets);
        disposeObjectGeometries(obj);
      }
    }

    flushBucketsToGroup(chunkBuckets, group);

    // 4. Instanced Trees in this chunk
    const tList = this.treesByChunk.get(chunkKey) || [];
    const cypresses = tList.filter((t) => t.kind === 'cypress');
    const olives = tList.filter((t) => t.kind === 'olive');
    const cBatch = buildCypressBatch(cypresses, m, this.scene);
    const oBatch = buildOliveBatch(olives, m, this.scene);
    group.add(cBatch.group, oBatch.group);

    this.scene.add(group);
    this.chunkGroups.set(chunkKey, { group, disposables, cBatch, oBatch });
    this.physics?.loadChunk(chunkKey, bList, pList);
  }

  _unloadChunk(chunkKey) {
    const entry = this.chunkGroups.get(chunkKey);
    if (!entry) return;
    entry.cBatch?.dispose();
    entry.oBatch?.dispose();
    entry.group.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
    for (const d of entry.disposables) d.dispose();
    this.scene.remove(entry.group);
    this.chunkGroups.delete(chunkKey);
    this.physics?.unloadChunk(chunkKey);
  }

  setWeather(weather) {
    this.weather = weather;
  }

  /**
   * Stream chunks around focus position. Loads at most maxLoadsPerFrame chunks to prevent frame hitching.
   */
  update(focusPos, viewDistance, dt, skyRig, maxLoadsPerFrame = 1) {
    const diff = this.planner.update(focusPos.x, focusPos.z, viewDistance);
    for (const k of diff.toUnload) {
      this.loadQueue = this.loadQueue.filter((q) => q !== k);
      this._unloadChunk(k);
    }
    for (const k of diff.toLoad) {
      if (!this.loadQueue.includes(k)) this.loadQueue.push(k);
    }

    let loaded = 0;
    while (this.loadQueue.length > 0 && loaded < maxLoadsPerFrame) {
      const nextKey = this.loadQueue.shift();
      if (this.planner.loaded.has(nextKey)) {
        this._buildChunk(nextKey);
        loaded++;
      }
    }

    // Update LODs & wetness
    const targetWet = this.weather === 'rain' ? 1.0 : this.weather === 'overcast' ? 0.25 : 0.0;
    this.wetness = THREE.MathUtils.damp(this.wetness, targetWet, 1.5, dt);
    this.materials.setNightAndWetness(skyRig ? (skyRig.timeHours < 6 || skyRig.timeHours > 19 ? 1 : 0) : 0, this.wetness);

    this.rainMesh.visible = this.weather === 'rain';
    if (this.rainMesh.visible) {
      this.rainMesh.position.set(focusPos.x, (focusPos.y || 2) + 1, focusPos.z);
      const posAttr = this.rainGeo.attributes.position;
      const fall = dt * 26;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - fall;
        if (y < -2) y += 18;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }
  }

  /**
   * Synchronously warm chunks around spawn so frame 0 has complete terrain & buildings.
   */
  warmAround(focusPos, viewDistance) {
    const diff = this.planner.update(focusPos.x, focusPos.z, viewDistance);
    for (const k of diff.toUnload) {
      this.loadQueue = this.loadQueue.filter((q) => q !== k);
      this._unloadChunk(k);
    }
    for (const k of diff.toLoad) {
      this._buildChunk(k);
    }
  }

  dispose() {
    for (const k of [...this.chunkGroups.keys()]) {
      this._unloadChunk(k);
    }
    this.globalGroup.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
    for (const d of this.globalDisposables) d.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.scene.remove(this.globalGroup);
    this.scene.remove(this.rainMesh);
  }
}
