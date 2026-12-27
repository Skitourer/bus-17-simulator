// @ts-check
/**
 * People of the service (#40), drawn as pixel-art sprites: waiting at the stops, walking to a door to
 * board, walking away after getting off, and seated in the bus (seen from the inside views). The counts come
 * from StopService (stops.js); this module only shows them. The people in the street are drawn in one
 * instanced call, the nearest ones only (#47).
 */
import * as THREE from 'three';
import { PeoplePool, peopleSheet, personCell } from './people.js';
import { nearestWithin } from './budget.js';
import { INTERIOR_LAYER } from './interior.js';
import { random, waitingPlaces } from './stops.js';
import { tramSeats } from './seatOrder.js';

/** @typedef {import('../settings/settings.js').Settings['passengers']} PassengerSettings */
/** @typedef {import('../settings/settings.js').Settings['budget']} BudgetSettings */
/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./stops.js').WaitAnchor} WaitAnchor */

/**
 * @typedef {{x: number, y: number, z: number, h: number, look: number, walked: number, moving: boolean}} Person a
 * person in the street (m), the way it faces (rad) and how far it has walked (m)
 */
/** @typedef {{who: Person, from: Person, to: {x: number, y: number}, t: number, duration: number, then: 'hide' | 'stay'}} Walker */

export class Crowd {
  /**
   * @param {THREE.Scene} scene @param {Ground} ground
   * @param {WaitAnchor[][]} stops where people wait at each stop: the shelter of a bus stop, the doors of a
   * tram (positions in m, route heading there in rad)
   * @param {number[]} waiting people waiting at each stop
   * @param {{along: number, front: number, back: number, gap: number}} room how the people spread (m)
   * @param {number} seed same people at the same places for a service
   * @param {PassengerSettings} params @param {BudgetSettings} budget @param {number} cycle ground covered by
   * two steps (m)
   * @param {THREE.Group} interior bus interior, with `userData.seats`; or tram interior, with the seats of
   * each module (`userData.roomSeats`), its standing places (`userData.roomStanding`) and the room group of each module (`userData.seatRooms`, #278)
   */
  constructor(scene, ground, stops, waiting, room, seed, params, budget, cycle, interior) {
    this.ground = ground;
    this.p = params;
    this.budget = budget;
    this.cycle = cycle;
    this.pool = new PeoplePool(peopleSheet(params.looks), budget.capacity, params.height);
    scene.add(this.pool.mesh);
    this.count = 0;
    /** people who walked to a door so far: each next one takes the next door */
    this.moves = 0;
    const next = random(seed);
    /** @type {Person[][]} people waiting, by stop */
    this.waiting = stops.map((anchors, i) =>
      waitingPlaces(anchors, waiting[i], room, next).map(({ x, y, h }) => this.add(x, y, h + this.glance())),
    );
    /** @type {Person[]} people who got off, standing where they stopped */
    this.standing = [];
    /** @type {Walker[]} */
    this.walkers = [];
    /** @type {THREE.Group[] | undefined} */
    const rooms = interior.userData.seatRooms;
    // a tram fills its seats in a seeded random order over every module (#278); a bus keeps its own order
    const seats = rooms
      ? tramSeats(interior.userData.roomSeats, interior.userData.roomStanding, params.tramStandingMax, seed)
      : /** @type {number[][]} */ (interior.userData.seats ?? []).map((seat) => ({
          room: -1,
          seat,
          standing: false,
        }));
    this.seated = seats.map(({ room, seat, standing }) => ({
      body: rooms ? rooms[room] : interior,
      seat,
      standing,
    }));
    this.onBoard = 0;
    this.interior = interior;
    this.riders = new PeoplePool(this.pool.sheet, Math.max(1, this.seated.length), params.height);
    // the room keeps its light on the people, day and night
    this.riders.lightWith(new THREE.Color(1, 1, 1));
    this.riders.mesh.layers.enable(INTERIOR_LAYER);
    interior.add(this.riders.mesh);
  }

  /** A new person standing at (x, y), facing `h`. @param {number} x @param {number} y @param {number} h @returns {Person} */
  add(x, y, h) {
    const look = this.count++ % this.p.looks;
    return { x, y, z: this.ground.h(x, y), h, look, walked: 0, moving: false };
  }

