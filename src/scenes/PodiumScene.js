// The celebration after the results card, when the player finished in the top
// three: the three coupes standing on the steps of a podium, set on the start
// line so the wet city is behind them.
//
// It is a scene of its own rather than a card over the race, so the race is torn
// down behind it and the street is rebuilt for its backdrop. A tap, a click,
// Enter or R goes on to the next race.
//
// Three has no text, so the place number over the player's roof and the race's
// figures are DOM elements, like every other readout in the game. The number is
// placed where the roof of that coupe lands on the screen, worked out once from
// the camera rather than every frame.

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { Track, chosenTrack } from '../track.js';
import { City } from '../city.js';
import { Rain } from '../rain.js';
import { createCarMesh } from '../car.js';
import { addButton, addText, clearHUD } from '../hud.js';
import { registerIcons } from '../icons.js';
import { hasTouchScreen } from '../input.js';
import { Sky } from '../lighting.js';
import { formatTime } from '../records.js';

const ICONS = ['rotate-ccw'];
const EYE_HEIGHT = 3.2;        // metres the camera sits above the street
const MARGIN = 0.9;            // metres kept clear either side of the steps
const STEP_WIDTH = 2.8;        // across the street
const STEP_DEPTH = 5.2;        // along it, so a whole coupe fits on one
const STEP_GAP = 2.75;         // metres the second and third steps sit from the first
const STEP_TOP = 0.08;         // thickness of the lighter plate a coupe stands on
const ROOF_HEIGHT = 1.85;      // metres the place number floats above a step

// The three steps, first place in the middle and the tallest.
const STEPS = [
  { x: 0, height: 0.95 },
  { x: -STEP_GAP, height: 0.6 },
  { x: STEP_GAP, height: 0.34 }
];

