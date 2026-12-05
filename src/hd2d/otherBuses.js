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

export class OtherBuses {
  /**
   * @param {import('three').Scene} scene @param {import('./trailer.js').BusGeometry} bus standard bus
   * @param {import('../settings/settings.js').Settings['budget']} budget
   * @param {import('../settings/settings.js').Settings['lights']} lights
   */
  constructor(scene, bus, budget, lights) {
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
   */
  draw(buses, lines, x, y, heightAt) {
    /** @type {Map<string, {shut: number, open: number}>} */
    const counts = new Map([...this.looks.keys()].map((line) => [line, { shut: 0, open: 0 }]));
    let drawn = 0,
      braking = 0;
    for (const i of nearestWithin(buses, x, y, this.budget.spriteDistance, this.budget.capacity)) {
      const b = buses[i];
      if (lodOf(Math.hypot(b.x - x, b.y - y), this.budget) === 'hidden') continue;
      const key = DrawnHeights.key(b);
      const zRef = this.heights.reference(key, b.z);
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
    }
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
