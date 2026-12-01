/**
 * Bura Luka — Master Open-World Game Engine Orchestrator.
 * Connects pure simulation modules (src/sim/*) with Three.js rendering, Rapier physics,
 * pooled actors/particles, procedural Web Audio, landscape touch/keyboard controls, HUD & Phone.
 */
import * as THREE from 'three';
import { getDistrictAt, getGroundHeight, SEA_LEVEL } from '../sim/districts.js';
import { findRoute, snapToNearestRoad } from '../sim/roadGraph.js';
import { generateWorldLayout } from '../sim/worldGen.js';
import { TrafficPlanner } from '../sim/traffic.js';
import { PedestrianPlanner } from '../sim/pedestrians.js';
import { WantedSystem } from '../sim/wanted.js';
import { AI_STATES, createPoliceAgent, decideCruiserAI, decideFootAI } from '../sim/ai.js';
import { WEAPON_ORDER, WEAPONS, applyCoverMitigation, computeAimAssistTarget, tryReloadWeapon } from '../sim/combat.js';
import { RagdollPool } from '../sim/ragdoll.js';
import { applyBustedOrWastedFine } from '../sim/economy.js';
import { MissionRunner } from '../sim/missions.js';
import { ACTIVITY_DEFS, ActivityRunner } from '../sim/activities.js';
import { formatCurrencyCents, t } from '../sim/i18n.js';

import { createProceduralTextures } from './textures.js';
import { MaterialLibrary } from './materials.js';
import { SkyRig } from './sky.js';
import { AdriaticWater } from './water.js';
import { WorldStreamer } from './worldStreamer.js';
import { PhysicsWorld } from './physicsWorld.js';
import { PlayerController } from './playerController.js';
import { VehicleManager } from './vehicleSystem.js';
import { CameraRig } from './camera.js';
import { InputController } from './input.js';
import { AudioEngine } from './audio.js';
import { ParticleSystem } from './particles.js';
import { ActorPoolManager } from './actors.js';
import { MinimapRenderer } from './minimap.js';
import { GameHUD } from './hud.js';
import { BurnerPhone } from './phone.js';

export class GameWorld {
  constructor({ renderer, RAPIER, save, clock, qualityMonitor, onSaveDirty, onOpenPause, onOpenSettings }) {
    this.gr = renderer;
    this.scene = renderer.scene;
    this.camera = renderer.camera;
    this.save = save;
    this.clock = clock;
    this.qualityMonitor = qualityMonitor;
    this.onSaveDirty = onSaveDirty;
    this.onOpenPause = onOpenPause;
    this.onOpenSettings = onOpenSettings;

    this.paused = false;
    this.statusLocked = false; // true when Wasted/Busted overlay visible
    this.timeHours = 17.75; // Golden hour start
    this.elapsedSec = 0;
    this.cameraZoomAlt = false;
    this.weatherModes = ['clear', 'overcast', 'rain'];
    this.weatherIdx = 0;

    // 1. World layout & physics
    this.layout = generateWorldLayout(save.seed);
    this.physics = new PhysicsWorld(RAPIER, save.seed);

    // 2. Rendering layers
    this.textures = createProceduralTextures(renderer.renderer);
    this.materials = new MaterialLibrary(this.textures);
    this.sky = new SkyRig(this.scene);
    this.water = new AdriaticWater(this.scene, { minX: -900, maxX: 900, minZ: -900, maxZ: 112 });
    this.streamer = new WorldStreamer(this.scene, this.materials, this.layout, this.physics);
    this.particles = new ParticleSystem(this.scene);
    this.actors = new ActorPoolManager(this.scene);
    this.audio = new AudioEngine();
    this.audio.setEnabled(save.settings.sound);

    // 3. Player & vehicles
    const spawnPos = {
      x: save.player.x ?? -42,
      y: Math.max(1.8, getGroundHeight(save.seed, save.player.x ?? -42, save.player.z ?? 36)),
      z: save.player.z ?? 36,
    };
    this.player = new PlayerController(this.scene, this.physics, this.layout.roadGraph, spawnPos);
    this.player.setOutfit(save.player.outfit || 'default');
    this.vehicles = new VehicleManager(this.scene, this.physics, this.layout.roadGraph);
    this._spawnInitialVehicles();

    // 4. Camera & Input
    this.cameraRig = new CameraRig(this.camera, this.physics);
    this.input = new InputController({
      rootEl: document.getElementById('hud-layer'),
      getSettings: () => this.save.settings,
      onTrigger: (action) => this._handleTrigger(action),
    });

    // 5. Life, Law, Combat & Ragdolls
    this.traffic = new TrafficPlanner(save.seed, this.layout.roadGraph);
    this.peds = new PedestrianPlanner(save.seed, this.layout.roadGraph);
    this.wanted = new WantedSystem();
    this.ragdolls = new RagdollPool(12);
    this.officers = []; // Active police & mission hostile agents
    this.policeCruisers = []; // Active VehicleInstances used by cruisers
    this.destroyedBarrels = new Set();

    // Combat timers
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.meleeTimer = 0;
    this.flinchTimer = 0;

    // 6. Missions, Activities, GPS & Waypoint Beacon
    this.missionRunner = new MissionRunner(save);
    this.activityRunner = new ActivityRunner(save);
    this.gpsTarget = null; // { x, z, route }
    this.beaconMesh = this._createWaypointBeacon();

    // 7. HUD, Minimap, Phone
    const minimapCanvas = document.getElementById('minimap-canvas');
    this.minimap = minimapCanvas ? new MinimapRenderer(minimapCanvas, this.layout) : null;

    this.hud = new GameHUD({
      save,
      onOpenPhone: () => this.phone.toggle(),
      onOpenPause: () => this.onOpenPause?.(),
      onUnstuck: () => this._recoverUnstuck(),
      onCycleWeather: () => this.cycleWeather(),
      onRespawn: () => this._handleRespawn(),
      onRepairVehicle: () => {
        if (this.player.inVehicle) {
          this.player.inVehicle.hp = 100;
          this.player.inVehicle.destroyed = false;
          this.player.inVehicle.mesh.setDamageState(1.0);
        }
      },
      onVehicleChanged: (vehId) => this._deliverGarageVehicle(vehId),
      onOutfitChanged: (outfitId) => this.player.setOutfit(outfitId),
      onSaveDirty: () => this.onSaveDirty?.(),
    });

    this.phone = new BurnerPhone({
      save,
      layout: this.layout,
      missionRunner: this.missionRunner,
      activityRunner: this.activityRunner,
      getPlayerPos: () => this.player.position,
      getMonotonicDay: () => this.clock.resolveCalendarDay(Date.now()),
      getGpsTarget: () => this.gpsTarget,
      onSetGps: (pt) => this.setGpsTarget(pt),
      onStartMission: (id) => this.startMission(id),
      onStartActivity: (id) => this.startActivity(id),
      onOpenSettings: () => this.onOpenSettings?.(),
      onSaveDirty: () => this.onSaveDirty?.(),
    });

    // Warm chunks synchronously around spawn so frame 0 is solid
    const viewDist = this.qualityMonitor.getConfig().viewDistance || 260;
    this.streamer.warmAround(this.player.position, viewDist);
    this.sky.update(this.timeHours, this.player.position, this.weatherModes[this.weatherIdx]);
    this.cameraRig.update(0.016, { targetPos: this.player.position, vehicle: null, aiming: false });
    this.sky.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
  }

