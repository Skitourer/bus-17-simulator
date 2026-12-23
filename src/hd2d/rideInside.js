// @ts-check
/**
 * On board with the pedestrian (#205, ADR 0022): the inside of the bus or tram ridden, its other passengers
 * and the walker among them. The walker keeps its place in the frame of the vehicle (ridePlan.js), which
 * carries it along; the drawing here puts the room and the people at the poses of the bodies.
 */
import * as THREE from 'three';
import { BillboardPool } from './instances.js';
import { INTERIOR_LAYER } from './interior.js';
import { peopleAtlas } from './crowd.js';
import { RideCrowd, onBoardAfter } from './rideCrowd.js';
import {
  busPlan,
  entrance,
  framePoint,
  planBlocked,
  planPoint,
  spotsAround,
  steppedOut,
  tramPlan,
} from './ridePlan.js';
import { groundPose } from './traffic.js';
import { modulePoses } from './tram.js';
import { ROOM_COLOURS, makeOtherTram, roomMeshes } from './tram3d.js';
import { Walk } from './walk.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {import('./ridePlan.js').RidePlan} RidePlan */
/** @typedef {import('./ridePlan.js').Frame} Frame */
/** @typedef {{id: string, color: string}} LineLook */
/** @typedef {(x: number, y: number, zRef: number) => number} Surface */

/** The floor of the room is flat: the walker never climbs. */
const FLAT = () => 0;

/**
 * The frames of the bodies of a bus: one, its origin at the back of the bus, as other buses stand on the road.
 * @param {import('./fleet.js').FleetBus} bus @param {Settings['bus']} shape @param {number} zRef
 * @param {Surface} surface @returns {Frame[]}
 */
function busFrames(bus, shape, zRef, surface) {
  const at = { x: bus.x, y: bus.y, h: bus.h, width: shape.bodyWidth };
  const pose = groundPose(at, shape.wheelbase, (x, y) => surface(x, y, zRef));
  const middle = { ...at, ...pose };
  return [{ ...middle, ...framePoint(middle, -shape.bodyLength / 2, 0, 0) }];
}

/**
 * The frames of the modules of a tram, on their rails as other trams are drawn.
 * @param {import('./tram.js').ModulePose[]} poses @param {readonly number[]} lengths @param {number} zRef
 * @param {Surface} surface @returns {Frame[]}
 */
function tramFrames(poses, lengths, zRef, surface) {
  return poses.map((pose, k) => {
    const z = surface(pose.x, pose.y, zRef);
    const front = surface(
      pose.x + Math.cos(pose.h) * lengths[k],
      pose.y + Math.sin(pose.h) * lengths[k],
      zRef,
    );
    return { ...pose, z, pitch: Math.atan2(front - z, lengths[k]), roll: 0 };
  });
}

/** The room of a vehicle, drawn from the boxes of its plan, with its shut doors and its people. */
class Room {
  /** @param {RidePlan} plan @param {Settings} S @param {LineLook} line */
  constructor(plan, S, line) {
    this.plan = plan;
    this.group = new THREE.Group();
    /** @type {THREE.MeshLambertMaterial[]} */
    this.materials = [];
    const colours = { ...ROOM_COLOURS, seat: line.color, bellows: S.tramCar.bellowsColor };
    /** @type {Map<string, THREE.MeshLambertMaterial>} */
    const mats = new Map();
    const material = (/** @type {import('./tramBody.js').Part} */ part) => {
      const known = mats.get(part);
      if (known) return known;
      // lit from inside at night: its own colour as a glow (`light`)
      const made = new THREE.MeshLambertMaterial({ color: colours[part], emissive: colours[part] });
      mats.set(part, made);
      return made;
    };
    /** @type {{side: number, meshes: THREE.Group}[]} the shut leaves of each door */
    this.leaves = [];
    this.bodies = plan.bodies.map((body) => {
      const group = roomMeshes(body.boxes, material);
      const own = plan.doors.filter(({ u }) => u >= body.offset && u <= body.offset + body.length);
      for (const door of own)
        for (const side of door.sides) {
          const meshes = roomMeshes(leafBoxes(plan, door, side, body.offset, S), material);
          group.add(meshes);
          this.leaves.push({ side, meshes });
        }
      group.rotation.order = 'YXZ';
      this.group.add(group);
      return group;
    });
    this.materials = [...mats.values()];
    const { looks } = S.passengers;
    // everyone at a place, and as many again on their way out
    this.people = new BillboardPool(peopleAtlas(looks), looks, 2 * plan.places.length + 1);
    this.light = new THREE.Color(1, 1, 1);
    /** @type {THREE.ShaderMaterial} */ (this.people.mesh.material).uniforms.light = { value: this.light };
    this.group.add(this.people.mesh);
    this.group.traverse((object) => object.layers.set(INTERIOR_LAYER));
    this.group.visible = false;
  }

