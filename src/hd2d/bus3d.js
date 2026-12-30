// @ts-check
/**
 * 12 m standard bus as a solid, dressed with pixel-art textures (8 px per metre), and 18 m articulated bus
 * (#54): front body, bellows and rear body following the joint.
 * Model frame: +X = front, +Y = up, +Z = right-hand side (doors). Origin = rear axle, on the ground.
 */
import * as THREE from 'three';
import { digits } from './sprites.js';
import { makeInterior } from './interior.js';
import { eyePosition } from './views.js';
import { STANDARD_DOORS } from './busRoom.js';
import { boxes } from './instances.js';

/** @typedef {import('./trailer.js').BusGeometry} BusSettings */
const C = {
  white: '#f1f1ec',
  shade: '#d4d7dc',
  glass: '#1c2a42',
  glassHi: '#4a6890',
  green: '#33a457',
  dgreen: '#1f6e38',
  dark: '#2a2e38',
  door: '#283445',
  doorway: '#0d0f14',
  red: '#c0262e',
  redHi: '#ff4b3e',
  amber: '#ffa41b',
  light: '#fff6cf',
  bumper: '#3a3d44',
};

/** @typedef {(g: CanvasRenderingContext2D, w: number, h: number) => void} Painter */

/** @param {number} w @param {number} h @param {Painter} draw */
function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @typedef {object} SideSpec
 * @property {number} length length of the body (m)
 * @property {number[]} doors door positions, m from the front of the body (right side); empty on the left
 * @property {number[]} arches wheel arch centres, m from the back of the body
 * @property {boolean} [open] doors drawn open (dark doorways)
 */

/** Articulated bus: two doors on each body (m from the front of the body). */
const FRONT_BODY_DOORS = [0.6, 5.2];
const REAR_BODY_DOORS = [0.8, 5.6];

/** @param {BusSettings} bus @param {SideSpec} spec */
function side(bus, spec) {
  const PPM = bus.texturePixelsPerMetre;
  const doors = spec.doors.length > 0;
  return tex(Math.round(spec.length * PPM), Math.round(bus.bodyHeight * PPM), (g, w, h) => {
    g.fillStyle = C.white;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.shade;
    g.fillRect(0, 0, w, 2);
    // windows
    g.fillStyle = C.glass;
    g.fillRect(2, 4, w - 4, 9);
    g.fillStyle = C.dark;
    for (let x = 2; x < w; x += 13) g.fillRect(x, 4, 1, 9);
    g.fillStyle = C.glassHi;
    for (let x = 6; x < w; x += 13) g.fillRect(x, 5, 3, 1);
    // livery band
    g.fillStyle = C.green;
    g.fillRect(0, 14, w, 3);
    g.fillStyle = C.dgreen;
    g.fillRect(0, 17, w, 1);
    // doors (right-hand side): x in metres from the front -> the texture runs from the rear (u=0) to the front (u=1)
    if (doors) {
      for (const xm of spec.doors) {
        const x = Math.round((spec.length - xm) * PPM) - 9;
        g.fillStyle = C.door;
        g.fillRect(x, 3, 9, h - 4);
        if (spec.open) {
          g.fillStyle = C.doorway;
          g.fillRect(x + 1, 3, 7, h - 4);
          continue;
        }
        g.fillStyle = C.glassHi;
        g.fillRect(x + 1, 5, 3, 8);
        g.fillRect(x + 5, 5, 3, 8);
        g.fillStyle = C.dark;
        g.fillRect(x + 4, 3, 1, h - 4);
      }
    } else {
      g.fillStyle = C.amber;
      g.fillRect(w - 3, 18, 2, 1); // side turn-signal repeater
    }
    // wheel arches
    g.fillStyle = C.dark;
    for (const xm of spec.arches) {
      const x = Math.round(xm * PPM);
      g.fillRect(x - 6, h - 6, 12, 6);
    }
    g.fillStyle = C.bumper;
    g.fillRect(0, h - 2, w, 2);
  });
}

/**
 * Destination sign of the front: line number and text.
 * @param {CanvasRenderingContext2D} g @param {number} w @param {string} lineNumber e.g. "18" or "N62"
 */
function frontSign(g, w, lineNumber) {
  digits(g, lineNumber, 9, 4, C.amber);
  // the text starts after the number (4 px per character)
  const x = 11 + 4 * lineNumber.length;
  g.fillStyle = C.amber;
  g.fillRect(x, 6, w - x - 9, 1);
  g.fillRect(x, 8, w - x - 13, 1);
}

