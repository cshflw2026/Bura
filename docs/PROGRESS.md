# Bura Luka — Development Progress

## Current Phase
- **Phases 1–5 Complete** (All gates verified)

## Verification Summary
- **Unit & Integration Tests (`npm test` / `node --test tests/*.test.mjs`)**: 19/19 passing (`phase1`, `phase2`, `phase4`, `phase5`).
- **Validation & Lint (`npm run validate && npm run lint`)**: Passed (`First-load size: 7.04 MB / 15.00 MB`, `Total assets: 7.04 MB / 80.00 MB`, 0 external runtime URLs, 0 forbidden CSS animations, `node --check src/main.js` clean).
- **Production Build (`npm run build`)**: Built `dist/` cleanly with stamped Service Worker precache (`sw.js`).
- **Playwright Headless Verification (`node scripts/verify-gates.mjs` at `844x390` + `390x844`, SwiftShader WebGL2)**:
  - **Gate 2 (5-District World & Budgets)**:
    - `old_town`: `activeChunks: 22`, `calls: 133 <= 250`, `triangles: 125,048`
    - `hillside`: `activeChunks: 21`, `calls: 64 <= 250`, `triangles: 31,064`
    - `industrial`: `activeChunks: 22`, `calls: 41 <= 250`, `triangles: 27,950`
    - `island`: `activeChunks: 21`, `calls: 57 <= 250`, `triangles: 27,444`
    - `harbor` (High): `activeChunks: 22`, `calls: 99 <= 250`, `triangles: 133,736`
    - `harbor` (Low): `activeChunks: 21`, `calls: 102 <= 120`, `triangles: 135,458 <= 150,000`
  - **Gate 3 (Player, Driving, Swimming, Speedboat)**: Foot walk (`stuck: 0`), starter car drive (`22.28 m/s`), sea swimming (`swam: true`), harbor speedboat (`boardedBoat: true`, `boatSpeed: 12.10 m/s`).
  - **Gate 4 (Law, Combat, Wanted 5, Ragdolls)**: `activeChunks: 29 <= 32`, `calls: 149 <= 250`, `officerCount: 13`, `ragdollActive: 3`, `wantedLevel: 5`.
  - **Gate 5 (Burner Phone, Missions, Portrait Guard, Offline PWA)**:
    - 10 Phone open/close leak check: `geoms: 221 -> 221`, `texs: 24 -> 24`, `domNodes: 273 -> 273` (0 leaks).
    - Story Mission 1 start & completion verified (`cashAfterM1: 145000` cents), Busted modal & respawn verified.
    - Portrait overlay verified active at `390x844`.
    - Service Worker active (`SW_READY: true`) and offline reload verified (`OFFLINE_RELOAD_TITLE: Bura Luka`), 0 console/page errors.

## Visual Critique & Optimization Fixes Applied
1. Batched per-chunk static buildings/props and global roads/bridge by material (`WorldStreamer`) and merged car body/bumpers/lights/wheels (`vehicles.js`) + preallocated traffic pool (`actors.js`), dropping draw calls from `649–998` down to `41–133` High / `102` Low.
2. Centered `SkyRig` sky dome on `camera.position`, clamped GLSL `pow` domain, and snapped `CameraRig` on teleports `> 40m` to eliminate sky-dome clipping during cross-map teleports.
3. Applied world-space cobble texture UVs and richer travertine/olive vertex-color tones to chunk terrain (`worldStreamer.js` + `materials.js`).
4. Oriented initial player yaw (`Math.PI`) away from camera with over-the-right-shoulder offset (`0.42m`), compacted top HUD controls onto a single row, and laid out the Burner Phone map cleanly for `844x390` landscape viewports.
