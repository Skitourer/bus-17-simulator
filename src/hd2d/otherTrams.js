// @ts-check
/**
 * Drawing of the other trams (#140): the nearest running trams within the drawing distance, each module on
 * its rail track. A tram is a few meshes per module (not instanced): the models of each line are kept in a
 * pool and reused, and at most `count` trams are drawn at once.
 */
import { nearestWithin } from './budget.js';
import { modulePoses } from './tram.js';
import { makeOtherTram } from './tram3d.js';

/** @typedef {ReturnType<typeof makeOtherTram>} TramModel */

export class OtherTrams {
  /**
   * @param {import('three').Scene} scene @param {import('./tram3d.js').TramBus} geometry
   * @param {import('../settings/settings.js').Settings} S
   * @param {(line: string) => {id: string, color: string}} lineOf colours of a line
   */
  constructor(scene, geometry, S, lineOf) {
    this.scene = scene;
    this.geometry = geometry;
    this.S = S;
    this.lineOf = lineOf;
    /** @type {Map<string, TramModel[]>} models of each line made so far */
    this.pool = new Map();
    this.shown = 0;
  }

  /**
   * Draw the trams nearest to the camera.
   * @param {readonly import('./fleet.js').FleetBus[]} trams `s` is the front of each tram along its track
   * @param {readonly {track: import('../world/track.js').Track, line: string}[]} directions by `dir`
   * @param {number} x @param {number} y camera position (m)
   * @param {(x: number, y: number, zRef: number) => number} heightAt drawn surface nearest to an altitude
   * @param {(tram: import('./fleet.js').FleetBus) => number} [flashOf] headlight flash of a tram greeting a
   * player, 0 or 1
   */
  draw(trams, directions, x, y, heightAt, flashOf = () => 0) {
    /** @type {Map<string, number>} models used per line */
    const used = new Map();
    const near = nearestWithin(trams, x, y, this.S.budget.spriteDistance, this.S.trams.otherTramsDrawn);
    for (const i of near) {
      const tram = trams[i];
      const { track, line } = directions[tram.dir];
      const k = used.get(line) ?? 0;
      used.set(line, k + 1);
      const model = this.modelOf(line, k);
      model.group.visible = true;
      model.place(modulePoses(track, tram.s, this.geometry.tram), (px, py) => heightAt(px, py, tram.z));
      model.flash(flashOf(tram));
    }
    for (const [line, models] of this.pool)
      models.forEach((model, k) => {
        if (k >= (used.get(line) ?? 0)) model.group.visible = false;
      });
    this.shown = near.length;
  }

  /** The `k`-th model of a line, made when first needed. @param {string} line @param {number} k */
  modelOf(line, k) {
    let models = this.pool.get(line);
    if (!models) this.pool.set(line, (models = []));
    while (models.length <= k) {
      const model = makeOtherTram(this.geometry, this.S, this.lineOf(line));
      this.scene.add(model.group);
      models.push(model);
    }
    return models[k];
  }
}
