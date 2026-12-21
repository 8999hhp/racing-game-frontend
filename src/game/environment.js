import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, KERB_WIDTH, WALL_LAT } from './config.js';
import * as TX from './textures.js';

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
        col += uGlowColor * (glowWide * 0.42 + glowMid * 0.5 + glowTight * 0.86);
        float haze = pow(max(1.0 - abs(h) * 6.0, 0.0), 3.0);
        col += uGlowColor * haze * pow(sunDot, 3.0) * 0.33;

        // 高空薄云：被夕阳染成玫红与金色
        float az = atan(d.x, d.z) + uTime * 0.0022;
        float c1 = fbm(vec2(az * 4.6 + h * 17.0, h * 42.0 - 3.0));
        float c2 = fbm(vec2(az * 11.0 - h * 24.0, h * 86.0 + 8.0));
        float mask = smoothstep(0.018, 0.085, h) * (1.0 - smoothstep(0.2, 0.46, h));
        float cloud = smoothstep(0.5, 0.78, c1 * 0.76 + c2 * 0.32) * mask;
        vec3 cloudCol = mix(uRoseColor, uGlowColor, smoothstep(0.0, 0.2, h) * 0.8);
        cloudCol = mix(cloudCol, uMidColor, smoothstep(0.09, 0.4, h));
        cloudCol += uGlowColor * pow(sunDot, 4.0) * 0.8;
        col = mix(col, cloudCol, cloud * 0.5);

        // 太阳圆盘（带柔和临边）
        float ang = acos(clamp(dot(d, sunDir), -1.0, 1.0));
        float disc = 1.0 - smoothstep(0.041, 0.046, ang);
        vec3 sunCol = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.72, 0.32), 1.0 - smoothstep(0.0, 0.055, ang));
        col = mix(col, sunCol * 1.5, disc);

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
  return { group: skyGroup, uniforms };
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
// 主入口
// ---------------------------------------------------------------------------
export function createEnvironment(scene, track, renderer) {
  const fogColor = new THREE.Color('#d07892');
  scene.fog = new THREE.Fog(fogColor, 190, 1320);

  // —— 环境反射 ——
  const envSource = TX.createEnvironmentTexture();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(envSource);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.78;
  envSource.dispose();
  pmrem.dispose();

  // —— 天空与远山 ——
  const sky = createSky(scene);
  scene.add(createMountainRing({
    radius: 1280, basePeak: 58, amplitude: 190, seed: 2.13, colors: ['#442b68', '#b55d92'], sunCap: 92,
  }));
  scene.add(createMountainRing({
    radius: 1000, basePeak: 34, amplitude: 132, seed: 5.77, colors: ['#2a1c50', '#77437f'], sunCap: 60,
  }));
  scene.add(createMountainRing({
    radius: 780, basePeak: 18, amplitude: 76, seed: 9.41, colors: ['#161230', '#3d2b5f'], sunCap: 38, bottomY: -35,
  }));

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
  {
    const size = 2100, seg = 168;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const count = pos.count;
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
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex, color: 0xffffff, roughness: 0.78, metalness: 0.08, envMapIntensity: 0.65,
  });
  const road = new THREE.Mesh(makeRibbon(track, -ROAD_HALF, ROAD_HALF, 0, { uScale: 2.2, vScale: 1 / 7.5 }), asphaltMat);
  road.receiveShadow = true;
  roadGroup.add(road);

  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x2d2434, roughness: 0.94, metalness: 0.02 });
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
  {
    const N = Math.round(track.length / 3.2);
    const segLen = track.length / N;
    const bodyGeo = new THREE.BoxGeometry(0.34, 0.94, segLen - 0.055);
    const railGeo = new THREE.BoxGeometry(0.42, 0.08, segLen - 0.03);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.12, envMapIntensity: 0.5 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xc7cce0, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.25 });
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
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(W, H),
        new THREE.MeshBasicMaterial({ map: boardTexCache[spot.tex], toneMapped: false, fog: false }),
      );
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

  // —— 棕榈树 ——
  const palmCount = [];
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
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, placements.length);
    const leaves = new THREE.InstancedMesh(leaf, leafMat, placements.length);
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

  // —— 每帧更新：天空跟随相机，太阳光跟随焦点保证阴影清晰 ——
  function update(camera, focus, time) {
    sky.group.position.copy(camera.position);
    sky.uniforms.uTime.value = time;
    sunLight.position.copy(focus).addScaledVector(SUN_LIGHT_DIR, 190);
    sunLight.target.position.copy(focus);
    sunLight.target.updateMatrixWorld();
    fillLight.position.copy(focus).addScaledVector(FILL_LIGHT_DIR, 120);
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
  };
}