  /** How far the next person waiting looks aside from the road (rad): not everybody the same way. */
  glance() {
    return (((this.count * 0.618034) % 1) - 0.5) * 2 * this.p.waitGlance;
  }

  /**
   * Someone waiting at stop `index` walks to one of the doors and gets in: the doors are used in turn, each
   * by the waiting person nearest to it.
   * @param {number} index @param {{x: number, y: number}[]} doors world positions (m)
   */
  board(index, doors) {
    const queue = this.waiting[index];
    if (!queue?.length || doors.length === 0) return;
    const door = doors[this.moves++ % doors.length];
    let nearest = 0;
    queue.forEach((q, k) => {
      if (
        Math.hypot(q.x - door.x, q.y - door.y) <
        Math.hypot(queue[nearest].x - door.x, queue[nearest].y - door.y)
      )
        nearest = k;
    });
    const [who] = queue.splice(nearest, 1);
    this.walk(who, door, 'hide');
  }

  /**
   * Someone gets off through one of the doors, in turn, and walks away from the vehicle.
   * @param {{x: number, y: number}[]} doors world positions (m)
   * @param {number} heading heading with the getting-off side on its right (rad)
   */
  alight(doors, heading) {
    if (doors.length === 0) return;
    const door = doors[this.moves++ % doors.length];
    const who = this.add(door.x, door.y, heading - Math.PI / 2);
    const away = this.p.walkAway,
      along = ((this.count % 5) - 2) * 0.8;
    // to the right of the bus (the kerb side), a little along it so that people do not stack up
    const x = door.x + Math.sin(heading) * away + Math.cos(heading) * along,
      y = door.y - Math.cos(heading) * away + Math.sin(heading) * along;
    this.walk(who, { x, y }, 'stay');
  }

  /**
   * @param {Person} who @param {{x: number, y: number}} to @param {'hide' | 'stay'} then
   */
  walk(who, to, then) {
    const from = { ...who };
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const duration = Math.max(0.2, length / this.p.walkSpeed);
    who.h = Math.atan2(to.y - from.y, to.x - from.x);
    who.moving = true;
    this.walkers.push({ who, from, to, t: 0, duration, then });
  }

  /**
   * Move the walkers and count the people on board.
   * @param {number} dt @param {number} onBoard
   */
  update(dt, onBoard) {
    this.walkers = this.walkers.filter((w) => {
      w.t = Math.min(w.duration, w.t + dt);
      const f = w.t / w.duration;
      w.who.x = w.from.x + (w.to.x - w.from.x) * f;
      w.who.y = w.from.y + (w.to.y - w.from.y) * f;
      w.who.z = this.ground.h(w.who.x, w.who.y);
      w.who.walked = f * Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y);
      if (w.t < w.duration) return true;
      w.who.moving = false;
      if (w.then === 'stay') this.standing.push(w.who);
      return false;
    });
    this.onBoard = onBoard;
  }

  /**
   * Draw the people in the street nearest to the camera, up to the sprite distance and the pool capacity.
   * @param {number} x @param {number} y camera position (m)
   */
  draw(x, y) {
    const people = [...this.waiting.flat(), ...this.standing, ...this.walkers.map((w) => w.who)];
    const shown = nearestWithin(people, x, y, this.budget.spriteDistance, this.pool.capacity);
    shown.forEach((index, i) => {
      const who = people[index];
      const cell = personCell(who.look, who.moving ? 'walk' : 'stand', who.walked / this.cycle);
      this.pool.set(i, who.x, who.y, who.z, who.h, cell);
    });
    this.pool.show(shown.length);
  }

  /** Put the people on board at their seats, once the vehicle and its modules are placed for the frame. */
  drawRiders() {
    if (!this.interior.visible) return;
    const at = new THREE.Vector3();
    const shown = this.seated.slice(0, this.onBoard);
    shown.forEach(({ body, seat, standing }, i) => {
      const [x, y, z] = seat;
      body.localToWorld(at.set(x, y, z));
      const forward = body.matrixWorld.elements;
      const h = Math.atan2(-forward[2], forward[0]);
      const look = i % this.p.looks;
      if (standing) this.riders.set(i, at.x, -at.z, at.y, h + look, personCell(look, 'stand'));
      else this.riders.set(i, at.x, -at.z, at.y, h, personCell(look, 'sit'), this.p.lap);
    });
    this.riders.show(shown.length);
  }
}
