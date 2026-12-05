// @ts-check
/**
 * The tram the player drives (#139), in pixel-art textured boxes like the bus: five modules joined by
 * bellows, a cab at each end, double doors on both sides, a pantograph on the middle module, and the cab of
 * a modern low-floor tram inside the front module: wide windscreen, the driver seated in the middle behind
 * a wrap-around desk with two screens, the combined traction and brake lever (manipulator) on the left, the
 * door, gong and pantograph buttons on the right.
 * Module frame: +X forward, +Y up, +Z right, origin at the back of the module on the rails.
 */
import * as THREE from 'three';
import { digits } from './sprites.js';
import { INTERIOR_LAYER } from './interior.js';
import { eyePosition } from './views.js';
import { brakeMaterial, glowAtNight, indicatorGeometry, indicatorMaterial } from './bus3d.js';
import { boxes } from './instances.js';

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
 * Door positions of a module (m from its back): one double door behind the cab of an end module, one in
 * the middle of a middle module.
 * @param {number} length @param {'front' | 'middle' | 'back'} kind @param {number} setback first door
 */
function doorsOf(length, kind, setback) {
  if (kind === 'front') return [length - setback];
  if (kind === 'back') return [setback];
  return [length / 2];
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

/**
 * One module: its body box (tilted with the ground by `body`), its bogie and, but for the first, the
 * bellows in front of it.
 * @param {Settings['tramCar']} car @param {{id: string, color: string}} line @param {number} length
 * @param {'front' | 'middle' | 'back'} kind @param {boolean} bellows
 */
function module(car, line, length, kind, bellows) {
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
  const mats = [
    kind === 'front' ? cab(false) : plain,
    kind === 'back' ? cab(true) : plain,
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
  if (bellows) {
    const joint = new THREE.Mesh(
      new THREE.BoxGeometry(car.jointGap + 0.1, height - 0.3, car.bodyWidth - 0.2),
      new THREE.MeshLambertMaterial({ color: car.bellowsColor }),
    );
    joint.position.set(length + car.jointGap / 2, 0.3 + height / 2, 0);
    body.add(joint);
  }
  return { group, body };
}

/**
 * Single-arm pantograph on the roof, its head under the contact wire.
 * @param {number} roofHeight @param {number} wireHeight
 */
function pantograph(roofHeight, wireHeight) {
  const group = new THREE.Group();
  const steel = new THREE.MeshLambertMaterial({ color: '#2b2d30' });
  const rise = wireHeight - roofHeight - 0.05;
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.2), steel);
  base.position.y = roofHeight + 0.06;
  /** @param {number[]} a @param {number[]} b */
  const bar = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.06, 0.06), steel);
    mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    mesh.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return mesh;
  };
  const knee = [-0.9, roofHeight + rise * 0.55];
  const head = [0.1, roofHeight + rise];
  const collector = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 1.6), steel);
  collector.position.set(head[0], head[1], 0);
  group.add(base, bar([0.5, roofHeight + 0.12], knee), bar(knee, head), collector);
  return group;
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

/**
 * The cab of a modern tram and the front of the passenger room, in the front module.
 * @param {TramBus} geometry @param {Settings['camera']['tramCabin']} view
 * @param {{id: string, color: string}} line @param {number} maxSpeed km/h
 */
function makeInterior(geometry, view, line, maxSpeed) {
  const group = new THREE.Group();
  /** @type {Map<string, THREE.MeshLambertMaterial>} */
  const mats = new Map();
  /** @param {string} colour */
  const mat = (colour) => {
    if (!mats.has(colour)) mats.set(colour, new THREE.MeshLambertMaterial({ color: colour }));
    return /** @type {THREE.MeshLambertMaterial} */ (mats.get(colour));
  };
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
    rear = 0.05,
    half = geometry.bodyWidth / 2 - 0.06;
  const FLOOR = 0.35,
    SILL = 0.95,
    HEADER = 2.6,
    CEILING = 3.0,
    CAB_FLOOR = 0.75,
    DESK = 1.25;
  const eye = eyePosition(view, geometry);
  const wall = '#d9dbe0',
    pillar = '#3a3f48',
    desk = '#2a2d33',
    panel = '#17181c';
  box([rear, FLOOR - 0.04, -half], [front, FLOOR, half], '#4b4f57');
  box([rear, CEILING, -half], [front, CEILING + 0.04, half], '#eef0f2');
  for (const s of [-1, 1]) {
    box([rear, FLOOR, s * half - 0.03], [front, SILL, s * half + 0.03], wall);
    box([rear, HEADER, s * half - 0.03], [front, CEILING, s * half + 0.03], wall);
    for (let x = rear; x <= front - 2.4; x += 1.5)
      box([x, SILL, s * half - 0.05], [x + 0.1, HEADER, s * half + 0.05], pillar);
    // thin corner pillars: the windscreen wraps round the cab
    box([front - 0.1, SILL, s * (half - 0.06)], [front, HEADER, s * half], pillar);
  }
  box([front - 0.06, HEADER, -half], [front, CEILING, half], pillar);
  // raised cab floor and the wrap-around desk under the windscreen, the full width of the cab
  box([front - 2.0, FLOOR, -half], [front, CAB_FLOOR, half], '#3c4048');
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
  // cab partition with its door, behind the driver
  const back = front - 2.0;
  box([back - 0.05, FLOOR, -half], [back, CEILING, -0.45], pillar);
  box([back - 0.05, FLOOR, 0.45], [back, CEILING, half], pillar);
  box([back - 0.05, 2.1, -0.45], [back, CEILING, 0.45], pillar);
  // passenger seats facing forward on both sides, behind the cab
  /** @type {number[][]} */
  const seats = [];
  for (let x = rear + 0.5; x < back - 1.2; x += 0.95)
    for (const s of [-1, 1]) {
      const z0 = s * 0.35,
        z1 = s * (half - 0.05);
      box([x, FLOOR, z0], [x + 0.45, 0.8, z1], line.color);
      box([x, 0.8, z0], [x + 0.08, 1.4, z1], '#2a2e38');
      for (const share of [0.25, 0.75]) seats.push([x + 0.25, FLOOR + 0.15, z0 + (z1 - z0) * share]);
    }
  group.userData.seats = seats;
  // no steering wheel in a tram: the game turns this empty group
  group.userData.wheel = new THREE.Group();
  group.traverse((object) => object.layers.enable(INTERIOR_LAYER));
  group.visible = false;
  return {
    group,
    lever,
    /** @param {number} speed km/h @param {boolean} doorsOpen */
    screens(speed, doorsOpen) {
      drawScreens(g, speed, maxSpeed, doorsOpen, line.id, line.color);
      screenTexture.needsUpdate = true;
    },
  };
}