/** @param {CanvasRenderingContext2D} g @param {number} w @param {string} colour */
function headlights(g, w, colour) {
  g.fillStyle = colour;
  g.fillRect(2, 42, 6, 4);
  g.fillRect(w - 8, 42, 6, 4);
}

/**
 * Line number of the rear sign.
 * @param {CanvasRenderingContext2D} g @param {number} w @param {string} lineNumber
 */
function rearSign(g, w, lineNumber) {
  digits(g, lineNumber, w / 2 - 2 * lineNumber.length, 4, C.amber);
}

/** @param {CanvasRenderingContext2D} g @param {number} w @param {string} colour */
function tailLights(g, w, colour) {
  g.fillStyle = colour;
  g.fillRect(1, 36, 4, 9);
  g.fillRect(w - 5, 36, 4, 9);
}

/** Emissive colour of the tail lights, set by makeBus: dimmer than the brake lights (#87). */
let tailColour = C.redHi;

/**
 * Emissive colour of the tail lights at night: a share of the brake light red (#87).
 * @param {import('../settings/settings.js').Settings['lights']} lights
 */
export function tailGlow(lights) {
  return '#' + new THREE.Color('#ff2a1a').multiplyScalar(lights.tailLightGlow).getHexString();
}

/** @type {THREE.MeshBasicMaterial | null} */
let brakeLamps = null;
/**
 * Lit red of the brake lights (#87), the same day and night, brighter than any tail light.
 * @param {import('../settings/settings.js').Settings['lights']} lights
 */
export function brakeMaterial(lights) {
  brakeLamps ??= new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2a1a').multiplyScalar(lights.brakeLightGlow),
  });
  return brakeLamps;
}

/** @type {THREE.MeshBasicMaterial | null} */
let indicatorLamps = null;
/**
 * Lit turn signal lamps (#119), shared by the buses and the cars.
 * @param {import('../settings/settings.js').Settings['indicators']} p
 */
export function indicatorMaterial(p) {
  indicatorLamps ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.glow) });
  return indicatorLamps;
}

/**
 * Turn signal lamps of one side of a bus (#119), +Z being its right: at the `front` a corner lamp under the
 * windscreen and a repeater on the side behind the front wheel (origin on the rear axle, like the body); at
 * the `rear` a corner lamp above the tail lights (origin in the middle of the back face, like the brakes).
 * @param {BusSettings} bus @param {'left' | 'right'} side @param {'front' | 'rear'} end
 */
export function indicatorGeometry(bus, side, end) {
  const z = side === 'right' ? 1 : -1,
    edge = bus.bodyWidth / 2;
  if (end === 'rear') return boxes([0.06, 0.16, 0.22, -0.03, 1.45, z * (edge - 0.16)]);
  const front = bus.bodyLength - bus.rearOverhang;
  return boxes(
    [0.06, 0.12, 0.26, front + 0.02, 0.6, z * (edge - 0.2)],
    [0.3, 0.08, 0.04, bus.wheelbase - 1.2, 1.0, z * (edge + 0.02)],
  );
}

/**
 * Three brake lights on the back of a bus (#87): two at the corners, over the upper part of the tail lights,
 * and a third high in the middle (centre high-mounted stop lamp, UN ECE Regulation 48). Origin: middle of
 * the back face on the road, the lights standing out behind it (-X). Places from the rear texture.
 * @param {BusSettings} bus
 */
export function brakeLampGeometry(bus) {
  const face = busFace(bus);
  const w = face.columns;
  return faceLampGeometry(
    face,
    [
      [1, 5, 36, 40],
      [w - 5, w - 1, 36, 40],
      [w / 2 - 7, w / 2 + 7, 10, 12],
    ],
    -1,
  );
}

/**
 * The front or back face of a body and its texture: `width` × `height` m from `bottom` up, the texture
 * `columns` × `rows` pixels laid over it.
 * @typedef {{width: number, height: number, bottom: number, columns: number, rows: number}} Face
 */

/** The front and back faces of a bus, as `front`, `rear` and `glow` paint them. @param {BusSettings} bus @returns {Face} */
function busFace(bus) {
  const PPM = bus.texturePixelsPerMetre;
  return {
    width: bus.bodyWidth,
    height: bus.bodyHeight - 0.35,
    bottom: 0.35,
    columns: Math.round(bus.bodyWidth * PPM) * 2,
    rows: Math.round(bus.bodyHeight * PPM) * 2,
  };
}

