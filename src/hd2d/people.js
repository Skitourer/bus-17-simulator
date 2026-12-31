// @ts-check
/**
 * Everybody drawn in the game (#205): the sprite sheets of the people and of the cyclists, and `PeoplePool`,
 * which draws many of them in one call, each from the side the camera sees. The side is chosen by the graphics
 * card, so the mirrors of the bus show the faces of the passengers whose backs the driver would see.
 */
import * as THREE from 'three';
import { BILLBOARD_LIGHT } from './instances.js';
import { personClothes } from './sprites.js';
import { BIKE_PICTURE, CYCLISTS, PEDALS, drawCyclist } from './bikeSprite.js';
import { FRAMES, VIEWS } from './walkerMotion.js';
import { BODY, LAMPS, PICTURE, drawShape, paintShape, paletteOf } from './walkerSprite.js';

/** @typedef {import('./walkerSprite.js').Pose} Pose */
/** @typedef {import('./walkerSprite.js').Outfit} Outfit */
/** @typedef {import('./walkerSprite.js').Frame} Frame */
/** @typedef {{texture: THREE.Texture, columns: number, rows: number, frame: Frame}} Sheet rows of pictures, `VIEWS` per band */
/** @typedef {{column: number, row: number}} Cell a picture of a sheet, seen from behind */

/** The pictures of the player's pedestrian, side by side. @type {[Pose, number][]} */
const WALKER_POSES = [
  ['idle', FRAMES.idle],
  ['walk', FRAMES.walk],
  ['run', FRAMES.run],
];
/** The pictures of the other people, side by side: they never run. @type {[Pose, number][]} */
const PEOPLE_POSES = [
  ['idle', 1],
  ['walk', FRAMES.walk],
  ['sit', 1],
];
/** The sheet of the people: pictures of each, and people side by side for a texture that fits every phone. */
const PEOPLE_SHEET = { pictures: 2 + FRAMES.walk, across: 4 };

/**
 * The shapes of the poses, by view then by picture.
 * @param {[Pose, number][]} poses @param {Outfit} outfit
 */
function shapesOf(poses, outfit) {
  return Array.from({ length: VIEWS }, (_, view) =>
    poses.flatMap(([pose, count]) =>
      Array.from({ length: count }, (_, k) => drawShape(pose, k / count, view, outfit)),
    ),
  );
}

/**
 * A sheet of people, `across` side by side then in bands of `VIEWS` rows.
 * @param {{shapes: Uint8Array[][], palette: Uint8ClampedArray}[]} people @param {number} across
 * @param {Frame} [frame] @returns {Sheet}
 */
