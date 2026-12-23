import * as THREE from 'three';
import { createGlowTexture, createSmokeTexture } from './textures.js';

const rand = (a, b) => a + Math.random() * (b - a);
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/**
 * Volumetric-looking weather layered in world space around the chase camera.
 * CPU particle counts are deliberately modest; each layer fades in/out independently.
 */
export class WeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.weights = { rain: 0, snow: 0, mist: 0 };
    this.targets = { rain: 0, snow: 0, mist: 0 };
    this.time = 0;
    this._initRain();
    this._initSnow();
    this._initMist();
  }

  _initRain() {
    this.rainCount = 1300;
    this.rainPos = new Float32Array(this.rainCount * 6);
    this.rainDrops = [];
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({ x: rand(-24, 24), y: rand(-1, 20), z: rand(-36, 12), speed: rand(19, 31), len: rand(.32, .86) });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xb1dcff, transparent: true, opacity: 0, depthWrite: false, toneMapped: true });
    this.rain = new THREE.LineSegments(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 6;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  _initSnow() {
    this.snowCount = 1750;
    this.snowPos = new Float32Array(this.snowCount * 3);
    this.snowFlakes = [];
    for (let i = 0; i < this.snowCount; i++) {
      this.snowFlakes.push({ x: rand(-27, 27), y: rand(-1, 20), z: rand(-38, 14), fall: rand(.85, 2.4), phase: rand(0, 6.28), sway: rand(.25, .95), size: rand(.075, .2) });
      this.snowPos[i * 3 + 1] = -30;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({
      map: createGlowTexture(), color: 0xd4efff, size: .54, sizeAttenuation: true, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    this.snow = new THREE.Points(geo, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 7;
    this.snow.visible = false;
    this.scene.add(this.snow);
  }

  _initMist() {
    this.mist = new THREE.Group();
    this.mist.frustumCulled = false;
    this.mistSprites = [];
    this.mistTexture = createSmokeTexture();
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.mistTexture, color: new THREE.Color(i % 3 === 0 ? '#f2e5c9' : '#d3e1df'),
        transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: true,
      });
      const s = new THREE.Sprite(mat);
      const x = rand(-65, 65), y = rand(-3.5, 9), z = rand(-92, -10);
      s.position.set(x, y, z);
      s.scale.set(rand(34, 78), rand(9, 22), 1);
      s.userData = { baseX: x, speed: rand(.18, .65), baseOpacity: rand(.014, .046), phase: rand(0, 6.28), drifty: rand(.1, .35) };
      s.renderOrder = 3;
      this.mist.add(s);
      this.mistSprites.push(s);
    }
    this.mist.visible = false;
    this.scene.add(this.mist);
  }

  setTargets(weather) {
    this.targets.rain = weather.weatherRain || 0;
    this.targets.snow = weather.weatherSnow || 0;
    this.targets.mist = weather.weatherMist || 0;
  }

  snap(weather, camera = null) {
    const was = { ...this.weights };
    this.setTargets(weather);
    this.weights.rain = this.targets.rain;
    this.weights.snow = this.targets.snow;
    this.weights.mist = this.targets.mist;
    if (camera) {
      if (was.rain < .01 && this.weights.rain >= .01) this.resetAroundCamera(camera);
      if (was.snow < .01 && this.weights.snow >= .01) this.resetAroundCamera(camera);
    }
    this._applyVisibility();
  }

  _applyVisibility() {
    const { rain, snow, mist } = this.weights;
    this.rain.visible = rain > .008;
    this.rainMat.opacity = Math.min(.62, rain * .4);
    this.snow.visible = snow > .008;
    this.snowMat.opacity = Math.min(.92, snow * .82);
    this.mist.visible = mist > .008;
    for (const s of this.mistSprites) s.material.opacity = s.userData.baseOpacity * mist;
  }

  resetAroundCamera(camera) {
    // call when theme turns on so drops appear around the newly focused car instead of world origin
    for (const d of this.rainDrops) { d.x = camera.position.x + rand(-24, 24); d.y = camera.position.y + rand(-4, 18); d.z = camera.position.z + rand(-32, 18); }
    for (const f of this.snowFlakes) { f.x = camera.position.x + rand(-27, 27); f.y = camera.position.y + rand(-4, 18); f.z = camera.position.z + rand(-36, 16); }
  }

  update(dt, camera, weather) {
    this.setTargets(weather);
    const was = { ...this.weights };
    const rate = 2.1;
    this.weights.rain = damp(this.weights.rain, this.targets.rain, rate, dt);
    this.weights.snow = damp(this.weights.snow, this.targets.snow, rate, dt);
    this.weights.mist = damp(this.weights.mist, this.targets.mist, rate, dt);
    if (was.rain < .01 && this.weights.rain >= .01) this.resetAroundCamera(camera);
    if (was.snow < .01 && this.weights.snow >= .01) this.resetAroundCamera(camera);
    this._applyVisibility();
    this.time += dt;
    const t = this.time;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;

    if (this.weights.rain > .006) {
      const p = this.rainPos;
      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.y -= d.speed * dt; d.x -= dt * 2.3; d.z += dt * 1.1;
        if (d.y < camera.position.y - 4 || Math.abs(d.x - cx) > 30 || Math.abs(d.z - cz) > 36) {
          d.x = cx + rand(-25, 25); d.y = cy + rand(4, 19); d.z = cz + rand(-35, 15);
        }
        const k = i * 6, slope = d.len / 2.2;
        p[k] = d.x; p[k + 1] = d.y; p[k + 2] = d.z;
        p[k + 3] = d.x + .09 * slope * 3; p[k + 4] = d.y + d.len; p[k + 5] = d.z - .045 * slope * 3;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }

    if (this.weights.snow > .006) {
      const p = this.snowPos;
      for (let i = 0; i < this.snowCount; i++) {
        const f = this.snowFlakes[i];
        f.y -= f.fall * dt;
        f.x += (Math.sin(t * .8 + f.phase) * f.sway - 1.15) * dt;
        f.z += Math.cos(t * .57 + f.phase) * f.sway * .55 * dt;
        if (f.y < camera.position.y - 4.2 || Math.abs(f.x - cx) > 31 || Math.abs(f.z - cz) > 40) {
          f.x = cx + rand(-27, 27); f.y = cy + rand(6, 19); f.z = cz + rand(-37, 16);
        }
        p[i * 3] = f.x; p[i * 3 + 1] = f.y; p[i * 3 + 2] = f.z;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    if (this.weights.mist > .006) {
      this.mist.position.copy(camera.position);
      this.mist.quaternion.copy(camera.quaternion);
      for (const s of this.mistSprites) {
        const u = s.userData;
        u.baseX += u.speed * dt;
        if (u.baseX > 72) u.baseX = -72;
        s.position.x = u.baseX;
        s.position.y += Math.sin(t * .18 + u.phase) * u.drifty * dt;
      }
    }
  }
}
