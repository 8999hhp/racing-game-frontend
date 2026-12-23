import './styles.css';
import './online.css';
import './pickups.css';
import './account.css';
import './horizon.css';
import './scenes.css';
import { Game, formatTime } from './game/Game.js';
import { CAR_MODELS, DIFFICULTIES, TOTAL_LAPS, ROAD_HALF } from './game/config.js';
import { SCENE_LIST, SCENE_PRESETS, DEFAULT_SCENE } from './game/scenePresets.js';
import { api, ApiError } from './api.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const pad2 = (n) => String(n).padStart(2, '0');
const SETTINGS_KEY = 'vesper.settings.v1';

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const app = $('#app');
const loading = $('#loading');
const canvas = $('#game-canvas');
const menu = $('#menu');
const garage = $('#garage');
const hud = $('#hud');
const pauseModal = $('#pause');
const results = $('#results');
const helpModal = $('#help');
const leaderboardModal = $('#leaderboard');
const profileModal = $('#profile');
const countdownEl = $('#countdown');
const countdownNum = $('#countdown-num');
const countdownLabel = $('#countdown-label');
const bannerEl = $('#race-banner');
const toastEl = $('#toast');
const wrongWayEl = $('#wrongway');
const driftEl = $('#drift-indicator');
const impactFx = $('#impact-fx');
const boostMeter = $('#boost-meter');
const boostFill = $('#boost-fill');
const boostPct = $('#boost-pct');
const gaugeProgress = $('#gauge-progress');
const speedo = $('#speedo');
const minimap = $('#minimap');
const mapCtx = minimap.getContext('2d');

let game = null;
let gaugeShown = -1;
let bannerTimer = null;
let toastTimer = null;
let countdownTimer = null;
let raceTicketPromise = null;
let submissionSeq = 0;
let lastFinishedDifficulty = 'pro';
let lbDifficulty = 'pro';
let lbBoard = 'race';
let lbData = null;
let lbRequestId = 0;
let profileRecent = null;
let profileLoading = false;
let profileRequestId = 0;
let pickupToastTimer = null;
let coinPulseTimer = null;
let authBusy = false;

// ---------------------------------------------------------------------------
// Saved settings
// ---------------------------------------------------------------------------
let saved = { car: 0, difficulty: 'pro', muted: false, scene: DEFAULT_SCENE };
let currentScene = DEFAULT_SCENE;
try {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (raw) {
    const data = JSON.parse(raw);
    saved.car = Number.isInteger(data.car) && data.car >= 0 && data.car < CAR_MODELS.length ? data.car : 0;
    saved.difficulty = DIFFICULTIES[data.difficulty] ? data.difficulty : 'pro';
    saved.muted = !!data.muted;
    saved.scene = SCENE_PRESETS[data.scene] ? data.scene : DEFAULT_SCENE;
  }
} catch { /* ignore */ }

function saveSettings() {
  if (!game) return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      car: game.selectedCar, difficulty: game.difficulty, muted: game.audio.muted, scene: currentScene,
    }));
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Scene presets · top glass switcher + synchronised accents & weather
// ---------------------------------------------------------------------------
let sceneVeilTimer = null;
function buildSceneSwitcher() {
  const wrap = $('#scene-options');
  if (!wrap) return;
  wrap.innerHTML = SCENE_LIST.map((p) => `<button class="scene-btn" type="button" data-scene="${p.id}" aria-pressed="false" title="${p.name} · ${p.desc}">
    <i class="scene-btn-dot" aria-hidden="true"></i>
    <span class="scene-btn-copy"><b>${p.name}</b><small>${p.order} · ${p.en}</small></span>
  </button>`).join('');
  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scene]');
    if (!btn || !game) return;
    game.audio.init();
    game.audio.uiClick();
    setScene(btn.dataset.scene);
  });
}

function applySceneUI(id) {
  const p = SCENE_PRESETS[id] || SCENE_PRESETS[DEFAULT_SCENE];
  const root = document.documentElement;
  root.style.setProperty('--lime', p.ui.primary);
  root.style.setProperty('--cyan', p.ui.primary);
  root.style.setProperty('--lime-soft', p.ui.primarySoft);
  root.style.setProperty('--amber', p.ui.secondary);
  root.style.setProperty('--coral', p.ui.secondarySoft);
  root.style.setProperty('--accent-rgb', p.ui.primaryRgb);
  root.style.setProperty('--amber-rgb', p.ui.secondaryRgb);
  document.body.dataset.scene = p.id;
  app.dataset.scene = p.id;
  $$('.scene-btn').forEach((btn) => {
    const on = btn.dataset.scene === p.id;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  const brandPath = $('.brand-mark path');
  if (brandPath) brandPath.style.fill = p.ui.primary;
  const stops = $$('#speedGrad stop');
  if (stops.length >= 3) {
    stops[0].setAttribute('stop-color', p.ui.primary);
    stops[1].setAttribute('stop-color', p.ui.primarySoft);
    stops[2].setAttribute('stop-color', p.ui.secondary);
  }
  const subtitle = $('.hero-subtitle .cn'), series = $('.hero-subtitle .en'), lead = $('.hero-lead');
  if (subtitle) subtitle.textContent = p.copy.subtitle;
  if (series) series.textContent = p.copy.series;
  if (lead) lead.innerHTML = p.copy.lead;
  const time = $('#scene-time'), timeLabel = $('#scene-time-label'), timeEn = $('#scene-time-en');
  if (time) time.textContent = p.copy.time;
  if (timeLabel) timeLabel.firstChild.textContent = p.copy.timeLabel;
  if (timeEn) timeEn.textContent = p.copy.timeEn;
  document.title = `VESPER · ${p.name}`;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', p.id === 'rain' ? '#050916' : p.id === 'snow' ? '#8d9da8' : p.id === 'mist' ? '#7c969f' : '#080d16');
}

function setScene(id, { instant = false } = {}) {
  if (!game || !SCENE_PRESETS[id]) return false;
  const previous = currentScene;
  if (!game.setSceneTheme(id, { instant })) return false;
  currentScene = id;
  applySceneUI(id);
  if (!instant) {
    const veil = $('#scene-veil');
    if (veil) {
      veil.classList.add('is-on');
      const sw = $('#scene-switcher');
      sw?.classList.add('is-switching');
      clearTimeout(sceneVeilTimer);
      sceneVeilTimer = setTimeout(() => {
        veil.classList.remove('is-on');
        sw?.classList.remove('is-switching');
      }, 620);
    }
    if (previous !== id) saveSettings();
  } else saveSettings();
  return true;
}

// ---------------------------------------------------------------------------
// Speedometer ticks
// ---------------------------------------------------------------------------
function buildGaugeTicks() {
  const NS = 'http://www.w3.org/2000/svg';
  const group = $('#gauge-ticks');
  if (!group) return;
  const cx = 130, cy = 130;
  const start = 135, sweep = 270, max = 260;
  for (let v = 0; v <= max; v += 10) {
    const angle = ((start + (v / max) * sweep) * Math.PI) / 180;
    const major = v % 40 === 0 || v === max;
    const rOuter = major ? 121 : 119;
    const rInner = major ? 112 : 115.5;
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', (cx + Math.cos(angle) * rInner).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(angle) * rInner).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(angle) * rOuter).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(angle) * rOuter).toFixed(2));
    line.setAttribute('class', major ? 'gauge-tick major' : 'gauge-tick');
    group.appendChild(line);
  }
}

// ---------------------------------------------------------------------------
// UI state transitions
// ---------------------------------------------------------------------------
function hideAllOverlays() {
  menu.classList.add('hidden');
  garage.classList.add('hidden');
  results.classList.add('hidden');
  pauseModal.classList.add('hidden');
  helpModal.classList.add('hidden');
  leaderboardModal.classList.add('hidden');
  profileModal.classList.add('hidden');
}

function clearInputs() {
  if (!game) return;
  for (const key of Object.keys(game.input)) game.input[key] = false;
  $$('.touch-btn.active').forEach((b) => b.classList.remove('active'));
}

function showCountdownOverlay() {
  countdownEl.classList.add('show');
}

function stopCountdown() {
  clearTimeout(countdownTimer);
  countdownEl.classList.remove('show', 'go');
}

function clearBanner() {
  clearTimeout(bannerTimer);
  bannerEl.classList.remove('show', 'tone-hot');
}
function clearToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('show');
}

function onState(state) {
  app.dataset.state = state;
  if (state === 'countdown') {
    hideAllOverlays();
    hud.classList.remove('hidden');
    clearBanner();
    clearToast();
    stopCountdown();
    app.classList.remove('is-boosting');
    wrongWayEl.classList.remove('show');
    driftEl.classList.remove('show');
    $('#pickup-toast')?.classList.remove('show');
    $('#coin-gain')?.classList.remove('pop');
    $('#hud-wallet')?.classList.remove('pop');
    gaugeShown = -1;
    setBannerKicker('RACE CONTROL');
  } else if (state === 'racing') {
    pauseModal.classList.add('hidden');
    hud.classList.remove('hidden');
    app.dataset.state = 'racing';
  } else if (state === 'paused') {
    clearInputs();
    syncSoundUI();
    pauseModal.classList.remove('hidden');
    app.classList.remove('is-boosting');
  } else if (state === 'finished') {
    hud.classList.add('hidden');
    pauseModal.classList.add('hidden');
    clearInputs();
    stopCountdown();
    app.classList.remove('is-boosting');
    wrongWayEl.classList.remove('show');
    driftEl.classList.remove('show');
    clearBanner();
    clearToast();
  } else if (state === 'menu') {
    hideAllOverlays();
    clearInputs();
    stopCountdown();
    clearBanner();
    clearToast();
    app.classList.remove('is-boosting');
    $('#pickup-toast')?.classList.remove('show');
    $('#coin-gain')?.classList.remove('pop');
    $('#hud-wallet')?.classList.remove('pop');
    hud.classList.add('hidden');
    menu.classList.remove('hidden');
    syncWalletFromServer();
    updateMenuHero();
    syncSoundUI();
  }
}

function onCountdown(value, isGo) {
  clearTimeout(countdownTimer);
  countdownEl.classList.add('show');
  countdownEl.classList.toggle('go', !!isGo);
  countdownNum.textContent = isGo ? 'GO!' : String(value);
  if (isGo) {
    countdownLabel.innerHTML = '冲啊 · 全速出发 <small>FULL THROTTLE</small>';
  } else {
    const captions = {
      3: '准备发车 <small>GET READY</small>',
      2: '引擎轰鸣 <small>HOLD THE LINE</small>',
      1: '全油门 <small>FLAT OUT</small>',
    };
    countdownLabel.innerHTML = captions[value] || '';
  }
  countdownNum.classList.remove('pop');
  // 强制重排，让每一次数字弹入动画都能重新播放
  void countdownNum.offsetWidth;
  countdownNum.classList.add('pop');
  if (isGo) {
    countdownTimer = setTimeout(() => {
      countdownEl.classList.remove('show', 'go');
    }, 1080);
  }
}

function onBanner(setKicker, main, sub, tone = 'default', duration = 2300) {
  clearTimeout(bannerTimer);
  setBannerKicker(setKicker);
  $('#banner-main').textContent = main;
  $('#banner-sub').textContent = sub || '';
  bannerEl.classList.toggle('tone-hot', tone === 'hot');
  bannerEl.classList.remove('show');
  void bannerEl.offsetWidth;
  bannerEl.classList.add('show');
  bannerTimer = setTimeout(() => bannerEl.classList.remove('show'), duration);
}
function setBannerKicker(text) {
  const el = $('.banner-kicker', bannerEl);
  if (el) el.textContent = text;
}

function onToast(message) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1900);
}

