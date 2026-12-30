// @ts-check
/**
 * The tram the player drives (#139), in pixel-art textured boxes like the bus: five modules joined by
 * bellows, a cab at each end, double doors on both sides, a pantograph on the middle module, and the cab of
 * a modern low-floor tram inside the front module: wide windscreen, the driver seated in the middle behind
 * a wrap-around desk with two screens, the combined traction and brake lever (manipulator) on the left, the
 * door, gong and pantograph buttons on the right; the passenger room runs on through every module, under
 * the hollow bellows (#234, layout in tramBody.js).
 * Module frame: +X forward, +Y up, +Z right, origin at the back of the module on the rails.
 */
import * as THREE from 'three';
import { digits } from './sprites.js';
import { INTERIOR_LAYER } from './interior.js';
import { eyePosition } from './views.js';
import {
  brakeMaterial,
  faceLampGeometry,
  glowAtNight,
  indicatorGeometry,
  indicatorMaterial,
} from './bus3d.js';
import { boxes } from './instances.js';
import { ROOM, bellowsShell, boxOf, doorsOf, endFrames, moduleKinds, passengerRoom } from './tramBody.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {ReturnType<typeof import('./tram.js').tramGeometry>} TramBus */

const C = {
  shade: '#c9ced6',
  glassHi: '#4a6890',
  dark: '#2a2e38',
  doorway: '#0d0f14',
  amber: '#ffa41b',
  light: '#fff6cf',
  red: '#c0262e',
  skirt: '#3a3d44',
  roof: '#d5d9df',
  equipment: '#a9aeb6',
};

/** @typedef {(x: number, y: number) => number} WireHeight height of the contact wire above the rails (m) */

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
 * Side of a module: the long window band, the doors, a band of the line colour along the skirt.
 * @param {Settings['tramCar']} car @param {number} length @param {number[]} doors m from the back
 * @param {string} colour line colour @param {boolean} mirrored left side (the texture is seen flipped)
 */
function side(car, length, doors, colour, mirrored) {
  const PPM = car.texturePixelsPerMetre;
  const t = tex(Math.round(length * PPM), Math.round(car.bodyHeight * PPM), (g, w, h) => {
    g.fillStyle = car.bodyColor;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.shade;
    g.fillRect(0, 0, w, 2);
    // windows down low: the floor of a low-floor tram is 0.35 m above the rails
    g.fillStyle = car.glassColor;
    g.fillRect(1, 4, w - 2, 13);
    g.fillStyle = C.dark;
    for (let x = 1; x < w; x += 12) g.fillRect(x, 4, 1, 13);
    g.fillStyle = C.glassHi;
    for (let x = 4; x < w; x += 12) g.fillRect(x, 5, 3, 1);
    g.fillStyle = colour;
    g.fillRect(0, h - 6, w, 3);
    g.fillStyle = C.skirt;
    g.fillRect(0, h - 3, w, 3);
    for (const at of doors) {
      // texture from the back (u = 0) to the front (u = 1)
      const x = Math.round(at * PPM) - 5;
      g.fillStyle = colour;
      g.fillRect(x - 1, 3, 12, h - 6);
      g.fillStyle = car.glassColor;
      g.fillRect(x, 4, 4, h - 9);
      g.fillRect(x + 6, 4, 4, h - 9);
      g.fillStyle = C.glassHi;
      g.fillRect(x + 1, 6, 1, 4);
      g.fillRect(x + 7, 6, 1, 4);
    }
  });
  if (mirrored) {
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = -1;
  }
  return t;
}

/**
 * Cab face: destination sign with the line letter, wide windscreen, the line colour, the lights; `glow`
 * paints only what shines at night.
 * @param {Settings['tramCar']} car @param {{id: string, color: string}} line @param {boolean} back tail lights
 * @param {boolean} glow
 */
