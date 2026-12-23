/**
 * VESPER · ENVIRONMENT PRESETS — GOLDEN COAST / NEON RAIN
 * Theme colours are interpolated by the environment engine on switch.
 */
export const SCENE_PRESETS = {
  dusk: {
    id: 'dusk', order: '01', name: '暮色海岸', en: 'GOLDEN COAST',
    desc: '低角度暖橙落日 · 清漆金属反射 · 微湿海岸公路',
    copy: { subtitle: '暮星极速', series: 'DUSK RACING SERIES', lead: '在太阳沉入海平线之前，<br class="desktop-br" />把最后一缕光甩在身后。', time: '18:42', timeLabel: '黄金时刻', timeEn: 'GOLDEN HOUR' },
    ui: { primary: '#58dff4', primarySoft: '#b8f3ff', secondary: '#d2edf4', secondarySoft: '#f0fbff', primaryRgb: '88, 223, 244', secondaryRgb: '210, 237, 244' },
    // 暮色海岸沿用主干（main）的原始黄昏环境：紫靛暮空、玫瑰薄云、暖粉雾与干燥沥青
    theme: {
      exposure: 1,
      skyTop: '#070923', skyMid: '#342173', skyRose: '#b84b82', skyHorizon: '#ff9c72', skyGround: '#160e2a', skyGlow: '#ff7b4a', skySun: '#fff3c9',
      cloudLit: '#b84b82', cloudShade: '#342173', cloudAmount: 0.5, sunVisibility: 1, starOpacity: 0.68, classicSky: 1,
      hemiSky: '#8a8cff', hemiGround: '#3a2038', hemiIntensity: 1.15,
      sunColor: '#ffc28a', sunIntensity: 3.15, sunDir: [0.24, 0.37, -1],
      fillColor: '#718bff', fillIntensity: 1.1, fillDir: [0.62, 0.46, 1],
      fogColor: '#d07892', fogNear: 190, fogFar: 1320, environmentIntensity: 0.78,
      roadRoughness: 0.78, roadMetalness: 0.08, roadClearcoat: 0, roadClearcoatRoughness: 0.105, roadEnvMapIntensity: 0.65, roadColor: '#ffffff',
      roadMode: 'asphalt', environmentKey: 'dusk', terrainKey: 'dusk', mountainFog: 0,
      guardTint: '#ffffff', kerbTint: '#ffffff', vegetationTint: '#ffffff', billboardTint: '#ffffff', billboardBrightness: 1,
      cityEmission: 0.48, cityColor: '#687384', cityEmissiveColor: '#ffffff', neonOpacity: 0,
      mountainTint: '#ffffff',
      weatherRain: 0, weatherSnow: 0, weatherMist: 0, weatherSpray: 0, weatherDust: 1, cloudSea: 0,
    },
  },
  rain: {
    id: 'rain', order: '03', name: '雨夜都市', en: 'NEON RAIN',
    desc: '深蓝黑雨夜 · 霓虹青与品红 · 镜面街道与城市光污染',
    copy: { subtitle: '霓虹雨夜', series: 'MIDNIGHT DISTRICT · WET NEON', lead: '霓虹被雨水打碎，倒影铺成另一条赛道，<br class="desktop-br" />这座城市在午夜依然醒着。', time: '23:40', timeLabel: '霓虹雨夜', timeEn: 'NEON AFTER HOURS' },
    ui: { primary: '#44e6ff', primarySoft: '#a1f7ff', secondary: '#c4f2ff', secondarySoft: '#effcff', primaryRgb: '68, 230, 255', secondaryRgb: '196, 242, 255' },
    theme: {
      exposure: 0.86,
      skyTop: '#01030b', skyMid: '#071329', skyRose: '#17203b', skyHorizon: '#30223f', skyGround: '#040710', skyGlow: '#6c2f8e', skySun: '#b8c8ff',
      cloudLit: '#523152', cloudShade: '#070d1d', cloudAmount: 0.56, sunVisibility: 0, starOpacity: 0, classicSky: 0,
      hemiSky: '#3d6bb8', hemiGround: '#1b1029', hemiIntensity: 0.68,
      sunColor: '#7ba6ff', sunIntensity: 0.72, sunDir: [0.16, 0.55, -1],
      fillColor: '#ff309e', fillIntensity: 1.08, fillDir: [-0.64, 0.34, -0.72],
      fogColor: '#0a1022', fogNear: 56, fogFar: 680, environmentIntensity: 1.42,
      roadRoughness: 0.19, roadMetalness: 0.22, roadClearcoat: 1.0, roadClearcoatRoughness: 0.032, roadEnvMapIntensity: 2.35, roadColor: '#9bb1d0',
      roadMode: 'asphalt', environmentKey: 'rain', terrainKey: 'rain', mountainFog: 1,
      guardTint: '#7691ad', kerbTint: '#8194ad', vegetationTint: '#6684a2', billboardTint: '#d8dcff', billboardBrightness: 1.22,
      cityEmission: 1.16, cityColor: '#7584b5', cityEmissiveColor: '#c1bfff', neonOpacity: 1,
      mountainTint: '#2d3850',
      weatherRain: 1, weatherSnow: 0, weatherMist: 0, weatherSpray: 1.9, weatherDust: 0, cloudSea: 0,
    },
  },
};

export const SCENE_LIST = Object.values(SCENE_PRESETS).sort((a, b) => a.order.localeCompare(b.order));
export const DEFAULT_SCENE = 'dusk';
