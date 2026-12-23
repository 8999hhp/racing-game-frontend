import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WALL_LAT } from './config.js';
import { createSmokeTexture, makeCanvasTexture } from './textures.js';

const rnd = (seedInit) => {
  let seed = seedInit >>> 0;
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
};

function facadeTextures() {
  const r = rnd(11973);
  const draw = (emissive) => makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = emissive ? '#000000' : '#0a1019';
    ctx.fillRect(0, 0, w, h);
    if (!emissive) {
      for (let y = 0; y < h; y += 16) { ctx.fillStyle = r() > .48 ? 'rgba(46,58,72,.32)' : 'rgba(10,15,22,.5)'; ctx.fillRect(0, y, w, 2); }
      for (let x = 0; x < w; x += 16) { ctx.fillStyle = 'rgba(35,47,61,.28)'; ctx.fillRect(x, 0, 1, h); }
    }
    for (let y = 8; y < h - 8; y += 16) for (let x = 6; x < w - 6; x += 16) {
      const lit = r() < (emissive ? .42 : .22); if (!lit) continue;
      if (emissive) {
        const warm = r() < .52;
        const a = .28 + r() * .62;
        ctx.fillStyle = warm ? `rgba(255,${Math.round(160 + r() * 45)},${Math.round(85 + r() * 65)},${a})` : (r() < .5 ? `rgba(64,220,255,${a})` : `rgba(180,125,255,${a})`);
      } else ctx.fillStyle = 'rgba(116,139,158,.4)';
      ctx.fillRect(x, y, 8, 8);
    }
  }, emissive);
  return { map: draw(false), emissive: draw(true) };
}

/**
 * Near-field city canyon, rain-only street furniture, cherry trees, a distant
 * volcano and a horizon cloud sea. Each layer is authored with real geometry
 * and fades with the selected scene preset.
 */
