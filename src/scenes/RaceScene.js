// The race: a countdown on the start line, then three laps round the city loop
// against five rivals. The player drives the red coupe; the rivals are driven by
// rival.js. When the player crosses the line for the last time a results card
// opens and fills in as the other cars finish.

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { Track, chosenTrack } from '../track.js';
import { Car } from '../car.js';
import { rivalControls } from '../rival.js';
import { RaceInput, hasTouchScreen } from '../input.js';
import { addButton, addText, clearHUD } from '../hud.js';
import { registerIcons } from '../icons.js';
import { City } from '../city.js';
import { Rain, weatherFall } from '../rain.js';
import { DriftScorer } from '../drift.js';
import { Nitro } from '../nitro.js';
import { Ghost } from '../ghost.js';
import { Minimap } from '../minimap.js';
import {
  RaceAudio, isMuted, toggleMute, isSoundOn, isMusicOn, toggleSound, toggleMusic
} from '../audio.js';
import { recordRace, recordLap, recordPoints, formatTime, formatCombo, getPaint, getLevel } from '../records.js';
import { pickLine } from '../banter.js';
import { haptic, hapticUpdate, hapticStop } from '../haptics.js';
import { chosenMode } from '../mode.js';
import { Sky } from '../lighting.js';
import { PROFILE, getPlayer, savePlayer } from '../player.js';
import { PodiumScene } from './PodiumScene.js';
import { StartScene } from './StartScene.js';

const LAPS = 3;
const COUNTDOWN = 3;          // seconds of countdown before the cars are released
const GO_TIME = 0.8;          // seconds the GO shows on screen
const PLAYER_TOP = 70;        // m/s, about 250 km/h
const NITRO_PULL = 2.5;       // metres the chase camera pulls back at full boost
const RIVAL_TOP = 66;         // m/s
const RIVAL_COLOURS = [0x2f6fd6, 0xf2c230, 0xe9e9ef, 0x1c1c22, 0x2fa34a];
const RIVAL_NAMES = ['Blue', 'Yellow', 'White', 'Black', 'Green'];
const CAR_TOUCH = 3.4;        // centres closer than this have touched: about a car's length apart end to end
const CONTACT_SCRUB = 0.97;   // speed kept each frame two cars stay in contact
const PACE_BIAS = 0.04;       // most a rival's pace moves to close a gap
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const BANTER_TIME = 3.6;      // seconds a rival's line stays on screen
const PODIUM_HOLD = 5;        // seconds the results card shows before the podium
const SLIDE_FULL = 0.9;      // radians of slip (about 50 degrees) that give the strongest tick
const SLIDE_TICK = 0.18;     // how faint the tick is at the start of a slide
const SLIDE_RISE = 0.55;     // how much stronger it gets through the fullest slide

// How the rivals are driven at each level: their pace against the race as it has
// always been, and the shortest and longest wait between their mistakes. The
// middle level is that race, so Pro is what the game has always run.
const DIFFICULTY = {
  rookie: { name: 'Rookie', pace: 0.965, gap: [2.5, 5.5] },
  pro: { name: 'Pro', pace: 1, gap: [7, 14] },
  legend: { name: 'Legend', pace: 1.04, gap: [14, 26] }
};

// The launch off the line: the throttle going down in the last moment of the
// countdown is a perfect start, and it pushes the car for a moment. Going down
// much earlier holds the car off the power instead.
const LAUNCH_WINDOW = 0.7;      // seconds left in the countdown a perfect press falls in
const LAUNCH_TIME = 1;          // seconds the perfect launch pushes the car for
const LAUNCH_PUSH = 8;          // m/s² the launch adds along the car's nose
const LAUNCH_HOLD = 1.2;        // seconds an early throttle keeps the car off the power
const PERFECT_COLOUR = '#3ee07a';   // the GO of a perfect start
const EARLY_COLOUR = '#ffb454';     // the GO of a throttle that went down too early