  /** @param {readonly Frame[]} frames @param {number} openSide side of the open doors, 0 none */
  place(frames, openSide) {
    this.bodies.forEach((body, k) => {
      const f = frames[k];
      body.position.set(f.x, f.z, -f.y);
      body.rotation.set(f.roll, f.h, f.pitch, 'YXZ');
    });
    for (const { side, meshes } of this.leaves) meshes.visible = side !== openSide;
  }

  /**
   * The passengers and the driver.
   * @param {RideCrowd} crowd @param {readonly Frame[]} frames @param {Settings} S
   */
  drawPeople(crowd, frames, S) {
    const height = S.passengers.height;
    let count = 0;
    /** @param {import('./ridePlan.js').Spot} at @param {number} y @param {boolean} seated @param {number} look */
    const draw = (at, y, seated, look) => {
      // a seated person is a whole one, its legs down in the seat
      const p = planPoint(this.plan, frames, at, y - (seated ? S.ride.inside.seatedDrop : 0));
      this.people.set(count++, p.x, p.y, p.z, height / 2, height, look);
    };
    const { driver, floor } = this.plan;
    draw(driver, driver.y, true, S.ride.inside.driverLook % S.passengers.looks);
    for (const rider of crowd.visible()) draw(rider, floor, crowd.seated(rider), rider.look);
    this.people.show(count);
  }

  /**
   * The lamps of the room at night.
   * @param {number} night 0 by day to 1 @param {number} glow light of the lamps, 0 to 1
   * @param {readonly number[]} outside light on the people outside, sRGB 0 to 1
   */
  setNight(night, glow, outside) {
    for (const material of this.materials) material.emissiveIntensity = night * glow;
    const [r, g, b] = outside.map((c) => Math.max(c, night * glow));
    this.light.setRGB(r, g, b, THREE.SRGBColorSpace);
  }
}

/**
 * The two shut leaves of a door: a low panel and thin frames round their glass.
 * @param {RidePlan} plan @param {import('./ridePlan.js').Door} door @param {number} side
 * @param {number} offset of the body along the plan (m) @param {Settings} S
 * @returns {import('./tramBody.js').RoomBox[]}
 */
function leafBoxes(plan, door, side, offset, S) {
  const { leafPanel, leafTop, leafFrame } = S.ride.inside;
  const u = door.u - offset;
  const z0 = side * plan.half - 0.03,
    z1 = side * plan.half + 0.03;
  const box = (
    /** @type {number} */ a,
    /** @type {number} */ b,
    /** @type {number} */ low,
    /** @type {number} */ high,
  ) => ({
    part: /** @type {const} */ ('pillar'),
    from: [u + a, plan.floor + low, z0],
    to: [u + b, plan.floor + high, z1],
  });
  return [
    box(-door.half, door.half, 0, leafPanel),
    box(-door.half, door.half, leafTop - leafFrame, leafTop),
    ...[-door.half, -leafFrame / 2, door.half - leafFrame].map((a) =>
      box(a, a + leafFrame, leafPanel, leafTop),
    ),
  ];
}

