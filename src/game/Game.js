import * as THREE from 'three';
import {
  CAR_MODELS, RIVALS, DIFFICULTIES, TOTAL_LAPS, GRID, CAR_Y, CAR_Y as ROAD_Y,
  WALL_LAT, ROAD_HALF, KERB_WIDTH, STORAGE_KEY,
} from './config.js';
import { Track, mod, trackFrame } from './track.js';
import { createEnvironment } from './environment.js';
import { createCar } from './car.js';
import { Effects } from './effects.js';
import { RaceAudio } from './audio.js';
import { PickupManager } from './pickups.js';
import { CinematicPipeline } from './postfx.js';
import { WeatherSystem } from './weather.js';

const FIXED = 1 / 120;
const SHOWROOM_S = 86;
const SHOWROOM_LATERAL = 0.35;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function dampAngle(cur, target, rate, dt) {
  return cur + wrapAngle(target - cur) * (1 - Math.exp(-rate * dt));
}

export function formatTime(sec) {
  if (sec == null || !Number.isFinite(sec)) return '--:--.---';
  const ms = Math.max(0, Math.round(sec * 1000));
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

export class Game {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.input = { forward: false, backward: false, left: false, right: false, handbrake: false, nitro: false };
    this.audio = new RaceAudio();
    this.selectedCar = 0;
    this.difficulty = 'pro';
    this.state = 'menu';
    this.prevState = 'menu';
    this.visualTime = 0;
    this.raceTime = 0;
    this.accumulator = 0;
    this.lastNow = 0;
    this.lastCountdownNumber = null;
    this.records = this.loadRecords();
    this.wallet = this.loadWallet();
    this.isPortrait = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false,
    });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.6 : 1.9);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x070815, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 8200);
    this.track = new Track();
    this.env = createEnvironment(this.scene, this.track, this.renderer);
    this.effects = new Effects(this.scene);
    this.pickups = new PickupManager(this.scene, this.track);
    this.postfx = new CinematicPipeline(this.renderer, this.scene, this.camera);
    this.weather = new WeatherSystem(this.scene);

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this._f = {};
    this._tmp = new THREE.Vector3();

    // 玩家座驾
    this.player = null;
    this.playerCar = null;
    this.buildPlayerCar(0);

    // AI 对手
    this.ais = RIVALS.map((rival, index) => {
      const model = CAR_MODELS.find((m) => m.id === rival.model);
      const vis = createCar({
        paint: rival.paint, accent: rival.accent, number: rival.number, name: rival.name, variant: rival.model,
      });
      vis.root.visible = false;
      this.scene.add(vis.root);
      return {
        index, rival, model, vis, root: vis.root,
        x: 0, z: 0, prevX: 0, prevZ: 0, yaw: 0,
        rightX: 0, rightZ: 1, velX: 0, velZ: 0,
        s: 0, s0: 0, dist: 0, lateral: 0, lateralVel: 0,
        speed: 0, crossings: 0, finished: false, finishTime: null,
        lapStartTime: null, lapTimes: [], bestLap: null, progress: 0, position: index + 1,
        wheelAngle: 0, roll: 0, pitch: 0, steerVis: 0, braking: false,
      };
    });
    this.finishOrder = 0;
    this.results = null;
    this.enterMenuMode(true);
    this.updateCamera(0, 0, true);
    this.env.update(this.camera, this.focus, this.visualTime);
    this.renderFrame(0);
    this.tick = this.tick.bind(this);
    this.raf = null;
  }

  // -------------------------------------------------------------------------
  // 本地记录
  // -------------------------------------------------------------------------
  loadRecords() {
    const fallback = { bestLap: null, bestRace: null, races: 0, wins: 0, bestCar: null };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      return { ...fallback, ...data };
    } catch { return fallback; }
  }
  saveRecords() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records)); } catch { /* 隐私模式忽略 */ }
  }

  /**
   * 用云端车手档案覆盖本地纪录：个人最快圈速、最佳完赛、场次与夺冠数来自服务器，
   * 换浏览器或设备登录后也能立即恢复；同时按 playerId 隔离不同账号的本地缓存。
   */
  syncRecordsFromPlayer(player) {
    const stats = player?.stats;
    if (!stats || typeof stats !== 'object') return;
    const prev = this.records;
    const samePlayer = Boolean(prev.playerId && player.id && prev.playerId === player.id);
    const msToSec = (ms) => (typeof ms === 'number' && Number.isFinite(ms) ? ms / 1000 : null);
    const updated = {
      playerId: player.id || null,
      bestLap: msToSec(stats.bestLapMs),
      bestRace: msToSec(stats.bestRaceMs),
      races: Number.isInteger(stats.races) ? stats.races : 0,
      wins: Number.isInteger(stats.wins) ? stats.wins : 0,
      bestCar: samePlayer ? prev.bestCar : null,
    };
    if (JSON.stringify(updated) === JSON.stringify(prev)) return;
    this.records = updated;
    this.saveRecords();
    this.cb.onRecordsSynced?.(updated);
  }

  // -------------------------------------------------------------------------
  // 金币资产（本地钱包，跨场次持久化）
  // -------------------------------------------------------------------------
  loadWallet() {
    const fallback = { coins: 0, lifetimeCoins: 0 };
    try {
      const data = JSON.parse(localStorage.getItem('vesper.wallet.v1') || 'null');
      if (!data || typeof data !== 'object') return fallback;
      return {
        coins: Math.max(0, Math.floor(Number(data.coins) || 0)),
        lifetimeCoins: Math.max(0, Math.floor(Number(data.lifetimeCoins ?? data.coins) || 0)),
      };
    } catch { return fallback; }
  }

  saveWallet() {
    try {
      localStorage.setItem('vesper.wallet.v1', JSON.stringify(this.wallet));
    } catch { /* 隐私模式忽略，当前会话内仍会累计 */ }
  }

  /** 用服务端账号数据覆盖本地钱包缓存（登录、同步或冲线结算后调用）。 */
  setWallet(coins, totalCollected = coins) {
    const safeCoins = Math.max(0, Math.floor(Number(coins) || 0));
    const safeTotal = Math.max(safeCoins, Math.floor(Number(totalCollected) || safeCoins));
    this.wallet.coins = safeCoins;
    this.wallet.lifetimeCoins = safeTotal;
    this.saveWallet();
  }

  // -------------------------------------------------------------------------
  // 车辆与场景
  // -------------------------------------------------------------------------
  buildPlayerCar(index) {
    this.selectedCar = index;
    const spec = CAR_MODELS[index];
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
      if (this.playerCar.spot) this.playerCar.root.remove(this.playerCar.spot);
    }
    const car = createCar({ paint: spec.paint, accent: spec.accent, number: spec.number, name: spec.name, variant: spec.id });
    this.scene.add(car.root);
    // 玩家车头灯：真实 SpotLight 在黄昏路面上投下一片暖光
    const spot = new THREE.SpotLight(0xffe7bf, 62, 62, 0.52, 0.7, 1.45);
    spot.position.set(0, 0.82, 2.1);
    const target = new THREE.Object3D();
    target.position.set(0, -0.25, 24);
    car.root.add(spot);
    car.root.add(target);
    spot.target = target;
    car.spot = spot;
    this.playerCar = car;
    this.playerSpec = spec;
    if (this.state === 'menu' && this.ais) this.placeShowroom();
  }

  placeShowroom() {
    const p = this.player || {};
    p.crossings = 0; p.finished = false; p.boosting = false; p.finishedTime = null;
    const s = SHOWROOM_S, lat = SHOWROOM_LATERAL;
    const f = this.track.frameAt(s, this._f);
    this.track.pointAt(s, lat, this._tmp);
    Object.assign(p, {
      s, lateral: lat, yaw: Math.atan2(f.tx, f.tz),
      x: this._tmp.x, z: this._tmp.z, vx: 0, vz: 0, vLong: 0, vLat: 0,
      trackIndex: f.index, prevS: s, steer: 0, throttle: 0, brake: 0,
      nitro: 1, wheelAngle: 0, steerVisual: 0, roll: 0, pitch: 0, shake: 0, collisionCooldown: 0,
      drift: false, handbrake: false, wrongWayTime: 0, braking: false,
      cfg: this.playerSpec, lapTimes: [], lapStartTime: 0, bestLap: null,
      crossings: 0, finished: false, finishTime: null, boosting: false, longAccel: 0,
    });
    this.player = p;
    const car = this.playerCar;
    car.root.position.set(p.x, ROAD_Y, p.z);
    car.root.rotation.y = p.yaw;
    car.body.rotation.set(0, 0, 0);
    for (const w of car.wheels) { w.spin.rotation.x = 0; w.pivot.rotation.y = 0; }
    car.tailMat.emissiveIntensity = 1.85;
    for (const g of car.tailGlows) g.opacity = 0.3;
    for (const flame of car.flames) flame.visible = false;
    (this.ais || []).forEach((ai) => { ai.root.visible = false; });
    this.pickups?.setVisible(false);
    this.focus.set(p.x, 0.3, p.z);
  }

  enterMenuMode(silent = false) {
    this.state = 'menu';
    this.effects.clear();
    this.accumulator = 0;
    this.env.setStartLights(0, false);
    this.placeShowroom();
    if (!silent) {
      this.updateCamera(0, 0, true);
      this.cb.onState?.('menu');
    }
  }

  /** 车库切换座驾：即时更换车漆、号码与性能。 */
  selectCar(index) {
    index = clamp(index, 0, CAR_MODELS.length - 1);
    if (index === this.selectedCar && this.playerCar) return;
    const prev = this.player;
    this.buildPlayerCar(index);
    if (this.state !== 'menu') {
      // 比赛中不允许直接换车，直接重置比赛
      this.startRace({ carIndex: index, difficulty: this.difficulty });
    } else {
      this.placeShowroom();
      this.updateCamera(0, 0, true);
    }
  }

  // -------------------------------------------------------------------------
  // 开赛 / 重开 / 暂停
  // -------------------------------------------------------------------------
  startRace({ carIndex = this.selectedCar, difficulty = this.difficulty } = {}) {
    this.difficulty = difficulty;
    this.audio.init();
    if (carIndex !== this.selectedCar || !this.playerCar) {
      this.buildPlayerCar(carIndex);
    } else if (this.playerCar.root.parent !== this.scene) {
      this.scene.add(this.playerCar.root);
    }
    this.resetRace();
    this.state = 'countdown';
    this.countdownTime = 0;
    this.lastCountdownNumber = 3;
    this.goTimer = 0;
    this.greenLightsOn = false;
    this.accumulator = 0;
    this.raceTime = 0;
    this.results = null;
    this.env.setStartLights(1, false);
    this.updateCamera(0, 0, true);
    this.updatePlayerVisual(0.016);
    this.cb.onState?.('countdown');
    this.cb.onCountdown?.(3, false);
    this.audio.countdownBeep(false);
  }

  restartRace() {
    this.startRace({ carIndex: this.selectedCar, difficulty: this.difficulty });
  }

  resetRace() {
    this.effects.clear();
    this.pickups.reset();
    this.pickups.setVisible(true);
    const L = this.track.length;
    this.raceTime = 0;
    this.accumulator = 0;
    this.finishOrder = 0;
    this.results = null;
    this.lightResetDone = false;

    // —— 玩家 ——
    const p = this.player;
    const gridP = GRID[5];
    const s0 = L - gridP.offset;
    const lat = gridP.lateral;
    const f = this.track.frameAt(s0, this._f);
    this.track.pointAt(s0, lat, this._tmp);
    Object.assign(p, {
      s: s0, prevS: s0, lateral: lat, trackIndex: f.index,
      x: this._tmp.x, z: this._tmp.z, yaw: Math.atan2(f.tx, f.tz),
      vx: 0, vz: 0, vLong: 0, vLat: 0,
      steer: 0, throttle: 0, brake: 0, nitro: 1, boosting: false,
      wheelAngle: 0, rearWheelAngle: 0, steerVisual: 0, roll: 0, pitch: 0, shake: 0,
      collisionCooldown: 0, drift: false, handbrake: false, wrongWayTime: 0, braking: false,
      crossings: 0, finished: false, finishTime: null, lapTimes: [], lapStartTime: 0, bestLap: null,
      longAccel: 0, position: 6, driftToastCooldown: 0,
      coinsThisRace: 0, nitroPickupsThisRace: 0,
    });
    const car = this.playerCar;
    car.root.visible = true;
    car.root.position.set(p.x, ROAD_Y, p.z);
    car.root.rotation.y = p.yaw;
    car.body.rotation.set(0, 0, 0);
    for (const w of car.wheels) { w.spin.rotation.x = 0; w.pivot.rotation.y = 0; }
    for (const flame of car.flames) flame.visible = false;
    car.tailMat.emissiveIntensity = 1.85;
    for (const g of car.tailGlows) g.opacity = 0.3;

    // —— 对手 ——
    const diff = DIFFICULTIES[this.difficulty];
    const baseLanes = [-2.45, 2.45, -1.05, 1.15, -0.1];
    const lineFollow = [0.62, 0.45, 0.78, 0.52, 0.68];
    this.ais.forEach((ai, i) => {
      const grid = GRID[i];
      const s = L - grid.offset;
      const frame = this.track.frameAt(s, {});
      const tr = this.track;
      const px = frame.x + frame.rx * grid.lateral;
      const pz = frame.z + frame.rz * grid.lateral;
      const physics = ai.model.physics;
      const skillNorm = (ai.rival.skill - 0.90) / 0.065; // 0..1
      const paceMul = diff.pace * (0.945 + skillNorm * 0.05);
      ai.s0 = s; ai.s = s; ai.dist = 0;
      ai.x = px; ai.z = pz; ai.prevX = px; ai.prevZ = pz;
      ai.yaw = Math.atan2(frame.tx, frame.tz);
      ai.rightX = frame.rx; ai.rightZ = frame.rz;
      ai.velX = 0; ai.velZ = 0;
      ai.lateral = grid.lateral; ai.laneBias = baseLanes[i]; ai.lineFollow = lineFollow[i];
      ai.targetLateral = grid.lateral; ai.lateralVel = 0;
      ai.speed = 0;
      ai.crossings = 0; ai.finished = false; ai.finishTime = null;
      ai.lapStartTime = null; ai.lapTimes = []; ai.bestLap = null; ai.bestLap = null;
      ai.finishedOrder = null;
      ai.maxSpeed = physics.maxSpeed * paceMul;
      ai.accel = physics.accel * (0.92 + skillNorm * 0.06) * (0.92 + diff.pace * 0.08);
      ai.brakeDecel = 21.5 * (0.9 + diff.cornerGrip * 0.1);
      ai.latAccel = 15.6 * diff.cornerGrip * (0.92 + skillNorm * 0.08);
      ai.prevSpeed = 0;
      ai.brakeDecelVis = 0;
      ai.wheelAngle = 0; ai.roll = 0; ai.pitch = 0; ai.steerVis = 0;
      ai.progress = -grid.offset; ai.position = i + 1;
      ai.baseMaxSpeed = ai.maxSpeed; ai.baseLatAccel = ai.latAccel;
      const root = ai.root;
      root.visible = true;
      root.position.set(px, ROAD_Y, pz);
      root.rotation.y = ai.yaw;
      ai.vis.body.rotation.set(0, 0, 0);
      for (const w of ai.vis.wheels) { w.spin.rotation.x = 0; w.pivot.rotation.y = 0; }
      ai.vis.tailMat.emissiveIntensity = 1.85;
      for (const g of ai.vis.tailGlows) g.opacity = 0.3;
      for (const flame of ai.vis.flames) flame.visible = false;
    });
  }

  pause() {
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.audio.update({ active: false });
    this.cb.onState?.('paused');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = this.prevState;
    this.lastNow = performance.now();
    this.cb.onState?.(this.state);
  }

  togglePause() {
    if (this.state === 'paused') this.resume();
    else this.pause();
  }

  resetPlayerToTrack() {
    if (this.state !== 'racing') return;
    const p = this.player;
    const res = this.track.nearest(p.x, p.z, p.trackIndex);
    const lat = clamp(res.lateral, -5.4, 5.4);
    const f = this.track.frameAt(res.s, this._f);
    const pos = this.track.pointAt(res.s, lat, this._tmp);
    p.x = pos.x; p.z = pos.z; p.yaw = Math.atan2(f.tx, f.tz);
    p.vx = 0; p.vz = 0; p.vLat = 0; p.vLong = 0; p.steer = 0;
    p.trackIndex = f.index; p.s = res.s; p.prevS = res.s; p.lateral = lat;
    p.shake = 0; p.collisionCooldown = 0.5;
    for (const ai of this.ais) {
      if (ai.finished) continue;
      const dx = p.x - ai.x, dz = p.z - ai.z;
      if (dx * dx + dz * dz < 16) {
        // 避免复位后卡在对手车里：对手向前移开一点
        ai.dist += 5;
      }
    }
    this.cb.onToast?.('已复位至赛道');
  }

  // -------------------------------------------------------------------------
  // 主循环
  // -------------------------------------------------------------------------
  start() {
    if (this.raf != null) return;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(now) {
    this.raf = requestAnimationFrame(this.tick);
    const dt = clamp((now - this.lastNow) / 1000, 0, 0.05);
    this.lastNow = now;
    this.visualTime += dt;

    switch (this.state) {
      case 'menu':
        this.player.steer = 0;
        this.updatePlayerVisual(dt);
        this.updateCamera(dt, this.visualTime, false);
        break;
      case 'countdown':
        this.updateCountdown(dt);
        this.updatePlayerVisual(dt);
        this.updateCamera(dt, this.visualTime, false);
        break;
      case 'racing': {
        if (this.greenLightsOn) {
          this.goTimer += dt;
          if (this.goTimer > 1.5) {
            this.env.setStartLights(0, false);
            this.greenLightsOn = false;
          }
        }
        this.accumulator += dt;
        let guard = 0;
        while (this.accumulator >= FIXED && guard < 10 && this.state === 'racing') {
          this.accumulator -= FIXED;
          this.stepPhysics(FIXED);
          guard++;
        }
        if (this.accumulator > FIXED) this.accumulator = 0;
        if (this.state === 'racing') {
          this.updatePlayerVisual(dt);
          this.updateEffects(dt);
          this.updateCamera(dt, this.visualTime, false);
        } else {
          // 刚刚冲线
          this.effects.update(dt);
          this.updateCamera(dt, this.visualTime, false);
        }
        break;
      }
      case 'finished':
        this.resultsTime += dt;
        this.updatePlayerVisual(dt, true);
        this.updateAIVisualsOnly();
        this.effects.update(dt);
        this.updateResultsCamera(dt);
        break;
      case 'paused':
        break;
      default:
        break;
    }

    if (this.state !== 'paused' && this.state !== 'menu') {
      this.pickups.update(dt, this.visualTime);
    }
    this.env.update(this.camera, this.focus, this.visualTime, dt);
    this.weather.update(dt, this.camera, this.env.getWeatherState());
    this.updateAudio(dt);
    this.renderFrame(dt);
    this.cb.onFrame?.(dt, this);
  }

  /** 画面输出入口：景深/动态模糊/Bloom 统一走光学管线，关闭后回退直接渲染。 */
  renderFrame(dt = 0) {
    const p = this.player;
    if (!p || !this.camera) return;
    const speed = Math.hypot(p.vx || 0, p.vz || 0);
    const ratio = speed / Math.max(1, p.cfg?.physics?.maxSpeed || 60);
    const focusDistance = this.camera.position.distanceTo(this.focus);
    this.postfx.render(dt, {
      speedRatio: ratio, boosting: !!p.boosting && this.state === 'racing', state: this.state, focus: focusDistance,
      exposure: this.env.getCurrentExposure(),
    });
  }

  /** 切换环境预设：天空、灯光、雾、路面、远景与天气粒子同步过渡。 */
  setSceneTheme(id, { instant = false } = {}) {
    const changed = this.env.setTheme(id, { instant });
    if (changed && instant) this.weather.snap(this.env.getWeatherState(), this.camera);
    if (changed) {
      // rain coats the clearcoat in a thin water film; snow adds cool pearl diffusion
      for (const car of [this.playerCar, ...this.ais.map((a) => a.vis)]) {
        const m = car?.paintMat;
        if (!m) continue;
        const wet = id === 'rain';
        m.clearcoatRoughness = wet ? Math.min(0.016, m.userData.baseClearcoatRoughness ?? 0.025) : (m.userData.baseClearcoatRoughness ?? 0.03);
        m.roughness = wet ? Math.min(0.15, m.userData.baseRoughness ?? 0.2) : (m.userData.baseRoughness ?? 0.2);
        m.needsUpdate = true;
      }
    }
    return changed;
  }

  updateCountdown(dt) {
    this.countdownTime += dt;
    const t = this.countdownTime;
    const digit = t < 1 ? 3 : t < 2 ? 2 : 1;
    if (digit !== this.lastCountdownNumber && t < 3) {
      this.lastCountdownNumber = digit;
      this.cb.onCountdown?.(digit, false);
      this.audio.countdownBeep(false);
    }
    const redCount = Math.min(5, 1 + Math.floor(t / 0.24));
    if (t < 3) this.env.setStartLights(redCount, false);
    if (t >= 3) {
      this.state = 'racing';
      this.raceTime = 0;
      this.accumulator = 0;
      this.greenLightsOn = true;
      this.goTimer = 0;
      this.env.setStartLights(5, true);
      this.cb.onCountdown?.('GO', true);
      this.audio.countdownBeep(true);
      this.cb.onState?.('racing');
    }
  }

  updateAudio(dt) {
    const p = this.player;
    if (!p) return;
    const active = this.state === 'racing' || this.state === 'countdown';
    let throttle = 0;
    if (this.state === 'countdown') throttle = this.input.forward ? 1 : 0;
    else if (this.state === 'racing') throttle = p.throttle;
    const { rpm, gear } = this.computeRpm(throttle);
    this.rpm = rpm; this.gear = gear;
    const speedRatio = clamp(Math.hypot(p.vx || 0, p.vz || 0) / p.cfg.physics.maxSpeed, 0, 1.15);
    this.audio.update({
      active,
      rpm,
      throttle: this.state === 'countdown' ? throttle * 0.85 : throttle,
      speedRatio,
      drifting: this.state === 'racing' && p.drift,
      boosting: this.state === 'racing' && p.boosting,
    });
  }

  computeRpm(throttle = 0) {
    const p = this.player;
    const ph = p.cfg.physics;
    const kmh = Math.hypot(p.vx || 0, p.vz || 0) * 3.6;
    const top = ph.maxSpeed * 3.6 * 1.12;
    let band = clamp(kmh / top, 0, 0.999) * 6;
    let gear = Math.min(6, Math.floor(band) + 1);
    let within = band - Math.floor(band);
    let rpm = 0.22 + 0.72 * within + throttle * 0.06;
    if (kmh < 4) rpm = 0.16 + throttle * 0.68;
    return { rpm: clamp(rpm, 0.14, 1.08), gear };
  }

  // -------------------------------------------------------------------------
  // 物理：玩家
  // -------------------------------------------------------------------------
  stepPhysics(dt) {
    this.raceTime += dt;
    this.updateAIs(dt);
    if (this.state === 'racing') this.stepPlayer(dt);
    if (this.state === 'racing') this.computeStandings();
  }

  stepPlayer(dt) {
    const p = this.player;
    const ph = p.cfg.physics;
    const input = this.input;

    const throttleTarget = input.forward ? 1 : 0;
    const brakeTarget = input.backward ? 1 : 0;
    p.throttle += (throttleTarget - p.throttle) * Math.min(1, dt * 12);
    p.brake += (brakeTarget - p.brake) * Math.min(1, dt * 14);
    const steerTarget = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steerRate = steerTarget !== 0 ? 7.2 : 10.5;
    p.steer += clamp(steerTarget - p.steer, -steerRate * dt, steerRate * dt);

    let fwdX = Math.sin(p.yaw), fwdZ = Math.cos(p.yaw);
    let rightX = -fwdZ, rightZ = fwdX;
    let vLong = p.vx * fwdX + p.vz * fwdZ;
    let vLat = p.vx * rightX + p.vz * rightZ;
    let speedAbs = Math.hypot(p.vx, p.vz);

    // 手刹漂移 & 氮气
    const handbrake = input.handbrake && speedAbs > 5.5 && vLong > 1.5;
    p.handbrake = handbrake;
    const canBoost = input.nitro && p.nitro > 0.015 && throttleTarget > 0 && vLong > 0.5;
    if (canBoost) {
      p.boosting = true;
      p.nitro = Math.max(0, p.nitro - 0.235 * dt);
      if (p.nitro <= 0.001) p.boosting = false;
    } else {
      p.boosting = false;
    }
    const drifting = Math.abs(vLat) > 2.6 && speedAbs > 8;
    p.drift = handbrake || drifting;
    if (!p.boosting && p.nitro < 1) {
      const recharge = 0.026 + (drifting || handbrake ? 0.072 : 0);
      p.nitro = Math.min(1, p.nitro + recharge * dt);
    }

    // 转向 → 航向变化
    const sp = clamp(Math.abs(vLong) / ph.maxSpeed, 0, 1.15);
    const yawGain = ph.turnRate * (1.74 - 1.08 * Math.sqrt(sp));
    const ramp = Math.min(1, Math.abs(vLong) / 3.2);
    let yawRate = p.steer * yawGain * ramp * Math.sign(vLong || 1);
    if (handbrake) yawRate *= 1.42;
    const prevYaw = p.yaw;
    p.yaw += yawRate * dt;

    // 在新朝向下重新分解速度：车头先转，速度方向滞后 → 自然侧滑
    fwdX = Math.sin(p.yaw); fwdZ = Math.cos(p.yaw);
    rightX = -fwdZ; rightZ = fwdX;
    vLong = p.vx * fwdX + p.vz * fwdZ;
    vLat = p.vx * rightX + p.vz * rightZ;

    const maxAllowed = ph.maxSpeed * (p.boosting ? ph.nitroSpeed : 1);

    // 纵向动力
    if (p.brake > 0.02) {
      if (vLong > 0.25) {
        vLong = Math.max(0, vLong - p.brake * ph.brake * dt);
      } else {
        const revFactor = Math.max(0, 1 - Math.abs(vLong) / ph.reverse);
        vLong -= p.brake * ph.accel * 0.62 * revFactor * dt;
        vLong = Math.max(-ph.reverse, vLong);
      }
    }
    if (p.throttle > 0.02) {
      if (vLong < -0.25) {
        vLong = Math.min(0, vLong + p.throttle * ph.brake * dt);
      } else {
        const ratio = clamp(vLong / maxAllowed, 0, 1);
        let engine = ph.accel * (1 - 0.9 * Math.pow(ratio, 3.0));
        if (p.boosting) engine *= ph.nitroAccel;
        vLong += p.throttle * engine * dt;
      }
    }
    // 风阻、滚阻、手刹拖曳
    const drag = 0.45 + 0.00055 * vLong * Math.abs(vLong) + (handbrake ? 1.2 : 0);
    if (Math.abs(vLong) > 0.0001) {
      const drop = Math.sign(vLong) * Math.min(Math.abs(vLong), drag * dt);
      vLong -= drop;
    }
    // 过弯/漂移时的速度损耗
    if (Math.abs(vLat) > 0.5) {
      vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), Math.abs(vLat) * 0.075 * dt);
    }

    // 横向抓地：手刹时大幅降低侧向摩擦形成漂移
    let grip = ph.gripRate;
    if (handbrake) grip *= 0.185;
    else if (Math.abs(vLat) > 4.2) grip *= 0.82;
    vLat *= Math.exp(-grip * dt);
    if (Math.abs(vLat) < 0.004) vLat = 0;

    p.vx = fwdX * vLong + rightX * vLat;
    p.vz = fwdZ * vLong + rightZ * vLat;
    p.vLong = vLong; p.vLat = vLat;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.longAccel = (vLong - (p._prevVLong ?? vLong)) / dt;
    p._prevVLong = vLong;

    // 车轮滚动
    const rolling = handbrake ? 0 : vLong;
    p.wheelAngle += (rolling / this.playerCar.wheelRadius) * dt;
    p.rearWheelAngle = (p.rearWheelAngle || 0) + (handbrake ? 0 : vLong / this.playerCar.wheelRadius * dt);
    if (!handbrake) p.rearWheelAngle = p.wheelAngle;

    // —— 与护栏的碰撞 ——
    if (p.collisionCooldown > 0) p.collisionCooldown -= dt;
    const res = this.track.nearest(p.x, p.z, p.trackIndex);
    const idx = res.index;
    const trX = this.track.rx[idx], trZ = this.track.rz[idx];
    const limit = WALL_LAT - 0.92;
    if (Math.abs(res.lateral) > limit) {
      const sign = res.lateral > 0 ? 1 : -1;
      const excess = Math.abs(res.lateral) - limit;
      p.x -= trX * sign * excess;
      p.z -= trZ * sign * excess;
      const outSpeed = (p.vx * trX + p.vz * trZ) * sign;
      if (outSpeed > 0) {
        p.vx -= trX * sign * outSpeed * 1.16;
        p.vz -= trZ * sign * outSpeed * 1.16;
        if (p.collisionCooldown <= 0 && outSpeed > 0.15) {
          const impact = clamp(outSpeed / 14, 0.16, 1);
          p.vx *= 0.86; p.vz *= 0.86;
          p.shake = Math.max(p.shake, 0.22 + impact * 0.7);
          p.collisionCooldown = 0.12;
          const cx = p.x + trX * sign * 0.95;
          const cz = p.z + trZ * sign * 0.95;
          this.effects.emitSparks(cx, 0.46 + Math.random() * 0.2, cz, p.vx, p.vz, Math.round(7 + impact * 15), 0.7 + impact * 0.55);
          this.audio.impact(impact);
          this.cb.onImpact?.(impact);
        }
      }
    }
    // 邻车碰撞（圆形近似）
    for (const ai of this.ais) {
      if (ai.finished) continue;
      const dx = p.x - ai.x, dz = p.z - ai.z;
      const d2 = dx * dx + dz * dz;
      const minD = 2.02;
      if (d2 < minD * minD && d2 > 1e-5) {
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        const overlap = minD - d;
        p.x += nx * overlap * 0.72;
        p.z += nz * overlap * 0.72;
        const latDot = nx * ai.rightX + nz * ai.rightZ;
        ai.lateral = clamp(ai.lateral - latDot * overlap * 0.55, -5.7, 5.7);
        ai.speed = Math.max(0, ai.speed - overlap * 1.5);
        const rel = (p.vx - ai.velX) * nx + (p.vz - ai.velZ) * nz;
        if (rel < 0) {
          p.vx -= nx * rel * 0.72;
          p.vz -= nz * rel * 0.72;
          p.vx *= 0.975; p.vz *= 0.975;
          if (p.collisionCooldown <= 0 && rel < -1.6) {
            const impact = clamp(-rel / 15, 0.18, 0.9);
            p.shake = Math.max(p.shake, 0.15 + impact * 0.55);
            p.collisionCooldown = 0.22;
            this.effects.emitSparks((p.x + ai.x) * 0.5, 0.55, (p.z + ai.z) * 0.5, p.vx, p.vz, Math.round(5 + impact * 10), 0.55 + impact * 0.4);
            this.audio.impact(impact * 0.85);
            this.cb.onImpact?.(impact);
          }
        }
      }
    }

    // —— 赛道投影与圈数 ——
    const res2 = this.track.nearest(p.x, p.z, idx);
    const L = this.track.length;
    const prevS = p.s;
    p.prevS = prevS;
    p.trackIndex = res2.index;
    p.s = res2.s;
    p.lateral = res2.lateral;
    if (prevS > L * 0.72 && p.s < L * 0.28) {
      this.playerCrossLine(1);
    } else if (prevS < L * 0.28 && p.s > L * 0.72) {
      this.playerCrossLine(-1);
    }

    // 逆行检测
    const ti = res2.index;
    const dot = p.vx * this.track.tx[ti] + p.vz * this.track.tz[ti];
    if (dot < -2.0) p.wrongWayTime += dt; else p.wrongWayTime = Math.max(0, p.wrongWayTime - dt * 3);

    // —— 赛道拾取物：金币计入资产，氮气罐补充氮气 ——
    this.collectPickups(p);
  }

  collectPickups(p) {
    const events = this.pickups.tryCollect(p);
    if (events.length === 0) return;
    for (const ev of events) {
      if (ev.type === 'coin') {
        p.coinsThisRace = (p.coinsThisRace || 0) + ev.value;
        this.wallet.coins += ev.value;
        this.wallet.lifetimeCoins += ev.value;
        this.saveWallet();
        this.effects.emitSparks(ev.x, ev.y, ev.z, p.vx, p.vz, 6, 0.34);
        this.audio.pickup?.('coin', p.coinsThisRace);
        this.cb.onPickup?.({ type: 'coin', amount: ev.value, walletCoins: this.wallet.coins, raceCoins: p.coinsThisRace });
      } else if (ev.type === 'nitro') {
        p.nitroPickupsThisRace = (p.nitroPickupsThisRace || 0) + 1;
        this.effects.emitNitroBurst(ev.x, ev.y, ev.z, p.vx, p.vz, 18);
        this.audio.pickup?.('nitro', p.nitroPickupsThisRace);
        this.cb.onPickup?.({ type: 'nitro', amount: ev.value, nitro: p.nitro, raceNitro: p.nitroPickupsThisRace });
      }
    }
  }

  playerCrossLine(direction) {
    const p = this.player;
    if (p.finished) return;
    if (direction > 0) {
      p.crossings++;
      const c = p.crossings;
      // 每进入新的一圈，金币与氮气补给重新出现在赛道上
      if (c <= TOTAL_LAPS) this.pickups.reset();
      if (c === 1) {
        p.lapStartTime = this.raceTime;
        this.cb.onLapStart?.(1);
      } else if (c <= TOTAL_LAPS) {
        const lapTime = this.raceTime - p.lapStartTime;
        p.lapTimes.push(lapTime);
        if (p.bestLap == null || lapTime < p.bestLap) p.bestLap = lapTime;
        p.lapStartTime = this.raceTime;
        this.cb.onLapComplete?.(lapTime, c - 1, c);
      } else if (c === TOTAL_LAPS + 1) {
        const lapTime = this.raceTime - p.lapStartTime;
        p.lapTimes.push(lapTime);
        if (p.bestLap == null || lapTime < p.bestLap) p.bestLap = lapTime;
        this.playerFinish();
      }
    } else if (p.crossings > 0) {
      p.crossings--;
      p.lapStartTime = this.raceTime;
    }
  }

  // -------------------------------------------------------------------------
  // AI 车手：沿赛道参数化行驶，根据曲率预瞄刹车、走内线、避让与轻微橡皮筋
  // -------------------------------------------------------------------------
  updateAIs(dt) {
    const L = this.track.length;
    const diff = DIFFICULTIES[this.difficulty];
    const p = this.player;
    const playerProgress = (p.crossings - 1) * L + p.s;
    for (const ai of this.ais) {
      this.stepAI(ai, dt, this.raceTime, playerProgress, diff, true);
    }
  }

  stepAI(ai, dt, raceTime, playerProgress, diff, allowRubber = true) {
    const L = this.track.length;
    const track = this.track;
    const f = track.frameAt(ai.s, {});

    // 1) 走线：直道回各自车道，弯道向弯心靠拢
    const lineOffset = Math.tanh(f.curvature * 46) * 2.65 * ai.lineFollow;
    let laneTarget = ai.laneBias + lineOffset;
    let followSpeedLimit = Infinity;

    // 2) 观察前方车辆：变线超越或跟车
    const obstacles = this.ais;
    for (const other of obstacles) {
      if (other === ai || other.finished) continue;
      let gap = other.s - ai.s;
      if (gap > L / 2) gap -= L; else if (gap < -L / 2) gap += L;
      const otherLat = other.lateral;
      if (gap > 0.3 && gap < 11.5) {
        const myPathLat = laneTarget;
        const diffLat = otherLat - myPathLat;
        if (Math.abs(diffLat) < 2.5 || Math.abs(otherLat - ai.lateral) < 2.15) {
          const passDir = otherLat >= myPathLat ? -1 : 1;
          laneTarget += passDir * 2.55;
          if (gap < 5.2 && Math.abs(otherLat - ai.lateral) < 1.95) {
            followSpeedLimit = Math.min(followSpeedLimit, other.speed * 0.985 + Math.max(0, gap - 2.2) * 0.9);
          }
        }
      } else if (gap < -0.5 && gap > -6.5) {
        if (Math.abs(otherLat - ai.lateral) < 2.3) {
          laneTarget += (otherLat >= laneTarget ? -1 : 1) * 1.25;
        }
      }
    }
    // 玩家作为动态障碍
    if (!ai.finished && playerProgress != null) {
      let gap = this.player.s - ai.s;
      if (gap > L / 2) gap -= L; else if (gap < -L / 2) gap += L;
      if (Math.abs(gap) < 12) {
        const otherLat = this.player.lateral;
        const pSpeed = Math.max(0, this.player.vLong || 0);
        if (gap > 0.3 && gap < 11.5 && (Math.abs(otherLat - laneTarget) < 2.45 || Math.abs(otherLat - ai.lateral) < 2.1)) {
          const passDir = otherLat >= laneTarget ? -1 : 1;
          laneTarget += passDir * 2.6;
          if (gap < 5.4 && Math.abs(otherLat - ai.lateral) < 1.95) {
            followSpeedLimit = Math.min(followSpeedLimit, pSpeed * 0.985 + Math.max(0, gap - 2.3) * 0.8);
          }
        } else if (gap < -0.5 && gap > -6.5 && Math.abs(otherLat - ai.lateral) < 2.3) {
          laneTarget += (otherLat >= laneTarget ? -1 : 1) * 1.25;
        }
      }
    }
    laneTarget = clamp(laneTarget, -5.45, 5.45);

    // 3) 根据当前与前方曲率计算允许速度（包含刹车距离）
    let allowed = ai.maxSpeed;
    const latAccel = ai.latAccel;
    const brakeDecel = ai.brakeDecel;
    for (let d = 0; d <= 96; d += 4) {
      const fr = track.frameAt(ai.s + d, this._f);
      const R = 1 / Math.max(0.0001, Math.abs(fr.curvature));
      const vCorner = Math.sqrt(latAccel * R);
      const vHere = d === 0 ? vCorner : Math.sqrt(vCorner * vCorner + 2 * brakeDecel * d);
      if (vHere < allowed) allowed = vHere;
    }
    if (!ai.finished && allowRubber && playerProgress != null) {
      const progress = (ai.s0 + ai.dist) - L;
      const gap = playerProgress - progress;
      const rubber = clamp(gap / 140, -1, 1) * diff.rubber;
      allowed *= 1 + rubber;
    }
    if (ai.finished) allowed = Math.min(allowed, 14);
    if (followSpeedLimit < allowed) allowed = Math.max(4, followSpeedLimit);
    const targetSpeed = Math.max(0, allowed);

    // 4) 纵向加速 / 制动
    const prevSpeed = ai.speed;
    if (ai.speed < targetSpeed) {
      const ratio = clamp(ai.speed / (ai.maxSpeed * 1.08), 0, 1);
      const accel = ai.accel * (1 - 0.78 * ratio * ratio);
      ai.speed = Math.min(targetSpeed, ai.speed + accel * dt);
    } else {
      ai.speed = Math.max(targetSpeed, ai.speed - ai.brakeDecel * dt);
    }
    ai.braking = ai.speed < prevSpeed - 0.02 || targetSpeed < prevSpeed - 0.35;

    // 5) 横向平滑移动与空间姿态
    const latRate = 3.1;
    const newLat = ai.lateral + (laneTarget - ai.lateral) * (1 - Math.exp(-latRate * dt));
    const latVel = (newLat - ai.lateral) / dt;
    ai.lateral = newLat;
    ai.targetLateral = laneTarget;
    ai.lateralVel = latVel;

    ai.prevX = ai.x; ai.prevZ = ai.z;
    ai.prevSpeed = prevSpeed;
    ai.dist += ai.speed * dt;
    const abs = ai.s0 + ai.dist;
    ai.s = mod(abs, L);
    const fr = track.frameAt(ai.s, this._f);
    ai.x = fr.x + fr.rx * ai.lateral;
    ai.z = fr.z + fr.rz * ai.lateral;
    ai.rightX = fr.rx; ai.rightZ = fr.rz;
    ai.velX = (ai.x - ai.prevX) / dt;
    ai.velZ = (ai.z - ai.prevZ) / dt;

    let targetYaw = ai.yaw;
    if (Math.hypot(ai.velX, ai.velZ) > 0.6) targetYaw = Math.atan2(ai.velX, ai.velZ);
    ai.yaw = dampAngle(ai.yaw, targetYaw, 11, dt);

    // 6) 圈数 / 完赛
    const crossings = Math.floor((abs + 1e-7) / L);
    if (crossings > ai.crossings) {
      for (let c = ai.crossings + 1; c <= crossings; c++) {
        if (c === 1) {
          ai.lapStartTime = raceTime;
        } else {
          const lapTime = raceTime - ai.lapStartTime;
          ai.lapTimes.push(lapTime);
          if (ai.bestLap == null || lapTime < ai.bestLap) ai.bestLap = lapTime;
          ai.lapStartTime = raceTime;
        }
        if (c > TOTAL_LAPS && !ai.finished) {
          ai.finished = true;
          ai.finishTime = raceTime;
          ai.finishedOrder = ++this.finishOrder;
        }
      }
      ai.crossings = crossings;
    }
    ai.progress = abs - L;

    // 7) 车辆姿态与轮毂
    ai.wheelAngle += (ai.speed / ai.vis.wheelRadius) * dt;
    const rollTarget = clamp(-fr.curvature * ai.speed * ai.speed * 0.00115, -0.06, 0.06);
    ai.roll = damp(ai.roll, rollTarget, 6, dt);
    const longAcc = (ai.speed - prevSpeed) / dt;
    ai.pitch = damp(ai.pitch, clamp(-longAcc * 0.0016, -0.026, 0.034), 7, dt);
    const steerTarget = clamp(-Math.atan(2.78 * fr.curvature) * 1.45 - latVel * 0.055, -0.42, 0.42);
    ai.steerVis = damp(ai.steerVis, steerTarget, 10, dt);
    this.applyAIVisual(ai);
  }

  applyAIVisual(ai) {
    const vis = ai.vis;
    ai.root.position.set(ai.x, ROAD_Y, ai.z);
    ai.root.rotation.y = ai.yaw;
    vis.body.rotation.z = ai.roll;
    vis.body.rotation.x = ai.pitch;
    for (const w of vis.wheels) {
      w.spin.rotation.x = ai.wheelAngle;
      if (w.front) w.pivot.rotation.y = ai.steerVis;
    }
    vis.tailMat.emissiveIntensity = ai.braking ? 4.3 : 1.85;
    for (const g of vis.tailGlows) g.opacity = ai.braking ? 0.58 : 0.3;
  }

  updateAIVisualsOnly() {
    // 结算镜头期间只保持对手静止/减速后的姿态
    for (const ai of this.ais) this.applyAIVisual(ai);
  }

  // -------------------------------------------------------------------------
  // 排名与结算
  // -------------------------------------------------------------------------
  computeStandings() {
    const p = this.player;
    const L = this.track.length;
    p.progress = (p.crossings - 1) * L + p.s;
    const list = this.ais.map((ai) => ({ ai, isPlayer: false, finished: ai.finished, time: ai.finishTime, progress: ai.progress }));
    list.push({ ai: null, isPlayer: true, finished: p.finished, time: p.finishTime, progress: p.progress });
    list.sort((a, b) => {
      if (a.finished && b.finished) return a.time - b.time;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    list.forEach((item, i) => {
      if (item.isPlayer) p.position = i + 1; else item.ai.position = i + 1;
    });
    this.standings = list;
  }

  playerFinish() {
    const p = this.player;
    p.finished = true;
    p.finishTime = this.raceTime;
    p.finishOrder = ++this.finishOrder;
    p.boosting = false;
    p.finishPosition = this.ais.filter((ai) => ai.finished && ai.finishTime <= p.finishTime).length + 1;
    this.state = 'finished';
    this.resultsTime = 0;
    this.resultsCamStarted = false;
    this.env.setStartLights(0, false);
    this.greenLightsOn = false;
    this.audio.finishFanfare();

    // 让尚未完赛的 AI 立即在后台跑完，得到真实的总成绩
    const L = this.track.length;
    const diff = DIFFICULTIES[this.difficulty];
    let simTime = this.raceTime;
    let guard = 0;
    const playerProgress = p.progress;
    while (this.ais.some((ai) => !ai.finished) && guard++ < 120 * 45) {
      simTime += FIXED;
      for (const ai of this.ais) {
        if (!ai.finished) this.stepAI(ai, FIXED, simTime, playerProgress, diff, false);
      }
    }
    // 极端情况保底
    for (const ai of this.ais) {
      if (!ai.finished) {
        ai.finished = true;
        ai.finishTime = simTime + Math.max(0, TOTAL_LAPS * L - ai.progress) / Math.max(ai.speed, 8);
        ai.finishedOrder = ++this.finishOrder;
      }
    }

    const entries = this.ais.map((ai) => ({
      name: ai.rival.name, team: ai.model.name, color: `#${ai.rival.paint.toString(16).padStart(6, '0')}`,
      isPlayer: false, totalTime: ai.finishTime, bestLap: ai.bestLap, lapTimes: ai.lapTimes, finishedOrder: ai.finishedOrder,
    }));
    entries.push({
      name: '你 · YOU', team: p.cfg.name, color: `#${p.cfg.paint.toString(16).padStart(6, '0')}`,
      isPlayer: true, totalTime: p.finishTime, bestLap: p.bestLap, lapTimes: p.lapTimes, finishedOrder: p.finishOrder,
    });
    entries.sort((a, b) => a.totalTime - b.totalTime);
    entries.forEach((e, i) => { e.position = i + 1; e.gap = e.totalTime - entries[0].totalTime; });
    const playerEntry = entries.find((e) => e.isPlayer);

    // 本地记录
    const prev = this.records;
    const newBestLap = prev.bestLap == null || playerEntry.bestLap < prev.bestLap - 1e-6;
    const newBestRace = prev.bestRace == null || playerEntry.totalTime < prev.bestRace - 1e-6;
    const updated = {
      playerId: prev.playerId || null,
      bestLap: newBestLap ? playerEntry.bestLap : prev.bestLap,
      bestRace: newBestRace ? playerEntry.totalTime : prev.bestRace,
      races: (prev.races || 0) + 1,
      wins: (prev.wins || 0) + (playerEntry.position === 1 ? 1 : 0),
      bestCar: newBestRace ? p.cfg.id : prev.bestCar,
    };
    this.records = updated;
    this.saveRecords();
    this.results = {
      entries, player: playerEntry, newBestLap, newBestRace, prevBestLap: prev.bestLap, prevBestRace: prev.bestRace,
      difficulty: this.difficulty, carName: p.cfg.name, carId: p.cfg.id, trackId: 'costa-rosa',
      coinsCollected: p.coinsThisRace || 0, nitroCollected: p.nitroPickupsThisRace || 0, walletCoins: this.wallet.coins,
    };
    // 结算镜头只聚焦玩家的完赛座驾：对手已经驶离终点，避免遮挡主角车
    for (const ai of this.ais) ai.root.visible = false;
    this.cb.onFinish?.(this.results);
    this.cb.onState?.('finished');
  }

  // -------------------------------------------------------------------------
  // 视觉同步：玩家车辆
  // -------------------------------------------------------------------------
  updatePlayerVisual(dt, finished = false) {
    const p = this.player;
    const car = this.playerCar;
    if (!car) return;
    const speed = Math.hypot(p.vx || 0, p.vz || 0);
    const ratio = clamp(speed / p.cfg.physics.maxSpeed, 0, 1.3);
    const input = this.input;
    car.root.position.set(p.x, ROAD_Y, p.z);
    car.root.rotation.y = p.yaw;

    let rollTarget = 0, pitchTarget = 0, steerVis = 0;
    if (this.state === 'menu' || this.state === 'paused') {
      // 展示：轻微呼吸般的怠速震动
      const idle = Math.sin(this.visualTime * 1.3) * 0.0025;
      rollTarget = 0; pitchTarget = idle;
    } else {
      rollTarget = clamp(p.steer * ratio * 0.055 + (p.vLat || 0) * 0.0022, -0.085, 0.085);
      pitchTarget = clamp((p.throttle * -0.017 + p.brake * 0.028) * Math.min(1, speed / 10), -0.03, 0.035);
      steerVis = (p.steer || 0) * 0.43;
      if (p.handbrake) rollTarget *= 1.25;
    }
    if (finished) { rollTarget = 0; pitchTarget = 0; steerVis = 0; }
    p.roll = damp(p.roll || 0, rollTarget, this.state === 'paused' ? 0 : 8, dt);
    p.pitch = damp(p.pitch || 0, pitchTarget, this.state === 'paused' ? 0 : 9, dt);
    p.steerVisual = damp(p.steerVisual || 0, steerVis, 12, dt);
    car.body.rotation.z = p.roll;
    car.body.rotation.x = p.pitch;

    const wheelAngle = p.wheelAngle || 0;
    for (const w of car.wheels) {
      w.spin.rotation.x = w.front ? wheelAngle : (p.rearWheelAngle ?? wheelAngle);
      if (w.front) w.pivot.rotation.y = p.steerVisual;
    }

    const braking = this.state === 'racing' && (p.brake > 0.15 || p.handbrake);
    car.tailMat.emissiveIntensity = braking ? 3.1 : 1.08;
    for (const g of car.tailGlows) g.opacity = braking ? 0.4 : 0.15;

    // 氮气尾焰
    const boosting = p.boosting && this.state === 'racing';
    for (const flame of car.flames) {
      flame.visible = boosting;
      if (boosting) {
        const t = this.visualTime * 38 + flame.userData.phase;
        const flick = 0.82 + 0.18 * Math.sin(t) + 0.1 * Math.sin(t * 2.77 + 1.7);
        flame.scale.set(0.9 + 0.12 * Math.sin(t * 1.7), 0.9 + 0.12 * Math.cos(t * 1.3), flick * (1.0 + (p.boosting ? 0.32 : 0)));
      }
    }
  }

  updateEffects(dt) {
    const p = this.player;
    if (this.state !== 'racing') { this.effects.update(dt); return; }
    this.effects.setWeatherTheme(this.env.getTargetScene());
    const atmosphere = this.env.getWeatherState();
    const speed = Math.hypot(p.vx, p.vz);
    const fwdX = Math.sin(p.yaw), fwdZ = Math.cos(p.yaw);
    const rightX = -fwdZ, rightZ = fwdX;
    const rearX = p.x - fwdX * 1.42;
    const rearZ = p.z - fwdZ * 1.42;
    let rate = 0;
    if (p.handbrake && Math.abs(p.vLat) > 1.2) rate = 34 * clamp(speed / 22, 0.4, 1.3);
    else if (Math.abs(p.vLat) > 3.6 && speed > 9) rate = 26;
    else if (p.throttle > 0.75 && speed < 10 && speed > 0.3) rate = 9;
    if (rate > 0) {
      this.smokeAccum = (this.smokeAccum || 0) + rate * dt;
      while (this.smokeAccum >= 1) {
        this.smokeAccum -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.effects.emitTireSmoke(rearX + rightX * side * 0.82, 0.08, rearZ + rightZ * side * 0.82, p.vx, p.vz, p.handbrake ? 1.15 : 0.8);
      }
    }
    // 压上路肩时的扬尘
    if (Math.abs(p.lateral) > ROAD_HALF - 0.1 && speed > 8) {
      this.dustAccum = (this.dustAccum || 0) + dt * clamp(speed * 0.45, 0, 22) * atmosphere.weatherDust;
      while (this.dustAccum >= 1) {
        this.dustAccum -= 1;
        const side = Math.sign(p.lateral);
        this.effects.emitDust(rearX + rightX * side * 0.88, 0.12, rearZ + rightZ * side * 0.88, p.vx, p.vz);
      }
    }
    // 双出排气尾流：收油时稀薄暖灰，氮气加速时电蓝雾焰随车尾高速拉长
    if (speed > 1.2 && p.throttle > 0.12) {
      const exX = p.x - fwdX * 2.3, exZ = p.z - fwdZ * 2.3;
      const exRate = 5 + speed * 0.14 + (p.boosting ? 22 : 0);
      this.exhaustAccum = (this.exhaustAccum || 0) + exRate * dt;
      while (this.exhaustAccum >= 1) {
        this.exhaustAccum -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.effects.emitExhaust(exX + rightX * side * 0.43, 0.31, exZ + rightZ * side * 0.43, p.vx, p.vz, p.boosting);
      }
    } else this.exhaustAccum = 0;
    // 微湿路面：高速时后轮卷起冷灰蓝水雾，与暖色扬尘形成冷暖层次
    if (speed > 13) {
      this.sprayAccum = (this.sprayAccum || 0) + (speed - 11) * 0.38 * dt * (p.boosting ? 1.35 : 1) * atmosphere.weatherSpray;
      while (this.sprayAccum >= 1) {
        this.sprayAccum -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.effects.emitSpray(rearX + rightX * side * 0.86, 0.08, rearZ + rightZ * side * 0.86, p.vx, p.vz, (p.boosting ? 1.22 : 1) * Math.min(1.45, atmosphere.weatherSpray));
      }
    } else this.sprayAccum = 0;
    this.effects.update(dt);
  }

  // -------------------------------------------------------------------------
  // 镜头
  // -------------------------------------------------------------------------
  updateCamera(dt, time, snap) {
    if (this.state === 'menu') {
      this.updateShowroomCamera(dt, time, snap);
    } else if (this.state === 'finished') {
      this.updateResultsCamera(dt);
    } else {
      this.updateChaseCamera(dt, snap);
    }
  }

  updateShowroomCamera(dt, time, snap) {
    const p = this.player;
    const track = this.track;
    const f = track.frameAt(p.s, this._f);
    const portrait = this.camera.aspect < 0.82;
    const angle = (portrait ? 0.37 : 0.46) + Math.sin(time * 0.16) * (portrait ? 0.04 : 0.105);
    const dist = portrait ? 11.2 + Math.sin(time * 0.13 + 0.8) * 0.28 : 6.75 + Math.sin(time * 0.13 + 0.8) * 0.22;
    const height = portrait ? 2.6 + Math.sin(time * 0.17 + 1.1) * 0.12 : 1.52 + Math.sin(time * 0.17 + 1.1) * 0.1;
    const fx = f.tx, fz = f.tz, rx = f.rx, rz = f.rz;
    const carX = p.x, carZ = p.z;
    // 从车尾偏左的机位缓慢摇移，形成跑车广告片的开场镜头
    const desiredX = carX - fx * Math.cos(angle) * dist - rx * Math.sin(angle) * dist;
    const desiredZ = carZ - fz * Math.cos(angle) * dist - rz * Math.sin(angle) * dist;
    const lookOff = portrait ? 0.0 : 1.18;
    const desiredLookX = carX + fx * 0.85 - rx * lookOff;
    const desiredLookZ = carZ + fz * 0.85 - rz * lookOff;
    const desiredLookY = portrait ? 0.98 : 0.52;
    if (snap) {
      this.camPos.set(desiredX, height, desiredZ);
      this.camLook.set(desiredLookX, desiredLookY, desiredLookZ);
    } else {
      this.camPos.x = damp(this.camPos.x, desiredX, 2.5, dt);
      this.camPos.y = damp(this.camPos.y, height, 2.5, dt);
      this.camPos.z = damp(this.camPos.z, desiredZ, 2.5, dt);
      this.camLook.x = damp(this.camLook.x, desiredLookX, 2.5, dt);
      this.camLook.y = damp(this.camLook.y, desiredLookY, 2.5, dt);
      this.camLook.z = damp(this.camLook.z, desiredLookZ, 2.5, dt);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov = damp(this.camera.fov, portrait ? 52 : 43, snap ? 1000 : 2.5, dt || 1);
    this.camera.updateProjectionMatrix();
    this.focus.set(carX, 0.2, carZ);
  }

  computeChaseDesired(outPos, outLook) {
    const p = this.player;
    const speed = Math.hypot(p.vx, p.vz);
    const ratio = clamp(speed / p.cfg.physics.maxSpeed, 0, 1.3);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = -fz, rz = fx;
    // Low, wide chase camera: close to the rear diffuser, looking through the wing.
    const dist = 5.35 + ratio * 0.72 + (p.boosting ? 0.38 : 0);
    const height = 1.6 + ratio * 0.22 + (p.boosting ? -0.05 : 0);
    outPos.set(
      p.x - fx * dist + rx * (p.steer * -0.22),
      CAR_Y + height,
      p.z - fz * dist + rz * (p.steer * -0.22),
    );
    outLook.set(
      p.x + fx * (4.0 + ratio * 2.8) + rx * (p.steer * 0.42),
      CAR_Y + 0.83,
      p.z + fz * (4.0 + ratio * 2.8) + rz * (p.steer * 0.42),
    );
  }

  updateChaseCamera(dt, snap) {
    const p = this.player;
    const desiredPos = this._dPos || (this._dPos = new THREE.Vector3());
    const desiredLook = this._dLook || (this._dLook = new THREE.Vector3());
    this.computeChaseDesired(desiredPos, desiredLook);
    if (snap) {
      this.camPos.copy(desiredPos);
      this.camLook.copy(desiredLook);
    } else {
      const ratePos = 7.5;
      const rateLook = 11;
      this.camPos.x = damp(this.camPos.x, desiredPos.x, ratePos, dt);
      this.camPos.y = damp(this.camPos.y, desiredPos.y, ratePos, dt);
      this.camPos.z = damp(this.camPos.z, desiredPos.z, ratePos, dt);
      this.camLook.x = damp(this.camLook.x, desiredLook.x, rateLook, dt);
      this.camLook.y = damp(this.camLook.y, desiredLook.y, rateLook, dt);
      this.camLook.z = damp(this.camLook.z, desiredLook.z, rateLook, dt);
    }
    // 碰撞震动 + 高速细微抖动
    p.shake = (p.shake || 0) * Math.exp(-dt * 6.2);
    const speed = Math.hypot(p.vx, p.vz);
    const ratio = clamp(speed / p.cfg.physics.maxSpeed, 0, 1.2);
    const shake = p.shake;
    const jitter = this.state === 'racing' ? (ratio * 0.012 + (p.boosting ? 0.018 : 0)) : 0;
    const t = this.visualTime;
    this.camera.position.set(
      this.camPos.x + (Math.sin(t * 71.3) * shake * 0.36 + Math.sin(t * 113.7) * jitter),
      this.camPos.y + (Math.cos(t * 83.1) * shake * 0.28 + Math.sin(t * 127.1) * jitter),
      this.camPos.z + (Math.sin(t * 59.7 + 1.3) * shake * 0.3),
    );
    this._lookShaken = this._lookShaken || new THREE.Vector3();
    this._lookShaken.copy(this.camLook);
    this._lookShaken.x += Math.sin(t * 91.7) * shake * 0.16;
    this._lookShaken.y += Math.cos(t * 77.9) * shake * 0.13;
    this.camera.lookAt(this._lookShaken);
    // subtle chassis-coupled camera roll in corners and under boost
    this.camera.rotateZ((p.roll || 0) * 0.4 + (p.steer || 0) * ratio * 0.017);
    let targetFov = 64 + ratio * 13.5 + (p.boosting ? 6 : 0);
    if (this.state === 'countdown') targetFov = 59;
    this.camera.fov = damp(this.camera.fov, targetFov, snap ? 1000 : 4.2, dt || 1);
    this.camera.updateProjectionMatrix();
    this.focus.set(p.x, 0.25, p.z);
  }

  updateResultsCamera(dt) {
    const p = this.player;
    const a = (this.resultsTime || 0) * 0.21 + 2.62;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = -fz, rz = fx;
    const dist = 7.15 + Math.sin(this.resultsTime * 0.3) * 0.25;
    const height = 1.52 + Math.sin(this.resultsTime * 0.24 + 0.5) * 0.13;
    const desiredX = p.x + fx * Math.cos(a) * dist + rx * Math.sin(a) * dist;
    const desiredZ = p.z + fz * Math.cos(a) * dist + rz * Math.sin(a) * dist;
    // 从车到镜头的水平向量决定画面右方向，把完赛座驾安排在画面右三分之一，
    // 左侧留给成绩面板，避免车身被排名表遮挡。
    const ox = desiredX - p.x, oz = desiredZ - p.z;
    const olen = Math.hypot(ox, oz) || 1;
    const screenRightX = oz / olen, screenRightZ = -ox / olen;
    const lookShift = 2.55;
    const targetX = p.x + fx * 0.3 - screenRightX * lookShift;
    const targetZ = p.z + fz * 0.3 - screenRightZ * lookShift;
    if (!this.resultsCamStarted) {
      this.resultsCamStarted = true;
      this.camPos.set(desiredX, height, desiredZ);
      this.camLook.set(targetX, 0.6, targetZ);
    } else {
      this.camPos.x = damp(this.camPos.x, desiredX, 1.8, dt);
      this.camPos.y = damp(this.camPos.y, height, 1.8, dt);
      this.camPos.z = damp(this.camPos.z, desiredZ, 1.8, dt);
      this.camLook.x = damp(this.camLook.x, targetX, 2.0, dt);
      this.camLook.y = damp(this.camLook.y, 0.6, 2.0, dt);
      this.camLook.z = damp(this.camLook.z, targetZ, 2.0, dt);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov = damp(this.camera.fov, 39, 2.0, dt);
    this.camera.updateProjectionMatrix();
    this.focus.set(p.x, 0.2, p.z);
  }

  resetResultsCamera() {
    this.resultsCamStarted = false;
    this.resultsTime = 0;
  }

  // -------------------------------------------------------------------------
  // 尺寸与 HUD 数据
  // -------------------------------------------------------------------------
  resize(width, height) {
    this.postfx.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.isPortrait = width / height < 0.82;
    if (this.state === 'menu') this.updateCamera(0, this.visualTime, true);
  }

  /** 给 UI 层读取的一帧快照。 */
  getHudState() {
    const p = this.player;
    const L = this.track.length;
    const speedKmh = Math.abs(p.vLong || 0) * 3.6;
    const speed = Math.hypot(p.vx || 0, p.vz || 0);
    let lap = Math.min(TOTAL_LAPS, Math.max(1, p.crossings || 1));
    if (this.state === 'finished') lap = TOTAL_LAPS;
    let lapTime;
    if ((p.crossings || 0) === 0) lapTime = this.raceTime;
    else lapTime = this.raceTime - (p.lapStartTime || 0);
    return {
      state: this.state,
      speedKmh: Math.round(speedKmh),
      speedRatio: clamp(speedKmh / 260, 0, 1),
      gear: this.gear || 1,
      rpm: this.rpm || 0.2,
      nitro: p.nitro ?? 1,
      coins: this.wallet.coins,
      raceCoins: p.coinsThisRace || 0,
      nitroPickups: p.nitroPickupsThisRace || 0,
      boosting: !!p.boosting,
      drifting: !!p.drift,
      position: p.position || 1,
      totalCars: this.ais.length + 1,
      lap,
      totalLaps: TOTAL_LAPS,
      lapTime,
      raceTime: this.raceTime,
      bestLap: p.bestLap,
      lapTimes: p.lapTimes ? [...p.lapTimes] : [],
      wrongWay: (p.wrongWayTime || 0) > 0.85,
      throttle: p.throttle || 0,
      brake: p.brake || 0,
      handbrake: !!p.handbrake,
      s: p.s,
      lateral: p.lateral,
      x: p.x, z: p.z, yaw: p.yaw,
      kmhNitro: !!p.boosting,
      dust: Math.abs(p.lateral || 0) > ROAD_HALF - 0.1,
    };
  }
}
