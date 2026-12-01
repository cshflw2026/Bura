/**
 * Data-Driven Linear Story Mission State Machine & 6 Connected Story Missions.
 * Non-skippable step enforcement, prerequisite checks, checkpoints, fail recovery,
 * and in-engine letterbox cutscene cues. Pure module: zero DOM, zero WebGL.
 */
import { addCashCents } from './economy.js';

export const STORY_MISSIONS = [
  {
    id: 'm1_cargo',
    titleKey: 'm1_title',
    rewardCents: 120000,
    startTrigger: { x: -45, z: -8 },
    cutscene: {
      pos: { x: -58, y: 6.2, z: 12 },
      look: { x: -45, y: 2.2, z: -8 },
      fov: 44,
      duration: 2.6,
      subtitleKey: 'm1_sub_1',
    },
    steps: [
      {
        id: 'pickup_arch',
        type: 'reach',
        objKey: 'm1_obj_1',
        subKey: 'm1_sub_1',
        target: { x: -20, z: -120, r: 10 },
        requireVehicle: false,
      },
      {
        id: 'deliver_port',
        type: 'reach',
        objKey: 'm1_obj_2',
        subKey: 'm1_sub_2',
        target: { x: 515, z: -105, r: 14 },
        wantedOnStart: 1,
      },
    ],
  },
  {
    id: 'm2_debt',
    titleKey: 'm2_title',
    requires: 'm1_cargo',
    rewardCents: 200000,
    startTrigger: { x: 420, z: -165 },
    cutscene: {
      pos: { x: 405, y: 5.5, z: -148 },
      look: { x: 425, y: 2.4, z: -168 },
      fov: 45,
      duration: 2.6,
      subtitleKey: 'm2_sub_1',
    },
    steps: [
      {
        id: 'clear_yard',
        type: 'clear_and_barrels',
        objKey: 'm2_obj_1',
        subKey: 'm2_sub_1',
        target: { x: 615, z: -155, r: 30 },
        spawnEnemies: 3,
        barrelsNeeded: 2,
      },
      {
        id: 'escape_van',
        type: 'reach',
        objKey: 'm2_obj_2',
        subKey: 'm2_sub_2',
        target: { x: 420, z: -165, r: 14 },
        requireVehicle: true,
        spawnVehicle: { type: 'van', x: 622, z: -145 },
      },
    ],
  },
  {
    id: 'm3_race',
    titleKey: 'm3_title',
    requires: 'm2_debt',
    rewardCents: 280000,
    startTrigger: { x: -320, z: 22 },
    cutscene: {
      pos: { x: -335, y: 5.2, z: 36 },
      look: { x: -315, y: 2.0, z: 18 },
      fov: 46,
      duration: 2.4,
      subtitleKey: 'm3_sub_1',
    },
    steps: [
      {
        id: 'highway_gates',
        type: 'checkpoints',
        objKey: 'm3_obj_1',
        subKey: 'm3_sub_1',
        requireVehicle: true,
        timeLimitSec: 135,
        checkpoints: [
          { x: -460, z: -40, r: 15 },
          { x: -480, z: -265, r: 15 },
          { x: 240, z: -265, r: 15 },
          { x: 340, z: -220, r: 15 },
          { x: -20, z: 22, r: 16 },
        ],
      },
    ],
  },
  {
    id: 'm4_container',
    titleKey: 'm4_title',
    requires: 'm3_race',
    rewardCents: 380000,
    startTrigger: { x: 340, z: 22 },
    cutscene: {
      pos: { x: 465, y: 9.0, z: 58 },
      look: { x: 540, y: 3.0, z: 75 },
      fov: 45,
      duration: 2.6,
      subtitleKey: 'm4_sub_1',
    },
    steps: [
      {
        id: 'clear_berth',
        type: 'clear_enemies',
        objKey: 'm4_obj_1',
        subKey: 'm4_sub_1',
        target: { x: 540, z: 65, r: 28 },
        spawnEnemies: 4,
      },
      {
        id: 'crack_container',
        type: 'reach_and_evade',
        objKey: 'm4_obj_2',
        subKey: 'm4_sub_1',
        target: { x: 540, z: 78, r: 10 },
        wantedOnStart: 2,
      },
    ],
  },
  {
    id: 'm5_waves',
    titleKey: 'm5_title',
    requires: 'm4_container',
    rewardCents: 500000,
    startTrigger: { x: 140, z: 108 },
    cutscene: {
      pos: { x: 158, y: 6.2, z: 120 },
      look: { x: 132, y: 1.5, z: 148 },
      fov: 44,
      duration: 2.6,
      subtitleKey: 'm5_sub_1',
    },
    steps: [
      {
        id: 'board_boat',
        type: 'board_boat',
        objKey: 'm5_obj_1',
        subKey: 'm5_sub_1',
        target: { x: 132, z: 148, r: 28 },
      },
      {
        id: 'sail_island',
        type: 'reach',
        objKey: 'm5_obj_2',
        subKey: 'm5_sub_1',
        target: { x: 375, z: 420, r: 26 },
        requireBoat: true,
        wantedOnStart: 2,
      },
    ],
  },
  {
    id: 'm6_lighthouse',
    titleKey: 'm6_title',
    requires: 'm5_waves',
    rewardCents: 850000,
    startTrigger: { x: 380, z: 445 },
    cutscene: {
      pos: { x: 425, y: 18.0, z: 545 },
      look: { x: 455, y: 12.0, z: 595 },
      fov: 46,
      duration: 3.0,
      subtitleKey: 'm6_sub_1',
    },
    steps: [
      {
        id: 'defeat_crni',
        type: 'clear_enemies',
        objKey: 'm6_obj_1',
        subKey: 'm6_sub_1',
        target: { x: 455, z: 585, r: 30 },
        spawnEnemies: 4,
        includeBoss: true,
      },
      {
        id: 'escape_riva',
        type: 'reach',
        objKey: 'm6_obj_2',
        subKey: 'm6_sub_2',
        target: { x: -20, z: 22, r: 24 },
        wantedOnStart: 3,
      },
    ],
  },
];

