/**
 * Third-person Player Character Controller with Rapier capsule collision,
 * stair step-up, slope handling, ledge climbing, swimming, cover snapping,
 * and stuck-recovery.
 */
import * as THREE from 'three';
import { SEA_LEVEL, WORLD_HALF_SIZE } from '../sim/districts.js';
import { snapToNearestRoad } from '../sim/roadGraph.js';
import { createSkinnedCharacter } from './characters.js';

export class PlayerController {
  constructor(scene, physicsWorld, roadGraph, startPos = { x: -42, y: 2.0, z: 36 }) {
    this.scene = scene;
    this.physics = physicsWorld;
    this.roadGraph = roadGraph;

    this.char = createSkinnedCharacter('default');
    this.scene.add(this.char.root);

    this.position = new THREE.Vector3(startPos.x, startPos.y, startPos.z);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI;
    this.char.root.position.copy(this.position);
    this.char.root.rotation.y = this.yaw;
    this.grounded = false;
    this.swimming = false;
    this.inCover = false;
    this.crouching = false;
    this.inVehicle = null;

    this.stuckTimer = 0;
    this.lastProgressPos = this.position.clone();

    // Rapier kinematic-like controller capsule for collision resolution
    const { RAPIER, world } = physicsWorld;
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      startPos.x,
      startPos.y + 0.9,
      startPos.z
    );
    this.rigidBody = world.createRigidBody(rbDesc);
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(0.52, 0.34),
      this.rigidBody
    );
    this.charController = world.createCharacterController(0.04);
    this.charController.enableAutostep(0.45, 0.25, true);
    this.charController.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.charController.setMinSlopeSlideAngle((52 * Math.PI) / 180);
    this.charController.enableSnapToGround(0.35);
  }

  setOutfit(outfitKey) {
    const pos = this.position.clone();
    const rot = this.yaw;
    this.scene.remove(this.char.root);
    this.char.dispose();
    this.char = createSkinnedCharacter(outfitKey);
    this.char.root.position.copy(pos);
    this.char.root.rotation.y = rot;
    this.scene.add(this.char.root);
  }

  teleport(x, y, z) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.rigidBody.setNextKinematicTranslation({ x, y: y + 0.9, z });
    this.char.root.position.copy(this.position);
  }

  recoverToRoad() {
    const snap = snapToNearestRoad(this.roadGraph, this.position.x, this.position.z);
    const groundY = this.physics.sampleWalkableHeight(snap.x, snap.z);
    this.teleport(snap.x, Math.max(SEA_LEVEL + 0.5, groundY) + 0.5, snap.z);
  }

  update(dt, input, cameraYaw, stateFlags = {}) {
    if (this.inVehicle) {
      this.char.root.visible = false;
      this.position.copy(this.inVehicle.position);
      return;
    }
    this.char.root.visible = true;

    const moveX = input.moveX || 0;
    const moveY = input.moveY || 0;
    const mag = Math.min(1, Math.hypot(moveX, moveY));

    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    // Forward is -sinY, -cosY from camera yaw
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const wishX = fwdX * moveY + rightX * moveX;
    const wishZ = fwdZ * moveY + rightZ * moveX;
    const wishLen = Math.hypot(wishX, wishZ);
    const dirX = wishLen > 1e-4 ? wishX / wishLen : 0;
    const dirZ = wishLen > 1e-4 ? wishZ / wishLen : 0;

    // Surface check for swimming
    const surfaceY = this.physics.sampleWalkableHeight(this.position.x, this.position.z);
    this.swimming = surfaceY < -0.4 && this.position.y <= SEA_LEVEL + 0.25;

    const aiming = Boolean(input.aim);
    const sprinting = Boolean(input.sprint) && !aiming && !this.crouching && mag > 0.2;
    const maxSpeed = this.swimming ? 4.2 : aiming ? 3.4 : sprinting ? 9.2 : 5.4;

    if (this.swimming) {
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, dirX * maxSpeed, 6, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, dirZ * maxSpeed, 6, dt);
      this.velocity.y = THREE.MathUtils.damp(this.velocity.y, (SEA_LEVEL - 0.55 - this.position.y) * 5, 6, dt);
      this.grounded = true;
    } else {
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, dirX * maxSpeed * mag, 12, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, dirZ * maxSpeed * mag, 12, dt);

      if (this.grounded && input.jump) {
        // Check small ledge mantle in front of player
        const ledgeHit = this.physics.castRay(
          this.position.x,
          this.position.y + 0.65,
          this.position.z,
          Math.sin(this.yaw),
          0,
          Math.cos(this.yaw),
          1.1,
          this.collider
        );
        const topClear = !this.physics.castRay(
          this.position.x,
          this.position.y + 1.45,
          this.position.z,
          Math.sin(this.yaw),
          0,
          Math.cos(this.yaw),
          1.1,
          this.collider
        );
        this.velocity.y = ledgeHit && topClear ? 8.2 : 6.4;
        this.grounded = false;
      }

      this.velocity.y -= 18.0 * dt;
      if (this.velocity.y < -28) this.velocity.y = -28;
    }

    // Cover snap check when aiming or near wall
    this.inCover = false;
    if (input.crouch || (aiming && mag < 0.1)) {
      const wallHit = this.physics.castRay(
        this.position.x,
        this.position.y + 0.9,
        this.position.z,
        Math.sin(this.yaw),
        0,
        Math.cos(this.yaw),
        0.95,
        this.collider
      );
      if (wallHit) this.inCover = true;
    }

    // Rapier character controller collision resolution
    const desiredDx = this.velocity.x * dt;
    const desiredDy = this.velocity.y * dt;
    const desiredDz = this.velocity.z * dt;

    this.charController.computeColliderMovement(this.collider, {
      x: desiredDx,
      y: desiredDy,
      z: desiredDz,
    });
    const corr = this.charController.computedMovement();
    this.position.x += corr.x;
    this.position.y += corr.y;
    this.position.z += corr.z;

    this.grounded = this.swimming || this.charController.computedGrounded();
    if (this.grounded && this.velocity.y < 0 && !this.swimming) {
      this.velocity.y = -0.5;
    }

    // Safety floor clamp so player can NEVER fall through unloaded terrain
    const minSurface = Math.max(SEA_LEVEL - 0.6, surfaceY);
    if (this.position.y < minSurface - 0.5) {
      this.position.y = minSurface;
      this.velocity.y = 0;
      this.grounded = true;
    }

    // World boundary clamp
    this.position.x = THREE.MathUtils.clamp(this.position.x, -WORLD_HALF_SIZE + 12, WORLD_HALF_SIZE - 12);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -WORLD_HALF_SIZE + 12, WORLD_HALF_SIZE - 12);

    this.rigidBody.setNextKinematicTranslation({
      x: this.position.x,
      y: this.position.y + 0.9,
      z: this.position.z,
    });

    // Facing rotation
    if (aiming) {
      const targetYaw = cameraYaw + Math.PI;
      this.yaw = dampAngle(this.yaw, targetYaw, 14, dt);
    } else if (wishLen > 0.1) {
      const targetYaw = Math.atan2(dirX, dirZ);
      this.yaw = dampAngle(this.yaw, targetYaw, 12, dt);
    }

    this.char.root.position.copy(this.position);
    this.char.root.rotation.y = this.yaw;

    // Animation state selection
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    let animState = 'idle';
    if (stateFlags.dead) animState = 'death';
    else if (stateFlags.flinchTimer > 0) animState = 'hitFlinch';
    else if (stateFlags.meleeTimer > 0) animState = 'melee';
    else if (this.inCover || this.crouching) animState = 'crouch';
    else if (horizSpeed > 6.6) animState = 'sprint';
    else if (horizSpeed > 3.2) animState = 'run';
    else if (horizSpeed > 0.35) animState = 'walk';

    this.char.update(dt, animState, horizSpeed, aiming);

    // Stuck detection for automated testing
    if (mag > 0.5 && this.position.distanceToSquared(this.lastProgressPos) < 0.01) {
      this.stuckTimer += dt;
    } else {
      this.stuckTimer = 0;
      this.lastProgressPos.copy(this.position);
    }
  }

  dispose() {
    this.scene.remove(this.char.root);
    this.char.dispose();
    this.physics.world.removeCharacterController(this.charController);
    this.physics.world.removeRigidBody(this.rigidBody);
  }
}

function dampAngle(current, target, lambda, dt) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}
