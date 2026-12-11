// The title screen, shown before the race. The coupe waits on the grid in the
// rain while the camera drifts behind it, and a dark panel over the city carries
// the game's name, the race button, the best results so far and the mute control.

import * as THREE from 'three';
import { Scene, disposeSceneGraph } from '../scene.js';
import { Track, TRACKS, chosenTrack, chooseTrack } from '../track.js';
import { City } from '../city.js';
import { Rain, WEATHERS, chosenWeather, chooseWeather, weatherFall } from '../rain.js';
import { createCarMesh } from '../car.js';
import { RaceScene } from './RaceScene.js';
import { addButton, addText, clearHUD } from '../hud.js';
import { registerIcons, iconDataURI } from '../icons.js';
import { hasTouchScreen } from '../input.js';
import {
  PAINTS, LEVELS, SKIES, getRecords, getRaces, getPaint, getLevel, getSky,
  choosePaint, chooseLevel, chooseSky, clearRecords, formatTime, formatCombo
} from '../records.js';
import { forgetGhost } from '../ghost.js';
import { MODES, chosenMode, chooseMode } from '../mode.js';
import { Sky } from '../lighting.js';
import { isMuted, toggleMute } from '../audio.js';

const NAME = 'Rain Street Racer';
const GLYPH_COLOUR = '#c8102e';
const START_GAP = 7;          // metres the coupe waits behind the start line
const EYE_HEIGHT = 5.4;       // metres the camera sits above the street
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const ICONS = ['play', 'volume-2', 'volume-x', 'trash-2', 'trophy', 'chevron-left'];

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export class StartScene extends Scene {
  create() {
    registerIcons(ICONS);

    // The sky over the street: the rainy night the game has always been shown
    // in, or the daylight beside it. The world under it is dressed to match.
    this.sky = new Sky(this.root, this.game.renderer);

    // The street and the city round it are rebuilt when the player picks the
    // other track, so they sit in a group of their own inside the scene.
    this.world = new THREE.Group();
    this.root.add(this.world);
    this.buildWorld();

    this.rain = new Rain();
    this.rain.addTo(this.root);
    // The street on the title screen falls in the weather the race will begin in.
    this.rain.setFall(weatherFall());

    this.coupe = createCarMesh(getPaint());
    this.root.add(this.coupe);

    // The rain falls round the car, which is where the camera is looking.
    this.focus = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.placeCoupe();
    this.time = 0;
    this.started = false;
    this.snap = true;
    this.desired = new THREE.Vector3();
    this.ahead = new THREE.Vector3();

    this.buildPanel();
    this.buildCard();
    // A tap anywhere outside the Championship card closes it, so the whole page
    // listens while it is open, not just the layer over the canvas.
    this.onCardPointerDown = (event) => {
      if (this.card.contains(event.target)) return;
      if (this.championshipButton.contains(event.target)) return;
      this.closeChampionship();
    };

    this.onKeyDown = (event) => {
      // The Championship card is closed by Escape or B, and it takes the keys
      // while it is open rather than changing the screen behind it.
      if (this.cardIsOpen()) {
        if (event.code === 'Escape' || event.code === 'KeyB') {
          event.preventDefault();
          if (!event.repeat) this.closeChampionship();
        }
        return;
      }
      if (event.code === 'KeyM') {
        if (!event.repeat) this.flipMute();
        return;
      }
      if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault();
        if (event.repeat) return;
        const index = TRACKS.findIndex((track) => track.id === chosenTrack());
        const step = event.code === 'ArrowRight' ? 1 : -1;
        this.pickTrack(TRACKS[(index + step + TRACKS.length) % TRACKS.length].id);
        return;
      }
      if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
        event.preventDefault();
        if (event.repeat) return;
        const index = LEVELS.findIndex((level) => level.id === getLevel());
        const step = event.code === 'ArrowDown' ? 1 : -1;
        this.pickLevel(LEVELS[(index + step + LEVELS.length) % LEVELS.length].id);
        return;
      }
      if (event.code === 'KeyT') {
        if (event.repeat) return;
        const index = MODES.findIndex((mode) => mode.id === chosenMode());
        this.pickMode(MODES[(index + 1) % MODES.length].id);
        return;
      }
      if (event.code === 'KeyW') {
        if (event.repeat) return;
        const index = WEATHERS.findIndex((weather) => weather.id === chosenWeather());
        this.pickWeather(WEATHERS[(index + 1) % WEATHERS.length].id);
        return;
      }
      if (event.code === 'KeyD') {
        if (event.repeat) return;
        const index = SKIES.findIndex((sky) => sky.id === getSky());
        this.pickSky(SKIES[(index + 1) % SKIES.length].id);
        return;
      }
      if (event.code === 'KeyC') {
        if (!event.repeat) this.openChampionship();
        return;
      }
      if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
        // Otherwise Space and Enter also press whatever has the focus.
        event.preventDefault();
        if (!event.repeat) this.startRace();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);

    this.updateCamera(0);
  }

  // The chosen track, and the city dressed along it, in the chosen sky. The city
  // bakes the street's reflections into an environment for the scene it was
  // built for, which only the night has.
  buildWorld() {
    this.track = new Track(chosenTrack());
    this.track.addTo(this.world, this.sky.day);
    this.city = new City(this.track);
    this.city.addTo(this.world, this.game.renderer);
    this.city.setFall(weatherFall());
    if (this.city.envTarget) {
      this.root.environment = this.city.envTarget.texture;
      this.root.environmentIntensity = 0.7;
    }
  }

  // The coupe waits on the chosen track's grid, pointed down the street at the
  // start line.
  placeCoupe() {
    const index = this.track.indexAt(this.track.wrap(-START_GAP));
    this.x = this.track.px[index];
    this.z = this.track.pz[index];
    this.yaw = Math.atan2(this.track.tx[index], this.track.tz[index]);
    this.coupe.position.set(this.x, 0, this.z);
    this.coupe.rotation.y = this.yaw;
    this.focus.x = this.x;
    this.focus.z = this.z;
    this.focus.yaw = this.yaw;
  }

  // Picks the track the next race is run on, and shows its street behind the
  // panel. The camera jumps to the new grid rather than flying across the city.
  pickTrack(id) {
    if (id === chosenTrack()) return;
    chooseTrack(id);
    this.city.dispose();
    disposeSceneGraph(this.world);
    this.buildWorld();
    this.placeCoupe();
    this.markTrack();
    this.showBests();
    this.snap = true;
  }

  // Lights the chosen track among the options.
  markTrack() {
    for (const option of this.trackOptions) {
      option.button.classList.toggle('on', option.id === chosenTrack());
    }
  }

  // Lights the chosen paint among the swatches.
  markPaint() {
    const chosen = getPaint();
    for (const swatch of this.paintSwatches) {
      swatch.button.classList.toggle('on', swatch.colour === chosen);
    }
  }

  // Lights the chosen rival level among the pills.
  markLevel() {
    const chosen = getLevel();
    for (const option of this.levelOptions) {
      option.button.classList.toggle('on', option.id === chosen);
    }
  }

  // Picks the level the rivals are raced at, kept with the bests.
  pickLevel(id) {
    if (id === getLevel()) return;
    chooseLevel(id);
    this.markLevel();
  }

  // Lights the chosen way of racing among the pills.
  markMode() {
    const chosen = chosenMode();
    for (const option of this.modeOptions) {
      option.button.classList.toggle('on', option.id === chosen);
    }
  }

  // Picks the way the next race is run: with the rivals, or alone against the
  // ghost of the best lap.
  pickMode(id) {
    if (id === chosenMode()) return;
    chooseMode(id);
    this.markMode();
  }

  // Lights the chosen weather among the pills.
  markWeather() {
    const chosen = chosenWeather();
    for (const option of this.weatherOptions) {
      option.button.classList.toggle('on', option.id === chosen);
    }
  }

  // Picks the weather the next race begins in, and falls in it on the street
  // behind the panel straight away, so the choice can be seen.
  pickWeather(id) {
    if (id === chosenWeather()) return;
    chooseWeather(id);
    this.rain.setFall(weatherFall());
    this.city.setFall(weatherFall());
    this.markWeather();
  }

  // Builds the coupe again in the paint it is raced in, for a screen that has
  // to show it in another paint or under another light.
  rebuildCoupe() {
    this.root.remove(this.coupe);
    disposeSceneGraph(this.coupe);
    this.coupe = createCarMesh(getPaint());
    this.root.add(this.coupe);
    this.placeCoupe();
  }

  // Picks the coupe's paint, and shows it on the car straight away: the body is
  // built again in the new paint, since its parts all share one material.
  pickPaint(colour) {
    if (colour === getPaint()) return;
    choosePaint(colour);
    this.rebuildCoupe();
    this.markPaint();
  }

  // Lights the chosen sky among the pills.
  markSky() {
    const chosen = getSky();
    for (const option of this.skyOptions) {
      option.button.classList.toggle('on', option.id === chosen);
    }
  }

  // Picks the sky the next race is run under, and dresses the street behind the
  // panel in it at once: the light, the city and the coupe all change with it,
  // since the night's lamps and reflections are the night's own.
  pickSky(id) {
    if (id === getSky()) return;
    chooseSky(id);
    this.sky.dispose();
    this.sky = new Sky(this.root, this.game.renderer);
    this.city.dispose();
    disposeSceneGraph(this.world);
    this.root.environment = null;
    this.buildWorld();
    this.rebuildCoupe();
    this.markSky();
    this.snap = true;
  }

  // The panel: the name, the coupe glyph, the race button, the best results.
  buildPanel() {
    this.panel = addText('');
    this.panel.classList.add('start');

    const title = element('div', 'start-title', NAME);
    const glyph = element('div', 'start-glyph');
    const uri = iconDataURI('car', GLYPH_COLOUR);
    if (uri) glyph.style.backgroundImage = `url("${uri}")`;

    // The two streets the game is raced on: a tap on one, or the arrow keys.
    const trackLabel = element('div', 'track-label', 'Track');
    const chooser = element('div', 'track-choices');
    this.trackOptions = TRACKS.map((track) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'track-option';
      button.textContent = track.name;
      button.setAttribute('aria-label', `Race on ${track.name}`);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickTrack(track.id);
      });
      chooser.appendChild(button);
      return { id: track.id, button };
    });
    this.markTrack();

    // The paints the coupe may be raced in: a short row of swatches beside the
    // track choices, with the chosen one ringed. The choice is kept with the
    // bests, so it survives a reload.
    const paints = element('div', 'paint-choices');
    this.paintSwatches = PAINTS.map((paint) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'paint-swatch';
      button.setAttribute('aria-label', `${paint.name} paint`);
      button.style.backgroundColor = `#${paint.colour.toString(16).padStart(6, '0')}`;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickPaint(paint.colour);
      });
      paints.appendChild(button);
      return { colour: paint.colour, button };
    });
    this.markPaint();

    // The rivals' level: a short row of pills beside the track choices, the
    // chosen one lit. It sets how quick the rivals are and how often they err,
    // and it is kept with the bests.
    const levelLabel = element('div', 'level-label', 'Rivals');
    const levels = element('div', 'level-choices');
    this.levelOptions = LEVELS.map((level) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'level-option';
      button.textContent = level.name;
      button.setAttribute('aria-label', `${level.name} rivals`);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickLevel(level.id);
      });
      levels.appendChild(button);
      return { id: level.id, button };
    });
    this.markLevel();

    // How the race is run: against the rivals, or alone against the ghost of
    // the best lap. The chosen one lasts while the page is open, so a race
    // started again is run the same way.
    const modeLabel = element('div', 'level-label', 'Mode');
    const modes = element('div', 'mode-choices');
    this.modeOptions = MODES.map((mode) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mode-option';
      button.textContent = mode.name;
      button.setAttribute('aria-label', mode.name);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickMode(mode.id);
      });
      modes.appendChild(button);
      return { id: mode.id, button };
    });
    this.markMode();

    // The weather the next race begins in: three pills beside the track choices,
    // the chosen one lit. The street behind the panel falls in it at once.
    const weatherLabel = element('div', 'level-label', 'Weather');
    const weathers = element('div', 'weather-choices');
    this.weatherOptions = WEATHERS.map((weather) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'weather-option';
      button.textContent = weather.name;
      button.setAttribute('aria-label', `${weather.name} weather`);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickWeather(weather.id);
      });
      weathers.appendChild(button);
      return { id: weather.id, button };
    });
    this.markWeather();

    // The sky the next race is run under: Day or Night, kept for next time.
    // The street behind the panel is dressed in it at once.
    const skyLabel = element('div', 'level-label', 'Sky');
    const skies = element('div', 'sky-choices');
    this.skyOptions = SKIES.map((sky) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sky-option';
      button.textContent = sky.name;
      button.setAttribute('aria-label', `${sky.name} sky`);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.pickSky(sky.id);
      });
      skies.appendChild(button);
      return { id: sky.id, button };
    });
    this.markSky();

    this.raceButton = addButton({
      icon: 'play',
      label: 'Race',
      onPress: () => this.startRace(),
      style: {
        display: 'block',
        width: '96px',
        height: '96px',
        margin: '0 auto',
        backgroundColor: '#c8102e',
        backgroundSize: '40%',
        boxShadow: '0 0 0 6px rgba(200, 16, 46, 0.18)'
      }
    });

    const hint = element('div', 'start-hint', hasTouchScreen() ? 'Tap to start' : 'Press Enter to start');

    // The bests of the chosen street: showBests fills them in, and refills them
    // when the player picks the other street.
    const rows = element('div', 'start-rows');
    this.bestValues = {
      time: this.addRow(rows, 'Best time', '—'),
      lap: this.addRow(rows, 'Best lap', '—'),
      combo: this.addRow(rows, 'Best combo', '—'),
      points: this.addRow(rows, 'Points', '0')
    };

    // The Championship card: a small control under the best results, or C, which
    // opens the season of the chosen street over the panel.
    this.championshipButton = addButton({
      icon: 'trophy',
      label: 'Championship',
      onPress: () => this.openChampionship(),
      style: {
        display: 'block',
        width: '36px',
        height: '36px',
        margin: '14px auto 0',
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        backgroundSize: '48%'
      }
    });

    this.clearButton = addButton({
      icon: 'trash-2',
      label: 'Clear best results',
      onPress: () => this.clearBests(),
      style: {
        display: 'block',
        width: '36px',
        height: '36px',
        margin: '14px auto 0',
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        backgroundSize: '48%'
      }
    });

    this.muteButton = addButton({
      icon: isMuted() ? 'volume-x' : 'volume-2',
      label: 'Mute',
      onPress: () => this.flipMute(),
      style: {
        position: 'absolute',
        top: '12px',
        right: '12px',
        width: '44px',
        height: '44px',
        backgroundColor: 'rgba(8, 6, 14, 0.7)',
        backgroundSize: '50%'
      }
    });

    this.panel.append(
      title, glyph, trackLabel, chooser, paints, levelLabel, levels, modeLabel, modes,
      weatherLabel, weathers, skyLabel, skies, this.raceButton, hint, rows,
      this.championshipButton, this.clearButton
    );
    this.showBests();
  }

  addRow(parent, label, value) {
    const row = element('div', 'start-row');
    const shown = element('span', 'start-value', value);
    row.append(element('span', 'start-label', label), shown);
    parent.appendChild(row);
    return shown;
  }

  // The chosen street's bests in their rows, and the points its season has
  // earned: each street keeps its own, so a quick lap on one never hides the
  // other's record.
  showBests() {
    const saved = getRecords(chosenTrack());
    this.bestValues.time.textContent = saved.time === null ? '—' : formatTime(saved.time);
    this.bestValues.lap.textContent = saved.lap === null ? '—' : formatTime(saved.lap);
    this.bestValues.combo.textContent = saved.combo === null ? '—' : formatCombo(saved.combo);
    this.bestValues.points.textContent = String(saved.points);
    this.showClear();
  }

  // The clear control shows only while the chosen street has a best to clear.
  showClear() {
    const saved = getRecords(chosenTrack());
    const any = saved.time !== null || saved.lap !== null || saved.combo !== null;
    this.clearButton.style.display = any ? 'block' : 'none';
  }

  // Forgets the chosen street's bests and its ghost, from a tap on the small
  // control: the other street keeps its own.
  clearBests() {
    const id = chosenTrack();
    clearRecords(id);
    forgetGhost(id);
    this.showBests();
  }

  // The Championship card: the chosen street's season, shown over the panel and
  // hidden until the small control or C opens it.
  buildCard() {
    this.card = addText('');
    this.card.classList.add('championship');
    this.card.style.display = 'none';

    this.cardStreet = element('div', 'championship-street');
    this.cardTotal = element('div', 'championship-total');
    const list = element('div', 'championship-rows');
    this.cardRows = [];
    for (let i = 0; i < 5; i++) {
      const row = element('div', 'championship-row');
      const place = element('span', 'championship-place');
      const name = element('span', 'championship-name');
      const points = element('span', 'championship-points');
      row.append(place, name, points);
      list.appendChild(row);
      this.cardRows.push({ row, place, name, points });
    }
    this.cardEmpty = element('div', 'championship-empty', 'No races yet');
    const hint = element('div', 'championship-hint',
      hasTouchScreen() ? 'Tap outside to close' : 'Press Escape or B to close');

    this.cardBack = addButton({
      icon: 'chevron-left',
      label: 'Back',
      onPress: () => this.closeChampionship(),
      style: {
        display: 'block',
        width: '36px',
        height: '36px',
        margin: '16px auto 0',
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        backgroundSize: '48%'
      }
    });

    this.card.append(this.cardStreet, this.cardTotal, list, this.cardEmpty, this.cardBack, hint);
  }

  cardIsOpen() {
    return this.card.style.display !== 'none';
  }

  // Opens the card, filled in as the season stands.
  openChampionship() {
    if (this.cardIsOpen()) return;
    this.showCard();
    this.card.style.display = '';
    document.addEventListener('pointerdown', this.onCardPointerDown);
  }

  // Closes the card and goes back to the start screen under it.
  closeChampionship() {
    if (!this.cardIsOpen()) return;
    this.card.style.display = 'none';
    document.removeEventListener('pointerdown', this.onCardPointerDown);
  }

  // Fills the card in: the chosen street and the points of its season, then the
  // last few races, each with the place it took and what it paid.
  showCard() {
    const id = chosenTrack();
    const street = TRACKS.find((track) => track.id === id);
    this.cardStreet.textContent = street.name;
    this.cardTotal.textContent = String(getRecords(id).points);

    const races = getRaces();
    this.cardEmpty.style.display = races.length ? 'none' : '';
    this.cardRows.forEach((row, i) => {
      const race = races[i];
      row.row.style.display = race ? '' : 'none';
      if (!race) return;
      const raced = TRACKS.find((track) => track.id === race.trackId);
      row.place.textContent = ORDINALS[Math.min(Math.max(race.place, 1), ORDINALS.length) - 1];
      row.name.textContent = `${raced.name} · ${race.laps} laps`;
      row.points.textContent = `+${race.points}`;
    });
  }

  // Starts the race at once, and only once: the button and the key share it.
  startRace() {
    if (this.started) return;
    this.started = true;
    this.game.start(RaceScene);
  }

  // Mutes or unmutes, from the on-screen button or the M key.
  flipMute() {
    toggleMute();
    this.muteButton.style.backgroundImage = `var(--icon-${isMuted() ? 'volume-x' : 'volume-2'})`;
  }

  update(dt) {
    this.time += dt;
    this.rain.update(dt, this.focus);
    this.updateCamera(dt);
  }

  // Behind and above the coupe, looking down the street. It drifts slowly so
  // the rain reads as falling rather than as a still picture.
  updateCamera(dt) {
    const camera = this.game.camera;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    // Right of the coupe, so the sway crosses the street rather than along it.
    const rx = -fz;
    const rz = fx;

    const sway = Math.sin(this.time * 0.16) * 1.8;
    const height = EYE_HEIGHT + Math.sin(this.time * 0.11) * 0.4;
    this.desired.set(this.x - fx * 11 + rx * sway, height, this.z - fz * 11 + rz * sway);
    camera.position.lerp(this.desired, this.snap ? 1 : 1 - Math.exp(-2 * dt));
    this.snap = false;

    this.ahead.set(this.x + fx * 26, 2.2, this.z + fz * 26);
    camera.lookAt(this.ahead);
    // The sun sits along the way it always does from the camera, and the light
    // over the coupe throws its shadow.
    this.sky.update(camera, this.x, this.z);
  }

  resize(width, height) {
    // A tall panel gets a wider lens, so the street still fills the picture.
    const camera = this.game.camera;
    camera.fov = width < height ? 66 : 58;
    camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    // The card listens on the whole page while it is open, so it is let go here
    // rather than by the layer the panel sits in.
    document.removeEventListener('pointerdown', this.onCardPointerDown);
    this.city.dispose();
    clearHUD();
  }
}