function onPickup(event) {
  if (!event) return;
  if (event.type === 'coin') {
    const gain = $('#coin-gain');
    const wallet = $('#hud-wallet');
    if (!gain || !wallet) return;
    gain.textContent = `+${event.amount}`;
    gain.classList.remove('pop');
    wallet.classList.remove('pop');
    void gain.offsetWidth;
    gain.classList.add('pop');
    wallet.classList.add('pop');
    clearTimeout(coinPulseTimer);
    coinPulseTimer = setTimeout(() => { gain.classList.remove('pop'); wallet.classList.remove('pop'); }, 620);
  } else if (event.type === 'nitro') {
    const toast = $('#pickup-toast');
    if (!toast) return;
    const gained = Math.round((event.amount || 0) * 100);
    const current = Math.round((event.nitro || 0) * 100);
    $('#pickup-toast-sub').textContent = `NITRO +${gained}% · 当前 ${current}%`;
    toast.classList.remove('show');
    void toast.offsetWidth;
    toast.classList.add('show');
    clearTimeout(pickupToastTimer);
    pickupToastTimer = setTimeout(() => toast.classList.remove('show'), 1450);
  }
}

function onImpact(intensity) {
  impactFx.classList.remove('hit');
  void impactFx.offsetWidth;
  impactFx.style.setProperty('--hit-strength', String(Math.min(1, 0.45 + intensity * 0.65)));
  impactFx.classList.add('hit');
  if (app.classList.contains('is-touch') && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(Math.round(18 + intensity * 32)); } catch { /* ignore */ }
  }
}

