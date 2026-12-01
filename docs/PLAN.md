# Bura Luka — Master Development Plan

Working Title: **Bura Luka** (Fictional Adriatic Coastal City: **Kaštel Bura**)
Architecture: Pure ES Modules (zero bundler, zero runtime framework) + vendored `three@0.187.0` & `@dimforge/rapier3d-compat@0.21.0`.

## Phase 1: Foundation and Graphics Prototype
- [x] Directory structure & vendored `three` + `rapier` with licenses & `THIRD_PARTY_ASSETS.md`
- [x] Core docs: `PLAN.md`, `ARCHITECTURE.md`, `PROGRESS.md`, `VISUAL_BIBLE.md`
- [x] Pure simulation foundations: deterministic PRNG (`prng.js`), clock/delta clamp (`clock.js`), i18n dictionary (`i18n.js`, Croatian default + English), quality tier controller (`quality.js`), versioned save system (`save.js`)
- [x] Validation script (`scripts/validate.mjs`), dev server (`scripts/dev-server.mjs`), build & cache stamper (`scripts/build.mjs`), PNG icon generator (`scripts/generate-icons.mjs`)
- [x] PWA shell: `manifest.webmanifest` (landscape, relative `./` paths), `sw.js` (versioned cache, offline-first, update toast), safe-area landscape CSS & portrait rotation guard
- [x] GitHub Actions workflow (`.github/workflows/deploy.yml`): `node --test`, `node scripts/validate.mjs`, cache stamp, deploy to GitHub Pages
- [x] Croatian `README.md` with one-time GitHub Pages setup & iOS/Android install instructions
- [x] Renderer foundation (`src/engine/`): PBR + `RoomEnvironment`, shadows, sky/day-night cycle, custom Fresnel/normal/foam water shader, post-processing (`EffectComposer`, `UnrealBloomPass`, `VignetteShader`, `FXAAShader`, `OutputPass`), frame-time monitor & Auto quality hysteresis, WebGL context-loss & unavailable fallback, full `dispose()` paths
- [x] Modular 40-piece Adriatic architectural kit + procedural 1024px PBR texture atlases (limestone, plaster, terracotta, shutters, ironwork, asphalt)
- [x] Graphics prototype scene: Stari Grad + Luka i Riva waterfront street at golden hour with sea, modular buildings, cypress/olive trees, composite car, skinned character, day/night toggle
- [x] GATE 1: `node --test`, `validate.mjs`, Playwright 844x390 Low & High screenshots in `docs/screenshots/`, honest 5-point visual critique & fixes

## Phase 2: The World
- [x] City layout & deterministic districts (`districts.js`): Stari Grad, Luka i Riva, Brdo, Industrijska Zona, Otok Svjetionik + Coastal Highway
- [x] Road graph (`roadGraph.js`): lanes, intersections, one-way lanes, coastal loop, south bridge to Lighthouse Island
- [x] Terrain heightmap, harbor quay walls, bridge, island cove, landmarks (Clock Tower, Market, Marina, Villa Pools, Gantry Cranes, Lighthouse)
- [x] Chunk streaming (`chunks.js` + `worldStreamer.js`, ~128m chunks) with per-material batching, distant skyline ridge, instanced vegetation with wind sway, object pooling
- [x] Weather & atmosphere: Clear, Overcast, Rain (wet asphalt specular + rain streaks + puddle sheen), distant skyline & sea horizon
- [x] Minimap & full map data model (`minimap.js`)
- [x] Per-chunk Rapier collision generation & disposal (`physicsWorld.js`)
- [x] GATE 2: Determinism & road connectivity tests, automated flythrough budget check, district screenshots, draw call / chunk budget verification

## Phase 3: Player, Vehicles and Controls
- [x] Third-person character controller (`playerController.js`): Rapier capsule, slopes, stairs, ledge climb, swimming, cover snapping, skinned character animation mixer
- [x] Camera rig (`camera.js`): collision raycast, exponential damping, vehicle chase FOV/tilt, aim-over-shoulder mode
- [x] Landscape touch controls (`input.js`): left stick, right look pad, >=44px buttons, left-handed mirror, vehicle touch layout (steer/tilt, gas, brake/rev, handbrake, horn, cam, radio), haptics toggle
- [x] 8 Rapier vehicles (`vehicles.js` + `vehicleSystem.js`): hatchback, sedan, SUV, sports car, van, motorcycle, police cruiser, speedboat — separate wheels, working lights, glass, body roll, damage states, enter/exit
- [x] Procedural Web Audio engine (`audio.js`): engine/tire pitch, waves, gulls, city ambience, adaptive music layers (OFF by default)
- [x] GATE 3: Map traversal & stuck-recovery tests, HUD screenshots at 844x390, frame time measurements

## Phase 4: Life, Law and Combat
- [x] Traffic planner & actors (`traffic.js` + `actors.js`): lane-following, intersection yielding, braking, honking, parked cars, pooled actors
- [x] Pedestrian planner & actors (`pedestrians.js` + `actors.js`): sidewalks, crosswalks, idle/cafe actors, panic flee, pooled actors
- [x] Wanted system & Police AI (`wanted.js`, `ai.js`): levels 1-5, witnesses, cruiser pursuit/PIT, foot officers with cover/flanking, roadblocks, evasion cooldown, busted/wasted flow
- [x] Combat & 6 original weapons (`combat.js`): pistol, SMG, shotgun, assault rifle, sniper rifle, grenade — recoil, spread, tracers, muzzle flash, casings, decals, aim assist toggle, cover, melee
- [x] Pure Verlet Ragdoll solver (`ragdoll.js`): 14-joint skeleton, distance/angle constraints, ground/collider collision, sleep state, pooled (cap 12), fixed-step accumulator
- [x] Blood & Light Destruction (`particles.js`): Blood Off/Reduced/Full (no dismemberment/gore), explosive barrels & vehicles
- [x] GATE 4: Unit tests for AI/wanted/traffic/ragdoll, chaos stress test, combat/pursuit screenshots

## Phase 5: Missions, Economy, Polish and Release
- [x] Data-driven Mission Runner (`missions.js`): step state machine (no skipping), checkpoints, fail states, in-engine letterbox cutscenes
- [x] 6 connected story missions + 3 daily-seeded repeatable activities (`activities.js`): Street Race, Delivery Run, Store Robbery
- [x] Integer-cent Economy (`economy.js`): wallet, payouts, cooldowns & diminishing returns, shops (clothing, weapons, ammo, repairs), vehicle garage, manual-claim properties, fines/bail; documented in `docs/BALANCE.md`
- [x] In-game burner phone UI (`phone.js`): interactive map + GPS route, missions & contacts, bank ledger, settings
- [x] Full HUD & design-system menus (`hud.js`, `styles/`): health/armor, weapon & ammo, wanted stars, minimap, objective, damage arcs, subtitles, kill feed, reduced-motion, <=3Hz flash rule
- [x] Persistence & Final Polish (`save.js`): schema migrations, debounced + `visibilitychange` autosave, storage error warning, JSON export/import validation, 10 open/close leak check, accessibility (text scale, colorblind HUD), final README & balance review
- [x] GATE 5: All `node --test`, `validate.mjs`, offline PWA, and visual/performance criteria verified
