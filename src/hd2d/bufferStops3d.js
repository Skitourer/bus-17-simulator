// @ts-check
/**
 * Drawing of the buffer stops at the tram track ends of the termini: a steel frame across the track with a
 * red and white striped beam facing the tram, and an end-of-track sign beside it, a red and white
 * chequered plate of four squares standing on a corner, on a post. Drawn by code (pixel-art canvas
 * textures), one instanced draw per part.
 */
import * as THREE from 'three';

/**
 * @typedef {object} BufferStopSettings
 * @property {number} setback m before the track end @property {number} beamHeight @property {number} width
 * @property {number} signOffset m right of the track @property {number} signHeight @property {number} signSize
 * @property {string} beamColor @property {string} stripeColor @property {string} frameColor
 */

/**
 * The buffer stops of the track ends, added to the scene.
 * @param {THREE.Scene} scene @param {readonly import('./tram.js').TrackEnd[]} ends
 * @param {(x: number, y: number) => number} ground height at (x, y) @param {BufferStopSettings} p
 */
export function addBufferStops(scene, ends, ground, p) {
  if (!ends.length) return;
  const frame = new THREE.MeshLambertMaterial({ color: p.frameColor });
  const beamHeight = 0.45;
  const legHeight = p.beamHeight + beamHeight / 2;
  const parts = [
    // a leg at each end of the beam, the beam across the track facing the tram (local -x)
    ...[-1, 1].map((side) => ({
      geometry: new THREE.BoxGeometry(0.16, legHeight, 0.16).translate(
        0.1,
        legHeight / 2,
        side * (p.width / 2 - 0.1),
      ),
      material: frame,
    })),
    {
      geometry: new THREE.BoxGeometry(0.3, beamHeight, p.width).translate(-0.15, p.beamHeight, 0),
      material: new THREE.MeshLambertMaterial({ map: pixelTexture(stripes(p), 16, 4) }),
    },
    {
      geometry: new THREE.BoxGeometry(0.08, p.signHeight, 0.08).translate(0, p.signHeight / 2, p.signOffset),
      material: frame,
    },
    {
      // the plate stands on a corner, its four squares in diagonal (owner, 2026-12-21): turned half a right
      // angle about the axis facing the tram, its lower corner at the top of the post
      geometry: new THREE.BoxGeometry(0.05, p.signSize, p.signSize)
        .rotateX(Math.PI / 4)
        .translate(-0.07, p.signHeight + (p.signSize * Math.SQRT2) / 2, p.signOffset),
      material: new THREE.MeshLambertMaterial({ map: pixelTexture(chequer(p), 4, 4) }),
    },
  ];
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    one = new THREE.Vector3(1, 1, 1);
  for (const { geometry, material } of parts) {
    const mesh = new THREE.InstancedMesh(geometry, material, ends.length);
    ends.forEach((end, i) => {
      const x = end.x - Math.cos(end.h) * p.setback,
        y = end.y - Math.sin(end.h) * p.setback;
      q.setFromAxisAngle(UP, end.h);
      m.compose(new THREE.Vector3(x, ground(x, y), -y), q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

/** Diagonal red and white stripes across the beam. @param {BufferStopSettings} p @returns {string[]} */
function stripes(p) {
  const out = [];
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 16; x++) out.push((x + y) % 8 < 4 ? p.beamColor : p.stripeColor);
  return out;
}

/** A red and white chequered plate, two squares a side. @param {BufferStopSettings} p @returns {string[]} */
function chequer(p) {
  const out = [];
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) out.push(x < 2 === y < 2 ? p.beamColor : p.stripeColor);
  return out;
}

/**
 * A pixel-art texture, its pixels drawn sharp.
 * @param {string[]} colours row by row @param {number} width @param {number} height
 */
function pixelTexture(colours, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  colours.forEach((colour, k) => {
    ctx.fillStyle = colour;
    ctx.fillRect(k % width, Math.floor(k / width), 1, 1);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const UP = new THREE.Vector3(0, 1, 0);
