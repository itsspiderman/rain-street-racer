// Rain and the splashes it makes on the road. The rain is a field of thin
// streaks that falls round the car and wraps as the car moves, so it never runs
// out and never has to be respawned. Fast driving throws spray up from the road
// behind the rear wheels.
//
// How heavy it falls is its own: the whole field is held, and only its head is
// drawn, so the rain thins to a drizzle and thickens to a downpour again without
// being rebuilt. The weather a race begins in is picked on the title screen.

import * as THREE from 'three';
import { isDay } from './lighting.js';

const DROPS = 3000;
const FIELD = 40;           // the rain fills a square this wide, centred on the car
const FIELD_HEIGHT = 20;    // and this tall
const FALL = 28;            // m/s
const STREAK = 1.2;         // length of each streak, in metres
const SPLASHES = 48;
const SPLASH_LIFE = 0.35;   // seconds a splash lasts
const SPLASH_SPEED = 12;    // m/s below which the car throws up no spray
const LIGHTEST = 0.25;      // the share of the field a drizzle still keeps drawing

// The weather a race can begin in, with how heavy the rain falls at its start:
// it turns from one toward the other as the race runs.
export const WEATHERS = [
  { id: 'fair', name: 'Fair', fall: 0.3 },
  { id: 'rain', name: 'Rain', fall: 0.65 },
  { id: 'downpour', name: 'Downpour', fall: 1 }
];

const FIRST_WEATHER = WEATHERS[1].id;

// The weather the next race begins in, kept for as long as the page is open.
let chosen = FIRST_WEATHER;

/// The weather the next race begins in.
export function chosenWeather() {
  return chosen;
}

/// Picks the weather the next race begins in.
export function chooseWeather(id) {
  if (WEATHERS.some((weather) => weather.id === id)) chosen = id;
}

/// How heavy the rain falls in the chosen weather.
export function weatherFall() {
  const weather = WEATHERS.find((entry) => entry.id === chosen) ?? WEATHERS[1];
  return weather.fall;
}

// Wraps value into the square of size around centre, so a drop that leaves one
// side of the field comes back in at the other.
function wrapAround(value, centre, size) {
  const d = value - centre;
  return centre + ((((d + size / 2) % size) + size) % size - size / 2);
}

export class Rain {
  constructor() {
    this.drops = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) {
      this.drops[i * 3] = (Math.random() - 0.5) * FIELD;
      this.drops[i * 3 + 1] = Math.random() * FIELD_HEIGHT;
      this.drops[i * 3 + 2] = (Math.random() - 0.5) * FIELD;
    }

    // Each streak is two points: its head, and a tail STREAK metres above it.
    this.lines = new Float32Array(DROPS * 6);
    this.linePositions = new THREE.BufferAttribute(this.lines, 3).setUsage(THREE.DynamicDrawUsage);
    const streakGeometry = new THREE.BufferGeometry();
    streakGeometry.setAttribute('position', this.linePositions);
    this.streaks = new THREE.LineSegments(
      streakGeometry,
      new THREE.LineBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.3, depthWrite: false })
    );
    // The streaks move every frame, so their bounds from the start would cull them.
    this.streaks.frustumCulled = false;

    this.splashes = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.35, 0.5, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.4, depthWrite: false }),
      SPLASHES
    );
    this.splashes.frustumCulled = false;
    this.splashLife = new Float32Array(SPLASHES);
    this.splashX = new Float32Array(SPLASHES);
    this.splashZ = new Float32Array(SPLASHES);
    this.nextSplash = 0;
    this.spawnTimer = 0;
    // The street is dressed in the downpour until a scene says how heavy to fall.
    this.fall = 1;

    this.matrix = new THREE.Matrix4();
    this.position = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
  }

  addTo(root) {
    // Rain against a bright sky has to be a shade stronger and paler than at
    // night, or the streaks disappear into the light.
    if (isDay()) {
      this.streaks.material.opacity = 0.45;
      this.streaks.material.color.setHex(0xdfe9f4);
    }
    root.add(this.streaks, this.splashes);
  }

  /// How heavy the rain falls, from 0 (a drizzle) to 1 (the downpour the street
  /// is dressed in). Only the head of the field is drawn, so a lull thins the
  /// streaks out without the field being rebuilt, and the spray falls off with it.
  setFall(fall) {
    const share = Math.max(0, Math.min(fall, 1));
    this.fall = share;
    const drops = Math.round(DROPS * (LIGHTEST + (1 - LIGHTEST) * share));
    this.streaks.geometry.setDrawRange(0, drops * 2);
    this.splashes.count = Math.round(SPLASHES * share);
  }

  update(dt, car) {
    const drops = this.drops;
    const lines = this.lines;
    for (let i = 0; i < DROPS; i++) {
      const k = i * 3;
      drops[k] = wrapAround(drops[k], car.x, FIELD);
      drops[k + 2] = wrapAround(drops[k + 2], car.z, FIELD);
      drops[k + 1] = (((drops[k + 1] - FALL * dt) % FIELD_HEIGHT) + FIELD_HEIGHT) % FIELD_HEIGHT;

      const l = i * 6;
      lines[l] = drops[k];
      lines[l + 1] = drops[k + 1];
      lines[l + 2] = drops[k + 2];
      lines[l + 3] = drops[k];
      lines[l + 4] = drops[k + 1] + STREAK;
      lines[l + 5] = drops[k + 2];
    }
    this.linePositions.needsUpdate = true;

    const speed = Math.hypot(car.vx, car.vz);
    this.spawnTimer -= dt;
    // The spray falls off with the rain: a drizzle throws up almost nothing.
    if (speed > SPLASH_SPEED && this.spawnTimer <= 0 && Math.random() < this.fall) {
      this.spawnTimer = 0.02 + Math.random() * 0.03;
      // Spray comes from behind the rear wheels, scattered a little either side.
      const i = this.nextSplash;
      this.nextSplash = (i + 1) % SPLASHES;
      this.splashLife[i] = SPLASH_LIFE;
      this.splashX[i] = car.x - Math.sin(car.yaw) * 2.2 + (Math.random() - 0.5) * 2.5;
      this.splashZ[i] = car.z - Math.cos(car.yaw) * 2.2 + (Math.random() - 0.5) * 2.5;
    }

    for (let i = 0; i < SPLASHES; i++) {
      this.splashLife[i] = Math.max(0, this.splashLife[i] - dt);
      const life = this.splashLife[i];
      // A ring opens out and is gone; zero scale hides one that has finished.
      const grow = life > 0 ? 0.6 + (1 - life / SPLASH_LIFE) * 1.8 : 0;
      this.position.set(this.splashX[i], 0.04, this.splashZ[i]);
      this.scale.set(grow, 1, grow);
      this.splashes.setMatrixAt(i, this.matrix.compose(this.position, this.rotation, this.scale));
    }
    this.splashes.instanceMatrix.needsUpdate = true;
  }
}
