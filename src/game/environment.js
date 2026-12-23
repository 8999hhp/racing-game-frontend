import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, KERB_WIDTH, WALL_LAT } from './config.js';
import * as TX from './textures.js';
import { SCENE_PRESETS, DEFAULT_SCENE } from './scenePresets.js';
import { createWorldExtras } from './worldExtras.js';

/** 视觉太阳方向（低垂的黄昏落日，位于起跑直道前方偏右）。 */
export const SUN_DIR = new THREE.Vector3(0.23, 0.17, -1).normalize();
const SUN_LIGHT_DIR = new THREE.Vector3(0.24, 0.37, -1).normalize();
const FILL_LIGHT_DIR = new THREE.Vector3(0.62, 0.46, 1).normalize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 值噪声 / fBm（用于地形与植被分布）
// ---------------------------------------------------------------------------
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, octaves = 4) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// ---------------------------------------------------------------------------
// 天空穹顶
// ---------------------------------------------------------------------------
function createSky(scene) {
  const skyGroup = new THREE.Group();
  skyGroup.name = 'sky';
  const uniforms = {
    uTopColor: { value: new THREE.Color('#070923') },
    uMidColor: { value: new THREE.Color('#342173') },
    uRoseColor: { value: new THREE.Color('#b84b82') },
    uHorizonColor: { value: new THREE.Color('#ff9c72') },
    uGroundColor: { value: new THREE.Color('#160e2a') },
    uGlowColor: { value: new THREE.Color('#ff7b4a') },
    uSunCore: { value: new THREE.Color('#fff3c9') },
    uSunDir: { value: SUN_DIR.clone() },
    uCloudLit: { value: new THREE.Color('#ff854a') },
    uCloudShade: { value: new THREE.Color('#263555') },
    uCloudAmount: { value: 0.74 },
    uSunVisibility: { value: 1.0 },
    uClassicSky: { value: 1.0 },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uRoseColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uGlowColor;
      uniform vec3 uSunCore;
      uniform vec3 uSunDir;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShade;
      uniform float uCloudAmount;
      uniform float uSunVisibility;
      uniform float uClassicSky;
      uniform float uTime;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = m * p * 2.03 + vec2(7.3, 2.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(uSunDir);
        float h = d.y;
        float sunDot = max(dot(d, sunDir), 0.0);

        // 天顶到地平线的渐变：深靛 → 紫 → 玫瑰 → 蜜桃橙
        vec3 col = mix(uHorizonColor, uRoseColor, smoothstep(0.0, 0.12, h));
        col = mix(col, uMidColor, smoothstep(0.055, 0.31, h));
        col = mix(col, uTopColor, smoothstep(0.22, 0.74, h));
        vec3 below = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.12, h));
        col = mix(col, below, step(h, 0.0));

        // 落日辉光
        float glowWide = pow(sunDot, 8.0);
        float glowMid = pow(sunDot, 90.0);
        float glowTight = pow(sunDot, 800.0);
        col += uGlowColor * (glowWide * 0.42 + glowMid * 0.5 + glowTight * 0.86) * uSunVisibility;
        float haze = pow(max(1.0 - abs(h) * 6.0, 0.0), 3.0);
        col += uGlowColor * haze * pow(sunDot, 3.0) * 0.33 * uSunVisibility;

        // 主干暮色海岸：被夕阳染成玫红与金色的高空薄云
        if (uClassicSky > 0.001) {
          float azC = atan(d.x, d.z) + uTime * 0.0022;
          float cc1 = fbm(vec2(azC * 4.6 + h * 17.0, h * 42.0 - 3.0));
          float cc2 = fbm(vec2(azC * 11.0 - h * 24.0, h * 86.0 + 8.0));
          float cmask = smoothstep(0.018, 0.085, h) * (1.0 - smoothstep(0.2, 0.46, h));
          float ccloud = smoothstep(0.5, 0.78, cc1 * 0.76 + cc2 * 0.32) * cmask;
          vec3 ccol = mix(uRoseColor, uGlowColor, smoothstep(0.0, 0.2, h) * 0.8);
          ccol = mix(ccol, uMidColor, smoothstep(0.09, 0.4, h));
          ccol += uGlowColor * pow(sunDot, 4.0) * 0.8;
          col = mix(col, ccol, ccloud * 0.5 * uClassicSky);
        }

        // 分支雨夜都市：体积感积云，暖色受光面、冷蓝紫云底
        if (uClassicSky < 0.999) {
          float az = atan(d.x, d.z) + uTime * 0.0016;
          vec2 cp = vec2(az * 3.9 + h * 12.0, h * 26.0);
          float cBase = fbm(cp + vec2(0.0, -2.6));
          float cDetail = fbm(cp * 2.55 + vec2(cBase * 1.7, cBase * 0.85));
          float cWisp = fbm(cp * 5.8 - vec2(uTime * 0.014, 0.0));
          float density = cBase * 0.64 + cDetail * 0.26 + cWisp * 0.1;
          float mask = smoothstep(0.008, 0.065, h) * (1.0 - smoothstep(0.19, 0.38, h));
          float cloud = smoothstep(0.47, 0.68, density) * mask;
          float thick = smoothstep(0.49, 0.76, cDetail * 0.62 + cBase * 0.42);
          float silver = pow(sunDot, 5.0) * uSunVisibility;
          vec3 cloudShade = uCloudShade * mix(0.78, 1.12, smoothstep(0.0, 0.22, h));
          vec3 cloudCol = mix(cloudShade, uCloudLit, clamp(silver * 2.4 + (cDetail - 0.48) * 1.15, 0.0, 1.0));
          cloudCol += uGlowColor * (pow(sunDot, 10.0) * 1.25 + silver * 0.25) * uSunVisibility;
          cloudCol *= mix(1.0, 0.64, thick * 0.7);
          col = mix(col, cloudCol, clamp(cloud * uCloudAmount, 0.0, 1.0) * (1.0 - uClassicSky));
        }

        // 太阳圆盘（带柔和临边）
        float ang = acos(clamp(dot(d, sunDir), -1.0, 1.0));
        float disc = 1.0 - smoothstep(0.041, 0.046, ang);
        vec3 sunCol = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.72, 0.32), 1.0 - smoothstep(0.0, 0.055, ang));
        col = mix(col, sunCol * 1.5, disc * uSunVisibility);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 32), material);
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  skyGroup.add(dome);

  // 疏朗的暮星
  const rnd = mulberry32(4021);
  const starPositions = [];
  for (let i = 0; i < 280; i++) {
    const az = rnd() * Math.PI * 2;
    const elev = Math.asin(lerp(0.24, 0.98, Math.pow(rnd(), 0.8)));
    const r = 2860;
    starPositions.push(Math.cos(elev) * Math.sin(az) * r, Math.sin(elev) * r, Math.cos(elev) * Math.cos(az) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xfff0dd, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0.68,
    depthWrite: false, fog: false, toneMapped: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -990;
  stars.frustumCulled = false;
  skyGroup.add(stars);

  scene.add(skyGroup);
  return { group: skyGroup, uniforms, stars: starMat };
}

// ---------------------------------------------------------------------------
// 远景山脉（几层锯齿剪影，落日方向留出山谷）
// ---------------------------------------------------------------------------
function createMountainRing({ radius, bottomY = -25, basePeak, amplitude, seed, segments = 280, colors, sunCap }) {
  const positions = [];
  const vertexColors = [];
  const indices = [];
  const low = new THREE.Color(colors[0]);
  const high = new THREE.Color(colors[1]);
  const tmp = new THREE.Color();
  const sunAz = Math.atan2(SUN_DIR.x, SUN_DIR.z);
  const heights = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    let p = 0;
    p += 0.36 * (0.5 + 0.5 * Math.sin(a * 5 + seed * 1.13));
    p += 0.24 * (0.5 + 0.5 * Math.sin(a * 11 + seed * 2.31));
    p += 0.17 * Math.pow(Math.abs(Math.sin(a * 19 + seed * 3.71)), 1.4);
    p += 0.1 * (0.5 + 0.5 * Math.sin(a * 37 + seed * 5.17));
    p += 0.075 * (0.5 + 0.5 * Math.sin(a * 67 + seed * 7.9));
    p += 0.055 * (0.5 + 0.5 * Math.sin(a * 113 + seed * 9.3));
    let h = basePeak + amplitude * p;
    // 在落日方位压低山脊，给太阳留一条燃烧的峡谷
    let diff = Math.atan2(Math.sin(a - sunAz), Math.cos(a - sunAz));
    const window = Math.exp(-(diff * diff) / (2 * 0.2 * 0.2));
    h = lerp(h, Math.min(h, sunCap * (0.86 + 0.14 * Math.sin(a * 23 + seed))), window * 0.92);
    heights.push(h);
  }
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    positions.push(x, bottomY, z, x, heights[i] + bottomY, z);
    tmp.copy(low);
    vertexColors.push(tmp.r, tmp.g, tmp.b);
    tmp.copy(low).lerp(high, clamp((heights[i] - basePeak * 0.6) / amplitude + 0.15, 0, 1));
    vertexColors.push(tmp.r, tmp.g, tmp.b);
    if (i < segments) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return mesh;
}

