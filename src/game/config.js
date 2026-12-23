/**
 * VESPER · 暮星极速 — 游戏数据配置
 * 车辆性能全部在这里调校，视觉与物理读取同一份数据。
 */

export const TOTAL_LAPS = 3;

export const CAR_MODELS = [
  {
    id: 'stratos',
    name: 'STRATOS GT',
    cn: '天穹 GT',
    klass: '均衡型 · 后驱',
    desc: '恰到好处的动力与灵巧底盘，任何弯道都愿意倾听你的方向盘。',
    paint: 0x0a3b78,
    paintName: '午夜蓝金属漆',
    accent: 0xff6a1c,
    number: '07',
    stats: { speed: 82, accel: 80, handling: 82, nitro: 78 },
    physics: {
      maxSpeed: 59.5,
      accel: 14.8,
      brake: 27,
      reverse: 13,
      gripRate: 9.3,
      turnRate: 1.02,
      nitroSpeed: 1.115,
      nitroAccel: 1.65,
    },
  },
  {
    id: 'solaris',
    name: 'SOLARIS R',
    cn: '日冕 R',
    klass: '极速型 · 长轴距',
    desc: '为长直道而生的掠日者。更狂暴的极速，代价是弯前要多留一点耐心。',
    paint: 0x0b0e13,
    paintName: '曜石黑金属漆',
    accent: 0xff6a1c,
    number: '12',
    stats: { speed: 95, accel: 74, handling: 69, nitro: 86 },
    physics: {
      maxSpeed: 63.5,
      accel: 13.2,
      brake: 26,
      reverse: 13,
      gripRate: 8.2,
      turnRate: 0.93,
      nitroSpeed: 1.13,
      nitroAccel: 1.7,
    },
  },
  {
    id: 'noctis',
    name: 'NOCTIS RS',
    cn: '夜隼 RS',
    klass: '操控型 · 短轴距',
    desc: '轻盈、敏锐、短小精悍。在连续弯里像夜色一样贴着弯心滑过。',
    paint: 0x15293f,
    paintName: '钨钢蓝金属漆',
    accent: 0xff6a1c,
    number: '33',
    stats: { speed: 72, accel: 92, handling: 95, nitro: 72 },
    physics: {
      maxSpeed: 56.0,
      accel: 16.2,
      brake: 29,
      reverse: 14,
      gripRate: 10.4,
      turnRate: 1.12,
      nitroSpeed: 1.11,
      nitroAccel: 1.6,
    },
  },
];

/** 对手车队：使用同一车体，不同涂装与号码。 */
export const RIVALS = [
  { name: 'K. RHEA', short: 'RHEA', country: 'ITA', model: 'solaris', paint: 0x571a21, accent: 0xff6a1c, number: '21', skill: 0.965 },
  { name: 'M. DANTE', short: 'DANTE', country: 'ESP', model: 'stratos', paint: 0x7b7f86, accent: 0xff6a1c, number: '09', skill: 0.948 },
  { name: 'A. SOL', short: 'SOL', country: 'BRA', model: 'stratos', paint: 0x142b3c, accent: 0xff6a1c, number: '44', skill: 0.93 },
  { name: 'J. VANTA', short: 'VANTA', country: 'JPN', model: 'noctis', paint: 0xa9a59b, accent: 0xff6a1c, number: '05', skill: 0.918 },
  { name: 'E. NYX', short: 'NYX', country: 'NOR', model: 'solaris', paint: 0x23282e, accent: 0xff6a1c, number: '64', skill: 0.90 },
];

export const DIFFICULTIES = {
  rookie: {
    id: 'rookie',
    label: '新秀',
    en: 'ROOKIE',
    desc: '对手会保留实力，适合熟悉赛道与漂移。',
    pace: 0.80,
    cornerGrip: 0.79,
    rubber: 0.012,
  },
  pro: {
    id: 'pro',
    label: '职业',
    en: 'PRO',
    desc: '势均力敌的轮对轮较量，需要善用氮气与走线。',
    pace: 0.915,
    cornerGrip: 0.905,
    rubber: 0.03,
  },
  legend: {
    id: 'legend',
    label: '传奇',
    en: 'LEGEND',
    desc: '对手几乎没有失误空间，每一圈都逼近极限。',
    pace: 1.0,
    cornerGrip: 1.03,
    rubber: 0.05,
  },
};

// 赛道几何常量（单位：米）
export const ROAD_HALF = 8.6;
export const KERB_WIDTH = 1.05;
export const WALL_LAT = 10.3;
export const CAR_Y = 0.022;

/** 发车格：从起跑线向后（参数 s 减小）排列，玩家位于最后一格。 */
export const GRID = [
  { offset: 10, lateral: -2.45 },
  { offset: 14.5, lateral: 2.45 },
  { offset: 23, lateral: -2.45 },
  { offset: 27.5, lateral: 2.45 },
  { offset: 36, lateral: -2.45 },
  { offset: 40.5, lateral: 2.45 },
];

export const STORAGE_KEY = 'vesper.records.v1';
