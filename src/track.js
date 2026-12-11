// The race track: one of three closed loops of city street. It is sampled once
// into a polyline, so finding where a car is on it, and how far along, is a
// short search instead of a curve solve every frame.

import * as THREE from 'three';

export const ROAD_HALF = 8.6;    // the painted edge lines sit just inside this
export const WALL_OFFSET = 11;   // the barriers stand this far either side of the centre line
export const TRACK_LIMIT = 9.9;  // the furthest a car's centre may go: the wall less half a car

const RADIUS = 190;
const CITY_POINTS = 24;
const SAMPLES = 480;
const SEARCH_WINDOW = 60;        // samples either side of a car's last position to search
const CORNER_GRIP = 40;          // lateral acceleration (m/s²) a rival takes a corner at

// A loop with two broad lobes and a small third one. It is star-shaped about
// the origin, so it can never cross itself.
function radiusAt(angle) {
  return RADIUS * (1 + 0.3 * Math.sin(2 * angle + 0.6) + 0.12 * Math.sin(3 * angle + 1.9));
}

// The second loop, cut through the same city: a long avenue out to a tight
// hairpin, a long return street, then a double corner back onto the avenue.
// Written as plain points, because its shape is the whole point of it.
const AVENUE_POINTS = [
  [-300, -40], [-180, -40], [-60, -40], [60, -40], [180, -40], [280, -40],
  [345, -30], [375, 0], [345, 30],
  [280, 40], [180, 40], [60, 40], [-60, 40], [-160, 40], [-240, 40],
  [-318, 34], [-352, 14], [-360, -8], [-344, -30], [-320, -40]
];

// The third loop, out along the lake: a long sweep round its shore, two chicanes
// on the way back, then a tight last corner onto the start. Written as plain
// points, because its shape is the whole point of it.
const LAKESIDE_POINTS = [
  [-320, -120], [-220, -140], [-120, -150], [-20, -145], [80, -130],
  [170, -160], [250, -200], [315, -150], [350, -70],
  [355, 20], [335, 90], [285, 120],
  [215, 120], [175, 95], [135, 120],
  [75, 120], [35, 95], [-5, 120],
  [-75, 130], [-140, 130], [-185, 100], [-205, 50], [-185, 0], [-150, -40],
  [-230, -80], [-300, -105]
];

