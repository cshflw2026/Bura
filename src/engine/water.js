/**
 * Dedicated Adriatic Sea shader:
 * - Fresnel sky-to-turquoise depth color (#0F7A8A -> #25B2B8)
 * - Multi-octave scrolling normal ripples
 * - Shoreline foam band from terrain elevation / coast SDF
 * - Sun & moon specular glitter
 */
import * as THREE from 'three';

const WATER_VERT = `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveH;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.18 + uTime * 1.35) * cos(wp.z * 0.14 + uTime * 1.1) * 0.08;
    float w2 = sin((wp.x + wp.z) * 0.32 - uTime * 1.7) * 0.04;
    wp.y += w1 + w2;
    vWaveH = w1 + w2;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uEnableNormals;
  uniform vec4 uCoastBox; // minX, maxX, minZ, maxZ of main harbor quay / island shoreline hints
  varying vec3 vWorldPos;
  varying float vWaveH;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(dist, 0.001);

    // Scrolling normal perturbation
    vec3 N = vec3(0.0, 1.0, 0.0);
    if (uEnableNormals > 0.5) {
      vec2 uv1 = vWorldPos.xz * 0.28 + vec2(uTime * 0.14, uTime * 0.09);
      vec2 uv2 = vWorldPos.xz * 0.54 - vec2(uTime * 0.11, -uTime * 0.16);
      float n1 = noise2(uv1);
      float n2 = noise2(uv2);
      float nx = (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.16;
      float nz = (noise2(uv1 + 7.1) - 0.5) * 0.24 + (noise2(uv2 + 3.4) - 0.5) * 0.16;
      N = normalize(vec3(nx, 1.0, nz));
    }

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    vec3 deepColor = vec3(0.055, 0.36, 0.43);
    vec3 shallowColor = vec3(0.14, 0.68, 0.71);

    // Shallow band near harbor edge (uCoastBox) & island
    float dQuay = max(0.0, vWorldPos.z - uCoastBox.w);
    float shallowMix = exp(-dQuay * 0.045);
    vec3 baseWater = mix(deepColor, shallowColor, shallowMix);
    vec3 col = mix(baseWater, uSkyColor * 0.92, clamp(fresnel * 0.85, 0.0, 0.85));

    // Sun glitter
    vec3 H = normalize(normalize(uSunDir) + V);
    float spec = pow(max(dot(N, H), 0.0), 160.0);
    col += uSunColor * spec * 1.9;

    // Shoreline foam near quay wall & wave crests
    float foamBand = smoothstep(3.2, 0.0, abs(vWorldPos.z - uCoastBox.w));
    float foamNoise = noise2(vWorldPos.xz * 0.85 + vec2(uTime * 0.4, 0.0));
    float foam = smoothstep(0.45, 0.82, foamBand * 0.85 + foamNoise * 0.35);
    col = mix(col, vec3(0.95, 0.97, 0.98), foam * 0.68);

    // Exponential fog blend matching sky horizon
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.96);
  }
`;

export class AdriaticWater {
  constructor(scene, coastBounds = { minX: -900, maxX: 900, minZ: -900, maxZ: 22 }) {
    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.7, 0.28, -0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xffb86b) },
      uSkyColor: { value: new THREE.Color(0xe3b88c) },
      uFogColor: { value: new THREE.Color(0xe3b88c) },
      uFogDensity: { value: 0.0022 },
      uEnableNormals: { value: 1.0 },
      uCoastBox: {
        value: new THREE.Vector4(coastBounds.minX, coastBounds.maxX, coastBounds.minZ, coastBounds.maxZ),
      },
    };

    this.geometry = new THREE.PlaneGeometry(3600, 3600, 72, 72);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: this.uniforms,
      transparent: true,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.y = 0.0;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);
  }

  update(elapsedSec, skyRig, enableNormals = true) {
    this.uniforms.uTime.value = elapsedSec;
    this.uniforms.uSunDir.value.copy(skyRig.uniforms.uSunDir.value);
    this.uniforms.uSunColor.value.copy(skyRig.uniforms.uSunColor.value);
    this.uniforms.uSkyColor.value.copy(skyRig.uniforms.uHorizonColor.value);
    this.uniforms.uFogColor.value.copy(skyRig.fog.color);
    this.uniforms.uFogDensity.value = skyRig.fog.density;
    this.uniforms.uEnableNormals.value = enableNormals ? 1.0 : 0.0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
