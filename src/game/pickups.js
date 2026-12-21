import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from './config.js';
import { createGlowTexture, makeCanvasTexture } from './textures.js';

/**
 * 赛道拾取物：金币（增加持久化金币资产）与 N₂O 氮气补给罐（增加氮气）。
 * 金币使用单个 InstancedMesh 批量绘制；氮气罐每圈少量实例。
 * 每圈经过起跑线时全部重新出现，未满氮气时才能拾取氮气罐，避免浪费。
 */
export const COIN_VALUE = 1;
export const NITRO_GAIN = 0.3;
export const NITRO_MAX = 1.3;
const COIN_PICK_RADIUS = 1.72;
const NITRO_PICK_RADIUS = 2.0;
const COIN_COLLECT_TIME = 0.34;
const NITRO_COLLECT_TIME = 0.38;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _frame = {};

/** 沿弯心方向偏移的赛车线，让金币列自然引导玩家走得更快。 */
function insideLine(track, s, amount) {
  const f = track.frameAt(s, _frame);
  return Math.tanh(f.curvature * 46) * amount;
}

const COIN_TRAILS = [
  // 起跑直道：轻微左右摆动的金币弧线
  { from: 26, to: 86, step: 6, lat: (s) => Math.sin((s - 26) / 17) * 1.15 },
  // 一号弯入口：沿弯心奖励正确走线
  { from: 138, to: 213.6, step: 6.3, lat: (s, tr) => insideLine(tr, s, 2.1) * 0.9 },
  // 北侧流畅弯
  { from: 286, to: 346, step: 6, lat: (s, tr) => insideLine(tr, s, 2.35) },
  // 东侧高速段
  { from: 470, to: 518.3, step: 6.9, lat: (s, tr) => insideLine(tr, s, 2.0) - 0.25 },
  // 内陆连续弯入口
  { from: 606, to: 660, step: 6, lat: (s, tr) => insideLine(tr, s, 1.9) * 0.85 },
  // 回程直道：放松的摆动金币
  { from: 896, to: 956.3, step: 6.7, lat: (s) => Math.sin((s - 896) / 16) * 1.2 },
];

const NITRO_SPOTS = [
  { s: 110, lat: () => -0.3 },
  { s: 246, lat: (tr, s) => insideLine(tr, s, 2.0) * 0.55 },
  { s: 404, lat: (tr, s) => insideLine(tr, s, 2.1) * 0.75 },
  { s: 548, lat: () => 0.5 },
  { s: 716, lat: (tr, s) => insideLine(tr, s, 1.6) * 0.6 },
  { s: 884, lat: () => -0.4 },
];

function createCoinTextureLabels() {
  return makeCanvasTexture(256, 112, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const r = 22;
    ctx.beginPath();
    ctx.moveTo(8 + r, 18);
    ctx.lineTo(w - 8 - r, 18);
    ctx.quadraticCurveTo(w - 8, 18, w - 8, 18 + r);
    ctx.lineTo(w - 8, h - 18 - r);
    ctx.quadraticCurveTo(w - 8, h - 18, w - 8 - r, h - 18);
    ctx.lineTo(8 + r, h - 18);
    ctx.quadraticCurveTo(8, h - 18, 8, h - 18 - r);
    ctx.lineTo(8, 18 + r);
    ctx.quadraticCurveTo(8, 18, 8 + r, 18);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, 18, w, h - 18);
    bg.addColorStop(0, 'rgba(5,21,34,0.94)');
    bg.addColorStop(1, 'rgba(7,42,58,0.94)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#42ecff';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.font = 'italic 900 58px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#33f1ff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#c5fbff';
    ctx.fillText('N₂O', w / 2 + 2, h / 2 + 5);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d7ff3f';
    ctx.beginPath();
    ctx.arc(34, h / 2 + 2, 6, 0, Math.PI * 2);
    ctx.arc(w - 34, h / 2 + 2, 6, 0, Math.PI * 2);
    ctx.fill();
  }, true);
}