/**
 * A module at its pose, tilted with the ground.
 * @param {{group: THREE.Group, body: THREE.Group}} part @param {import('./tram.js').ModulePose} pose
 * @param {number} length @param {(x: number, y: number) => number} surface
 */
function placeModule(part, pose, length, surface) {
  const z = surface(pose.x, pose.y);
  const fx = pose.x + Math.cos(pose.h) * length,
    fy = pose.y + Math.sin(pose.h) * length;
  part.group.position.set(pose.x, z, -pose.y);
  part.group.rotation.set(0, pose.h, 0);
  part.body.rotation.set(0, 0, Math.atan2(surface(fx, fy) - z, length));
}

/**
 * A tram of the other services (#140): the modules and the pantograph, without the cab inside.
 * @param {TramBus} geometry @param {Settings} S @param {{id: string, color: string}} line
 */
export function makeOtherTram(geometry, S, line) {
  const lengths = geometry.tram.modules;
  const parts = lengths.map((length, k) =>
    module(S.tramCar, line, length, k === 0 ? 'front' : k === lengths.length - 1 ? 'back' : 'middle', k > 0),
  );
  const middle = Math.floor(parts.length / 2);
  const panto = pantograph(S.tramCar.bodyHeight, S.trams.wireHeight);
  panto.position.x = lengths[middle] / 2;
  parts[middle].body.add(panto);
  const group = new THREE.Group();
  for (const part of parts) group.add(part.group);
  return {
    group,
    /**
     * Every module at its pose. @param {import('./tram.js').ModulePose[]} poses
     * @param {(x: number, y: number) => number} surface
     */
    place(poses, surface) {
      parts.forEach((part, k) => placeModule(part, poses[k], lengths[k], surface));
    },
  };
}

/**
 * The tram of the player: the front module is `group` (placed like a bus), the others follow on the track.
 * @param {TramBus} geometry @param {Settings} S @param {{id: string, color: string}} line
 */
export function makeTram(geometry, S, line) {
  const car = S.tramCar;
  const lengths = geometry.tram.modules;
  const parts = lengths.map((length, k) =>
    module(car, line, length, k === 0 ? 'front' : k === lengths.length - 1 ? 'back' : 'middle', k > 0),
  );
  const [first] = parts;
  const others = parts.slice(1);
  const middle = parts[Math.floor(parts.length / 2)];
  const panto = pantograph(car.bodyHeight, S.trams.wireHeight);
  panto.position.x = lengths[Math.floor(parts.length / 2)] / 2;
  middle.body.add(panto);
  const cabin = makeInterior(geometry, S.camera.tramCabin, line, S.tramDrive.maxSpeed);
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
  let lever = 0,
    shown = '';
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
     * @param {import('./tram.js').ModulePose[]} poses @param {(x: number, y: number) => number} surface
     */
    placeModules(poses, surface) {
      others.forEach((part, k) => placeModule(part, poses[k + 1], lengths[k + 1], surface));
    },
    /**
     * The cab: the manipulator eases towards traction (1), neutral (0) or brake (-1), and the screens.
     * @param {number} target @param {number} dt @param {number} speed km/h @param {boolean} doorsOpen
     */
    setCab(target, dt, speed, doorsOpen) {
      lever += (target - lever) * Math.min(1, dt * 8);
      // forward (towards -z rotation) to drive, back to brake
      cabin.lever.rotation.z = -lever * 0.5;
      // the screens are drawn again only when what they show changes
      const key = Math.round(speed) + (doorsOpen ? 'o' : 'c');
      if (key !== shown) cabin.screens(speed, doorsOpen);
      shown = key;
    },
  };
}