function onLapComplete(lapTime, lapNumber, nextCrossing) {
  if (game.state !== 'racing') return;
  const isPersonalBest = game.player.bestLap != null && Math.abs(lapTime - game.player.bestLap) < 1e-6;
  if (nextCrossing === TOTAL_LAPS) {
    onBanner('FINAL LAP · 最后一圈', '最后一圈', `上圈 ${formatTime(lapTime)} · 把一切留在赛道上`, 'hot', 2900);
  } else if (isPersonalBest) {
    onBanner('FASTEST LAP · 个人最快', `第 ${lapNumber} 圈 ${formatTime(lapTime)}`, '刷新个人最快圈速 · 继续保持', 'hot', 2500);
  } else {
    onBanner('RACE CONTROL · 赛况', `第 ${lapNumber} 圈完成`, `LAP TIME · ${formatTime(lapTime)}`, 'default', 2200);
  }
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function renderResults(res) {
  const pos = res.player.position;
  const titles = {
    1: ['冠军冲线', '整条海岸线都在为你让路。这就是暮光之巅。'],
    2: ['亚军登台', '只差一点点。下一次，把冠军奖杯带回海岸。'],
    3: ['季军登台', '站上领奖台了。再咬紧一点刹车点，胜利就在前面。'],
    4: ['赛程完成', '第四名冲线。每一次更晚的刹车，都在缩小与领奖台的距离。'],
    5: ['赛程完成', '第五名冲线。换一条更贴弯心的走线，下一场会更快。'],
    6: ['赛程完成', '冲过终点线就是开始。记住这条海岸线，下一次让它记住你。'],
  };
  const [title, sub] = titles[pos] || titles[6];
  $('#res-title').textContent = title;
  $('#res-sub').textContent = sub;
  const place = $('.res-place');
  place.dataset.pos = String(pos);
  $('#res-pos').textContent = `P${pos}`;
  $('#res-pos-total').textContent = `/ ${pad2(res.entries.length)}`;
  $('#res-total').textContent = formatTime(res.player.totalTime);
  $('#res-bestlap').textContent = formatTime(res.player.bestLap);
  $('#res-new-lap').classList.toggle('hidden', !res.newBestLap);
  $('#res-new-race').classList.toggle('hidden', !res.newBestRace);
  $('#res-car').textContent = res.carName;
  const lootParts = [];
  if (res.coinsCollected > 0) lootParts.push(`金币 +${res.coinsCollected}`);
  if (res.nitroCollected > 0) lootParts.push(`氮气补给 ×${res.nitroCollected}`);
  $('#res-loot').textContent = lootParts.length ? ` · ${lootParts.join(' · ')}` : '';

  // 单圈成绩
  const best = res.player.bestLap;
  const lapsEl = $('#res-laps');
  lapsEl.innerHTML = res.player.lapTimes.map((t, i) => {
    const isBest = Math.abs(t - best) < 1e-6;
    return `<span class="${isBest ? 'best' : ''}"><i>L${i + 1}</i><b>${formatTime(t)}</b></span>`;
  }).join('');

  // 最终排名表
  const body = $('#res-body');
  body.innerHTML = '';
  res.entries.forEach((e) => {
    const tr = document.createElement('tr');
    const classes = [];
    if (e.isPlayer) classes.push('is-player');
    if (e.position === 1) classes.push('is-winner');
    tr.className = classes.join(' ');
    const name = e.isPlayer ? '你' : e.name;
    const timeText = e.position === 1 ? formatTime(e.totalTime) : `+${e.gap.toFixed(3)}`;
    tr.innerHTML = `
      <td class="res-pos-cell">${pad2(e.position)}</td>
      <td><div class="driver-cell"><span class="driver-dot" style="--team:${e.color}"></span><span>${name}</span>${e.isPlayer ? '<span class="you-tag">YOU</span>' : ''}</div></td>
      <td class="team-cell">${e.team}</td>
      <td class="time-cell ${e.position === 1 ? 'best-time' : ''}">${formatTime(e.bestLap)}</td>
      <td class="time-cell ${e.position === 1 ? 'best-time' : ''}" title="${formatTime(e.totalTime)}">${timeText}</td>`;
    body.appendChild(tr);
  });
  results.scrollTop = 0;
  results.classList.remove('hidden');
}

function onFinish(res) {
  lastFinishedDifficulty = res.difficulty || game.difficulty;
  renderResults(res);
  submissionSeq++;
  const seq = submissionSeq;
  const ticketPromise = raceTicketPromise;
  void submitOnlineResult(res, ticketPromise, seq);
}

// ---------------------------------------------------------------------------
// Online layer: identity, leaderboard, profile and result submission
// ---------------------------------------------------------------------------
const AVATAR_PALETTE = [
  ['#d7ff3f', '#67e6d4'], ['#f6eddf', '#a8c4ff'], ['#ffb37b', '#ff6d67'],
  ['#b6a0ff', '#63d9ff'], ['#ffd76a', '#ff8a58'], ['#7cf2cf', '#5e9eff'],
];
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const msTime = (ms) => (ms == null ? '--:--.---' : formatTime(ms / 1000));
const carNameById = (id) => CAR_MODELS.find((m) => m.id === id)?.name || (id ? String(id).toUpperCase() : '—');
const difficultyLabel = (id) => DIFFICULTIES[id]?.label || id || '职业';

function updateDriverChip() {
  const chip = $('#btn-driver');
  const label = $('#driver-chip-name');
  if (!chip || !label) return;
  const status = api.status;
  chip.classList.remove('is-online', 'is-offline', 'is-connecting');
  chip.classList.add(status === 'online' ? 'is-online' : status === 'offline' ? 'is-offline' : 'is-connecting');
  const name = api.player?.nickname || api.savedNickname() || '';
  if (status === 'online') {
    label.textContent = name || '在线车手';
    chip.title = `在线车手 · ${name || '已连接'} · 点击打开车手档案`;
  } else if (status === 'offline') {
    label.textContent = name || '离线模式';
    chip.title = '排行榜离线 · 当前成绩仅保存在本机 · 点击查看车手档案';
  } else {
    label.textContent = '连接中';
    chip.title = '正在连接排行榜服务…';
  }
}

function initOnlineSession() {
  api.statusListener = () => { syncAccountDataFromServer(); };
  updateDriverChip();
  void api.ensureSession();
}

function applyServerPreferences(prefs) {
  if (!game || !prefs) return;
  const idx = CAR_MODELS.findIndex((m) => m.id === prefs.selectedCar);
  if (idx >= 0 && idx !== game.selectedCar && game.state === 'menu') {
    game.selectCar(idx);
    refreshGarageUI();
  }
  if (DIFFICULTIES[prefs.difficulty]) game.difficulty = prefs.difficulty;
  if (typeof prefs.muted === 'boolean') {
    game.audio.muted = prefs.muted;
    game.audio.setMuted(prefs.muted);
  }
  updateMenuHero();
  syncSoundUI();
  saveSettings();
}

/** 每当前后端档案发生变化（登录、升级、改偏好、结算入账）时，把账号数据同步进游戏。 */
function syncAccountDataFromServer() {
  if (!game) return;
  const p = api.player;
  updateDriverChip();
  if (p?.wallet) game.setWallet(p.wallet.coins, p.wallet.totalCollected);
  // 云端档案是个人最快圈速、最佳完赛与战绩的唯一权威来源，登录/刷新后立即同步到首页纪录与本地缓存
  game.syncRecordsFromPlayer(p);
  if (p?.preferences) applyServerPreferences(p.preferences);
  updateMenuHero();
  if (!profileLoading && !profileModal.classList.contains('hidden') && document.activeElement !== $('#profile-name-input')) renderProfile();
}

/** 放弃未完成的在线比赛时，把乐观显示的金币数回滚到服务器账号余额。 */
function syncWalletFromServer() {
  if (!game || api.status !== 'online' || !api.player?.wallet) return;
  game.setWallet(api.player.wallet.coins, api.player.wallet.totalCollected);
  setText($('#wallet-coins'), Number(game.wallet.coins).toLocaleString('en-US'));
}

async function pushPreference(patch) {
  if (!game || api.status !== 'online' || !api.token) return;
  try {
    await api.updatePreferences(patch);
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) updateDriverChip();
    console.warn('[VESPER] 偏好设置云端同步失败:', err?.message || err);
  }
}

function prepareOnlineStrip() {
  const strip = $('#res-online');
  if (!strip) return;
  strip.className = 'res-online is-pending';
  $('#res-online-text').textContent = '正在提交成绩到全球排行榜…';
  $('#btn-res-online-lb').classList.add('hidden');
}

function setOnlineStrip(state, text, showLink = false) {
  const strip = $('#res-online');
  if (!strip) return;
  strip.className = `res-online is-${state}`;
  $('#res-online-text').textContent = text;
  $('#btn-res-online-lb').classList.toggle('hidden', !showLink);
}

async function submitOnlineResult(res, ticketPromise, seq) {
  prepareOnlineStrip();
  let ticket = null;
  try { ticket = await ticketPromise; } catch { ticket = null; }
  if (seq !== submissionSeq) return;
  if (!ticket || !ticket.raceId) {
    setOnlineStrip('offline', '排行榜服务未连接 · 本次成绩已保存在本机，不影响单机游玩。');
    updateDriverChip();
    return;
  }
  const payload = {
    raceId: ticket.raceId,
    trackId: res.trackId || 'costa-rosa',
    carId: res.carId || CAR_MODELS[game.selectedCar].id,
    difficulty: res.difficulty,
    totalTimeMs: Math.round(res.player.totalTime * 1000),
    bestLapMs: Math.round(res.player.bestLap * 1000),
    lapTimesMs: res.player.lapTimes.map((t) => Math.round(t * 1000)),
    placement: res.player.position,
    coinsCollected: res.coinsCollected || 0,
    nitroCollected: res.nitroCollected || 0,
  };
  try {
    const data = await api.finishRace(payload);
    if (seq !== submissionSeq) return;
    game.syncRecordsFromPlayer(api.player);
    const group = difficultyLabel(res.difficulty);
    let text = '成绩已通过校验并写入全球排行榜';
    if (data.records?.race || data.records?.lap) text += ' · 刷新个人最佳';
    if (data.standing?.raceRank != null) text += ` · ${group}组完赛榜第 ${data.standing.raceRank} 名`;
    setOnlineStrip('success', `${text}。`, true);
    updateDriverChip();
  } catch (err) {
    if (seq !== submissionSeq) return;
    if (err instanceof ApiError && (err.status === 0 || err.status === 404 || err.status >= 500)) {
      setOnlineStrip('offline', '排行榜服务暂时不可用 · 本次成绩已保存在本机。');
      updateDriverChip();
    } else {
      const message = err instanceof ApiError ? err.message : '未知错误';
      setOnlineStrip('error', `成绩未被全球排行榜接受：${message}`);
    }
  }
}

function syncLeaderboardControls() {
  $$('[data-lb-diff]').forEach((btn) => btn.classList.toggle('active', btn.dataset.lbDiff === lbDifficulty));
  $$('[data-lb-board]').forEach((btn) => btn.classList.toggle('active', btn.dataset.lbBoard === lbBoard));
  $('#lb-th-primary').classList.toggle('is-sorted', lbBoard === 'race');
  $('#lb-th-secondary').classList.toggle('is-sorted', lbBoard === 'lap');
}

