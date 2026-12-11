// The city around the track: old apartment blocks with lit windows, sodium
// street lamps with their light pools on the road, and puddles that catch the
// light. Blocks, posts and arms are merged into one mesh, and windows, lamp
// heads, pools and puddles are instanced, so the whole city is a handful of
// draw calls however many blocks there are.

import * as THREE from 'three';
import { ROAD_HALF } from './track.js';
import { disposeSceneGraph } from './scene.js';
import { isDay } from './lighting.js';

const UP = new THREE.Vector3(0, 1, 0);
const BLOCK_START = 14;     // blocks begin just beyond the pavement
const BLOCK_LENGTH = 20;    // metres of street per block
const BLOCK_WIDTH = 18;     // a little narrower than the street, leaving gaps
const FLOOR = 3.2;          // storey height
const BAY = 2.4;            // spacing of windows along a facade
const WINDOW_W = 1.3;
const WINDOW_H = 1.8;
const LAMP_OFFSET = 12.2;   // posts stand on the pavement, beyond the barrier
const LAMP_SPACING = 40;    // metres between lamps on each side
const LAMP_HEIGHT = 7;
const ARM = 1.6;            // how far a lamp arm reaches toward the road
const POOL_OFFSET = 7.5;    // a light pool lies on the road, toward the centre
const POOL_SIZE = 20;
const LULL_GLOW = 0.7;      // how much of the pool's glow the downpour leaves it
const PUDDLES = 160;
const FACADES = [0x4a3a32, 0x5b4b40, 0x3a3f4d, 0x4d4540, 0x2f2c38, 0x6a5444];
const CORNICE = 0x1d1a20;
const POST = 0x15161d;
const WINDOW_COLOURS = [0xffc46b, 0xffb35a, 0xffd690].map((hex) => new THREE.Color(hex));
const DARK_WINDOW = new THREE.Color(0x1a1822);

// Collects geometry placed in the world into one buffer, each piece with a
// single colour. Every geometry must be indexed.
class MergedBuffer {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.indices = [];
  }

  add(geometry, hex) {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const colour = new THREE.Color(hex);
    const base = this.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.colors.push(colour.r, colour.g, colour.b);
    }
    for (const index of geometry.index.array) this.indices.push(index + base);
  }

  toGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

// A copy of a placement matrix with its origin moved to (x, y, z).
function at(basis, x, y, z) {
  return new THREE.Matrix4().copy(basis).setPosition(x, y, z);
}

