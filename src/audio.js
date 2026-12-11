// Engine, tyre and rain sound for the race, and the nitro whoosh, all made with
// Web Audio from oscillators and noise: no audio files. Browsers only let audio
// start after a tap or key press, so nothing is built until the first one. The
// audio context then lives for the whole page, each race builds its own sound on
// it and tears that down when it restarts. Mute is shared by every race.

import { Music } from './music.js';

const MASTER_GAIN = 0.8;
const GEAR_TOPS = [0.2, 0.36, 0.52, 0.68, 0.84, 1]; // share of top speed where each gear runs out
const RPM_IDLE = 0.35;        // engine speed at idle, as a share of the redline
const RPM_SMOOTH = 0.05;      // seconds the engine note takes to follow the car's speed
const BLOW_OFF_SHARE = 0.4;   // lifting off above this share of top speed makes the blow-off
const SQUEAL_SLIP = 0.12;     // slip angle (radians) at which the tyres start to squeal
const SQUEAL_FULL = 0.37;     // slip angle at which the squeal is at full volume
const UNLOCK_EVENTS = ['pointerdown', 'keydown'];

let context = null;
let master = null;
let noise = null;
let muted = false;
// The options over the race switch the engine and the soundtrack separately, so
// a driver can keep one and drop the other.
let soundOn = true;
let musicOn = true;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function isMuted() {
  return muted;
}

/// Mutes or unmutes everything the race plays. Returns the new state.
export function toggleMute() {
  muted = !muted;
  if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, context.currentTime, 0.05);
  return muted;
}

/// Whether the engine, tyre and rain sound of the race is on.
export function isSoundOn() {
  return soundOn;
}

/// Turns the engine, tyre and rain sound of the race on or off, and says which
/// it now is. The soundtrack is its own switch.
export function toggleSound() {
  soundOn = !soundOn;
  return soundOn;
}

/// Whether the soundtrack is on.
export function isMusicOn() {
  return musicOn;
}

/// Turns the soundtrack on or off, and says which it now is.
export function toggleMusic() {
  musicOn = !musicOn;
  return musicOn;
}

// The page's one audio context, made on the first gesture, with two seconds of
// white noise that the sounds below loop or cut.
function ensureContext() {
  if (!context) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    context = new AudioCtx();
    master = context.createGain();
    master.gain.value = muted ? 0 : MASTER_GAIN;
    master.connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state !== 'running') context.resume();
  return context;
}

// An oscillator held at a set gain, playing for as long as the race does.
function oscillator(ctx, type, dest, gain) {
  const osc = ctx.createOscillator();
  osc.type = type;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  osc.connect(amp).connect(dest);
  osc.start();
  return { osc, amp };
}

// The shared noise, looped through a filter and held at a set gain.
function noiseLoop(ctx, dest, type, frequency, q, gain) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  source.connect(filter).connect(amp).connect(dest);
  source.start(0, Math.random() * 2);
  return { source, amp };
}

// A one-off burst of noise through a band-pass that sweeps from one frequency to
// another, then dies away. Used for the blow-off and the nitro whoosh.
function burst(ctx, dest, { frequency, sweepTo, q, peak, length }) {
  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(frequency, now);
  filter.frequency.exponentialRampToValueAtTime(sweepTo, now + length);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(peak, now + length * 0.15);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + length);
  source.connect(filter).connect(amp).connect(dest);
  source.start(now, Math.random() * 1.5);
  source.stop(now + length + 0.05);
}

export class RaceAudio {
  constructor() {
    this.graph = null;
    this.paused = false;
    this.onUnlock = () => this.build();
    if (context && context.state === 'running') this.build();
    else this.listen();
  }

