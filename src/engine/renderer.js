/**
 * WebGL2 renderer, software-GL guard, post-processing pipeline,
 * dynamic resolution scaling, context-loss handling, and disposal.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';

export function detectSoftwareWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true, rendererName: 'none' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl, rendererName: gpu };
  } catch {
    return { supported: false, isSoftwareGl: true, rendererName: 'error' };
  }
}

export class GameRenderer {
  constructor(mountEl, { onContextLost, onContextRestored, onUnavailable }) {
    this.mountEl = mountEl;
    const probe = detectSoftwareWebGL();
    if (!probe.supported) {
      onUnavailable?.();
      this.available = false;
      return;
    }

    this.available = true;
    this.isSoftwareGl = probe.isSoftwareGl;
    this.contextLost = false;
    this.tierConfig = null;
    this.width = Math.max(1, mountEl.clientWidth || window.innerWidth);
    this.height = Math.max(1, mountEl.clientHeight || window.innerHeight);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
        stencil: false,
      });
    } catch {
      onUnavailable?.();
      this.available = false;
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    this.canvas = this.renderer.domElement;
    mountEl.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, this.width / this.height, 0.25, 900);

    // Mandatory RoomEnvironment IBL
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    // Post-processing pipeline (bypassed on Low or software WebGL)
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.vignettePass = null;
    this.fxaaPass = null;
    this.outputPass = null;
    this._initPost();

    this._onLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      onContextLost?.();
    };
    this._onRestored = () => {
      this.contextLost = false;
      onContextRestored?.();
    };
    this.canvas.addEventListener('webglcontextlost', this._onLost);
    this.canvas.addEventListener('webglcontextrestored', this._onRestored);
  }

  _initPost() {
    if (this.isSoftwareGl) return;
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(this.width * 0.5), Math.floor(this.height * 0.5)),
      0.32,
      0.45,
      0.88
    );
    this.composer.addPass(this.bloomPass);

    this.vignettePass = new ShaderPass(VignetteShader);
    this.vignettePass.uniforms.offset.value = 1.05;
    this.vignettePass.uniforms.darkness.value = 0.72;
    this.composer.addPass(this.vignettePass);

    this.fxaaPass = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaaPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  applyQualityTier(tierConfig) {
    if (!this.available) return;
    this.tierConfig = tierConfig;

    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, tierConfig.maxDpr) * (tierConfig.renderScale || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = Boolean(tierConfig.shadows) && !this.isSoftwareGl;

    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      if (this.bloomPass) this.bloomPass.enabled = Boolean(tierConfig.bloom);
      if (this.vignettePass) this.vignettePass.enabled = Boolean(tierConfig.bloom);
      if (this.fxaaPass) {
        this.fxaaPass.enabled = Boolean(tierConfig.fxaa);
        this.fxaaPass.material.uniforms.resolution.value.set(
          1 / Math.max(1, this.width * dpr),
          1 / Math.max(1, this.height * dpr)
        );
      }
    }
    this.resize(this.width, this.height);
  }

  resize(width, height) {
    if (!this.available) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
      const dpr = this.renderer.getPixelRatio();
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.floor(this.width * 0.5), Math.floor(this.height * 0.5));
      }
      if (this.fxaaPass) {
        this.fxaaPass.material.uniforms.resolution.value.set(
          1 / Math.max(1, this.width * dpr),
          1 / Math.max(1, this.height * dpr)
        );
      }
    }
  }

  compileShaders() {
    if (!this.available || this.isSoftwareGl) return;
    this.renderer.compile(this.scene, this.camera);
  }

  render() {
    if (!this.available || this.contextLost) return;
    const useComposer =
      !this.isSoftwareGl &&
      this.composer &&
      this.tierConfig &&
      this.tierConfig.postProcessing;

    if (useComposer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  afterDraw(cb) {
    const gl = this.renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(cb, 80);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let timerId = 0;
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        timerId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      }
    };
    timerId = window.setTimeout(poll, 5);
    return timerId;
  }

  getInfo() {
    if (!this.available) return { calls: 0, triangles: 0 };
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  dispose() {
    if (!this.available) return;
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    this.envRT?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.canvas.parentElement === this.mountEl) {
      this.mountEl.removeChild(this.canvas);
    }
  }
}
