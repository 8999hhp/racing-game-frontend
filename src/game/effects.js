import * as THREE from 'three';
import { createGlowTexture } from './textures.js';

/** 通用 GPU 点精灵粒子池：烟雾使用普通混合，火花使用加法混合。 */
class ParticlePool {
  constructor(scene, max, blending) {
    this.max = max;
    this.particles = [];
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: createGlowTexture() } },
      vertexShader: /* glsl */`
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (520.0 / max(0.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
      toneMapped: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  spawn(p) {
    if (this.particles.length >= this.max) this.particles.shift();
    this.particles.push({
      x: p.x, y: p.y, z: p.z,
      vx: p.vx || 0, vy: p.vy || 0, vz: p.vz || 0,
      life: p.life, age: 0,
      size0: p.size0, size1: p.size1 ?? p.size0,
      alpha: p.alpha ?? 1,
      gravity: p.gravity ?? 0,
      drag: p.drag ?? 0,
      color: p.color,
    });
  }

  update(dt) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      if (p.age >= p.life) { ps.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const n = ps.length;
    for (let i = 0; i < n; i++) {
      const p = ps[i];
      const t = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.07);
      const fade = fadeIn * Math.pow(1 - t, 1.35);
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.color.r;
      this.colors[i * 3 + 1] = p.color.g;
      this.colors[i * 3 + 2] = p.color.b;
      this.sizes[i] = p.size0 + (p.size1 - p.size0) * Math.sqrt(t);
      this.alphas[i] = p.alpha * fade;
    }
    for (let i = n; i < this.max; i++) this.alphas[i] = 0;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.particles.length = 0;
    this.alphas.fill(0);
    this.points.geometry.attributes.aAlpha.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.smoke = new ParticlePool(scene, 220, THREE.NormalBlending);
    this.sparks = new ParticlePool(scene, 180, THREE.AdditiveBlending);
    this.smokeColors = [
      new THREE.Color('#f2c8b2'), new THREE.Color('#d9a5a8'), new THREE.Color('#ffe0cc'), new THREE.Color('#b994a8'),
    ];
    this.dustColors = [new THREE.Color('#e6a377'), new THREE.Color('#c98469'), new THREE.Color('#f2bf94')];
    this.sparkColors = [new THREE.Color('#ffb13b'), new THREE.Color('#ffe08a'), new THREE.Color('#ff7a2e'), new THREE.Color('#fff4c8')];
    this.exhaustColors = [new THREE.Color('#8b8d99'), new THREE.Color('#b0a69f'), new THREE.Color('#6e737f')];
    this.boostMistColors = [new THREE.Color('#38b9e8'), new THREE.Color('#7fe9ff'), new THREE.Color('#c7f7ff')];
    this.sprayColors = [new THREE.Color('#728391'), new THREE.Color('#a4afb8'), new THREE.Color('#596c7c')];
    this.weatherMode = 'dusk';
    this.dustPalettes = {
      dusk: this.dustColors,
      mist: ['#b7b6a3', '#98a59d', '#d2c8ad', '#8d9a94'].map((c) => new THREE.Color(c)),
      rain: ['#839ab0', '#7189a3', '#9bb0c4'].map((c) => new THREE.Color(c)),
      snow: ['#d9ecf8', '#b9d8ec', '#9cc6e0', '#edf8ff'].map((c) => new THREE.Color(c)),
    };
    this.sprayPalettes = {
      dusk: this.sprayColors,
      mist: ['#9ab0b1', '#bdcbca', '#7f9999', '#d0d6c9'].map((c) => new THREE.Color(c)),
      rain: ['#6f9ec4', '#8bd1e8', '#b28bc8', '#e08fbf', '#5f82a8'].map((c) => new THREE.Color(c)),
      snow: ['#bfe1f5', '#9bc9e3', '#d6efff', '#82b8d8', '#e7f6ff'].map((c) => new THREE.Color(c)),
    };
    this.smokeAccumulator = 0;
  }

  clear() {
    this.smoke.clear();
    this.sparks.clear();
    this.smokeAccumulator = 0;
  }

  /** Sync particle palettes with the selected environment preset. */
  setWeatherTheme(mode) {
    if (!this.dustPalettes[mode] || mode === this.weatherMode) return;
    this.weatherMode = mode;
    this.dustColors = this.dustPalettes[mode];
    this.sprayColors = this.sprayPalettes[mode];
  }

  /** 后轮漂移/空转产生的轮胎烟。 */
  emitTireSmoke(x, y, z, vx, vz, intensity = 1) {
    const c = this.smokeColors[Math.floor(Math.random() * this.smokeColors.length)];
    this.smoke.spawn({
      x: x + (Math.random() - 0.5) * 0.3, y: y + Math.random() * 0.12, z: z + (Math.random() - 0.5) * 0.3,
      vx: vx * 0.16 + (Math.random() - 0.5) * 1.5,
      vy: 0.55 + Math.random() * 1.05 * intensity,
      vz: vz * 0.16 + (Math.random() - 0.5) * 1.5,
      life: 0.55 + Math.random() * 0.55,
      size0: 0.42 + Math.random() * 0.32,
      size1: 2.2 + Math.random() * 1.6,
      alpha: 0.34 + Math.random() * 0.16,
      drag: 1.25,
      gravity: 0.35,
      color: c,
    });
  }

  emitDust(x, y, z, vx, vz) {
    const c = this.dustColors[Math.floor(Math.random() * this.dustColors.length)];
    this.smoke.spawn({
      x: x + (Math.random() - 0.5) * 0.5, y: y + Math.random() * 0.1, z: z + (Math.random() - 0.5) * 0.5,
      vx: vx * 0.25 + (Math.random() - 0.5) * 2.2, vy: 0.6 + Math.random() * 1.2,
      vz: vz * 0.25 + (Math.random() - 0.5) * 2.2,
      life: 0.6 + Math.random() * 0.6, size0: 0.35, size1: 2.2, alpha: 0.28, drag: 1.1, gravity: 0.25, color: c,
    });
  }

  /** 排气尾流：普通工况为稀薄暖灰废气，氮气增压时转为电蓝冷焰雾。 */
  emitExhaust(x, y, z, vx, vz, boosting = false) {
    const pool = boosting ? this.boostMistColors : this.exhaustColors;
    const c = pool[Math.floor(Math.random() * pool.length)];
    this.smoke.spawn({
      x: x + (Math.random() - 0.5) * 0.08, y: y + Math.random() * 0.05, z: z + (Math.random() - 0.5) * 0.08,
      vx: vx * 0.2 + (Math.random() - 0.5) * (boosting ? 2.8 : 0.8),
      vy: 0.16 + Math.random() * (boosting ? 0.95 : 0.35),
      vz: vz * 0.2 + (Math.random() - 0.5) * (boosting ? 2.8 : 0.8),
      life: boosting ? 0.28 + Math.random() * 0.36 : 0.36 + Math.random() * 0.42,
      size0: boosting ? 0.16 + Math.random() * 0.14 : 0.12 + Math.random() * 0.1,
      size1: boosting ? 1.2 + Math.random() * 1.0 : 0.72 + Math.random() * 0.65,
      alpha: boosting ? 0.38 + Math.random() * 0.18 : 0.12 + Math.random() * 0.08,
      drag: 2.2, gravity: boosting ? 1.1 : 0.22, color: c,
    });
  }

  /** 湿路面高速轮胎卷起的水雾（冷灰蓝，低空拉长）。 */
  emitSpray(x, y, z, vx, vz, amount = 1) {
    const c = this.sprayColors[Math.floor(Math.random() * this.sprayColors.length)];
    const alphaScale = this.weatherMode === 'snow' ? 2.15 : this.weatherMode === 'rain' ? 1.3 : this.weatherMode === 'mist' ? 0.8 : 1;
    this.smoke.spawn({
      x: x + (Math.random() - 0.5) * 0.26, y: y + Math.random() * 0.08, z: z + (Math.random() - 0.5) * 0.26,
      vx: vx * 0.22 + (Math.random() - 0.5) * 1.4, vy: 0.22 + Math.random() * 0.7,
      vz: vz * 0.22 + (Math.random() - 0.5) * 1.4,
      life: 0.34 + Math.random() * 0.43, size0: 0.2 + Math.random() * 0.16, size1: (0.9 + Math.random() * 0.75) * amount,
      alpha: (0.13 + Math.random() * 0.1) * alphaScale, drag: 1.8, gravity: -0.32, color: c,
    });
  }

  /** 护栏/车身碰撞时迸出的高温火花。 */
  emitSparks(x, y, z, vx, vz, count = 14, strength = 1) {
    for (let i = 0; i < count; i++) {
      const c = this.sparkColors[Math.floor(Math.random() * this.sparkColors.length)];
      const ang = Math.random() * Math.PI * 2;
      const sp = (1.8 + Math.random() * 6.5) * strength;
      this.sparks.spawn({
        x, y: y + Math.random() * 0.35, z,
        vx: vx * 0.3 + Math.cos(ang) * sp,
        vy: 0.8 + Math.random() * 3.6 * strength,
        vz: vz * 0.3 + Math.sin(ang) * sp,
        life: 0.28 + Math.random() * 0.48,
        size0: 0.085 + Math.random() * 0.1,
        size1: 0.015,
        alpha: 1,
        gravity: -11,
        drag: 0.7,
        color: c,
      });
    }
  }

  /** 拾取氮气补给罐时的青蓝色能量碎光。 */
  emitNitroBurst(x, y, z, vx, vz, count = 16) {
    const palette = [new THREE.Color('#33f1ff'), new THREE.Color('#9ff8ff'), new THREE.Color('#d7ff3f'), new THREE.Color('#54a8ff')];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 4.2;
      this.sparks.spawn({
        x, y: y + (Math.random() - 0.5) * 0.4, z,
        vx: vx * 0.32 + Math.cos(ang) * sp,
        vy: 0.6 + Math.random() * 2.8,
        vz: vz * 0.32 + Math.sin(ang) * sp,
        life: 0.34 + Math.random() * 0.38,
        size0: 0.11 + Math.random() * 0.11,
        size1: 0.02,
        alpha: 0.95,
        gravity: -2.2,
        drag: 1.15,
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
  }

  update(dt) {
    this.smoke.update(dt);
    this.sparks.update(dt);
  }
}
