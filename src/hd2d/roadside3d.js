// @ts-check
/**
 * Drawing of the road signs and the parked cars of a tile (#80, ADR 0025): two draw calls for the cars, one
 * for the signs. Their places come from roadside.js.
 */
import * as THREE from 'three';
import { boxes } from './instances.js';
import { placeNumber } from './roadside.js';
import { groundPose } from './traffic.js';
import { CAR_COLOURS } from './traffic3d.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */

/** Side of the picture of one sign (pixels). */
const PICTURE = 64;
const SANS = 'Arial, "Liberation Sans", sans-serif';

/** @type {{body: THREE.Material, parts: THREE.Material} | null} shared by every tile */
let carLook = null;
/** @type {{material: THREE.Material, names: string[]} | null} shared by every tile */
let signLook = null;

/** @param {CanvasRenderingContext2D} g @param {number} sides @param {number} r @param {number} turn @param {number} cy */
function polygon(g, sides, r, turn, cy = PICTURE / 2) {
  g.beginPath();
  for (let k = 0; k < sides; k++) {
    const a = turn + (k * 2 * Math.PI) / sides;
    g.lineTo(PICTURE / 2 + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
}

/** @param {CanvasRenderingContext2D} g @param {number} r */
function disc(g, r) {
  g.beginPath();
  g.arc(PICTURE / 2, PICTURE / 2, r, 0, 2 * Math.PI);
  g.fill();
}

/**
 * The face of a sign, or its bare metal back with the same outline.
 * @param {CanvasRenderingContext2D} g @param {string} name @param {Settings['roadside']} p @param {boolean} back
 */
function drawSign(g, name, p, back) {
  const m = PICTURE / 2;
  const ink = (/** @type {string} */ colour) => (g.fillStyle = back ? p.backColor : colour);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (name === 'stop') {
    ink(p.whiteColor);
    polygon(g, 8, m, Math.PI / 8);
    ink(p.redColor);
    polygon(g, 8, m - 3, Math.PI / 8);
    if (back) return;
    ink(p.whiteColor);
    g.font = `bold 20px ${SANS}`;
    g.fillText('STOP', m, m + 1, PICTURE - 14);
  } else if (name === 'give_way') {
    // point down; the triangle fills the width of the picture
    ink(p.redColor);
    polygon(g, 3, m * 1.15, Math.PI / 2, m * 0.8);
    ink(p.whiteColor);
    if (!back) polygon(g, 3, m * 0.68, Math.PI / 2, m * 0.8);
  } else if (name === 'one_way') {
    ink(p.whiteColor);
    g.fillRect(2, 2, PICTURE - 4, PICTURE - 4);
    ink(p.blueColor);
    g.fillRect(4, 4, PICTURE - 8, PICTURE - 8);
    if (back) return;
    ink(p.whiteColor);
    g.fillRect(m - 5, m - 6, 10, 28);
    g.beginPath();
    g.moveTo(m, 10);
    g.lineTo(m + 16, m - 4);
    g.lineTo(m - 16, m - 4);
    g.closePath();
    g.fill();
  } else if (name === 'no_entry') {
    ink(p.whiteColor);
    disc(g, m);
    ink(p.redColor);
    disc(g, m - 2);
    ink(p.whiteColor);
    if (!back) g.fillRect(9, m - 6, PICTURE - 18, 12);
  } else {
    ink(p.redColor);
    disc(g, m);
    ink(p.whiteColor);
    if (back) return;
    disc(g, m - 9);
    ink(p.blackColor);
    g.font = `bold ${name.length > 2 ? 24 : 32}px ${SANS}`;
    g.fillText(name, m, m + 2, PICTURE - 22);
  }
}

/** Every sign side by side: faces above, backs below, then the colour of the posts. @param {string[]} names @param {Settings['roadside']} p */
function signMaterial(names, p) {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE * (names.length + 1);
  canvas.height = PICTURE * 2;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  names.forEach((name, k) => {
    for (const back of [false, true]) {
      g.save();
      g.translate(k * PICTURE, back ? PICTURE : 0);
      drawSign(g, name, p, back);
      g.restore();
    }
  });
  g.fillStyle = p.postColor;
  g.fillRect(names.length * PICTURE, 0, PICTURE, PICTURE * 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  // the retroreflective film of the signs keeps them readable in the shade and at night
  return new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.5,
    emissive: '#ffffff',
    emissiveMap: map,
    emissiveIntensity: p.signGlow,
  });
}

/**
 * The signs of a tile in one mesh, null without any: a post, a face turned to the drivers and its back.
 * @param {{h: (x: number, y: number) => number}} ground @param {import('./roadside.js').RoadSign[]} signs
 * @param {string[]} names every kind of sign of the world @param {Settings['roadside']} p
 */
export function signMesh(ground, signs, names, p) {
  if (!signs.length) return null;
  signLook ??= { material: signMaterial(names, p), names };
  const columns = signLook.names.length + 1;
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const uvs = [];
  /** @type {number[]} */
  const normals = [];
  for (const { name, x, y, h } of signs) {
    const z = ground.h(x, y);
    const fx = Math.cos(h),
      fy = Math.sin(h);
    /**
     * An upright quad across the road, `ahead` m further along it, seen by the drivers (1) or from behind (-1).
     * @param {number} half @param {number} bottom @param {number} top @param {number} ahead @param {1 | -1} side
     * @param {number} u0 @param {number} u1 @param {number} v0 @param {number} v1
     */
    const quad = (half, bottom, top, ahead, side, u0, u1, v0, v1) => {
      // (fy, -fx) is the right of the drivers
      const corner = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ u) => {
        positions.push(
          x + fx * ahead + fy * half * a * side,
          z + b,
          -(y + fy * ahead - fx * half * a * side),
        );
        uvs.push(u, b === top ? v1 : v0);
        normals.push(-fx * side, 0, fy * side);
      };
      corner(-1, bottom, u0);
      corner(1, bottom, u1);
      corner(1, top, u1);
      corner(-1, bottom, u0);
      corner(1, top, u1);
      corner(-1, top, u0);
    };
    const k = signLook.names.indexOf(name);
    const post = (columns - 0.5) / columns;
    const size = p.signSize;
    quad(size / 2, p.signBottom, p.signBottom + size, -0.04, 1, k / columns, (k + 1) / columns, 0.5, 1);
    quad(size / 2, p.signBottom, p.signBottom + size, 0.04, -1, k / columns, (k + 1) / columns, 0, 0.5);
    for (const side of /** @type {const} */ ([1, -1]))
      quad(p.postWidth / 2, -0.3, p.signBottom + size * 0.7, 0, side, post, post, 0.5, 0.5);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return new THREE.Mesh(geometry, signLook.material);
}

/** @typedef {[number, number, number, number, number, number, string]} Part length, height, width, x, bottom, z, colour */

/** Boxes of several colours as one geometry. @param {Part[]} parts */
function colouredBoxes(parts) {
  const geometry = boxes(...parts.map((part) => /** @type {number[]} */ (part.slice(0, 6))));
  const colours = new Float32Array(geometry.getAttribute('position').count * 3);
  const colour = new THREE.Color();
  parts.forEach((part, k) => {
    colour.set(part[6]);
    // a box has 24 corners, 4 for each face
    for (let v = 0; v < 24; v++) colour.toArray(colours, (k * 24 + v) * 3);
  });
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/**
 * The parked cars of a tile, null without any: like the cars of the traffic, with their lights off.
 * @param {{h: (x: number, y: number) => number}} ground @param {import('./roadside.js').ParkedCar[]} cars
 * @param {Settings['traffic']} t shape of the cars @param {number} lift height of the sidewalks (m)
 */
export function parkedCarMeshes(ground, cars, t, lift) {
  if (!cars.length) return null;
  const L = t.carLength,
    W = t.carWidth;
  carLook ??= {
    body: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    parts: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  const body = new THREE.InstancedMesh(boxes([L, 0.75, W, 0, 0.3, 0]), carLook.body, cars.length);
  const parts = new THREE.InstancedMesh(
    colouredBoxes([
      [L * 0.5, 0.55, W * 0.9, -L * 0.06, 1.05, 0, '#1f2a38'],
      [0.65, 0.6, W + 0.08, L * 0.3, 0, 0, '#151515'],
      [0.65, 0.6, W + 0.08, -L * 0.3, 0, 0, '#151515'],
      [0.06, 0.18, W - 0.3, L / 2, 0.65, 0, '#b9b8ae'],
      [0.06, 0.18, W - 0.3, -L / 2, 0.75, 0, '#6d1a15'],
    ]),
    carLook.parts,
    cars.length,
  );
  const matrix = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const colour = new THREE.Color();
  cars.forEach((car, k) => {
    const { z, pitch, roll } = groundPose({ ...car, width: W }, L * t.wheelbaseShare, (x, y) =>
      ground.h(x, y),
    );
    matrix.makeRotationFromEuler(euler.set(roll, car.h, pitch, 'YXZ')).setPosition(car.x, z + lift, -car.y);
    body.setMatrixAt(k, matrix);
    parts.setMatrixAt(k, matrix);
    body.setColorAt(k, colour.set(CAR_COLOURS[placeNumber(car.x, car.y) % CAR_COLOURS.length]));
  });
  const group = new THREE.Group();
  for (const mesh of [body, parts]) {
    // culled as a whole: the sphere around every car
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  body.castShadow = true;
  group.userData.cars = cars;
  return group;
}

/**
 * Stop drawing a parked car driven away (arcade mode), in the meshes of its tile.
 * @param {THREE.Object3D} group from `parkedCarMeshes` @param {{x: number, y: number}} car
 * @returns {boolean} whether the tile holds it
 */
export function hideParkedCar(group, car) {
  /** @type {import('./roadside.js').ParkedCar[]} */
  const cars = group.userData.cars;
  const k = cars.findIndex((one) => one.x === car.x && one.y === car.y);
  if (k < 0) return false;
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const mesh of /** @type {THREE.InstancedMesh[]} */ (group.children)) {
    mesh.setMatrixAt(k, nowhere);
    mesh.instanceMatrix.needsUpdate = true;
  }
  return true;
}