export class RideInside {
  /**
   * @param {Settings} S @param {THREE.Scene} scene @param {import('./tram3d.js').TramBus} tram
   * @param {Surface} surface drawn surface nearest to an altitude
   * @param {Surface} railSurface the same under a tram, which stays on its track
   */
  constructor(S, scene, tram, surface, railSurface) {
    this.S = S;
    this.scene = scene;
    this.tram = tram;
    this.surface = surface;
    this.railSurface = railSurface;
    this.p = S.ride.inside;
    this.plans = { bus: busPlan(S.bus), tram: tramPlan(S.tramCar, tram.tram) };
    /** rooms and open trams made so far, by kind and line @type {Map<string, {room: Room, outside: ReturnType<typeof makeOtherTram> | null}>} */
    this.models = new Map();
    /** the walker in the frame of the vehicle: x along the plan, y to the left */
    this.walk = new Walk({ ...S.walk, radius: this.p.radius });
    /** @type {{kind: 'bus' | 'tram', plan: RidePlan, crowd: RideCrowd, service: import('./stops.js').ServicePlan, model: {room: Room, outside: ReturnType<typeof makeOtherTram> | null}} | null} */
    this.ride = null;
    /** @type {Frame[]} */
    this.frames = [];
    /** altitude the bodies are placed from: the deck of a bridge or the road under it (m) */
    this.zRef = 0;
    /** side of the doors open now: 1 right, -1 left, 0 none */
    this.openSide = 0;
    /** the stop whose exchange is done */
    this.stop = -1;
  }

  /** The walker on the plan. */
  get spot() {
    return { u: this.walk.x, r: -this.walk.y };
  }

  /**
   * The player gets on: inside the door taken, facing the room, the other passengers in place.
   * @param {{kind: 'bus' | 'tram', line: LineLook, vehicle: import('./fleet.js').FleetBus, track:
   * import('../world/track.js').Track, service: import('./stops.js').ServicePlan, seed: number, stop: number,
   * side: number, door: {x: number, y: number}}} on
   */
  enter(on) {
    const plan = this.plans[on.kind];
    const crowd = new RideCrowd(
      plan,
      this.p,
      {
        looks: this.S.passengers.looks,
        walkSpeed: this.S.passengers.walkSpeed,
        interval: this.S.passengers.interval,
      },
      on.seed,
    );
    this.ride = {
      kind: on.kind,
      plan,
      crowd,
      service: on.service,
      model: this.modelOf(on.kind, on.line, plan),
    };
    this.zRef = on.vehicle.z;
    this.follow(on.vehicle, on.track);
    const at = entrance(plan, this.frames, on.door, on.side, this.p);
    // facing across the aisle, towards the longer part of the room
    this.walk.place(at.u, -at.r, Math.atan2(on.side, Math.sign(plan.length / 2 - at.u)), 0);
    // the people already on board; those of this stop get on with the player
    crowd.fill(onBoardAfter(on.service, on.stop - 1), this.spot);
    this.stop = on.stop - 1;
  }

  /** Off the vehicle. */
  leave() {
    this.show(false);
    this.ride = null;
  }

  /** @param {'bus' | 'tram'} kind @param {LineLook} line @param {RidePlan} plan */
  modelOf(kind, line, plan) {
    const key = kind + '|' + line.id;
    let model = this.models.get(key);
    if (!model) {
      const room = new Room(plan, this.S, line);
      // a bus is seen through from inside; the ends of a tram's modules are not, so it gets open ones
      const outside = kind === 'tram' ? makeOtherTram(this.tram, this.S, line, true) : null;
      this.scene.add(room.group);
      if (outside) {
        outside.group.visible = false;
        this.scene.add(outside.group);
      }
      model = { room, outside };
      this.models.set(key, model);
    }
    return model;
  }