function face(car, line, back, glow) {
  const PPM = car.texturePixelsPerMetre;
  return tex(Math.round(car.bodyWidth * PPM) * 2, Math.round(car.bodyHeight * PPM) * 2, (g, w, h) => {
    g.fillStyle = glow ? '#000' : car.bodyColor;
    g.fillRect(0, 0, w, h);
    if (!glow) {
      g.fillStyle = '#111';
      g.fillRect(4, 3, w - 8, 7);
      g.fillStyle = car.glassColor;
      g.fillRect(2, 11, w - 4, 24);
      g.fillStyle = C.glassHi;
      for (let i = 0; i < 9; i++) g.fillRect(6 + i, 13 + i * 2, 2, 2);
      g.fillStyle = line.color;
      g.fillRect(0, 37, w, 6);
      g.fillStyle = C.skirt;
      g.fillRect(0, h - 4, w, 4);
    }
    // line letter in its colour, then the text of the sign
    digits(g, line.id, 7, 4, line.color);
    g.fillStyle = C.amber;
    g.fillRect(14, 6, w - 22, 1);
    g.fillRect(14, 8, w - 28, 1);
    g.fillStyle = back ? C.red : C.light;
    g.fillRect(3, 45, 5, 3);
    g.fillRect(w - 8, 45, 5, 3);
  });
}

/**
 * Roof of a module: equipment boxes (air conditioning, traction converters).
 * @param {Settings['tramCar']} car @param {number} length
 */
function roof(car, length) {
  const PPM = car.texturePixelsPerMetre;
  return tex(Math.round(length * PPM), Math.round(car.bodyWidth * PPM), (g, w, h) => {
    g.fillStyle = C.roof;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.equipment;
    g.fillRect(Math.round(w * 0.2), 3, Math.round(w * 0.6), h - 6);
  });
}

/** End face of a module opening on the bellows: not drawn, the view runs on into the next module (#234). */
const OPEN_END = new THREE.MeshBasicMaterial({ visible: false });

/**
 * One module: its body box (tilted with the ground by `body`), its bogie and, but for the first, the
 * bellows in front of it. An `open` module (the tram of the player, seen from inside) has no end face
 * towards the bellows but a frame round it, and hollow bellows: it looks the same from outside.
 * @param {Settings['tramCar']} car @param {{id: string, color: string}} line @param {number} length
 * @param {import('./tramBody.js').ModuleKind} kind @param {boolean} open
 */
function module(car, line, length, kind, open) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const doors = doorsOf(length, kind, car.frontDoorSetback);
  const plain = new THREE.MeshLambertMaterial({ color: car.bodyColor });
  /** @param {boolean} back */
  const cab = (back) => {
    const material = new THREE.MeshLambertMaterial({
      map: face(car, line, back, false),
      emissiveMap: face(car, line, back, true),
      emissive: '#ffffff',
      emissiveIntensity: 0,
    });
    glowAtNight(material);
    return material;
  };
  const joint = open ? OPEN_END : plain;
  const mats = [
    kind === 'front' ? cab(false) : joint,
    kind === 'back' ? cab(true) : joint,
    new THREE.MeshLambertMaterial({ map: roof(car, length) }),
    new THREE.MeshLambertMaterial({ color: '#222' }),
    new THREE.MeshLambertMaterial({ map: side(car, length, doors, line.color, false) }),
    new THREE.MeshLambertMaterial({ map: side(car, length, doors, line.color, true) }),
  ];
  const height = car.bodyHeight - 0.3;
  const box = new THREE.Mesh(new THREE.BoxGeometry(length, height, car.bodyWidth), mats);
  box.position.set(length / 2, 0.3 + height / 2, 0);
  box.castShadow = true;
  body.add(box);
  const dark = new THREE.MeshLambertMaterial({ color: '#16181c' });
  const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, car.bodyWidth - 0.5), dark);
  bogie.position.set(length / 2, 0.18, 0);
  group.add(bogie);
  const bellowsMaterial = new THREE.MeshLambertMaterial({ color: car.bellowsColor });
  if (open) {
    const frames = endFrames(car, length, kind);
    if (frames.length) body.add(new THREE.Mesh(boxes(...frames.map((b) => boxOf(b.from, b.to))), plain));
    if (kind !== 'front')
      body.add(
        new THREE.Mesh(boxes(...bellowsShell(car, length).map((b) => boxOf(b.from, b.to))), bellowsMaterial),
      );
  } else if (kind !== 'front') {
    const bellows = new THREE.Mesh(
      new THREE.BoxGeometry(car.jointGap + 0.1, height - 0.3, car.bodyWidth - 0.2),
      bellowsMaterial,
    );
    bellows.position.set(length + car.jointGap / 2, 0.3 + height / 2, 0);
    body.add(bellows);
  }
  return { group, body };
}