  listen() {
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, this.onUnlock);
  }

  stopListening() {
    for (const type of UNLOCK_EVENTS) window.removeEventListener(type, this.onUnlock);
  }

  build() {
    this.stopListening();
    if (this.graph) return;
    const ctx = ensureContext();
    if (!ctx) return;

    const bus = ctx.createGain();
    bus.gain.value = soundOn ? 1 : 0;
    bus.connect(master);

    // Engine: a sawtooth for the firing note and a square an octave down for the
    // growl, through a low-pass that opens with the revs and the throttle.
    const engineBus = ctx.createGain();
    engineBus.connect(bus);
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.Q.value = 1.2;
    engineFilter.connect(engineBus);
    const saw = oscillator(ctx, 'sawtooth', engineFilter, 0.45);
    const growl = oscillator(ctx, 'square', engineFilter, 0.1);

    // Rain hiss under everything.
    const rain = noiseLoop(ctx, bus, 'lowpass', 2600, 0.7, 0.05);

    // Tyre squeal, held silent until the car slides.
    const squeal = noiseLoop(ctx, bus, 'bandpass', 1700, 3, 0);

    // The soundtrack goes straight to the master, so it shares the mute with the engine.
    const music = new Music(ctx, master, noise);

    this.graph = {
      bus,
      music,
      engineBus,
      engineFilter,
      saw,
      growl,
      rain,
      squeal,
      rpm: RPM_IDLE,
      throttle: 0,
      lastThrottle: 0,
      boosting: false,
      sources: [saw.osc, growl.osc, rain.source, squeal.source]
    };
  }

  /// Runs once a frame. throttle is 0 or 1, boosting is whether a nitro burst is
  /// running, and wantMusic is whether the soundtrack belongs in this moment. The
  /// options' own switches, and whether the race is paused, come on top of it.
  update(dt, car, throttle, boosting, wantMusic) {
    const g = this.graph;
    if (!g) return;
    const ctx = context;
    const now = ctx.currentTime;
    const speed = Math.hypot(car.vx, car.vz);
    const share = Math.min(speed / car.top, 1);

    // Gears: the speed runs up through each gear, and the note drops back at every change.
    let gear = 0;
    while (gear < GEAR_TOPS.length - 1 && share > GEAR_TOPS[gear]) gear++;
    const low = gear ? GEAR_TOPS[gear - 1] : 0;
    const within = clamp((share - low) / (GEAR_TOPS[gear] - low), 0, 1);
    g.rpm += (RPM_IDLE + (1 - RPM_IDLE) * within - g.rpm) * (1 - Math.exp(-dt / RPM_SMOOTH));
    g.throttle += (throttle - g.throttle) * (1 - Math.exp(-dt * 10));

    const pitch = 35 + 260 * g.rpm;
    g.saw.osc.frequency.setTargetAtTime(pitch, now, 0.02);
    g.growl.osc.frequency.setTargetAtTime(pitch / 2, now, 0.02);
    g.saw.amp.gain.setTargetAtTime(0.45 + 0.2 * g.throttle, now, 0.05);
    g.growl.amp.gain.setTargetAtTime(0.1 + 0.5 * g.throttle, now, 0.05);
    g.engineFilter.frequency.setTargetAtTime(300 + 1500 * g.rpm + 1200 * g.throttle + (boosting ? 800 : 0), now, 0.05);
    g.engineBus.gain.setTargetAtTime(0.08 + 0.2 * g.rpm, now, 0.05);

    // Lifting off at speed makes the throttle pop.
    if (g.lastThrottle > 0.5 && throttle < 0.5 && share > BLOW_OFF_SHARE) {
      burst(ctx, g.bus, { frequency: 1500, sweepTo: 900, q: 0.8, peak: 0.35, length: 0.35 });
    }
    g.lastThrottle = throttle;

    // A nitro burst starts with a rising whoosh.
    if (boosting && !g.boosting) {
      burst(ctx, g.bus, { frequency: 350, sweepTo: 3200, q: 1.2, peak: 0.45, length: 0.9 });
    }
    g.boosting = boosting;

    // The tyres squeal as the car slides, and only once it is moving.
    const slip = Math.abs(wrapAngle(Math.atan2(car.vx, car.vz) - car.yaw));
    const squealAmount = clamp((slip - SQUEAL_SLIP) / (SQUEAL_FULL - SQUEAL_SLIP), 0, 1) * clamp(speed / 18, 0, 1);
    g.squeal.amp.gain.setTargetAtTime(squealAmount * 0.22, now, 0.05);

    // The race itself is silent while it is paused and while the sound option
    // over it is off.
    g.bus.gain.setTargetAtTime(this.paused || !soundOn ? 0 : 1, now, 0.05);

    // The soundtrack fades in and out with the race, and ducks a little as the revs climb.
    g.music.target = wantMusic && musicOn && !this.paused ? 1 : 0;
    g.music.update(dt, g.rpm);
  }

  /// Holds the race's own sound while it is paused, so the menus over it are
  /// quiet, and brings it back when the race runs again.
  setPaused(paused) {
    this.paused = paused;
  }

  dispose() {
    this.stopListening();
    const g = this.graph;
    if (!g) return;
    for (const source of g.sources) source.stop();
    g.bus.disconnect();
    g.music.dispose();
    this.graph = null;
  }
}
