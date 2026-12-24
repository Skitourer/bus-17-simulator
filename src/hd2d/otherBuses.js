// @ts-check
/**
 * Drawing of the other buses (#48): per line, one instanced model with the doors shut and one with the doors
 * open (dwelling at a stop), each showing its line number (#141); the nearest buses within the drawing
 * distance only (#47).
 */
import { ModelPool } from './instances.js';
import * as THREE from 'three';
import { brakeLampGeometry, brakeMaterial, busLook, wheelsGeometry } from './bus3d.js';
import { lodOf, nearestWithin } from './budget.js';
import { groundPose } from './traffic.js';
import { DrawnHeights } from './fleet.js';
import { headlightHalo } from './tram3d.js';

export class OtherBuses {
  /**
   * @param {import('three').Scene} scene @param {import('./trailer.js').BusGeometry} bus standard bus
   * @param {import('../settings/settings.js').Settings['budget']} budget
   * @param {import('../settings/settings.js').Settings['lights']} lights
   * @param {import('../settings/settings.js').Settings['tramGreeting']} greeting glow of a headlight flash
   */
  constructor(scene, bus, budget, lights, greeting) {
    this.budget = budget;
    this.scene = scene;
    this.bus = bus;
    /** models of each line met so far, made on its first bus @type {Map<string, {shut: ModelPool, open: ModelPool}>} */
    this.looks = new Map();
    // brake lights of the buses that brake or stand (#87)
    this.brakes = new ModelPool(
      brakeLampGeometry(bus).translate(-bus.bodyLength / 2, 0, 0),
      brakeMaterial(lights),
      budget.capacity,
    );
    this.brakes.mesh.castShadow = false;
    this.wheels = new ModelPool(
      wheelsGeometry(bus),
      new THREE.MeshLambertMaterial({ color: '#151515' }),
      budget.capacity,
    );
    this.wheelbase = bus.wheelbase;
    this.width = bus.bodyWidth;
    scene.add(this.brakes.mesh, this.wheels.mesh);
    this.shown = 0;
    this.heights = new DrawnHeights();
    this.greeting = greeting;
    /** headlight glows of the buses greeting a player, two per bus, made when first needed @type {THREE.Sprite[]} */
    this.halos = [];
    this.headlights = headlightPlaces(bus);
  }

  /**
   * Draw the buses near the camera. A bus is big and few are running: it stays a 3D model up to the sprite
   * distance, then disappears.
   * The buses stand on the drawn ground, like the player's bus and the cars, and not at the altitude of
   * their route, which is smoothed differently and lies on the deck where the route passes under a bridge:
   * each bus keeps to the surface it was drawn on (#147).
   * @param {import('./fleet.js').FleetBus[]} buses @param {string[]} lines line of each direction of the fleet
   * @param {number} x @param {number} y camera position (m)
   * @param {(x: number, y: number, zRef: number) => number} heightAt drawn surface nearest to an altitude
   * @param {(bus: import('./fleet.js').FleetBus) => number} routeHeight height of the road of a bus where it is
   *   first drawn
   * @param {(bus: import('./fleet.js').FleetBus) => number} [flashOf] headlight flash of a bus greeting a
   *   player, 0 or 1
   */
  draw(buses, lines, x, y, heightAt, routeHeight, flashOf = () => 0) {
    /** @type {Map<string, {shut: number, open: number}>} */
    const counts = new Map([...this.looks.keys()].map((line) => [line, { shut: 0, open: 0 }]));
    let drawn = 0,
      braking = 0,
      flashing = 0;
    for (const i of nearestWithin(buses, x, y, this.budget.spriteDistance, this.budget.capacity)) {
      const b = buses[i];
      if (lodOf(Math.hypot(b.x - x, b.y - y), this.budget) === 'hidden') continue;
      const key = DrawnHeights.key(b);
      const zRef = this.heights.reference(key, () => routeHeight(b));
      const pose = groundPose({ x: b.x, y: b.y, h: b.h, width: this.width }, this.wheelbase, (px, py) =>
        heightAt(px, py, zRef),
      );
      this.heights.keep(key, pose.z);
      const { z, pitch, roll } = pose;
      const line = lines[b.dir];
      const look = this.lookOf(line);
      let count = counts.get(line);
      if (!count) counts.set(line, (count = { shut: 0, open: 0 }));
      if (b.dwelling) look.open.set(count.open++, b.x, b.y, z, b.h, pitch, roll);
      else look.shut.set(count.shut++, b.x, b.y, z, b.h, pitch, roll);
      if (b.braking) this.brakes.set(braking++, b.x, b.y, z, b.h, pitch, roll);
      this.wheels.set(drawn++, b.x, b.y, z, b.h, pitch, roll);
      if (flashOf(b) > 0) for (const place of this.headlights) this.halo(flashing++, b, z, place);
    }
    for (let k = flashing; k < this.halos.length; k++) this.halos[k].visible = false;
    for (const [line, count] of counts) {
      const look = this.lookOf(line);
      look.shut.show(count.shut);
      look.open.show(count.open);
    }
    this.wheels.show(drawn);
    this.brakes.show(braking);
    this.heights.endFrame();
    this.shown = drawn;
  }

  /**
   * Show the `k`-th headlight glow on a headlight of a bus. The pitch and the roll are left out: a glow is a
   * disc facing the camera, a few centimetres off does not show.
   * @param {number} k @param {import('./fleet.js').FleetBus} b @param {number} z ground under the bus (m)
   * @param {{ahead: number, right: number, up: number}} place headlight from the centre of the bus (m)
   */
  halo(k, b, z, place) {
    let halo = this.halos[k];
    if (!halo) {
      halo = headlightHalo(this.greeting);
      this.scene.add(halo);
      this.halos.push(halo);
    }
    const cos = Math.cos(b.h),
      sin = Math.sin(b.h);
    // the scene has x east, y up and z south
    halo.position.set(
      b.x + place.ahead * cos + place.right * sin,
      z + place.up,
      -(b.y + place.ahead * sin - place.right * cos),
    );
    halo.visible = true;
  }

  /**
   * The models of a line, made on its first bus: a few lines only are near the camera at once.
   * @param {string} line
   */
  lookOf(line) {
    let look = this.looks.get(line);
    if (!look) {
      const shut = busLook(this.bus, false, line),
        open = busLook(this.bus, true, line);
      look = {
        shut: new ModelPool(shut.geometry, shut.materials, this.budget.capacity),
        open: new ModelPool(open.geometry, open.materials, this.budget.capacity),
      };
      this.scene.add(look.shut.mesh, look.open.mesh);
      this.looks.set(line, look);
    }
    return look;
  }
}

/**
 * The two headlights of a bus, from its centre, where `headlights` of bus3d.js paints them on the front face
 * (rows 42 to 46, 2 to 8 pixels from each side), a little in front of it.
 * @param {import('./trailer.js').BusGeometry} bus @returns {{ahead: number, right: number, up: number}[]}
 */
function headlightPlaces(bus) {
  const PPM = bus.texturePixelsPerMetre;
  const columns = Math.round(bus.bodyWidth * PPM) * 2,
    rows = Math.round(bus.bodyHeight * PPM) * 2;
  // the face texture covers the body from 0.35 m up, as the brake lamps of brakeLampGeometry
  const up = 0.35 + (bus.bodyHeight - 0.35) * (1 - 44 / rows);
  const right = bus.bodyWidth / 2 - (5 / columns) * bus.bodyWidth;
  return [-right, right].map((side) => ({ ahead: bus.bodyLength / 2 + 0.15, right: side, up }));
}