  /**
   * One step of the walker among the passengers.
   * @param {import('./walk.js').WalkInput} input @param {number} dt
   * @returns {boolean} whether it stepped out through an open door
   */
  step(input, dt) {
    if (!this.ride) return false;
    const { plan, crowd } = this.ride;
    const free = planBlocked(plan, this.openSide, crowd.standing(), this.p);
    const blocked = (/** @type {number} */ x, /** @type {number} */ y) => free(x, -y);
    // in the way of a door that shuts, or just past it: back inside
    if (blocked(this.walk.x, this.walk.y) || steppedOut(plan, this.spot))
      this.walk.replace((x, y) => spotsAround(x, y).filter((q) => Math.abs(q.y) < plan.half), FLAT, blocked);
    this.walk.update(input, dt, FLAT, blocked);
    return steppedOut(plan, this.spot);
  }

  /**
   * The vehicle has moved: the poses of its bodies.
   * @param {import('./fleet.js').FleetBus} vehicle @param {import('../world/track.js').Track} track
   */
  follow(vehicle, track) {
    if (!this.ride) return;
    if (this.ride.kind === 'tram') {
      const { modules } = this.tram.tram;
      this.zRef = vehicle.z;
      const poses = modulePoses(track, vehicle.s, this.tram.tram);
      this.frames = tramFrames(poses, modules, this.zRef, this.railSurface);
    } else {
      // a bus keeps to the road it was on last, as the other buses are drawn (#147)
      this.frames = busFrames(vehicle, this.S.bus, this.zRef, this.surface);
      this.zRef = this.frames[0].z;
    }
  }

  /**
   * The passengers of a step: the exchange when the doors open at a stop, then their walk.
   * @param {number} dt @param {number} stop the vehicle stands at, -1 none @param {number} side of its doors
   */
  passengers(dt, stop, side) {
    if (!this.ride) return;
    const { crowd, service } = this.ride;
    this.openSide = stop >= 0 ? side : 0;
    if (stop > this.stop) {
      const { alight, board } = service.stops[stop] ?? { alight: 0, board: 0 };
      this.stop = stop;
      crowd.exchange(alight, board, side, this.spot);
    }
    crowd.update(dt, this.spot, this.openSide !== 0);
  }

  /** The walker in the world, on the road under it. */
  worldPlace() {
    if (!this.ride) return null;
    const at = planPoint(this.ride.plan, this.frames, this.spot, 0);
    return { ...at, h: at.h + this.walk.h };
  }

  /** The walker in the world, on the floor of the vehicle. */
  floorPlace() {
    if (!this.ride) return null;
    const { plan } = this.ride;
    const at = planPoint(plan, this.frames, this.spot, plan.floor);
    return { ...at, h: at.h + this.walk.h };
  }

  /**
   * Show the inside, or not (seen from behind the vehicle).
   * @param {boolean} inside @param {{night: number, billboard: readonly number[]} | null} [light] of the sky
   */
  show(inside, light = null) {
    if (!this.ride) return null;
    const { room, outside } = this.ride.model;
    if (outside) outside.group.visible = inside;
    room.group.visible = inside;
    if (!inside) return null;
    room.place(this.frames, this.openSide);
    room.drawPeople(this.ride.crowd, this.frames, this.S);
    room.setNight(light?.night ?? 0, this.p.nightLight, light?.billboard ?? [1, 1, 1]);
    outside?.place(this.frames, (x, y) => this.railSurface(x, y, this.zRef));
    return room.group;
  }

  /** The bodies of the vehicle, where no rain falls. */
  dryBodies() {
    if (!this.ride) return [];
    const { bodies } = this.ride.plan;
    return this.frames.map((f, k) => ({ x: f.x, y: f.y, h: f.h, length: bodies[k].length }));
  }
}
