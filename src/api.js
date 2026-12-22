/**
 * VESPER 在线服务客户端。
 * 默认走同源 /api（开发环境由 Vite 代理到 http://127.0.0.1:3000，生产环境由 Nginx 反向代理）。
 * 任何网络故障都不会阻断单机比赛：调用方会降级为“离线成绩，仅保存在本机”。
 */
const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const AUTH_KEY = 'vesper.auth.v2';
const NICKNAME_KEY = 'vesper.driverNickname.v1';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || '网络请求失败');
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'UNKNOWN';
  }
}

export class VesperApi {
  constructor() {
    this.base = API_BASE;
    this.token = null;
    this.player = null;
    this.status = 'idle'; // idle | connecting | online | offline
    this.lastError = null;
    this.sessionPromise = null;
    this.statusListener = null;
    this.loadCachedSession();
  }

  loadCachedSession() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && typeof data.token === 'string') {
        this.token = data.token;
        this.player = data.player || null;
      }
    } catch { /* ignore corrupted storage */ }
  }

  savedNickname() {
    try { return localStorage.getItem(NICKNAME_KEY) || ''; } catch { return ''; }
  }

  rememberNickname(name) {
    try { localStorage.setItem(NICKNAME_KEY, name); } catch { /* ignore */ }
  }

  setStatus(status) {
    this.status = status;
    if (status === 'online') this.lastError = null;
    try { this.statusListener?.(status, this); } catch { /* ignore listener errors */ }
  }

  setSession(data) {
    this.token = data.token;
    this.player = data.player;
    try { localStorage.setItem(AUTH_KEY, JSON.stringify({ token: data.token, player: data.player })); } catch { /* ignore */ }
    if (data.player?.nickname) this.rememberNickname(data.player.nickname);
    this.setStatus('online');
  }

  clearSession() {
    this.token = null;
    this.player = null;
    try { localStorage.removeItem(AUTH_KEY); } catch { /* ignore */ }
  }

  updatePlayer(player) {
    if (!player) return;
    this.player = player;
    if (this.token) {
      try { localStorage.setItem(AUTH_KEY, JSON.stringify({ token: this.token, player })); } catch { /* ignore */ }
    }
    this.rememberNickname(player.nickname);
    this.statusListener?.(this.status, this);
  }

  async rawRequest(path, { method = 'GET', body, token, timeout = 8000, cache = 'no-store', keepalive = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method, headers, signal: controller.signal, cache, keepalive,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      clearTimeout(timer);
      throw new ApiError(0, 'NETWORK_ERROR', err?.name === 'AbortError' ? '连接排行榜服务超时' : '无法连接排行榜服务');
    }
    clearTimeout(timer);
    let payload = null;
    const text = await response.text();
    if (text) { try { payload = JSON.parse(text); } catch { payload = null; } }
    if (!response.ok) {
      throw new ApiError(response.status, payload?.code || `HTTP_${response.status}`, payload?.error || '排行榜服务暂时不可用', payload?.details);
    }
    if (payload === null && text) throw new ApiError(response.status, 'BAD_RESPONSE', '排行榜服务返回了无法识别的数据');
    return payload;
  }

  networkFailure(err) {
    this.lastError = err;
    this.setStatus('offline');
  }

  /**
   * 建立或恢复车手会话：已有 token 时校验 /me；没有或已过期时自动创建游客车手。
   * 全部失败只进入离线状态，不抛出异常，保证游戏本体照常运行。
   */
  async ensureSession(forceNew = false) {
    if (this.sessionPromise) return this.sessionPromise;
    const run = (async () => {
      this.setStatus('connecting');
      if (!forceNew && this.token) {
        try {
          const data = await this.rawRequest('/me', { token: this.token });
          this.updatePlayer(data.player);
          this.setStatus('online');
          return this.player;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            this.clearSession();
          } else {
            this.networkFailure(err);
            return this.player;
          }
        }
      }
      try {
        const saved = this.savedNickname();
        const data = await this.rawRequest('/auth/guest', { method: 'POST', body: saved ? { nickname: saved } : {}, timeout: 6500 });
        this.setSession(data);
        return this.player;
      } catch (err) {
        this.networkFailure(err);
        return this.player;
      }
    })();
    this.sessionPromise = run;
    try {
      return await run;
    } finally {
      if (this.sessionPromise === run) this.sessionPromise = null;
    }
  }

  async authorized(path, options = {}, allowRetry = true) {
    if (!this.token) {
      const player = await this.ensureSession();
      if (!this.token) throw this.lastError || new ApiError(0, 'OFFLINE', '排行榜服务未连接');
      if (!player) throw new ApiError(0, 'OFFLINE', '排行榜服务未连接');
    }
    try {
      const data = await this.rawRequest(path, { ...options, token: this.token });
      this.setStatus('online');
      return data;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && allowRetry) {
        this.clearSession();
        await this.ensureSession(true);
        if (!this.token) throw err;
        return this.authorized(path, options, false);
      }
      if (err instanceof ApiError && err.status === 0) this.networkFailure(err);
      throw err;
    }
  }

  async refreshProfile() {
    const data = await this.authorized('/me');
    this.updatePlayer(data.player);
    return data.player;
  }

  /** 读取车手完整云端存档：统计（含个人最快圈速）、钱包、偏好、各难度最佳与最近比赛。 */
  async getMyData() {
    const data = await this.authorized('/me/data');
    if (data?.player) this.updatePlayer(data.player);
    return data;
  }

  async rename(nickname) {
    const data = await this.authorized('/me', { method: 'PATCH', body: { nickname } });
    this.updatePlayer(data.player);
    return data.player;
  }

  /** 登录已有正式账号：服务器返回的档案、金币、战绩与偏好将覆盖当前游客会话。 */
  async login(username, password) {
    const data = await this.rawRequest('/auth/login', { method: 'POST', body: { username, password } });
    this.setSession(data);
    return data.player;
  }

  /**
   * 注册正式账号。当前是游客时走 upgrade：保留同一车手 ID 的金币、战绩、个人最佳；
   * 若没有游客身份则创建全新正式账号。
   */
  async register({ username, password, nickname }) {
    if (this.token && this.player?.kind === 'guest') {
      const data = await this.authorized('/auth/upgrade', { method: 'POST', body: { username, password, ...(nickname ? { nickname } : {}) } });
      this.setSession(data);
      return data.player;
    }
    const data = await this.rawRequest('/auth/register', { method: 'POST', body: { username, password, ...(nickname ? { nickname } : {}) } });
    this.setSession(data);
    return data.player;
  }

  /** 退出正式账号并在本机开启一个全新的游客会话。 */
  async logout() {
    if (this.token) {
      try { await this.rawRequest('/auth/logout', { method: 'POST', token: this.token }); } catch { /* 即使令牌已过期也清理本地会话 */ }
    }
    this.clearSession();
    await this.ensureSession(true);
    return this.player;
  }

  async updatePreferences(patch) {
    const data = await this.authorized('/me/preferences', { method: 'PATCH', body: patch });
    this.updatePlayer(data.player);
    return data.player;
  }

  async recentRaces(limit = 6) {
    const data = await this.authorized(`/races/recent?limit=${encodeURIComponent(limit)}`);
    return data.races || [];
  }

  async getLeaderboard({ difficulty = 'pro', board = 'race', limit = 20 } = {}) {
    try {
      const qs = new URLSearchParams({ trackId: 'costa-rosa', difficulty, board, limit: String(limit) });
      const data = await this.rawRequest(`/leaderboard?${qs.toString()}`);
      this.setStatus('online');
      return data;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) this.networkFailure(err);
      throw err;
    }
  }

  async getMyStanding(difficulty = 'pro') {
    const qs = new URLSearchParams({ trackId: 'costa-rosa', difficulty });
    return this.authorized(`/leaderboard/me?${qs.toString()}`);
  }

  async beginRace({ trackId = 'costa-rosa', carId, difficulty, laps = 3 }) {
    return this.authorized('/races/start', { method: 'POST', body: { trackId, carId, difficulty, laps }, timeout: 6500 });
  }

  async finishRace(payload) {
    // keepalive：即使冲线后立即关闭页面，也尽量让这次成绩提交完成，避免云端漏存
    const data = await this.authorized('/races/finish', { method: 'POST', body: payload, timeout: 10000, keepalive: true });
    if (data?.player) this.updatePlayer(data.player);
    return data;
  }
}

export const api = new VesperApi();