export class PickupManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'pickups';
    scene.add(this.group);
    this.visible = false;
    this.coins = [];
    this.nitros = [];
    this.coinMesh = null;
    this._dummy = new THREE.Object3D();
    this._buildLayout();
    this._buildCoinMesh();
    this._buildNitros();
    this.reset();
    this.setVisible(false);
  }

  _buildLayout() {
    let coinId = 0;
    COIN_TRAILS.forEach((trail, trailId) => {
      let i = 0;
      for (let s = trail.from; s <= trail.to + 0.001; s += trail.step, i++) {
        const lateral = clamp(trail.lat(s, this.track), -(ROAD_HALF - 1.45), ROAD_HALF - 1.45);
        const f = this.track.frameAt(s, _frame);
        this.coins.push({
          id: coinId++, trailId, s, lateral,
          x: f.x + f.rx * lateral, z: f.z + f.rz * lateral,
          baseY: 0.92, phase: i * 0.52 + trailId * 1.31, wave: trailId % 2 === 0 ? 1 : -1,
          active: true, collecting: false, collectT: 0,
        });
      }
    });
    NITRO_SPOTS.forEach((spot, i) => {
      const lateral = clamp(spot.lat(this.track, spot.s), -(ROAD_HALF - 1.8), ROAD_HALF - 1.8);
      const f = this.track.frameAt(spot.s, _frame);
      this.nitros.push({
        id: i, s: spot.s, lateral,
        x: f.x + f.rx * lateral, z: f.z + f.rz * lateral,
        baseY: 1.04, phase: i * 1.27, active: true, collecting: false, collectT: 0, root: null, bodyGroup: null,
      });
    });
  }

  _buildCoinMesh() {
    const disc = new THREE.CylinderGeometry(0.52, 0.52, 0.115, 30, 1, false);
    disc.rotateX(Math.PI / 2);
    const ring = new THREE.TorusGeometry(0.39, 0.045, 8, 26);
    const ringFront = ring.clone();
    ringFront.translate(0, 0, 0.066);
    const ringBack = ring.clone();
    ringBack.translate(0, 0, -0.066);
    const core = new THREE.CylinderGeometry(0.265, 0.265, 0.15, 22, 1, false);
    core.rotateX(Math.PI / 2);
    const geometry = mergeGeometries([disc, ringFront, ringBack, core], false);
    geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffcf3a, metalness: 0.72, roughness: 0.21,
      emissive: 0xffad1c, emissiveIntensity: 1.12, envMapIntensity: 1.35,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, this.coins.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.name = 'coins';
    this.coinMesh = mesh;
    this.group.add(mesh);
    // 每枚金币额外叠加一个柔和的加法混合光晕（单个 Points 批次，几乎零开销）
    this._coinHaloPos = new Float32Array(this.coins.length * 3);
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(this._coinHaloPos, 3));
    const haloMat = new THREE.PointsMaterial({
      map: createGlowTexture(), color: 0xffc247, size: 1.7, sizeAttenuation: true,
      transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, fog: false,
    });
    this.coinHalo = new THREE.Points(haloGeo, haloMat);
    this.coinHalo.frustumCulled = false;
    this.coinHalo.renderOrder = 3;
    this.group.add(this.coinHalo);
  }

  _buildNitros() {
    const cyan = new THREE.MeshPhysicalMaterial({
      color: 0x19d9ff, metalness: 0.48, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08,
      emissive: 0x0a9fd8, emissiveIntensity: 0.75, envMapIntensity: 1.35,
    });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x081a2b, metalness: 0.75, roughness: 0.32 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xe1ecf4, metalness: 0.9, roughness: 0.24, envMapIntensity: 1.2 });
    const bright = new THREE.MeshBasicMaterial({ color: 0x9ff8ff, toneMapped: false, fog: false });
    const capsuleGeo = new THREE.CapsuleGeometry(0.33, 0.68, 6, 20);
    const bandGeo = new THREE.TorusGeometry(0.335, 0.04, 8, 26);
    bandGeo.rotateX(Math.PI / 2);
    const glowRingGeo = new THREE.TorusGeometry(0.338, 0.018, 8, 30);
    glowRingGeo.rotateX(Math.PI / 2);
    const valveGeo = new THREE.CylinderGeometry(0.13, 0.17, 0.2, 16);
    const haloMat = new THREE.SpriteMaterial({
      map: createGlowTexture(), color: 0x30e9ff, transparent: true, opacity: 0.58,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const labelMat = new THREE.SpriteMaterial({
      map: createCoinTextureLabels(), transparent: true, depthWrite: false, toneMapped: false, fog: false,
    });
    this.nitroShared = { haloMat, labelMat, glowRingGeo };
    for (const n of this.nitros) {
      const root = new THREE.Group();
      const bodyGroup = new THREE.Group();
      const body = new THREE.Mesh(capsuleGeo, cyan);
      bodyGroup.add(body);
      for (const y of [-0.24, 0.24]) {
        const band = new THREE.Mesh(bandGeo, bandMat);
        band.position.y = y;
        bodyGroup.add(band);
        const glowRing = new THREE.Mesh(glowRingGeo, bright);
        glowRing.position.y = y + 0.058;
        bodyGroup.add(glowRing);
      }
      const valve = new THREE.Mesh(valveGeo, steel);
      valve.position.y = 0.7;
      bodyGroup.add(valve);
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.35, 2.35, 1);
      const label = new THREE.Sprite(labelMat);
      label.position.y = 0.98;
      label.scale.set(1.55, 0.68, 1);
      root.add(bodyGroup, halo, label);
      root.position.set(n.x, n.baseY, n.z);
      root.visible = false;
      this.group.add(root);
      n.root = root;
      n.bodyGroup = bodyGroup;
    }
  }

  reset() {
    for (const c of this.coins) { c.active = true; c.collecting = false; c.collectT = 0; }
    for (const n of this.nitros) {
      n.active = true; n.collecting = false; n.collectT = 0;
      if (n.root) { n.root.visible = true; n.root.scale.setScalar(1); n.root.position.set(n.x, n.baseY, n.z); n.bodyGroup.rotation.y = 0; }
    }
    this._updateCoinMatrices(0, 0);
  }

  setVisible(visible) {
    this.visible = visible;
    this.group.visible = visible;
  }

  /**
   * 由物理子步进调用。返回本步拾取到的事件，用于加资产/加氮气与特效。
   * 氮气已满时不会消耗补给罐；金币在消失动画期间不会重复触发。
   */
  tryCollect(player) {
    const events = [];
    const px = player.x, pz = player.z;
    for (const c of this.coins) {
      if (!c.active || c.collecting) continue;
      const dx = px - c.x, dz = pz - c.z;
      if (dx * dx + dz * dz <= COIN_PICK_RADIUS * COIN_PICK_RADIUS) {
        c.collecting = true;
        c.collectT = 0;
        events.push({ type: 'coin', value: COIN_VALUE, x: c.x, y: c.baseY, z: c.z });
      }
    }
    for (const n of this.nitros) {
      if (!n.active || n.collecting) continue;
      if ((player.nitro ?? 0) >= NITRO_MAX - 1e-6) continue;
      const dx = px - n.x, dz = pz - n.z;
      if (dx * dx + dz * dz <= NITRO_PICK_RADIUS * NITRO_PICK_RADIUS) {
        n.collecting = true;
        n.collectT = 0;
        // 允许最多 130% 的短时过充：即使氮气表原本是满的，拾取也能立刻增加可用氮气。
        const gained = Math.min(NITRO_GAIN, NITRO_MAX - player.nitro);
        player.nitro = Math.min(NITRO_MAX, player.nitro + gained);
        events.push({ type: 'nitro', value: gained, x: n.x, y: n.baseY + 0.15, z: n.z });
      }
    }
    return events;
  }

  _updateCoinMatrices(dt, time) {
    const dummy = this._dummy;
    let changed = false;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.active) {
        dummy.position.set(c.x, -20, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.0001);
        this._coinHaloPos[i * 3] = c.x;
        this._coinHaloPos[i * 3 + 1] = -100;
        this._coinHaloPos[i * 3 + 2] = c.z;
      } else {
        changed = true;
        let y = c.baseY + Math.sin(time * 2.35 + c.phase) * 0.13;
        let spin = time * 2.7 + c.phase;
        let scale = 1;
        let tilt = 0.11 * c.wave;
        if (c.collecting) {
          c.collectT += dt;
          const t = Math.min(1, c.collectT / COIN_COLLECT_TIME);
          if (t >= 1) {
            c.active = false; c.collecting = false;
            y = -20; scale = 0.0001;
          } else {
            y += t * 1.15;
            spin += t * 18;
            scale = (1 + Math.sin(t * Math.PI) * 0.45) * (1 - t * 0.92);
            tilt += t * 1.8;
          }
        }
        dummy.position.set(c.x, y, c.z);
        dummy.rotation.set(0.06, spin, tilt);
        dummy.scale.setScalar(scale);
      }
      dummy.updateMatrix();
      this.coinMesh.setMatrixAt(i, dummy.matrix);
      this._coinHaloPos[i * 3] = dummy.position.x;
      this._coinHaloPos[i * 3 + 1] = dummy.position.y;
      this._coinHaloPos[i * 3 + 2] = dummy.position.z;
    }
    if (changed || dt > 0) {
      this.coinMesh.instanceMatrix.needsUpdate = true;
      this.coinHalo.geometry.attributes.position.needsUpdate = true;
    }
  }

  update(dt, time) {
    if (!this.visible) return;
    this._updateCoinMatrices(dt, time);
    for (const n of this.nitros) {
      if (!n.root) continue;
      if (!n.active) { n.root.visible = false; continue; }
      let y = n.baseY + Math.sin(time * 2.05 + n.phase) * 0.13;
      let scale = 1;
      if (n.collecting) {
        n.collectT += dt;
        const t = Math.min(1, n.collectT / NITRO_COLLECT_TIME);
        if (t >= 1) { n.active = false; n.collecting = false; n.root.visible = false; continue; }
        y += t * 0.9;
        scale = (1 + Math.sin(t * Math.PI) * 0.35) * (1 - t * 0.8);
      }
      n.root.visible = true;
      n.root.position.set(n.x, y, n.z);
      n.root.scale.setScalar(scale);
      n.bodyGroup.rotation.y = time * 1.55 + n.phase;
      n.bodyGroup.rotation.z = Math.sin(time * 1.7 + n.phase) * 0.08;
    }
  }
}
