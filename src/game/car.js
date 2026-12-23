import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlowTexture, createNumberTexture, createCarbonTexture } from './textures.js';

/**
 * VESPER 超级跑车（本地坐标：车头 +Z，左侧 +X，向上 +Y）。
 * 全车纯程序化建模：侧视轮廓挤出 + 倒角车身、玻璃座舱、碳纤维空力套件、
 * 发光灯带、多辐轮毂与刹车卡钳。没有加载任何外部模型或贴图。
 */

const WHEEL_RADIUS = 0.375;
const FRONT_Z = 1.40;
const REAR_Z = -1.38;
const TRACK_X = 0.92;
/** Distinct silhouette / finish packages for the three player supercars. */
const VARIANT_KITS = {
  stratos: { scale: [1, 1, 1], metalness: 0.72, roughness: 0.21, clearcoatRoughness: 0.03, env: 1.38, iridescence: 0.28 },
  solaris: { scale: [1.035, 0.975, 1.1], metalness: 0.86, roughness: 0.155, clearcoatRoughness: 0.014, env: 1.58, iridescence: 0.05 },
  noctis: { scale: [1.085, 0.985, 0.925], metalness: 0.64, roughness: 0.25, clearcoatRoughness: 0.04, env: 1.26, iridescence: 0.14 },
};

function bodyGeometry() {
  const s = new THREE.Shape();
  const baseY = 0.235;
  const cy = 0.375;
  const archR = 0.515;
  const phi = Math.asin((cy - baseY) / archR);
  const dx = archR * Math.cos(phi);

  s.moveTo(-2.11, baseY);
  s.lineTo(REAR_Z - dx, baseY);
  s.absarc(REAR_Z, cy, archR, Math.PI + phi, 2 * Math.PI - phi, true);
  s.lineTo(FRONT_Z - dx, baseY);
  s.absarc(FRONT_Z, cy, archR, Math.PI + phi, 2 * Math.PI - phi, true);
  s.lineTo(2.12, baseY);
  s.quadraticCurveTo(2.25, baseY - 0.01, 2.30, 0.31);
  s.quadraticCurveTo(2.335, 0.42, 2.325, 0.505);
  s.quadraticCurveTo(2.32, 0.60, 2.235, 0.642);
  s.lineTo(2.04, 0.686);
  s.lineTo(1.55, 0.80);
  s.bezierCurveTo(1.39, 0.842, 1.24, 0.878, 1.03, 0.90);
  s.bezierCurveTo(0.62, 0.934, 0.1, 0.94, -0.38, 0.942);
  s.bezierCurveTo(-0.88, 0.95, -1.39, 0.97, -1.72, 0.95);
  s.lineTo(-2.10, 0.90);
  s.quadraticCurveTo(-2.24, 0.878, -2.282, 0.805);
  s.lineTo(-2.29, 0.70);
  s.quadraticCurveTo(-2.29, 0.57, -2.235, 0.47);
  s.quadraticCurveTo(-2.205, 0.36, -2.11, 0.31);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.96, steps: 1, curveSegments: 26,
    bevelEnabled: true, bevelThickness: 0.105, bevelSize: 0.095, bevelSegments: 5,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.98, 0, 0);
  // 合并重复顶点并重新计算法线，得到清漆车漆所需的柔和高光
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