const PODIUM_HALF = STEP_GAP + STEP_WIDTH / 2;

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export class PodiumScene extends Scene {
  /// `info` is the celebration to show: the place the player took, from 1 to 3,
  /// the race time, the drift score, the three coupes' colours from first to
  /// third, and the scene a tap goes to for the next race.
  constructor(game, info) {
    super(game);
    this.info = info;
  }

  create() {
    registerIcons(ICONS);

    // The sky the race was won under, and the street it was won on.
    this.sky = new Sky(this.root, this.game.renderer);

    this.track = new Track(chosenTrack());
    this.track.addTo(this.root, this.sky.day);
    this.city = new City(this.track);
    this.city.addTo(this.root, this.game.renderer);
    if (this.city.envTarget) {
      this.root.environment = this.city.envTarget.texture;
      this.root.environmentIntensity = 0.7;
    }

    // The rain keeps falling round the camera, which stands still in the street,
    // so the picture is not a still one.
    this.rain = new Rain();
    this.rain.addTo(this.root);
    this.focus = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };

    this.started = false;
    this.projected = new THREE.Vector3();
    this.buildPodium();
    this.buildPanel();
    this.fit(this.game.stage.clientWidth, this.game.stage.clientHeight);

    this.onKeyDown = (event) => {
      if (event.code === 'Enter' || event.code === 'NumpadEnter'
        || event.code === 'Space' || event.code === 'KeyR') {
        // Otherwise Space and Enter also press whatever has the focus.
        event.preventDefault();
        this.raceAgain();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  // The three steps on the start line, and a coupe of the top three on each,
  // pointed down the street at the camera.
  buildPodium() {
    const track = this.track;
    const index = track.indexAt(0);
    const x = track.px[index];
    const z = track.pz[index];
    const yaw = Math.atan2(track.tx[index], track.tz[index]);
    this.centre = { x, z };
    this.front = { x: track.tx[index], z: track.tz[index] };

    this.podium = new THREE.Group();
    this.podium.position.set(x, 0, z);
    this.podium.rotation.y = yaw;
    this.root.add(this.podium);

    const stepMaterial = new THREE.MeshStandardMaterial({ color: 0x222634, roughness: 0.7, metalness: 0.2 });
    const topMaterial = new THREE.MeshStandardMaterial({ color: 0x99a1b4, roughness: 0.45, metalness: 0.25 });
    const body = new THREE.BoxGeometry(STEP_WIDTH, 1, STEP_DEPTH);
    const plate = new THREE.BoxGeometry(STEP_WIDTH, STEP_TOP, STEP_DEPTH);

    const colours = this.info.colours;
    STEPS.forEach((step, i) => {
      const box = new THREE.Mesh(body, stepMaterial);
      box.position.set(step.x, step.height / 2, 0);
      box.scale.y = step.height;
      // The steps stand in the daylight as much as in the night, and throw and
      // take the shadows of the coupes on them.
      box.castShadow = true;
      box.receiveShadow = true;
      this.podium.add(box);

      const top = new THREE.Mesh(plate, topMaterial);
      top.position.set(step.x, step.height + STEP_TOP / 2, 0);
      this.podium.add(top);

      const coupe = createCarMesh(colours[i]);
      coupe.position.set(step.x, step.height + STEP_TOP, 0);
      this.podium.add(coupe);

      // The player's coupe holds the place it took, so the number over that
      // roof is the player's place.
      if (i === this.info.place - 1) this.playerStep = step;
    });

    // Where the number floats: over the player's roof, taken through the
    // podium's own turn at the start line, so it can be placed on the screen
    // from the camera rather than guessed at.
    const step = this.playerStep ?? STEPS[0];
    this.podium.updateMatrixWorld(true);
    this.labelPoint = new THREE.Vector3(step.x, step.height + STEP_TOP + ROOF_HEIGHT, 0);
    this.podium.localToWorld(this.labelPoint);
  }

  // The dark screen over the city: the place number, the race's figures and the
  // control that goes on to the next race.
  buildPanel() {
    this.panel = addText('');
    this.panel.classList.add('podium');

    this.stats = element('div', 'podium-stats',
      `${formatTime(this.info.time)}  ·  Drift ${Math.round(this.info.score).toLocaleString()}`);
    const hint = element('div', 'podium-hint',
      hasTouchScreen() ? 'Tap to race again' : 'Press Enter to race again');

    this.againButton = addButton({
      icon: 'rotate-ccw',
      label: 'Race again',
      onPress: () => this.raceAgain(),
      style: { backgroundColor: '#c8102e', backgroundSize: '44%' }
    });

    // Fixed rather than absolute, so the number's pixels are the viewport's own
    // and line up with where the camera puts the roof, notch and all.
    this.placeLabel = addText(String(this.info.place), { position: 'fixed' });
    this.placeLabel.classList.add('podium-place');

    this.panel.append(this.stats, this.againButton, hint, this.placeLabel);
    // A tap anywhere on the screen goes on, not only on the control.
    this.panel.addEventListener('pointerdown', () => this.raceAgain());
  }

  // The camera in front of the podium, far enough that all three steps are in
  // the picture whatever shape the panel is.
  fit(width, height) {
    const camera = this.game.camera;
    const aspect = width > 0 && height > 0 ? width / height : 1;
    camera.aspect = aspect;
    camera.fov = 60;
    camera.updateProjectionMatrix();

    // A tall panel is narrow, so fitting the steps across it needs a longer lens
    // distance; a wide one can stand close.
    const vertical = Math.tan((camera.fov / 2) * (Math.PI / 180));
    const distance = Math.max(8, (PODIUM_HALF + MARGIN) / (vertical * aspect));
    camera.position.set(
      this.centre.x + this.front.x * distance,
      EYE_HEIGHT,
      this.centre.z + this.front.z * distance
    );
    camera.lookAt(this.centre.x, 1.3, this.centre.z);

    this.focus.x = camera.position.x;
    this.focus.z = camera.position.z;
    this.placeLabelPosition();
  }

  // The place number sits over the roof of the player's coupe: its point on the
  // street is put where that lands on the screen.
  placeLabelPosition() {
    const width = this.game.stage.clientWidth;
    const height = this.game.stage.clientHeight;
    if (width === 0 || height === 0) return;
    this.projected.copy(this.labelPoint).project(this.game.camera);
    this.placeLabel.style.left = `${(this.projected.x * 0.5 + 0.5) * width}px`;
    this.placeLabel.style.top = `${(-this.projected.y * 0.5 + 0.5) * height}px`;
  }

  // The next race, from a tap, a click, Enter, Space or R, and only once.
  raceAgain() {
    if (this.started) return;
    this.started = true;
    this.game.start(this.info.next);
  }

  update(dt) {
    this.rain.update(dt, this.focus);
    // The sun follows the podium, so the shadows on it stay sharp.
    this.sky.update(this.game.camera, this.centre.x, this.centre.z);
  }

  resize(width, height) {
    this.fit(width, height);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    this.city.dispose();
    clearHUD();
  }
}