  _spawnInitialVehicles() {
    for (const pv of this.layout.parkedVehicles) {
      this.vehicles.spawn(pv.id, pv.type, { x: pv.x, y: pv.y, z: pv.z, rotY: pv.rotY });
    }
    // Ensure active garage car sits near player if different from hatchback
    const activeVeh = this.save.garage.activeVehicle;
    if (activeVeh && activeVeh !== 'hatchback' && activeVeh !== 'speedboat') {
      this.vehicles.spawn('garage_active', activeVeh, { x: -38, y: 1.75, z: 28, rotY: Math.PI * 0.5 });
    }
  }

  _createWaypointBeacon() {
    const geo = new THREE.CylinderGeometry(1.1, 1.1, 22, 16, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe6a832,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  setGpsTarget(pt) {
    if (!pt) {
      this.gpsTarget = null;
      return;
    }
    const route = findRoute(this.layout.roadGraph, this.player.position.x, this.player.position.z, pt.x, pt.z);
    this.gpsTarget = { x: pt.x, z: pt.z, route };
  }

  _deliverGarageVehicle(vehId) {
    this.vehicles.remove('garage_active');
    if (vehId === 'speedboat') {
      this.vehicles.spawn('garage_active', 'speedboat', { x: 122, y: 0.05, z: 148, rotY: Math.PI });
      this.setGpsTarget({ x: 122, z: 148 });
    } else {
      const snap = snapToNearestRoad(this.layout.roadGraph, this.player.position.x + 5, this.player.position.z + 5);
      const y = this.physics.sampleWalkableHeight(snap.x, snap.z);
      this.vehicles.spawn('garage_active', vehId, { x: snap.x, y: y + 0.15, z: snap.z, rotY: snap.heading });
    }
  }

  startMission(id) {
    if (this.activityRunner.active) this.activityRunner.cancel();
    const res = this.missionRunner.startMission(id);
    if (!res.ok) return;
    const lang = this.save.settings.lang || 'hr';
    if (res.cutscene) {
      this.cameraRig.setCutscene(res.cutscene);
      this.hud.showSubtitle(t(lang, res.cutscene.subtitleKey), res.cutscene.duration + 1.5);
    }
    this._prepareMissionStep(res.step);
  }

  _prepareMissionStep(step) {
    if (!step) return;
    const lang = this.save.settings.lang || 'hr';
    if (step.subKey) this.hud.showSubtitle(t(lang, step.subKey), 5.0);
    if (step.wantedOnStart) {
      this.wanted.forceLevel(Math.max(this.wanted.level, step.wantedOnStart));
    }
    if (step.spawnVehicle) {
      const sv = step.spawnVehicle;
      const y = this.physics.sampleWalkableHeight(sv.x, sv.z);
      this.vehicles.remove('mission_veh');
      this.vehicles.spawn('mission_veh', sv.type, { x: sv.x, y: y + 0.1, z: sv.z, rotY: Math.PI });
    }
    if (step.spawnEnemies) {
      this._spawnMissionEnemies(step.target.x, step.target.z, step.spawnEnemies, Boolean(step.includeBoss));
    }
    const tgt = this.missionRunner.getCurrentTargetPoint();
    if (tgt) this.setGpsTarget(tgt);
  }

  _spawnMissionEnemies(cx, cz, count, includeBoss) {
    // Clear old mission enemies first
    this.officers = this.officers.filter((o) => !o.isMissionEnemy);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const ex = cx + Math.cos(ang) * 7.5;
      const ez = cz + Math.sin(ang) * 7.5;
      const ey = this.physics.sampleWalkableHeight(ex, ez);
      const ag = createPoliceAgent({
        id: `m_enemy_${Date.now()}_${i}`,
        role: i === 0 && includeBoss ? 'boss' : 'enforcer',
        x: ex,
        y: ey,
        z: ez,
        hp: i === 0 && includeBoss ? 220 : 90,
        weapon: i === 0 && includeBoss ? 'rifle' : i % 2 === 0 ? 'smg' : 'pistol',
      });
      ag.isMissionEnemy = true;
      this.officers.push(ag);
    }
  }

  startActivity(actId) {
    if (this.missionRunner.getActiveMission()) return;
    const day = this.clock.resolveCalendarDay(Date.now());
    const res = this.activityRunner.start(actId, day);
    if (!res.ok) return;
    const tgt = this.activityRunner.getCurrentTarget();
    if (tgt) this.setGpsTarget(tgt);
    if (actId === 'robbery') {
      this.wanted.reportCrime('robbery', this.player.position, true);
    }
  }

  setWeather(weather) {
    const idx = this.weatherModes.indexOf(weather);
    if (idx >= 0) this.weatherIdx = idx;
    this.streamer.setWeather(weather);
  }

  cycleWeather() {
    this.weatherIdx = (this.weatherIdx + 1) % this.weatherModes.length;
    this.streamer.setWeather(this.weatherModes[this.weatherIdx]);
  }

  toggleDayNight() {
    const isNight = this.timeHours < 6 || this.timeHours > 19;
    this.timeHours = isNight ? 17.75 : 23.0;
  }

  _recoverUnstuck() {
    if (this.player.inVehicle) {
      this.player.inVehicle.recoverToRoad(this.layout.roadGraph);
    } else {
      this.player.recoverToRoad();
    }
    this.hud.showToast(t(this.save.settings.lang, 'prompt_unstuck'));
  }

  _handleTrigger(action) {
    if (this.paused || this.statusLocked) return;
    if (action === 'phone') {
      this.phone.toggle();
      return;
    }
    if (action === 'unstuck') {
      this._recoverUnstuck();
      return;
    }
    if (action === 'cam') {
      this.cameraZoomAlt = !this.cameraZoomAlt;
      return;
    }
    if (action === 'horn') {
      this.audio.playHorn();
      return;
    }
    if (action === 'radio') {
      const st = this.audio.cycleRadio();
      const key = st === 0 ? 'radio_off' : st === 1 ? 'radio_adriatic' : 'radio_night';
      this.hud.showToast(t(this.save.settings.lang, key));
      return;
    }
    if (action === 'weapon') {
      const owned = WEAPON_ORDER.filter((w) => this.save.player.weapons[w]?.owned);
      const curIdx = owned.indexOf(this.save.player.equippedWeapon);
      this.save.player.equippedWeapon = owned[(curIdx + 1) % owned.length] || 'fists';
      return;
    }
    if (action === 'reload') {
      const wId = this.save.player.equippedWeapon;
      const spec = WEAPONS[wId];
      if (spec && tryReloadWeapon(this.save.player.weapons[wId], spec)) {
        this.reloadTimer = spec.reloadSec;
      }
      return;
    }
    if (action === 'melee') {
      this._performMelee();
      return;
    }
    if (action === 'interact') {
      this._handleInteract();
    }
  }

  _handleInteract() {
    if (this.player.inVehicle) {
      const v = this.player.inVehicle;
      const exitPos = v.getSafeExitPosition();
      v.driver = null;
      this.player.inVehicle = null;
      this.player.teleport(exitPos.x, exitPos.y, exitPos.z);
      this.input.setVehicleMode(false);
      return;
    }

    // 1. Check nearby enterable vehicle
    const nearVeh = this.vehicles.findNearestEnterable(this.player.position, 4.8);
    if (nearVeh) {
      nearVeh.driver = 'player';
      this.player.inVehicle = nearVeh;
      this.input.setVehicleMode(true);
      if (nearVeh.type === 'police') {
        this.wanted.reportCrime('vehicle_theft', this.player.position, true);
      }
      return;
    }

    // 2. Check nearby POI (shops, garage, property, activity)
    const poi = this._findNearestPOI(7.5);
    if (!poi) return;
    if (poi.type === 'shop_weapons' || poi.type === 'shop_clothes' || poi.type === 'garage') {
      this.hud.openShop(poi.type, null);
    } else if (poi.type === 'property') {
      this.phone.open('bank');
    } else if (poi.type === 'activity') {
      this.startActivity(poi.actId);
    } else if (poi.type === 'safehouse') {
      this.phone.open('missions');
    }
  }

  _findNearestPOI(maxDist = 7.5) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.layout.pois) {
      const d = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  _performMelee() {
    if (this.player.inVehicle || this.meleeTimer > 0) return;
    this.meleeTimer = 0.45;
    const fx = Math.sin(this.player.yaw);
    const fz = Math.cos(this.player.yaw);
    for (const off of this.officers) {
      if (off.hp <= 0) continue;
      if (Math.hypot(off.x - this.player.position.x, off.z - this.player.position.z) < 2.5) {
        this._damageAgent(off, 28, fx * 6, fz * 6, false);
        return;
      }
    }
    for (const ped of this.peds.peds) {
      if (ped.state === 'dead') continue;
      if (Math.hypot(ped.x - this.player.position.x, ped.z - this.player.position.z) < 2.3) {
        this._damagePedestrian(ped, 35, fx * 6, fz * 6);
        return;
      }
    }
  }

  _firePlayerWeapon(aiming) {
    if (this.player.inVehicle || this.fireCooldown > 0 || this.reloadTimer > 0) return;
    const wId = this.save.player.equippedWeapon || 'fists';
    if (wId === 'fists') {
      this._performMelee();
      return;
    }
    const spec = WEAPONS[wId];
    const slot = this.save.player.weapons[wId];
    if (!spec || !slot) return;

    if (slot.ammo <= 0) {
      if (tryReloadWeapon(slot, spec)) {
        this.reloadTimer = spec.reloadSec;
      }
      return;
    }

    slot.ammo -= 1;
    this.fireCooldown = spec.cooldown;
    this.audio.playShot(wId);
    this.cameraRig.triggerShake(spec.recoil * 1.4);

    // Base forward direction from camera yaw/pitch or player yaw
    const origin = {
      x: this.player.position.x,
      y: this.player.position.y + 1.42,
      z: this.player.position.z,
    };
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    let shootDir = { x: camFwd.x, y: camFwd.y, z: camFwd.z };

    // Aim-assist cone snap toward nearest hostile/ped
    if (this.save.settings.aimAssist) {
      const targets = [
        ...this.officers.filter((o) => o.hp > 0).map((o) => ({ ...o, ref: o, kind: 'officer' })),
        ...this.peds.peds.filter((p) => p.state !== 'dead').map((p) => ({ ...p, ref: p, kind: 'ped' })),
      ];
      const lock = computeAimAssistTarget(origin, camFwd, targets, spec.range, aiming ? 0.88 : 0.93);
      if (lock) {
        shootDir = { x: lock.dirX, y: lock.dirY, z: lock.dirZ };
      }
    }

    // Trigger pedestrian panic & witness crime report
    this.peds.triggerPanic(origin.x, origin.z, 45);
    const anyWitness = this.peds.peds.some(
      (p) => p.state !== 'dead' && Math.hypot(p.x - origin.x, p.z - origin.z) < 42
    );
    this.wanted.reportCrime('weapon_fire', origin, anyWitness);

    if (wId === 'grenade') {
      // Throw grenade forward & detonate cleanly at ray hit or 14m ahead
      const hit = this.physics.castRay(origin.x, origin.y, origin.z, shootDir.x, shootDir.y, shootDir.z, 20, this.player.collider);
      const ex = hit ? hit.x : origin.x + shootDir.x * 14;
      const ez = hit ? hit.z : origin.z + shootDir.z * 14;
      const ey = hit ? hit.y : this.physics.sampleWalkableHeight(ex, ez);
      this._triggerExplosion(ex, ey, ez, 9.5, spec.damage);
      return;
    }

    for (let p = 0; p < spec.pellets; p++) {
      const dx = shootDir.x + (Math.random() - 0.5) * spec.spread;
      const dy = shootDir.y + (Math.random() - 0.5) * spec.spread;
      const dz = shootDir.z + (Math.random() - 0.5) * spec.spread;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const ndx = dx * inv;
      const ndy = dy * inv;
      const ndz = dz * inv;

      this.particles.spawnMuzzleAndTracer(origin, { x: ndx, y: ndy, z: ndz });

      // Check barrel hit (simple sphere check)
      for (const prop of this.layout.props) {
        if (prop.type !== 'barrel' || this.destroyedBarrels.has(prop.id)) continue;
        const distToBarrel = rayPointDist(origin, { x: ndx, y: ndy, z: ndz }, { x: prop.x, y: prop.y + 0.55, z: prop.z });
        if (distToBarrel < 0.75) {
          this.destroyedBarrels.add(prop.id);
          this._triggerExplosion(prop.x, prop.y + 0.55, prop.z, 9.0, 130);
        }
      }

      // Check officer hit
      let hitAny = false;
      for (const off of this.officers) {
        if (off.hp <= 0) continue;
        const d = rayPointDist(origin, { x: ndx, y: ndy, z: ndz }, { x: off.x, y: off.y + 1.0, z: off.z });
        if (d < 0.58) {
          const dmg = applyCoverMitigation(spec.damage, off.state === AI_STATES.TAKE_COVER);
          this._damageAgent(off, dmg, ndx * 8, ndz * 8, true);
          hitAny = true;
          break;
        }
      }
      if (hitAny) continue;

      // Check pedestrian hit
      for (const ped of this.peds.peds) {
        if (ped.state === 'dead') continue;
        const d = rayPointDist(origin, { x: ndx, y: ndy, z: ndz }, { x: ped.x, y: ped.y + 0.95, z: ped.z });
        if (d < 0.52) {
          this._damagePedestrian(ped, spec.damage, ndx * 7, ndz * 7);
          hitAny = true;
          break;
        }
      }
      if (hitAny) continue;

      // Check world collision decal
      const wallHit = this.physics.castRay(origin.x, origin.y, origin.z, ndx, ndy, ndz, spec.range, this.player.collider);
      if (wallHit) {
        this.particles.spawnImpact(wallHit.x, wallHit.y, wallHit.z);
      }
    }
  }

  _damageAgent(agent, dmg, impX, impZ, countCrime = true) {
    agent.hp -= dmg;
    this.particles.spawnBlood(agent.x, agent.y + 1.1, agent.z, this.save.settings.blood);
    if (countCrime && !agent.isMissionEnemy) {
      this.wanted.reportCrime('officer_hit', agent, true);
    }
    if (agent.hp <= 0) {
      agent.state = AI_STATES.DEAD;
      this.ragdolls.spawn(agent.x, agent.y, agent.z, agent.yaw, { x: impX, y: 2.2, z: impZ });
      const lang = this.save.settings.lang;
      this.hud.pushKillFeed(t(lang, agent.isMissionEnemy ? 'kill_enforcer' : 'kill_officer'));
    }
  }

  _damagePedestrian(ped, dmg, impX, impZ) {
    ped.hp -= dmg;
    this.particles.spawnBlood(ped.x, ped.y + 1.0, ped.z, this.save.settings.blood);
    this.wanted.reportCrime('assault', ped, true);
    if (ped.hp <= 0) {
      ped.state = 'dead';
      ped.panicTimer = 0;
      this.ragdolls.spawn(ped.x, ped.y, ped.z, ped.yaw, { x: impX, y: 2.0, z: impZ });
      this.hud.pushKillFeed(t(this.save.settings.lang, 'kill_civilian'));
    }
  }

  _damagePlayer(dmg, srcX, srcZ) {
    if (this.statusLocked) return;
    let remaining = dmg;
    if (this.save.player.armor > 0) {
      const absorb = Math.min(this.save.player.armor, remaining * 0.7);
      this.save.player.armor -= absorb;
      remaining -= absorb;
    }
    this.save.player.health = Math.max(0, this.save.player.health - remaining);
    this.flinchTimer = 0.25;
    const angle = Math.atan2(srcX - this.player.position.x, srcZ - this.player.position.z) - this.cameraRig.yaw;
    this.hud.triggerDamageIndicator(angle);

    if (this.save.player.health <= 0) {
      this._triggerBustedOrWasted('wasted');
    }
  }

  _triggerExplosion(x, y, z, radius, maxDmg) {
    this.particles.spawnExplosion(x, y, z);
    this.audio.playExplosion();
    this.cameraRig.triggerShake(0.45);
    this.peds.triggerPanic(x, z, 65);
    this.wanted.reportCrime('explosion', { x, z }, true);

    for (const off of this.officers) {
      if (off.hp <= 0) continue;
      const d = Math.hypot(off.x - x, off.z - z);
      if (d < radius) {
        const fall = 1 - d / radius;
        this._damageAgent(off, maxDmg * fall, (off.x - x) * 2, (off.z - z) * 2, true);
      }
    }
    for (const ped of this.peds.peds) {
      if (ped.state === 'dead') continue;
      const d = Math.hypot(ped.x - x, ped.z - z);
      if (d < radius) {
        this._damagePedestrian(ped, maxDmg * (1 - d / radius), (ped.x - x) * 2, (ped.z - z) * 2);
      }
    }
    const pd = Math.hypot(this.player.position.x - x, this.player.position.z - z);
    if (pd < radius) {
      this._damagePlayer(maxDmg * 0.65 * (1 - pd / radius), x, z);
    }
  }

  _triggerBustedOrWasted(kind) {
    if (this.statusLocked) return;
    this.statusLocked = true;
    const fee = applyBustedOrWastedFine(this.save, kind);
    this.wanted.clear();
    if (this.missionRunner.getActiveMission()) {
      this.missionRunner.failMission(kind.toUpperCase());
    }
    this.activityRunner.cancel();
    this.hud.showBustedOrWasted(kind, fee);
    this.onSaveDirty?.();
  }

  _handleRespawn() {
    this.statusLocked = false;
    if (this.player.inVehicle) {
      this.player.inVehicle.driver = null;
      this.player.inVehicle = null;
      this.input.setVehicleMode(false);
    }
    // Respawn on Riva Hospital/Precinct promenade
    this.player.teleport(-42, 1.8, 36);
    this.officers = [];
    for (const c of this.policeCruisers) {
      this.vehicles.remove(c.id);
    }
    this.policeCruisers = [];
    this.onSaveDirty?.();
  }

  _updatePoliceAndAI(dt, nightFactor) {
    const budget = this.wanted.getDispatchBudget();
    const px = this.player.position.x;
    const pz = this.player.position.z;

    // Maintain police cruisers up to budget.cruisers
    while (this.policeCruisers.length < budget.cruisers) {
      const snap = snapToNearestRoad(this.layout.roadGraph, px + (Math.random() > 0.5 ? 65 : -65), pz + 45);
      const y = this.physics.sampleWalkableHeight(snap.x, snap.z);
      const cid = `cop_car_${Date.now()}_${this.policeCruisers.length}`;
      const veh = this.vehicles.spawn(cid, 'police', { x: snap.x, y: y + 0.1, z: snap.z, rotY: snap.heading });
      veh.sirenOn = true;
      veh.driver = 'npc';
      this.policeCruisers.push(veh);
    }
    while (this.policeCruisers.length > budget.cruisers) {
      const rem = this.policeCruisers.pop();
      this.vehicles.remove(rem.id);
    }

    for (const cruiser of this.policeCruisers) {
      const dec = decideCruiserAI(cruiser, {
        targetX: px,
        targetZ: pz,
        targetSpeed: this.player.inVehicle ? this.player.inVehicle.speed : 0,
      });
      cruiser.update(dt, dec, nightFactor, this.elapsedSec);
    }

    // Maintain foot officers up to budget.officers (without touching mission enemies)
    const activePolice = this.officers.filter((o) => !o.isMissionEnemy && o.hp > 0);
    if (activePolice.length < budget.officers) {
      const ang = Math.random() * Math.PI * 2;
      const sx = px + Math.cos(ang) * 34;
      const sz = pz + Math.sin(ang) * 34;
      const sy = this.physics.sampleWalkableHeight(sx, sz);
      if (sy > SEA_LEVEL) {
        this.officers.push(
          createPoliceAgent({
            id: `off_${Date.now()}_${this.officers.length}`,
            role: 'officer',
            x: sx,
            y: sy,
            z: sz,
            hp: 75 + this.wanted.level * 10,
            weapon: this.wanted.level >= 3 ? 'smg' : 'pistol',
          })
        );
      }
    }

    // Step all active officers & mission enemies
    let anyLOS = false;
    let nearestDist = Infinity;

    for (let i = this.officers.length - 1; i >= 0; i--) {
      const off = this.officers[i];
      if (off.hp <= 0) {
        this.officers.splice(i, 1);
        continue;
      }
      const d = Math.hypot(off.x - px, off.z - pz);
      if (!off.isMissionEnemy && d > 130) {
        this.officers.splice(i, 1);
        continue;
      }
      if (!off.isMissionEnemy && d < nearestDist) nearestDist = d;

      const hasLOS = d < 42;
      if (!off.isMissionEnemy && hasLOS) anyLOS = true;

      const dec = decideFootAI(off, dt, {
        targetX: px,
        targetZ: pz,
        hasLOS,
        wantedLevel: this.wanted.level,
        isHostileMission: Boolean(off.isMissionEnemy),
      });
      off.yaw = dec.targetYaw;
      if (dec.speed > 0.05) {
        const nx = off.x + dec.moveDirX * dec.speed * dt;
        const nz = off.z + dec.moveDirZ * dec.speed * dt;
        const ny = this.physics.sampleWalkableHeight(nx, nz);
        if (ny > SEA_LEVEL - 0.1) {
          off.x = nx;
          off.z = nz;
          off.y = ny;
        }
      }
      if (dec.shouldFire) {
        const origin = { x: off.x, y: off.y + 1.35, z: off.z };
        const dir = { x: Math.sin(off.yaw), y: 0, z: Math.cos(off.yaw) };
        this.particles.spawnMuzzleAndTracer(origin, dir, 70);
        // Accuracy scales gently so mobile play feels fair
        if (d < 28 && Math.random() < (off.role === 'boss' ? 0.42 : 0.28)) {
          this._damagePlayer(off.role === 'boss' ? 14 : 9, off.x, off.z);
        }
      }
    }

    const res = this.wanted.step(dt, {
      playerX: px,
      playerZ: pz,
      playerSpeed: this.player.inVehicle ? this.player.inVehicle.speed : Math.hypot(this.player.velocity.x, this.player.velocity.z),
      anyOfficerHasLOS: anyLOS,
      nearestOfficerDist: nearestDist,
    });
    if (res.busted) {
      this._triggerBustedOrWasted('busted');
    }
  }

  _getTodKey() {
    if (this.timeHours < 6.5) return 'tod_dawn';
    if (this.timeHours < 16.5) return 'tod_day';
    if (this.timeHours < 19.0) return 'tod_golden';
    if (this.timeHours < 20.3) return 'tod_dusk';
    return 'tod_night';
  }

  update(dt) {
    if (this.paused || this.statusLocked) return;
    this.elapsedSec += dt;
    this.timeHours = (this.timeHours + dt * 0.012) % 24;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    this.meleeTimer = Math.max(0, this.meleeTimer - dt);
    this.flinchTimer = Math.max(0, this.flinchTimer - dt);

    const input = this.input.sample();
    this.cameraRig.addLookDelta(input.lookDx, input.lookDy);

    // Cutscene skip or expiry
    if (this.missionRunner.cutsceneTimer <= 0 && this.cameraRig.cutscene) {
      this.cameraRig.setCutscene(null);
    }

    const weather = this.weatherModes[this.weatherIdx];
    const focus = this.player.position;
    const { nightFactor } = this.sky.update(this.timeHours, focus, weather);
    this.water.update(this.elapsedSec, this.sky, this.qualityMonitor.getConfig().waterNormals);

    // World chunk streaming & physics
    const qCfg = this.qualityMonitor.getConfig();
    this.streamer.update(focus, qCfg.viewDistance, dt, this.sky, 1);
    this.physics.step(dt);

    // Player or Player Vehicle update
    if (!this.cameraRig.cutscene) {
      if (this.player.inVehicle) {
        const veh = this.player.inVehicle;
        veh.update(dt, input, nightFactor, this.elapsedSec);
        this.player.position.copy(veh.position);
      } else {
        this.player.update(dt, input, this.cameraRig.yaw, {
          meleeTimer: this.meleeTimer,
          flinchTimer: this.flinchTimer,
        });
        if (input.fire) {
          this._firePlayerWeapon(input.aim);
        }
      }
    }

    // Parked vehicles light tick & distance visibility cull
    const parkVisDist = qCfg.id === 'low' ? 95 : 155;
    for (const v of this.vehicles.vehicles.values()) {
      if (v !== this.player.inVehicle && !this.policeCruisers.includes(v)) {
        const dv = Math.hypot(v.position.x - focus.x, v.position.z - focus.z);
        v.mesh.root.visible = dv < parkVisDist;
        if (v.mesh.root.visible) {
          v.mesh.setLights(nightFactor > 0.45 && v.driver !== null, false, false, this.elapsedSec);
        }
      } else {
        v.mesh.root.visible = true;
      }
    }

    // Traffic & Pedestrians
    const panicOrig = this.wanted.level > 0 ? this.player.position : null;
    this.traffic.step(dt, focus.x, focus.z, qCfg.maxTraffic, panicOrig);
    this.peds.step(dt, focus.x, focus.z, qCfg.maxPeds);
    const maxVisTraffic = qCfg.id === 'low' ? 5 : qCfg.id === 'medium' ? 7 : 8;
    const maxVisPeds = qCfg.id === 'low' ? 6 : qCfg.id === 'medium' ? 9 : 12;
    this.actors.syncTraffic(this.traffic.agents, focus.x, focus.z, nightFactor, this.elapsedSec, maxVisTraffic);
    this.actors.syncPedestrians(dt, this.peds.peds, focus.x, focus.z, maxVisPeds);

    // Wanted & Police / Mission AI
    this._updatePoliceAndAI(dt, nightFactor);
    this.actors.syncOfficers(dt, this.officers);

    // Verlet Ragdolls
    this.ragdolls.stepAll(dt, (x, z) => this.physics.sampleWalkableHeight(x, z));
    this.actors.syncRagdolls(this.ragdolls);

    // Particles
    this.particles.update(dt);

    // Save player coordinates cleanly
    this.save.player.x = Number(this.player.position.x.toFixed(2));
    this.save.player.y = Number(this.player.position.y.toFixed(2));
    this.save.player.z = Number(this.player.position.z.toFixed(2));

    // Missions & Activities progression
    const mRes = this.missionRunner.step(dt, {
      playerX: focus.x,
      playerZ: focus.z,
      inVehicle: Boolean(this.player.inVehicle),
      inBoat: Boolean(this.player.inVehicle?.isBoat),
      wantedLevel: this.wanted.level,
      aliveMissionEnemies: this.officers.filter((o) => o.isMissionEnemy && o.hp > 0).length,
      barrelsDestroyed: this.destroyedBarrels.size,
    });
    if (mRes) {
      const lang = this.save.settings.lang;
      if (mRes.event === 'STEP_ADVANCED') {
        this._prepareMissionStep(mRes.step);
      } else if (mRes.event === 'CHECKPOINT') {
        const pt = this.missionRunner.getCurrentTargetPoint();
        if (pt) this.setGpsTarget(pt);
      } else if (mRes.event === 'MISSION_COMPLETED') {
        this.hud.showToast(
          t(lang, 'mission_complete_toast', {
            title: t(lang, mRes.mission.titleKey),
            reward: formatCurrencyCents(mRes.rewardCents, lang),
          })
        );
        this.setGpsTarget(null);
        this.onSaveDirty?.();
      } else if (mRes.event === 'MISSION_FAILED') {
        this.hud.showToast(t(lang, 'mission_failed_toast', { title: mRes.missionId }));
        this.setGpsTarget(null);
      }
    }

    this.activityRunner.tickCooldowns(dt);
    const aRes = this.activityRunner.step(dt, {
      playerX: focus.x,
      playerZ: focus.z,
      inVehicle: Boolean(this.player.inVehicle),
      wantedLevel: this.wanted.level,
    });
    if (aRes) {
      const lang = this.save.settings.lang;
      if (aRes.event === 'CHECKPOINT') {
        const pt = this.activityRunner.getCurrentTarget();
        if (pt) this.setGpsTarget(pt);
      } else if (aRes.event === 'COMPLETED') {
        this.hud.showToast(t(lang, 'act_complete_toast', { reward: formatCurrencyCents(aRes.payoutCents, lang) }));
        this.setGpsTarget(null);
        this.onSaveDirty?.();
      } else if (aRes.event === 'FAILED') {
        this.hud.showToast(t(lang, 'act_failed_toast'));
        this.setGpsTarget(null);
      }
    }

    // Active Mission / Activity / GPS beacon marker
    const markerPt = this.missionRunner.getCurrentTargetPoint() || this.activityRunner.getCurrentTarget() || this.gpsTarget;
    if (markerPt) {
      const my = Math.max(SEA_LEVEL, this.physics.sampleWalkableHeight(markerPt.x, markerPt.z));
      this.beaconMesh.visible = true;
      this.beaconMesh.position.set(markerPt.x, my + 11, markerPt.z);
      this.beaconMesh.rotation.y += dt * 1.4;
    } else {
      this.beaconMesh.visible = false;
    }

    // Camera Rig
    this.cameraRig.update(dt, {
      targetPos: focus,
      vehicle: this.player.inVehicle,
      aiming: input.aim,
      cameraZoomAlt: this.cameraZoomAlt,
    });
    this.sky.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);

    // Audio
    this.audio.update(dt, {
      vehicleSpeed: this.player.inVehicle ? this.player.inVehicle.speed : 0,
      inVehicle: Boolean(this.player.inVehicle),
      wantedLevel: this.wanted.level,
      elapsedSec: this.elapsedSec,
    });

    // Context interact prompt
    const lang = this.save.settings.lang;
    let contextPrompt = '';
    if (!this.player.inVehicle) {
      const nv = this.vehicles.findNearestEnterable(focus, 4.8);
      if (nv) {
        const key = nv.isBoat ? 'prompt_enter_boat' : 'prompt_enter_vehicle';
        contextPrompt = t(lang, key, { name: t(lang, `veh_${nv.type}`) });
      } else {
        const poi = this._findNearestPOI(7.5);
        if (poi) {
          const pKey =
            poi.type === 'garage'
              ? 'prompt_garage'
              : poi.type === 'property'
              ? 'prompt_property'
              : poi.type === 'activity'
              ? 'prompt_activity'
              : 'prompt_shop';
          contextPrompt = t(lang, pKey, { name: t(lang, poi.i18nKey) });
        }
      }
    }

    const activeStep = this.missionRunner.getActiveStep();
    const objectiveText = activeStep
      ? t(lang, activeStep.objKey)
      : this.activityRunner.active
      ? `${t(lang, ACTIVITY_DEFS[this.activityRunner.active.id].i18nKey)} (${Math.ceil(this.activityRunner.active.timeLeft)}s)`
      : '';

    const distId = getDistrictAt(focus.x, focus.z);
    const distKey = distId === 'sea' ? 'district_sea' : `district_${distId}`;
    const wId = this.save.player.equippedWeapon || 'pistol';

    this.hud.update(dt, {
      districtKey: distKey,
      todKey: this._getTodKey(),
      qualityTier: this.qualityMonitor.activeTier,
      wantedLevel: this.wanted.level,
      evadeSec: this.wanted.evadeTimer,
      searching: this.wanted.searching,
      weaponId: wId,
      weaponSlot: this.save.player.weapons[wId],
      inVehicle: Boolean(this.player.inVehicle),
      vehicleSpeed: this.player.inVehicle ? this.player.inVehicle.speed : 0,
      aiming: input.aim,
      objectiveText,
      contextPrompt,
      cutsceneActive: Boolean(this.cameraRig.cutscene),
    });

    if (this.minimap) {
      this.minimap.render({
        playerX: focus.x,
        playerZ: focus.z,
        playerYaw: this.player.inVehicle ? this.player.inVehicle.yaw : this.cameraRig.yaw + Math.PI,
        gpsRoute: this.gpsTarget?.route || [],
        missionTarget: markerPt,
        wantedLevel: this.wanted.level,
      });
    }
  }

