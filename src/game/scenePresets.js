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
      weatherRain: 0, weatherSnow: 0, weatherMist: 0, weatherSpray: 1, weatherDust: 1, cloudSea: 0,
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
      weatherRain: 1, weatherSnow: 0, weatherMist: 0, weatherSpray: 1.9, weatherDust: 0, cloudSea: 0,
    },
  },
};

export const SCENE_LIST = Object.values(SCENE_PRESETS).sort((a, b) => a.order.localeCompare(b.order));
export const DEFAULT_SCENE = 'dusk';
