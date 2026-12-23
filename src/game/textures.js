import * as THREE from 'three';

/** 生成一张 CanvasTexture 并统一设置色彩空间。 */
export function makeCanvasTexture(width, height, draw, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** 细颗粒沥青贴图：作为颜色贴图叠加在粗糙的 Standard 材质上。 */
export function createAsphaltTexture() {
  const size = 256;
  const tex = makeCanvasTexture(size, size, (ctx) => {
    const img = ctx.createImageData(size, size);
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < size * size; i++) {
      const g = rnd();
      const g2 = rnd();
      // 深蓝灰骨料，夹少量偏暖的亮颗粒
      let base = 39 + g * 15 + (g2 > 0.965 ? 34 : 0);
      const warm = g2 > 0.9 ? 4 : 0;
      img.data[i * 4] = base + warm;
      img.data[i * 4 + 1] = base + warm * 0.4;
      img.data[i * 4 + 2] = base + 7 + (g2 > 0.8 ? 4 : 0);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // 轻微的大尺度斑驳
    for (let k = 0; k < 26; k++) {
      const x = rnd() * size, y = rnd() * size, r = 12 + rnd() * 38;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rnd() > 0.5 ? 'rgba(85,78,95,0.10)' : 'rgba(10,10,18,0.15)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** 2×2 斜纹碳纤维编织纹理，用于前唇、侧裙、扩散器与大尾翼。 */
export function createCarbonTexture() {
  const tex = makeCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#14171d'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      const phase = ((x / 8 + y / 8) % 4);
      const g = ctx.createLinearGradient(x, y, x + 8, y + 8);
      if (phase < 2) { g.addColorStop(0, '#515965'); g.addColorStop(.48, '#292e37'); g.addColorStop(1, '#111419'); }
      else { g.addColorStop(0, '#1a1e25'); g.addColorStop(.5, '#3d444f'); g.addColorStop(1, '#737b86'); }
      ctx.fillStyle = g; ctx.fillRect(x + 1, y + 1, 7, 7);
    }
  }, true);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(7, 7); tex.anisotropy = 8;
  return tex;
}

/**
 * 微湿路面的粗糙度分布：大面积半湿沥青 + 不规则积水斑块。
 * 暗部（低粗糙度）会出现清晰天空倒影，高粗糙度区域保留轮胎抓地感。
 */
export function createWetRoughnessTexture() {
  const size = 512;
  const tex = makeCanvasTexture(size, size, (ctx) => {
    const img = ctx.createImageData(size, size);
    let seed = 80421;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    // tileable value noise
    const grid = 64, vals = new Float32Array(grid * grid);
    for (let i = 0; i < vals.length; i++) vals[i] = rnd();
    const noise = (x, y) => {
      const fx = x * grid, fy = y * grid;
      const xi = Math.floor(fx), yi = Math.floor(fy);
      const tx = fx - xi, ty = fy - yi, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const at = (a, b) => vals[((b % grid + grid) % grid) * grid + ((a % grid + grid) % grid)];
      return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
    };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const broad = noise(u * 2.1, v * 2.1) * 0.64 + noise(u * 5.3 + 0.31, v * 5.3 + 0.71) * 0.28 + noise(u * 13.0, v * 13.0) * 0.08;
      // elongated, soft-edged puddles where the value is high
      const streaks = noise(u * 3.2 + v * 0.8 + 0.4, v * 8.2) * 0.55 + broad * 0.45;
      const puddle = Math.max(0, streaks - 0.61) / 0.39;
      const rough = 0.28 + broad * 0.54 - Math.pow(puddle, 0.65) * 0.31;
      const g = Math.round(Math.max(0.06, Math.min(0.97, rough)) * 255);
      const i = (y * size + x) * 4;
      img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, false);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** 用于尾灯、进气口等处的柔和辉光 Sprite。 */
export function createGlowTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.24)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, false);
}

/** 烟雾粒子：柔和的圆形衰减。 */
export function createSmokeTexture() {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, false);
}

