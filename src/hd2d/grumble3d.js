// @ts-check
/** Speech bubbles full of comic-strip swear signs, over the drivers whose car was taken (arcade mode, ADR 0027). */
import { BillboardPool } from './instances.js';

/** The bubble, in pixels: no word to translate, nothing rude. */
function bubble() {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 28;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const shape = (/** @type {string} */ colour, /** @type {number} */ inset) => {
    g.fillStyle = colour;
    g.fillRect(2 + inset, inset, 44 - 2 * inset, 22 - 2 * inset);
    g.fillRect(inset, 2 + inset, 48 - 2 * inset, 18 - 2 * inset);
    for (let k = 0; k < 6 - inset; k++) g.fillRect(20 + k / 2, 21 - inset + k, 8 - k, 1);
  };
  shape('#1b1d22', 0);
  shape('#ffffff', 1);
  g.font = 'bold 14px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#c8322c';
  g.fillText('#@!?', 24, 12);
  return canvas;
}

/** @param {import('three').Scene} scene @param {number} capacity most bubbles */
export function grumblePool(scene, capacity) {
  const pool = new BillboardPool(bubble(), 1, capacity);
  scene.add(pool.mesh);
  return pool;
}