/**
 * Single-arm pantograph on the roof, its head under the contact wire, in the middle of the group.
 * @param {number} roofHeight @param {number} wireHeight usual height of the wire above the rails
 */
function pantograph(roofHeight, wireHeight) {
  const group = new THREE.Group();
  const steel = new THREE.MeshLambertMaterial({ color: '#2b2d30' });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.2), steel);
  base.position.y = roofHeight + 0.06;
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.06), steel),
    upper = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.06), steel);
  const collector = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 1.6), steel);
  group.add(base, lower, upper, collector);
  /** @param {THREE.Mesh} bar @param {number[]} a @param {number[]} b */
  const stretch = (bar, a, b) => {
    bar.scale.x = Math.hypot(b[0] - a[0], b[1] - a[1]);
    bar.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    bar.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  /** Fold or raise it to a wire at this height above the rails. @param {number} height */
  const reach = (height) => {
    const rise = height - roofHeight - 0.05;
    const knee = [-0.9, roofHeight + rise * 0.55];
    const head = [0, roofHeight + rise];
    stretch(lower, [0.5, roofHeight + 0.12], knee);
    stretch(upper, knee, head);
    collector.position.set(head[0], head[1], 0);
  };
  reach(wireHeight);
  return { group, reach };
}

/**
 * Raise a pantograph to the wire over its module.
 * @param {ReturnType<typeof pantograph>} panto @param {import('./tram.js').ModulePose} pose of the module
 * @param {number} length of the module (m) @param {WireHeight} wireAt
 */
function followWire(panto, pose, length, wireAt) {
  const along = length / 2;
  panto.reach(wireAt(pose.x + Math.cos(pose.h) * along, pose.y + Math.sin(pose.h) * along));
}

/**
 * Face of a cab screen: the speed in big digits and a speed bar, or the line and the doors.
 * @param {CanvasRenderingContext2D} g @param {number} speed km/h @param {number} maxSpeed km/h
 * @param {boolean} doorsOpen @param {string} lineId @param {string} colour
 */
function drawScreens(g, speed, maxSpeed, doorsOpen, lineId, colour) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#05080c';
  g.fillRect(0, 0, 96, 24);
  // left screen: speed
  g.setTransform(3, 0, 0, 3, 4, 3);
  digits(g, String(Math.round(speed)).padStart(2, ' '), 0, 0, '#7df0ff');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1d2a33';
  g.fillRect(3, 20, 40, 2);
  g.fillStyle = speed > maxSpeed * 0.9 ? '#ff5040' : '#3fe08a';
  g.fillRect(3, 20, Math.round((40 * Math.min(speed, maxSpeed)) / maxSpeed), 2);
  // right screen: the line and the doors
  g.fillStyle = colour;
  g.fillRect(52, 3, 12, 9);
  digits(g, lineId, 56, 5, '#ffffff');
  g.fillStyle = doorsOpen ? '#ffb020' : '#3fe08a';
  for (const x of [68, 76, 84]) g.fillRect(x, 5, 6, 5);
  g.fillStyle = '#7df0ff';
  g.fillRect(52, 16, 40, 1);
  g.fillRect(52, 19, 28, 1);
}

