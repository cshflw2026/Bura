/**
 * Procedural Adriatic sky dome, sun/moon directional shadow rig, hemisphere fill,
 * and horizon-matched exponential fog across Dawn / Day / Golden Hour / Dusk / Night.
 */
import * as THREE from 'three';

const SKY_VERT = `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAG = `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uStarIntensity;
  varying vec3 vWorldDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0001, 1.0);
    vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.55));

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += uSunColor * pow(sunDot, 12.0) * 0.42;
    sky += uSunColor * smoothstep(0.9975, 0.9994, sunDot) * 2.2;

    if (uStarIntensity > 0.01 && dir.y > 0.05) {
      float s = hash(floor(dir * 260.0));
      float star = smoothstep(0.996, 0.9998, s) * uStarIntensity * smoothstep(0.05, 0.35, dir.y);
      sky += vec3(0.85, 0.9, 1.0) * star;
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

export class SkyRig {
  constructor(scene) {
    this.scene = scene;
    this.timeHours = 17.75; // Golden hour default
    this.weather = 'clear'; // 'clear' | 'overcast' | 'rain'

    this.uniforms = {
      uZenithColor: { value: new THREE.Color(0x285680) },
      uHorizonColor: { value: new THREE.Color(0xe3b88c) },
      uSunDir: { value: new THREE.Vector3(0.7, 0.28, -0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xffb86b) },
      uStarIntensity: { value: 0.0 },
    };

    this.skyGeo = new THREE.SphereGeometry(720, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(this.skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Hemisphere sky/ground fill
    this.hemiLight = new THREE.HemisphereLight(0x7fb0e0, 0x6d5b47, 0.78);
    scene.add(this.hemiLight);

    // Dominant sun/moon key light
    this.keyLight = new THREE.DirectionalLight(0xffb86b, 2.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 260;
    const d = 68;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    this.fog = new THREE.FogExp2(0xe3b88c, 0.0024);
    scene.fog = this.fog;

    this.update(this.timeHours, new THREE.Vector3(0, 0, 0), 'clear');
  }

  setShadowMapSize(size) {
    if (this.keyLight.shadow.mapSize.x !== size) {
      this.keyLight.shadow.mapSize.set(size, size);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
  }

  update(timeHours, focusPos, weather = 'clear', cameraPos = null) {
    this.timeHours = ((timeHours % 24) + 24) % 24;
    this.weather = weather;

    // Sun angle: 6:00 sunrise -> 13:00 peak -> 19:30 sunset
    const sunAngle = ((this.timeHours - 6) / 13.5) * Math.PI;
    const isDay = this.timeHours >= 5.6 && this.timeHours <= 19.8;
    const elevation = isDay ? Math.sin(Math.max(0.05, Math.min(Math.PI - 0.05, sunAngle))) : 0.42;
    const azimuth = ((this.timeHours - 12) / 24) * Math.PI * 1.4;

    const dir = this.uniforms.uSunDir.value;
    dir.set(Math.sin(azimuth) * 0.9, Math.max(0.14, elevation), Math.cos(azimuth) * 0.8).normalize();

    // Night factor: 0 = full day, 1 = full night
    let nightFactor = 0;
    if (this.timeHours < 6.0) {
      nightFactor = this.timeHours < 4.8 ? 1 : 1 - (this.timeHours - 4.8) / 1.2;
    } else if (this.timeHours > 18.2) {
      nightFactor = this.timeHours > 20.0 ? 1 : (this.timeHours - 18.2) / 1.8;
    }

    // Golden factor peaks around 6:30 and 18:00
    const goldenDawn = Math.max(0, 1 - Math.abs(this.timeHours - 6.6) / 1.6);
    const goldenDusk = Math.max(0, 1 - Math.abs(this.timeHours - 18.0) / 1.7);
    const goldenFactor = Math.max(goldenDawn, goldenDusk);

    // Zenith & horizon blend
    _c1.setHex(0x2d74b8).lerp(_c2.setHex(0x284e78), goldenFactor).lerp(_c2.setHex(0x09111f), nightFactor);
    this.uniforms.uZenithColor.value.copy(_c1);

    _c1.setHex(0xb8dcf0).lerp(_c2.setHex(0xe6ad7c), goldenFactor).lerp(_c2.setHex(0x16243a), nightFactor);
    if (weather === 'overcast' || weather === 'rain') {
      _c1.lerp(_c2.setHex(nightFactor > 0.5 ? 0x1a222c : 0x8996a0), 0.62);
      this.uniforms.uZenithColor.value.lerp(_c2.setHex(nightFactor > 0.5 ? 0x10161e : 0x62707c), 0.6);
    }
    this.uniforms.uHorizonColor.value.copy(_c1);
    this.fog.color.copy(_c1);
    this.fog.density = weather === 'rain' ? 0.0046 : weather === 'overcast' ? 0.0033 : 0.0021;

    // Key light color & intensity
    _c1.setHex(0xfff4e0).lerp(_c2.setHex(0xffae60), goldenFactor).lerp(_c2.setHex(0x7ca2d6), nightFactor);
    this.keyLight.color.copy(_c1);
    this.uniforms.uSunColor.value.copy(_c1);
    const weatherDim = weather === 'rain' ? 0.52 : weather === 'overcast' ? 0.68 : 1.0;
    this.keyLight.intensity = THREE.MathUtils.lerp(2.9, 0.48, nightFactor) * weatherDim;

    this.hemiLight.color.copy(this.uniforms.uZenithColor.value).lerp(_c2.setHex(0xffffff), 0.32);
    this.hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x10141c : 0x6f5c48);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.82, 0.26, nightFactor);

    this.uniforms.uStarIntensity.value = nightFactor * (weather === 'clear' ? 1.0 : 0.15);

    // Keep sky dome centered on camera (so teleporting never exits sky sphere) & shadows around player
    const skyCenter = cameraPos || focusPos;
    this.skyMesh.position.set(skyCenter.x, 0, skyCenter.z);
    this.keyLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.keyLight.position.set(
      focusPos.x + dir.x * 110,
      dir.y * 110,
      focusPos.z + dir.z * 110
    );

    return { nightFactor, goldenFactor };
  }

  dispose() {
    this.skyGeo.dispose();
    this.skyMat.dispose();
  }
}
