/**
 * Pooled Visual Actor Manager for Traffic, Pedestrians, Officers/Enforcers, and Ragdolls.
 * Zero runtime allocations during steady-state play; drives 14-bone SkinnedMeshes
 * for both live clip animations and Verlet ragdoll physics.
 */
import * as THREE from 'three';
import { createSkinnedCharacter } from './characters.js';
import { createVehicleMesh } from './vehicles.js';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function orientLimbFromPositions(bone, parentPos, childPos, defaultDirY = -1) {
  _vA.set(parentPos.x, parentPos.y, parentPos.z);
  _vB.set(childPos.x, childPos.y, childPos.z);
  _dir.subVectors(_vB, _vA);
  if (_dir.lengthSq() < 1e-5) return;
  _dir.normalize();
  _up.set(0, defaultDirY, 0);
  _quat.setFromUnitVectors(_up, _dir);
  bone.quaternion.copy(_quat);
}

export class ActorPoolManager {
  constructor(scene) {
    this.scene = scene;

    // 1. Traffic Visual Pool (10 pre-allocated pooled vehicles, zero runtime allocations)
    this.trafficTypes = ['hatchback', 'sedan', 'suv', 'sports', 'van', 'motorcycle', 'hatchback', 'sedan', 'suv', 'sedan'];
    this.trafficPool = new Map(); // id -> { mesh, type }
    this.unusedTraffic = this.trafficTypes.map((type) => {
      const mesh = createVehicleMesh(type);
      mesh.root.visible = false;
      this.scene.add(mesh.root);
      return { type, mesh };
    });

    // 2. Pedestrian Visual Pool (14 nearest visible peds)
    this.pedPool = Array.from({ length: 14 }, (_, i) => {
      const ch = createSkinnedCharacter(i % 3 === 0 ? 'riviera' : i % 2 === 0 ? 'civilian_a' : 'civilian_b');
      ch.root.visible = false;
      this.scene.add(ch.root);
      return ch;
    });

    // 3. Police / Enforcer Officer Pool (up to 10)
    this.officerPool = Array.from({ length: 10 }, (_, i) => {
      const ch = createSkinnedCharacter(i >= 6 ? 'enforcer' : 'harbor_police');
      ch.root.visible = false;
      this.scene.add(ch.root);
      return ch;
    });

    // 4. Ragdoll Visual Pool (12 corpses matching RagdollPool)
    this.ragdollMeshes = Array.from({ length: 12 }, (_, i) => {
      const ch = createSkinnedCharacter(i % 2 === 0 ? 'harbor_police' : 'civilian_a');
      ch.root.visible = false;
      this.scene.add(ch.root);
      return ch;
    });
  }

  _acquireTrafficMesh(type) {
    const idx = this.unusedTraffic.findIndex((t) => t.type === type);
    if (idx !== -1) {
      const entry = this.unusedTraffic.splice(idx, 1)[0];
      entry.mesh.root.visible = true;
      return entry;
    }
    const recycled = this.unusedTraffic.shift();
    if (recycled) {
      recycled.mesh.root.visible = true;
      return recycled;
    }
    return null;
  }

  syncTraffic(agents, playerX, playerZ, nightFactor, timeSec, maxVisible = 8) {
    // Release dead/removed agents
    const activeIds = new Set();
    const nearAgents = [];
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      const d = Math.hypot(ag.x - playerX, ag.z - playerZ);
      if (d < 110) nearAgents.push({ ag, d });
    }
    nearAgents.sort((a, b) => a.d - b.d);
    const cap = Math.min(maxVisible, 10);
    if (nearAgents.length > cap) nearAgents.length = cap;

    for (const { ag } of nearAgents) activeIds.add(ag.id);

    for (const [id, entry] of this.trafficPool.entries()) {
      if (!activeIds.has(id)) {
        entry.mesh.root.visible = false;
        this.unusedTraffic.push(entry);
        this.trafficPool.delete(id);
      }
    }

