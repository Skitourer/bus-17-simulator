// @ts-check
/**
 * The driver of the career at the wheel of its vehicle (ADR 0026), seen from outside. The windows of a bus or a
 * tram are painted on its body, so the driver is painted on them too: from the front on the windscreen, from its
 * left on the window beside it. From inside, these pictures face away and do not show.
 */
import * as THREE from 'three';
import { wearsCap } from '../ui/portrait.js';
import { VIEWS } from './walkerMotion.js';
import { BODY, PICTURE, driverSprite, drawShape, paintShape, paletteOf } from './walkerSprite.js';

/**
 * Where the driver shows, in the frame of the body (m): the bottom of its picture on the windscreen (`front`)
 * and on the window on its left (`left`).
 * @typedef {{front: [number, number, number], left: [number, number, number]}} DriverWindows
 */

/** Rows of a seated person above the edge of the window, from the top of its head (px). */
const SHOWN = { rows: 25 };
/** The driver through the tinted glass. */
const GLASS = '#c3cfdf';

/**
 * @param {import('../common/look.js').Look} look @param {number} rank 0 for the first
 * @param {number} view side it is seen from, 0 from behind @param {number} pixel size of a pixel (m)
 */
function picture(look, rank, view, pixel) {
  const { outfit, clothes } = driverSprite(look, rank, wearsCap(look, rank));
  const { width, height } = PICTURE;
  const pixels = paintShape(drawShape('sit', 0, view, outfit), paletteOf(clothes));
  const first = Math.floor(pixels.findIndex((value, k) => k % 4 === 3 && value > 0) / 4 / width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = SHOWN.rows;
  canvas.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, -first);
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.PlaneGeometry(width * pixel, SHOWN.rows * pixel);
  geometry.translate(0, (SHOWN.rows * pixel) / 2, 0);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, color: GLASS }));
}

/**
 * @param {import('../common/look.js').Look} look @param {number} rank 0 for the first
 * @param {DriverWindows} windows @param {number} height of a standing person (m)
 */
export function showDriver(look, rank, windows, height) {
  const pixel = height / BODY;
  const front = picture(look, rank, VIEWS / 2, pixel);
  front.rotation.y = Math.PI / 2;
  front.position.set(...windows.front);
  const left = picture(look, rank, VIEWS / 4, pixel);
  left.rotation.y = Math.PI;
  left.position.set(...windows.left);
  const group = new THREE.Group();
  group.add(front, left);
  return group;
}
