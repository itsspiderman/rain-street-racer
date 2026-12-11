// The car: a sleek red coupe built from primitives, and the arcade physics it is
// driven with.
//
// Handling is all grip. The nose turns at once, but the velocity only follows
// it through lateral grip, so when grip is low the car keeps sliding sideways
// as it turns. Grip falls with speed, and the handbrake drops it almost to
// nothing, which kicks the rear out and holds a long slide.

import * as THREE from 'three';
import { TRACK_LIMIT } from './track.js';
import { isDay } from './lighting.js';

const ACCEL = 13;             // m/s² at rest, tapering to nothing at the top speed
const BRAKE = 24;             // m/s²
const REVERSE_ACCEL = 8;      // m/s²
const REVERSE_TOP = 10;       // m/s
const DRAG = 0.005;           // fraction of speed lost per second
const STEER_RATE = 1.7;       // rad/s of turn at full lock, at low speed
const GRIP = 9;               // lateral grip, per second
const HANDBRAKE_GRIP = 2.2;   // lateral grip with the handbrake on, per second
const SLIDE_SCRUB = 0.35;     // how fast sliding bleeds speed
const WALL_SCRAPE = 0.92;     // speed kept each frame against a barrier
const HANDBRAKE_KICK = 4;     // m/s of sideways push when the handbrake goes on
export const NITRO_BOOST = 1.3; // top speed and acceleration multiplier during a burst
const BOOST_RATE = 8;         // how quickly a burst comes on and dies away, per second

/// The car's body, with its nose along +Z. Built once per car from primitives.
export function createCarMesh(color) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 0.15, metalness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141419, roughness: 0.6 });
  // The lamps of the car glow at night only: in the daylight a head light reads
  // as clear glass and a tail light as red paint.
  const glow = isDay() ? 0 : 1;
  const head = new THREE.MeshStandardMaterial({
    color: 0xfff6dc, emissive: 0xfff1c0, emissiveIntensity: 1.5 * glow
  });
  const tail = new THREE.MeshStandardMaterial({
    color: 0x3a0505, emissive: 0xff1a1a, emissiveIntensity: 1.2 * glow
  });
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 18);
  wheel.rotateZ(Math.PI / 2);

  const part = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    // The coupe throws its shadow across the road in the daylight.
    mesh.castShadow = true;
    group.add(mesh);
  };

  part(new THREE.BoxGeometry(2.0, 0.6, 4.3), paint, 0, 0.55, 0);
  part(new THREE.BoxGeometry(1.9, 0.4, 0.9), paint, 0, 0.45, 2.3);
  part(new THREE.BoxGeometry(1.6, 0.5, 2.1), glass, 0, 1.0, -0.3);
  part(new THREE.BoxGeometry(1.7, 0.1, 1.6), paint, 0, 1.3, -0.3);
  part(new THREE.BoxGeometry(1.9, 0.08, 0.5), dark, 0, 1.0, -2.0);
  part(new THREE.BoxGeometry(0.1, 0.3, 0.1), dark, -0.7, 0.85, -2.0);
  part(new THREE.BoxGeometry(0.1, 0.3, 0.1), dark, 0.7, 0.85, -2.0);
  for (const x of [-1.02, 1.02]) {
    for (const z of [1.35, -1.35]) part(wheel, dark, x, 0.36, z);
  }
  for (const x of [-0.6, 0.6]) {
    part(new THREE.BoxGeometry(0.5, 0.12, 0.05), head, x, 0.6, 2.76);
    part(new THREE.BoxGeometry(0.6, 0.15, 0.05), tail, x, 0.6, -2.17);
  }
  return group;
}

/// Two exhaust flames behind the car, hidden until a nitro burst lights them.
function addFlames(group) {
  const geometry = new THREE.ConeGeometry(0.22, 1.4, 8).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 });
  return [-0.5, 0.5].map((x) => {
    const flame = new THREE.Mesh(geometry, material);
    flame.position.set(x, 0.35, -2.3);
    flame.visible = false;
    group.add(flame);
    return flame;
  });
}

