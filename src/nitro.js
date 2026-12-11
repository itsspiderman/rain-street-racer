// The nitro boost for the player: a charge that builds while driving, faster
// in a drift and at speed, and a burst that spends it. This decides when a
// burst runs and shows the charge as a bar; the car itself draws the flames and
// gives the extra speed.

import { addText } from './hud.js';

const BURST_TIME = 2.5;   // seconds a full charge lasts once spent
const GAIN_IDLE = 0.02;   // charge per second from simply driving
const GAIN_DRIFT = 0.15;  // extra charge per second while drifting
const GAIN_FAST = 0.04;   // extra charge per second above FAST_SHARE of top speed
const FAST_SHARE = 0.7;

export class Nitro {
  constructor() {
    this.charge = 0;
    this.active = false;
    this.held = false;

    this.bar = addText('', {
      top: '104px',
      left: '16px',
      width: '160px',
      height: '10px',
      borderRadius: '5px',
      overflow: 'hidden',
      background: 'rgba(255, 255, 255, 0.15)'
    });
    this.fill = document.createElement('div');
    Object.assign(this.fill.style, {
      height: '100%',
      width: '0%',
      borderRadius: '5px',
      background: 'linear-gradient(90deg, #ff7a2a, #ffd27a)'
    });
    this.bar.appendChild(this.fill);
  }

  /// Runs once a frame before the car moves. wantBoost is the nitro control
  /// held this frame. A fresh press starts a burst if the bar has charge, and
  /// the burst runs until the charge is spent. Holding the control does not
  /// chain bursts as the charge refills.
  update(dt, car, drifting, wantBoost) {
    const pressed = wantBoost && !this.held;
    this.held = wantBoost;
    if (!this.active && pressed && this.charge > 0) this.active = true;

    if (this.active) {
      this.charge = Math.max(0, this.charge - dt / BURST_TIME);
      if (this.charge === 0) this.active = false;
    } else {
      const speed = Math.hypot(car.vx, car.vz);
      let gain = GAIN_IDLE;
      if (drifting) gain += GAIN_DRIFT;
      if (speed > FAST_SHARE * car.top) gain += GAIN_FAST;
      this.charge = Math.min(1, this.charge + gain * dt);
    }

    car.boosting = this.active;
    this.fill.style.width = `${this.charge * 100}%`;
  }
}
