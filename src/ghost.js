// The ghost of the quickest lap: the line the player drove, sampled every frame
// and replayed as a translucent outline of the coupe.
//
// A lap is kept only when it beats the quickest one held so far on the same
// street, so each street has its own ghost and a quick lap on one never hides
// the other's. The ghost of a street is kept while the page is open, so it is
// still there when the race comes back to that street. Until a lap is finished
// there is nothing to replay, so the first lap of a race has no ghost at all.
//
// The ghost is drawn as the edges of the coupe's own parts, in the paint the
// player picked: it should read as the player's own car to chase through the
// rain, not as a second one.

import * as THREE from 'three';
import { createCarMesh } from './car.js';
import { getPaint } from './records.js';

const GHOST_OPACITY = 0.5;        // alpha of the outline while the player is behind it
const FADE_RATE = 3.5;            // how quickly the outline fades in and out, per second
const GHOST_LIFT = 0.35;          // how far the paint is lifted toward white to read at night

// The quickest lap of each street, keyed by its id. The line is a sample per
// frame, too much for local storage, so it is kept for as long as the page is
// open and the bests themselves are kept by records.js.
const bestLaps = new Map();   // street id -> { samples, best }

// The coupe's own paint, lifted toward white so the outline still reads against
// the dark street.
function ghostColour() {
  return new THREE.Color(getPaint()).lerp(new THREE.Color(0xffffff), GHOST_LIFT);
}

/// The coupe's outline: every part of its body as its edges, all in one light,
/// transparent material, so the whole ghost fades as one.
function createOutline() {
  const source = createCarMesh(0xc8102e);
  const material = new THREE.LineBasicMaterial({
    color: ghostColour(),
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const group = new THREE.Group();
  const geometries = new Set();
  source.traverse((part) => {
    if (!part.isMesh) return;
    geometries.add(part.geometry);
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(part.geometry, 30), material);
    outline.position.copy(part.position);
    outline.rotation.copy(part.rotation);
    group.add(outline);
  });
  // The coupe itself only gave the outline its shapes.
  for (const geometry of geometries) geometry.dispose();
  return { group, material };
}

/// Forgets one street's ghost, for when its bests are cleared: the other
/// street keeps its own.
export function forgetGhost(trackId) {
  bestLaps.delete(trackId);
}

export class Ghost {
  /// The ghost of one street: `trackId` says whose quickest lap is replayed.
  constructor(trackId) {
    const { group, material } = createOutline();
    const saved = bestLaps.get(trackId);
    this.trackId = trackId;
    this.mesh = group;
    this.material = material;
    this.samples = saved ? saved.samples : [];   // the street's quickest lap: { t, s, x, z, yaw }
    this.lap = [];       // the lap being driven now, in the same shape
    this.best = saved ? saved.best : null;    // seconds of the street's quickest lap
    this.time = 0;       // seconds into the lap being driven
    this.index = 0;      // the sample the replay has reached
    this.opacity = 0;
    this.mesh.visible = false;
  }

  /// Starts the lap being driven now: at the line and after every lap.
  restart() {
    this.lap = [];
    this.time = 0;
    this.index = 0;
  }

  /// Adds this frame to the lap being driven. `span` is how far into the lap the
  /// player is, in metres, so the ghost and the player are compared on the same
  /// measure however the track loops.
  sample(dt, car, span) {
    this.time += dt;
    this.lap.push({ t: this.time, s: span, x: car.x, z: car.z, yaw: car.yaw });
  }

  /// Ends the lap being driven, and keeps it as this street's ghost when it is
  /// the quickest lap there so far.
  finishLap(lapTime) {
    if (this.best !== null && lapTime >= this.best) return false;
    this.best = lapTime;
    this.samples = this.lap;
    this.index = 0;
    bestLaps.set(this.trackId, { samples: this.samples, best: this.best });
    return true;
  }

  /// Puts the ghost on the quickest lap's line at `time` into the lap, and fades
  /// it out once the player has gone ahead of it. `showing` is false while the
  /// cars are held or the player has finished.
  replay(dt, time, playerSpan, showing) {
    const samples = this.samples;
    const live = showing && samples.length > 1 && time <= samples[samples.length - 1].t + 1;
    let ahead = false;
    if (live) {
      // The replay only ever moves forward, so the search starts where it was.
      while (this.index < samples.length - 2 && samples[this.index + 1].t < time) this.index++;
      while (this.index > 0 && samples[this.index].t > time) this.index--;
      const a = samples[this.index];
      const b = samples[Math.min(this.index + 1, samples.length - 1)];
      const step = b.t - a.t;
      const k = step > 0 ? Math.min(1, Math.max(0, (time - a.t) / step)) : 0;
      this.mesh.position.set(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);

      let turn = b.yaw - a.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.mesh.rotation.y = a.yaw + turn * k;

      ahead = playerSpan > a.s + (b.s - a.s) * k;
    }

    const target = live && !ahead ? GHOST_OPACITY : 0;
    this.opacity += (target - this.opacity) * (1 - Math.exp(-FADE_RATE * dt));
    this.material.opacity = this.opacity;
    this.mesh.visible = this.opacity > 0.01;
  }

  dispose() {
    this.mesh.traverse((part) => part.geometry?.dispose());
    this.material.dispose();
  }
}
