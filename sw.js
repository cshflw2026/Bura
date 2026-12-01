const CACHE_VERSION = '__CACHE_VERSION__';
const CACHE_NAME = `bura-luka-${CACHE_VERSION}`;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/tokens.css',
  './styles/app.css',
  './assets/icons/icon.svg',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/pwa-192x192.png',
  './assets/icons/pwa-512x512.png',
  './assets/icons/pwa-maskable-512x512.png',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/addons/environments/RoomEnvironment.js',
  './vendor/three/addons/loaders/GLTFLoader.js',
  './vendor/three/addons/postprocessing/EffectComposer.js',
  './vendor/three/addons/postprocessing/MaskPass.js',
  './vendor/three/addons/postprocessing/OutputPass.js',
  './vendor/three/addons/postprocessing/Pass.js',
  './vendor/three/addons/postprocessing/RenderPass.js',
  './vendor/three/addons/postprocessing/ShaderPass.js',
  './vendor/three/addons/postprocessing/UnrealBloomPass.js',
  './vendor/three/addons/shaders/CopyShader.js',
  './vendor/three/addons/shaders/FXAAShader.js',
  './vendor/three/addons/shaders/LuminosityHighPassShader.js',
  './vendor/three/addons/shaders/OutputShader.js',
  './vendor/three/addons/shaders/VignetteShader.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js',
  './vendor/three/addons/utils/SkeletonUtils.js',
  './vendor/rapier/rapier.mjs',
  './src/main.js',
  './src/sim/activities.js',
  './src/sim/ai.js',
  './src/sim/chunks.js',
  './src/sim/clock.js',
  './src/sim/combat.js',
  './src/sim/districts.js',
  './src/sim/economy.js',
  './src/sim/i18n.js',
  './src/sim/missions.js',
  './src/sim/pedestrians.js',
  './src/sim/prng.js',
  './src/sim/quality.js',
  './src/sim/ragdoll.js',
  './src/sim/roadGraph.js',
  './src/sim/save.js',
  './src/sim/traffic.js',
  './src/sim/wanted.js',
  './src/sim/worldGen.js',
  './src/engine/actors.js',
  './src/engine/audio.js',
  './src/engine/camera.js',
  './src/engine/characters.js',
  './src/engine/game.js',
  './src/engine/hud.js',
  './src/engine/input.js',
  './src/engine/materials.js',
  './src/engine/minimap.js',
  './src/engine/modularKit.js',
  './src/engine/particles.js',
  './src/engine/phone.js',
  './src/engine/physicsWorld.js',
  './src/engine/playerController.js',
  './src/engine/props.js',
  './src/engine/prototypeScene.js',
  './src/engine/pwa.js',
  './src/engine/renderer.js',
  './src/engine/sky.js',
  './src/engine/textures.js',
  './src/engine/vehicleSystem.js',
  './src/engine/vehicles.js',
  './src/engine/water.js',
  './src/engine/worldStreamer.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('bura-luka-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      });
    })
  );
});