export class MissionRunner {
  constructor(save) {
    this.save = save;
    this.checkpointIndex = 0;
    this.timerLeft = 0;
    this.cutsceneTimer = 0;
    this.reachedTargetOnce = false;
  }

  getMissionDef(id) {
    return STORY_MISSIONS.find((m) => m.id === id) || null;
  }

  isUnlocked(missionId) {
    const def = this.getMissionDef(missionId);
    if (!def) return false;
    if (!def.requires) return true;
    return this.save.missions.completed.includes(def.requires);
  }

  isCompleted(missionId) {
    return this.save.missions.completed.includes(missionId);
  }

  getActiveMission() {
    if (!this.save.missions.activeMissionId) return null;
    return this.getMissionDef(this.save.missions.activeMissionId);
  }

  getActiveStep() {
    const m = this.getActiveMission();
    if (!m) return null;
    return m.steps[this.save.missions.activeStepIndex] || null;
  }

  /**
   * Attempt to jump/skip to an arbitrary step is explicitly rejected.
   */
  trySetStepIndex(targetIndex) {
    const expected = this.save.missions.activeStepIndex + 1;
    if (targetIndex !== expected) {
      return { ok: false, reason: 'NON_SKIPPABLE_STEP' };
    }
    this.save.missions.activeStepIndex = targetIndex;
    return { ok: true };
  }

  startMission(missionId) {
    if (this.save.missions.activeMissionId) {
      return { ok: false, reason: 'MISSION_ALREADY_ACTIVE' };
    }
    if (!this.isUnlocked(missionId)) {
      return { ok: false, reason: 'MISSION_LOCKED' };
    }
    const def = this.getMissionDef(missionId);
    this.save.missions.activeMissionId = missionId;
    this.save.missions.activeStepIndex = 0;
    this.checkpointIndex = 0;
    this.reachedTargetOnce = false;
    this.timerLeft = def.steps[0].timeLimitSec || 0;
    this.cutsceneTimer = def.cutscene ? def.cutscene.duration : 0;
    return {
      ok: true,
      mission: def,
      step: def.steps[0],
      cutscene: def.cutscene || null,
    };
  }

