/**
 * VESPER · ENVIRONMENT PRESETS
 * Each preset drives the sky shader, lights, fog, road material, terrain palette,
 * city/neon intensity, weather particles and UI accent together.
 * Colours in `theme` ending with "#" are interpolated as THREE.Color values;
 * sunDir/fillDir are vectors; `weather*` values scale the particle systems.
 */
export const SCENE_PRESETS = {
  dusk: {
    id: 'dusk', order: '01', name: '暮色海岸', en: 'GOLDEN COAST',
    desc: '低角度暖橙落日 · 清漆金属反射 · 微湿海岸公路',
    copy: { subtitle: '暮星极速', series: 'DUSK RACING SERIES', lead: '在太阳沉入海平线之前，<br class="desktop-br" />把最后一缕光甩在身后。', time: '18:42', timeLabel: '黄金时刻', timeEn: 'GOLDEN HOUR' },
    ui: { primary: '#31e6ff', primarySoft: '#9ff2ff', secondary: '#ffb454', secondarySoft: '#ffd596', primaryRgb: '49, 230, 255', secondaryRgb: '255, 180, 84' },
    theme: {
      exposure: 1,
      skyTop: '#030612', skyMid: '#152446', skyRose: '#754051', skyHorizon: '#f08b5b', skyGround: '#090a14', skyGlow: '#ff7338', skySun: '#fff3c9',
      cloudLit: '#ff854a', cloudShade: '#263555', cloudAmount: 0.74, sunVisibility: 1, starOpacity: 0.68,
      hemiSky: '#7898c4', hemiGround: '#2b1a19', hemiIntensity: 0.82,
      sunColor: '#ffb26e', sunIntensity: 3.9, sunDir: [0.24, 0.37, -1],
      fillColor: '#547fb0', fillIntensity: 1.3, fillDir: [0.62, 0.46, 1],
      fogColor: '#514456', fogNear: 170, fogFar: 1180, environmentIntensity: 1.02,
      roadRoughness: 0.48, roadMetalness: 0.24, roadClearcoat: 1.0, roadClearcoatRoughness: 0.105, roadEnvMapIntensity: 1.62, roadColor: '#d2dae4',
      roadMode: 'asphalt', environmentKey: 'dusk', terrainKey: 'dusk', mountainFog: 0,
      guardTint: '#ffffff', kerbTint: '#ffffff', vegetationTint: '#ffffff', billboardTint: '#939ba4', billboardBrightness: 1,
      cityEmission: 0.48, cityColor: '#687384', cityEmissiveColor: '#ffffff', neonOpacity: 0,
      mountainTint: '#ffffff',
      weatherRain: 0, weatherSnow: 0, weatherMist: 0, weatherSpray: 1, weatherDust: 1,
    },
  },
  mist: {
    id: 'mist', order: '02', name: '晨雾山路', en: 'MISTY PASS',
    desc: '青灰晨雾 · 淡金低光 · 露水草地与若隐若现的远山',
    copy: { subtitle: '晨雾山径', series: 'FIRST LIGHT · MISTY PASS', lead: '雾气尚未散去，山谷只听见引擎的回声，<br class="desktop-br" />每一道弯都引向更深的晨光。', time: '06:18', timeLabel: '破晓薄雾', timeEn: 'FIRST LIGHT' },
    ui: { primary: '#8cd3cf', primarySoft: '#c9eee6', secondary: '#e8d09b', secondarySoft: '#fff0c9', primaryRgb: '140, 211, 207', secondaryRgb: '232, 208, 155' },
    theme: {
      exposure: 0.96,
      skyTop: '#36566a', skyMid: '#688894', skyRose: '#a7b3ac', skyHorizon: '#edd9a9', skyGround: '#71827f', skyGlow: '#ffe3a1', skySun: '#fff2cc',
      cloudLit: '#f0e4c7', cloudShade: '#6d8791', cloudAmount: 0.68, sunVisibility: 0.3, starOpacity: 0,
      hemiSky: '#b2d5de', hemiGround: '#52665d', hemiIntensity: 0.88,
      sunColor: '#ffe2aa', sunIntensity: 1.85, sunDir: [0.28, 0.2, -1],
      fillColor: '#86aebe', fillIntensity: 0.74, fillDir: [0.62, 0.42, 1],
      fogColor: '#a9bec0', fogNear: 20, fogFar: 385, environmentIntensity: 0.86,
      roadRoughness: 0.54, roadMetalness: 0.12, roadClearcoat: 0.58, roadClearcoatRoughness: 0.2, roadEnvMapIntensity: 0.86, roadColor: '#bfcbca',
      roadMode: 'asphalt', environmentKey: 'mist', terrainKey: 'mist', mountainFog: 1,
      guardTint: '#cbd8d3', kerbTint: '#dde1d2', vegetationTint: '#c3d8ce', billboardTint: '#a4b1aa', billboardBrightness: 0.88,
      cityEmission: 0.06, cityColor: '#8f9e9d', cityEmissiveColor: '#ffe1b0', neonOpacity: 0,
      mountainTint: '#d2dfe1',
      weatherRain: 0, weatherSnow: 0, weatherMist: 1, weatherSpray: 0.55, weatherDust: 0.72,
    },
  },
  rain: {
    id: 'rain', order: '03', name: '雨夜都市', en: 'NEON RAIN',
    desc: '深蓝黑雨夜 · 霓虹青与品红 · 镜面街道与城市光污染',
    copy: { subtitle: '霓虹雨夜', series: 'MIDNIGHT DISTRICT · WET NEON', lead: '霓虹被雨水打碎，倒影铺成另一条赛道，<br class="desktop-br" />这座城市在午夜依然醒着。', time: '23:40', timeLabel: '霓虹雨夜', timeEn: 'NEON AFTER HOURS' },
    ui: { primary: '#36e8ff', primarySoft: '#a1f7ff', secondary: '#ff4fa3', secondarySoft: '#ffa3d1', primaryRgb: '54, 232, 255', secondaryRgb: '255, 79, 163' },
    theme: {
      exposure: 0.86,
      skyTop: '#01030b', skyMid: '#071329', skyRose: '#17203b', skyHorizon: '#30223f', skyGround: '#040710', skyGlow: '#6c2f8e', skySun: '#b8c8ff',
      cloudLit: '#523152', cloudShade: '#070d1d', cloudAmount: 0.56, sunVisibility: 0, starOpacity: 0,
      hemiSky: '#3d6bb8', hemiGround: '#1b1029', hemiIntensity: 0.68,
      sunColor: '#7ba6ff', sunIntensity: 0.72, sunDir: [0.16, 0.55, -1],
      fillColor: '#ff309e', fillIntensity: 1.08, fillDir: [-0.64, 0.34, -0.72],
      fogColor: '#0a1022', fogNear: 56, fogFar: 680, environmentIntensity: 1.42,
      roadRoughness: 0.19, roadMetalness: 0.22, roadClearcoat: 1.0, roadClearcoatRoughness: 0.032, roadEnvMapIntensity: 2.35, roadColor: '#9bb1d0',
      roadMode: 'asphalt', environmentKey: 'rain', terrainKey: 'rain', mountainFog: 1,
      guardTint: '#7691ad', kerbTint: '#8194ad', vegetationTint: '#6684a2', billboardTint: '#d8dcff', billboardBrightness: 1.22,
      cityEmission: 1.16, cityColor: '#7584b5', cityEmissiveColor: '#c1bfff', neonOpacity: 1,
      mountainTint: '#9aa6c4',
      weatherRain: 1, weatherSnow: 0, weatherMist: 0, weatherSpray: 1.9, weatherDust: 0,
    },
  },
  snow: {
    id: 'snow', order: '04', name: '雪境公路', en: 'GLACIER RUN',
    desc: '灰白低云 · 冰蓝雪雾 · 积雪冰面与冷冽漫射光',
    copy: { subtitle: '雪境冰川', series: 'GLACIER RUN · WHITE SILENCE', lead: '在低云与冰川之间，世界安静下来，<br class="desktop-br" />只剩轮胎碾过积雪的声响。', time: '14:20', timeLabel: '低云雪境', timeEn: 'GLACIER LIGHT' },
    ui: { primary: '#8bd8ff', primarySoft: '#d2f1ff', secondary: '#dcecf8', secondarySoft: '#ffffff', primaryRgb: '139, 216, 255', secondaryRgb: '220, 236, 248' },
    theme: {
      exposure: 0.98,
      skyTop: '#8093a2', skyMid: '#a2b1bc', skyRose: '#c7d1d8', skyHorizon: '#e4e9ea', skyGround: '#aebbc5', skyGlow: '#edf4fa', skySun: '#f5f9ff',
      cloudLit: '#e7edf2', cloudShade: '#8596a4', cloudAmount: 0.98, sunVisibility: 0, starOpacity: 0,
      hemiSky: '#d9e8f2', hemiGround: '#687d8e', hemiIntensity: 0.93,
      sunColor: '#dceaf6', sunIntensity: 1.38, sunDir: [0.24, 0.4, -1],
      fillColor: '#a3c9e5', fillIntensity: 0.68, fillDir: [0.62, 0.45, 1],
      fogColor: '#c2ced8', fogNear: 26, fogFar: 430, environmentIntensity: 0.86,
      roadRoughness: 0.9, roadMetalness: 0.02, roadClearcoat: 0.16, roadClearcoatRoughness: 0.46, roadEnvMapIntensity: 0.44, roadColor: '#e7eff6',
      roadMode: 'snow', environmentKey: 'snow', terrainKey: 'snow', mountainFog: 1,
      guardTint: '#c7d5df', kerbTint: '#c2d0da', vegetationTint: '#b5cbdc', billboardTint: '#97a5b0', billboardBrightness: 0.9,
      cityEmission: 0.035, cityColor: '#8e9eaa', cityEmissiveColor: '#e8f4ff', neonOpacity: 0,
      mountainTint: '#6d7c89',
      weatherRain: 0, weatherSnow: 1, weatherMist: 0.18, weatherSpray: 1.7, weatherDust: 1.25,
    },
  },
};

export const SCENE_LIST = Object.values(SCENE_PRESETS).sort((a, b) => a.order.localeCompare(b.order));
export const DEFAULT_SCENE = 'dusk';