// ---------------------------------------------------------------------------
// 贴地几何工具
// ---------------------------------------------------------------------------
function makeRibbon(track, latA, latB, y, { uScale = 1, vScale = 1 } = {}) {
  const M = track.M;
  const rows = M + 1;
  const position = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  const indices = new Uint32Array(M * 6);
  for (let i = 0; i < rows; i++) {
    const k = i % M;
    const s = i * track.ds;
    for (let j = 0; j < 2; j++) {
      const lat = j === 0 ? latA : latB;
      const vi = i * 2 + j;
      position[vi * 3] = track.x[k] + track.rx[k] * lat;
      position[vi * 3 + 1] = y;
      position[vi * 3 + 2] = track.z[k] + track.rz[k] * lat;
      uv[vi * 2] = j * uScale;
      uv[vi * 2 + 1] = s * vScale;
    }
    if (i < M) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.set([a, b, c, b, d, c], i * 6);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildDashedCentreLine(track, width, dash, gap, y) {
  const pos = [];
  const idx = [];
  const step = track.ds;
  const period = dash + gap;
  const dashSteps = Math.max(1, Math.round(dash / step));
  const f = {};
  for (let start = 0; start < track.length - 0.01; start += period) {
    const base = pos.length / 3;
    for (let j = 0; j <= dashSteps; j++) {
      const s = start + (j / dashSteps) * dash;
      track.frameAt(s, f);
      const cx = f.x, cz = f.z;
      pos.push(cx + f.rx * -width / 2, y, cz + f.rz * -width / 2);
      pos.push(cx + f.rx * width / 2, y, cz + f.rz * width / 2);
      if (j < dashSteps) {
        const a = base + j * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildKerbs(track) {
  const positions = [];
  const colors = [];
  const ivory = new THREE.Color('#fff0d8');
  const red = new THREE.Color('#ff453a');
  const block = 5;
  const y = 0.016;
  const M = track.M;
  const addQuad = (i, latLo, latHi, color) => {
    const j = (i + 1) % M;
    const a = [track.x[i] + track.rx[i] * latLo, y, track.z[i] + track.rz[i] * latLo];
    const b = [track.x[i] + track.rx[i] * latHi, y, track.z[i] + track.rz[i] * latHi];
    const c = [track.x[j] + track.rx[j] * latLo, y, track.z[j] + track.rz[j] * latLo];
    const d = [track.x[j] + track.rx[j] * latHi, y, track.z[j] + track.rz[j] * latHi];
    positions.push(...a, ...b, ...c, ...b, ...d, ...c);
    for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < M; i++) {
    const curve = Math.abs(track.curv[i]);
    const raw = Math.abs(track.curvRaw[i]);
    if (curve < 0.0058 && raw < 0.0105) continue;
    const blk = Math.floor(i / block);
    const color = blk % 2 === 0 ? ivory : red;
    addQuad(i, -ROAD_HALF - KERB_WIDTH, -ROAD_HALF, color);
    addQuad(i, ROAD_HALF, ROAD_HALF + KERB_WIDTH, color);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildStartChecker(track) {
  const positions = [];
  const colors = [];
  const ivory = new THREE.Color('#f6ecda');
  const dark = new THREE.Color('#131019');
  const rows = 4, cols = 16;
  const sStart = -1.1;
  const rowLen = 0.55;
  const y = 0.022;
  const p = (s, lat) => {
    const f = track.frameAt(s, _f);
    return [f.x + f.rx * lat, y, f.z + f.rz * lat];
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const col = (r + c) % 2 === 0 ? ivory : dark;
      const sA = sStart + r * rowLen, sB = sA + rowLen;
      const latA = -ROAD_HALF + (c / cols) * ROAD_HALF * 2;
      const latB = -ROAD_HALF + ((c + 1) / cols) * ROAD_HALF * 2;
      positions.push(...p(sA, latA), ...p(sA, latB), ...p(sB, latA), ...p(sA, latB), ...p(sB, latB), ...p(sB, latA));
      for (let k = 0; k < 6; k++) colors.push(col.r, col.g, col.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}
const _f = {};

// ---------------------------------------------------------------------------
// 棕榈树几何：弯曲树干 + 羽状叶片（各生成一次，再实例化）
// ---------------------------------------------------------------------------
function createPalmGeometries() {
  const H = 6.4;
  const lean = 1.35;
  const parts = [];
  const segs = 6;
  for (let j = 0; j < segs; j++) {
    const t0 = j / segs, t1 = (j + 1) / segs, tm = (t0 + t1) / 2;
    const rBot = lerp(0.27, 0.14, t0);
    const rTop = lerp(0.27, 0.14, t1);
    const segLen = Math.hypot((t1 - t0) * H, (lean * (t1 * t1 - t0 * t0)));
    const g = new THREE.CylinderGeometry(rTop, rBot, segLen * 1.035, 7, 1, false);
    const phi = Math.atan(2 * lean * tm / H);
    g.rotateZ(-phi);
    g.translate(lean * tm * tm, H * tm, 0);
    parts.push(g);
  }
  const trunk = mergeGeometries(parts, false);
  trunk.computeVertexNormals();

  // 叶片：每条叶片由 9 段带 V 形折痕的叶面组成
  const fronds = 11;
  const rings = 9;
  const pos = [], col = [], idx = [];
  const cA = new THREE.Color('#124d4d');
  const cB = new THREE.Color('#1c7365');
  const cC = new THREE.Color('#7ca45d');
  const tmp = new THREE.Color();
  for (let k = 0; k < fronds; k++) {
    const angle = (k / fronds) * Math.PI * 2 + (k % 2) * 0.18 + 0.3;
    const dirX = Math.cos(angle), dirZ = Math.sin(angle);
    const sideX = -dirZ, sideZ = dirX;
    const L = 3.35 + (k % 4) * 0.24;
    const rise = 0.95 + (k % 3) * 0.1;
    const droop = 1.55 + (k % 2) * 0.28;
    const base = pos.length / 3;
    for (let i = 0; i < rings; i++) {
      const t = i / (rings - 1);
      const r = L * t;
      const y = H + rise * Math.sin(Math.PI * t * 0.63) * (1 - t * 0.15) - droop * t * t;
      const w = 0.5 * Math.pow(Math.sin(Math.PI * t), 0.62) + 0.035 * (1 - t);
      const cx = lean + dirX * r, cz = dirZ * r;
      // 左边缘 / 中央叶脉（略高）/ 右边缘
      pos.push(cx - sideX * w, y - w * 0.3, cz - sideZ * w);
      pos.push(cx, y + 0.07, cz);
      pos.push(cx + sideX * w, y - w * 0.3, cz + sideZ * w);
      tmp.copy(cA).lerp(cB, Math.sin(Math.PI * t));
      col.push(tmp.r, tmp.g, tmp.b);
      tmp.copy(cB).lerp(cA, 0.45 * (1 - t));
      col.push(tmp.r, tmp.g, tmp.b);
      tmp.copy(cA).lerp(cC, Math.pow(t, 1.4) * 0.85 + 0.1);
      col.push(tmp.r, tmp.g, tmp.b);
      if (i < rings - 1) {
        for (let g = 0; g < 2; g++) {
          const a = base + i * 3 + g, b = a + 1, c = a + 3, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaf.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leaf.setIndex(idx);
  leaf.computeVertexNormals();
  return { trunk, leaf };
}

// ---------------------------------------------------------------------------
// NIGHTFALL city skyline & conifer silhouettes: far distance storytelling
// ---------------------------------------------------------------------------
function createSkylineTextures() {
  const rnd = mulberry32(72131);
  const makeMap = (emissive) => TX.makeCanvasTexture(64, 128, (ctx, w, h) => {
    ctx.fillStyle = emissive ? '#000000' : '#0a101b';
    ctx.fillRect(0, 0, w, h);
    if (!emissive) {
      // subtle facade panels and floor bands
      for (let y = 0; y < h; y += 8) { ctx.fillStyle = rnd() > 0.5 ? 'rgba(32,43,59,.36)' : 'rgba(14,20,32,.55)'; ctx.fillRect(0, y, w, 1); }
      for (let x = 0; x < w; x += 9) { ctx.fillStyle = 'rgba(22,31,46,.34)'; ctx.fillRect(x, 0, 1, h); }
    }
    for (let fy = 0; fy < 16; fy++) {
      for (let fx = 0; fx < 8; fx++) {
        if (rnd() < (emissive ? 0.57 : 0.28)) continue;
        const x = fx * 8 + 2 + (rnd() > 0.75 ? 1 : 0), y = fy * 8 + 2;
        const bright = 0.45 + rnd() * 0.55;
        if (emissive) {
          const warm = rnd() < 0.78;
          ctx.fillStyle = warm ? `rgba(255,${Math.round(157 + rnd() * 48)},${Math.round(78 + rnd() * 45)},${bright})` : `rgba(112,222,255,${bright * 0.85})`;
        } else ctx.fillStyle = 'rgba(126,147,164,.42)';
        ctx.fillRect(x, y, 4, 3);
      }
    }
  }, true);
  return { map: makeMap(false), emissive: makeMap(true) };
}

/** 在落日方向的远地平线上布置层次分明的都市天际线（暖窗、冷窗、航空障碍灯）。 */
function createCitySkyline(scene) {
  const rnd = mulberry32(558013);
  const tex = createSkylineTextures();
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map, emissiveMap: tex.emissive, emissive: 0xffffff, emissiveIntensity: 0.48,
    color: 0x687384, metalness: 0.28, roughness: 0.54, envMapIntensity: 0.55,
  });
  const count = 96;
  const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const beacons = [];
  const centerAngle = Math.atan2(0.224, -0.975);
  for (let i = 0; i < count; i++) {
    const depth = rnd();
    const angle = centerAngle + (rnd() - 0.5) * (0.68 + depth * 0.45);
    const radius = 430 + depth * 215 + (rnd() - 0.5) * 36;
    const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
    // cluster into a downtown core with lower mid-rise shoulders
    const core = Math.exp(-Math.pow((angle - centerAngle) / 0.23, 2));
    const height = 14 + rnd() * 34 + core * (18 + Math.pow(rnd(), 1.8) * 105);
    const width = 8 + rnd() * 13 + core * rnd() * 11;
    const depthSize = 8 + rnd() * 14;
    const base = -9 + rnd() * 4;
    dummy.position.set(x, base + height / 2, z);
    dummy.rotation.set(0, angle + Math.PI + (rnd() - 0.5) * 0.15, 0);
    dummy.scale.set(width, height, depthSize);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    const tone = 0.42 + rnd() * 0.28;
    buildings.setColorAt(i, color.setRGB(tone * 0.82, tone * 0.9, tone));
    if (height > 88) beacons.push(new THREE.Vector3(x, base + height + 1.6, z));
  }
  buildings.instanceMatrix.needsUpdate = true;
  buildings.instanceColor.needsUpdate = true;
  buildings.castShadow = false; buildings.receiveShadow = false;
  buildings.frustumCulled = false;
  buildings.name = 'nightfall-skyline';
  scene.add(buildings);

  // antenna masts & warm aviation beacons on the tallest towers
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x141c2b, metalness: 0.6, roughness: 0.4 });
  const mastGeo = new THREE.CylinderGeometry(0.14, 0.28, 1, 6);
  for (const b of beacons) {
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.set(b.x, b.y - 1.6 + 6, b.z);
    mast.scale.y = 12;
    scene.add(mast);
  }
  let beaconMat = null;
  if (beacons.length) {
    const geo = new THREE.BufferGeometry().setFromPoints(beacons);
    beaconMat = new THREE.PointsMaterial({
      map: TX.createGlowTexture(), color: 0xff6a32, size: 10, sizeAttenuation: true,
      transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const pts = new THREE.Points(geo, beaconMat);
    pts.name = 'skyline-beacons';
    scene.add(pts);
  }
  return { material: mat, beacons: beaconMat, buildings };
}

function createConiferForest(scene, track, terrainHeightAt) {
  const rnd = mulberry32(470053);
  const trunk = new THREE.CylinderGeometry(0.06, 0.125, 1.5, 6);
  trunk.translate(0, 0.75, 0);
  // Six overlapping whorls give a ragged, coniferous silhouette instead of a toy cone.
  const tiers = [[1.04, 1.72, 1.92], [0.93, 1.72, 2.57], [0.8, 1.58, 3.13], [0.65, 1.46, 3.67], [0.49, 1.3, 4.17], [0.3, 1.15, 4.64]].map(([r, h, y]) => {
    const g = new THREE.ConeGeometry(r, h, 9, 1, false);
    g.translate(0, y, 0);
    return g;
  });
  const geometry = mergeGeometries([trunk, ...tiers], false);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.16 });
  const items = [];
  let guard = 0;
  while (items.length < 340 && guard++ < 2600) {
    const s = rnd() * track.length;
    const side = rnd() < 0.5 ? -1 : 1;
    // Dark tree belts sit behind the run-off, thinning into the hills (never blocking the hero car).
    const lat = side * (WALL_LAT + 16 + Math.pow(rnd(), 1.3) * 105);
    const f = track.frameAt(s, {});
    const x = f.x + f.rx * lat + (rnd() - 0.5) * 9;
    const z = f.z + f.rz * lat + (rnd() - 0.5) * 9;
    const y = terrainHeightAt(x, z);
    const scale = 0.72 + Math.pow(rnd(), 1.65) * 1.42;
    items.push({ x, y: y - 0.05, z, scale, rot: rnd() * Math.PI * 2 });
  }
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((it, i) => {
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.rot, 0);
    dummy.scale.set(it.scale * (0.82 + rnd() * 0.22), it.scale, it.scale * (0.82 + rnd() * 0.22));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const tone = 0.45 + rnd() * 0.5;
    color.setRGB(0.011 * tone, 0.03 * tone, 0.028 * tone);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.name = 'conifer-belt';
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

/** 雨夜都市额外霓虹灯牌：仅雨夜主题点亮，统一受主题过渡控制。 */
function createNeonDistrict(scene, track) {
  const group = new THREE.Group();
  group.name = 'neon-district';
  group.visible = false;
  const colors = [0x21e8ff, 0xff2d9a, 0x9e68ff, 0xff833d];
  const mats = colors.map((c) => new THREE.MeshBasicMaterial({
    color: new THREE.Color(c).multiplyScalar(2.15), transparent: true, opacity: 0, depthWrite: false,
    toneMapped: false, fog: false,
  }));
  const spots = [
    { s: 22, side: 1, color: 0, w: 3.1, h: 2.7, kind: 0 }, { s: 58, side: -1, color: 1, w: 4.2, h: 1.9, kind: 1 },
    { s: 108, side: 1, color: 0, w: 2.2, h: 3.8, kind: 0 }, { s: 168, side: -1, color: 2, w: 3.7, h: 2.3, kind: 0 },
    { s: 238, side: 1, color: 1, w: 2.8, h: 3.4, kind: 1 }, { s: 312, side: 1, color: 0, w: 4.4, h: 2.0, kind: 0 },
    { s: 390, side: -1, color: 3, w: 2.5, h: 3.0, kind: 0 }, { s: 468, side: 1, color: 2, w: 3.8, h: 2.2, kind: 1 },
    { s: 548, side: -1, color: 0, w: 2.7, h: 3.5, kind: 0 }, { s: 632, side: 1, color: 1, w: 4.0, h: 2.0, kind: 0 },
    { s: 720, side: -1, color: 2, w: 2.4, h: 3.6, kind: 1 }, { s: 808, side: 1, color: 0, w: 3.1, h: 2.6, kind: 0 },
    { s: 892, side: -1, color: 3, w: 3.5, h: 2.2, kind: 0 }, { s: 958, side: 1, color: 1, w: 2.8, h: 3.2, kind: 0 },
  ];
  const target = new THREE.Vector3();
  for (const spot of spots) {
    const f = track.frameAt(spot.s, {});
    const lat = spot.side * (WALL_LAT + 2.45);
    const root = new THREE.Group();
    root.position.set(f.x + f.rx * lat, 3.15 + spot.h * .18, f.z + f.rz * lat);
    target.set(f.x, 2.5, f.z);
    root.lookAt(target);
    const mat = mats[spot.color];
    const add = (w, h, d, x, y, z = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.z = rz; root.add(m); return m;
    };
    const w = spot.w, h = spot.h;
    if (spot.kind === 0) {
      add(.085, h, .085, -w / 2, 0); add(.085, h, .085, w / 2, 0);
      add(w, .085, .085, 0, h / 2); add(w, .085, .085, 0, -h / 2);
      add(w * .38, .075, .075, 0, 0, .03, spot.color === 1 ? -.62 : .62);
    } else {
      add(.11, h, .11, -w / 2, 0); add(.11, h * .66, .11, w / 2, -h * .16);
      add(w, .095, .095, 0, h * .34); add(w * .72, .085, .085, 0, -h * .16);
      for (let j = -1; j <= 1; j++) add(.075, h * .42, .075, j * w * .19, 0, .035);
    }
    group.add(root);
  }
  // small floating canopy bars above the start grid
  for (let i = 0; i < 5; i++) {
    const s = 12 + i * 24, f = track.frameAt(s, {}), lat = (i % 2 ? -1 : 1) * (WALL_LAT + 4.8);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6 + (i % 2) * .7, .08, .08), mats[(i + 1) % 3]);
    m.position.set(f.x + f.rx * lat, 5.5 + (i % 3) * .55, f.z + f.rz * lat);
    m.rotation.y = Math.atan2(f.tx, f.tz); group.add(m);
  }
  scene.add(group);
  return { group, mats };
}

// ---------------------------------------------------------------------------
// 主入口
// ---------------------------------------------------------------------------
export function createEnvironment(scene, track, renderer) {
  const fogColor = new THREE.Color('#d07892');
  scene.fog = new THREE.Fog(fogColor, 190, 1320);

  // —— 环境反射 ——
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentTargets = {};
  for (const themeId of Object.keys(SCENE_PRESETS)) {
    const envSource = TX.createEnvironmentTexture(SCENE_PRESETS[themeId].theme.environmentKey || themeId);
    environmentTargets[themeId] = pmrem.fromEquirectangular(envSource).texture;
    envSource.dispose();
  }
  scene.environment = environmentTargets[DEFAULT_SCENE];
  scene.environmentIntensity = 0.78;
  pmrem.dispose();

  // —— 天空与远山 ——
  const sky = createSky(scene);
  const mountainRings = [
    createMountainRing({
    radius: 1280, basePeak: 58, amplitude: 190, seed: 2.13, colors: ['#442b68', '#b55d92'], sunCap: 92,
    }),
    createMountainRing({
    radius: 1000, basePeak: 34, amplitude: 132, seed: 5.77, colors: ['#2a1c50', '#77437f'], sunCap: 60,
    }),
    createMountainRing({
    radius: 780, basePeak: 18, amplitude: 76, seed: 9.41, colors: ['#161230', '#3d2b5f'], sunCap: 38, bottomY: -35,
    }),
  ];
  for (const m of mountainRings) scene.add(m);

  // —— 灯光 ——
  const hemi = new THREE.HemisphereLight(0x8a8cff, 0x3a2038, 1.15);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffc28a, 3.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -42;
  sunLight.shadow.camera.right = 42;
  sunLight.shadow.camera.top = 42;
  sunLight.shadow.camera.bottom = -42;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0x718bff, 1.1);
  scene.add(fillLight);
  scene.add(fillLight.target);

  // —— 地形高度函数 ——
  const coarseStep = 3;
  function nearestDistSq(x, z) {
    let best = Infinity;
    for (let i = 0; i < track.M; i += coarseStep) {
      const dx = x - track.x[i], dz = z - track.z[i];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return best;
  }
  function terrainHeightFromDist(x, z, dist) {
    const rise = smoothstep(18, 190, dist);
    const macro = fbm(x * 0.0045 + 11.3, z * 0.0045 - 4.7, 4);
    const detail = fbm(x * 0.016 - 7.1, z * 0.016 + 2.3, 3);
    const ridge = 1 - Math.abs(fbm(x * 0.008 + 3, z * 0.008 - 9, 3) * 2 - 1);
    const h = -0.34 + rise * (Math.pow(macro, 1.3) * 34 + detail * 7 + ridge * 4 - 3);
    return Math.max(-0.34, h);
  }
  function terrainHeightAt(x, z) {
    return terrainHeightFromDist(x, z, Math.sqrt(nearestDistSq(x, z)));
  }

  // —— 地形网格 ——
  let terrainGeo = null, terrainMat = null, terrainShade = null, terrainCount = 0;
  {
    const size = 2100, seg = 168;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const count = pos.count;
    terrainGeo = geo; terrainCount = count; terrainShade = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const cLow = new THREE.Color('#221c3a');
    const cMid = new THREE.Color('#673b50');
    const cHigh = new THREE.Color('#b56b61');
    const cWarm = new THREE.Color('#d48b6d');
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const dist = Math.sqrt(nearestDistSq(x, z));
      const h = terrainHeightFromDist(x, z, dist);
      pos.setY(i, h);
      const n = fbm(x * 0.03 + 4.1, z * 0.03 - 2.2, 3);
      const hn = clamp((h + 0.34) / 32, 0, 1);
      terrainShade[i * 2] = hn; terrainShade[i * 2 + 1] = n;
      c.copy(cLow).lerp(cMid, smoothstep(0.0, 0.24, hn + (n - 0.5) * 0.1));
      c.lerp(cHigh, smoothstep(0.18, 0.62, hn + (n - 0.5) * 0.14));
      c.lerp(cWarm, smoothstep(0.56, 0.95, hn) * 0.55);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true, envMapIntensity: 0.4,
    });
    terrainMat = mat;
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    scene.add(terrain);
  }

  // —— 路面 ——
  const roadGroup = new THREE.Group();
  roadGroup.name = 'circuit';
  scene.add(roadGroup);

  const asphaltTex = TX.createAsphaltTexture();
  asphaltTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const wetRough = TX.createWetRoughnessTexture();
  const snowRoad = TX.createSnowRoadTextures();
  const asphaltMat = new THREE.MeshPhysicalMaterial({
    map: asphaltTex, color: 0xffffff, roughness: 0.78, metalness: 0.08,
    clearcoat: 0, clearcoatRoughness: 0.105, envMapIntensity: 0.65, ior: 1.46,
  });
  const road = new THREE.Mesh(makeRibbon(track, -ROAD_HALF, ROAD_HALF, 0, { uScale: 2.2, vScale: 1 / 7.5 }), asphaltMat);
  road.receiveShadow = true;
  roadGroup.add(road);

  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x2d2434, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.5 });
  for (const side of [-1, 1]) {
    const latA = side === -1 ? -(WALL_LAT + 0.62) : ROAD_HALF - 0.02;
    const latB = side === -1 ? -ROAD_HALF + 0.02 : WALL_LAT + 0.62;
    const shoulder = new THREE.Mesh(makeRibbon(track, latA, latB, -0.012), shoulderMat);
    shoulder.receiveShadow = true;
    roadGroup.add(shoulder);
  }

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf7ead8, roughness: 0.5, metalness: 0.05, emissive: 0x2b1c12, emissiveIntensity: 0.2, envMapIntensity: 0.5,
  });
  for (const side of [-1, 1]) {
    const mid = side * (ROAD_HALF - 0.43);
    roadGroup.add(new THREE.Mesh(makeRibbon(track, mid - 0.072, mid + 0.072, 0.015), lineMat));
  }
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xffe5b4, roughness: 0.56, metalness: 0.03, emissive: 0x2b1d0d, emissiveIntensity: 0.24,
  });
  const centre = new THREE.Mesh(buildDashedCentreLine(track, 0.17, 3.6, 7.4, 0.014), dashMat);
  centre.receiveShadow = true;
  roadGroup.add(centre);

  const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.03 });
  const kerbs = new THREE.Mesh(buildKerbs(track), kerbMat);
  kerbs.receiveShadow = true;
  roadGroup.add(kerbs);

  const checker = new THREE.Mesh(buildStartChecker(track), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.6, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  checker.receiveShadow = true;
  roadGroup.add(checker);

  // 发车格标线
  {
    const gridGeo = new THREE.BoxGeometry(2.35, 0.008, 0.13);
    const gridMat = new THREE.MeshStandardMaterial({ color: 0xffe7b0, roughness: 0.55, emissive: 0x2b1d0d, emissiveIntensity: 0.2 });
    const p = new THREE.Vector3();
    const gridLines = [
      [10, -2.45], [14.5, 2.45], [23, -2.45], [27.5, 2.45], [36, -2.45], [40.5, 2.45],
    ];
    for (const [offset, lateral] of gridLines) {
      const s = track.length - offset + 2.85;
      track.pointAt(s, lateral, p);
      const m = new THREE.Mesh(gridGeo, gridMat);
      m.position.set(p.x, 0.016, p.z);
      m.rotation.y = track.yawAt(s);
      m.receiveShadow = true;
      roadGroup.add(m);
    }
  }

  // 路面上几处品牌漆面，增加速度感与空间层次
  {
    const decals = [
      { s: 58, lateral: -3.8, text: 'VESPER', color: '#d7ff3f', rot: -0.22, w: 7.2 },
      { s: 205, lateral: 3.6, text: 'APEX', color: '#f3ead9', rot: 0.16, w: 5.2 },
      { s: 668, lateral: 2.8, text: 'NITRO+', color: '#39eef2', rot: 0.08, w: 6.4 },
      { s: 960, lateral: -3.2, text: 'VESPER', color: '#f3ead9', rot: 0.13, w: 6.4 },
    ];
    for (const d of decals) {
      const tex = TX.createTrackDecalTexture(d.text, d.color);
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.w / 4), mat);
      const f = track.frameAt(d.s, {});
      mesh.position.set(f.x + f.rx * d.lateral, 0.028, f.z + f.rz * d.lateral);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI;
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = d.rot;
      roadGroup.add(mesh);
    }
  }

  // —— 护栏 ——
  let guardBodyMat = null, guardRailMat = null;
  {
    const N = Math.round(track.length / 3.2);
    const segLen = track.length / N;
    const bodyGeo = new THREE.BoxGeometry(0.34, 0.94, segLen - 0.055);
    const railGeo = new THREE.BoxGeometry(0.42, 0.08, segLen - 0.03);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.12, envMapIntensity: 0.5 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xc7cce0, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.25 });
    guardBodyMat = bodyMat; guardRailMat = railMat;
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, N * 2);
    const rails = new THREE.InstancedMesh(railGeo, railMat, N * 2);
    bodies.castShadow = true;
    bodies.receiveShadow = true;
    bodies.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const dummy = new THREE.Object3D();
    const cRed = new THREE.Color('#ef463c');
    const cIvory = new THREE.Color('#f5ead5');
    const cDarkA = new THREE.Color('#241f30');
    const cDarkB = new THREE.Color('#30283d');
    let idx = 0;
    const frame = {};
    for (const side of [-1, 1]) {
      for (let k = 0; k < N; k++) {
        const s = (k + 0.5) * segLen;
        track.frameAt(s, frame);
        const lat = side * (WALL_LAT + 0.17);
        const x = frame.x + frame.rx * lat;
        const z = frame.z + frame.rz * lat;
        const yaw = Math.atan2(frame.tx, frame.tz);
        dummy.position.set(x, 0.47, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bodies.setMatrixAt(idx, dummy.matrix);
        dummy.position.y = 0.985;
        dummy.updateMatrix();
        rails.setMatrixAt(idx, dummy.matrix);
        // 弯道处红白相间，直道处深色护栏
        let maxCurv = 0;
        const ci = Math.floor(s / track.ds) % track.M;
        for (let j = -8; j <= 8; j += 2) {
          const kk = ((ci + j) % track.M + track.M) % track.M;
          maxCurv = Math.max(maxCurv, Math.abs(track.curvRaw[kk]));
        }
        let color;
        if (maxCurv > 0.0105) color = (Math.floor(k / 2) % 2 === 0) ? cRed : cIvory;
        else color = (k % 2 === 0) ? cDarkA : cDarkB;
        bodies.setColorAt(idx, color);
        idx++;
      }
    }
    bodies.instanceMatrix.needsUpdate = true;
    bodies.instanceColor.needsUpdate = true;
    rails.instanceMatrix.needsUpdate = true;
    bodies.computeBoundingSphere();
    rails.computeBoundingSphere();
    roadGroup.add(bodies, rails);
  }

  // —— 起跑龙门架 ——
  const gantryLights = [];
  {
    const g = new THREE.Group();
    const f = track.frameAt(0, {});
    g.position.set(f.x, 0, f.z);
    g.rotation.y = Math.atan2(f.tx, f.tz);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x151725, roughness: 0.34, metalness: 0.72, envMapIntensity: 0.9 });
    const addBox = (w, h, d, x, y, z, mat = frameMat, cast = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      g.add(m);
      return m;
    };
    addBox(0.66, 8.6, 0.76, -12.42, 4.3, 0);
    addBox(0.66, 8.6, 0.76, 12.42, 4.3, 0);
    addBox(25.5, 2.05, 0.82, 0, 7.38, 0);
    addBox(25.9, 0.12, 0.92, 0, 8.46, 0);
    // 柠檬绿竖向灯条与暖橙底部饰条
    const lime = new THREE.MeshBasicMaterial({ color: 0xd7ff3f, toneMapped: false, fog: false });
    const coral = new THREE.MeshBasicMaterial({ color: 0xff6b47, toneMapped: false, fog: false });
    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 6.5, 0.05), lime);
      strip.position.set(sx * 12.03, 4.2, -0.4);
      g.add(strip);
      const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), coral);
      strip2.position.set(sx * 12.03, 0.8, -0.4);
      g.add(strip2);
    }
    const bannerTex = TX.createBannerTexture();
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false, fog: false });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(16.9, 2.1125), bannerMat);
    banner.position.set(0, 7.36, -0.418);
    banner.rotation.y = Math.PI;
    g.add(banner);

    // 五联起跑灯
    const glowTex = TX.createGlowTexture();
    const offColor = new THREE.Color(0x261019);
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 1.48;
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.24, 24),
        new THREE.MeshStandardMaterial({ color: 0x0d0e17, roughness: 0.4, metalness: 0.6 }),
      );
      housing.rotation.x = Math.PI / 2;
      housing.position.set(x, 5.96, -0.36);
      g.add(housing);
      const mat = new THREE.MeshBasicMaterial({ color: offColor.clone(), toneMapped: false, fog: false });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.245, 24), mat);
      disc.position.set(x, 5.96, -0.49);
      disc.rotation.y = Math.PI;
      g.add(disc);
      const glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: 0xff2a2e, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false, fog: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(x, 5.96, -0.56);
      glow.scale.set(2.3, 2.3, 1);
      g.add(glow);
      gantryLights.push({ mat, glowMat });
    }
    roadGroup.add(g);
  }

  const offCol = new THREE.Color(0x261019);
  const redCol = new THREE.Color(0xff2d36);
  const greenCol = new THREE.Color(0x7cff58);
  let lightState = '';
  function setStartLights(redCount = 0, green = false) {
    const key = `${redCount}-${green}`;
    if (key === lightState) return;
    lightState = key;
    gantryLights.forEach((light, i) => {
      if (green) {
        light.mat.color.copy(greenCol);
        light.glowMat.color.set(0x58ff40);
        light.glowMat.opacity = 0.95;
      } else if (i < redCount) {
        light.mat.color.copy(redCol);
        light.glowMat.color.set(0xff2828);
        light.glowMat.opacity = 0.9;
      } else {
        light.mat.color.copy(offCol);
        light.glowMat.opacity = 0;
      }
    });
  }

  // —— 赞助商广告牌 ——
  const boardTexCache = [];
  const boardMats = [];
  {
    const spots = [
      { s: 34, side: -1, tex: 0 }, { s: 74, side: 1, tex: 1 }, { s: 142, side: -1, tex: 2 },
      { s: 250, side: -1, tex: 3 }, { s: 318, side: 1, tex: 4 }, { s: 386, side: 1, tex: 5 },
      { s: 452, side: 1, tex: 1 }, { s: 535, side: -1, tex: 0 }, { s: 602, side: 1, tex: 2 },
      { s: 684, side: -1, tex: 4 }, { s: 760, side: 1, tex: 3 }, { s: 880, side: 1, tex: 0 },
      { s: 936, side: 1, tex: 5 }, { s: 996, side: -1, tex: 2 },
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x131523, roughness: 0.4, metalness: 0.55 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x242638, roughness: 0.55, metalness: 0.4 });
    const W = 7.3, H = 1.37;
    const f = {};
    const target = new THREE.Vector3();
    for (const spot of spots) {
      track.frameAt(spot.s, f);
      const lat = spot.side * (WALL_LAT + 1.55);
      const gx = f.x + f.rx * lat;
      const gz = f.z + f.rz * lat;
      const group = new THREE.Group();
      group.position.set(gx, 1.72, gz);
      track.frameAt(spot.s, f);
      target.set(f.x, 1.72, f.z);
      group.lookAt(target);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, H + 0.16, 0.16), frameMat);
      group.add(frame);
      if (!boardTexCache[spot.tex]) boardTexCache[spot.tex] = TX.createBoardTexture(spot.tex);
      const faceMat = new THREE.MeshBasicMaterial({ map: boardTexCache[spot.tex], toneMapped: false, fog: false });
      boardMats.push(faceMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), faceMat);
      face.position.z = 0.085;
      group.add(face);
      for (const lx of [-W * 0.36, W * 0.36]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.12), legMat);
        leg.position.set(lx, -1.04, -0.02);
        group.add(leg);
      }
      scene.add(group);
    }
  }
  const neonDistrict = createNeonDistrict(scene, track);

  // —— 棕榈树 ——
  const palmCount = [];
  let palmLeafMat = null, palmTrunkMat = null;
  let palmTrunks = null, palmLeaves = null;
  {
    const { trunk, leaf } = createPalmGeometries();
    const rnd = mulberry32(9321);
    const placements = [];
    const existing = [];
    const addPalmAt = (s, lateral, scale) => {
      const f = track.frameAt(s, {});
      const x = f.x + f.rx * lateral;
      const z = f.z + f.rz * lateral;
      const d = Math.sqrt(nearestDistSq(x, z));
      if (d < WALL_LAT + 2.0) return;
      if (existing.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 34)) return;
      placements.push({ x, z, y: terrainHeightFromDist(x, z, d) - 0.08, rot: rnd() * Math.PI * 2, scale });
      existing.push({ x, z });
    };
    // 起跑直道与镜头的英雄机位附近：精心布置的取景树
    addPalmAt(44, -15.8, 1.08);
    addPalmAt(63, 15.6, 0.94);
    addPalmAt(83, -17.2, 1.16);
    addPalmAt(108, 15.0, 0.9);
    addPalmAt(127, -15.0, 1.04);
    addPalmAt(148, 18.4, 0.86);
    addPalmAt(168, -16.4, 1.1);
    addPalmAt(190, 16.2, 0.97);
    addPalmAt(988, 15.8, 1.04);
    addPalmAt(1008, -16.2, 0.95);
    for (let k = 0; k < 48; k++) {
      const s = rnd() * track.length;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (WALL_LAT + 2.6 + rnd() * 15.5);
      addPalmAt(s, lat, 0.82 + rnd() * 0.36);
    }
    palmCount.push(...placements);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3740, roughness: 0.93, metalness: 0, envMapIntensity: 0.3 });
    const leafMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.35,
    });
    palmLeafMat = leafMat; palmTrunkMat = trunkMat;
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, placements.length);
    const leaves = new THREE.InstancedMesh(leaf, leafMat, placements.length);
    palmTrunks = trunks; palmLeaves = leaves;
    const dummy = new THREE.Object3D();
    placements.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.scale, p.scale * (0.93 + (i % 5) * 0.035), p.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      leaves.setMatrixAt(i, dummy.matrix);
    });
    trunks.castShadow = true; leaves.castShadow = true;
    trunks.instanceMatrix.needsUpdate = true; leaves.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere(); leaves.computeBoundingSphere();
    scene.add(trunks, leaves);
  }

  // —— 岩石 ——
  {
    const rnd = mulberry32(77123);
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.02, flatShading: true, envMapIntensity: 0.4 });
    const items = [];
    const palette = [0x8f5560, 0xa46760, 0x72455f, 0xba796a, 0x67425c];
    let guard = 0;
    while (items.length < 74 && guard++ < 500) {
      const s = rnd() * track.length;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (WALL_LAT + 4.2 + rnd() * 62);
      const f = track.frameAt(s, {});
      const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
      const d = Math.sqrt(nearestDistSq(x, z));
      if (d < WALL_LAT + 4.0) continue;
      const big = rnd() > 0.86 ? 1.8 : 1;
      const sx = (0.45 + rnd() * 1.6) * big, sy = (0.4 + rnd() * 1.25) * big, sz = (0.45 + rnd() * 1.45) * big;
      const y = terrainHeightFromDist(x, z, d) + sy * 0.42;
      items.push({ x, y, z, sx, sy, sz, color: palette[Math.floor(rnd() * palette.length)], rot: rnd() * Math.PI * 2 });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rot * 0.13, it.rot, it.rot * 0.08);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  // —— 低矮灌木 ——
  {
    const rnd = mulberry32(32007);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0, flatShading: true, envMapIntensity: 0.3 });
    const items = [];
    const palette = [0x1c5a56, 0x267166, 0x3c6c5c, 0x5a7650, 0x2c5e66];
    let guard = 0;
    while (items.length < 130 && guard++ < 800) {
      const s = rnd() * track.length;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (WALL_LAT + 1.4 + Math.pow(rnd(), 1.4) * 24);
      const f = track.frameAt(s, {});
      const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
      const d = Math.sqrt(nearestDistSq(x, z));
      if (d < WALL_LAT + 1.25) continue;
      const sx = 0.45 + rnd() * 0.95, sy = 0.3 + rnd() * 0.55, sz = 0.45 + rnd() * 0.9;
      const y = terrainHeightFromDist(x, z, d) + sy * 0.45;
      items.push({ x, y, z, sx, sy, sz, color: palette[Math.floor(rnd() * palette.length)], rot: rnd() * Math.PI * 2 });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  // —— NIGHTFALL 远景：城市天际线 + 针叶林剪影（近景棕榈保留作海岸高光） ——
  const city = createCitySkyline(scene);
  const forest = createConiferForest(scene, track, terrainHeightAt);
  const extras = createWorldExtras(scene, track, terrainHeightAt);

  // -------------------------------------------------------------------------
  // ENVIRONMENT PRESET ENGINE · interpolate light/fog/road/UI-facing state
  // -------------------------------------------------------------------------
  const VECTOR_KEYS = new Set(['sunDir', 'fillDir']);
  const NON_BLEND_KEYS = new Set(['roadMode', 'environmentKey', 'terrainKey', 'mountainFog']);
  function makeRuntime(id) {
    const p = SCENE_PRESETS[id] || SCENE_PRESETS[DEFAULT_SCENE];
    const r = {};
    for (const [k, v] of Object.entries(p.theme)) {
      if (VECTOR_KEYS.has(k)) r[k] = new THREE.Vector3(v[0], v[1], v[2]).normalize();
      else if (typeof v === 'string' && v.startsWith('#')) r[k] = new THREE.Color(v);
      else r[k] = v;
    }
    return r;
  }
  function cloneRuntime(src) {
    const r = {};
    for (const [k, v] of Object.entries(src)) r[k] = (v && v.clone) ? v.clone() : v;
    return r;
  }
  function blendRuntime(a, b, t) {
    for (const k of Object.keys(b)) {
      if (NON_BLEND_KEYS.has(k)) { runtime[k] = t >= .5 ? b[k] : a[k]; continue; }
      if (b[k] && b[k].isColor) runtime[k].lerpColors(a[k], b[k], t);
      else if (b[k] && b[k].isVector3) runtime[k].lerpVectors(a[k], b[k], t);
      else if (typeof b[k] === 'number') runtime[k] = lerp(a[k], b[k], t);
    }
  }
  function applyTerrainPalette(id) {
    const pal = PALETTES[id] || PALETTES.dusk;
    const cLow = new THREE.Color(pal[0]), cMid = new THREE.Color(pal[1]), cHigh = new THREE.Color(pal[2]), cWarm = new THREE.Color(pal[3]);
    const c = new THREE.Color(), arr = terrainGeo.attributes.color.array;
    for (let i = 0; i < terrainCount; i++) {
      const hn = terrainShade[i * 2], n = terrainShade[i * 2 + 1];
      c.copy(cLow).lerp(cMid, smoothstep(0, .24, hn + (n - .5) * .1));
      c.lerp(cHigh, smoothstep(.18, .62, hn + (n - .5) * .14));
      c.lerp(cWarm, smoothstep(.56, .95, hn) * .55);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    terrainGeo.attributes.color.needsUpdate = true;
    terrainMat.envMapIntensity = id === 'rain' ? .72 : id === 'snow' ? .38 : id === 'dusk' ? .4 : .42;
    terrainMat.flatShading = id === 'dusk';
    terrainMat.needsUpdate = true;
  }
  function applyStaticTheme(id) {
    const p = SCENE_PRESETS[id];
    const classic = id === 'dusk';
    scene.environment = environmentTargets[p.theme.environmentKey] || environmentTargets.dusk;
    applyTerrainPalette(id);
    const snow = p.theme.roadMode === 'snow';
    asphaltMat.map = snow ? snowRoad.map : asphaltTex;
    // 主干暮色海岸为干燥沥青；分支雨夜都市启用微湿积水粗糙度贴图
    asphaltMat.roughnessMap = snow ? snowRoad.roughness : classic ? null : wetRough;
    asphaltMat.needsUpdate = true;
    shoulderMat.color.set(snow ? '#aebdc9' : classic ? '#2d2434' : id === 'rain' ? '#131a28' : id === 'mist' ? '#33433f' : '#1c2625');
    shoulderMat.roughness = snow ? .9 : classic ? .94 : id === 'rain' ? .48 : id === 'mist' ? .66 : .8;
    shoulderMat.envMapIntensity = id === 'rain' ? .95 : .5;
    palmTrunkMat.color.set(classic ? '#5b3740' : '#2a1d21');
    for (const bm of boardMats) {
      const wantToneMapped = !classic;
      if (bm.toneMapped !== wantToneMapped) { bm.toneMapped = wantToneMapped; bm.fog = wantToneMapped; bm.needsUpdate = true; }
    }
    for (const m of mountainRings) {
      m.material.color.set(p.theme.mountainTint);
      const fogOn = p.theme.mountainFog > .5;
      if (m.material.fog !== fogOn) { m.material.fog = fogOn; m.material.needsUpdate = true; }
      m.visible = classic || (id !== 'rain' && id !== 'volcano'); // city/volcano own the horizon
    }
    neonDistrict.group.visible = !classic && p.theme.neonOpacity > .005;
    extras.city.blocks.visible = id === 'rain';
    extras.city.streetGroup.visible = id === 'rain';
    extras.city.zebraGroup.visible = id === 'rain';
    city.buildings.visible = !classic && id !== 'volcano';
    forest.visible = !classic;
  }

  const PALETTES = {
    dusk: ['#221c3a', '#673b50', '#b56b61', '#d48b6d'],
    mist: ['#283d3c', '#405957', '#768d79', '#b9ad7e'],
    rain: ['#050b14', '#0b1727', '#172337', '#302b45'],
    snow: ['#657789', '#9cadbc', '#d4dee6', '#eef5fb'],
    volcano: ['#221a1c', '#42312e', '#775b46', '#b68d62'],
  };
  const runtimeFrom = makeRuntime(DEFAULT_SCENE);
  const runtimeTo = makeRuntime(DEFAULT_SCENE);
  const runtime = cloneRuntime(runtimeTo);
  let targetScene = DEFAULT_SCENE;
  let appliedScene = DEFAULT_SCENE;
  let themeMix = 1;
  const THEME_TRANSITION_SECONDS = 1.25;
  const currentSunDir = SUN_LIGHT_DIR.clone();
  const currentFillDir = FILL_LIGHT_DIR.clone();

  function applyRuntimeTheme(r, targetId) {
    const u = sky.uniforms;
    u.uTopColor.value.copy(r.skyTop); u.uMidColor.value.copy(r.skyMid); u.uRoseColor.value.copy(r.skyRose);
    u.uHorizonColor.value.copy(r.skyHorizon); u.uGroundColor.value.copy(r.skyGround); u.uGlowColor.value.copy(r.skyGlow);
    u.uSunCore.value.copy(r.skySun); u.uSunDir.value.copy(r.sunDir).normalize();
    u.uCloudLit.value.copy(r.cloudLit); u.uCloudShade.value.copy(r.cloudShade);
    u.uCloudAmount.value = r.cloudAmount; u.uSunVisibility.value = r.sunVisibility;
    u.uClassicSky.value = r.classicSky ?? 0;
    sky.stars.opacity = r.starOpacity;
    hemi.color.copy(r.hemiSky); hemi.groundColor.copy(r.hemiGround); hemi.intensity = r.hemiIntensity;
    sunLight.color.copy(r.sunColor); sunLight.intensity = r.sunIntensity;
    fillLight.color.copy(r.fillColor); fillLight.intensity = r.fillIntensity;
    currentSunDir.copy(r.sunDir).normalize(); currentFillDir.copy(r.fillDir).normalize();
    scene.fog.color.copy(r.fogColor); scene.fog.near = r.fogNear; scene.fog.far = r.fogFar;
    scene.environmentIntensity = r.environmentIntensity;
    asphaltMat.roughness = r.roadRoughness; asphaltMat.metalness = r.roadMetalness;
    asphaltMat.clearcoat = r.roadClearcoat; asphaltMat.clearcoatRoughness = r.roadClearcoatRoughness;
    asphaltMat.envMapIntensity = r.roadEnvMapIntensity; asphaltMat.color.copy(r.roadColor);
    guardBodyMat.color.copy(r.guardTint); guardRailMat.color.copy(r.guardTint);
    kerbMat.color.copy(r.kerbTint);
    palmLeafMat.color.copy(r.vegetationTint);
    palmTrunkMat.color.set(targetId === 'dusk' ? '#5b3740' : '#2a1d21').multiply(r.vegetationTint);
    if (targetId === 'mist') forest.material.color.set('#d7e5df'); else forest.material.color.copy(r.vegetationTint);
    city.material.emissiveIntensity = r.cityEmission; city.material.color.copy(r.cityColor); city.material.emissive.copy(r.cityEmissiveColor);
    for (const m of mountainRings) m.material.color.copy(r.mountainTint);
    for (const bm of boardMats) { bm.color.copy(r.billboardTint).multiplyScalar(r.billboardBrightness); }
    for (const nm of neonDistrict.mats) nm.opacity = r.neonOpacity * .92;
    extras.city.cityMat.emissiveIntensity = targetId === 'rain' ? 1.35 : 0;
    void targetId;
  }

  function setTheme(id, { instant = false } = {}) {
    if (!SCENE_PRESETS[id]) return false;
    if (id === targetScene && themeMix >= 1 && !instant) return true;
    const snap = cloneRuntime(runtime);
    Object.assign(runtimeFrom, snap); // runtimeFrom has the same keys as a fresh theme runtime
    const next = makeRuntime(id);
    Object.assign(runtimeTo, next);
    // initialize newly introduced Color/Vector fields if any
    for (const [k, v] of Object.entries(next)) if (runtimeFrom[k] === undefined) runtimeFrom[k] = (v && v.clone) ? v.clone() : v;
    targetScene = id;
    themeMix = instant ? 1 : 0;
    if (instant) {
      for (const [k, v] of Object.entries(next)) runtime[k] = (v && v.clone) ? v.clone() : v;
      appliedScene = id;
      applyStaticTheme(id);
    }
    applyRuntimeTheme(runtime, id);
    return true;
  }

  function updateTheme(dt) {
    if (themeMix >= 1) return;
    themeMix = Math.min(1, themeMix + Math.max(0, dt) / THEME_TRANSITION_SECONDS);
    const t = themeMix * themeMix * (3 - 2 * themeMix);
    blendRuntime(runtimeFrom, runtimeTo, t);
    applyRuntimeTheme(runtime, targetScene);
    if (themeMix >= .5 && appliedScene !== targetScene) {
      appliedScene = targetScene;
      applyStaticTheme(appliedScene);
    }
  }

  // initialize the default NIGHTFALL look
  applyStaticTheme(DEFAULT_SCENE);
  applyRuntimeTheme(runtime, DEFAULT_SCENE);

  // —— 每帧更新：天空跟随相机，太阳光跟随焦点保证阴影清晰 ——
  function update(camera, focus, time, dt = 0) {
    updateTheme(dt);
    sky.group.position.copy(camera.position);
    sky.uniforms.uTime.value = time;
    sunLight.position.copy(focus).addScaledVector(currentSunDir, 190);
    sunLight.target.position.copy(focus);
    sunLight.target.updateMatrixWorld();
    fillLight.position.copy(focus).addScaledVector(currentFillDir, 120);
    fillLight.target.position.copy(focus);
    fillLight.target.updateMatrixWorld();
  }

  return {
    update,
    setStartLights,
    terrainHeightAt,
    sunLight,
    hemi,
    fillLight,
    palmCount,
    setTheme,
    getWeatherState: () => runtime,
    getCurrentExposure: () => runtime.exposure,
    getTargetScene: () => targetScene,
    get isTransitioning() { return themeMix < 1; },
  };
}
