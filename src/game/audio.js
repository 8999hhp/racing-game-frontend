/**
 * 纯 WebAudio 合成的赛车声浪：引擎、风噪、轮胎尖叫、氮气喷射与碰撞，
 * 不需要下载任何音频资源。首次用户手势后才会创建 AudioContext。
 */
export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.nodes = {};
    this.noiseBuffer = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);

      // —— 引擎：三个振荡器经低通滤波 ——
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 1.3;
      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      filter.connect(engineGain).connect(this.master);

      const mkOsc = (type, detune, gain) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = gain;
        osc.connect(g).connect(filter);
        osc.start();
        return osc;
      };
      const osc1 = mkOsc('sawtooth', 0, 0.46);
      const osc2 = mkOsc('square', -7, 0.17);
      const osc3 = mkOsc('sawtooth', 11, 0.16);
      osc1.frequency.value = 60;
      osc2.frequency.value = 30;
      osc3.frequency.value = 120;

      // 白噪声缓冲
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // 稍微偏粉的噪声，听感更柔和
        last = (last + 0.04 * white) / 1.04;
        data[i] = white * 0.55 + last * 2.2;
      }
      this.noiseBuffer = buffer;

      const mkNoise = (filterType, freq, q, gain) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = filterType;
        f.frequency.value = freq;
        f.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(f).connect(g).connect(this.master);
        src.start();
        return { src, f, g };
      };
      const wind = mkNoise('lowpass', 950, 0.7);
      const skid = mkNoise('bandpass', 1900, 5.2);
      const nitro = mkNoise('highpass', 2200, 0.8);

      this.nodes = { filter, engineGain, osc1, osc2, osc3, wind, skid, nitro };
    } catch (err) {
      console.warn('WebAudio 不可用', err);
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.04);
    }
  }

  /** 每帧更新连续声景。 */
  update({ active = false, rpm = 0, throttle = 0, speedRatio = 0, drifting = false, boosting = false } = {}) {
    if (!this.ctx) return;
    const n = this.nodes;
    const t = this.ctx.currentTime;
    const r = Math.max(0, Math.min(1.25, rpm));
    const freq = 52 + r * 168;
    n.osc1.frequency.setTargetAtTime(freq, t, 0.035);
    n.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.035);
    n.osc3.frequency.setTargetAtTime(freq * 2.006 + 1.5, t, 0.035);
    n.filter.frequency.setTargetAtTime(230 + r * 1250 + throttle * 950 + speedRatio * 320, t, 0.06);
    n.engineGain.gain.setTargetAtTime(active ? 0.075 + throttle * 0.085 + speedRatio * 0.04 : 0, t, active ? 0.06 : 0.12);
    n.wind.g.gain.setTargetAtTime(active ? speedRatio * speedRatio * 0.13 : 0, t, 0.1);
    n.wind.f.frequency.setTargetAtTime(700 + speedRatio * 1250, t, 0.15);
    n.skid.g.gain.setTargetAtTime(active && drifting ? 0.1 + speedRatio * 0.08 : 0, t, active && drifting ? 0.035 : 0.09);
    n.skid.f.frequency.setTargetAtTime(1500 + speedRatio * 1000, t, 0.08);
    n.nitro.g.gain.setTargetAtTime(active && boosting ? 0.12 : 0, t, boosting ? 0.04 : 0.12);
  }

  tone(freq, duration = 0.15, type = 'sine', volume = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  uiClick() {
    this.tone(640, 0.06, 'triangle', 0.08, 0, 880);
  }

  /** 拾取反馈：金币是逐级升高的清脆音，氮气补给是上扬的能量音。 */
  pickup(kind, count = 1) {
    if (!this.ctx) return;
    if (kind === 'nitro') {
      this.tone(520, 0.2, 'triangle', 0.12, 0, 1180);
      this.tone(1040, 0.24, 'sine', 0.07, 0.045, 1720);
    } else {
      const notes = [1174.66, 1318.51, 1567.98, 1760, 2093];
      const freq = notes[(Math.max(1, count) - 1) % notes.length];
      this.tone(freq, 0.085, 'triangle', 0.06, 0, freq * 1.04);
    }
  }

  countdownBeep(final = false) {
    if (final) {
      this.tone(880, 0.48, 'triangle', 0.2);
      this.tone(1320, 0.5, 'sine', 0.1);
    } else {
      this.tone(440, 0.18, 'square', 0.11);
      this.tone(220, 0.18, 'sine', 0.08);
    }
  }

  finishFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone(f, 0.42, 'triangle', 0.14, i * 0.13);
      this.tone(f * 2, 0.25, 'sine', 0.05, i * 0.13);
    });
  }

  impact(intensity = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const amount = Math.max(0.15, Math.min(1.3, intensity));
    // 低频撞击
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.24);
    g.gain.setValueAtTime(0.28 * amount, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.35);
    // 金属/砂石噪声
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18 * amount, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    src.connect(f).connect(ng).connect(this.master);
    src.start(t); src.stop(t + 0.2);
  }
}
