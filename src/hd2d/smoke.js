// @ts-check
/**
 * The smoke over a broken-down vehicle (arcade mode, ADR 0027): puffs that rise one after the other, swell, turn pale
 * and are carried off by the wind. Each one is worked out from the time alone, so nothing is kept between two frames.
 */
import { BillboardPool } from './instances.js';

/** @typedef {import('../settings/settings.js').Settings['arcade']['smoke']} SmokeSettings */
/** @typedef {{x: number, y: number, z: number}} Place world place (m), z up */

/** Pictures of a puff, from the thick dark one that comes out to the last pale wisps. */
const STAGES = ['#3b3b3f', '#55555a', '#77777c', '#9a9a9e'];

/**
 * The puffs over a place at the time `now`.
 * @param {Place} from @param {number} now s @param {SmokeSettings} p
 * @returns {(Place & {size: number, stage: number})[]} middle of each puff
 */
export function puffsAt(from, now, p) {
  return Array.from({ length: p.puffs }, (_, k) => {
    const turns = now / p.life + k / p.puffs;
    const age = turns - Math.floor(turns);
    // each puff sways its own way, the same all along its life
    const sway = Math.sin((k + 1) * 12.9898 + Math.floor(turns) * 78.233);
    return {
      x: from.x + p.drift * age * age + sway * p.startSize * (0.4 + age),
      y: from.y + Math.cos(sway * 7) * p.startSize * age,
      z: from.z + p.rise * age,
      size: p.startSize + (p.endSize - p.startSize) * age,
      stage: Math.min(STAGES.length - 1, Math.floor(age * STAGES.length)),
    };
  });
}

/** The puffs side by side; the older ones have holes, since the billboards are never see-through. */
function puffSheet() {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size * STAGES.length;
  canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  STAGES.forEach((colour, stage) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = x - size / 2 + 0.5,
          dy = y - size / 2 + 0.5;
        const edge = Math.hypot(dx, dy) / (size / 2) + 0.08 * Math.sin(5 * Math.atan2(dy, dx) + stage);
        const hole = (x + 2 * y) % 4 < stage - 1 && edge > 0.85 - 0.25 * stage;
        if (edge > 1 || hole) continue;
        g.fillStyle = colour;
        g.fillRect(stage * size + x, y, 1, 1);
        // light from the upper left, as on the people
        g.fillStyle =
          dx + dy < -4 ? 'rgba(255,255,255,0.18)' : dx + dy > 5 ? 'rgba(0,0,0,0.18)' : 'transparent';
        g.fillRect(stage * size + x, y, 1, 1);
      }
  });
  return canvas;
}

export class Smoke {
  /** @param {import('three').Scene} scene @param {SmokeSettings} p @param {number} most vehicles that smoke at once */
  constructor(scene, p, most) {
    this.p = p;
    this.pool = new BillboardPool(puffSheet(), STAGES.length, p.puffs * most);
    scene.add(this.pool.mesh);
  }

  /** @param {Place[]} places where smoke comes out @param {number} now s */
  draw(places, now) {
    const puffs = places.flatMap((place) => puffsAt(place, now, this.p));
    puffs.forEach(({ x, y, z, size, stage }, i) => this.pool.set(i, x, y, z - size / 2, size, size, stage));
    this.pool.show(puffs.length);
  }
}