function renderMyStanding(me) {
  const el = $('#lb-my-text');
  const pb = me?.personalBest;
  if (!pb || (pb.bestRaceMs == null && pb.bestLapMs == null)) {
    el.textContent = api.status === 'online'
      ? `你还没有${difficultyLabel(lbDifficulty)}组的在线成绩，发车并冲线后会出现在这里。`
      : '连接排行榜并完成一场比赛后，这里会显示你的个人最佳与排名。';
    return;
  }
  const st = me.standing || {};
  const race = pb.bestRaceMs != null ? `<b>${formatTime(pb.bestRaceMs / 1000)}</b>${pb.bestRaceCar ? `（${escapeHtml(carNameById(pb.bestRaceCar))}）` : ''}` : '<b>—</b>';
  const lap = pb.bestLapMs != null ? `<b>${formatTime(pb.bestLapMs / 1000)}</b>${pb.bestLapCar ? `（${escapeHtml(carNameById(pb.bestLapCar))}）` : ''}` : '<b>—</b>';
  const raceRank = st.raceRank != null ? `<span class="lb-my-rank">#${st.raceRank}</span>` : '未上榜';
  const lapRank = st.lapRank != null ? `<span class="lb-my-rank">#${st.lapRank}</span>` : '未上榜';
  el.innerHTML = `最佳完赛 ${race} · 完赛榜 ${raceRank}<em>/</em>${st.totalPlayers ?? 0} 人<em>·</em>最快圈 ${lap} · 最快圈榜 ${lapRank}`;
}

