// Entry point: the renderer, the camera and the frame loop, and nothing else.
// Gameplay lives in scenes under src/scenes/.
//
// Nothing of Three is imported at the top: the game opens on its loading screen,
// which is plain DOM and appears at once, and the code the game needs is fetched
// while that shows. Every step of its bar is one of those real waits.

import { showLoading } from './loading.js';
import { getPlayer } from './player.js';
import { enterFullscreenOnFirstGesture } from './fullscreen.js';

const stage = document.getElementById('stage');

// The vendor's Three, fetched a piece at a time so the bar can follow the bytes as
// they arrive, and then imported from the browser's own copy of it.
async function loadThree(report) {
  try {
    const response = await fetch('./vendor/three/three.module.min.js');
    const length = Number(response.headers.get('content-length'));
    if (response.body) {
      const reader = response.body.getReader();
      let read = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        read += value.length;
        if (length > 0) report(Math.min(read / length, 1));
      }
    }
  } catch {
    // A file the page cannot measure is still imported below, and this step of the
    // bar fills when it lands; a load the bar cannot follow is not a load to skip.
  }
  return import('three');
}

async function start() {
  const loading = showLoading();
  enterFullscreenOnFirstGesture();

  // The shares follow what each one is: the vendor's Three is most of the game,
  // the frame loop and the theme are a little of it, its own screens are next,
  // and the type its readouts use is the last.
  const [THREE, { SceneManager, themeColor }, { StartScene, ProfileScene }] = await loading.run([
    { weight: 6, load: loadThree },
    {
      weight: 1,
      load: async () => {
        const scene = await import('./scene.js');
        const theme = await import('./theme.js');
        return { SceneManager: scene.SceneManager, themeColor: theme.themeColor };
      }
    },
    {
      weight: 4,
      load: async () => {
        const start = await import('./scenes/StartScene.js');
        const profile = await import('./scenes/ProfileScene.js');
        return { StartScene: start.StartScene, ProfileScene: profile.ProfileScene };
      }
    },
    { weight: 1, load: () => (document.fonts ? document.fonts.ready : Promise.resolve()) }
  ]);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  // Phones report a device pixel ratio of 3, which means rendering nine times the
  // pixels for a difference nobody can see and a frame rate everybody does.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(themeColor('--bg'));
  // The daylight of the race casts real shadows, so the shadow map is on from the
  // start: the night has no light that casts one, and nothing is drawn for it.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  camera.position.set(0, 3, 7);
  camera.lookAt(0, 0, 0);

  // On window so the running game can be inspected from outside the module graph.
  window.game = new SceneManager(renderer, camera, stage);
  // A player who has been here before goes straight to the menu: only the first
  // time is their name and age asked for.
  window.game.start(getPlayer() ? StartScene : ProfileScene);
  window.game.run();

  // The title screen is built and drawing behind it, so the loading screen goes.
  loading.close();
}

start();