/** Colours of the parts of a passenger room, but the seats (line colour) and the bellows (settings). */
export const ROOM_COLOURS = {
  floor: '#4b4f57',
  ceiling: '#eef0f2',
  wall: '#d9dbe0',
  pillar: '#3a3f48',
  cabFloor: '#3c4048',
  seatBack: '#2a2e38',
  pole: '#f2c230',
};

/**
 * The passenger room of a module in merged boxes (#234): one mesh per part, a few draw calls per module.
 * @param {import('./tramBody.js').RoomBox[]} list @param {(part: import('./tramBody.js').Part) => THREE.Material} material
 */
export function roomMeshes(list, material) {
  const group = new THREE.Group();
  /** @type {Map<import('./tramBody.js').Part, number[][]>} */
  const parts = new Map();
  for (const { part, from, to } of list) parts.set(part, [...(parts.get(part) ?? []), boxOf(from, to)]);
  for (const [part, shapes] of parts) group.add(new THREE.Mesh(boxes(...shapes), material(part)));
  return group;
}

/**
 * The inside of the tram: the cab of a modern tram in the front module and the passenger room of every
 * module, each room a child of the interior group so that the interior stays one object to show or hide.
 * @param {TramBus} geometry @param {Settings} S @param {{id: string, color: string}} line
 */
function makeInterior(geometry, S, line) {
  const view = S.camera.tramCabin,
    maxSpeed = S.tramDrive.maxSpeed;
  const group = new THREE.Group();
  /** @type {Map<string, THREE.MeshLambertMaterial>} */
  const mats = new Map();
  /** @param {string} colour */
  const mat = (colour) => {
    if (!mats.has(colour)) mats.set(colour, new THREE.MeshLambertMaterial({ color: colour }));
    return /** @type {THREE.MeshLambertMaterial} */ (mats.get(colour));
  };
  /** @param {import('./tramBody.js').Part} part */
  const partMaterial = (part) =>
    mat(part === 'seat' ? line.color : part === 'bellows' ? S.tramCar.bellowsColor : ROOM_COLOURS[part]);
  const lengths = geometry.tram.modules;
  const kinds = moduleKinds(lengths.length);
  const rooms = lengths.map((length, k) => passengerRoom(length, kinds[k], S.tramCar));
  const roomGroups = rooms.map((room) => roomMeshes(room.boxes, partMaterial));
  roomGroups.forEach((room, k) => {
    // the rooms behind the front one are placed at their module by `placeRooms`
    room.matrixAutoUpdate = k === 0;
    group.add(room);
  });
  /** @param {number[]} a @param {number[]} b @param {string} colour */
  const box = (a, b, colour) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])),
      mat(colour),
    );
    mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    group.add(mesh);
    return mesh;
  };
  const front = geometry.bodyLength - 0.05,
    half = geometry.bodyWidth / 2 - 0.06;
  const { cabFloor: CAB_FLOOR, header: HEADER } = ROOM,
    DESK = 1.25;
  const eye = eyePosition(view, geometry);
  const desk = '#2a2d33',
    panel = '#17181c';
  // the wrap-around desk under the windscreen, the full width of the cab
  box([front - 0.9, CAB_FLOOR, -half], [front - 0.02, DESK, half], desk);
  // side consoles reaching back on each side of the seat, under the driver's hands
  for (const s of [-1, 1]) box([eye.x + 0.2, CAB_FLOOR, s * 0.42], [front - 0.9, DESK - 0.1, s * 0.85], desk);
  // the two screens in a binnacle in front of the driver
  const binnacle = box([front - 0.93, DESK, -0.5], [front - 0.7, DESK + 0.24, 0.5], panel);
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 24;
  const screenTexture = new THREE.CanvasTexture(canvas);
  screenTexture.magFilter = THREE.NearestFilter;
  screenTexture.minFilter = THREE.NearestFilter;
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.2).rotateY(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: screenTexture }),
  );
  screen.position.set(front - 0.94, DESK + 0.12, 0);
  binnacle.parent?.add(screen);
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  // the manipulator on the left desk: forward to drive, back to brake
  box([eye.x + 0.35, DESK - 0.1, -0.75], [eye.x + 0.67, DESK - 0.05, -0.45], panel);
  const lever = new THREE.Group();
  lever.position.set(eye.x + 0.51, DESK - 0.05, -0.6);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.2, 6), mat('#202226'));
  stick.position.y = 0.1;
  const knob = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.12), mat('#c0262e'));
  knob.position.y = 0.21;
  lever.add(stick, knob);
  group.add(lever);
  // buttons on the right desk: doors left and right, gong, pantograph, emergency stop
  box([eye.x + 0.3, DESK - 0.1, 0.45], [eye.x + 0.68, DESK - 0.06, 0.82], panel);
  ['#3fbf5a', '#3fbf5a', '#e8c03a', '#3a8ee8', '#e8e8e8', '#d04a3a'].forEach((colour, k) => {
    const button = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.025, 0.05),
      new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3 }),
    );
    button.position.set(eye.x + 0.38 + (k % 3) * 0.11, DESK - 0.05, 0.53 + Math.floor(k / 3) * 0.16);
    group.add(button);
  });
  // driver's seat in the middle of the cab, its back and armrests
  box([eye.x - 0.35, CAB_FLOOR, -0.28], [eye.x + 0.15, CAB_FLOOR + 0.5, 0.28], '#2f3a4a');
  box([eye.x - 0.45, CAB_FLOOR + 0.5, -0.28], [eye.x - 0.35, CAB_FLOOR + 1.25, 0.28], '#2f3a4a');
  for (const s of [-1, 1])
    box([eye.x - 0.3, CAB_FLOOR + 0.62, s * 0.32], [eye.x + 0.1, CAB_FLOOR + 0.7, s * 0.38], '#2f3a4a');
  // sun blinds at the top of the windscreen
  box([front - 0.12, HEADER - 0.1, -half + 0.1], [front - 0.04, HEADER, half - 0.1], '#2b2e35');
  // the seats of every module, each in the frame of its room, which follows its module through curves (#278)
  group.userData.roomSeats = rooms.map((room) => room.seats);
  group.userData.roomStanding = rooms.map((room) => room.standing);
  group.userData.seatRooms = roomGroups;
  // no steering wheel in a tram: the game turns this empty group
  group.userData.wheel = new THREE.Group();
  group.traverse((object) => object.layers.enable(INTERIOR_LAYER));
  group.visible = false;
  return {
    group,
    lever,
    rooms: roomGroups,
    /** @param {number} speed km/h @param {boolean} doorsOpen */
    screens(speed, doorsOpen) {
      drawScreens(g, speed, maxSpeed, doorsOpen, line.id, line.color);
      screenTexture.needsUpdate = true;
    },
  };
}

