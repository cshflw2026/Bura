# Bura Luka — Visual Bible

## 1. Visual Identity & Aesthetic
- **Theme**: Sun-drenched Adriatic coastal realism — warm honey limestone, weathered terracotta tile roofs, sun-bleached lime plaster, painted timber shutters (forest green, Adriatic navy, oxblood), wrought-iron balconies, turquoise coves, cypress & olive groves, and gritty concrete port machinery.
- **Mood**: Warm stylized realism at mid-range mobile open-world fidelity (clean PBR roughness/metalness separation, crisp normal detail, baked vertex AO in crevices — never flat untextured low-poly and never plastic neon).

## 2. Color Palette
| Role | Hex | Usage |
| :--- | :--- | :--- |
| **Limestone Honey** | `#E2CFB0` / `#CBB38D` | Old Town facades, quay walls, stone arches, stairs |
| **Terracotta Roof** | `#B85A3A` / `#9A472B` | Curved clay roof tiles, ridge caps |
| **Faded Plaster** | `#EFE7D6` / `#E5D2B5` / `#D8B898` | Mediterranean townhouses, hillside villas |
| **Shutters & Trim** | `#2C4F3E` / `#284566` / `#7C322B` | Wooden louvered shutters, market awnings, doors |
| **Adriatic Sea** | `#0F7A8A` (deep) -> `#25B2B8` (shallow) | Fresnel sky reflection, white shoreline foam `#F4F8F9` |
| **Weathered Asphalt** | `#3A3D42` / `#25282C` (wet) | Coastal highway, city streets, lane markings `#E6DFCC` |
| **Industrial Steel** | `#B8442A` / `#2C5978` / `#555B61` | Gantry cranes, shipping containers, warehouses |
| **Night / Lamp Glow** | `#FFAE52` (sodium lamp), `#38E8C6` (harbor neon) | Streetlights, cafe signs, villa pools, lighthouse beam |
| **UI Surfaces** | `#101419` (92% panel), `#E6A832` (amber accent), `#F5F2EB` (ink) | High-contrast daylight-legible landscape HUD |

## 3. Scale & Proportions
- **World**: 2,000 m × 2,000 m (`-1000` to `+1000` on X/Z); sea level `Y = 0.0 m`.
- **Quay / Waterfront height**: `+1.6 m` above sea level; Old Town rises to `+14 m`; Hillside rises to `+58 m`; Lighthouse Island peaks at `+22 m`.
- **Player / Humanoid**: `1.76 m` tall, capsule radius `0.34 m`.
- **Modular Architectural Kit**: `4.0 m` bay width × `3.4 m` floor height; sidewalk width `2.4 m`; two-lane road width `8.0 m`; coastal highway `11.0 m`.
- **Vehicles**: Sedan `4.3 m × 1.85 m × 1.42 m`; Hatchback `3.8 m`; SUV `4.7 m`; Speedboat `6.2 m`.

## 4. Lighting Rules by Time of Day
- **Golden Hour (Default Showcase, ~17:45)**: Sun elevation `16°`, warm `#FFB86B` directional key (`intensity: 2.6`), cool `#6CA0D8` hemisphere sky / `#6D5B47` ground (`intensity: 0.75`), horizon fog `#E3B88C`, gentle bloom (`threshold: 0.88`, `strength: 0.35`).
- **Midday (~13:00)**: Sun elevation `62°`, crisp `#FFF5E4` key (`3.0`), vivid `#5CA8E6` sky (`0.85`), clear turquoise horizon `#B7DCE8`.
- **Dusk / Blue Hour (~20:15)**: Sun elevation `2°`, deep coral-violet sky `#3F4C7A`, streetlamps & emissive windows ramp to `1.0`.
- **Night (~23:30)**: Cool silver-blue moon `#8CA8D8` (`intensity: 0.75`), dark Adriatic sky `#0B1324`, warm `#FFAE52` streetlamps, vehicle headlights, cafe awnings, and Lighthouse rotating beam dominant.

## 5. Camera Rules
- **On Foot**: Damped chase camera `3.4 m` behind, `1.65 m` high, `FOV 58°`; raycast against world colliders with `0.25 m` wall buffer so camera never clips inside limestone walls.
- **Aim Mode**: Smoothly damps to right-shoulder offset (`+0.55 m` X, `1.58 m` Y, `1.65 m` behind), `FOV 44°`.
- **Vehicle**: `5.6 m` behind, `2.2 m` up, dynamic `FOV 58°..70°` tied to speed, subtle lateral roll lag on cornering.
- **Cutscene**: Letterbox bars (`10%` top/bottom), slow dolly/orbit keyframes, zero HUD clutter.

## 6. Quality Tier Budgets (Mobile-First)
- **Low**: `1.0` max DPR (75% render scale fallback if needed), shadows off (contact shadow discs only), no post-processing composer (direct ACES renderer), `~120` draw calls max, `<150k` triangles, `192m` fog/view radius.
- **Medium**: `1.5` max DPR, 1024px PCFSoft shadows (`120m` frustum), FXAA only, `~190` draw calls, `<280k` triangles, `260m` view radius.
- **High**: `2.0` max DPR, 2048px PCFSoft shadows, `EffectComposer` with subtle `UnrealBloomPass` + `VignetteShader` + `FXAAShader` + `OutputPass`, `~250` draw calls max, `<400k` triangles, `350m` view radius.
- **Auto**: Starts at Medium, monitors rolling 1s frame time; `>24ms` steps down, `<15ms` for 6s steps up (with 8s cooldown hysteresis).
