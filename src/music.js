// The race's soundtrack: a slow synthwave loop in A minor, made with Web Audio
// from oscillators and the shared noise, with no audio files. It is scheduled
// from the frame loop, a little ahead of the audio clock, so nothing runs on a
// timer of its own and a stall in the frames never piles up notes.

const BPM = 96;
const STEP = 60 / BPM / 4;   // a sixteenth note, in seconds
const BAR = 16;              // sixteenth notes in a bar
const AHEAD = 0.12;          // seconds of music scheduled ahead of the clock
const LEVEL = 0.3;           // music level when fully faded in
const DUCK = 0.35;           // how far the music drops at full engine revs
const FADE_RATE = 1.1;       // how fast the music fades in or out, per second

// Am, F, Dm, E: a dark minor loop, ending on the dominant to pull it back round.
// Each chord is the MIDI note of its root and the semitones of its tones above it.
const CHORDS = [
  { root: 45, tones: [0, 3, 7] },
  { root: 41, tones: [0, 4, 7] },
  { root: 38, tones: [0, 3, 7] },
  { root: 40, tones: [0, 4, 7] }
];

const midi = (note) => 440 * Math.pow(2, (note - 69) / 12);

export class Music {
  constructor(ctx, destination, noise) {
    this.ctx = ctx;
    this.noise = noise;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);
    this.target = 0;           // 1 when faded in, 0 when faded out
    this.level = 0;
    this.step = 0;             // the next sixteenth note to schedule
    this.nextTime = ctx.currentTime + 0.1;
  }

  /// Runs once a frame. duck is the engine's share of its revs, from 0 to 1.
  update(dt, duck) {
    this.level += (this.target - this.level) * (1 - Math.exp(-FADE_RATE * dt));
    const now = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(LEVEL * this.level * (1 - DUCK * duck), now, 0.08);

    // After a stall, carry on from now rather than playing the missed notes at once.
    if (this.nextTime < now) this.nextTime = now + 0.05;
    while (this.nextTime < now + AHEAD) {
      this.scheduleStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step += 1;
    }
  }

  scheduleStep(step, time) {
    const s = step % BAR;
    const chord = CHORDS[Math.floor(step / BAR) % CHORDS.length];
    if (s === 0) this.pad(time, chord);

    // Bass on every eighth note, an octave up on the beats for movement.
    if (s % 2 === 0) {
      this.note(time, midi(chord.root + (s === 4 || s === 12 ? 12 : 0)), 'sawtooth', 0.5, STEP * 1.6, 420);
    }

    // A slow arpeggio: one note a beat, through the chord and up an octave.
    if (s % 4 === 0) {
      const arp = [chord.tones[0], chord.tones[1], chord.tones[2], chord.tones[0] + 12];
      this.note(time, midi(chord.root + 24 + arp[s / 4]), 'triangle', 0.14, STEP * 6, 2400);
    }

    // Four on the floor, with an offbeat hat.
    if (s % 4 === 0) this.kick(time);
    if (s % 4 === 2) this.hat(time);
  }

  // A plucked note: a fast attack, then a decay to silence.
  note(time, freq, type, peak, length, cutoff) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = cutoff;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, time);
    amp.gain.exponentialRampToValueAtTime(peak, time + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(filter).connect(amp).connect(this.out);
    osc.start(time);
    osc.stop(time + length + 0.05);
  }

  // A soft pad held for the whole bar: each tone of the chord, detuned in pairs.
  pad(time, chord) {
    const ctx = this.ctx;
    const length = BAR * STEP;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 900;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, time);
    amp.gain.exponentialRampToValueAtTime(0.03, time + 0.8);
    amp.gain.setValueAtTime(0.03, time + length - 0.3);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + length + 0.4);
    filter.connect(amp).connect(this.out);
    for (const tone of chord.tones) {
      for (const detune of [-8, 8]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midi(chord.root + 12 + tone);
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(time);
        osc.stop(time + length + 0.5);
      }
    }
  }

  // A low sine that drops in pitch: the thump of the beat.
  kick(time) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.9, time);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
    osc.connect(amp).connect(this.out);
    osc.start(time);
    osc.stop(time + 0.35);
  }

  // A short burst of high noise: the closed hat.
  hat(time) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.18, time);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
    src.connect(filter).connect(amp).connect(this.out);
    src.start(time, Math.random() * 1.5);
    src.stop(time + 0.08);
  }

  dispose() {
    this.out.disconnect();
  }
}
