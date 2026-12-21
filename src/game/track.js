import * as THREE from 'three';

/**
 * 赤霞湾环道 · Costa Rosa Circuit
 * 一条约 1.03 km 的封闭赛道：西侧长直道 → 北侧高速弯 → 东侧下坡段 → 内陆 S 弯回环。
 * 所有路面、护栏、AI 行驶和圈数判定都从同一条 Catmull-Rom 中心线推导。
 */
export const TRACK_POINTS = [
  [-118, 112], [-120, 55], [-120, -10], [-118, -72], [-96, -108], [-55, -124],
  [-8, -112], [32, -88], [72, -92], [108, -120], [148, -112], [170, -68],
  [170, -15], [160, 22], [128, 45], [86, 38], [52, 52], [46, 84],
  [65, 112], [45, 136], [-5, 142], [-55, 140], [-98, 130],
];

export const TRACK_NAME = '赤霞湾环道';
export const TRACK_NAME_EN = 'COSTA ROSA CIRCUIT';

export function mod(n, m) {
  return ((n % m) + m) % m;
}

export class Track {
  constructor(samples = 2048) {
    this.M = samples;
    this.curve = new THREE.CatmullRomCurve3(
      TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal',
    );
    this.length = this.curve.getLength();
    this.ds = this.length / this.M;

    this.x = new Float32Array(this.M);
    this.z = new Float32Array(this.M);
    this.tx = new Float32Array(this.M);
    this.tz = new Float32Array(this.M);
    this.rx = new Float32Array(this.M);
    this.rz = new Float32Array(this.M);
    this.curv = new Float32Array(this.M);
    this.curvRaw = new Float32Array(this.M);
    this.minX = Infinity; this.maxX = -Infinity;
    this.minZ = Infinity; this.maxZ = -Infinity;

    const point = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    for (let i = 0; i < this.M; i++) {
      const t = i / this.M;
      this.curve.getPointAt(t, point);
      this.curve.getTangentAt(t, tangent);
      tangent.y = 0;
      tangent.normalize();
      this.x[i] = point.x;
      this.z[i] = point.z;
      this.tx[i] = tangent.x;
      this.tz[i] = tangent.z;
      // 面向切线方向时的右手侧
      this.rx[i] = -tangent.z;
      this.rz[i] = tangent.x;
      this.minX = Math.min(this.minX, point.x);
      this.maxX = Math.max(this.maxX, point.x);
      this.minZ = Math.min(this.minZ, point.z);
      this.maxZ = Math.max(this.maxZ, point.z);
    }

    // 把参数原点向前平移 80m，让起跑线、发车格与龙门架落在西侧长直道上，
    // 车手发车时正对北方落日，而不是从最后一个弯道里起步。
    const shift = Math.round(80 / this.ds) % this.M;
    const rotate = (src) => {
      const out = new Float32Array(this.M);
      for (let i = 0; i < this.M; i++) out[i] = src[(i + shift) % this.M];
      return out;
    };
    this.x = rotate(this.x); this.z = rotate(this.z);
    this.tx = rotate(this.tx); this.tz = rotate(this.tz);
    this.rx = rotate(this.rx); this.rz = rotate(this.rz);

    // 有符号曲率：右转为正
    for (let i = 0; i < this.M; i++) {
      const j = (i + 1) % this.M;
      const cross = this.tx[i] * this.tz[j] - this.tz[i] * this.tx[j];
      const dot = this.tx[i] * this.tx[j] + this.tz[i] * this.tz[j];
      this.curvRaw[i] = Math.atan2(cross, dot) / this.ds;
    }
    // 高斯平滑，避免数值噪声干扰 AI 的入弯速度判断
    const sigma = 4.2;
    const radius = 13;
    const kernel = [];
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      kernel.push(w);
      sum += w;
    }
    for (let i = 0; i < this.M; i++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        acc += this.curvRaw[mod(i + k, this.M)] * kernel[k + radius];
      }
      this.curv[i] = acc / sum;
    }
  }

  /** 取 s 处的中心线帧，结果写入 out（可为普通对象）。s 自动环绕。 */
  frameAt(s, out = {}) {
    const M = this.M;
    let f = mod(s, this.length) / this.ds;
    let i = Math.floor(f);
    const a = f - i;
    i %= M;
    const j = (i + 1) % M;
    out.x = this.x[i] + (this.x[j] - this.x[i]) * a;
    out.z = this.z[i] + (this.z[j] - this.z[i]) * a;
    out.tx = this.tx[i] + (this.tx[j] - this.tx[i]) * a;
    out.tz = this.tz[i] + (this.tz[j] - this.tz[i]) * a;
    const len = Math.hypot(out.tx, out.tz) || 1;
    out.tx /= len; out.tz /= len;
    out.rx = -out.tz;
    out.rz = out.tx;
    out.index = i;
    out.curvature = this.curv[i] + (this.curv[j] - this.curv[i]) * a;
    return out;
  }

  /** 位置 (x,z) 投影到中心线；hint 为上一帧索引，可大幅缩小搜索范围。 */
  nearest(x, z, hint = -1) {
    const M = this.M;
    let best = -1;
    let bestD = Infinity;
    if (hint >= 0) {
      for (let k = -30; k <= 30; k++) {
        const i = mod(hint + k, M);
        const dx = x - this.x[i];
        const dz = z - this.z[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    // 偏离过远或没有 hint 时全局搜索
    if (best < 0 || bestD > 3600) {
      for (let i = 0; i < M; i += 2) {
        const dx = x - this.x[i];
        const dz = z - this.z[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      for (let k = -2; k <= 2; k++) {
        const i = mod(best + k, M);
        const dx = x - this.x[i];
        const dz = z - this.z[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    const i = best;
    const dx = x - this.x[i];
    const dz = z - this.z[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    const lateral = dx * this.rx[i] + dz * this.rz[i];
    return {
      index: i,
      s: mod(i * this.ds + along, this.length),
      lateral,
      distance: Math.sqrt(bestD),
    };
  }

  /** 写入带横向偏移的世界坐标。 */
  pointAt(s, lateral = 0, target = new THREE.Vector3()) {
    const f = this.frameAt(s, _frame);
    target.set(f.x + f.rx * lateral, 0, f.z + f.rz * lateral);
    return target;
  }

  /** s 处的朝向角（车辆 rotation.y，前进方向为本地 +Z）。 */
  yawAt(s) {
    const f = this.frameAt(s, _frame);
    return Math.atan2(f.tx, f.tz);
  }
}

const _frame = {};

export { _frame as trackFrame };
