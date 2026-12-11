// The look over the street: the sky, the light falling from it, the fog the city
// fades into, and by day the sun itself.
//
// A Sky dresses one scene: it is made when the scene is built, thrown away when
// the player picks the other sky, and made again in the new one. The night keeps
// the dark sky, the cool light and the warm lamps the game has always had; the
// day puts a sun in the sky, lights the street with it, and lets it cast real
// shadows across the road.

import * as THREE from 'three';
import { disposeSceneGraph } from './scene.js';
import { getSky } from './records.js';

const NIGHT_SKY = 0x07060d;
const DAY_SKY = 0x8ec5ef;
const DAY_HAZE = 0xbdd6ea;

const NIGHT_FOG = [70, 300];    // near and far of the night's fog
const DAY_FOG = [180, 720];

// The sun sits this way from the camera, and this far off, so it reads as the
// sky rather than as a lamp post; the light that casts the shadows comes from
// the same way, so they agree with it.
const SUN_DIRECTION = new THREE.Vector3(0.16, 0.44, -1).normalize();
const SUN_DISTANCE = 420;          // metres the disc sits from the camera
const SUN_DISTANCE_LIGHT = 220;    // metres the daylight stands off the car
const SUN_RADIUS = 22;
const SHADOW_REACH = 70;           // metres either side of the car the shadows cover
const SHADOW_MAP = 2048;

/// Whether the game is raced in the daylight.
export function isDay() {
  return getSky() === 'day';
}

/// The light over one scene: its sky, its fog, the ambient and the sun, which
/// casts the shadows by day. Make one per scene, let it go with dispose() when
/// the player picks the other sky, and call update() once a frame.
export class Sky {
  constructor(root, renderer) {
    this.root = root;
    this.day = isDay();
    this.group = new THREE.Group();
    this.envTarget = null;

    // By day the sun does most of the work and the sky fills the shadows; by
    // night the ambient carries the street and the moon only shapes it.
    this.ambient = new THREE.AmbientLight(this.day ? 0xbfd8f2 : 0x7070a8, this.day ? 1.1 : 0.9);
    this.group.add(this.ambient);

    this.sun = new THREE.DirectionalLight(this.day ? 0xfff4dc : 0xc2ccff, this.day ? 2.1 : 1.6);
    this.group.add(this.sun, this.sun.target);

    this.disc = null;
    if (this.day) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
      this.sun.shadow.bias = -0.0008;
      const camera = this.sun.shadow.camera;
      camera.left = -SHADOW_REACH;
      camera.right = SHADOW_REACH;
      camera.top = SHADOW_REACH;
      camera.bottom = -SHADOW_REACH;
      camera.near = 1;
      camera.far = 520;
      camera.updateProjectionMatrix();

      // The sun in the sky: one bright disc that stays in the same part of the
      // picture however the street turns, as the sky itself does.
      this.disc = new THREE.Mesh(
        new THREE.SphereGeometry(SUN_RADIUS, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff7d0, fog: false })
      );
      this.group.add(this.disc);
    }

    root.add(this.group);
    // The sky and its haze belong to the scene rather than to an object in it.
    root.background = new THREE.Color(this.day ? DAY_SKY : NIGHT_SKY);
    root.fog = new THREE.Fog(this.day ? DAY_HAZE : NIGHT_SKY, ...(this.day ? DAY_FOG : NIGHT_FOG));

    // The wet road and the paint of the cars catch the sky around them, so the
    // daylight is baked into a reflection map of its own.
    if (this.day && renderer) this.addDaylight(root, renderer);
  }

  // A small bright scene, baked once into a reflection map: a blue sky over a
  // ring of pale walls, which is what the road and the paint mirror.
  addDaylight(root, renderer) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(DAY_SKY);
    scene.add(new THREE.Mesh(
      new THREE.CircleGeometry(80, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x46503f })
    ));

    const panel = new THREE.PlaneGeometry(22, 14);
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const colour = new THREE.Color(0xf7faff).multiplyScalar(0.7 + Math.random() * 0.3);
      const mesh = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
      mesh.position.set(Math.cos(angle) * 30, 9, Math.sin(angle) * 30);
      mesh.lookAt(0, 9, 0);
      scene.add(mesh);
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = pmrem.fromScene(scene, 0.02);
    pmrem.dispose();
    disposeSceneGraph(scene);

    root.environment = this.envTarget.texture;
    root.environmentIntensity = 0.55;
  }

  /// Puts the sun where this frame has it: the disc along the way it always
  /// sits from the camera, and the light over (x, z) the shadows fall from.
  update(camera, x, z) {
    if (!this.day) return;
    this.disc.position.copy(camera.position).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
    this.sun.position.set(
      x + SUN_DIRECTION.x * SUN_DISTANCE_LIGHT,
      SUN_DIRECTION.y * SUN_DISTANCE_LIGHT,
      z + SUN_DIRECTION.z * SUN_DISTANCE_LIGHT
    );
    this.sun.target.position.set(x, 0, z);
    this.sun.target.updateMatrixWorld();
  }

  /// Lets the sky go, for a scene that picks the other one: its lights, its sun
  /// and the reflections it baked come out of the scene and are freed.
  dispose() {
    this.root.remove(this.group);
    this.root.background = null;
    this.root.fog = null;
    this.root.environment = null;
    disposeSceneGraph(this.group);
    this.envTarget?.dispose();
    this.envTarget = null;
  }
}
