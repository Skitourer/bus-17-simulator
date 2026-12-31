// @ts-check
/**
 * Inside of the car the player of the arcade mode drives (ADR 0027), seen from its driver's seat: dashboard with its
 * speedometer, steering wheel, doors, pillars, roof, passenger and rear seats, mirrors. The bonnet is the one of the
 * car drawn with the traffic. Frame of the cars: origin on the road at the middle, +x forward, +y up, +z right.
 */
import * as THREE from 'three';
import { boxes } from './instances.js';
import { INTERIOR_LAYER } from './interior.js';

/** @typedef {{x: number, y: number, z: number, h: number, pitch: number, roll: number}} CarPose */

const COLOURS = {
  dash: '#23262d',
  trim: '#3b404a',
  roof: '#8d9199',
  seat: '#4a5568',
  wheel: '#15161a',
  mirror: '#8fa6b8',
};

/** Angle of the needle at rest and at the top of the dial (rad, 0 upright, clockwise). */
const DIAL = { rest: -2.2, full: 2.2 };

/** Boxes of each part, [length, height, width, x, y, z] (y: bottom). @param {number} W width of the car (m) */
function partsOf(W) {
  const side = W / 2 - 0.05;
  const both = (/** @type {number[]} */ [l, h, w, x, y, z]) => [
    [l, h, w, x, y, z],
    [l, h, w, x, y, -z],
  ];
  return {
    dash: [
      [0.42, 0.2, W - 0.1, 0.66, 0.84, 0],
      [0.5, 0.55, 0.24, 0.35, 0.3, 0],
      [0.14, 0.09, 0.4, 0.52, 1.02, -0.38],
      [2.2, 0.04, W - 0.1, -0.25, 0.28, 0],
      // under the dashboard, at the feet
      [0.04, 0.75, W - 0.1, 0.84, 0.28, 0],
    ],
    trim: [
      ...both([2.15, 0.68, 0.06, -0.25, 0.32, side]),
      ...both([0.1, 0.55, 0.06, -0.48, 1, side]),
      ...both([0.22, 0.55, 0.08, -1.24, 1, side]),
      [0.3, 0.1, W - 0.1, -1.22, 0.92, 0],
      [0.09, 0.14, 0.04, 0.42, 0.82, 0.02],
      // housings of the mirrors, their glass turned to the driver
      [0.03, 0.07, 0.21, 0.42, 1.435, 0],
      ...both([0.08, 0.13, 0.2, 0.645, 1, W / 2 + 0.1]),
    ],
    roof: [[1.8, 0.04, W - 0.1, -0.42, 1.54, 0], ...both([1.8, 0.07, 0.07, -0.42, 1.49, side])],
    seat: [
      [0.5, 0.2, 0.52, -0.15, 0.42, 0.4],
      [0.14, 0.6, 0.5, -0.45, 0.55, 0.4],
      [0.1, 0.16, 0.26, -0.46, 1.17, 0.4],
      [0.45, 0.2, W - 0.24, -0.92, 0.42, 0],
      [0.14, 0.5, W - 0.24, -1.16, 0.5, 0],
    ],
    mirror: [[0.01, 0.05, 0.19, 0.4, 1.445, 0], ...both([0.01, 0.11, 0.17, 0.6, 1.01, W / 2 + 0.1])],
  };
}

/** Face of the speedometer: a graduated half ring. */
function dialFace() {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const c = size / 2;
  g.fillStyle = '#0d0e11';
  g.fillRect(0, 0, size, size);
  g.strokeStyle = '#e8ecf2';
  g.lineWidth = 2;
  const marks = 7;
  for (let k = 0; k <= marks; k++) {
    const a = DIAL.rest + ((DIAL.full - DIAL.rest) * k) / marks;
    g.beginPath();
    g.moveTo(c + Math.sin(a) * (c - 9), c - Math.cos(a) * (c - 9));
    g.lineTo(c + Math.sin(a) * (c - 3), c - Math.cos(a) * (c - 3));
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The speedometer behind the steering wheel, facing the driver; `needle` turns about its x axis. */
function speedometer() {
  const group = new THREE.Group();
  const size = 0.15;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateY(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: dialFace() }),
  );
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, 0.055, 0.007).translate(0, 0.024, 0),
    new THREE.MeshBasicMaterial({ color: '#ff6a3d' }),
  );
  needle.position.x = -0.006;
  group.add(face, needle);
  group.position.set(0.446, 1.05, -0.38);
  return { group, needle };
}

/** The steering wheel, tilted towards the driver; the inner group turns about its y axis. @param {THREE.Material} material */
function steeringWheel(material) {
  const radius = 0.18;
  const pivot = new THREE.Group();
  pivot.position.set(0.3, 0.92, -0.38);
  pivot.rotation.z = 1.05;
  const spin = new THREE.Group();
  spin.add(
    new THREE.Mesh(new THREE.TorusGeometry(radius, 0.017, 8, 32).rotateX(Math.PI / 2), material),
    new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), material),
  );
  for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(radius, 0.015, 0.035).translate(radius / 2, 0, 0),
      material,
    );
    spoke.rotation.y = angle;
    spin.add(spoke);
  }
  pivot.add(spin);
  return { pivot, spin };
}

export class CarInside {
  /** @param {THREE.Scene} scene @param {number} width of the car (m) */
  constructor(scene, width) {
    this.group = new THREE.Group();
    /** @type {THREE.MeshLambertMaterial[]} */
    this.materials = [];
    const material = (/** @type {string} */ colour) => {
      const made = new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0 });
      this.materials.push(made);
      return made;
    };
    for (const [part, list] of Object.entries(partsOf(width)))
      this.group.add(
        new THREE.Mesh(boxes(...list), material(COLOURS[/** @type {keyof typeof COLOURS} */ (part)])),
      );
    // the pillars of the windscreen lean back to the roof
    for (const z of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.62, 0.06).translate(0, 0.31, 0),
        this.materials[1],
      );
      pillar.position.set(0.82, 1, z * (width / 2 - 0.07));
      pillar.rotation.z = 0.56;
      this.group.add(pillar);
    }
    const { group, needle } = speedometer();
    this.needle = needle;
    const { pivot, spin } = steeringWheel(material(COLOURS.wheel));
    this.spin = spin;
    this.group.add(group, pivot);
    this.group.traverse((object) => object.layers.set(INTERIOR_LAYER));
    this.group.rotation.order = 'YXZ';
    this.group.visible = false;
    scene.add(this.group);
  }

  /**
   * The inside around the driver at the pose of the car, ready to be drawn over the world.
   * @param {CarPose} pose @param {number} wheel angle of the steering wheel (rad, positive to the left)
   * @param {number} speed share of the top speed @param {number} glow light of the inside at night, 0 to 1
   */
  show(pose, wheel, speed, glow) {
    this.group.position.set(pose.x, pose.z, -pose.y);
    this.group.rotation.set(pose.roll, pose.h, pose.pitch, 'YXZ');
    this.spin.rotation.y = wheel;
    this.needle.rotation.x = DIAL.rest + (DIAL.full - DIAL.rest) * Math.min(1, speed);
    for (const material of this.materials) material.emissiveIntensity = glow;
    this.group.visible = true;
    return this.group;
  }

  hide() {
    this.group.visible = false;
  }
}