  getCurrentTargetPoint() {
    const step = this.getActiveStep();
    if (!step) return null;
    if (step.type === 'checkpoints') {
      return step.checkpoints[this.checkpointIndex] || null;
    }
    return step.target || null;
  }

  step(dt, state) {
    const mission = this.getActiveMission();
    const step = this.getActiveStep();
    if (!mission || !step) return null;

    if (this.cutsceneTimer > 0) {
      this.cutsceneTimer = Math.max(0, this.cutsceneTimer - dt);
    }

    if (step.timeLimitSec) {
      this.timerLeft -= dt;
      if (this.timerLeft <= 0) {
        return this.failMission('TIME_EXPIRED');
      }
    }

    const {
      playerX,
      playerZ,
      inVehicle = false,
      inBoat = false,
      wantedLevel = 0,
      aliveMissionEnemies = 0,
      barrelsDestroyed = 0,
    } = state;

    let completedCurrentStep = false;

    if (step.type === 'reach') {
      const dist = Math.hypot(playerX - step.target.x, playerZ - step.target.z);
      const vehOk = (!step.requireVehicle || inVehicle) && (!step.requireBoat || inBoat);
      if (vehOk && dist <= step.target.r) completedCurrentStep = true;
    } else if (step.type === 'board_boat') {
      if (inBoat) completedCurrentStep = true;
    } else if (step.type === 'checkpoints') {
      const cp = step.checkpoints[this.checkpointIndex];
      if (cp && (!step.requireVehicle || inVehicle)) {
        const dist = Math.hypot(playerX - cp.x, playerZ - cp.z);
        if (dist <= cp.r) {
          this.checkpointIndex += 1;
          if (this.checkpointIndex >= step.checkpoints.length) {
            completedCurrentStep = true;
          } else {
            return { event: 'CHECKPOINT', index: this.checkpointIndex, total: step.checkpoints.length };
          }
        }
      }
    } else if (step.type === 'clear_enemies') {
      const dist = Math.hypot(playerX - step.target.x, playerZ - step.target.z);
      if (dist < 85 && aliveMissionEnemies === 0) {
        completedCurrentStep = true;
      }
    } else if (step.type === 'clear_and_barrels') {
      const dist = Math.hypot(playerX - step.target.x, playerZ - step.target.z);
      if (dist < 85 && aliveMissionEnemies === 0 && barrelsDestroyed >= (step.barrelsNeeded || 1)) {
        completedCurrentStep = true;
      }
    } else if (step.type === 'reach_and_evade') {
      const dist = Math.hypot(playerX - step.target.x, playerZ - step.target.z);
      if (dist <= step.target.r) {
        this.reachedTargetOnce = true;
      }
      if (this.reachedTargetOnce && wantedLevel === 0) {
        completedCurrentStep = true;
      }
    }

    if (!completedCurrentStep) return null;

    // Advance strictly by +1
    const nextIdx = this.save.missions.activeStepIndex + 1;
    if (nextIdx < mission.steps.length) {
      this.save.missions.activeStepIndex = nextIdx;
      this.checkpointIndex = 0;
      this.reachedTargetOnce = false;
      const nextStep = mission.steps[nextIdx];
      this.timerLeft = nextStep.timeLimitSec || 0;
      return { event: 'STEP_ADVANCED', mission, step: nextStep };
    }

    // Complete mission
    if (!this.save.missions.completed.includes(mission.id)) {
      this.save.missions.completed.push(mission.id);
    }
    if (this.save.stats) {
      this.save.stats.missionsCleared = (this.save.stats.missionsCleared || 0) + 1;
    }
    addCashCents(this.save, mission.rewardCents);
    this.save.missions.activeMissionId = null;
    this.save.missions.activeStepIndex = 0;
    this.checkpointIndex = 0;
    this.reachedTargetOnce = false;
    return { event: 'MISSION_COMPLETED', mission, rewardCents: mission.rewardCents };
  }

  failMission(reason = 'FAILED') {
    const id = this.save.missions.activeMissionId;
    this.save.missions.activeMissionId = null;
    this.save.missions.activeStepIndex = 0;
    this.checkpointIndex = 0;
    this.timerLeft = 0;
    this.reachedTargetOnce = false;
    return { event: 'MISSION_FAILED', missionId: id, reason };
  }
}
