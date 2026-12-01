/**
 * Arcade Raycast-Vehicle & Boat System on Rapier Physics.
 * Supports all 8 vehicle types, wheel spin/steer, suspension body roll,
 * headlights/sirens, damage states, anti-flip recovery, and safe exit checks.
 */
import * as THREE from 'three';
import { SEA_LEVEL, WORLD_HALF_SIZE } from '../sim/districts.js';
import { snapToNearestRoad } from '../sim/roadGraph.js';
import { VEHICLE_SPECS, createVehicleMesh } from './vehicles.js';

export class VehicleInstance {
  constructor(id, type, scene, physicsWorld, { x, y, z, rotY = 0, color = null }) {
    this.id = id;
    this.type = type;
    this.isBoat = type === 'speedboat';
    this.spec = VEHICLE_SPECS[type] || VEHICLE_SPECS.sedan;
    this.scene = scene;
    this.physics = physicsWorld;

    this.mesh = createVehicleMesh(type, color);
    this.scene.add(this.mesh.root);

    this.position = new THREE.Vector3(x, y, z);
    this.velocity = new THREE.Vector3();
    this.yaw = rotY;
    this.speed = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.hp = 100;
    this.maxHp = 100;
    this.driver = null; // 'player' | 'npc' | null
    this.sirenOn = false;
    this.destroyed = false;

    // Rapier RigidBody for world collisions & mass interactions
    const { RAPIER, world } = physicsWorld;
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z);
    this.rigidBody = world.createRigidBody(rbDesc);
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.spec.width * 0.48, this.spec.height * 0.45, this.spec.length * 0.48)
        .setTranslation(0, this.spec.height * 0.45, 0),
      this.rigidBody
    );

    this._syncTransform();
  }

  _syncTransform() {
    this.mesh.root.position.copy(this.position);
    this.mesh.root.rotation.set(0, this.yaw, 0);
    const halfY = this.yaw * 0.5;
    this.rigidBody.setNextKinematicTranslation({ x: this.position.x, y: this.position.y, z: this.position.z });
    this.rigidBody.setNextKinematicRotation({ x: 0, y: Math.sin(halfY), z: 0, w: Math.cos(halfY) });
  }

  applyDamage(amount) {
    if (this.destroyed) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.mesh.setDamageState(this.hp / this.maxHp);
    if (this.hp <= 0) {
      this.destroyed = true;
      return true; // exploded
    }
    return false;
  }

  recoverToRoad(roadGraph) {
    if (this.isBoat) {
      this.position.set(132, 0.05, 155);
      this.velocity.set(0, 0, 0);
      this.speed = 0;
      this.bodyRoll = 0;
      this.bodyPitch = 0;
      this._syncTransform();
      return;
    }
    const snap = snapToNearestRoad(roadGraph, this.position.x, this.position.z);
    const groundY = this.physics.sampleWalkableHeight(snap.x, snap.z);
    this.position.set(snap.x, Math.max(SEA_LEVEL + 0.3, groundY) + 0.25, snap.z);
    this.yaw = snap.heading;
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this._syncTransform();
  }

  update(dt, controls, nightFactor = 0, timeSec = 0) {
    const throttle = this.destroyed ? 0 : controls.throttle || 0;
    const brake = this.destroyed ? 1 : controls.brake || 0;
    const steer = this.destroyed ? 0 : controls.steer || 0;
    const handbrake = Boolean(controls.handbrake);

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);

    // Steering response
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steer * 0.55, 10, dt);

    if (this.isBoat) {
      // Speedboat water physics
      const surfaceY = this.physics.sampleWalkableHeight(this.position.x, this.position.z);
      const inWater = surfaceY < 0.05;
      if (inWater) {
        const accel = (throttle - brake * 0.65) * this.spec.accel;
        this.speed += accel * dt;
        this.speed *= Math.exp(-0.55 * dt);
        this.speed = THREE.MathUtils.clamp(this.speed, -10, this.spec.maxSpeed);

        const turnFactor = Math.min(1, Math.abs(this.speed) / 4.5);
        this.yaw += this.steerAngle * 2.2 * turnFactor * Math.sign(this.speed || 1) * dt;

        const nextX = this.position.x + Math.sin(this.yaw) * this.speed * dt;
        const nextZ = this.position.z + Math.cos(this.yaw) * this.speed * dt;
        const nextGround = this.physics.sampleWalkableHeight(nextX, nextZ);
        if (nextGround < 0.15) {
          this.position.x = nextX;
          this.position.z = nextZ;
        } else {
          this.speed *= -0.25; // bump gently off quay wall
        }
        this.position.y = Math.sin(timeSec * 1.8 + this.position.x * 0.1) * 0.08 + 0.02;
        this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, -this.steerAngle * (this.speed / 25) * 0.28, 6, dt);
        this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, -(this.speed / this.spec.maxSpeed) * 0.08, 5, dt);
      }
    } else {
      // Raycast-style land vehicle physics
      const accel = throttle * this.spec.accel - brake * (this.speed > 0.5 ? 24 : 10);
      this.speed += accel * dt;
      if (handbrake) this.speed *= Math.exp(-4.5 * dt);
      else if (Math.abs(throttle) < 0.05 && Math.abs(brake) < 0.05) {
        this.speed *= Math.exp(-0.85 * dt);
      }
      this.speed = THREE.MathUtils.clamp(this.speed, -14, this.spec.maxSpeed);

      const steerRate = this.type === 'motorcycle' ? 2.8 : 2.1;
      const turnDir = this.speed >= -0.1 ? 1 : -1;
      const speedTurnScale = Math.min(1, Math.abs(this.speed) / 3.5);
      this.yaw += this.steerAngle * steerRate * speedTurnScale * turnDir * dt;

      const dx = Math.sin(this.yaw) * this.speed * dt;
      const dz = Math.cos(this.yaw) * this.speed * dt;

      // Forward obstacle raycast check against buildings/walls
      const hit =
        Math.abs(this.speed) > 0.5
          ? this.physics.castRay(
              this.position.x,
              this.position.y + 0.75,
              this.position.z,
              fwdX * Math.sign(this.speed),
              0,
              fwdZ * Math.sign(this.speed),
              this.spec.length * 0.55 + Math.abs(this.speed * dt),
              this.collider
            )
          : null;

      if (hit && hit.toi < this.spec.length * 0.55) {
        if (Math.abs(this.speed) > 12) {
          this.applyDamage(Math.abs(this.speed) * 0.45);
        }
        this.speed *= -0.25;
      } else {
        this.position.x = THREE.MathUtils.clamp(this.position.x + dx, -WORLD_HALF_SIZE + 14, WORLD_HALF_SIZE - 14);
        this.position.z = THREE.MathUtils.clamp(this.position.z + dz, -WORLD_HALF_SIZE + 14, WORLD_HALF_SIZE - 14);
      }

      // Ground & bridge deck raycast / heightfield suspension
      const groundH = this.physics.sampleWalkableHeight(this.position.x, this.position.z);
      // Prevent land vehicles from driving deep underwater; clamp shallow coast & damage if submerged
      if (groundH < -0.9) {
        this.speed *= 0.9;
        this.position.y = THREE.MathUtils.damp(this.position.y, groundH, 6, dt);
        this.applyDamage(18 * dt);
      } else {
        this.position.y = THREE.MathUtils.damp(this.position.y, groundH + 0.04, 18, dt);
      }

      // Slope pitch from front/rear sample
      const fH = this.physics.sampleWalkableHeight(this.position.x + fwdX * 1.6, this.position.z + fwdZ * 1.6);
      const bH = this.physics.sampleWalkableHeight(this.position.x - fwdX * 1.6, this.position.z - fwdZ * 1.6);
      const slopePitch = -Math.atan2(fH - bH, 3.2);
      const latRoll = -this.steerAngle * (this.speed / this.spec.maxSpeed) * (this.type === 'motorcycle' ? 0.48 : 0.14);
      this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, slopePitch, 10, dt);
      this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, latRoll, 10, dt);

      // Wheel rotation & front steer visual
      this.wheelSpin += (this.speed / Math.max(0.25, this.spec.wheelRadius)) * dt;
      this.mesh.wheels.forEach((w, idx) => {
        if (this.type === 'motorcycle') {
          if (idx === 0) w.rotation.y = this.steerAngle * 0.65;
        } else {
          if (idx < 2) w.rotation.y = this.steerAngle * 0.65;
        }
        w.children.forEach((part) => {
          part.rotation.x = this.wheelSpin;
        });
      });
    }

    this.mesh.chassisPivot.rotation.x = this.bodyPitch;
    this.mesh.chassisPivot.rotation.z = this.bodyRoll;
    this.mesh.setLights(nightFactor > 0.35 || this.driver !== null, brake > 0.2 || handbrake, this.sirenOn, timeSec);
    this._syncTransform();
  }

  getSafeExitPosition() {
    const sideX = Math.cos(this.yaw);
    const sideZ = -Math.sin(this.yaw);
    for (const sign of [-1, 1]) {
      const dist = this.spec.width * 0.6 + 0.9;
      const ex = this.position.x + sideX * dist * sign;
      const ez = this.position.z + sideZ * dist * sign;
      const blocked = this.physics.castRay(this.position.x, this.position.y + 0.8, this.position.z, sideX * sign, 0, sideZ * sign, dist, this.collider);
      if (!blocked) {
        const ey = Math.max(SEA_LEVEL, this.physics.sampleWalkableHeight(ex, ez));
        return { x: ex, y: ey + 0.1, z: ez };
      }
    }
    return { x: this.position.x, y: this.position.y + 1.6, z: this.position.z };
  }

  dispose() {
    this.scene.remove(this.mesh.root);
    this.mesh.dispose();
    this.physics.world.removeRigidBody(this.rigidBody);
  }
}

export class VehicleManager {
  constructor(scene, physicsWorld, roadGraph) {
    this.scene = scene;
    this.physics = physicsWorld;
    this.roadGraph = roadGraph;
    this.vehicles = new Map();
  }

  spawn(id, type, opts) {
    if (this.vehicles.has(id)) return this.vehicles.get(id);
    const v = new VehicleInstance(id, type, this.scene, this.physics, opts);
    this.vehicles.set(id, v);
    return v;
  }

  remove(id) {
    const v = this.vehicles.get(id);
    if (!v) return;
    v.dispose();
    this.vehicles.delete(id);
  }

  findNearestEnterable(pos, maxDist = 4.5) {
    let best = null;
    let bestD = maxDist;
    for (const v of this.vehicles.values()) {
      if (v.destroyed) continue;
      const d = Math.hypot(v.position.x - pos.x, v.position.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  dispose() {
    for (const v of this.vehicles.values()) v.dispose();
    this.vehicles.clear();
  }
}