/**
 * A module at its pose, on the slope of its track.
 * @param {{group: THREE.Group, body: THREE.Group}} part @param {import('./tram.js').ModulePose} pose
 */
function placeModule(part, pose) {
  part.group.position.set(pose.x, pose.z, -pose.y);
  part.group.rotation.set(0, pose.h, 0);
  part.body.rotation.set(0, 0, pose.pitch);
}

/**
 * The passenger room of each module behind the front one at its module, in the frame of the interior
 * group (the front body), so that the whole interior is shown and hidden as one object (#234).
 * @param {{group: THREE.Group, body: THREE.Group}} first the front module
 * @param {{group: THREE.Group, body: THREE.Group}[]} others the modules behind it
 * @param {THREE.Group[]} rooms their rooms
 */
function placeRooms(first, others, rooms) {
  first.group.updateMatrixWorld(true);
  const toFront = new THREE.Matrix4().copy(first.body.matrixWorld).invert();
  others.forEach((part, k) => {
    part.group.updateMatrixWorld(true);
    rooms[k].matrix.multiplyMatrices(toFront, part.body.matrixWorld);
    rooms[k].matrixWorldNeedsUpdate = true;
  });
}

/**
 * The two headlamps that `face` paints on the cab of the front module (rows 45 to 48, 3 to 8 pixels from
 * each side), in the frame of its body.
 * @param {Settings['tramCar']} car @param {number} length of the front module (m)
 */