export class Car {
  constructor({ color, top, lane, gap, track }) {
    this.top = top;
    this.mesh = createCarMesh(color);
    this.lapsDone = 0;
    this.impact = false;
    this.boosting = false;   // set by whoever drives the car: a nitro burst is running
    this.boostLevel = 0;     // 0 to 1, eased toward the burst state
    this.flames = addFlames(this.mesh);
    this.handbrakeHeld = false;
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    // Distance travelled from the start line: negative until the car crosses it.
    this.distance = -gap;

    // Starts on the grid, behind the line, in its lane.
    const index = track.indexAt(track.wrap(-gap));
    this.x = track.px[index] + track.rx[index] * lane;
    this.z = track.pz[index] + track.rz[index] * lane;
    this.yaw = Math.atan2(track.tx[index], track.tz[index]);
    const hit = track.locate(this.x, this.z, null);
    this.s = hit.s;
    this.hint = hit.index;
    this.syncMesh();
  }

  /// Advances the car by dt. controls: steer (-1 left .. 1 right), throttle and
  /// brake (0 or 1), handbrake (boolean).
  update(dt, controls, track) {
    this.boostLevel += ((this.boosting ? 1 : 0) - this.boostLevel) * (1 - Math.exp(-BOOST_RATE * dt));
    const surge = 1 + (NITRO_BOOST - 1) * this.boostLevel;
    const top = this.top * surge;
    this.impact = false;
    const speed = Math.hypot(this.vx, this.vz);
    const forwardSpeed = this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);

    // The nose turns. Steering needs some speed to bite and tightens less as the car goes faster.
    const authority = Math.min(speed / 12, 1);
    const turn = STEER_RATE * authority * (1 - 0.6 * Math.min(speed / top, 1));
    this.yaw -= controls.steer * turn * Math.sign(forwardSpeed || 1) * dt;

    // Split the velocity into along the nose and across it.
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = -fz;
    const rz = fx;
    let vF = this.vx * fx + this.vz * fz;
    let vR = this.vx * rx + this.vz * rz;

    // Handbrake: the rear steps out, away from the side the wheel is turned.
    if (controls.handbrake && !this.handbrakeHeld && speed > 15) {
      vR -= controls.steer * HANDBRAKE_KICK;
    }
    this.handbrakeHeld = controls.handbrake;

    if (controls.throttle) vF += ACCEL * surge * controls.throttle * Math.max(0, 1 - vF / top) * dt;
    if (controls.brake) {
      vF = vF > 0.5
        ? Math.max(0, vF - BRAKE * dt)
        : Math.max(-REVERSE_TOP, vF - REVERSE_ACCEL * dt);
    }
    vF -= vF * DRAG * dt;

    // Sliding scrubs speed, and grip pulls the slide back into line.
    vF *= 1 - Math.min(Math.abs(vR) / 20, 1) * SLIDE_SCRUB * dt;
    const grip = (controls.handbrake ? HANDBRAKE_GRIP : GRIP) * (1 - 0.3 * Math.min(speed / top, 1));
    vR *= Math.exp(-grip * dt);

    this.vx = fx * vF + rx * vR;
    this.vz = fz * vF + rz * vR;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // The barriers: a car that reaches one is pushed back and loses speed.
    const hit = track.locate(this.x, this.z, this.hint);
    if (Math.abs(hit.offset) > TRACK_LIMIT) {
      this.impact = true;
      const side = Math.sign(hit.offset);
      const i = hit.index;
      const excess = hit.offset - side * TRACK_LIMIT;
      this.x -= track.rx[i] * excess;
      this.z -= track.rz[i] * excess;
      const into = this.vx * track.rx[i] + this.vz * track.rz[i];
      if (into * side > 0) {
        this.vx -= track.rx[i] * into;
        this.vz -= track.rz[i] * into;
      }
      this.vx *= WALL_SCRAPE;
      this.vz *= WALL_SCRAPE;
    }

    // Progress along the track, unwrapped so that laps add up.
    let delta = hit.s - this.s;
    if (delta > track.length / 2) delta -= track.length;
    else if (delta < -track.length / 2) delta += track.length;
    this.distance += delta;
    this.s = hit.s;
    this.hint = hit.index;
  }

  syncMesh() {
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.yaw;
    const flicker = 0.8 + Math.random() * 0.4;
    for (const flame of this.flames) {
      flame.visible = this.boostLevel > 0.05;
      flame.scale.z = this.boostLevel * flicker;
    }
  }
}
