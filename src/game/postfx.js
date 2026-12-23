import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * VESPER · NIGHTFALL optical pipeline
 * RenderPass -> CinematicPass (real depth-of-field + zoom motion blur + grade)
 *             -> UnrealBloomPass -> OutputPass (ACES / sRGB)
 *
 * Presets can be forced with ?quality=cinematic|high|balanced|performance and disabled
 * with ?quality=off. Without a query parameter the best preset is picked from form factor
 * and automatically stepped down if the rolling frame time cannot hold ~60 fps.
 */
export const QUALITY_PRESETS = {
  cinematic: { label: 'CINEMATIC', ratio: 1.38, bloom: true, bloomStrength: 0.034, bloomRadius: 0.23, bloomThreshold: 1.72, dof: 1.0, motion: 1.0, maxDofBlur: 0.0058 },
  high: { label: 'HIGH', ratio: 1.08, bloom: true, bloomStrength: 0.03, bloomRadius: 0.21, bloomThreshold: 1.78, dof: 0.78, motion: 0.88, maxDofBlur: 0.0048 },
  balanced: { label: 'BALANCED', ratio: 0.88, bloom: true, bloomStrength: 0.024, bloomRadius: 0.19, bloomThreshold: 1.85, dof: 0.38, motion: 0.65, maxDofBlur: 0.0034 },
  performance: { label: 'PERFORMANCE', ratio: 0.74, bloom: false, bloomStrength: 0, bloomRadius: 0.5, bloomThreshold: 1, dof: 0, motion: 0.4, maxDofBlur: 0 },
};
const ORDER = ['cinematic', 'high', 'balanced', 'performance'];

const CinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.1 },
    uFar: { value: 8200 },
    uFocus: { value: 8 },
    uDof: { value: 1 },
    uMaxDofBlur: { value: 0.005 },
    uMotion: { value: 0 },
    uBoost: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uNear, uFar, uFocus, uDof, uMaxDofBlur, uMotion, uBoost, uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float linearDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
    }
    vec3 depthOfField(vec2 uv) {
      if (uDof < 0.01) return texture2D(tDiffuse, uv).rgb;
      float z = linearDepth(uv);
      // Thin-lens style circle-of-confusion: the hero car remains pin sharp,
      // foreground railings and the distant skyline melt into soft bokeh.
      float farBlur = smoothstep(uFocus * 1.9, uFocus * 12.0, z) * 0.88;
      float nearBlur = 1.0 - smoothstep(uFocus * 0.22, uFocus * 0.72, z);
      float coc = clamp(max(farBlur, nearBlur * 0.72) * uDof, 0.0, 1.0);
      if (coc < 0.025) return texture2D(tDiffuse, uv).rgb;
      float radius = coc * uMaxDofBlur;
      float jitter = hash12(gl_FragCoord.xy + fract(uTime) * 19.0) * 6.2831853;
      vec3 acc = texture2D(tDiffuse, uv).rgb;
      float wsum = 1.0;
      for (int i = 0; i < 10; i++) {
        float fi = float(i);
        float ang = fi * 2.39996323 + jitter;
        float rr = sqrt((fi + 0.5) / 10.0) * radius;
        vec3 s = texture2D(tDiffuse, uv + vec2(cos(ang), sin(ang)) * rr).rgb;
        float w = 1.0 - 0.55 * (fi + 0.5) / 10.0;
        acc += s * w; wsum += w;
      }
      return acc / wsum;
    }
    vec3 radialMotion(vec2 uv, float amount) {
      if (amount < 0.00005) return depthOfField(uv);
      vec3 acc = vec3(0.0);
      float wsum = 0.0;
      float jitter = hash12(gl_FragCoord.xy * 0.731 + uTime) - 0.5;
      for (int i = 0; i < 7; i++) {
        float t = (float(i) + jitter * 0.6) / 7.0;
        // Pull samples toward the vanishing point: edges stretch radially,
        // the focus point stays crisp. Boost adds a subtle cold-blue fringe.
        vec2 toward = uv - (uv - vec2(0.5)) * amount * t;
        vec3 s = depthOfField(clamp(toward, vec2(0.001), vec2(0.999)));
        acc += s; wsum += 1.0;
      }
      return acc / wsum;
    }
    void main() {
      vec3 col = radialMotion(vUv, uMotion);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Editorial colour grade: restrained saturation, teal shadows and amber highlights.
      col = mix(vec3(lum), col, 0.91);
      col *= vec3(1.035, 1.005, 0.975);
      col += vec3(-0.004, 0.002, 0.009) * (1.0 - smoothstep(0.0, 0.35, lum));
      col += vec3(0.028, 0.012, -0.012) * smoothstep(0.58, 1.0, lum);
      col += vec3(0.0, 0.014, 0.022) * uBoost * smoothstep(0.15, 0.75, lum);
      // Anamorphic vignette, soft enough to keep detail, strong enough to frame the car.
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.34, 0.78, length(q * vec2(1.0, 1.08)));
      col *= 1.0 - vig * 0.34;
      // Fine film grain before tone mapping (keeps dark gradients from banding).
      float grain = hash12(gl_FragCoord.xy + fract(uTime) * 73.17) - 0.5;
      col += grain * vec3(0.022, 0.023, 0.026);
      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

class CinematicPass extends Pass {
  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(CinematicShader.uniforms),
      vertexShader: CinematicShader.vertexShader,
      fragmentShader: CinematicShader.fragmentShader,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.needsSwap = true;
  }
  setSize(width, height) { this.material.uniforms.uResolution.value.set(width, height); }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.fsQuad.render(renderer);
  }
}