// A soft round glow, bright at the centre and gone at the edge.
function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 190, 110, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 150, 70, 0.45)');
  gradient.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class City {
  constructor(track) {
    this.track = track;
    this.envTarget = null;
    this.poolMaterial = null;
  }

  addTo(root, renderer) {
    const solids = new MergedBuffer();
    this.addBlocks(root, solids);
    this.addLamps(root, solids);
    const blocks = new THREE.Mesh(
      solids.toGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    );
    // By day the blocks stand in the sun: they throw their shadows across the
    // road and take the ones the cars throw back at them.
    blocks.castShadow = true;
    blocks.receiveShadow = true;
    root.add(blocks);
    this.addPuddles(root);
    // The night road is dressed in the reflections of its lit windows, which the
    // daylight does not have, so only the night builds them.
    if (!isDay()) this.addEnvironment(root, renderer);
  }

  addBlocks(root, solids) {
    const track = this.track;
    const windowMatrices = [];
    const windowColours = [];

    for (let d = 0; d < track.length; d += BLOCK_LENGTH) {
      const index = track.indexAt(d);
      for (const side of [-1, 1]) {
        if (Math.random() < 0.12) continue; // an alley between two blocks

        const depth = 13 + Math.random() * 6;
        const height = 22 + Math.random() * 38;
        const offset = side * (BLOCK_START + depth / 2);
        const x = track.px[index] + track.rx[index] * offset;
        const z = track.pz[index] + track.rz[index] * offset;
        // Outward is across the street, away from the road; along is the way the street runs.
        const outward = new THREE.Vector3(side * track.rx[index], 0, side * track.rz[index]);
        const along = new THREE.Vector3().crossVectors(outward, UP);
        const basis = new THREE.Matrix4().makeBasis(outward, UP, along);

        const facade = FACADES[Math.floor(Math.random() * FACADES.length)];
        solids.add(new THREE.BoxGeometry(depth, height, BLOCK_WIDTH).applyMatrix4(at(basis, x, height / 2, z)), facade);
        solids.add(new THREE.BoxGeometry(depth + 0.6, 0.9, BLOCK_WIDTH + 0.4).applyMatrix4(at(basis, x, height + 0.45, z)), CORNICE);

        // Windows on the face that looks onto the road. Some stay dark, and how
        // many are lit varies from block to block, so the street has depth.
        // The windows are lit at night by the people behind them; by day they
        // are dark glass, so none of them is lit.
        const litChance = isDay() ? 0 : 0.25 + Math.random() * 0.6;
        const wall = new THREE.Vector3(x, 0, z).addScaledVector(outward, -(depth / 2 + 0.05));
        const facing = new THREE.Matrix4().makeBasis(along, UP, outward.clone().negate());
        const bays = Math.floor((BLOCK_WIDTH - 3.6) / BAY) + 1;
        for (let y = 2.4; y < height - 1.5; y += FLOOR) {
          for (let b = 0; b < bays; b++) {
            const lit = Math.random() < litChance;
            const u = (b - (bays - 1) / 2) * BAY;
            const p = wall.clone().addScaledVector(UP, y).addScaledVector(along, u);
            windowMatrices.push(at(facing, p.x, p.y, p.z));
            windowColours.push(lit
              ? WINDOW_COLOURS[Math.floor(Math.random() * WINDOW_COLOURS.length)]
              : DARK_WINDOW);
          }
        }
      }
    }

    const windows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(WINDOW_W, WINDOW_H),
      new THREE.MeshBasicMaterial(),
      windowMatrices.length
    );
    windowMatrices.forEach((matrix, i) => {
      windows.setMatrixAt(i, matrix);
      windows.setColorAt(i, windowColours[i]);
    });
    root.add(windows);
  }

  addLamps(root, solids) {
    const track = this.track;
    const heads = [];
    const pools = [];

    for (let d = 0; d < track.length; d += LAMP_SPACING) {
      const index = track.indexAt(d);
      for (const side of [-1, 1]) {
        const px = track.px[index] + track.rx[index] * side * LAMP_OFFSET;
        const pz = track.pz[index] + track.rz[index] * side * LAMP_OFFSET;
        // The arm reaches from the post toward the road, toward the centre line.
        const dx = -side * track.rx[index];
        const dz = -side * track.rz[index];
        const arm = new THREE.Matrix4()
          .makeRotationY(Math.atan2(dx, dz))
          .setPosition(px + (dx * ARM) / 2, LAMP_HEIGHT - 0.2, pz + (dz * ARM) / 2);

        solids.add(new THREE.CylinderGeometry(0.12, 0.16, LAMP_HEIGHT, 6).applyMatrix4(at(new THREE.Matrix4(), px, LAMP_HEIGHT / 2, pz)), POST);
        solids.add(new THREE.BoxGeometry(0.16, 0.16, ARM).applyMatrix4(arm), POST);

        heads.push(at(new THREE.Matrix4(), px + dx * ARM, LAMP_HEIGHT - 0.25, pz + dz * ARM));
        pools.push(at(
          new THREE.Matrix4(),
          track.px[index] + track.rx[index] * side * POOL_OFFSET,
          0.05,
          track.pz[index] + track.rz[index] * side * POOL_OFFSET
        ));
      }
    }

    // The lamps are street furniture by day: their glowing heads and their
    // light pools on the road are the night's effect, so only it adds them.
    if (isDay()) return;

    const headMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.35, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb25a }),
      heads.length
    );
    heads.forEach((matrix, i) => headMesh.setMatrixAt(i, matrix));
    root.add(headMesh);

    // Additive, so the road brightens under each lamp and nothing goes dark.
    this.poolMaterial = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const poolMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(POOL_SIZE, POOL_SIZE).rotateX(-Math.PI / 2),
      this.poolMaterial,
      pools.length
    );
    pools.forEach((matrix, i) => poolMesh.setMatrixAt(i, matrix));
    root.add(poolMesh);
  }

  addPuddles(root) {
    const track = this.track;
    const puddles = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
      // Water in the daylight reads as a pale sheet on the road, and as a hole
      // into the dark at night.
      new THREE.MeshStandardMaterial({ color: isDay() ? 0x5a6773 : 0x07080d, roughness: 0.04, metalness: 0.2 }),
      PUDDLES
    );
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const matrix = new THREE.Matrix4();

    for (let i = 0; i < PUDDLES; i++) {
      const index = Math.floor(Math.random() * track.count);
      const offset = (Math.random() * 2 - 1) * (ROAD_HALF - 0.8);
      position.set(
        track.px[index] + track.rx[index] * offset,
        0.035,
        track.pz[index] + track.rz[index] * offset
      );
      quaternion.setFromAxisAngle(UP, Math.atan2(track.tx[index], track.tz[index]));
      scale.set(0.8 + Math.random() * 2.4, 1, 0.5 + Math.random() * 1.5);
      puddles.setMatrixAt(i, matrix.compose(position, quaternion, scale));
    }
    root.add(puddles);
  }

  // A small lit scene, baked once into a reflection map. The wet road and the
  // puddles mirror the warm panels around it, which reads as lit windows and lamps.
  addEnvironment(root, renderer) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x140e1e);
    scene.add(new THREE.Mesh(
      new THREE.CircleGeometry(80, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x060509 })
    ));

    const panel = new THREE.PlaneGeometry(7, 16);
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const colour = new THREE.Color(0xffa64d).multiplyScalar(0.4 + Math.random() * 0.8);
      const mesh = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
      mesh.position.set(Math.cos(angle) * 32, 8, Math.sin(angle) * 32);
      mesh.lookAt(0, 8, 0);
      scene.add(mesh);
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = pmrem.fromScene(scene, 0.02);
    pmrem.dispose();
    disposeSceneGraph(scene);

    root.environment = this.envTarget.texture;
    root.environmentIntensity = 0.7;
  }

  /// How heavy the rain falls, from 0 (a drizzle) to 1 (the downpour): the
  /// lamps' light pools read stronger while it eases off.
  setFall(fall) {
    if (!this.poolMaterial) return;
    const share = Math.max(0, Math.min(fall, 1));
    this.poolMaterial.opacity = LULL_GLOW + (1 - LULL_GLOW) * (1 - share);
  }

  dispose() {
    this.envTarget?.dispose();
  }
}