export function tramHeadlampGeometry(car, length) {
  const PPM = car.texturePixelsPerMetre;
  const columns = Math.round(car.bodyWidth * PPM) * 2,
    rows = Math.round(car.bodyHeight * PPM) * 2;
  const face = { width: car.bodyWidth, height: car.bodyHeight - 0.3, bottom: 0.3, columns, rows };
  const lamps = faceLampGeometry(
    face,
    [
      [3, 8, 45, 48],
      [columns - 8, columns - 3, 45, 48],
    ],
    1,
  );
  return lamps.translate(length, 0, 0);
}

/**
 * Where the driver shows on the windows that `face` and `side` paint (ADR 0026), in the frame of the front
 * module: just outside the glass, in the middle of the cab.
 * @param {Settings['tramCar']} car @param {number} length length of the front module (m)
 * @returns {import('./driverWindow.js').DriverWindows}
 */
export function tramDriverWindows(car, length) {
  const rows = Math.round(car.bodyHeight * car.texturePixelsPerMetre);
  /** @param {number} row of the side texture */
  const y = (row) => 0.3 + (car.bodyHeight - 0.3) * (1 - row / rows);
  return {
    front: [length + 0.02, y(35 / 2), 0],
    left: [length - 1.8, y(17), -car.bodyWidth / 2 - 0.02],
  };
}

/** @type {THREE.SpriteMaterial | null} glow of a flashing headlight, shared by every tram and bus */
let haloMaterial = null;

/**
 * The glow of one headlight while a tram or a bus greets the player: a soft disc, added to the light behind it.
 * @param {Settings['tramGreeting']} p
 */
export function headlightHalo(p) {
  if (!haloMaterial) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const glow = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 32, 32);
    haloMaterial = new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c),
      color: p.haloColor,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
  }
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.setScalar(p.haloSize);
  halo.visible = false;
  return halo;
}

/**
 * The two headlight glows in front of the cab of a module, where `face` paints the lamps (rows 45 to 48,
 * 3 to 8 pixels from each side).
 * @param {Settings} S @param {number} length of the module (m)
 */
function headlightHalos(S, length) {
  const car = S.tramCar;
  // the face texture of `face`, laid on the front of the body box from 0.3 m up
  const columns = Math.round(car.bodyWidth * car.texturePixelsPerMetre) * 2,
    rows = Math.round(car.bodyHeight * car.texturePixelsPerMetre) * 2;
  const up = 0.3 + (car.bodyHeight - 0.3) * (1 - 46.5 / rows);
  const across = car.bodyWidth / 2 - (5.5 / columns) * car.bodyWidth;
  return [-across, across].map((z) => {
    const halo = headlightHalo(S.tramGreeting);
    halo.position.set(length + 0.15, up, z);
    return halo;
  });
}

/**
 * A tram of the other services (#140): the modules and the pantograph, without the cab inside.
 * @param {TramBus} geometry @param {Settings} S @param {{id: string, color: string}} line
 * @param {boolean} [open] open ends and hollow bellows, for the tram a pedestrian looks out of (#205)
 * @param {WireHeight} [wireAt]
 */
export function makeOtherTram(geometry, S, line, open = false, wireAt = () => S.trams.wireHeight) {
  const lengths = geometry.tram.modules;
  const kinds = moduleKinds(lengths.length);
  // seen from outside only: closed modules and solid bellows, unless `open`
  const parts = lengths.map((length, k) => module(S.tramCar, line, length, kinds[k], open));
  const middle = Math.floor(parts.length / 2);
  const panto = pantograph(S.tramCar.bodyHeight, S.trams.wireHeight);
  panto.group.position.x = lengths[middle] / 2;
  parts[middle].body.add(panto.group);
  const halos = headlightHalos(S, lengths[0]);
  for (const halo of halos) parts[0].body.add(halo);
  const group = new THREE.Group();
  for (const part of parts) group.add(part.group);
  return {
    group,
    /**
     * Every module at its pose. @param {readonly import('./tram.js').ModulePose[]} poses
     */
    place(poses) {
      parts.forEach((part, k) => placeModule(part, poses[k]));
      followWire(panto, poses[middle], lengths[middle], wireAt);
    },
    /** The headlights flashing (1) or not (0) as the tram greets the player. @param {number} level */
    flash(level) {
      for (const halo of halos) halo.visible = level > 0;
    },
  };
}

