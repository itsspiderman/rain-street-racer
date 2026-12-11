// Rival drivers. Each follows its own line round the track, steers for a point
// ahead of itself, brakes for the corners that are coming and now and then
// makes a small mistake. It drives through the same car physics as the player.

import { NITRO_BOOST } from './car.js';

const LOOK_BASE = 8;          // metres ahead on the track to steer for, at rest
const LOOK_PER_SPEED = 0.4;   // more look-ahead the faster it goes
const CORNER_LOOK = 50;       // how far ahead it checks for corners to slow for
const MISTAKE_LENGTH = 0.7;   // seconds a mistake lasts
const MISTAKE_GAP = [7, 14];  // seconds between mistakes, when the race says nothing
const NITRO_LOOK = 120;       // metres of road checked ahead before a rival spends nitro
const NITRO_START = 0.6;      // least charge a rival needs to start a burst
const NITRO_BURN = 0.4;       // charge a rival spends per second while boosting
const NITRO_RECHARGE = 0.03;  // charge a rival regains per second
// The track is curved almost everywhere, so a rival boosts where the road ahead
// is flatter than most: the corner limit there is well above its top speed.
const FLAT_ROAD = 1.25;

function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/// Writes this frame's controls into driver.controls and returns them.
export function rivalControls(car, driver, track, time, dt) {
  const c = driver.controls;
  const speed = Math.hypot(car.vx, car.vz);

  // Steer for a point on its own line, a little way ahead.
  const ahead = track.indexAt(car.s + LOOK_BASE + speed * LOOK_PER_SPEED);
  const lane = driver.lane + Math.sin(time * 0.6 + driver.seed) * 1.2;
  const tx = track.px[ahead] + track.rx[ahead] * lane;
  const tz = track.pz[ahead] + track.rz[ahead] * lane;
  const error = wrapAngle(Math.atan2(tx - car.x, tz - car.z) - car.yaw);
  c.steer = -Math.max(-1, Math.min(1, error * 2.4));
  c.handbrake = false;

  // The speed it wants: its top speed, or the fastest the next corners allow.
  let corner = Infinity;
  for (let d = 0; d <= CORNER_LOOK; d += 10) {
    corner = Math.min(corner, track.limit[track.indexAt(car.s + d)]);
  }
  // Nitro on a straight: a burst while the road ahead is clear, with charge to
  // spend and no mistake under way. It never starts on a bend.
  let clear = driver.mistakeLeft <= 0;
  for (let d = 0; clear && d <= NITRO_LOOK; d += 10) {
    clear = track.limit[track.indexAt(car.s + d)] > car.top * FLAT_ROAD;
  }
  if (car.boosting) {
    driver.charge = Math.max(0, driver.charge - NITRO_BURN * dt);
    car.boosting = clear && driver.charge > 0;
  } else {
    driver.charge = Math.min(1, driver.charge + NITRO_RECHARGE * dt);
    car.boosting = clear && driver.charge > NITRO_START;
  }

  const target = Math.min(car.top * (car.boosting ? NITRO_BOOST : 1) * driver.pace, corner * driver.skill);
  c.throttle = speed < target ? 1 : 0;
  c.brake = speed > target + 4 ? 1 : 0;

  // Now and then a small mistake: off the throttle and a wider line.
  driver.nextMistake -= dt;
  if (driver.mistakeLeft > 0) {
    driver.mistakeLeft -= dt;
    c.throttle = 0;
    c.brake = 0;
    c.steer *= 0.5;
  } else if (driver.nextMistake <= 0) {
    // How often a rival errs is the race's to say, since the level it is driven
    // at decides it: a driver without a range keeps the game's own.
    const gap = driver.mistakeGap ?? MISTAKE_GAP;
    driver.mistakeLeft = MISTAKE_LENGTH;
    driver.nextMistake = gap[0] + Math.random() * (gap[1] - gap[0]);
  }
  return c;
}