/** 雪地公路的积雪骨料与冰川蓝粗糙度贴图。 */
export function createSnowRoadTextures() {
  const size = 512;
  let seed = 62109;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const map = makeCanvasTexture(size, size, (ctx) => {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const track = Math.exp(-Math.pow((u - 0.25) / 0.075, 2)) + Math.exp(-Math.pow((u - 0.75) / 0.075, 2));
      const grain = rnd() * 20 + Math.sin(v * 70 + Math.sin(u * 14) * 2.4) * 5;
      const slush = Math.max(0, Math.sin(u * 24 + v * 9) * 0.5 + Math.sin(v * 39 - u * 17) * 0.3);
      const base = 204 + grain - track * 19 - slush * 7;
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, base - 7));
      img.data[i + 1] = Math.max(0, Math.min(255, base + 1));
      img.data[i + 2] = Math.max(0, Math.min(255, base + 12));
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // translucent ice sheets and wind-packed snow bands
    for (let i = 0; i < 34; i++) {
      ctx.save();
      ctx.translate(rnd() * size, rnd() * size); ctx.rotate((rnd() - 0.5) * 0.32);
      const w = 24 + rnd() * 110, h = 4 + rnd() * 15;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
      g.addColorStop(0, rnd() > 0.5 ? 'rgba(145,191,218,0.34)' : 'rgba(240,247,252,0.46)');
      g.addColorStop(1, 'rgba(190,220,235,0)');
      ctx.scale(1, h / w); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }, true);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const roughness = makeCanvasTexture(size, size, (ctx) => {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const ice = Math.max(0, Math.sin(x / size * Math.PI * 6 + Math.sin(y / size * Math.PI * 4) * 1.3) * 0.5 + Math.sin(y / size * Math.PI * 11 + x / size * 7) * 0.32);
      const g = Math.round((0.7 + rnd() * 0.26 - ice * 0.42) * 255);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(20, Math.min(255, g)); img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, false);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping; roughness.anisotropy = 4;
  return { map, roughness };
}

