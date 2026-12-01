# Bura Luka — Architecture & Module Map

## Runtime Philosophy
- **Zero bundler, zero runtime framework**: Native browser ES Modules with `<script type="importmap">` in `index.html`.
- **Pure Simulation / Engine Split**:
  - `src/sim/*`: Pure deterministic JavaScript ES modules. **Zero DOM, zero `window`, zero WebGL**. Directly testable via `node --test`.
  - `src/engine/*`: Three.js rendering, Rapier physics integration, Web Audio API synthesis, DOM HUD, touch/keyboard input, and PWA lifecycle.

## Directory Layout
```
index.html                  # App shell, importmap, portrait overlay, HUD, menus
manifest.webmanifest        # PWA manifest (landscape, relative ./ paths)
sw.js                       # Offline-first service worker (stamped cache version)
THIRD_PARTY_ASSETS.md       # Exact versions & licenses of vendored dependencies
README.md                   # Croatian user guide, Pages setup & phone install
styles/
  tokens.css                # Design system tokens (colors, spacing, safe areas, typography)
  app.css                   # Landscape HUD, phone, portrait blocker (transform/opacity only)
vendor/
  three/                    # Vendored three@0.187.0 ESM + core + jsm addons + LICENSE
  rapier/                   # Vendored @dimforge/rapier3d-compat@0.21.0 + LICENSE
assets/
  icons/                    # Generated PNG/SVG PWA icons (192, 512, maskable, apple-touch)
src/
  main.js                   # Bootstrap, orientation lock/fallback, settings, game loop
  sim/
    prng.js                 # Mulberry32 + FNV-1a seeded deterministic PRNG & noise
    clock.js                # Monotonic delta clamping (negative deltas clamped to 0)
    i18n.js                 # Croatian (hr, default) & English (en) complete dictionary
    quality.js              # Low/Medium/High/Auto tier budgets + 1s hysteresis controller
    save.js                 # Versioned save schema, migrations, JSON export/import validation
    districts.js            # City bounds (2km x 2km), 5 districts, terrain height & sea SDF
    roadGraph.js            # Road segments, lanes, intersections, highway, bridge, A* routing
    worldGen.js             # Deterministic city layout, modular building & landmark placement
    chunks.js               # 128m spatial chunk grid & streaming diff planner
    traffic.js              # Pure traffic agent planner (yielding, braking, lane changes)
    pedestrians.js          # Pure pedestrian sidewalk/crossing & panic planner
    wanted.js               # 5-star wanted level state machine, witness & evasion timers
    ai.js                   # Police & hostile NPC tactical legal-action decision engine
    combat.js               # 6 weapons, ballistics, recoil, spread, damage & cover math
    ragdoll.js              # Pure Verlet 14-joint skeleton solver with sleep & constraints
    economy.js              # Integer-cent ledger, cooldowns, diminishing returns, shops/properties
    missions.js             # Linear non-skippable mission state machine + 6 story missions
    activities.js           # Daily seeded Street Race, Delivery Run, Store Robbery
  engine/
    renderer.js             # WebGLRenderer, ACESFilmic, software-GL guard, resize, context-loss
    textures.js             # Procedural 1024px PBR CanvasTexture atlases (albedo, normal, rough)
    materials.js            # Shared PBR MaterialLibrary & vertex-AO helpers
    sky.js                  # Procedural sky dome, sun/moon rig, RoomEnvironment PMREM, day/night
    water.js                # Custom Adriatic water shader (Fresnel, scrolling normals, foam, glitter)
    modularKit.js           # ~40-piece Adriatic modular building geometry kit + 3 LODs + impostors
    props.js                # Composite street furniture, cypress/olive instanced trees, vehicles/boats
    worldStreamer.js        # Chunk mesh/physics builder & disposer + pooled objects
    physicsWorld.js         # Rapier world wrapper, per-chunk static colliders, raycast queries
    characters.js           # Skinned procedural 3-4k tri humanoid rig & procedural clip animator
    actors.js               # Pre-allocated pooled traffic/ped/officer/ragdoll visual rigs
    vehicles.js             # Composite vehicle meshes (8 types) with merged paint/lights/wheels
    vehicleSystem.js        # 8 Rapier vehicles + boat buoyancy, wheels, lights, road recovery
    camera.js               # Collision-aware damped 3rd-person / vehicle / aim / cutscene camera
    particles.js            # Pooled muzzle flash, tracers, decals, blood (Off/Reduced/Full), debris
    audio.js                # Procedural Web Audio synthesizer (OFF by default)
    input.js                # Landscape touch controls (left/right mirror, >=44px) + keyboard/mouse
    minimap.js              # 2D canvas minimap & full-map renderer with GPS path
    hud.js                  # Landscape HUD, subtitles, kill feed, damage arcs, menus
    phone.js                # In-game burner phone (Map/GPS, Missions, Bank, Settings)
    pwa.js                  # SW registration, update toast, install prompt
    game.js                 # Top-level game orchestration & fixed-step simulation loop
scripts/
  dev-server.mjs            # Zero-dependency Node HTTP server on port 3000
  validate.mjs              # Build gate validator (assets, caps, URLs, CSS rules)
  build.mjs                 # Static dist/ assembler + SW cache version stamper
  generate-icons.mjs        # Pure Node PNG icon generator
  verify-gates.mjs          # Automated Playwright 844x390 Gates 2-5 verification suite
tests/                      # node --test unit & integration suites
```

## Key Architectural Decisions
- **Aim View**: Over-the-shoulder zoomed third-person aim camera (zoom FOV 45°, right-shoulder offset with aim-assist cone) rather than pure first-person, keeping the player's Adriatic character silhouette, cover snap, and mobile surroundings readable on a 844x390 phone screen.
- **Integer-Cent Economy**: All currency values stored as integer cents (`100` = `1,00 €`) to avoid floating-point drift.
- **Zero Per-Frame Allocations**: Pre-allocated scratch vectors, quaternions, matrices, and fixed-size object pools for decals, tracers, casings, debris, blood/dust puffs, and ragdolls.