export class CinematicPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = window.innerWidth || 1;
    this.height = window.innerHeight || 1;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    const params = new URLSearchParams(window.location.search);
    const q = (params.get('quality') || '').toLowerCase();
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 700 || /Mobi|Android/i.test(navigator.userAgent);
    this.requested = q === 'off' ? 'off' : (QUALITY_PRESETS[q] ? q : (mobile ? 'high' : 'cinematic'));
    this.auto = (params.get('auto') || '1') !== '0' && !QUALITY_PRESETS[q] && q !== 'off';
    this.quality = this.requested;
    this._emaMs = 16.7;
    this._below = 0;
    this._sampleTime = 0;
    this._lastChange = performance.now();
    this._lastMonitor = performance.now();
    this._windowStart = this._lastMonitor;
    this.qualityListeners = [];
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      stencilBuffer: false, depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.composer = new EffectComposer(renderer, this.target);
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (!rt.depthTexture) rt.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
      rt.depthTexture.format = THREE.DepthFormat;
      rt.depthTexture.type = THREE.UnsignedIntType;
    }
    this.renderPass = new RenderPass(scene, camera);
    this.cinematicPass = new CinematicPass();
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.65, 0.72);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.cinematicPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.applyPreset();
  }

  onQuality(listener) { this.qualityListeners.push(listener); listener(this.quality, this.preset); }

  get preset() { return QUALITY_PRESETS[this.quality] || null; }

  applyPreset() {
    const p = this.preset;
    this.bloomPass.enabled = !!(p && p.bloom);
    if (p) {
      this.bloomPass.strength = p.bloomStrength;
      this.bloomPass.radius = p.bloomRadius;
      this.bloomPass.threshold = p.bloomThreshold;
    }
    this.applyResolution();
    for (const fn of this.qualityListeners) fn(this.quality, p);
  }

  setQuality(name) {
    if (name !== 'off' && !QUALITY_PRESETS[name]) return;
    this.quality = name;
    this.requested = name;
    this.auto = false;
    this._sampleTime = 0; this._below = 0;
    this.applyPreset();
  }

  /** Move one rung down the performance ladder (used by the optional UI quality toggle). */
  cycleQuality() {
    if (this.quality === 'off') { this.setQuality('cinematic'); return this.quality; }
    const idx = ORDER.indexOf(this.quality);
    const next = ORDER[Math.min(ORDER.length - 1, idx + 1)];
    this.setQuality(next === 'performance' ? 'off' : next);
    return this.quality;
  }

  setSize(width, height) {
    this.width = width; this.height = height;
    this.applyResolution();
  }

  applyResolution() {
    const p = this.preset;
    const dpr = window.devicePixelRatio || 1;
    const base = Math.min(dpr, this.width < 820 ? 1.5 : 1.75);
    const ratio = p ? Math.max(0.6, base * p.ratio) : Math.min(dpr, 1.25);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.width, this.height);
  }

  /** Wall-clock frame pacing watchdog. Automatically downsamples / disables passes. */
  monitor() {
    if (!this.auto || this.quality === 'off') return;
    const now = performance.now();
    const elapsed = now - this._lastMonitor;
    this._lastMonitor = now;
    if (elapsed <= 0 || elapsed > 2500) return; // tab switch / debugger pause, not a GPU sample
    this._emaMs = this._emaMs * 0.88 + elapsed * 0.12;
    if (now - this._windowStart < 1700) return;
    this._windowStart = now;
    if (this._emaMs > 22) this._below++; else this._below = Math.max(0, this._below - 1);
    if (this._below >= 2 && now - this._lastChange > 3200) {
      const idx = ORDER.indexOf(this.quality);
      if (idx >= 0 && idx < ORDER.length - 1) {
        this.quality = ORDER[idx + 1];
        this._below = 0; this._lastChange = now;
        this.applyPreset();
      } else {
        this.quality = 'off'; this._lastChange = now; this.applyPreset();
      }
    }
  }

  render(dt, { speedRatio = 0, boosting = false, state = 'menu', focus = 8, exposure: themeExposure = 1 } = {}) {
    this.monitor();
    const p = this.preset;
    // The grid faces the low sun, so gameplay exposure sits lower than the shaded hero shot.
    const exposure = (state === 'racing' || state === 'countdown' ? 0.84 : state === 'menu' ? 0.99 : 0.93) * themeExposure;
    this.renderer.toneMappingExposure = exposure;
    if (!p) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = exposure;
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const racing = state === 'racing' || state === 'countdown';
    const speed = racing ? Math.max(0, Math.min(1.2, speedRatio)) : 0;
    const u = this.cinematicPass.material.uniforms;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    u.uFocus.value = Math.max(1.5, focus);
    u.uDof.value = p.dof;
    u.uMaxDofBlur.value = p.maxDofBlur;
    u.uMotion.value = racing ? (0.0009 + speed * speed * 0.022 + (boosting ? 0.016 : 0)) * p.motion : 0;
    u.uBoost.value = boosting && racing ? 1 : 0;
    u.uTime.value += dt;
    this.composer.render(dt);
  }

  dispose() {
    this.target.dispose();
    this.bloomPass.dispose?.();
    this.cinematicPass.material.dispose();
    this.cinematicPass.fsQuad.dispose();
    this.composer.dispose();
  }
}