  getMetrics() {
    const info = this.gr.getInfo();
    return {
      district: getDistrictAt(this.player.position.x, this.player.position.z),
      activeChunks: this.streamer.chunkGroups.size,
      physicsColliders: this.physics.getColliderCount(),
      calls: info.calls,
      triangles: info.triangles,
      trafficCount: this.traffic.agents.length,
      pedCount: this.peds.peds.length,
      officerCount: this.officers.length,
      ragdollActive: this.ragdolls.activeCount(),
      wantedLevel: this.wanted.level,
      cashCents: this.save.player.cashCents,
    };
  }

  dispose() {
    this.beaconMesh.geometry.dispose();
    this.beaconMesh.material.dispose();
    this.scene.remove(this.beaconMesh);
    this.input.dispose();
    this.audio.dispose();
    this.actors.dispose();
    this.particles.dispose();
    this.vehicles.dispose();
    this.player.dispose();
    this.streamer.dispose();
    this.water.dispose();
    this.sky.dispose();
    this.materials.dispose();
    this.physics.dispose();
  }
}

function rayPointDist(origin, dir, pt) {
  const vx = pt.x - origin.x;
  const vy = pt.y - origin.y;
  const vz = pt.z - origin.z;
  const t = vx * dir.x + vy * dir.y + vz * dir.z;
  if (t < 0) return Infinity;
  const cx = origin.x + dir.x * t - pt.x;
  const cy = origin.y + dir.y * t - pt.y;
  const cz = origin.z + dir.z * t - pt.z;
  return Math.hypot(cx, cy, cz);
}