// The corners of a loop, in order, closed back onto the first.
function controlPoints(shape) {
  if (shape === 'avenue') return AVENUE_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  if (shape === 'lakeside') return LAKESIDE_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const points = [];
  for (let i = 0; i < CITY_POINTS; i++) {
    const angle = (i / CITY_POINTS) * Math.PI * 2;
    const r = radiusAt(angle);
    points.push(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
  }
  return points;
}

/// The three streets the game is raced on, in the order the start screen shows them.
export const TRACKS = [
  { id: 'city', name: 'Old City Loop' },
  { id: 'avenue', name: 'Grand Avenue' },
  { id: 'lakeside', name: 'Lakeside Loop' }
];

// The street the next race is run on, kept for as long as the page is open.
let chosen = TRACKS[0].id;

/// The street the next race is run on.
export function chosenTrack() {
  return chosen;
}

/// Picks the street the next race is run on.
export function chooseTrack(id) {
  if (TRACKS.some((track) => track.id === id)) chosen = id;
}

// A strip of ribbon along the track, between two offsets from the centre line
// at two heights. Equal offsets with different heights make a wall.
function stripGeometry(track, offsetA, heightA, offsetB, heightB, include = () => true) {
  const n = track.count;
  const positions = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = i * 6;
    positions[a] = track.px[i] + track.rx[i] * offsetA;
    positions[a + 1] = heightA;
    positions[a + 2] = track.pz[i] + track.rz[i] * offsetA;
    positions[a + 3] = track.px[i] + track.rx[i] * offsetB;
    positions[a + 4] = heightB;
    positions[a + 5] = track.pz[i] + track.rz[i] * offsetB;
  }

  const indices = [];
  for (let i = 0; i < n; i++) {
    if (!include(i)) continue;
    const j = (i + 1) % n;
    const a0 = 2 * i, b0 = 2 * i + 1, a1 = 2 * j, b1 = 2 * j + 1;
    indices.push(a0, b0, b1, a0, b1, a1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class Track {
  constructor(shape = chosenTrack()) {
    const curve = new THREE.CatmullRomCurve3(controlPoints(shape), true, 'centripetal');

    this.count = SAMPLES;
    this.length = curve.getLength();
    this.spacing = this.length / SAMPLES;

    // Per sample: the centre line's position, its direction, the direction to
    // its right, and the fastest a rival can take it at.
    this.px = new Float64Array(SAMPLES);
    this.pz = new Float64Array(SAMPLES);
    this.tx = new Float64Array(SAMPLES);
    this.tz = new Float64Array(SAMPLES);
    this.rx = new Float64Array(SAMPLES);
    this.rz = new Float64Array(SAMPLES);
    this.limit = new Float64Array(SAMPLES);

    for (let i = 0; i < SAMPLES; i++) {
      const t = i / SAMPLES;
      const p = curve.getPointAt(t);
      const d = curve.getTangentAt(t);
      this.px[i] = p.x;
      this.pz[i] = p.z;
      this.tx[i] = d.x;
      this.tz[i] = d.z;
      this.rx[i] = -d.z;
      this.rz[i] = d.x;
    }

    for (let i = 0; i < SAMPLES; i++) {
      const before = (i - 1 + SAMPLES) % SAMPLES;
      const after = (i + 1) % SAMPLES;
      const dot = this.tx[before] * this.tx[after] + this.tz[before] * this.tz[after];
      const turn = Math.acos(Math.max(-1, Math.min(1, dot)));
      const curvature = Math.max(turn / (2 * this.spacing), 1e-4);
      this.limit[i] = Math.sqrt(CORNER_GRIP / curvature);
    }

    // Reused by locate(), so a car's position is not an allocation every frame.
    this.hit = { s: 0, offset: 0, index: 0 };
  }

  /// Distance along the track, wrapped into [0, length).
  wrap(s) {
    return ((s % this.length) + this.length) % this.length;
  }

  /// The sample nearest the distance s along the track.
  indexAt(s) {
    return Math.floor(this.wrap(s) / this.spacing) % this.count;
  }

  /// Where (x, z) is on the track: the distance along it, and how far to the
  /// right of the centre line it is. Searches near `hint`, the last sample a
  /// car was at, or the whole loop when hint is null. Returns the shared `hit`.
  locate(x, z, hint) {
    const n = this.count;
    let from = 0;
    let span = n;
    if (hint !== null) {
      from = hint - SEARCH_WINDOW;
      span = SEARCH_WINDOW * 2 + 1;
    }

    let best = 0;
    let bestDistance = Infinity;
    for (let k = 0; k < span; k++) {
      const i = (((from + k) % n) + n) % n;
      const dx = x - this.px[i];
      const dz = z - this.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }

    const dx = x - this.px[best];
    const dz = z - this.pz[best];
    const along = dx * this.tx[best] + dz * this.tz[best];
    this.hit.s = this.wrap(best * this.spacing + along);
    this.hit.offset = dx * this.rx[best] + dz * this.rz[best];
    this.hit.index = best;
    return this.hit;
  }

  /// The road, its painted edges and centre dashes, the barriers, the ground
  /// and the start line, added to a scene. `day` dresses the street for the
  /// daylight, where the tarmac and the ground read far lighter than at night.
  addTo(root, day = false) {
    const asphalt = new THREE.MeshStandardMaterial({
      color: day ? 0x53565f : 0x1b1d24, roughness: 0.2, metalness: 0.2, side: THREE.DoubleSide
    });
    const paint = new THREE.MeshStandardMaterial({ color: 0xd8d4c4, roughness: 0.6, side: THREE.DoubleSide });
    const concrete = new THREE.MeshStandardMaterial({
      color: day ? 0x9095a0 : 0x4a4e5a, roughness: 0.8, side: THREE.DoubleSide
    });
    const ground = new THREE.MeshStandardMaterial({ color: day ? 0x53604f : 0x0c0d12, roughness: 0.9 });

    const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), ground);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.05;
    groundMesh.receiveShadow = true;
    root.add(groundMesh);

    // The road and its barriers take the shadows of the city and its cars, which
    // are only cast by the sun of the daylight.
    const add = (geometry, material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      root.add(mesh);
    };
    add(stripGeometry(this, -WALL_OFFSET, 0, WALL_OFFSET, 0), asphalt);
    add(stripGeometry(this, -ROAD_HALF, 0.02, -ROAD_HALF + 0.4, 0.02), paint);
    add(stripGeometry(this, ROAD_HALF - 0.4, 0.02, ROAD_HALF, 0.02), paint);
    add(stripGeometry(this, -0.25, 0.02, 0.25, 0.02, (i) => Math.floor(i / 8) % 2 === 0), paint);
    add(stripGeometry(this, -WALL_OFFSET, 0, -WALL_OFFSET, 1.3), concrete);
    add(stripGeometry(this, WALL_OFFSET, 0, WALL_OFFSET, 1.3), concrete);

    this.addStartLine(root);
  }

  // A checkered line across the road at distance 0.
  addStartLine(root) {
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
    const columns = 12;
    const width = (ROAD_HALF * 2) / columns;
    const tile = new THREE.PlaneGeometry(width, 0.9);
    tile.rotateX(-Math.PI / 2);

    const group = new THREE.Group();
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < columns; col++) {
        const mesh = new THREE.Mesh(tile, (row + col) % 2 ? black : white);
        mesh.position.set(-ROAD_HALF + width * (col + 0.5), 0.03, row === 0 ? -0.45 : 0.45);
        group.add(mesh);
      }
    }
    group.position.set(this.px[0], 0, this.pz[0]);
    group.rotation.y = Math.atan2(this.tx[0], this.tz[0]);
    root.add(group);
  }
}