function renderLeaderboard(data, meResult) {
  lbData = data;
  const statusEl = $('#lb-status');
  statusEl.className = 'lb-status is-online';
  statusEl.innerHTML = `<i></i><span>已连接 · ${data.total} 位车手</span>`;
  const body = $('#lb-body');
  const empty = $('#lb-empty');
  const meId = api.player?.id;
  const entries = data.entries || [];
  body.innerHTML = entries.map((entry) => {
    let hash = 0;
    for (const ch of String(entry.playerId)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const pal = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
    const initial = Array.from(String(entry.driverName || '?').trim())[0] || '?';
    const isMe = meId && entry.playerId === meId;
    const cls = ['lb-row', entry.rank <= 3 ? `top-${entry.rank}` : '', isMe ? 'is-me' : ''].filter(Boolean).join(' ');
    return `<tr class="${cls}">
      <td><span class="lb-rank">${pad2(entry.rank)}</span></td>
      <td><div class="lb-driver"><span class="lb-avatar" style="--av-a:${pal[0]};--av-b:${pal[1]}">${escapeHtml(initial)}</span><span>${escapeHtml(entry.driverName)}</span>${isMe ? '<span class="you-tag">YOU</span>' : ''}</div></td>
      <td class="lb-team">${escapeHtml(carNameById(entry.carId))}</td>
      <td class="lb-time ${data.board === 'race' ? 'is-metric' : ''}">${msTime(entry.bestRaceMs)}</td>
      <td class="lb-time ${data.board === 'lap' ? 'is-metric' : ''}">${msTime(entry.bestLapMs)}</td>
    </tr>`;
  }).join('');
  if (entries.length === 0) {
    empty.className = 'lb-empty';
    empty.innerHTML = '<strong>还没有车手在这里留下成绩</strong>成为第一位完成三圈竞速并写入全球排行榜的暮光车手。';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
  }
  if (meResult) renderMyStanding(meResult);
  else $('#lb-my-text').textContent = '连接排行榜并完成一场比赛后，这里会显示你的个人最佳与排名。';
}

function renderLeaderboardError(err) {
  lbData = null;
  const statusEl = $('#lb-status');
  statusEl.className = 'lb-status is-offline';
  statusEl.innerHTML = '<i></i><span>服务未连接</span>';
  $('#lb-body').innerHTML = '';
  const empty = $('#lb-empty');
  empty.className = 'lb-empty is-error';
  const message = err instanceof ApiError ? err.message : '请稍后再试';
  empty.innerHTML = `<strong>排行榜暂时无法连接</strong>${escapeHtml(message)}<br>你的单机比赛与本地圈速纪录不受影响。`;
  empty.classList.remove('hidden');
  $('#lb-my-text').textContent = '离线状态下无法读取在线排名，恢复连接后点击刷新即可。';
  updateDriverChip();
}

async function loadLeaderboard() {
  const req = ++lbRequestId;
  const refreshBtn = $('#btn-lb-refresh');
  refreshBtn.disabled = true;
  refreshBtn.classList.add('is-spinning');
  const statusEl = $('#lb-status');
  statusEl.className = 'lb-status is-loading';
  statusEl.innerHTML = '<i></i><span>正在同步…</span>';
  const needsClear = !lbData || lbData.difficulty !== lbDifficulty || lbData.board !== lbBoard;
  if (needsClear) {
    $('#lb-body').innerHTML = '';
    const empty = $('#lb-empty');
    empty.className = 'lb-empty';
    empty.innerHTML = '<strong>正在读取排行榜…</strong>正在从赛道数据中心获取最新成绩';
    empty.classList.remove('hidden');
    $('#lb-my-text').textContent = '正在同步你的个人最佳成绩…';
  }
  try {
    const [boardResult, meResult] = await Promise.allSettled([
      api.getLeaderboard({ difficulty: lbDifficulty, board: lbBoard, limit: 20 }),
      api.getMyStanding(lbDifficulty),
    ]);
    if (req !== lbRequestId) return;
    if (boardResult.status === 'rejected') throw boardResult.reason;
    renderLeaderboard(boardResult.value, meResult.status === 'fulfilled' ? meResult.value : null);
    updateDriverChip();
  } catch (err) {
    if (req !== lbRequestId) return;
    renderLeaderboardError(err);
  } finally {
    if (req === lbRequestId) {
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('is-spinning');
    }
  }
}

function openLeaderboard({ difficulty, board } = {}) {
  if (!game) return;
  if (difficulty && DIFFICULTIES[difficulty]) lbDifficulty = difficulty;
  if (board === 'race' || board === 'lap') lbBoard = board;
  syncLeaderboardControls();
  leaderboardModal.classList.remove('hidden');
  void loadLeaderboard();
  setTimeout(() => $('#btn-leaderboard-close')?.focus({ preventScroll: true }), 30);
}

function closeLeaderboard() {
  leaderboardModal.classList.add('hidden');
  lbRequestId++;
}

function setProfileMessage(text, tone = '') {
  const el = $('#profile-msg');
  el.textContent = text;
  el.className = `profile-msg${tone ? ` is-${tone}` : ''}`;
}

function setAuthMessage(text, tone = '') {
  const el = $('#auth-msg');
  if (!el) return;
  el.textContent = text;
  el.className = `auth-msg${tone ? ` is-${tone}` : ''}`;
}

function setAuthTab(mode) {
  if (mode !== 'register') mode = 'login';
  $('#login-form').classList.toggle('hidden', mode !== 'login');
  $('#register-form').classList.toggle('hidden', mode !== 'register');
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    const active = btn.dataset.authTab === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  setAuthMessage('');
}

function openAuthForms(mode) {
  $('#account-guest-forms').classList.remove('hidden');
  setAuthTab(mode);
  setTimeout(() => $(mode === 'register' ? '#register-username' : '#login-username')?.focus({ preventScroll: true }), 30);
}

function closeAuthForms() {
  $('#account-guest-forms')?.classList.add('hidden');
  setAuthMessage('');
}

function setAuthBusy(busy) {
  authBusy = busy;
  document.querySelectorAll('.account-field input, #btn-login-submit, #btn-register-submit, #btn-logout').forEach((el) => { el.disabled = busy; });
  $('#btn-logout').textContent = busy ? '正在退出…' : '退出登录';
  $('#btn-login-submit b').textContent = busy ? '正在登录…' : '登录并同步存档';
  $('#btn-register-submit b').textContent = busy ? '正在创建账号…' : '创建正式账号';
}

function renderAccountPanel(p, online) {
  const registered = p?.kind === 'registered';
  const panel = $('#account-panel');
  panel.classList.toggle('is-registered', registered);
  panel.classList.toggle('is-guest', !registered);
  $('#account-bound').classList.toggle('hidden', !registered);
  $('#account-guest-bar').classList.toggle('hidden', registered);
  if (registered) {
    $('#account-guest-forms').classList.add('hidden');
    $('#account-username').textContent = `@${p.username}`;
    const note = $('#account-bound .account-bound-info small');
    note.textContent = online
      ? '云端存档已开启 · 金币资产、完赛战绩、个人最佳、最近比赛与偏好设置均保存在 MySQL'
      : '当前离线 · 账号数据已保存在服务器，重新连接后继续同步金币、战绩与偏好设置';
  }
}

function renderProfile() {
  if (!game) return;
  const p = api.player;
  const online = api.status === 'online';
  const name = p?.nickname || api.savedNickname() || '';
  $('#profile-title').innerHTML = `${escapeHtml(name || '车手档案')}<span>。</span>`;
  $('#profile-avatar').textContent = Array.from(name)[0]?.toUpperCase() || '车';
  const statusLine = $('#profile-status-line');
  if (online) {
    statusLine.textContent = p?.kind === 'registered'
      ? `正式车手 @${p.username} · 在线档案已同步，每一场比赛都会自动写入排行榜。`
      : '游客车手 · 云端档案已同步，无需注册即可参赛，每一场完赛成绩都会自动提交。';
  } else if (api.status === 'connecting') {
    statusLine.textContent = '正在连接排行榜服务并同步你的车手档案…';
  } else {
    statusLine.textContent = '离线模式 · 排行榜服务暂时无法连接，当前比赛成绩只保存在本机，恢复连接后可继续同步。';
  }
  renderAccountPanel(p, online);
  const input = $('#profile-name-input');
  if (document.activeElement !== input) input.value = name;
  input.disabled = profileLoading || api.status === 'connecting';
  $('#btn-save-name').disabled = profileLoading || !online;
  const local = game.records || {};
  const fallbackRaces = local.races || 0, fallbackWins = local.wins || 0;
  $('#profile-races').textContent = String(p?.stats?.races ?? fallbackRaces);
  $('#profile-wins').textContent = String(p?.stats?.wins ?? fallbackWins);
  $('#profile-coins').textContent = Number(p?.wallet?.coins ?? game.wallet?.coins ?? 0).toLocaleString('en-US');
  const bestRaceMs = p?.stats?.bestRaceMs ?? (local.bestRace != null ? Math.round(local.bestRace * 1000) : null);
  const bestLapMs = p?.stats?.bestLapMs ?? (local.bestLap != null ? Math.round(local.bestLap * 1000) : null);
  $('#profile-best-race').textContent = msTime(bestRaceMs);
  $('#profile-best-lap').textContent = msTime(bestLapMs);
  $('#btn-profile-retry').classList.toggle('hidden', online || api.status === 'connecting');
  const list = $('#profile-recent-list');
  if (profileLoading) {
    list.innerHTML = '<div class="profile-empty">正在同步在线战绩…</div>';
  } else if (!profileRecent || profileRecent.length === 0) {
    list.innerHTML = `<div class="profile-empty">${online ? '还没有在线完赛记录。完成一场三圈比赛后，成绩会自动同步到这里。' : '离线状态下无法读取最近战绩。'}</div>`;
  } else {
    list.innerHTML = profileRecent.map((r) => {
      const date = new Date(r.createdAt);
      const dateText = Number.isNaN(date.getTime()) ? '' : `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
      return `<div class="profile-recent-row pos-${r.placement}">
        <span class="profile-recent-pos">P${r.placement}</span>
        <span class="profile-recent-main">${escapeHtml(carNameById(r.carId))}<small>${escapeHtml(difficultyLabel(r.difficulty))}组 · 赤霞湾环道 · 最快圈 ${msTime(r.bestLapMs)}${r.coinsCollected > 0 ? ` · 金币 +${r.coinsCollected}` : ''}</small></span>
        <span class="profile-recent-time">${formatTime(r.totalTimeMs / 1000)}</span>
        <span class="profile-recent-date">${dateText}</span>
      </div>`;
    }).join('');
  }
}

async function refreshProfileData() {
  const req = ++profileRequestId;
  profileLoading = true;
  renderProfile();
  try {
    if (api.status !== 'online') await api.ensureSession(false);
    if (req !== profileRequestId) return;
    if (api.status !== 'online') {
      profileLoading = false;
      profileRecent = [];
      renderProfile();
      updateDriverChip();
      return;
    }
    const data = await api.getMyData();
    if (req !== profileRequestId) return;
    profileLoading = false;
    profileRecent = (data.recentRaces || []).slice(0, 6);
    renderProfile();
    setProfileMessage(data.player?.kind === 'guest' ? '游客档案已同步 · 注册正式账号可把金币与全部数据绑定到账号' : '在线档案已同步 · 金币、战绩与偏好均为最新', 'success');
    updateDriverChip();
  } catch (err) {
    if (req !== profileRequestId) return;
    profileLoading = false;
    profileRecent = [];
    renderProfile();
    setProfileMessage(err instanceof ApiError && err.status === 0 ? '无法连接排行榜服务，请检查网络后重试' : (err instanceof ApiError ? err.message : '读取在线档案失败'), 'error');
    updateDriverChip();
  }
}

function openProfile() {
  if (!game) return;
  profileModal.classList.remove('hidden');
  profileRecent = null;
  profileLoading = false;
  setProfileMessage('');
  closeAuthForms();
  if (api.status === 'online' || api.status === 'connecting' || api.status === 'idle') {
    void refreshProfileData();
  } else {
    profileRecent = [];
    profileRequestId++;
    renderProfile();
  }
  setTimeout(() => $('#btn-profile-close')?.focus({ preventScroll: true }), 30);
}

function closeProfile() {
  profileModal.classList.add('hidden');
  profileRequestId++;
  $('#profile-name-input')?.blur();
}

async function saveProfileName() {
  const input = $('#profile-name-input');
  const btn = $('#btn-save-name');
  const nickname = input.value.trim().replace(/\s+/g, ' ');
  const length = Array.from(nickname).length;
  if (length < 2 || length > 16) {
    setProfileMessage('昵称长度需在 2–16 个字符之间', 'error');
    input.focus();
    return;
  }
  if (/[<>\u0000-\u001f\u007f]/.test(nickname)) {
    setProfileMessage('昵称包含不支持的字符', 'error');
    return;
  }
  if (api.status !== 'online') {
    setProfileMessage('当前离线，重新连接排行榜后才能修改昵称', 'error');
    return;
  }
  if (nickname === api.player?.nickname) {
    setProfileMessage('昵称没有变化', '');
    return;
  }
  btn.disabled = true;
  setProfileMessage('正在保存昵称…', '');
  try {
    const player = await api.rename(nickname);
    input.value = player.nickname;
    renderProfile();
    setProfileMessage('昵称已更新，之后的排行榜与战绩会显示新名字。', 'success');
    updateDriverChip();
  } catch (err) {
    setProfileMessage(err instanceof ApiError ? err.message : '保存失败，请稍后再试', 'error');
  } finally {
    btn.disabled = profileLoading || api.status !== 'online';
  }
}

// ---------------------------------------------------------------------------
// 正式账号：注册（游客升级）/ 登录 / 退出与全量存档同步
// ---------------------------------------------------------------------------
async function handleLoginSubmit(event) {
  event.preventDefault();
  if (authBusy) return;
  const username = $('#login-username').value.trim().toLowerCase();
  const password = $('#login-password').value;
  if (!username || !password) {
    setAuthMessage('请输入用户名和密码', 'error');
    return;
  }
  game.audio.init();
  game.audio.uiClick();
  setAuthBusy(true);
  setAuthMessage('正在验证账号并恢复云端存档…');
  try {
    const player = await api.login(username, password);
    $('#login-password').value = '';
    profileRecent = null;
    setAuthBusy(false);
    updateDriverChip();
    await refreshProfileData();
    setProfileMessage(`欢迎回来，${player.nickname}！金币资产、战绩、个人最佳与偏好设置已从账号恢复。`, 'success');
  } catch (err) {
    setAuthBusy(false);
    setAuthMessage(err instanceof ApiError ? err.message : '登录失败，请检查网络后重试', 'error');
  }
}

async function handleRegisterSubmit(event) {
  event.preventDefault();
  if (authBusy) return;
  const username = $('#register-username').value.trim().toLowerCase();
  const password = $('#register-password').value;
  const confirm = $('#register-confirm').value;
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    setAuthMessage('用户名需为 3–20 位小写字母、数字或下划线', 'error');
    $('#register-username').focus();
    return;
  }
  if (password.length < 8 || password.length > 72) {
    setAuthMessage('密码长度需为 8–72 位，建议混合字母与数字', 'error');
    $('#register-password').focus();
    return;
  }
  if (password !== confirm) {
    setAuthMessage('两次输入的密码不一致，请重新确认', 'error');
    $('#register-confirm').focus();
    return;
  }
  game.audio.init();
  game.audio.uiClick();
  setAuthBusy(true);
  const wasGuest = api.player?.kind === 'guest';
  setAuthMessage(wasGuest ? '正在创建正式账号并迁移当前游客的全部数据…' : '正在创建正式账号…');
  try {
    const player = await api.register({ username, password, nickname: api.player?.nickname });
    $('#register-password').value = '';
    $('#register-confirm').value = '';
    profileRecent = null;
    setAuthBusy(false);
    updateDriverChip();
    await refreshProfileData();
    setProfileMessage(
      wasGuest
        ? `正式账号 @${player.username} 已创建并绑定 · 游客阶段的金币、战绩、个人最佳与偏好全部保留。`
        : `正式账号 @${player.username} 已创建 · 云端存档已开启。`,
      'success',
    );
  } catch (err) {
    setAuthBusy(false);
    setAuthMessage(err instanceof ApiError ? err.message : '注册失败，请检查网络后重试', 'error');
  }
}

async function handleLogout() {
  if (authBusy) return;
  game.audio.init();
  game.audio.uiClick();
  setAuthBusy(true);
  closeAuthForms();
  setProfileMessage('正在保存并退出正式账号…');
  try {
    const player = await api.logout();
    if (!player) {
      game.setWallet(0, 0);
      updateMenuHero();
    }
    profileRecent = null;
    setAuthBusy(false);
    await refreshProfileData();
    setProfileMessage('已安全退出正式账号 · 当前为本机的新游客会话，再次登录即可恢复全部云端数据。', 'success');
  } catch (err) {
    setAuthBusy(false);
    setProfileMessage(err instanceof ApiError ? err.message : '退出登录失败，请稍后重试', 'error');
  }
}

// ---------------------------------------------------------------------------
// Sound toggle
// ---------------------------------------------------------------------------
function syncSoundUI() {
  if (!game) return;
  const muted = !!game.audio.muted;
  const btn = $('#btn-sound');
  btn.classList.toggle('is-muted', muted);
  btn.setAttribute('aria-pressed', String(!muted));
  const ps = $('#btn-pause-sound');
  ps.textContent = `音效：${muted ? '关闭' : '开启'}`;
  ps.setAttribute('aria-pressed', String(!muted));
}
function toggleSound() {
  if (!game) return;
  game.audio.init();
  const next = !game.audio.muted;
  game.audio.setMuted(next);
  if (!next) game.audio.uiClick();
  syncSoundUI();
  saveSettings();
  void pushPreference({ muted: next });
}

// ---------------------------------------------------------------------------
// Menu / garage
// ---------------------------------------------------------------------------
function updateMenuHero() {
  if (!game) return;
  const spec = CAR_MODELS[game.selectedCar];
  const rec = game.records;
  const paint = hex(spec.paint);
  $('#record-lap').textContent = rec.bestLap != null ? formatTime(rec.bestLap) : '--:--.---';
  $('#record-note').textContent = rec.races > 0
    ? `已完赛 ${rec.races} 场 · 夺冠 ${rec.wins} 次 · 继续刷新你的暮光纪录`
    : '还没有完赛记录 · 从第一圈开始书写';
  $('#wallet-coins').textContent = Number(game.wallet?.coins || 0).toLocaleString('en-US');
  $('#hero-number').textContent = spec.number;
  $('#hero-car-name').textContent = spec.name;
  $('#hero-car-sub').textContent = `${spec.paintName} · ${spec.klass}`;
  $('#hero-chip').style.background = `linear-gradient(140deg, ${paint}, #101426)`;
  $('#hero-stat-speed').style.width = `${spec.stats.speed}%`;
  $('#hero-stat-handling').style.width = `${spec.stats.handling}%`;
  const mini = $('.mini-stats');
  if (mini) mini.style.setProperty('--car-paint', paint);
  menu.style.setProperty('--car-paint', paint);
  syncDifficultyUI();
  syncSoundUI();
}

function syncDifficultyUI() {
  if (!game) return;
  $$('[data-diff]').forEach((btn) => {
    const active = btn.dataset.diff === game.difficulty;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  const desc = DIFFICULTIES[game.difficulty];
  const el = $('#diff-desc');
  if (el && desc) el.textContent = desc.desc;
}

function setDifficulty(id) {
  if (!game || !DIFFICULTIES[id] || game.difficulty === id) return;
  game.difficulty = id;
  game.audio.uiClick();
  syncDifficultyUI();
  saveSettings();
  void pushPreference({ difficulty: id });
}

function buildGarage() {
  const list = $('#car-list');
  list.innerHTML = '';
  CAR_MODELS.forEach((spec, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'car-option';
    btn.dataset.carIndex = String(i);
    btn.setAttribute('role', 'option');
    btn.style.setProperty('--paint', hex(spec.paint));
    btn.innerHTML = `
      <span class="car-swatch"><i></i></span>
      <span class="car-info">
        <small>0${i + 1} / ${spec.klass}</small>
        <strong>${spec.name}</strong>
        <em>${spec.cn} · ${spec.paintName}</em>
      </span>
      <span class="car-number">${spec.number}</span>`;
    btn.addEventListener('click', () => {
      if (!game) return;
      game.audio.init();
      selectCarInGarage(i);
    });
    list.appendChild(btn);
  });
}

function refreshGarageUI() {
  if (!game) return;
  const spec = CAR_MODELS[game.selectedCar];
  const paint = hex(spec.paint);
  garage.style.setProperty('--car-paint', paint);
  $$('.car-option').forEach((btn) => {
    const active = Number(btn.dataset.carIndex) === game.selectedCar;
    btn.classList.toggle('selected', active);
    btn.setAttribute('aria-selected', String(active));
  });
  $('#garage-name').textContent = spec.name;
  $('#garage-cn').textContent = `${spec.cn} · ${spec.paintName} · ${spec.klass}`;
  $('#garage-desc').textContent = spec.desc;
  for (const key of ['speed', 'accel', 'handling', 'nitro']) {
    const bar = $(`[data-stat="${key}"]`, garage);
    const val = $(`[data-val="${key}"]`, garage);
    if (bar) bar.style.width = `${spec.stats[key]}%`;
    if (val) val.textContent = String(spec.stats[key]);
  }
}

function selectCarInGarage(index) {
  if (!game) return;
  if (index === game.selectedCar) {
    refreshGarageUI();
    return;
  }
  game.selectCar(index);
  game.audio.uiClick();
  refreshGarageUI();
  updateMenuHero();
  saveSettings();
  void pushPreference({ selectedCar: CAR_MODELS[index].id });
}

function openGarage() {
  if (!game || game.state !== 'menu') return;
  menu.classList.add('hidden');
  garage.classList.remove('hidden');
  refreshGarageUI();
  game.audio.uiClick();
}

function closeGarage() {
  garage.classList.add('hidden');
  menu.classList.remove('hidden');
  updateMenuHero();
  saveSettings();
}

function openHelp() {
  if (!game) return;
  if (game.state === 'racing' || game.state === 'countdown') game.pause();
  helpModal.classList.remove('hidden');
}

function closeHelp() {
  helpModal.classList.add('hidden');
}

function startRace() {
  if (!game) return;
  game.audio.init();
  game.audio.uiClick();
  syncWalletFromServer();
  const spec = CAR_MODELS[game.selectedCar];
  submissionSeq++;
  // 发车同时向后端申请一次性赛事票据；不阻塞倒计时，断网时自动降级为离线成绩。
  raceTicketPromise = api.beginRace({ trackId: 'costa-rosa', carId: spec.id, difficulty: game.difficulty, laps: 3 })
    .catch((err) => { console.warn('[VESPER] 在线赛事票据申请失败，本次将使用离线成绩:', err?.message || err); return null; });
  game.startRace({ carIndex: game.selectedCar, difficulty: game.difficulty });
  saveSettings();
}

function restartRace() {
  if (!game) return;
  game.audio.init();
  syncWalletFromServer();
  const spec = CAR_MODELS[game.selectedCar];
  submissionSeq++;
  raceTicketPromise = api.beginRace({ trackId: 'costa-rosa', carId: spec.id, difficulty: game.difficulty, laps: 3 })
    .catch((err) => { console.warn('[VESPER] 在线赛事票据申请失败，本次将使用离线成绩:', err?.message || err); return null; });
  game.restartRace();
  saveSettings();
}

// ---------------------------------------------------------------------------
// HUD frame update
// ---------------------------------------------------------------------------
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

function updateHud(g) {
  const st = g.getHudState();
  setText($('#hud-pos'), pad2(st.position));
  setText($('#hud-total'), pad2(st.totalCars));
  setText($('#hud-lap'), String(st.lap));
  setText($('#hud-laptime'), formatTime(st.lapTime));
  setText($('#hud-totaltime'), formatTime(st.raceTime));
  setText($('#hud-best'), st.bestLap != null ? `最快圈 ${formatTime(st.bestLap)}` : '最快圈 --:--.---');
  const speedText = String(Math.max(0, Math.min(999, st.speedKmh))).padStart(3, '0');
  setText($('#hud-speed'), speedText);
  setText($('#hud-gear'), String(st.gear));
  setText($('#hud-coins'), Number(st.coins || 0).toLocaleString('en-US'));
  const pct = Math.round(Math.max(0, Math.min(1, st.speedRatio)) * 1000) / 10;
  if (pct !== gaugeShown) {
    gaugeShown = pct;
    gaugeProgress.setAttribute('stroke-dasharray', `${pct} 100`);
  }
  const nitroRaw = Math.max(0, Number(st.nitro) || 0);
  const nitro = Math.min(1, nitroRaw);
  const np = Math.round(nitroRaw * 100);
  setText(boostPct, `${np}%`);
  boostFill.style.width = `${(nitro * 100).toFixed(1)}%`;
  const boosting = st.boosting && g.state === 'racing';
  app.classList.toggle('is-boosting', boosting);
  boostMeter.classList.toggle('is-boosting', boosting);
  boostMeter.classList.toggle('is-depleted', nitro < 0.04);
  boostMeter.classList.toggle('is-overcharged', nitroRaw > 1.001);
  wrongWayEl.classList.toggle('show', g.state === 'racing' && st.wrongWay);
  driftEl.classList.toggle('show', g.state === 'racing' && st.drifting && nitroRaw < 1.299);
  speedo.classList.toggle('is-fast', st.speedKmh > 180);
}

function onFrame(dt, g) {
  if (g.state === 'countdown' || g.state === 'racing' || g.state === 'paused') {
    updateHud(g);
    if (g.state !== 'paused') drawMinimap(g);
  }
}

// ---------------------------------------------------------------------------
// Minimap (canvas 2D overlay)
// ---------------------------------------------------------------------------
const MAP_W = 440, MAP_H = 310;
const mapBase = document.createElement('canvas');
mapBase.width = MAP_W; mapBase.height = MAP_H;
let mapTransform = null;

function buildMapBase(g) {
  const ctx = mapBase.getContext('2d');
  ctx.clearRect(0, 0, MAP_W, MAP_H);
  const tr = g.track;
  const dx = tr.maxX - tr.minX, dz = tr.maxZ - tr.minZ;
  const padX = 42, padTop = 24, padBottom = 28;
  const scale = Math.min((MAP_W - padX * 2) / dx, (MAP_H - padTop - padBottom) / dz);
  const cx = (tr.minX + tr.maxX) / 2, cz = (tr.minZ + tr.maxZ) / 2;
  const map = (x, z) => [MAP_W / 2 + (x - cx) * scale, MAP_H / 2 + (z - cz) * scale];
  mapTransform = { map, scale };
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= tr.M; i += 8) {
    const k = i % tr.M;
    const [mx, my] = map(tr.x[k], tr.z[k]);
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  // 外发光暗影
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 13; ctx.stroke();
  // 路肩描边
  ctx.strokeStyle = 'rgba(247,243,234,0.2)'; ctx.lineWidth = 6.5; ctx.stroke();
  ctx.strokeStyle = '#f5ecdf'; ctx.lineWidth = 2.7; ctx.stroke();
  // 起点线（柠檬绿）
  const f = tr.frameAt(0, {});
  const [sx1, sy1] = map(f.x + f.rx * (-ROAD_HALF - 1.6), f.z + f.rz * (-ROAD_HALF - 1.6));
  const [sx2, sy2] = map(f.x + f.rx * (ROAD_HALF + 1.6), f.z + f.rz * (ROAD_HALF + 1.6));
  ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(sx2, sy2);
  ctx.strokeStyle = '#0b0d13'; ctx.lineWidth = 5.5; ctx.stroke();
  ctx.strokeStyle = '#d7ff3f'; ctx.lineWidth = 2.6; ctx.stroke();
  // 起点小白点
  ctx.beginPath(); ctx.arc(sx2, sy2, 2.6, 0, Math.PI * 2); ctx.fillStyle = '#fff8ec'; ctx.fill();
  ctx.restore();
}

function drawMinimap(g) {
  if (!g.track || !mapTransform) return;
  const { map } = mapTransform;
  mapCtx.clearRect(0, 0, MAP_W, MAP_H);
  mapCtx.drawImage(mapBase, 0, 0);
  // 对手
  for (const ai of g.ais) {
    if (!ai.root.visible) continue;
    const [x, y] = map(ai.x, ai.z);
    mapCtx.beginPath(); mapCtx.arc(x, y, 6.2, 0, Math.PI * 2);
    mapCtx.fillStyle = 'rgba(5,7,14,0.9)'; mapCtx.fill();
    mapCtx.beginPath(); mapCtx.arc(x, y, 4.2, 0, Math.PI * 2);
    mapCtx.fillStyle = hex(ai.rival.paint); mapCtx.fill();
  }
  // 玩家：带方向的亮色箭头
  const p = g.player;
  if (p) {
    const [x, y] = map(p.x, p.z);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = -fz, rz = fx;
    const tipX = x + fx * 12.5, tipY = y + fz * 12.5;
    const bx = x - fx * 7.5, by = y - fz * 7.5;
    const lx = bx + rx * 7.5, ly = by + rz * 7.5;
    const qx = bx - rx * 7.5, qy = by - rz * 7.5;
    mapCtx.save();
    mapCtx.shadowColor = 'rgba(215,255,63,0.9)'; mapCtx.shadowBlur = 12;
    mapCtx.beginPath(); mapCtx.moveTo(tipX, tipY); mapCtx.lineTo(lx, ly); mapCtx.lineTo(bx, by); mapCtx.lineTo(qx, qy); mapCtx.closePath();
    mapCtx.fillStyle = '#d7ff3f'; mapCtx.fill();
    mapCtx.shadowBlur = 0;
    mapCtx.strokeStyle = '#0b0d13'; mapCtx.lineWidth = 2; mapCtx.lineJoin = 'round'; mapCtx.stroke();
    mapCtx.restore();
  }
}

// ---------------------------------------------------------------------------
// Inputs: keyboard + touch
// ---------------------------------------------------------------------------
const KEYMAP = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'backward', ArrowDown: 'backward',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake',
  ShiftLeft: 'nitro', ShiftRight: 'nitro',
};

window.addEventListener('keydown', (e) => {
  if (!game) return;
  const target = e.target;
  const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
  if (isTyping) {
    if (e.code === 'Escape') { e.preventDefault(); target.blur(); closeProfile(); }
    return;
  }
  const playState = game.state === 'racing' || game.state === 'countdown';
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (!leaderboardModal.classList.contains('hidden')) { closeLeaderboard(); e.preventDefault(); return; }
    if (!profileModal.classList.contains('hidden')) { closeProfile(); e.preventDefault(); return; }
    if (!helpModal.classList.contains('hidden')) { closeHelp(); e.preventDefault(); return; }
    if (!garage.classList.contains('hidden')) { closeGarage(); e.preventDefault(); return; }
    if (game.state === 'paused') { game.resume(); e.preventDefault(); return; }
    if (playState) { if (!e.repeat) game.pause(); e.preventDefault(); return; }
    return;
  }
  if (e.code === 'KeyM') {
    if (!e.repeat) toggleSound();
    return;
  }
  if (e.code === 'KeyR') {
    if (!e.repeat && game.state === 'racing') game.resetPlayerToTrack();
    return;
  }
  if (!garage.classList.contains('hidden') && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    if (!e.repeat) {
      const dir = e.code === 'ArrowRight' ? 1 : -1;
      const next = (game.selectedCar + dir + CAR_MODELS.length) % CAR_MODELS.length;
      game.audio.init();
      selectCarInGarage(next);
    }
    e.preventDefault();
    return;
  }
  const action = KEYMAP[e.code];
  if (!action) return;
  const modalOpen = !leaderboardModal.classList.contains('hidden') || !profileModal.classList.contains('hidden') || !helpModal.classList.contains('hidden');
  if (playState && !modalOpen) {
    e.preventDefault();
    game.input[action] = true;
  }
}, { passive: false });

window.addEventListener('keyup', (e) => {
  if (!game) return;
  const action = KEYMAP[e.code];
  if (action) game.input[action] = false;
});

window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && (game.state === 'racing' || game.state === 'countdown')) game.pause();
});

function bindTouchControls() {
  $$('.touch-btn').forEach((btn) => {
    const action = btn.dataset.action;
    const press = (e) => {
      if (!game) return;
      const playState = game.state === 'racing' || game.state === 'countdown';
      if (!playState) return;
      e.preventDefault();
      game.input[action] = true;
      btn.classList.add('active');
      try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    const release = (e) => {
      if (game && action) game.input[action] = false;
      btn.classList.remove('active');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

// ---------------------------------------------------------------------------
// Button wiring
// ---------------------------------------------------------------------------
function wireEvents() {
  $('#btn-start').addEventListener('click', startRace);
  $('#btn-garage').addEventListener('click', openGarage);
  $('#btn-garage-back').addEventListener('click', closeGarage);
  $('#btn-garage-start').addEventListener('click', startRace);
  $('#btn-help').addEventListener('click', openHelp);
  $('#btn-help-close').addEventListener('click', closeHelp);
  $('#btn-help-ok').addEventListener('click', () => { closeHelp(); game.audio.uiClick(); });
  helpModal.addEventListener('pointerdown', (e) => { if (e.target === helpModal) closeHelp(); });
  $('#btn-sound').addEventListener('click', toggleSound);
  $('#btn-quality').addEventListener('click', () => {
    if (!game) return;
    game.audio.uiClick();
    game.postfx.cycleQuality();
  });
  $('#btn-pause-sound').addEventListener('click', toggleSound);
  $('#btn-pause').addEventListener('click', () => game.pause());
  $('#btn-resume').addEventListener('click', () => { game.audio.uiClick(); game.resume(); });
  $('#btn-restart').addEventListener('click', restartRace);
  $('#btn-exit').addEventListener('click', () => { game.audio.uiClick(); game.enterMenuMode(); });
  $('#btn-again').addEventListener('click', () => { game.audio.uiClick(); restartRace(); });
  $('#btn-results-garage').addEventListener('click', () => { game.enterMenuMode(); openGarage(); });
  $('#btn-results-menu').addEventListener('click', () => { game.audio.uiClick(); game.enterMenuMode(); });
  $('#btn-driver').addEventListener('click', () => { game.audio.init(); game.audio.uiClick(); openProfile(); });
  $('#btn-leaderboard').addEventListener('click', () => { game.audio.init(); game.audio.uiClick(); openLeaderboard({ difficulty: game.difficulty, board: 'race' }); });
  $('#btn-res-online-lb').addEventListener('click', () => { game.audio.uiClick(); openLeaderboard({ difficulty: lastFinishedDifficulty, board: 'race' }); });
  // Leaderboard modal
  $('#btn-leaderboard-close').addEventListener('click', closeLeaderboard);
  leaderboardModal.addEventListener('pointerdown', (e) => { if (e.target === leaderboardModal) closeLeaderboard(); });
  $$('[data-lb-diff]').forEach((btn) => btn.addEventListener('click', () => {
    if (lbDifficulty === btn.dataset.lbDiff) return;
    lbDifficulty = btn.dataset.lbDiff;
    lbData = null;
    syncLeaderboardControls();
    game.audio.uiClick();
    void loadLeaderboard();
  }));
  $$('[data-lb-board]').forEach((btn) => btn.addEventListener('click', () => {
    if (lbBoard === btn.dataset.lbBoard) return;
    lbBoard = btn.dataset.lbBoard;
    lbData = null;
    syncLeaderboardControls();
    game.audio.uiClick();
    void loadLeaderboard();
  }));
  $('#btn-lb-refresh').addEventListener('click', () => { game.audio.init(); game.audio.uiClick(); void loadLeaderboard(); });
  // Driver profile modal
  $('#btn-profile-close').addEventListener('click', closeProfile);
  profileModal.addEventListener('pointerdown', (e) => { if (e.target === profileModal) closeProfile(); });
  $('#btn-show-login').addEventListener('click', () => { game.audio.uiClick(); openAuthForms('login'); });
  $('#btn-show-register').addEventListener('click', () => { game.audio.uiClick(); openAuthForms('register'); });
  $$('[data-auth-tab]').forEach((btn) => btn.addEventListener('click', () => {
    game.audio.uiClick();
    setAuthTab(btn.dataset.authTab);
    $(btn.dataset.authTab === 'register' ? '#register-username' : '#login-username')?.focus({ preventScroll: true });
  }));
  $('#login-form').addEventListener('submit', (e) => { void handleLoginSubmit(e); });
  $('#register-form').addEventListener('submit', (e) => { void handleRegisterSubmit(e); });
  $('#btn-logout').addEventListener('click', () => { void handleLogout(); });
  $('#btn-save-name').addEventListener('click', () => { game.audio.uiClick(); void saveProfileName(); });
  $('#profile-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void saveProfileName(); }
  });
  $('#btn-profile-retry').addEventListener('click', () => { game.audio.uiClick(); void refreshProfileData(); });
  $('#btn-profile-lb').addEventListener('click', () => {
    game.audio.uiClick();
    closeProfile();
    openLeaderboard({ difficulty: game.difficulty, board: 'race' });
  });
  $$('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => { if (game) { game.audio.init(); setDifficulty(btn.dataset.diff); } });
  });
  window.addEventListener('resize', () => {
    if (!game) return;
    game.resize(window.innerWidth, window.innerHeight);
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function showFatal(message) {
  loading.classList.remove('done');
  loading.innerHTML = `<div class="loading-inner"><div class="loading-mark"><span></span><span></span></div><div class="loading-brand">VESPER</div><div class="loading-sub" style="letter-spacing:.08em;max-width:520px;line-height:1.8">${message}</div></div>`;
}

function boot() {
  buildGaugeTicks();
  if (window.matchMedia('(hover: none), (pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches)) {
    app.classList.add('is-touch');
  }
  try {
    game = new Game(canvas, { onState, onCountdown, onFinish, onLapComplete, onToast, onImpact, onPickup, onFrame });
    game.postfx.onQuality((nameKey, preset) => {
      const btn = $('#btn-quality');
      if (!btn) return;
      const label = preset?.label || 'DIRECT';
      btn.textContent = label;
      btn.dataset.quality = nameKey;
      btn.setAttribute('aria-label', `当前渲染画质 ${label}，点击切换`);
      btn.title = `渲染画质：${label} · 点击切换（?quality=cinematic|high|balanced|performance|off 可固定）`;
    });
  } catch (err) {
    console.error(err);
    showFatal('无法初始化 3D 渲染。请确认浏览器已开启硬件加速并支持 WebGL 2，然后刷新页面重试。');
    return;
  }
  // 读取上次设置
  game.difficulty = saved.difficulty;
  game.audio.muted = saved.muted;
  if (saved.car !== game.selectedCar) game.selectCar(saved.car);
  currentScene = SCENE_PRESETS[saved.scene] ? saved.scene : DEFAULT_SCENE;
  game.setSceneTheme(currentScene, { instant: true });
  buildSceneSwitcher();
  applySceneUI(currentScene);
  buildGarage();
  buildMapBase(game);
  wireEvents();
  bindTouchControls();
  updateMenuHero();
  onState('menu');
  initOnlineSession();

  requestAnimationFrame(() => {
    game.start();
    loading.classList.add('done');
    setTimeout(() => { if (loading && loading.parentNode) loading.parentNode.removeChild(loading); }, 1000);
  });
  // 调试/自动化测试可读取的入口（不影响玩法）
  window.__VESPER__ = game;
  window.__VESPER_API__ = api;
}

boot();