/**
 * Lamps standing out of a face over rectangles of its texture, so that they light up apart from it. Origin:
 * middle of the face on the road, `out` +1 for lamps in front of it (+X), -1 behind it.
 * @param {Face} face @param {[number, number, number, number][]} rects left, right, top and bottom pixels
 * @param {1 | -1} out
 */
export function faceLampGeometry(face, rects, out) {
  /** @param {number} py texture row */
  const y = (py) => face.bottom + face.height * (1 - py / face.rows);
  /** @param {number} px texture column */
  const z = (px) => face.width * (px / face.columns - 0.5);
  const depth = 0.05;
  return boxes(
    ...rects.map(([left, right, top, bottom]) => [
      depth,
      y(top) - y(bottom),
      z(right) - z(left),
      (out * depth) / 2,
      y(bottom),
      (z(left) + z(right)) / 2,
    ]),
  );
}

/** @type {{lit: THREE.MeshBasicMaterial, unlit: THREE.MeshLambertMaterial} | null} */
let headlampLooks = null;

/**
 * The headlamps of the player's vehicle, over those its front face paints: lit or unlit as the headlight
 * switch says, whatever the hour; hidden while it is automatic, the face glowing at night with every other
 * vehicle.
 * @param {THREE.BufferGeometry} geometry @param {import('../settings/settings.js').Settings['headlights']} p
 */
export function makeHeadlamps(geometry, p) {
  headlampLooks ??= {
    lit: new THREE.MeshBasicMaterial({ color: new THREE.Color(p.lampColor).multiplyScalar(p.lampGlow) }),
    unlit: new THREE.MeshLambertMaterial({ color: p.offColor }),
  };
  const looks = headlampLooks;
  /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.Material>} */
  const mesh = new THREE.Mesh(geometry, looks.lit);
  mesh.visible = false;
  return {
    mesh,
    /** @param {'auto' | 'lit' | 'unlit'} state from HeadlightSwitch.lamps */
    set(state) {
      mesh.visible = state !== 'auto';
      if (state !== 'auto') mesh.material = looks[state];
    },
  };
}

/**
 * The two headlamps that `headlights` paints on the front of a bus, in the frame of its body (origin on the
 * rear axle).
 * @param {BusSettings} bus
 */
export function busHeadlampGeometry(bus) {
  const face = busFace(bus);
  const w = face.columns;
  const geometry = faceLampGeometry(
    face,
    [
      [2, 8, 42, 46],
      [w - 8, w - 2, 42, 46],
    ],
    1,
  );
  return geometry.translate(bus.bodyLength - bus.rearOverhang, 0, 0);
}

/**
 * Where the driver shows on the windows that `front` and `side` paint (ADR 0026), in the frame of the body:
 * just outside the glass, over the edge of the livery.
 * @param {BusSettings} bus @returns {import('./driverWindow.js').DriverWindows}
 */
export function busDriverWindows(bus) {
  const face = busFace(bus);
  const nose = bus.bodyLength - bus.rearOverhang;
  /** @param {number} share of the face, from its top */
  const y = (share) => face.bottom + face.height * (1 - share);
  return {
    front: [nose + 0.02, y(33 / face.rows), -0.65],
    left: [nose - 1.2, y(13 / (face.rows / 2)), -bus.bodyWidth / 2 - 0.02],
  };
}

/**
 * What glows at night on the front or the back (#55): black but for the lights and the destination sign.
 * @param {BusSettings} bus @param {boolean} back @param {string} lineNumber
 */
function glow(bus, back, lineNumber) {
  const PPM = bus.texturePixelsPerMetre;
  return tex(Math.round(bus.bodyWidth * PPM) * 2, Math.round(bus.bodyHeight * PPM) * 2, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (back) {
      rearSign(g, w, lineNumber);
      tailLights(g, w, tailColour);
    } else {
      frontSign(g, w, lineNumber);
      headlights(g, w, '#ffffff');
    }
  });
}

/** Front and back materials of every bus, lit together at night. @type {Set<THREE.MeshLambertMaterial>} */
const glowing = new Set();

/**
 * Face of a bus with its lights, registered to glow at night.
 * @param {THREE.Texture} map @param {THREE.Texture} emissiveMap
 */