function canopyGeometry() {
  const c = new THREE.Shape();
  c.moveTo(-1.79, 0.878);
  c.bezierCurveTo(-1.6, 0.925, -1.4, 0.995, -1.07, 1.095);
  c.bezierCurveTo(-0.83, 1.168, -0.56, 1.205, -0.26, 1.21);
  c.bezierCurveTo(0.04, 1.216, 0.25, 1.19, 0.46, 1.125);
  c.bezierCurveTo(0.75, 1.04, 0.97, 0.94, 1.25, 0.868);
  c.bezierCurveTo(0.82, 0.868, 0.3, 0.876, -0.25, 0.884);
  c.bezierCurveTo(-0.8, 0.888, -1.32, 0.886, -1.79, 0.878);
  c.closePath();
  const geo = new THREE.ExtrudeGeometry(c, {
    depth: 1.31, steps: 1, curveSegments: 24,
    bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.055, bevelSegments: 4,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.655, 0, 0);
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

/** 车顶脊线：让玻璃座舱有类似概念超跑的 T 型车顶与层次。 */
function roofSpineGeometry() {
  const r = new THREE.Shape();
  r.moveTo(-1.36, 0.985);
  r.bezierCurveTo(-1.15, 1.075, -0.8, 1.17, -0.38, 1.215);
  r.bezierCurveTo(-0.06, 1.24, 0.18, 1.215, 0.42, 1.145);
  r.bezierCurveTo(0.68, 1.07, 0.92, 0.975, 1.14, 0.898);
  r.lineTo(1.02, 0.87);
  r.bezierCurveTo(0.82, 0.94, 0.6, 1.03, 0.37, 1.10);
  r.bezierCurveTo(0.15, 1.17, -0.04, 1.2, -0.36, 1.185);
  r.bezierCurveTo(-0.75, 1.15, -1.08, 1.055, -1.36, 0.985);
  r.closePath();
  const geo = new THREE.ExtrudeGeometry(r, {
    depth: 0.48, steps: 1, curveSegments: 20,
    bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.24, 0, 0);
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

let shared = null;
function getShared() {
  if (shared) return shared;
  shared = {
    body: bodyGeometry(),
    canopy: canopyGeometry(),
    roof: roofSpineGeometry(),
    glowTex: createGlowTexture(),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: 0.9, metalness: 0.02 }),
    carbon: new THREE.MeshStandardMaterial({ map: createCarbonTexture(), color: 0xa4adba, roughness: 0.32, metalness: 0.38, envMapIntensity: 1.18 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x050a11, roughness: 0.045, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03,
      envMapIntensity: 2.05, ior: 1.48,
    }),
    rimDark: new THREE.MeshStandardMaterial({ color: 0x1a1c27, roughness: 0.32, metalness: 0.9, envMapIntensity: 0.9, side: THREE.BackSide }),
    // 深色拉丝锻造轮毂：用高明度金属反射勾出轮辐，而不是亮铬的卡通高光
    chrome: new THREE.MeshStandardMaterial({
      color: 0x555d69, roughness: 0.31, metalness: 0.94, envMapIntensity: 1.25, emissive: 0x10141c, emissiveIntensity: 0.26,
    }),
    brake: new THREE.MeshStandardMaterial({ color: 0x565a68, roughness: 0.42, metalness: 0.82, envMapIntensity: 0.8 }),
    well: new THREE.MeshStandardMaterial({ color: 0x07080d, roughness: 0.96, metalness: 0.0 }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0x4b515d, roughness: 0.24, metalness: 0.95, envMapIntensity: 1.35, side: THREE.DoubleSide }),
    headlight: new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffe2ae, emissiveIntensity: 5.6, roughness: 0.2, metalness: 0.0, toneMapped: true,
    }),
    numberGeo: new THREE.PlaneGeometry(0.56, 0.56),
    // 空心胎环：让轮辐、刹车盘与卡钳通过轮口清晰可见
    tyreGeo: (() => {
      const g = new THREE.TorusGeometry(0.311, 0.064, 14, 44);
      g.rotateY(Math.PI / 2);
      g.scale(2.25, 1, 1);
      return g;
    })(),
    rimGeo: (() => { const g = new THREE.CylinderGeometry(0.238, 0.238, 0.285, 28, 1, true); g.rotateZ(Math.PI / 2); return g; })(),
    discGeo: (() => { const g = new THREE.CylinderGeometry(0.19, 0.19, 0.038, 24); g.rotateZ(Math.PI / 2); return g; })(),
    spokeGeo: (() => {
      const parts = [];
      for (let k = 0; k < 7; k++) {
        const g = new THREE.BoxGeometry(0.132, 0.455, 0.058);
        g.rotateX((k * Math.PI) / 7);
        parts.push(g);
      }
      return mergeGeometries(parts, false);
    })(),
  };
  return shared;
}