function sheetOf(people, across, frame = PICTURE) {
  const { width, height } = frame;
  const pictures = people[0].shapes[0].length;
  const columns = pictures * across,
    rows = VIEWS * Math.ceil(people.length / across);
  const canvas = document.createElement('canvas');
  canvas.width = width * columns;
  canvas.height = height * rows;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  people.forEach(({ shapes, palette }, k) => {
    shapes.forEach((row, view) =>
      row.forEach((shape, picture) =>
        g.putImageData(
          new ImageData(paintShape(shape, palette), width, height),
          ((k % across) * pictures + picture) * width,
          (Math.floor(k / across) * VIEWS + view) * height,
        ),
      ),
    );
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, columns, rows, frame };
}

/** The colours of the person of a look. @param {number} look */
const clothesOf = (look) => personClothes(look + 1);

/** The orange overall of the repairer of the arcade mode (ADR 0027), so that it stands out in the streets. */
export const OVERALL = { top: '#f07a1c', legs: '#e06a10' };

/**
 * The sheet of the player's pedestrian, with its backpack.
 * @param {number} look @param {Partial<import('./walkerSprite.js').Clothes>} [clothes] worn instead of those of the look
 */
export function walkerSheet(look, clothes) {
  const palette = paletteOf({ ...clothesOf(look), ...clothes });
  return sheetOf([{ shapes: shapesOf(WALKER_POSES, { pack: true }), palette }], 1);
}

/** The sheets made so far, by number of looks: one for the streets, the stops and every vehicle. @type {Map<number, Sheet>} */
const sheets = new Map();

/** The sheet of the other people; every other one has long hair. @param {number} looks */
export function peopleSheet(looks) {
  const known = sheets.get(looks);
  if (known) return known;
  const shapes = [false, true].map((longHair) => shapesOf(PEOPLE_POSES, { longHair }));
  const people = Array.from({ length: looks }, (_, look) => ({
    shapes: shapes[look % 2],
    palette: paletteOf(clothesOf(look)),
  }));
  const sheet = sheetOf(people, PEOPLE_SHEET.across);
  sheets.set(looks, sheet);
  return sheet;
}

/**
 * The picture of someone in the sheet of the people.
 * @param {number} look @param {'stand' | 'walk' | 'sit'} pose @param {number} [phase] progress of the walk in
 * cycles, its fraction counts
 * @returns {Cell}
 */
export function personCell(look, pose, phase = 0) {
  const step = Math.floor((phase - Math.floor(phase)) * FRAMES.walk) % FRAMES.walk;
  const picture = pose === 'stand' ? 0 : pose === 'walk' ? 1 + step : 1 + FRAMES.walk;
  return {
    column: (look % PEOPLE_SHEET.across) * PEOPLE_SHEET.pictures + picture,
    row: Math.floor(look / PEOPLE_SHEET.across) * VIEWS,
  };
}

/** The sheet of the cyclists: people side by side for a texture that fits every phone. */
const CYCLIST_SHEET = { across: 4 };

/** The sheet of the cyclists on their bikes, dressed as the people. */
export function cyclistSheet() {
  const people = CYCLISTS.map((cyclist, look) => ({
    shapes: Array.from({ length: VIEWS }, (_, view) =>
      Array.from({ length: PEDALS.frames }, (_, k) => drawCyclist(cyclist, k / PEDALS.frames, view)),
    ),
    palette: paletteOf({ ...clothesOf(look), ...cyclist.colours }),
  }));
  return sheetOf(people, CYCLIST_SHEET.across, BIKE_PICTURE);
}

/**
 * The picture of a cyclist in the sheet of the cyclists.
 * @param {number} number any whole number, always the same cyclist @param {number} turns turns of the pedals so far
 * @returns {Cell}
 */
export function cyclistCell(number, turns) {
  const look = number % CYCLISTS.length;
  const picture = Math.floor((turns - Math.floor(turns)) * PEDALS.frames) % PEDALS.frames;
  return {
    column: (look % CYCLIST_SHEET.across) * PEDALS.frames + picture,
    row: Math.floor(look / CYCLIST_SHEET.across) * VIEWS,
  };
}

/**
 * The wheel of a bike near the camera shows under the point it stands on. So that the road does not hide it, the
 * depth is that of the road there, on the line of sight: never more than `most` ahead, nor for a view lower
 * than `lowest` (sine), where the road is almost edge-on.
 */
const PULL = { most: 1.7, lowest: 0.1 };

/** Shader lines that bring a picture nearer along the line of sight. @param {number} under depth of the picture under the ground (m) */
const pullAhead = (under) => `
          float far = length(mvPosition.xyz);
          float slope = max(${PULL.lowest.toFixed(2)}, (cameraPosition.y - offset.y) / far);
          mvPosition.xyz *= 1.0 - min(0.5, min(${PULL.most.toFixed(2)}, ${under.toFixed(3)} / slope) / far);`;

export class PeoplePool {
  /** @param {Sheet} sheet @param {number} capacity most people drawn @param {number} height of a person (m) */
  constructor(sheet, capacity, height) {
    const { texture, columns, rows, frame } = sheet;
    this.sheet = sheet;
    const pixel = height / BODY;
    const quad = new THREE.PlaneGeometry(frame.width * pixel, frame.height * pixel);
    // the picture goes under the ground by what a person's has not
    const under = (frame.foot - PICTURE.foot) * pixel;
    quad.translate(0, (frame.height * pixel) / 2 - under, 0);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    this.offset = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    for (const attribute of [this.offset, this.pose]) attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('offset', this.offset);
    geometry.setAttribute('pose', this.pose);
    geometry.instanceCount = 0;
    this.geometry = geometry;
    this.capacity = capacity;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]);
    uniforms.map.value = texture;
    // shared by reference, as every billboard of the streets
    uniforms.light = BILLBOARD_LIGHT;
    this.material = new THREE.ShaderMaterial({
      uniforms,
      fog: true,
      vertexShader: `
        // pose: column and row of the picture, heading, how far a seated person's lap is ahead (m)
        attribute vec3 offset; attribute vec4 pose;
        varying vec2 vUv;
        #include <fog_pars_vertex>
        const float TURN = 6.283185307;
        void main() {
          vec2 away = offset.xz - cameraPosition.xz;
          float bearing = atan(-away.y, away.x);
          float view = mod(floor((pose.z - bearing) / TURN * ${VIEWS}.0 + 0.5), ${VIEWS}.0);
          vUv = vec2((uv.x + pose.x) / ${columns}.0, 1.0 - (pose.y + view + 1.0 - uv.y) / ${rows}.0);
          // seen from the front, the legs of a seated person come before its seat
          float ahead = pose.w * max(0.0, -cos(pose.z - bearing));
          vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 wp = offset + ahead * vec3(cos(pose.z), 0.0, -sin(pose.z))
            + right * position.x + vec3(0.0, position.y, 0.0);
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          ${under > 0 ? pullAhead(under) : ''}
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map;
        uniform vec3 light;
        varying vec2 vUv;
        #include <fog_pars_fragment>
        void main() {
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.5) discard;
          // the lamps of the bikes shine by night
          gl_FragColor = vec4(c.a < ${LAMPS.under} ? c.rgb : c.rgb * light, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false; // spread over the map: the pool bounds mean nothing
  }

  /** Lit apart from the streets: the lamps of a vehicle. @param {THREE.Color} colour kept by reference */
  lightWith(colour) {
    this.material.uniforms.light = { value: colour };
  }

  /**
   * Person `i` with its feet at world (x, height z, y north), facing `h` (math angle, 0 = east).
   * @param {number} i @param {number} x @param {number} y @param {number} z @param {number} h
   * @param {Cell} cell @param {number} [lap] how far the lap of a seated person is ahead of it (m)
   */
  set(i, x, y, z, h, { column, row }, lap = 0) {
    this.offset.setXYZ(i, x, z, -y);
    this.pose.setXYZW(i, column, row, h, lap);
  }

  /** Draw the first `count` people. @param {number} count */
  show(count) {
    this.geometry.instanceCount = Math.min(count, this.capacity);
    this.offset.needsUpdate = true;
    this.pose.needsUpdate = true;
  }
}
