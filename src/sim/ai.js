/**
 * Pure Police & Hostile AI Tactical Decision Engine.
 * Guarantees legal actions only (no dead-end states, bounded velocities, deterministic transitions).
 */

export const AI_STATES = Object.freeze({
  PATROL: 'PATROL',
  PURSUIT_DRIVE: 'PURSUIT_DRIVE',
  PIT_MANEUVER: 'PIT_MANEUVER',
  DISMOUNT: 'DISMOUNT',
  ADVANCE: 'ADVANCE',
  TAKE_COVER: 'TAKE_COVER',
  FLANK: 'FLANK',
  FIRE: 'FIRE',
  RELOAD: 'RELOAD',
  SEARCH: 'SEARCH',
  DEAD: 'DEAD',
});

export function createPoliceAgent({ id, role = 'officer', x, y, z, hp = 85, weapon = 'pistol' }) {
  return {
    id,
    role, // 'officer' | 'enforcer' | 'boss'
    state: AI_STATES.PATROL,
    x,
    y,
    z,
    yaw: 0,
    hp,
    maxHp: hp,
    weapon,
    magAmmo: weapon === 'smg' ? 24 : weapon === 'shotgun' ? 6 : 12,
    magSize: weapon === 'smg' ? 24 : weapon === 'shotgun' ? 6 : 12,
    fireCooldown: 0,
    reloadTimer: 0,
    stateTimer: 0,
    flankSign: id.endsWith('1') || id.endsWith('3') ? 1 : -1,
  };
}

/**
 * Compute next legal AI decision for a foot officer / hostile enforcer.
 * Returns { action, moveDirX, moveDirZ, speed, shouldFire, targetYaw }.
 */
export function decideFootAI(agent, dt, { targetX, targetZ, hasLOS, wantedLevel, isHostileMission = false }) {
  if (agent.hp <= 0) {
    agent.state = AI_STATES.DEAD;
    return { action: AI_STATES.DEAD, moveDirX: 0, moveDirZ: 0, speed: 0, shouldFire: false, targetYaw: agent.yaw };
  }

  agent.fireCooldown = Math.max(0, agent.fireCooldown - dt);
  agent.stateTimer += dt;

  const dx = targetX - agent.x;
  const dz = targetZ - agent.z;
  const dist = Math.hypot(dx, dz);
  const invD = dist > 1e-4 ? 1 / dist : 0;
  const dirX = dx * invD;
  const dirZ = dz * invD;
  const targetYaw = Math.atan2(dirX, dirZ);

  // Reload if empty
  if (agent.magAmmo <= 0) {
    if (agent.state !== AI_STATES.RELOAD) {
      agent.state = AI_STATES.RELOAD;
      agent.reloadTimer = 1.6;
    }
    agent.reloadTimer -= dt;
    if (agent.reloadTimer <= 0) {
      agent.magAmmo = agent.magSize;
      agent.state = AI_STATES.ADVANCE;
    }
    return { action: AI_STATES.RELOAD, moveDirX: 0, moveDirZ: 0, speed: 0, shouldFire: false, targetYaw };
  }

  if (!isHostileMission && wantedLevel === 0) {
    agent.state = AI_STATES.PATROL;
    return { action: AI_STATES.PATROL, moveDirX: Math.sin(agent.yaw), moveDirZ: Math.cos(agent.yaw), speed: 1.4, shouldFire: false, targetYaw: agent.yaw };
  }

  if (!hasLOS) {
    agent.state = AI_STATES.SEARCH;
    return { action: AI_STATES.SEARCH, moveDirX: dirX, moveDirZ: dirZ, speed: 4.4, shouldFire: false, targetYaw };
  }

  // Within firing range with LOS
  if (dist < 28) {
    // Low HP or periodic cover/flank cycle
    if (agent.hp < agent.maxHp * 0.45 && (Math.floor(agent.stateTimer) % 5 < 2)) {
      agent.state = AI_STATES.TAKE_COVER;
      // Strafe perpendicular to cover
      const sx = -dirZ * agent.flankSign;
      const sz = dirX * agent.flankSign;
      return { action: AI_STATES.TAKE_COVER, moveDirX: sx, moveDirZ: sz, speed: 2.6, shouldFire: false, targetYaw };
    }

    if (dist > 14 && (Math.floor(agent.stateTimer) % 6 === 0)) {
      agent.state = AI_STATES.FLANK;
      const fx = (dirX * 0.65 - dirZ * 0.75 * agent.flankSign);
      const fz = (dirZ * 0.65 + dirX * 0.75 * agent.flankSign);
      return { action: AI_STATES.FLANK, moveDirX: fx, moveDirZ: fz, speed: 4.2, shouldFire: false, targetYaw };
    }

    agent.state = AI_STATES.FIRE;
    let shouldFire = false;
    if (agent.fireCooldown <= 0) {
      shouldFire = true;
      agent.magAmmo -= 1;
      agent.fireCooldown = agent.weapon === 'smg' ? 0.24 : agent.weapon === 'shotgun' ? 0.95 : 0.58;
    }
    const moveScale = dist < 8 ? 0 : 1.5;
    return { action: AI_STATES.FIRE, moveDirX: dirX, moveDirZ: dirZ, speed: moveScale, shouldFire, targetYaw };
  }

  agent.state = AI_STATES.ADVANCE;
  return { action: AI_STATES.ADVANCE, moveDirX: dirX, moveDirZ: dirZ, speed: 5.2, shouldFire: false, targetYaw };
}

/**
 * Police Pursuit Vehicle AI decision: Pursuit, PIT maneuver, or Dismount when close.
 */
export function decideCruiserAI(cruiser, { targetX, targetZ, targetSpeed }) {
  const dx = targetX - cruiser.x;
  const dz = targetZ - cruiser.z;
  const dist = Math.hypot(dx, dz);
  const desiredYaw = Math.atan2(dx, dz);

  let diff = ((desiredYaw - cruiser.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;

  if (dist < 11 && Math.abs(targetSpeed) < 3.5) {
    return { action: AI_STATES.DISMOUNT, throttle: 0, brake: 1, steer: 0 };
  }

  if (dist < 14 && Math.abs(targetSpeed) > 8) {
    // PIT maneuver offset
    return {
      action: AI_STATES.PIT_MANEUVER,
      throttle: 1,
      brake: 0,
      steer: Math.max(-1, Math.min(1, (diff + 0.18) * 2.2)),
    };
  }

  return {
    action: AI_STATES.PURSUIT_DRIVE,
    throttle: 1,
    brake: Math.abs(diff) > 1.2 ? 0.4 : 0,
    steer: Math.max(-1, Math.min(1, diff * 2.0)),
  };
}