/**
 * The tram of the player: the front module is `group` (placed like a bus), the others follow on the track.
 * @param {TramBus} geometry @param {Settings} S @param {{id: string, color: string}} line
 * @param {WireHeight} [wireAt]
 */
export function makeTram(geometry, S, line, wireAt = () => S.trams.wireHeight) {
  const car = S.tramCar;
  const lengths = geometry.tram.modules;
  const kinds = moduleKinds(lengths.length);
  const parts = lengths.map((length, k) => module(car, line, length, kinds[k], true));
  const [first] = parts;
  const others = parts.slice(1);
  const middle = Math.floor(parts.length / 2);
  const panto = pantograph(car.bodyHeight, S.trams.wireHeight);
  panto.group.position.x = lengths[middle] / 2;
  parts[middle].body.add(panto.group);
  const cabin = makeInterior(geometry, S, line);
  first.body.add(cabin.group);
  const brakes = new THREE.Mesh(
    boxes([0.05, 0.12, 0.3, -0.03, 0.75, -0.85], [0.05, 0.12, 0.3, -0.03, 0.75, 0.85]),
    brakeMaterial(S.lights),
  );
  brakes.visible = false;
  parts[parts.length - 1].body.add(brakes);
  const amber = indicatorMaterial(S.indicators);
  /** @type {Record<'left' | 'right', THREE.Mesh[]>} */
  const signals = { left: [], right: [] };
  for (const s of /** @type {const} */ (['left', 'right'])) {
    const frontLamp = new THREE.Mesh(indicatorGeometry(geometry, s, 'front'), amber);
    const backLamp = new THREE.Mesh(indicatorGeometry(geometry, s, 'rear'), amber);
    first.body.add(frontLamp);
    parts[parts.length - 1].body.add(backLamp);
    for (const m of [frontLamp, backLamp]) m.visible = false;
    signals[s].push(frontLamp, backLamp);
  }
  let shown = '';
  return {
    group: first.group,
    body: first.body,
    interior: cabin.group,
    /** @type {THREE.Mesh[]} */
    wheels: [],
    trailer: null,
    /** the modules behind the front one, to add to the scene */
    others: others.map((p) => p.group),
    /** @param {boolean} on */
    setBrake(on) {
      brakes.visible = on;
    },
    /** @param {boolean} left @param {boolean} right */
    setIndicators(left, right) {
      for (const m of signals.left) m.visible = left;
      for (const m of signals.right) m.visible = right;
    },
    /**
     * The modules behind the front one at their poses, tilted with the ground.
     * @param {import('./tram.js').ModulePose[]} poses
     */
    placeModules(poses) {
      others.forEach((part, k) => placeModule(part, poses[k + 1]));
      placeRooms(first, others, cabin.rooms.slice(1));
      followWire(panto, poses[middle], lengths[middle], wireAt);
    },
    /**
     * The cab: the manipulator at its position, from traction (1) through neutral (0) to brake (-1); it moves
     * and springs back by itself (`src/common/lever.js`). And the screens.
     * @param {number} lever @param {number} speed km/h @param {boolean} doorsOpen
     */
    setCab(lever, speed, doorsOpen) {
      // forward (towards -z rotation) to drive, back to brake
      cabin.lever.rotation.z = -lever * 0.5;
      // the screens are drawn again only when what they show changes
      const key = Math.round(speed) + (doorsOpen ? 'o' : 'c');
      if (key !== shown) cabin.screens(speed, doorsOpen);
      shown = key;
    },
  };
}