function addMesh(parent, geo, mat, cast = true, receive = false) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/**
 * @param {{paint:number, accent:number, number:string, name?:string, isPlayer?:boolean}} spec
 */
export function createCar(spec) {
  const S = getShared();
  const variant = VARIANT_KITS[spec.variant] ? spec.variant : 'stratos';
  const kit = VARIANT_KITS[variant];
  const root = new THREE.Group();
  root.name = spec.name || 'car';
  const body = new THREE.Group();
  root.add(body);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.paint, metalness: kit.metalness, roughness: kit.roughness, clearcoat: 1.0, clearcoatRoughness: kit.clearcoatRoughness,
    envMapIntensity: kit.env, ior: 1.5, specularIntensity: 1.0, iridescence: kit.iridescence, iridescenceIOR: 1.32,
  });
  paintMat.userData.baseRoughness = kit.roughness;
  paintMat.userData.baseClearcoatRoughness = kit.clearcoatRoughness;
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accent, roughness: 0.34, metalness: 0.55, envMapIntensity: 1.05,
  });
  const accentPhys = new THREE.MeshPhysicalMaterial({
    color: spec.accent, metalness: 0.62, roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.07, envMapIntensity: 1.2,
  });

  // —— 车身 ——
  const bodyMesh = addMesh(body, S.body, paintMat, true, true);
  bodyMesh.name = 'body';
  addMesh(body, S.canopy, S.glass, true, false).name = 'canopy';
  addMesh(body, S.roof, paintMat, true, false).name = 'roof-spine';
  // 外扩轮拱：半环形喷漆轮眉与宽体车身齐平，包住薄胎和大尺寸锻造轮毂
  {
    const flareGeo = new THREE.TorusGeometry(0.5, 0.076, 12, 30, Math.PI);
    for (const z of [FRONT_Z, REAR_Z]) for (const sx of [-1, 1]) {
      const flare = addMesh(body, flareGeo, paintMat, true, true);
      flare.rotation.y = Math.PI / 2;
      flare.position.set(sx * 0.992, WHEEL_RADIUS, z);
      flare.scale.set(1, 1.02, 1.08);
    }
  }

  // 轮拱内衬：堵住贯穿的通道，并形成深色轮舱
  for (const z of [FRONT_Z, REAR_Z]) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.438, 0.438, 1.58, 22), S.well);
    well.rotation.z = Math.PI / 2;
    well.position.set(0, 0.375, z);
    body.add(well);
  }
  // 底盘暗色底板
  {
    const floor = addMesh(body, new THREE.BoxGeometry(1.5, 0.1, 3.7), S.well, false, false);
    floor.position.set(0, 0.205, 0);
  }

  // —— 空力套件 ——
  // 前唇
  {
    const lip = addMesh(body, new THREE.BoxGeometry(1.98, 0.055, 0.46), S.carbon);
    lip.position.set(0, 0.153, 2.25);
    lip.rotation.x = 0.035;
    const lipTrim = addMesh(body, new THREE.BoxGeometry(1.3, 0.018, 0.03), accentMat, false);
    lipTrim.position.set(0, 0.158, 2.476);
    // 两侧风刀
    for (const sx of [-1, 1]) {
      const canard = addMesh(body, new THREE.BoxGeometry(0.27, 0.03, 0.25), S.carbon);
      canard.position.set(sx * 0.9, 0.255, 2.16);
      canard.rotation.z = sx * 0.18;
      canard.rotation.y = sx * -0.18;
    }
  }
  // 侧裙
  for (const sx of [-1, 1]) {
    const skirt = addMesh(body, new THREE.BoxGeometry(0.098, 0.085, 1.82), S.carbon);
    skirt.position.set(sx * 1.0, 0.166, 0.015);
    const fin = addMesh(body, new THREE.BoxGeometry(0.035, 0.13, 0.2), S.carbon);
    fin.position.set(sx * 1.048, 0.165, -0.79);
  }
  // 尾部扩散器与排气
  {
    const valance = addMesh(body, new THREE.BoxGeometry(1.62, 0.185, 0.18), S.carbon);
    valance.position.set(0, 0.238, -2.235);
    for (let i = -2; i <= 2; i++) {
      const fin = addMesh(body, new THREE.BoxGeometry(0.035, 0.17, 0.36), S.carbon);
      fin.position.set(i * 0.29, 0.175, -2.235);
      fin.rotation.x = -0.16;
    }
  }
  const exhaustPipes = [];
  for (const x of [-0.44, 0.44]) {
    const pipe = addMesh(body, new THREE.CylinderGeometry(0.078, 0.088, 0.24, 18, 1, true), S.exhaust, false, false);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x, 0.302, -2.275);
    exhaustPipes.push(pipe);
    const glow = addMesh(body, new THREE.CylinderGeometry(0.066, 0.066, 0.245, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x080203, toneMapped: false }), false, false);
    glow.rotation.x = Math.PI / 2;
    glow.position.set(x, 0.302, -2.275);
  }

  // 后扰流板
  {
    const wing = addMesh(body, new THREE.BoxGeometry(2.02, 0.052, 0.39), S.carbon);
    wing.position.set(0, 1.135, -2.1);
    wing.rotation.x = -0.105;
    const flap = addMesh(body, new THREE.BoxGeometry(2.0, 0.026, 0.15), accentPhys);
    flap.position.set(0, 1.182, -2.255);
    flap.rotation.x = -0.24;
    for (const sx of [-1, 1]) {
      const plate = addMesh(body, new THREE.BoxGeometry(0.048, 0.235, 0.5), S.carbon);
      plate.position.set(sx * 1.01, 1.12, -2.12);
      plate.rotation.x = -0.105;
      const stripe = addMesh(body, new THREE.BoxGeometry(0.052, 0.04, 0.46), accentMat, false);
      stripe.position.set(sx * 1.014, 1.208, -2.12);
      stripe.rotation.x = -0.105;
      const strut = addMesh(body, new THREE.BoxGeometry(0.055, 0.235, 0.17), S.carbon);
      strut.position.set(sx * 0.58, 1.035, -2.055);
      strut.rotation.x = 0.16;
    }
  }

  // 后视镜
  for (const sx of [-1, 1]) {
    const cap = addMesh(body, new THREE.SphereGeometry(0.108, 18, 12), paintMat);
    cap.scale.set(1.2, 0.56, 0.95);
    cap.position.set(sx * 1.075, 0.947, 0.57);
    const stalk = addMesh(body, new THREE.BoxGeometry(0.14, 0.03, 0.05), S.carbon);
    stalk.position.set(sx * 1.0, 0.935, 0.57);
    stalk.rotation.z = sx * -0.25;
  }

  // 侧面进气口（深色刀锋造型）
  for (const sx of [-1, 1]) {
    const x = sx * 1.008;
    const pts = [
      [-0.31, 0.54], [-0.87, 0.585], [-0.80, 0.77], [-0.26, 0.745],
    ];
    const pos = [];
    for (const [z, y] of pts) pos.push(x, y, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const blade = new THREE.Mesh(geo, S.carbon);
    blade.material.side = THREE.DoubleSide;
    body.add(blade);
    // 一道彩色饰线，强化涂装识别度
    const slash = addMesh(body, new THREE.BoxGeometry(0.016, 0.035, 0.64), accentMat, false);
    slash.position.set(sx * 1.018, 0.572, -0.56);
    slash.rotation.x = 0.055;
  }

  // 车门号码圆贴
  {
    const css = `#${spec.accent.toString(16).padStart(6, '0')}`;
    const tex = createNumberTexture(spec.number, css);
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.45, metalness: 0.05, depthWrite: false });
    for (const sx of [-1, 1]) {
      const decal = new THREE.Mesh(S.numberGeo, mat);
      decal.position.set(sx * 1.007, 0.585, 0.28);
      decal.rotation.y = sx * Math.PI / 2;
      // 右侧朝向 -X，需要按本地 +Z 作为屏幕右方的相反顺序处理
      if (sx === -1) decal.scale.x = -1;
      decal.renderOrder = 2;
      body.add(decal);
    }
  }

  // —— 灯组 ——
  // ── Variant-specific aero / body language ────────────────────────────────
  if (variant === 'solaris') {
    // Long-legged GT: sharp carbon dorsal fin and full-length ember side blade.
    const fin = addMesh(body, new THREE.BoxGeometry(0.095, 0.34, 0.78), S.carbon, true, false);
    fin.position.set(0, 1.285, -0.9); fin.rotation.x = -0.17;
    for (const sx of [-1, 1]) {
      const blade = addMesh(body, new THREE.BoxGeometry(0.016, 0.052, 2.62), accentPhys, false, false);
      blade.position.set(sx * 1.078, 0.46, 0.06);
      const plate = addMesh(body, new THREE.BoxGeometry(0.075, 0.34, 0.56), S.carbon, false, false);
      plate.position.set(sx * 1.072, 1.165, -2.125); plate.rotation.x = -0.105;
      const pin = addMesh(body, new THREE.BoxGeometry(0.082, 0.035, 0.52), accentMat, false, false);
      pin.position.set(sx * 1.078, 1.3, -2.145); pin.rotation.x = -0.105;
    }
  } else if (variant === 'noctis') {
    // Short-wheelbase time-attack: roof scoop, twin bonnet vents and front canards.
    const scoop = addMesh(body, new THREE.BoxGeometry(0.55, 0.15, 0.78), S.carbon, true, false);
    scoop.position.set(0, 1.26, -0.36);
    const lip = addMesh(body, new THREE.BoxGeometry(0.42, 0.028, 0.06), accentPhys, false, false);
    lip.position.set(0, 1.267, 0.038);
    const scoopInner = addMesh(body, new THREE.BoxGeometry(0.4, 0.05, 0.1), S.well, false, false);
    scoopInner.position.set(0, 1.285, 0.07);
    for (const sx of [-1, 1]) {
      const vent = addMesh(body, new THREE.BoxGeometry(0.29, 0.022, 0.52), S.carbon, false, false);
      vent.position.set(sx * 0.34, 0.885, 1.46); vent.rotation.x = -0.12;
      for (const [yy, zz] of [[0.205, 2.02], [0.275, 2.105]]) {
        const canard = addMesh(body, new THREE.BoxGeometry(0.42, 0.032, 0.2), S.carbon, false, false);
        canard.position.set(sx * 0.95, yy, zz); canard.rotation.y = sx * -0.18; canard.rotation.z = sx * -0.08;
      }
    }
  }

  root.scale.set(kit.scale[0], kit.scale[1], kit.scale[2]);
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x2b0306, emissive: 0xff1408, emissiveIntensity: 1.08, roughness: 0.32, metalness: 0.1, toneMapped: false,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0x06131b, emissive: 0x34e9ff, emissiveIntensity: 2.4, roughness: 0.3, metalness: 0.1,
  });
  // 前大灯：两侧各一条主灯带 + 回旋镖日行灯
  for (const sx of [-1, 1]) {
    const housing = addMesh(body, new THREE.BoxGeometry(0.42, 0.072, 0.09), S.carbon, false);
    housing.position.set(sx * 0.66, 0.681, 2.175);
    housing.rotation.y = sx * 0.32;
    housing.rotation.x = 0.12;
    const lamp = addMesh(body, new THREE.BoxGeometry(0.36, 0.042, 0.045), S.headlight, false);
    lamp.position.set(sx * 0.655, 0.676, 2.222);
    lamp.rotation.y = sx * 0.32;
    lamp.rotation.x = 0.12;
    // 向下回旋的日行灯
    const boomerang = addMesh(body, new THREE.BoxGeometry(0.035, 0.155, 0.04), drlMat, false);
    boomerang.position.set(sx * 0.872, 0.607, 2.092);
    boomerang.rotation.z = sx * -0.34;
    boomerang.rotation.y = sx * 0.2;
    // 柔和光晕
    const haloMat = new THREE.SpriteMaterial({
      map: S.glowTex, color: 0xffe8bd, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(sx * 0.66, 0.68, 2.255);
    halo.scale.set(1.05, 0.72, 1);
    body.add(halo);
  }
  // 贯穿式尾灯 + 两侧纵向爪痕
  {
    const bar = addMesh(body, new THREE.BoxGeometry(1.63, 0.055, 0.055), tailMat, false);
    bar.position.set(0, 0.79, -2.375);
    for (const sx of [-1, 1]) {
      const slash = addMesh(body, new THREE.BoxGeometry(0.06, 0.195, 0.06), tailMat, false);
      slash.position.set(sx * 0.795, 0.70, -2.37);
      slash.rotation.z = sx * 0.2;
      const haloMat = new THREE.SpriteMaterial({
        map: S.glowTex, color: 0xff2410, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false, fog: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(sx * 0.64, 0.77, -2.435);
      halo.scale.set(1.35, 0.9, 1);
      halo.userData.baseOpacity = 0.15;
      body.add(halo);
      if (!root.userData.tailGlows) root.userData.tailGlows = [];
      root.userData.tailGlows.push(haloMat);
    }
  }

  // —— 轮毂与轮胎 ——
  const wheels = [];
  const caliperGeo = new THREE.BoxGeometry(0.082, 0.118, 0.23);
  const lipGeo = new THREE.TorusGeometry(0.247, 0.024, 8, 32);
  lipGeo.rotateY(Math.PI / 2);
  for (const [z, front] of [[FRONT_Z, true], [REAR_Z, false]]) {
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * TRACK_X, WHEEL_RADIUS, z);
      root.add(pivot);
      const spin = new THREE.Group();
      pivot.add(spin);

      const tyre = addMesh(spin, S.tyreGeo, S.rubber, true, false);
      addMesh(spin, S.rimGeo, S.rimDark, false, false);
      for (const side of [-1, 1]) {
        const lip = addMesh(spin, lipGeo, S.chrome, false, false);
        lip.position.x = side * 0.142;
      }
      addMesh(spin, S.discGeo, S.brake, false, false);
      const spokes = addMesh(spin, S.spokeGeo, S.chrome, false, false);
      spokes.position.x = sx * 0.01;

      // 固定不转的高饱和橙色六活塞刹车卡钳，从深色拉丝轮辐间清晰可见
      const caliperMat = new THREE.MeshStandardMaterial({
        color: 0xff5a0a, roughness: 0.3, metalness: 0.46, emissive: 0xff4400, emissiveIntensity: 0.3, envMapIntensity: 1.1,
      });
      const caliper = addMesh(pivot, caliperGeo, caliperMat, false, false);
      caliper.position.set(sx * 0.105, 0.082, z > 0 ? -0.135 : 0.135);
      caliper.rotation.x = z > 0 ? 0.65 : -0.65;
      wheels.push({ pivot, spin, front, side: sx });
    }
  }

  // —— 氮气火焰 ——
  const flames = [];
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x3fd8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0xfff1c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
  });
  for (const x of [-0.44, 0.44]) {
    const group = new THREE.Group();
    group.position.set(x, 0.302, -2.31);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.132, 1.28, 10, 1, true), flameOuterMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.z = -0.64;
    group.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.066, 0.78, 8, 1, true), flameInnerMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.z = -0.39;
    group.add(inner);
    const haloMat = new THREE.SpriteMaterial({
      map: S.glowTex, color: 0x4bdcff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.z = 0.05;
    halo.scale.set(1.5, 1.5, 1);
    group.add(halo);
    group.visible = false;
    group.userData.phase = Math.random() * 10;
    body.add(group);
    flames.push(group);
  }

  return {
    root,
    body,
    wheels,
    frontPivots: wheels.filter((w) => w.front).map((w) => w.pivot),
    tailMat,
    tailGlows: root.userData.tailGlows || [],
    flames,
    headlightMat: S.headlight,
    paintMat,
    accentMat,
    wheelRadius: WHEEL_RADIUS,
  };
}
