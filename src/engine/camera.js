/**
 * Collision-aware damped third-person camera rig supporting:
 * - On-foot follow cam
 * - Over-the-shoulder Aim mode (FOV 44)
 * - Dynamic speed-FOV vehicle & boat chase cam
 * - In-engine cutscene camera override
 */
import * as THREE from 'three';

const _target = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class CameraRig {
  constructor(camera, physicsWorld) {
    this.camera = camera;
    this.physics = physicsWorld;
    this.yaw = 0;
    this.pitch = 0.18;
    this.currentPos = new THREE.Vector3(0, 5, 10);
    this.currentLook = new THREE.Vector3(0, 2, 0);
    this.cutscene = null; // { pos: {x,y,z}, look: {x,y,z}, fov }
    this.shake = 0;
  }

  addLookDelta(dx, dy) {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -0.35, 1.15);
  }

  setCutscene(cutsceneSpec) {
    this.cutscene = cutsceneSpec;
  }

  triggerShake(amount) {
    this.shake = Math.min(0.6, this.shake + amount);
  }

  update(dt, { targetPos, vehicle = null, aiming = false, cameraZoomAlt = false }) {
    if (this.cutscene) {
      this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, this.cutscene.pos.x, 4.5, dt);
      this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, this.cutscene.pos.y, 4.5, dt);
      this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, this.cutscene.pos.z, 4.5, dt);
      this.currentLook.x = THREE.MathUtils.damp(this.currentLook.x, this.cutscene.look.x, 5.5, dt);
      this.currentLook.y = THREE.MathUtils.damp(this.currentLook.y, this.cutscene.look.y, 5.5, dt);
      this.currentLook.z = THREE.MathUtils.damp(this.currentLook.z, this.cutscene.look.z, 5.5, dt);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.cutscene.fov || 46, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    let dist = vehicle ? (cameraZoomAlt ? 8.2 : 5.8) : aiming ? 1.95 : 4.2;
    let heightOffset = vehicle ? (cameraZoomAlt ? 3.1 : 2.2) : aiming ? 1.58 : 1.52;
    let shoulderX = !vehicle ? (aiming ? 0.58 : 0.42) : 0;

    if (vehicle && Math.abs(vehicle.speed) > 4) {
      // Gently trail behind driving direction when user isn't actively dragging
      const targetYaw = vehicle.yaw + Math.PI;
      let diff = ((targetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * (1 - Math.exp(-2.2 * dt));
    }

    _target.set(targetPos.x, targetPos.y + heightOffset, targetPos.z);

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    const rightX = cosY;
    const rightZ = -sinY;

    _desiredPos.set(
      _target.x + sinY * cosP * dist + rightX * shoulderX,
      _target.y + sinP * dist,
      _target.z + cosY * cosP * dist + rightZ * shoulderX
    );

    // Wall collision raycast so camera never clips inside limestone walls
    _dir.subVectors(_desiredPos, _target);
    const rayLen = _dir.length();
    if (rayLen > 0.1 && this.physics) {
      _dir.multiplyScalar(1 / rayLen);
      const exclude = vehicle ? vehicle.collider : null;
      const hit = this.physics.castRay(_target.x, _target.y, _target.z, _dir.x, _dir.y, _dir.z, rayLen, exclude);
      if (hit && hit.toi < rayLen) {
        const safeDist = Math.max(0.65, hit.toi - 0.28);
        _desiredPos.copy(_target).addScaledVector(_dir, safeDist);
      }
    }

    // Prevent camera going underwater
    if (_desiredPos.y < 0.7) _desiredPos.y = 0.7;

    const jumpDist = Math.hypot(
      targetPos.x - this.currentLook.x,
      targetPos.z - this.currentLook.z
    );
    if (jumpDist > 40) {
      this.currentPos.copy(_desiredPos);
    } else {
      this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, _desiredPos.x, 14, dt);
      this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, _desiredPos.y, 14, dt);
      this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, _desiredPos.z, 14, dt);
    }

    if (this.shake > 0.001) {
      this.camera.position.set(
        this.currentPos.x + (Math.random() - 0.5) * this.shake,
        this.currentPos.y + (Math.random() - 0.5) * this.shake,
        this.currentPos.z + (Math.random() - 0.5) * this.shake
      );
      this.shake *= Math.exp(-12 * dt);
    } else {
      this.camera.position.copy(this.currentPos);
    }

    this.currentLook.copy(_target);
    this.camera.lookAt(this.currentLook);

    // Dynamic FOV
    let targetFov = 58;
    if (aiming && !vehicle) targetFov = 44;
    else if (vehicle) targetFov = 58 + Math.min(13, Math.abs(vehicle.speed) * 0.32);

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}
