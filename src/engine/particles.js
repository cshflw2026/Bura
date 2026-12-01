/**
 * Pooled Visual Effects & Light Destruction System:
 * - Muzzle flashes, bullet tracers, brass casings, impact/blood decals (Off/Reduced/Full),
 *   chipped debris puffs, and barrel/vehicle explosions.
 * - Pre-allocated fixed-size pools with zero per-frame mesh creation or GC churn.
 */
import * as THREE from 'three';

class ParticlePool {
  constructor(scene, maxCount, geo, mat) {
    this.maxCount = maxCount;
    this.geo = geo;
    this.mat = mat;
    this.mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    this.items = Array.from({ length: maxCount }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 1,
      life: 0,
      maxLife: 1,
      gravity: 0,
      rx: 0,
      ry: 0,
    }));
    this.cursor = 0;
    this.dummy = new THREE.Object3D();
    this._hideAll();
  }

  _hideAll() {
    this.dummy.position.set(0, -9999, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.maxCount; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn({ x, y, z, vx = 0, vy = 0, vz = 0, scale = 1, maxLife = 0.5, gravity = 0, rx = 0, ry = 0 }) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxCount;
    it.active = true;
    it.x = x;
    it.y = y;
    it.z = z;
    it.vx = vx;
    it.vy = vy;
    it.vz = vz;
    it.scale = scale;
    it.life = maxLife;
    it.maxLife = maxLife;
    it.gravity = gravity;
    it.rx = rx;
    it.ry = ry;
  }

  update(dt) {
    let anyDirty = false;
    for (let i = 0; i < this.maxCount; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      anyDirty = true;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        this.dummy.position.set(0, -9999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      it.vy += it.gravity * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      if (it.gravity !== 0 && it.y < 0.05) {
        it.y = 0.05;
        it.vx *= 0.6;
        it.vz *= 0.6;
        it.vy = Math.abs(it.vy) * 0.25;
      }
      const ratio = Math.max(0.05, it.life / it.maxLife);
      this.dummy.position.set(it.x, it.y, it.z);
      this.dummy.rotation.set(it.rx, it.ry, 0);
      this.dummy.scale.setScalar(it.scale * ratio);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;

    // 1. Muzzle flashes & explosions (bright amber/orange spheres)
    this.flashPool = new ParticlePool(
      scene,
      48,
      new THREE.SphereGeometry(0.35, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb347 })
    );

    // 2. Tracers (elongated bright bolts)
    this.tracerPool = new ParticlePool(
      scene,
      40,
      new THREE.BoxGeometry(0.05, 0.05, 1.8),
      new THREE.MeshBasicMaterial({ color: 0xffe48a })
    );

    // 3. Brass casings
    this.casingPool = new ParticlePool(
      scene,
      36,
      new THREE.BoxGeometry(0.04, 0.04, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xd9b24a, metalness: 0.85, roughness: 0.25 })
    );

    // 4. Smoke / Stone dust / Debris puffs
    this.smokePool = new ParticlePool(
      scene,
      64,
      new THREE.BoxGeometry(0.28, 0.28, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x9b9284, roughness: 0.92 })
    );

    // 5. Blood particles & decals (controlled by Off / Reduced / Full)
    this.bloodPool = new ParticlePool(
      scene,
      48,
      new THREE.SphereGeometry(0.16, 6, 5),
      new THREE.MeshStandardMaterial({ color: 0x991818, roughness: 0.55 })
    );
  }

  spawnMuzzleAndTracer(origin, dir, speed = 85) {
    this.flashPool.spawn({
      x: origin.x + dir.x * 0.45,
      y: origin.y + dir.y * 0.45,
      z: origin.z + dir.z * 0.45,
      scale: 0.75,
      maxLife: 0.08,
    });
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, dir.y)));
    this.tracerPool.spawn({
      x: origin.x + dir.x * 1.4,
      y: origin.y + dir.y * 1.4,
      z: origin.z + dir.z * 1.4,
      vx: dir.x * speed,
      vy: dir.y * speed,
      vz: dir.z * speed,
      scale: 1.0,
      maxLife: 0.22,
      rx: pitch,
      ry: yaw,
    });
    // Brass casing eject right
    this.casingPool.spawn({
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: dir.z * 2.2 + (Math.random() - 0.5),
      vy: 2.8,
      vz: -dir.x * 2.2 + (Math.random() - 0.5),
      scale: 1.0,
      maxLife: 1.1,
      gravity: -16,
    });
  }

  spawnImpact(x, y, z) {
    for (let i = 0; i < 3; i++) {
      this.smokePool.spawn({
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 4,
        vy: Math.random() * 3.5 + 0.5,
        vz: (Math.random() - 0.5) * 4,
        scale: 0.65,
        maxLife: 0.45,
        gravity: -9,
      });
    }
  }

  spawnBlood(x, y, z, bloodSetting = 'reduced') {
    if (bloodSetting === 'off') return;
    const count = bloodSetting === 'full' ? 6 : 2;
    for (let i = 0; i < count; i++) {
      this.bloodPool.spawn({
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 3.5,
        vy: Math.random() * 2.4 + 0.6,
        vz: (Math.random() - 0.5) * 3.5,
        scale: bloodSetting === 'full' ? 0.95 : 0.6,
        maxLife: bloodSetting === 'full' ? 2.4 : 0.65,
        gravity: -14,
      });
    }
  }

  spawnExplosion(x, y, z) {
    for (let i = 0; i < 6; i++) {
      this.flashPool.spawn({
        x: x + (Math.random() - 0.5) * 1.6,
        y: y + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 1.6,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 6 + 2,
        vz: (Math.random() - 0.5) * 6,
        scale: 3.4,
        maxLife: 0.55,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.smokePool.spawn({
        x: x + (Math.random() - 0.5) * 2.2,
        y: y + Math.random() * 1.2,
        z: z + (Math.random() - 0.5) * 2.2,
        vx: (Math.random() - 0.5) * 8,
        vy: Math.random() * 8 + 3,
        vz: (Math.random() - 0.5) * 8,
        scale: 2.2,
        maxLife: 1.4,
        gravity: -6,
      });
    }
  }

  update(dt) {
    this.flashPool.update(dt);
    this.tracerPool.update(dt);
    this.casingPool.update(dt);
    this.smokePool.update(dt);
    this.bloodPool.update(dt);
  }

  dispose() {
    for (const p of [this.flashPool, this.tracerPool, this.casingPool, this.smokePool, this.bloodPool]) {
      this.scene.remove(p.mesh);
      p.dispose();
    }
  }
}