export function createWorldExtras(scene, track, terrainHeightAt) {
  const rand = rnd(80923);

  // ── Rain city: dense mid-ground blocks with lit curtain-wall facades ──
  const ft = facadeTextures();
  const cityMat = new THREE.MeshStandardMaterial({
    map: ft.map, emissiveMap: ft.emissive, emissive: 0xffffff, emissiveIntensity: 1.35,
    color: 0xa2aec8, roughness: .4, metalness: .36, envMapIntensity: .85,
  });
  const cityGeo = new THREE.BoxGeometry(1, 1, 1);
  const cityCount = 68;
  const blocks = new THREE.InstancedMesh(cityGeo, cityMat, cityCount);
  const dummy = new THREE.Object3D();
  let bi = 0, guard = 0;
  while (bi < cityCount && guard++ < 500) {
    const s = rand() * track.length, side = rand() < .5 ? -1 : 1;
    const lat = side * (WALL_LAT + 13.5 + rand() * 19);
    const f = track.frameAt(s, {});
    const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    const along = 9 + rand() * 12, across = 7 + rand() * 10;
    const core = Math.max(0, Math.cos((s / track.length) * Math.PI * 2 - 1.3));
    const h = 9 + rand() * 18 + core * (8 + Math.pow(rand(), 1.6) * 28);
    const gy = terrainHeightAt(x, z);
    dummy.position.set(x, gy + h / 2 - .6, z);
    dummy.rotation.set(0, Math.atan2(f.tx, f.tz) + (rand() - .5) * .08, 0);
    dummy.scale.set(across, h, along);
    dummy.updateMatrix(); blocks.setMatrixAt(bi++, dummy.matrix);
  }
  blocks.count = bi; blocks.frustumCulled = false; blocks.name = 'rain-city-blocks'; blocks.visible = false; scene.add(blocks);

  // street lamps (twin emissive heads) along the circuit
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x222c3a, metalness: .72, roughness: .34, envMapIntensity: .8 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe2bc, emissiveIntensity: 5.2, roughness: .25 });
  const poleGeo = new THREE.CylinderGeometry(.07, .11, 5.5, 8); poleGeo.translate(0, 2.75, 0);
  const armGeo = new THREE.BoxGeometry(1.45, .08, .1);
  const bulbGeo = new THREE.BoxGeometry(.55, .075, .22);
  const lampTotal = 48;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampTotal), arms = new THREE.InstancedMesh(armGeo, poleMat, lampTotal), bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampTotal);
  for (let i = 0; i < lampTotal; i++) {
    const s = (i + .5) * track.length / lampTotal, side = i % 2 ? -1 : 1, f = track.frameAt(s, {});
    const lat = side * (WALL_LAT + .92), x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    dummy.position.set(x, -.08, z); dummy.rotation.set(0, Math.atan2(f.tx, f.tz), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x - f.rx * side * .68, 5.39, z - f.rz * side * .68); dummy.rotation.set(0, Math.atan2(f.tx, f.tz), 0); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x - f.rx * side * 1.26, 5.34, z - f.rz * side * 1.26); dummy.rotation.set(0, Math.atan2(f.tx, f.tz), 0); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix);
  }
  const streetGroup = new THREE.Group(); streetGroup.name = 'rain-street-lights'; streetGroup.visible = false;
  for (const m of [poles, arms, bulbs]) { m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; streetGroup.add(m); }
  scene.add(streetGroup);

  // rain proof zebra crossings at the start / pit straight and inner boulevard
  const zebraGroup = new THREE.Group(); zebraGroup.name = 'rain-zebra-crossings'; zebraGroup.visible = false;
  const zebraMat = new THREE.MeshStandardMaterial({ color: 0xd8e0e6, roughness: .3, metalness: .08, envMapIntensity: 1.05, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const stripeGeo = new THREE.BoxGeometry(.64, .008, 3.3);
  for (const s of [31, 89, 325, 540, 775]) {
    const f = track.frameAt(s, {}); const yaw = Math.atan2(f.tx, f.tz);
    for (let k = -6; k <= 6; k++) {
      const lat = k * 1.32; const m = new THREE.Mesh(stripeGeo, zebraMat);
      m.position.set(f.x + f.rx * lat, .028, f.z + f.rz * lat); m.rotation.y = yaw; zebraGroup.add(m);
    }
  }
  scene.add(zebraGroup);
  // Only Golden Coast and Neon Rain remain; the former snow/sakura/volcano kits are retired.
  return { city: { blocks, cityMat, streetGroup, zebraGroup } };

  // ── Sakura road: organic cloud-pruned cherry crowns (deep pink, not cartoon) ──
  const sakuraGroup = new THREE.Group(); sakuraGroup.name = 'sakura-grove'; sakuraGroup.visible = false;
  const trunkGeo = new THREE.CylinderGeometry(.14, .31, 4.4, 9); trunkGeo.translate(0, 2.2, 0);
  const branches = [];
  for (const [a, y, tilt] of [[.65, 3.1, .5], [-.72, 3.3, -.55], [.15, 3.55, .18]]) {
    const g = new THREE.CylinderGeometry(.07, .15, 2.5, 7); g.translate(0, 1.25, 0); g.rotateZ(a); g.rotateX(tilt * .35); g.translate(0, y - 2.25, 0); branches.push(g);
  }
  const trunkMerged = mergeGeometries([trunkGeo, ...branches], false); trunkMerged.computeVertexNormals();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x30201f, roughness: .86, metalness: 0 });
  const crownParts = [];
  const blobs = [[0, 5.05, 0, 1.6], [1.15, 4.8, .2, 1.22], [-1.2, 4.9, -.1, 1.28], [.45, 5.8, -.3, 1.17], [-.4, 5.72, .65, 1.05], [.1, 4.68, -1.08, 1.02], [-.3, 4.8, 1.15, 1.05], [.86, 4.35, -.7, .95], [-.92, 4.42, .62, .9], [.08, 6.25, .18, .82]];
  for (const [x, y, z, sc] of blobs) { const g = new THREE.IcosahedronGeometry(sc, 2); g.scale(1.08, .78, 1.03); g.translate(x, y, z); crownParts.push(g); }
  const crownGeo = mergeGeometries(crownParts, false); crownGeo.computeVertexNormals();
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, metalness: 0, envMapIntensity: .42 });
  const treePositions = [];
  // staged blossom trees framing the opening hero straight and its corners
  for (const [s, lat, sc] of [[38, -13.5, 1.25], [55, 14.2, 1.18], [69, -12.6, 1.28], [83, 12.8, 1.05], [96, -15.2, 1.32], [108, 13.8, 1.16], [124, -13.2, 1.22], [141, 15.5, 1.12], [979, 14.5, 1.18], [998, -13.4, 1.12]]) {
    const f = track.frameAt(s, {}), x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    treePositions.push({ x, z, y: terrainHeightAt(x, z) - .05, sc, rot: s * .73 });
  }
  for (let i = 0; i < 44 && treePositions.length < 32; i++) {
    const s = (i / 38) * track.length + rand() * 8, side = i % 2 ? 1 : -1;
    const lat = side * (WALL_LAT + 6.4 + rand() * 16); const f = track.frameAt(s, {});
    const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    treePositions.push({ x, z, y: terrainHeightAt(x, z) - .05, sc: .9 + rand() * .48, rot: rand() * 6.28 });
  }
  const sakTrunks = new THREE.InstancedMesh(trunkMerged, trunkMat, treePositions.length), sakCrowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
  const pinks = ['#ffc7d9', '#f7b5ce', '#ffd8e5', '#edb2ce', '#ffe1e9'];
  const col = new THREE.Color();
  treePositions.forEach((t, i) => { dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rot, 0); dummy.scale.setScalar(t.sc); dummy.updateMatrix(); sakTrunks.setMatrixAt(i, dummy.matrix); sakCrowns.setMatrixAt(i, dummy.matrix); sakCrowns.setColorAt(i, col.set(pinks[i % pinks.length])); });
  sakTrunks.castShadow = false; sakCrowns.castShadow = false; sakTrunks.frustumCulled = false; sakCrowns.frustumCulled = false; sakCrowns.instanceColor.needsUpdate = true;
  sakuraGroup.add(sakTrunks, sakCrowns); scene.add(sakuraGroup);

  // ── Volcano / snow-dusted cone for the sunset overlook ──
  const volcanoGroup = new THREE.Group(); volcanoGroup.name = 'snow-capped-volcano'; volcanoGroup.visible = false;
  const profile = [[0, 0], [460, 0], [438, 26], [385, 58], [325, 102], [265, 150], [205, 198], [142, 242], [82, 274], [51, 288], [38, 286], [29, 276], [0, 266]].map(([r, y]) => new THREE.Vector2(r, y));
  const volGeo = new THREE.LatheGeometry(profile, 96);
  const vp = volGeo.attributes.position, vcols = new Float32Array(vp.count * 3), vc = new THREE.Color();
  const ash = new THREE.Color('#271f28'), rock = new THREE.Color('#513b3a'), snow = new THREE.Color('#dbe3ea');
  for (let i = 0; i < vp.count; i++) {
    const x = vp.getX(i), y = vp.getY(i), z = vp.getZ(i), a = Math.atan2(z, x);
    const ridge = Math.sin(a * 11 + y * .026) * .5 + Math.sin(a * 23 - y * .017) * .33;
    vc.copy(ash).lerp(rock, THREE.MathUtils.smoothstep(y, 15, 200));
    const snowLine = 176 + ridge * 34;
    vc.lerp(snow, THREE.MathUtils.smoothstep(y, snowLine, snowLine + 45));
    vcols[i * 3] = vc.r; vcols[i * 3 + 1] = vc.g; vcols[i * 3 + 2] = vc.b;
  }
  volGeo.setAttribute('color', new THREE.BufferAttribute(vcols, 3)); volGeo.computeVertexNormals();
  const volcano = new THREE.Mesh(volGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .91, metalness: .02, envMapIntensity: .3 }));
  volcano.scale.set(.76, .62, .76); volcano.position.set(198, -18, -905); volcano.rotation.y = .35; volcanoGroup.add(volcano);
  // thin snow plume from the crater
  const plumeMat = new THREE.SpriteMaterial({ map: createSmokeTexture(), color: 0xe7d7ce, transparent: true, opacity: .22, depthWrite: false, fog: true });
  for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(plumeMat); s.position.set(198 + i * 13, 158 + i * 7, -905 - i * 3); s.scale.set(54 + i * 24, 19 + i * 9, 1); volcanoGroup.add(s); }
  scene.add(volcanoGroup);

  // ── Snow cloud sea: bright rumpled cloud bank over the far valleys ──
  const seaMat = new THREE.SpriteMaterial({ map: createSmokeTexture(), color: 0xe7f0f7, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: true });
  const seaGroup = new THREE.Group(); seaGroup.name = 'glacier-cloud-sea';
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rand() * .15, radius = 245 + rand() * 190, s = new THREE.Sprite(seaMat);
    s.position.set(Math.cos(a) * radius, -2 + rand() * 22, Math.sin(a) * radius); s.scale.set(105 + rand() * 125, 24 + rand() * 31, 1); seaGroup.add(s);
  }
  scene.add(seaGroup);

  return {
    city: { blocks, cityMat, streetGroup, zebraGroup },
    sakura: sakuraGroup,
    volcano: volcanoGroup,
    cloudSea: seaGroup,
    cloudSeaMat: seaMat,
  };
}
