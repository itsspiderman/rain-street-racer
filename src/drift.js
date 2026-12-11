// Drift scoring: points for sliding, a combo that chains drifts together, and
// the readouts for both. A drift is a stretch of sideways slip at a useful
// speed. Points accrue while it lasts, scaled by speed and angle and by the
// combo multiplier in effect. The chain breaks after a short spell of straight
// driving, or at once on a crash with a barrier or another car.

import { addText } from './hud.js';

const SLIP_MIN = 0.22;      // radians (about 13 degrees) of slip before a slide counts as a drift
const SPEED_MIN = 14;       // m/s (about 50 km/h) below which a slide earns nothing
const RATE = 6;             // points per second, per m/s of speed and per radian of slip
const CHAIN_STEP = 0.5;     // multiplier added for each drift in the chain
const CHAIN_MAX = 5;        // the most the multiplier can reach
const CHAIN_GRACE = 1.5;    // seconds of straight driving before the chain breaks
const POPUP_LIFE = 1.1;     // seconds a drift's points stay on screen

function wrapAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class DriftScorer {
  constructor() {
    this.score = 0;
    this.drifts = 0;          // completed drifts in the current chain
    this.multiplier = 1;
    this.best = 1;            // highest multiplier reached in the race
    this.drifting = false;
    this.segmentPoints = 0;   // points of the drift being driven now
    this.sinceDrift = 0;
    this.popups = [];

    this.scoreText = addText('', { top: '48px', left: '16px' });
    this.comboText = addText('', { top: '76px', left: '16px' });
    this.render();
  }

  /// Called once a frame with the player's car. `racing` is false once the race is over.
  update(dt, car, racing) {
    if (racing && car.impact) this.crash();

    const speed = Math.hypot(car.vx, car.vz);
    const slip = Math.abs(wrapAngle(Math.atan2(car.vx, car.vz) - car.yaw));

    if (racing && !car.impact && speed > SPEED_MIN && slip > SLIP_MIN) {
      if (!this.drifting) {
        this.drifting = true;
        this.segmentPoints = 0;
      }
      const gain = RATE * speed * slip * dt * this.multiplier;
      this.score += gain;
      this.segmentPoints += gain;
      this.sinceDrift = 0;
    } else {
      this.endDrift();
      this.sinceDrift += dt;
      if (this.sinceDrift > CHAIN_GRACE) this.breakChain();
    }

    this.updatePopups(dt);
    this.render();
  }

  // A drift that ends is counted in the chain and shows its points.
  endDrift() {
    if (!this.drifting) return;
    this.drifting = false;
    this.drifts += 1;
    this.multiplier = Math.min(1 + CHAIN_STEP * this.drifts, CHAIN_MAX);
    this.best = Math.max(this.best, this.multiplier);
    this.spawnPopup(this.segmentPoints);
  }

  // A crash keeps the points already banked, but the slide in progress does not
  // count as a finished drift and the chain starts again.
  crash() {
    this.drifting = false;
    this.breakChain();
  }

  breakChain() {
    this.drifts = 0;
    this.multiplier = 1;
  }

  spawnPopup(points) {
    const el = addText(`+${Math.round(points).toLocaleString()}`, {
      top: '32%', left: '0', right: '0', textAlign: 'center', fontSize: '26px'
    });
    this.popups.push({ el, life: POPUP_LIFE });
  }

  updatePopups(dt) {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const popup = this.popups[i];
      popup.life -= dt;
      if (popup.life <= 0) {
        popup.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      const t = 1 - popup.life / POPUP_LIFE;
      popup.el.style.opacity = String(1 - t);
      popup.el.style.transform = `translateY(${-t * 40}px)`;
    }
  }

  render() {
    this.scoreText.textContent = `Drift ${Math.round(this.score).toLocaleString()}`;
    this.comboText.textContent = `Combo x${this.multiplier.toFixed(1)}`;
  }
}
