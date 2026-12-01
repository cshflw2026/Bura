# Third-Party Assets and Vendored Dependencies

All runtime code, 3D geometry, PBR textures, shaders, and Web Audio sound effects in **Bura Luka** are 100% procedurally authored in-repo except for the two authorized engine/physics libraries vendored below as local committed files.

| Asset / Package | Version | License | Author / Source | Local Files |
| :--- | :--- | :--- | :--- | :--- |
| **three** (`three.js`) | `0.187.0` | MIT License | Mr.doob & Three.js Contributors (`https://github.com/mrdoob/three.js` / `https://www.npmjs.com/package/three/v/0.187.0`) | `vendor/three/three.module.js`, `vendor/three/three.core.js`, `vendor/three/LICENSE`, `vendor/three/addons/environments/RoomEnvironment.js`, `vendor/three/addons/loaders/GLTFLoader.js`, `vendor/three/addons/postprocessing/*`, `vendor/three/addons/shaders/{CopyShader,FXAAShader,LuminosityHighPassShader,OutputShader,VignetteShader}.js`, `vendor/three/addons/utils/{BufferGeometryUtils,SkeletonUtils}.js` |
| **@dimforge/rapier3d-compat** | `0.21.0` | Apache-2.0 License | Dimforge (`https://github.com/dimforge/rapier.js` / `https://www.npmjs.com/package/@dimforge/rapier3d-compat/v/0.21.0`) | `vendor/rapier/rapier.mjs`, `vendor/rapier/LICENSE` |

## Procedural Assets Note

- All modular architectural pieces, vehicles, skinned characters, foliage, props, terrain, water shaders, 1024px PBR textures (albedo, normal, roughness, AO), PWA icons, and Web Audio API soundscapes are generated procedurally from deterministic code with zero external runtime network requests.