// The rain turns from a downpour to a drizzle and back as the race runs: it
// begins in the weather picked on the title screen, then swings about the middle
// of what the street can do.
const FALL_MID = 0.6;           // the fall the swing turns about
const FALL_RANGE = 0.4;          // how far either side of it the rain swings
const FALL_CYCLE = 50;           // seconds a turn from the downpour to the drizzle takes
const ICONS = ['chevron-left', 'chevron-right', 'chevron-up', 'chevron-down', 'octagon', 'zap', 'rotate-ccw', 'volume-2', 'volume-x', 'pause'];

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export class RaceScene extends Scene {
  create() {
    registerIcons(ICONS);

    // The sky over the street: the rainy night the game has always been raced
    // in, or the daylight picked on the title screen before it.
    this.sky = new Sky(this.root, this.game.renderer);

    this.trackId = chosenTrack();
    this.track = new Track(this.trackId);
    this.track.addTo(this.root, this.sky.day);

    this.city = new City(this.track);
    this.city.addTo(this.root, this.game.renderer);
    this.rain = new Rain();
    this.rain.addTo(this.root);

    // The rain begins in the weather it was set to, before swinging on from it:
    // the phase is turned to wherever that weather sits in the swing.
    const start = weatherFall();
    this.fall = start;
    this.fallPhase = Math.asin(Math.max(-1, Math.min(1, (start - FALL_MID) / FALL_RANGE)));
    this.rain.setFall(start);
    this.city.setFall(start);
    this.drift = new DriftScorer();
    this.nitro = new Nitro();
    this.audio = new RaceAudio();

    this.player = new Car({ color: getPaint(), top: PLAYER_TOP, lane: 0, gap: 6, track: this.track });
    this.root.add(this.player.mesh);
    this.names = new Map([[this.player, 'You']]);
    // The ghost of this street's quickest lap: it records this race's laps and
    // replays the best of them, so it has nothing to show on the first one.
    this.ghost = new Ghost(this.trackId);
    this.root.add(this.ghost.mesh);

    // The level the rivals are raced at, picked on the start screen and kept
    // with the bests. An older save that holds no level runs the Pro race.
    this.level = DIFFICULTY[getLevel()] ?? DIFFICULTY.pro;

    // A time trial is raced alone: the street holds no rivals at all, only the
    // ghost of the best lap, and nothing is placed behind the player.
    this.timeTrial = chosenMode() === 'time';

    this.rivals = this.timeTrial ? [] : RIVAL_COLOURS.map((color, i) => {
      const lane = i % 2 ? 3 : -3;
      const car = new Car({ color, top: RIVAL_TOP, lane, gap: 17 + i * 11, track: this.track });
      this.root.add(car.mesh);
      this.names.set(car, RIVAL_NAMES[i]);
      const basePace = (0.94 + i * 0.01) * this.level.pace;
      const driver = {
        controls: { steer: 0, throttle: 0, brake: 0, handbrake: false },
        lane,
        seed: i * 1.7,
        basePace,
        pace: basePace,
        skill: 0.97,
        charge: 0.5,
        mistakeGap: this.level.gap,
        nextMistake: this.level.gap[0] + Math.random() * (this.level.gap[1] - this.level.gap[0]),
        mistakeLeft: 0
      };
      return { car, driver };
    });
    this.cars = [this.player, ...this.rivals.map((r) => r.car)];

    // The mini-map of the chosen street, built once from its own line: its dots
    // are the cars on it, so a frame only moves them.
    this.minimap = new Minimap(this.track, this.timeTrial ? [] : RIVAL_COLOURS);

    this.time = 0;
    this.phase = 'countdown';      // 'countdown' holds every car until GO, then 'racing'
    this.countdown = COUNTDOWN;
    this.goLeft = 0;
    this.raceTime = 0;             // seconds since GO
    this.lapStart = 0;
    this.lapTimes = [];
    this.lapsLogged = 0;
    // Which bests this race beat, marked on the results card.
    this.newBests = { time: false, lap: false, combo: false };
    this.finished = new Map();     // car -> race time it crossed the line for the last time
    this.over = false;             // the player has finished
    this.podiumLeft = 0;           // seconds the results card shows before the podium
    this.podiumInfo = null;        // the celebration, once the player is on it
    // The launch: when the throttle went down in the countdown, and what is left
    // of the push and of the hold it earned.
    this.startPressAt = null;
    this.push = 0;
    this.hold = 0;
    // What the phone is feeling: the slide and the burst are one running effect
    // each, and the knock fires once per contact rather than every frame of it.
    this.sliding = false;
    this.boostFelt = false;
    this.wasHit = false;
    this.place = 1;
    this.lastPlace = null;         // the place the radio last spoke about
    this.coasting = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    this.cameraSnap = true;
    this.desired = new THREE.Vector3();
    this.focus = new THREE.Vector3();

    this.input = new RaceInput(() => this.game.start(RaceScene), () => this.flipMute());
    if (hasTouchScreen()) this.input.addTouchControls();

    this.lapText = addText('', { top: '16px', left: '16px' });
    this.speedText = addText('', { top: '16px', left: '0', right: '0', textAlign: 'center' });
    this.placeText = addText('', { top: '16px', right: '16px' });
    // A time trial is raced alone, so there is no place to show.
    if (this.timeTrial) this.placeText.style.display = 'none';
    this.startText = addText(String(COUNTDOWN), {
      top: '34%', left: '0', right: '0', textAlign: 'center', fontSize: '72px', fontWeight: '700'
    });
    // Race radio: a rival's line in a pill over the street, clear of the thumb
    // controls along the bottom. The lines are data from banter.js.
    this.banterText = addText('', {
      bottom: hasTouchScreen() ? '164px' : '24px',
      left: '16px', right: '16px', textAlign: 'center'
    });
    this.banterText.classList.add('banter');
    this.banterLeft = 0;
    this.spoken = new Map();      // name:event -> the line last shown for it
    this.buildResults();
    this.againButton = addButton({
      icon: 'rotate-ccw',
      label: 'Race again',
      onPress: () => this.game.start(RaceScene),
      style: { position: 'absolute', top: '56px', right: '16px' }
    });
    this.muteButton = addButton({
      icon: isMuted() ? 'volume-x' : 'volume-2',
      label: 'Mute',
      onPress: () => this.flipMute(),
      style: { position: 'absolute', top: '44px', left: '50%', marginLeft: '-22px', width: '44px', height: '44px' }
    });

    // The pause button, and the menu over the race that it opens. The menu holds
    // the race and its timer where they are while it is open.
    this.pauseButton = addButton({
      icon: 'pause',
      label: 'Pause',
      onPress: () => this.pauseRace(),
      style: { position: 'absolute', top: '128px', left: '16px', width: '44px', height: '44px' }
    });
    this.paused = false;
    this.pauseView = 'menu';
    this.buildPause();

    this.onKeyDown = (event) => this.handleKey(event);
    window.addEventListener('keydown', this.onKeyDown);
  }

  // The pause menu and the way out of the race under it: continue, restart, the
  // sound options, and the exit that asks before it leaves.
  buildPause() {
    this.pauseCard = addText('');
    this.pauseCard.classList.add('pause');
    this.pauseCard.style.display = 'none';

    this.pauseTitle = element('div', 'pause-title', 'Paused');

    this.pauseMenu = element('div', 'pause-group');
    this.pauseMenu.append(
      this.menuButton('Continue', () => this.setPaused(false)),
      this.menuButton('Restart', () => this.game.start(RaceScene)),
      this.menuButton('Options', () => this.showPauseView('options')),
      this.menuButton('Exit', () => this.showPauseView('exit'))
    );

    // The options: the race's own sound and the soundtrack, each on or off.
    this.pauseOptions = element('div', 'pause-group');
    this.soundButton = this.menuButton('Sound: on', () => this.flipSound());
    this.musicButton = this.menuButton('Music: on', () => this.flipMusic());
    this.pauseOptions.append(
      this.soundButton,
      this.musicButton,
      this.menuButton('Your name and age', () => this.showPauseView('profile')),
      this.menuButton('Back', () => this.showPauseView('menu'))
    );

    // The name and age the player gave the first time, which the options let them
    // change: they are kept on the device alone.
    this.pauseProfile = element('div', 'pause-group');
    this.profileName = document.createElement('input');
    this.profileName.className = 'profile-input';
    this.profileName.maxLength = PROFILE.nameLength;
    this.profileName.autocapitalize = 'words';
    this.profileName.autocomplete = 'off';
    this.profileName.spellcheck = false;
    this.profileName.setAttribute('aria-label', 'Your name');
    this.profileAge = document.createElement('input');
    this.profileAge.className = 'profile-input';
    this.profileAge.type = 'text';
    this.profileAge.maxLength = 3;
    this.profileAge.inputMode = 'numeric';
    this.profileAge.autocomplete = 'off';
    this.profileAge.setAttribute('aria-label', 'Your age');
    // The age is numbers only, so every other key is dropped as it is typed.
    this.profileAge.addEventListener('input', () => {
      this.profileAge.value = this.profileAge.value.replace(/\D/g, '').slice(0, 3);
    });
    this.profileError = element('div', 'pause-question');
    this.pauseProfile.append(
      element('div', 'pause-question', 'Your name and age'),
      this.profileName,
      this.profileAge,
      this.profileError,
      this.menuButton('Save', () => this.saveProfile()),
      this.menuButton('Back', () => this.showPauseView('options'))
    );

    // Leaving the race asks first, so a thumb on Exit never loses a race by mistake.
    this.pauseExit = element('div', 'pause-group');
    this.pauseExit.append(
      element('div', 'pause-question', 'Leave the race?'),
      this.menuButton('Exit', () => this.leaveRace()),
      this.menuButton('Cancel', () => this.showPauseView('menu'))
    );

    this.pauseCard.append(
      this.pauseTitle, this.pauseMenu, this.pauseOptions, this.pauseProfile, this.pauseExit
    );
    this.showPauseView('menu');
  }

  // One wide button of the menus over the race: a thumb-sized label that fires
  // when it is pressed, not when the finger lifts.
  menuButton(label, onPress) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-button';
    button.textContent = label;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      onPress();
    });
    return button;
  }

  // Shows one view of the pause card: its menu, the options, the name and age, or
  // the way out.
  showPauseView(view) {
    this.pauseView = view;
    this.pauseMenu.style.display = view === 'menu' ? '' : 'none';
    this.pauseOptions.style.display = view === 'options' ? '' : 'none';
    this.pauseProfile.style.display = view === 'profile' ? '' : 'none';
    this.pauseExit.style.display = view === 'exit' ? '' : 'none';
    if (view === 'options') {
      this.soundButton.textContent = `Sound: ${isSoundOn() ? 'on' : 'off'}`;
      this.musicButton.textContent = `Music: ${isMusicOn() ? 'on' : 'off'}`;
    }
    if (view === 'profile') {
      // The fields begin at the name and age the player gave before.
      const player = getPlayer() ?? { name: '', age: '' };
      this.profileName.value = player.name;
      this.profileAge.value = player.age === '' ? '' : String(player.age);
      this.profileError.textContent = '';
    }
  }

  // Keeps the name and age from the options, if the game takes them, and says
  // what it does not take when it does not.
  saveProfile() {
    const name = this.profileName.value.trim();
    const age = Number(this.profileAge.value);
    if (!savePlayer(name, age)) {
      this.profileError.textContent =
        `A name, and an age from ${PROFILE.ageFrom} to ${PROFILE.ageTo}.`;
      return;
    }
    this.showPauseView('options');
  }

  // Holds the race where it is, from the pause button or the P and Escape keys.
  pauseRace() {
    if (this.over) return;
    this.setPaused(true);
  }

  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.audio.setPaused(paused);
    this.pauseCard.style.display = paused ? '' : 'none';
    this.pauseButton.style.display = paused ? 'none' : '';
    if (paused) {
      this.showPauseView('menu');
      // A slide or a burst running as the race is held is stopped with it.
      hapticStop();
    }
  }

  // Turns the race's own sound on or off, and shows which it now is.
  flipSound() {
    toggleSound();
    this.soundButton.textContent = `Sound: ${isSoundOn() ? 'on' : 'off'}`;
  }

  // Turns the soundtrack on or off, and shows which it now is.
  flipMusic() {
    toggleMusic();
    this.musicButton.textContent = `Music: ${isMusicOn() ? 'on' : 'off'}`;
  }

  // Leaves the race for the main menu: the way out of a race, and the only place
  // outside it a page can go.
  leaveRace() {
    this.game.start(StartScene);
  }

  // The keys of the menus over the race. The pause card takes them all while it
  // is open, so nothing behind it changes; outside it P or Escape pauses, and
  // Escape leaves a finished race for the main menu like the card's own control.
  handleKey(event) {
    // A field takes its own keys: typing a name must not pause the race or
    // restart it, and Escape leaves the field for the options it came from.
    if (event.target instanceof HTMLInputElement) {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.showPauseView('options');
      }
      return;
    }
    if (this.paused) {
      if (event.code === 'KeyP' || event.code === 'Escape') {
        event.preventDefault();
        if (event.repeat) return;
        if (this.pauseView === 'menu') this.setPaused(false);
        else this.showPauseView('menu');
        return;
      }
      if (event.code === 'KeyR') {
        event.preventDefault();
        this.game.start(RaceScene);
        return;
      }
      if (this.pauseView === 'menu' && event.code === 'KeyO') {
        event.preventDefault();
        this.showPauseView('options');
        return;
      }
      if (this.pauseView === 'menu' && event.code === 'KeyX') {
        event.preventDefault();
        this.showPauseView('exit');
        return;
      }
      if (this.pauseView === 'options' && event.code === 'Digit1') {
        event.preventDefault();
        this.flipSound();
        return;
      }
      if (this.pauseView === 'options' && event.code === 'Digit2') {
        event.preventDefault();
        this.flipMusic();
        return;
      }
      if (this.pauseView === 'exit' && event.code === 'KeyX') {
        event.preventDefault();
        this.leaveRace();
      }
      return;
    }

    if (event.code === 'KeyP' || event.code === 'Escape') {
      // Otherwise Escape leaves the full screen picture.
      event.preventDefault();
      if (event.repeat) return;
      if (this.over) this.leaveRace();
      else this.pauseRace();
    }
  }

  // The results card: hidden until the player crosses the line for the last time.
  buildResults() {
    this.results = addText('');
    this.results.classList.add('results');
    this.results.style.display = 'none';

    this.resultsTitle = element('div', 'results-title');
    // The points a finished race earned, under the place it finished in. A time
    // trial has no place, so its card pays nothing and keeps this hidden.
    this.resultsPoints = element('div', 'results-points');
    this.resultsPoints.style.display = 'none';
    this.resultsStatus = element('div', 'results-status');
    // The level the race was won on, so a quick race reads as a hard one. A
    // time trial has no rivals to name and no order to list: its card is the
    // laps and the race's own figures.
    this.resultsLevel = element('div', 'results-status', `${this.level.name} rivals`);
    this.resultsBanter = element('div', 'results-banter');
    const list = element('div', 'results-list');
    if (this.timeTrial) {
      this.resultsLevel.style.display = 'none';
      list.style.display = 'none';
    }
    this.resultRows = this.cars.map(() => {
      const row = element('div', 'results-row');
      const pos = element('span', 'results-pos');
      const name = element('span', 'results-name');
      const time = element('span', 'results-time');
      row.append(pos, name, time);
      list.appendChild(row);
      return { row, pos, name, time };
    });
    this.resultsStats = element('div', 'results-stats');
    this.resultsBests = element('div', 'bests');
    this.bestRows = {
      time: this.addBestRow('Race time'),
      lap: this.addBestRow('Fastest lap'),
      combo: this.addBestRow('Best combo')
    };
    this.resultsLaps = element('div', 'results-stats');
    // The result screen's own ways on: another race, the main menu, or out of the
    // game, which for a page is the menu as well.
    this.resultsMenu = element('div', 'pause-group');
    this.resultsMenu.classList.add('results-menu');
    this.resultsMenu.append(
      this.menuButton('Restart', () => this.game.start(RaceScene)),
      this.menuButton('Main Menu', () => this.leaveRace()),
      this.menuButton('Exit', () => this.leaveRace())
    );
    const hint = element('div', 'results-status', hasTouchScreen() ? '' : 'Press R to restart');

    this.results.append(
      this.resultsTitle, this.resultsPoints, this.resultsStatus, this.resultsLevel,
      this.resultsBanter, list, this.resultsStats, this.resultsBests, this.resultsLaps,
      this.resultsMenu, hint
    );
  }

  // One row for a result that can set a best, with room for its Best mark.
  addBestRow(label) {
    const row = element('div', 'best-row');
    const value = element('span', 'best-value');
    const tag = element('span', 'best-tag', 'Best');
    tag.style.display = 'none';
    row.append(element('span', 'best-name', label), value, tag);
    this.resultsBests.appendChild(row);
    return { value, tag };
  }

  update(dt) {
    // A paused race holds its timer and every car where they are, and only the
    // sound fades away under the menu.
    if (this.paused) {
      this.audio.update(dt, this.player, 0, false, false);
      return;
    }

    // The results card has its moment, then the podium takes the screen: the
    // race is torn down behind it, so nothing more is advanced here.
    if (this.podiumLeft > 0) {
      this.podiumLeft -= dt;
      if (this.podiumLeft <= 0) {
        this.game.start(PodiumScene, this.podiumInfo);
        return;
      }
    }

    this.time += dt;
    const track = this.track;
    const player = this.player;

    if (this.phase === 'countdown') this.updateCountdown(dt);
    // The throttle going down during the countdown is the launch: how early it
    // went down is what the start is judged on, so letting it up lets the player
    // press it again closer to GO.
    if (this.phase === 'countdown') {
      const throttle = this.input.read().throttle > 0;
      if (throttle && this.startPressAt === null) this.startPressAt = this.countdown;
      if (!throttle) this.startPressAt = null;
    }
    if (this.phase === 'racing') this.raceTime += dt;
    if (this.goLeft > 0) {
      this.goLeft -= dt;
      if (this.goLeft <= 0) this.startText.style.display = 'none';
    }

    // Every car sits still until GO, and the player's car also after it has finished.
    const drive = this.phase === 'racing' && !this.over;
    let controls;
    if (drive) {
      controls = this.input.read();
      this.updateLaunch(dt, controls);
      this.nitro.update(dt, player, this.drift.drifting, controls.boost);
    } else {
      controls = this.coast(player);
      player.boosting = false;
    }
    player.update(dt, controls, track);
    this.audio.update(dt, player, controls.throttle, player.boosting, !this.over);

    for (const { car, driver } of this.rivals) {
      if (this.phase !== 'racing' || car.lapsDone >= LAPS) {
        car.boosting = false;
        car.update(dt, this.coast(car), track);
      } else {
        // Gentle rubber-banding: a rival a long way behind is a little quicker,
        // one a long way ahead a little slower, and never by much.
        const gap = player.distance - car.distance;
        driver.pace = driver.basePace + Math.max(-PACE_BIAS, Math.min(PACE_BIAS, gap / 400));
        car.update(dt, rivalControls(car, driver, track, this.time, dt), track);
      }
    }

    const cars = this.cars;
    this.touchCars(cars);
    for (const car of cars) {
      car.syncMesh();
      car.lapsDone = Math.max(car.lapsDone, Math.min(LAPS, Math.floor(Math.max(car.distance, 0) / track.length)));
      if (!this.finished.has(car) && car.distance >= LAPS * track.length) {
        this.finished.set(car, this.raceTime);
      }
    }

    // The lap under way is recorded, and the quickest lap held so far is replayed
    // over it. The ghost keeps its own clock, started when the player crosses the
    // line, so the lap it replays and the lap being driven are timed alike.
    const span = player.distance - player.lapsDone * track.length;
    const showing = drive && span >= 0;
    if (showing) this.ghost.sample(dt, player, span);
    this.ghost.replay(dt, this.ghost.time, span, showing);

    if (player.lapsDone > this.lapsLogged) {
      const lapTime = this.raceTime - this.lapStart;
      this.lapTimes.push(lapTime);
      this.lapStart = this.raceTime;
      this.lapsLogged = player.lapsDone;
      if (recordLap(this.trackId, lapTime)) this.newBests.lap = true;
      // The ghost takes the lap when it is the quickest, and clears for the next.
      this.ghost.finishLap(this.ghost.time);
      this.ghost.restart();
    }

    this.place = 1 + cars.filter((car) => car.distance > player.distance).length;
    if (this.phase === 'racing' && !this.over) this.commentPlace();
    if (!this.over && player.lapsDone >= LAPS) this.finishRace();
    if (this.over) this.updateResults();
    this.fadeBanter(dt);

    this.lapText.textContent = `Lap ${Math.min(LAPS, player.lapsDone + 1)} / ${LAPS}`;
    this.placeText.textContent = `${this.place} / ${cars.length}`;
    this.speedText.textContent = `${Math.round(Math.hypot(player.vx, player.vz) * 3.6)} km/h`;
    this.minimap.update(cars);

    this.drift.update(dt, player, drive);
    this.updateHaptics(player, drive);
    // The rain turns from the downpour to the drizzle and back as the race runs,
    // so the street changes under the driver.
    this.fallPhase += (dt * Math.PI * 2) / FALL_CYCLE;
    this.fall = FALL_MID + FALL_RANGE * Math.sin(this.fallPhase);
    this.rain.setFall(this.fall);
    this.city.setFall(this.fall);
    this.rain.update(dt, player);
    this.updateCamera(dt);
    // The sun follows the car, so the shadows it throws stay sharp round it.
    this.sky.update(this.game.camera, player.x, player.z);
  }

  // The race as it is felt in the hand: the slide is one running tick whose
  // strength follows the drift angle, the burst is one swell that runs while it
  // lasts, and the knock fires on the first frame of a contact so that a scrape
  // along a barrier is one knock rather than one a frame.
  updateHaptics(player, drive) {
    if (drive && this.drift.drifting) {
      let slip = Math.atan2(player.vx, player.vz) - player.yaw;
      slip = Math.abs(Math.atan2(Math.sin(slip), Math.cos(slip)));
      const share = Math.min(slip / SLIDE_FULL, 1);
      if (!this.sliding) {
        this.sliding = true;
        haptic('slide', 'slide');
      }
      hapticUpdate('slide', { intensity: SLIDE_TICK + SLIDE_RISE * share });
    } else if (this.sliding) {
      this.sliding = false;
      hapticStop('slide');
    }

    if (player.boosting) {
      if (!this.boostFelt) {
        this.boostFelt = true;
        haptic('boost', 'boost');
      }
    } else if (this.boostFelt) {
      this.boostFelt = false;
      hapticStop('boost');
    }

    if (drive && player.impact) {
      if (!this.wasHit) haptic('impact');
      this.wasHit = true;
    } else {
      this.wasHit = false;
    }
  }

  // What the launch off the line was worth, and the GO that says it: the
  // throttle going down in the last moment is a perfect start and the GO reads
  // green, one that went down much earlier holds the car off the power and the
  // GO reads amber, and no throttle at all is an ordinary start.
  judgeStart() {
    const pressed = this.startPressAt;
    if (pressed !== null && pressed <= LAUNCH_WINDOW) {
      this.push = LAUNCH_TIME;
      this.startText.textContent = 'GO!';
      this.startText.style.color = PERFECT_COLOUR;
    } else if (pressed !== null) {
      this.hold = LAUNCH_HOLD;
      this.startText.textContent = 'GO';
      this.startText.style.color = EARLY_COLOUR;
    } else {
      this.startText.textContent = 'GO';
      this.startText.style.color = '';
    }
  }

  // The launch as it is driven: a perfect start pushes the car along its nose for
  // a moment, and an early throttle keeps it off the power for a moment. Both are
  // counted down here, so they last one start and no more.
  updateLaunch(dt, controls) {
    if (this.hold > 0) {
      this.hold -= dt;
      controls.throttle = 0;
    }
    if (this.push > 0) {
      this.push -= dt;
      const push = LAUNCH_PUSH * dt;
      this.player.vx += Math.sin(this.player.yaw) * push;
      this.player.vz += Math.cos(this.player.yaw) * push;
    }
  }

  // Counts down 3, 2, 1 and then releases the cars with GO, which says what the
  // launch off the line was worth.
  updateCountdown(dt) {
    this.countdown -= dt;
    if (this.countdown > 0) {
      this.startText.textContent = String(Math.ceil(this.countdown));
    } else {
      this.phase = 'racing';
      this.judgeStart();
      this.startText.style.display = '';
      this.goLeft = GO_TIME;
      // One rival opens the radio as the cars are released.
      this.say(RIVAL_NAMES[Math.floor(Math.random() * RIVAL_NAMES.length)], 'intro');
    }
  }

  finishRace() {
    this.over = true;
    // Count a drift still under way at the line, so the best combo includes it.
    this.drift.update(0, this.player, false);
    // The title screen shows these the next time the race is started, on this
    // street: each street keeps its own bests.
    const marks = recordRace(this.trackId, this.raceTime, this.drift.best);
    this.newBests.time = marks.time;
    this.newBests.combo = marks.combo;
    // The radio goes quiet and one rival has the last word on the card, unless
    // the race is a time trial, which is run with no rival on the street.
    this.banterLeft = 0;
    this.banterText.style.opacity = '0';
    if (!this.timeTrial) {
      const name = RIVAL_NAMES[Math.floor(Math.random() * RIVAL_NAMES.length)];
      const line = pickLine(name, 'finish', this.spoken.get(`${name}:finish`));
      if (line) {
        this.spoken.set(`${name}:finish`, line);
        this.resultsBanter.textContent = `${name}: ${line}`;
      }
    }
    this.results.style.display = '';
    // The result card carries its own ways on, so the paused race behind it no
    // longer has one.
    this.pauseButton.style.display = 'none';

    // The season: the place the race was finished in pays points on this street,
    // and the card says how many they were. A time trial is run with no order,
    // so it pays nothing.
    const order = this.order();
    const place = order.indexOf(this.player) + 1;
    if (!this.timeTrial) {
      this.pointsEarned = recordPoints(this.trackId, place, LAPS);
      this.resultsPoints.textContent = `+${this.pointsEarned} points`;
      this.resultsPoints.style.display = '';
    }

    // The podium, when the player is on it: its order is the one the results
    // card shows, so the two agree, and a tap goes on to the next race. A time
    // trial has no order, so there is no podium to climb.
    if (!this.timeTrial && place <= 3) {
      this.podiumLeft = PODIUM_HOLD;
      this.podiumInfo = {
        place,
        time: this.raceTime,
        score: this.drift.score,
        colours: order.slice(0, 3).map((car) => this.colourOf(car)),
        next: RaceScene
      };
    }
  }

  // Standings: finished cars by finish time, then the rest by distance covered.
  order() {
    return [...this.cars].sort((a, b) => {
      const fa = this.finished.get(a);
      const fb = this.finished.get(b);
      if (fa === undefined && fb === undefined) return b.distance - a.distance;
      if (fa === undefined) return 1;
      if (fb === undefined) return -1;
      return fa - fb;
    });
  }

  // The paint a car is raced in, for the podium's coupes.
  colourOf(car) {
    if (car === this.player) return getPaint();
    return RIVAL_COLOURS[this.rivals.findIndex((rival) => rival.car === car)];
  }

  // Fills the results card in as the other cars finish. A time trial has no
  // places to fill in: its card carries the laps and the race's own figures.
  updateResults() {
    const player = this.player;
    if (this.timeTrial) {
      this.resultsTitle.textContent = 'Time trial';
      this.resultsStatus.textContent = this.over ? 'Done' : '';
    } else {
      const order = this.order();
      this.resultRows.forEach((r, i) => {
        const car = order[i];
        const finish = this.finished.get(car);
        r.row.classList.toggle('you', car === player);
        r.pos.textContent = ORDINALS[i];
        r.name.textContent = this.names.get(car);
        r.time.textContent = finish === undefined
          ? `Lap ${Math.min(LAPS, car.lapsDone + 1)} / ${LAPS}`
          : formatTime(finish);
      });

      const playerPlace = order.indexOf(player);
      this.resultsTitle.textContent = `You finished ${ORDINALS[playerPlace]}`;

      this.resultsStatus.textContent = this.finished.size === this.cars.length
        ? 'Race over'
        : 'Other cars still racing';
    }

    this.resultsStats.textContent = `Drift ${Math.round(this.drift.score).toLocaleString()}`;

    // This race's times beside the mark each one earns.
    const fastest = this.lapTimes.length ? Math.min(...this.lapTimes) : null;
    this.setBestRow(this.bestRows.time, formatTime(this.raceTime), this.newBests.time);
    this.setBestRow(this.bestRows.lap, fastest === null ? '—' : formatTime(fastest), this.newBests.lap);
    this.setBestRow(this.bestRows.combo, formatCombo(this.drift.best), this.newBests.combo);

    this.resultsLaps.textContent = `Laps ${this.lapTimes.map(formatTime).join('  ')}`;
  }

  // Shows a value on the results card, with its Best mark when it beat the record.
  setBestRow(row, value, isBest) {
    row.value.textContent = value;
    row.tag.style.display = isBest ? '' : 'none';
  }

  // Mutes or unmutes the race, from the on-screen button or the M key.
  flipMute() {
    toggleMute();
    this.muteButton.style.backgroundImage = `var(--icon-${isMuted() ? 'volume-x' : 'volume-2'})`;
  }

  // Controls that let a car roll to a stop without braking into reverse.
  coast(car) {
    const c = this.coasting;
    c.steer = 0;
    c.throttle = 0;
    c.handbrake = false;
    c.brake = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw) > 3 ? 1 : 0;
    return c;
  }

  // One rival speaks: its line shows for a few seconds over the street and then
  // fades away. A rival never repeats the line it said last time.
  say(name, event) {
    // A time trial is raced alone, so there is no rival on the radio.
    if (this.timeTrial || !name) return;
    const key = `${name}:${event}`;
    const line = pickLine(name, event, this.spoken.get(key));
    if (!line) return;
    this.spoken.set(key, line);
    this.banterText.textContent = `${name}: ${line}`;
    this.banterText.style.opacity = '1';
    this.banterLeft = BANTER_TIME;
  }

  fadeBanter(dt) {
    if (this.banterLeft <= 0) return;
    this.banterLeft -= dt;
    if (this.banterLeft <= 0) this.banterText.style.opacity = '0';
  }

  // A line when the player and a rival swap places: the rival that has just been
  // passed says its "pass" line, the one that has just gone ahead its "passed".
  commentPlace() {
    const place = this.place;
    if (this.lastPlace === null) {
      this.lastPlace = place;
      return;
    }
    if (place < this.lastPlace) {
      this.say(this.names.get(this.nearestRival(-1)), 'pass');
    } else if (place > this.lastPlace) {
      this.say(this.names.get(this.nearestRival(1)), 'passed');
    }
    this.lastPlace = place;
  }

  // The rival nearest the player, ahead when `side` is 1 and behind when it is -1.
  nearestRival(side) {
    let best = null;
    let gap = Infinity;
    for (const { car } of this.rivals) {
      const d = (car.distance - this.player.distance) * side;
      if (d >= 0 && d < gap) {
        gap = d;
        best = car;
      }
    }
    return best;
  }

  // Two cars that overlap are pushed apart, and the speed they close at is
  // taken out of them, so contact costs speed.
  touchCars(cars) {
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= CAR_TOUCH || d < 1e-4) continue;

        a.impact = true;
        b.impact = true;
        const nx = dx / d;
        const nz = dz / d;
        const push = (CAR_TOUCH - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;

        const closing = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (closing < 0) {
          a.vx += (nx * closing) / 2;
          a.vz += (nz * closing) / 2;
          b.vx -= (nx * closing) / 2;
          b.vz -= (nz * closing) / 2;
        }
        a.vx *= CONTACT_SCRUB;
        a.vz *= CONTACT_SCRUB;
        b.vx *= CONTACT_SCRUB;
        b.vz *= CONTACT_SCRUB;
      }
    }
  }

  // The chase camera: behind and above the car, a little further back and a
  // little wider as the speed builds, and swung part of the way toward the
  // direction of travel while the car slides.
  updateCamera(dt) {
    const car = this.player;
    const camera = this.game.camera;
    const speed = Math.hypot(car.vx, car.vz);
    const k = Math.min(speed / PLAYER_TOP, 1);

    let slip = Math.atan2(car.vx, car.vz) - car.yaw;
    slip = Math.atan2(Math.sin(slip), Math.cos(slip));
    const heading = car.yaw + (speed > 5 ? slip * 0.35 : 0);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);

    const distance = 7.5 + 2.5 * k + NITRO_PULL * car.boostLevel;
    this.desired.set(car.x - fx * distance, 2.8 + 0.4 * k, car.z - fz * distance);
    camera.position.lerp(this.desired, this.cameraSnap ? 1 : 1 - Math.exp(-6 * dt));
    this.cameraSnap = false;

    this.focus.set(car.x + fx * 4, 1, car.z + fz * 4);
    camera.lookAt(this.focus);
    camera.fov = 60 + 8 * k;
    camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    this.input.dispose();
    this.city.dispose();
    this.audio.dispose();
    this.ghost.dispose();
    this.minimap.dispose();
    // A slide or a burst still running as the race ends is stopped here, or the
    // phone keeps buzzing into the screen that comes next.
    hapticStop();
    clearHUD();
  }
}
