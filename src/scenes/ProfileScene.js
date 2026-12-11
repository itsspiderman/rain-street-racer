// The two screens a new player is asked on the first time the game is opened:
// their name, then their age, and then the menu under them.
//
// They come once. A player who has answered before is taken straight to the menu by
// main.js, and the options over the race let them change what they gave.

import { Scene } from '../scene.js';
import { Sky } from '../lighting.js';
import { Rain } from '../rain.js';
import { addText, clearHUD } from '../hud.js';
import { PROFILE, savePlayer } from '../player.js';
import { StartScene } from './StartScene.js';

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export class ProfileScene extends Scene {
  create() {
    // The rain over the dark street, so the first screen the player sees is the
    // game's own.
    this.sky = new Sky(this.root, this.game.renderer);
    this.rain = new Rain();
    this.rain.addTo(this.root);
    this.focus = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };

    this.name = '';
    this.step = 'name';
    this.buildPanel();

    const camera = this.game.camera;
    camera.position.set(0, 2.4, 9);
    camera.lookAt(0, 1.2, 0);
    this.sky.update(camera, 0, 0);
  }

  // The card that asks: the name first, then the age. What the game takes is
  // written in the field itself, and under it when it is not given.
  buildPanel() {
    this.panel = addText('');
    this.panel.classList.add('profile');

    this.title = element('div', 'profile-title');
    this.field = document.createElement('input');
    this.field.className = 'profile-input';
    this.field.autocapitalize = 'words';
    this.field.autocomplete = 'off';
    this.field.spellcheck = false;
    this.error = element('div', 'profile-hint');

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'profile-button';
    this.button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.next();
    });

    this.panel.append(this.title, this.field, this.error, this.button);
    this.showStep('name');

    this.field.addEventListener('keydown', (event) => {
      // The keyboard's Enter goes on, next to the button under the field.
      if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
      event.preventDefault();
      this.next();
    });
    // The age is numbers only, so every other key is dropped as it is typed.
    this.field.addEventListener('input', () => {
      if (this.step !== 'age') return;
      this.field.value = this.field.value.replace(/\D/g, '').slice(0, 3);
    });
  }

  // Shows the step that asks: the name first, and then the age.
  showStep(step) {
    this.step = step;
    this.error.textContent = '';
    this.field.value = '';
    if (step === 'name') {
      this.title.textContent = 'What is your name?';
      this.field.type = 'text';
      this.field.maxLength = PROFILE.nameLength;
      this.field.inputMode = 'text';
      this.field.placeholder = 'Your name';
      this.button.textContent = 'Continue';
    } else {
      this.title.textContent = 'How old are you?';
      this.field.type = 'text';
      this.field.maxLength = 3;
      this.field.inputMode = 'numeric';
      this.field.placeholder = `${PROFILE.ageFrom} to ${PROFILE.ageTo}`;
      this.button.textContent = 'Start racing';
    }
    this.field.focus();
  }

  // Goes on from the step on screen, and starts the game once the age is given.
  next() {
    if (this.step === 'name') {
      const name = this.field.value.trim().slice(0, PROFILE.nameLength);
      if (!name) {
        this.error.textContent = 'A name is needed.';
        return;
      }
      this.name = name;
      this.showStep('age');
      return;
    }

    const age = Number(this.field.value);
    if (!savePlayer(this.name, age)) {
      this.error.textContent = `An age from ${PROFILE.ageFrom} to ${PROFILE.ageTo}.`;
      this.field.value = '';
      return;
    }
    this.game.start(StartScene);
  }

  update(dt) {
    this.rain.update(dt, this.focus);
  }

  dispose() {
    clearHUD();
  }
}