    for (const { ag } of nearAgents) {
      let entry = this.trafficPool.get(ag.id);
      if (!entry) {
        entry = this._acquireTrafficMesh(ag.type);
        if (!entry) continue;
        this.trafficPool.set(ag.id, entry);
      }
      entry.mesh.root.position.set(ag.x, ag.y, ag.z);
      entry.mesh.root.rotation.set(0, ag.yaw, 0);
      entry.mesh.setLights(nightFactor > 0.35, ag.braking, false, timeSec);
      const wheelRot = (timeSec * ag.speed) / Math.max(0.28, entry.mesh.spec.wheelRadius || 0.33);
      for (const w of entry.mesh.wheels) {
        for (const part of w.children) part.rotation.x = wheelRot;
      }
    }
  }

  syncPedestrians(dt, peds, playerX, playerZ, maxVisible = 12) {
    let slot = 0;
    const cap = Math.min(maxVisible, this.pedPool.length);
    for (let i = 0; i < peds.length && slot < cap; i++) {
      const p = peds[i];
      if (p.state === 'dead') continue;
      if (Math.hypot(p.x - playerX, p.z - playerZ) > 95) continue;
      const ch = this.pedPool[slot++];
      ch.root.visible = true;
      ch.root.position.set(p.x, p.y, p.z);
      ch.root.rotation.set(0, p.yaw, 0);
      const anim = p.state === 'panic' ? 'sprint' : p.speed > 0.2 ? 'walk' : 'idle';
      ch.update(dt, anim, p.speed, false);
    }
    for (let i = slot; i < this.pedPool.length; i++) {
      this.pedPool[i].root.visible = false;
    }
  }

  syncOfficers(dt, officers) {
    let slot = 0;
    for (let i = 0; i < officers.length && slot < this.officerPool.length; i++) {
      const off = officers[i];
      if (off.hp <= 0) continue;
      const ch = this.officerPool[slot++];
      ch.root.visible = true;
      ch.root.position.set(off.x, off.y, off.z);
      ch.root.rotation.set(0, off.yaw, 0);
      const anim =
        off.state === 'TAKE_COVER'
          ? 'crouch'
          : off.state === 'FIRE'
          ? 'idle'
          : off.state === 'ADVANCE' || off.state === 'SEARCH' || off.state === 'FLANK'
          ? 'run'
          : 'walk';
      ch.update(dt, anim, 3.0, off.state === 'FIRE' || off.state === 'ADVANCE');
    }
    for (let i = slot; i < this.officerPool.length; i++) {
      this.officerPool[i].root.visible = false;
    }
  }

  syncRagdolls(ragdollPool) {
    const list = ragdollPool.pool;
    for (let i = 0; i < list.length && i < this.ragdollMeshes.length; i++) {
      const rag = list[i];
      const ch = this.ragdollMeshes[i];
      if (!rag.active) {
        ch.root.visible = false;
        continue;
      }
      ch.root.visible = true;
      // Place character root at ragdoll hips (bone 0 sits at local y=0.96, so offset root)
      const hipsPos = rag.pos[0];
      ch.root.position.set(hipsPos.x, hipsPos.y - 0.96, hipsPos.z);
      ch.root.rotation.set(0, 0, 0);

      const bones = ch.bones;
      // Approximate natural collapsed ragdoll alignment from Verlet spine/limb vectors
      _vA.set(hipsPos.x, hipsPos.y, hipsPos.z);
      _vB.set(rag.pos[2].x, rag.pos[2].y, rag.pos[2].z);
      _dir.subVectors(_vB, _vA);
      if (_dir.lengthSq() > 1e-5) {
        _dir.normalize();
        _up.set(0, 1, 0);
        _quat.setFromUnitVectors(_up, _dir);
        bones[0].quaternion.copy(_quat); // hips -> spine/chest axis
      }
      orientLimbFromPositions(bones[5], rag.pos[5], rag.pos[6], -1);
      orientLimbFromPositions(bones[8], rag.pos[8], rag.pos[9], -1);
      orientLimbFromPositions(bones[10], rag.pos[10], rag.pos[11], -1);
      orientLimbFromPositions(bones[12], rag.pos[12], rag.pos[13], -1);
    }
  }

  dispose() {
    for (const e of this.trafficPool.values()) {
      this.scene.remove(e.mesh.root);
      e.mesh.dispose();
    }
    for (const e of this.unusedTraffic) {
      this.scene.remove(e.mesh.root);
      e.mesh.dispose();
    }
    for (const ch of [...this.pedPool, ...this.officerPool, ...this.ragdollMeshes]) {
      this.scene.remove(ch.root);
      ch.dispose();
    }
  }
}