function lightedFace(map, emissiveMap) {
  const material = new THREE.MeshLambertMaterial({
    map,
    emissiveMap,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  glowing.add(material);
  return material;
}

/**
 * Light that glows at night with the buses' lights (the cars of the traffic, #49).
 * @param {THREE.MeshLambertMaterial} material
 */
export function glowAtNight(material) {
  glowing.add(material);
}

/**
 * Head, tail and sign lights of all the buses, 0 (off) and up.
 * @param {number} level
 */
export function setBusLights(level) {
  for (const material of glowing) material.emissiveIntensity = level;
}

/** @param {BusSettings} bus @param {string} lineNumber */
function front(bus, lineNumber) {
  const PPM = bus.texturePixelsPerMetre;
  return tex(Math.round(bus.bodyWidth * PPM) * 2, Math.round(bus.bodyHeight * PPM) * 2, (g, w, h) => {
    g.fillStyle = C.white;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    g.fillRect(6, 3, w - 12, 7); // destination sign
    frontSign(g, w, lineNumber);
    g.fillStyle = C.glass;
    g.fillRect(2, 11, w - 4, 22); // windscreen
    g.fillStyle = C.glassHi;
    for (let i = 0; i < 8; i++) g.fillRect(8 + i, 13 + i * 2, 2, 2);
    g.fillStyle = C.dark;
    g.fillRect(w / 2 - 1, 11, 1, 22);
    g.fillStyle = C.green;
    g.fillRect(0, 35, w, 4);
    headlights(g, w, C.light);
    g.fillStyle = C.amber;
    g.fillRect(2, 47, 3, 2);
    g.fillRect(w - 5, 47, 3, 2);
    g.fillStyle = C.bumper;
    g.fillRect(0, h - 4, w, 4);
  });
}

/** @param {BusSettings} bus @param {string} lineNumber */
function rear(bus, lineNumber) {
  const PPM = bus.texturePixelsPerMetre;
  return tex(Math.round(bus.bodyWidth * PPM) * 2, Math.round(bus.bodyHeight * PPM) * 2, (g, w, h) => {
    g.fillStyle = C.white;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    g.fillRect(12, 3, w - 24, 7);
    rearSign(g, w, lineNumber);
    g.fillStyle = C.glass;
    g.fillRect(4, 12, w - 8, 15);
    g.fillStyle = C.green;
    g.fillRect(0, 30, w, 5);
    g.fillStyle = C.shade;
    for (let i = 0; i < 4; i++) g.fillRect(14, 38 + i * 2, w - 28, 1);
    tailLights(g, w, C.red);
    g.fillStyle = C.amber;
    g.fillRect(1, 33, 4, 2);
    g.fillRect(w - 5, 33, 4, 2);
    g.fillStyle = C.bumper;
    g.fillRect(0, h - 5, w, 5);
    g.fillStyle = '#e9e9e9';
    g.fillRect(w / 2 - 7, h - 4, 14, 3);
  });
}

/**
 * @param {BusSettings} bus
 * @param {import('../settings/settings.js').Settings['lights']} lights
 * @param {import('../settings/settings.js').Settings['camera']} camera driver's eye and dashboard (#42)
 * @param {import('../settings/settings.js').Settings['indicators']} indicators turn signals (#119)
 * @param {string} lineNumber line shown on the destination signs, e.g. "18" or "N62"
 */
export function makeBus(bus, lights, camera, indicators, lineNumber) {
  tailColour = tailGlow(lights);
  const PPM = bus.texturePixelsPerMetre;
  const grp = new THREE.Group();
  const body = new THREE.Group(); // body (tilted by the slope and the roll)
  grp.add(body);
  const interior = makeInterior(bus, { eye: eyePosition(camera.cabin, bus), dash: camera.dashboard });
  body.add(interior);
  const roofTex = tex(bus.bodyLength * PPM, Math.round(bus.bodyWidth * PPM), (g, w, h) => {
    g.fillStyle = '#e4e6ea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9bdc4';
    g.fillRect(Math.round(w * 0.55), 3, 22, h - 6); // air conditioning
    g.fillStyle = '#c9ccd2';
    g.fillRect(8, 4, 14, h - 8); // engine/batteries
  });
  const arches = [bus.rearOverhang, bus.rearOverhang + bus.wheelbase];
  const doors = bus.trailer ? FRONT_BODY_DOORS : STANDARD_DOORS;
  const rearMat = lightedFace(rear(bus, lineNumber), glow(bus, true, lineNumber));
  const joint = new THREE.MeshLambertMaterial({ color: C.bumper });
  const mats = [
    lightedFace(front(bus, lineNumber), glow(bus, false, lineNumber)), // +X front
    bus.trailer ? joint : rearMat, // -X rear (bellows on an articulated bus)
    new THREE.MeshLambertMaterial({ map: roofTex }), // +Y roof
    new THREE.MeshLambertMaterial({ color: '#222' }), // -Y underside
    new THREE.MeshLambertMaterial({ map: side(bus, { length: bus.bodyLength, doors, arches }) }), // +Z right
    new THREE.MeshLambertMaterial({ map: leftSide(bus, { length: bus.bodyLength, doors: [], arches }) }), // -Z
  ];
  const geo = new THREE.BoxGeometry(bus.bodyLength, bus.bodyHeight - 0.35, bus.bodyWidth);
  const box = new THREE.Mesh(geo, mats);
  box.position.set(bus.bodyLength / 2 - bus.rearOverhang, 0.35 + (bus.bodyHeight - 0.35) / 2, 0);
  box.castShadow = true;
  body.add(box);
  // brake lights at the back, lit while braking (on the rear body of an articulated bus)
  const brakes = new THREE.Mesh(brakeLampGeometry(bus), brakeMaterial(lights));
  brakes.visible = false;
  // wheels
  const wg = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10);
  wg.rotateX(Math.PI / 2);
  const wm = new THREE.MeshLambertMaterial({ color: '#151515' });
  const wheels = [];
  for (const x of [0, bus.wheelbase])
    for (const z of [-1.05, 1.05]) {
      const w = new THREE.Mesh(wg, wm);
      w.position.set(x, 0.5, z);
      w.castShadow = true;
      grp.add(w);
      wheels.push(w);
    }
  const trailer = bus.trailer ? makeRearBody(bus, bus.trailer, rearMat, joint, wg, wm) : null;
  if (trailer) {
    brakes.position.x = trailer.back;
    trailer.body.add(brakes);
  } else {
    brakes.position.x = -bus.rearOverhang;
    body.add(brakes);
  }
  // turn signals (#119): at the front of the body, at the back of the last body
  const amber = indicatorMaterial(indicators);
  /** @type {Record<'left' | 'right', THREE.Mesh[]>} */
  const signals = { left: [], right: [] };
  for (const side of /** @type {const} */ (['left', 'right'])) {
    const front = new THREE.Mesh(indicatorGeometry(bus, side, 'front'), amber);
    const back = new THREE.Mesh(indicatorGeometry(bus, side, 'rear'), amber);
    back.position.x = trailer ? trailer.back : -bus.rearOverhang;
    body.add(front);
    (trailer ? trailer.body : body).add(back);
    for (const m of [front, back]) m.visible = false;
    signals[side].push(front, back);
  }
  return {
    group: grp,
    body,
    interior,
    wheels,
    trailer,
    /** @param {boolean} on */
    setBrake(on) {
      brakes.visible = on;
    },
    /**
     * Turn signal lamps lit this frame (#119).
     * @param {boolean} left @param {boolean} right
     */
    setIndicators(left, right) {
      for (const m of signals.left) m.visible = left;
      for (const m of signals.right) m.visible = right;
    },
  };
}

/** Left side: the texture is seen mirrored, so it is flipped to keep the front at the front. @param {BusSettings} bus @param {SideSpec} spec */
function leftSide(bus, spec) {
  const texture = side(bus, spec);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -1;
  return texture;
}

/**
 * Bellows and rear body of an articulated bus. Frame: origin at the joint on the road, +X towards the front
 * body along the rear body, +Z right.
 * @param {BusSettings} bus @param {import('./trailer.js').TrailerGeometry} t
 * @param {THREE.MeshLambertMaterial} rearMat back face, shared with the brake lights
 * @param {THREE.MeshLambertMaterial} joint @param {THREE.BufferGeometry} wheelGeometry
 * @param {THREE.Material} wheelMaterial
 */
function makeRearBody(bus, t, rearMat, joint, wheelGeometry, wheelMaterial) {
  const PPM = bus.texturePixelsPerMetre;
  const group = new THREE.Group();
  const body = new THREE.Group(); // tilted with the ground like the front body
  group.add(body);
  const length = t.trailerWheelbase - t.bellowsLength / 2 + t.trailerRearOverhang;
  const arches = [t.trailerRearOverhang];
  const roof = tex(Math.round(length * PPM), Math.round(bus.bodyWidth * PPM), (g, w, h) => {
    g.fillStyle = '#e4e6ea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9ccd2';
    g.fillRect(6, 4, 18, h - 8); // engine (at the rear on a pusher articulated bus)
  });
  const mats = [
    joint, // +X bellows
    rearMat, // -X rear
    new THREE.MeshLambertMaterial({ map: roof }),
    new THREE.MeshLambertMaterial({ color: '#222' }),
    new THREE.MeshLambertMaterial({ map: side(bus, { length, doors: REAR_BODY_DOORS, arches }) }),
    new THREE.MeshLambertMaterial({ map: leftSide(bus, { length, doors: [], arches }) }),
  ];
  const height = bus.bodyHeight - 0.35;
  const box = new THREE.Mesh(new THREE.BoxGeometry(length, height, bus.bodyWidth), mats);
  box.position.set(-t.bellowsLength / 2 - length / 2, 0.35 + height / 2, 0);
  box.castShadow = true;
  // bellows: a little narrower and lower than the bodies
  const bellows = new THREE.Mesh(
    new THREE.BoxGeometry(t.bellowsLength + 0.2, height - 0.3, bus.bodyWidth - 0.2),
    new THREE.MeshLambertMaterial({ color: '#30343c' }),
  );
  bellows.position.set(0, 0.35 + height / 2, 0);
  body.add(box, bellows);
  const wheels = [-1.05, 1.05].map((z) => {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.position.set(-t.trailerWheelbase, 0.5, z);
    wheel.castShadow = true;
    group.add(wheel);
    return wheel;
  });
  return { group, body, wheels, back: -t.bellowsLength / 2 - length };
}

/**
 * The four wheels of a standard bus as one geometry, origin at the middle of the bus on the road, +X forward:
 * the same wheels as the player's bus, for the other buses of the line.
 * @param {BusSettings} bus
 */
export function wheelsGeometry(bus) {
  const rearAxle = bus.rearOverhang - bus.bodyLength / 2;
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const normals = [];
  for (const x of [rearAxle, rearAxle + bus.wheelbase])
    for (const z of [-1.05, 1.05]) {
      const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10).rotateX(Math.PI / 2).translate(x, 0.5, z);
      const flat = wheel.toNonIndexed();
      positions.push(...flat.attributes.position.array);
      normals.push(...flat.attributes.normal.array);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/**
 * Look of the other buses of the line (#48), drawn instanced: the body box with the same textures, origin
 * at the middle of the bus on the road, +X forward. No interior (seen from outside only); the wheels are
 * wheelsGeometry.
 * @param {BusSettings} bus @param {boolean} open doors open (bus dwelling at a stop)
 * @param {string} lineNumber line shown on the destination signs (#141)
 */
export function busLook(bus, open, lineNumber) {
  const arches = [bus.rearOverhang, bus.rearOverhang + bus.wheelbase];
  const roof = tex(
    bus.bodyLength * bus.texturePixelsPerMetre,
    Math.round(bus.bodyWidth * bus.texturePixelsPerMetre),
    (g, w, h) => {
      g.fillStyle = '#e4e6ea';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#b9bdc4';
      g.fillRect(Math.round(w * 0.55), 3, 22, h - 6);
    },
  );
  const materials = [
    lightedFace(front(bus, lineNumber), glow(bus, false, lineNumber)),
    lightedFace(rear(bus, lineNumber), glow(bus, true, lineNumber)),
    new THREE.MeshLambertMaterial({ map: roof }),
    new THREE.MeshLambertMaterial({ color: '#222' }),
    new THREE.MeshLambertMaterial({
      map: side(bus, { length: bus.bodyLength, doors: STANDARD_DOORS, arches, open }),
    }),
    new THREE.MeshLambertMaterial({ map: leftSide(bus, { length: bus.bodyLength, doors: [], arches }) }),
  ];
  const height = bus.bodyHeight - 0.35;
  const geometry = new THREE.BoxGeometry(bus.bodyLength, height, bus.bodyWidth);
  geometry.translate(0, 0.35 + height / 2, 0);
  return { geometry, materials };
}