function paintThemedEnvironment(ctx, W, H, mode) {
  ctx.globalCompositeOperation = 'source-over';
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (mode === 'mist') {
    [['#3f5e70', 0], ['#73919d', .23], ['#9fb5b7', .39], ['#cfd1bf', .465], ['#f1e0b7', .495], ['#bfc7b6', .515], ['#7d9089', .59], ['#405658', .74], ['#172428', 1]].forEach(([c, o]) => sky.addColorStop(o, c));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(315, 247, 0, 315, 247, 280);
    g.addColorStop(0, 'rgba(255,236,188,.58)'); g.addColorStop(.2, 'rgba(255,225,164,.25)'); g.addColorStop(1, 'rgba(255,222,170,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // wet, cool zenith fill and soft dawn rim
    g = ctx.createRadialGradient(730, 90, 0, 730, 90, 360);
    g.addColorStop(0, 'rgba(137,190,206,.3)'); g.addColorStop(1, 'rgba(137,190,206,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(190,207,205,.18)'; ctx.fillRect(0, H * .48, W, H * .15);
  } else if (mode === 'rain') {
    [['#01030a', 0], ['#050d1f', .24], ['#0b1832', .4], ['#211e3e', .47], ['#4b2c57', .495], ['#251c38', .512], ['#101329', .6], ['#060a17', .76], ['#010309', 1]].forEach(([c, o]) => sky.addColorStop(o, c));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    // neon light pollution spill reflected in wet clearcoat
    const neon = [['255,42,154', 150, 250, 250], ['18,231,255', 780, 240, 280], ['166,96,255', 485, 244, 210], ['255,131,57', 950, 255, 170]];
    for (const [rgb, x, y, r] of neon) {
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, `rgba(${rgb},.46)`); gg.addColorStop(.28, `rgba(${rgb},.2)`); gg.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = gg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // vertical neon tubes and backlit towers around the horizon for crisp wet-road streaks
    for (let i = 0; i < 46; i++) {
      const x = (i * 97.3 + 37) % W, top = 190 + ((i * 31) % 65), len = 24 + ((i * 17) % 75);
      const col = i % 3 === 0 ? '#ff3ba1' : i % 3 === 1 ? '#27e8ff' : '#9a75ff';
      ctx.fillStyle = col; ctx.globalAlpha = .34 + (i % 5) * .055;
      ctx.fillRect(x, top, i % 4 === 0 ? 8 : 3, len);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  } else {
    [['#6e7f8d', 0], ['#94a4b0', .19], ['#afbcc5', .33], ['#cdd6db', .46], ['#e6ebed', .496], ['#cfd9de', .515], ['#a7b4be', .62], ['#778691', .78], ['#4f5d68', 1]].forEach(([c, o]) => sky.addColorStop(o, c));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, r, rgb] of [[300, 230, 340, '231,239,244'], [790, 120, 300, '207,228,241'], [560, 190, 250, '244,247,248']]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},.42)`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

/**
 * 环境反射用的全景图。PMREM 会把它模糊成柔和的环境照明，
 * 让清漆车漆上有对应场景主色与互补色的高明度反射。
 */
export function createEnvironmentTexture(themeId = 'dusk') {
  const W = 1024, H = 512;
  const tex = makeCanvasTexture(W, H, (ctx) => {
    if (themeId !== 'dusk') { paintThemedEnvironment(ctx, W, H, themeId); return; }
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.0, '#030511');
    sky.addColorStop(0.2, '#0b132a');
    sky.addColorStop(0.36, '#222345');
    sky.addColorStop(0.43, '#493955');
    sky.addColorStop(0.474, '#96554e');
    sky.addColorStop(0.492, '#f18a52');
    sky.addColorStop(0.5, '#ffd095');
    sky.addColorStop(0.512, '#bf614a');
    sky.addColorStop(0.555, '#5f3443');
    sky.addColorStop(0.67, '#202239');
    sky.addColorStop(1.0, '#060912');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 落日热点：与着色器中的太阳方位保持一致
    ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(303, 229, 0, 303, 229, 270);
    g.addColorStop(0, 'rgba(255,159,92,0.62)');
    g.addColorStop(0.35, 'rgba(255,116,72,0.26)');
    g.addColorStop(1, 'rgba(255,80,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    g = ctx.createRadialGradient(303, 229, 0, 303, 229, 80);
    g.addColorStop(0, 'rgba(255,250,224,1)');
    g.addColorStop(0.24, 'rgba(255,220,160,0.95)');
    g.addColorStop(0.55, 'rgba(255,170,100,0.45)');
    g.addColorStop(1, 'rgba(255,140,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 地平线拉长的光带，给车身侧面一条漂亮轮廓光
    ctx.save();
    ctx.translate(303, 246);
    ctx.scale(4.8, 0.34);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, 140);
    g.addColorStop(0, 'rgba(255,184,126,0.58)');
    g.addColorStop(0.4, 'rgba(255,108,92,0.2)');
    g.addColorStop(1, 'rgba(255,90,100,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 冷色天光补光区
    g = ctx.createRadialGradient(760, 112, 0, 760, 112, 250);
    g.addColorStop(0, 'rgba(96,156,232,0.38)');
    g.addColorStop(0.5, 'rgba(70,122,206,0.17)');
    g.addColorStop(1, 'rgba(50,100,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    g = ctx.createRadialGradient(70, 140, 0, 70, 140, 200);
    g.addColorStop(0, 'rgba(255,96,164,0.3)');
    g.addColorStop(1, 'rgba(255,96,164,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'source-over';
    // 暗色地面
    const ground = ctx.createLinearGradient(0, H * 0.61, 0, H);
    ground.addColorStop(0, 'rgba(20,12,30,0)');
    ground.addColorStop(0.35, 'rgba(18,11,28,0.82)');
    ground.addColorStop(1, 'rgba(5,4,12,0.98)');
    ctx.fillStyle = ground;
    ctx.fillRect(0, H * 0.55, W, H * 0.5);
  }, true);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

const BOARDS = [
  {
    brand: 'VESPER', sub: 'RACING DIVISION', bg: '#d7ff3f', fg: '#0b0d14', accent: '#ff5b36',
    draw(ctx, w, h) {
      ctx.fillStyle = this.bg; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0b0d14';
      ctx.beginPath(); ctx.moveTo(w * 0.86, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w * 0.92, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = this.accent;
      ctx.beginPath(); ctx.moveTo(w * 0.86, 0); ctx.lineTo(w * 0.9, 0); ctx.lineTo(w * 0.96, h); ctx.lineTo(w * 0.92, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = this.fg;
      ctx.font = 'italic 900 146px "Arial Black", "Arial Bold", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.brand, 44, h * 0.5 + 6);
      ctx.font = '700 30px Bahnschrift, "Arial Narrow", Arial, sans-serif';
      ctx.fillText(this.sub, 50, h - 30);
    },
  },
  {
    brand: 'SOLARIS', sub: 'RACE FUEL', bg: '#ff5b2e', fg: '#fff5e4', accent: '#ffd447',
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#ff6b2e'); g.addColorStop(1, '#e9343f');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = this.accent;
      ctx.beginPath(); ctx.arc(112, h / 2, 62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5b2e';
      ctx.beginPath(); ctx.arc(132, h / 2 - 8, 52, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = this.fg;
      ctx.font = 'italic 900 136px "Arial Black", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.brand, 220, h * 0.5 - 8);
      ctx.font = '700 29px Bahnschrift, "Arial Narrow", Arial, sans-serif';
      ctx.fillText(this.sub, 228, h - 28);
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.translate(w - 140 + i * 36, h / 2); ctx.rotate(-0.35);
        ctx.fillStyle = 'rgba(255,245,228,0.85)'; ctx.fillRect(-6, -70, 10, 140); ctx.restore();
      }
    },
  },
  {
    brand: 'NITRO+', sub: 'OVERDRIVE ENERGY', bg: '#081426', fg: '#33f1ff', accent: '#ff4fa3',
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#07101f'); g.addColorStop(1, '#102845');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#33f1ff'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.save(); ctx.transform(1, 0, -0.22, 1, 70, 0);
      ctx.fillStyle = this.fg;
      ctx.font = 'italic 900 144px "Arial Black", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#33f1ff'; ctx.shadowBlur = 24;
      ctx.fillText(this.brand, 50, h * 0.5);
      ctx.restore();
      ctx.shadowBlur = 0;
      ctx.fillStyle = this.accent;
      ctx.font = '700 34px Bahnschrift, Arial, sans-serif';
      ctx.fillText(this.sub, w - 360, h * 0.72);
      ctx.fillStyle = '#33f1ff';
      ctx.beginPath(); ctx.arc(w - 62, h / 2, 17, 0, Math.PI * 2); ctx.fill();
    },
  },
  {
    brand: 'APEX', sub: 'TYRES · GRIP THE DUSK', bg: '#f4ead8', fg: '#121018', accent: '#ee3b36',
    draw(ctx, w, h) {
      ctx.fillStyle = this.bg; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = this.accent;
      const stripes = 4;
      for (let i = 0; i < stripes; i++) {
        ctx.beginPath();
        ctx.moveTo(w - 250 + i * 58, 0); ctx.lineTo(w - 218 + i * 58, 0); ctx.lineTo(w - 288 + i * 58, h); ctx.lineTo(w - 320 + i * 58, h); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = this.fg;
      ctx.font = 'italic 900 154px "Arial Black", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.brand, 52, h * 0.46);
      ctx.font = '700 34px Bahnschrift, "Arial Narrow", Arial, sans-serif';
      ctx.fillText(this.sub, 60, h - 26);
    },
  },
  {
    brand: 'DUSK FM', sub: '98.7 · SOUNDTRACK OF THE COAST', bg: '#1a0d36', fg: '#ff8ec7', accent: '#ffd447',
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#190c32'); g.addColorStop(1, '#371454');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ff8ec7';
      ctx.font = 'italic 900 140px "Arial Black", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#ff4fa3'; ctx.shadowBlur = 26;
      ctx.fillText(this.brand, 52, h * 0.47);
      ctx.shadowBlur = 0;
      ctx.fillStyle = this.accent;
      ctx.font = '700 34px Bahnschrift, Arial, sans-serif';
      ctx.fillText(this.sub, 58, h - 28);
      // 声波条
      ctx.fillStyle = '#ff8ec7';
      const bars = [24, 58, 88, 42, 102, 66, 30, 76, 50, 92, 36];
      bars.forEach((bh, i) => {
        const x = w - 400 + i * 30;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x, h / 2 - bh / 2, 15, bh);
      });
      ctx.globalAlpha = 1;
    },
  },
  {
    brand: 'TIDE', sub: 'COASTAL ENERGY · EST. 2026', bg: '#06232b', fg: '#5cf4db', accent: '#f5f0df',
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#05212b'); g.addColorStop(1, '#0d3e4a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(92,244,219,0.35)'; ctx.lineWidth = 4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const y = h * 0.74 + i * 22 + Math.sin(x * 0.012 + i * 1.2) * 14;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = this.fg;
      ctx.font = 'italic 900 150px "Arial Black", Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.brand, 54, h * 0.42);
      ctx.fillStyle = this.accent;
      ctx.font = '700 31px Bahnschrift, Arial, sans-serif';
      ctx.fillText(this.sub, 60, h - 24);
      ctx.fillStyle = '#5cf4db';
      ctx.beginPath(); ctx.arc(w - 118, h / 2, 54, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0a3140';
      ctx.beginPath(); ctx.arc(w - 118, h / 2, 34, 0, Math.PI * 2); ctx.fill();
    },
  },
];

/** 赛道两侧的发光赞助商广告牌。 */
export function createBoardTexture(index) {
  const def = BOARDS[index % BOARDS.length];
  return makeCanvasTexture(1024, 192, (ctx, w, h) => def.draw.call(def, ctx, w, h));
}

export const BOARD_COUNT = BOARDS.length;

/** 起跑龙门架上的 LED 横幅。 */
export function createBannerTexture() {
  return makeCanvasTexture(2048, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0a0c17'); g.addColorStop(0.55, '#121528'); g.addColorStop(1, '#1a122b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    // 边缘灯带
    ctx.fillStyle = '#d7ff3f'; ctx.fillRect(0, 0, w, 7); ctx.fillRect(0, h - 7, w, 7);
    ctx.fillStyle = 'rgba(255,107,74,0.9)'; ctx.fillRect(0, 7, w, 3);

    // 斜切装饰
    ctx.fillStyle = '#d7ff3f';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(190, 0); ctx.lineTo(130, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0a0c17';
    ctx.font = 'italic 900 168px "Arial Black", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('V', 48, h * 0.52 + 6);

    ctx.fillStyle = '#f6f1e7';
    ctx.font = 'italic 900 154px "Arial Black", Arial, sans-serif';
    ctx.fillText('VESPER', 208, h * 0.53);

    ctx.fillStyle = '#ff6b4a';
    ctx.beginPath(); ctx.moveTo(846, 64); ctx.lineTo(884, 64); ctx.lineTo(832, 192); ctx.lineTo(794, 192); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d7ff3f';
    ctx.beginPath(); ctx.moveTo(884, 64); ctx.lineTo(908, 64); ctx.lineTo(856, 192); ctx.lineTo(832, 192); ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#f6f1e7';
    ctx.font = '700 74px Bahnschrift, "Arial Narrow", Arial, sans-serif';
    ctx.fillText('COSTA ROSA', 962, h * 0.42);
    ctx.fillStyle = '#d7ff3f';
    ctx.font = '700 38px Bahnschrift, "Arial Narrow", Arial, sans-serif';
    ctx.fillText('C I R C U I T   ·   E S T .   2 0 2 6', 966, h * 0.69);

    // 右侧计时灯条 + 方格
    ctx.fillStyle = '#1d2136'; ctx.fillRect(1740, 72, 220, 112);
    ctx.fillStyle = '#ff6b4a';
    ctx.font = 'italic 900 86px "Arial Black", Arial, sans-serif';
    ctx.fillText('03', 1770, h * 0.51);
    ctx.fillStyle = '#d7ff3f';
    ctx.font = '700 34px Bahnschrift, Arial, sans-serif';
    ctx.fillText('LAPS', 1872, h * 0.63);
  }, true);
}

/** 车门上的赛车号码圆贴。 */
export function createNumberTexture(number, accent = '#d7ff3f') {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,10,18,0.94)'; ctx.fill();
    ctx.lineWidth = 12; ctx.strokeStyle = accent; ctx.stroke();
    ctx.beginPath(); ctx.arc(128, 128, 94, 0, Math.PI * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.stroke();
    ctx.fillStyle = '#f8f4ea';
    ctx.font = 'italic 900 128px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(number), 128, 138);
  }, true);
}

/** 路面上大型的起跑线/发车格号码漆面。 */
export function createTrackDecalTexture(text, color = '#d7ff3f') {
  return makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.font = 'italic 900 88px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 6);
  }, true);
}
