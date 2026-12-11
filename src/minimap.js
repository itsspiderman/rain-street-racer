// The mini-map in the corner of the race screen: the chosen street's line seen
// from above, with a dot for the player and a small one for each rival.
//
// It is a picture made of DOM, like every other readout, so Three draws nothing
// for it: the street's outline is one SVG path built once from the track's own
// samples when the race starts, and a frame only moves six dots along it. The
// whole street is fitted into the same square whichever one is chosen, so the map
// reads alike on both.

import { addText } from './hud.js';

const PIXELS = 'http://www.w3.org/2000/svg';
const SIZE = 104;              // pixels across the map, as styles/main.css sizes it
const PAD = 9;                 // pixels kept clear inside the frame, so a car on the line still shows
const STEP = 4;                // samples between two points of the outline
const PLAYER_RADIUS = 3.4;
const RIVAL_RADIUS = 2.4;
const PLAYER_COLOUR = '#ff2d4a';   // the coupe's red, bright against the dark map
const LINE_COLOUR = 'rgba(216, 212, 196, 0.6)';

function createDot(radius, colour) {
  const dot = document.createElementNS(PIXELS, 'circle');
  dot.setAttribute('r', String(radius));
  dot.setAttribute('fill', colour);
  return dot;
}

export class Minimap {
  /// The map of one street. `rivalColours` are the rivals' paint colours, in the
  /// order their cars are raced in.
  constructor(track, rivalColours = []) {
    // The square the street is drawn in, over the whole of its line.
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < track.count; i++) {
      minX = Math.min(minX, track.px[i]);
      maxX = Math.max(maxX, track.px[i]);
      minZ = Math.min(minZ, track.pz[i]);
      maxZ = Math.max(maxZ, track.pz[i]);
    }
    // One scale for both axes, so the street keeps its true shape, and centred,
    // so either street sits in the middle of the frame.
    this.scale = (SIZE - PAD * 2) / Math.max(maxX - minX, maxZ - minZ, 1);
    this.offsetX = SIZE / 2 - ((minX + maxX) / 2) * this.scale;
    this.offsetZ = SIZE / 2 - ((minZ + maxZ) / 2) * this.scale;

    // The street's centre line, closed back onto itself: the map's street.
    let path = '';
    for (let i = 0; i < track.count; i += STEP) {
      const x = (track.px[i] * this.scale + this.offsetX).toFixed(1);
      const z = (track.pz[i] * this.scale + this.offsetZ).toFixed(1);
      path += `${i === 0 ? 'M' : 'L'}${x} ${z}`;
    }
    path += 'Z';

    const svg = document.createElementNS(PIXELS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
    svg.setAttribute('aria-hidden', 'true');

    const outline = document.createElementNS(PIXELS, 'path');
    outline.setAttribute('d', path);
    outline.setAttribute('fill', 'none');
    outline.setAttribute('stroke', LINE_COLOUR);
    outline.setAttribute('stroke-width', '3');
    outline.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(outline);

    // The rivals first, so the player's dot shows over any it is passing.
    this.rivalDots = rivalColours.map((colour) => {
      const dot = createDot(RIVAL_RADIUS, `#${colour.toString(16).padStart(6, '0')}`);
      svg.appendChild(dot);
      return dot;
    });
    this.playerDot = createDot(PLAYER_RADIUS, PLAYER_COLOUR);
    svg.appendChild(this.playerDot);

    this.element = addText('');
    this.element.classList.add('minimap');
    this.element.appendChild(svg);
  }

  /// Moves the dots to where the cars are: the player first, then the rivals in
  /// the order their colours were given.
  update(cars) {
    this.place(this.playerDot, cars[0]);
    for (let i = 0; i < this.rivalDots.length; i++) {
      this.place(this.rivalDots[i], cars[i + 1]);
    }
  }

  // One dot at a car's place on the street, from above.
  place(dot, car) {
    if (!car) return;
    dot.setAttribute('cx', (car.x * this.scale + this.offsetX).toFixed(1));
    dot.setAttribute('cy', (car.z * this.scale + this.offsetZ).toFixed(1));
  }

  dispose() {
    this.element.remove();
  }
}
