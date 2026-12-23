// @ts-check
/** Meshes of the train tracks of a tile (ADR 0023); their shapes come from railwayGeometry.js. */
import * as THREE from 'three';
import { railwayGeometry } from './railwayGeometry.js';
import { weathered } from './surfaces.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {{attribution: string, tiles: Record<string, number[][]>}} RailwaysData railways.json (tools/build_railways.py) */

/** @type {{bed: THREE.Material, faces: THREE.Material, flush: THREE.Material} | null} shared by every tile, never freed with one */
let materials = null;

/** Ballast with its sleepers, seen from above. @param {Settings['railway']} r */
function bedTexture(r) {
  // pixels across the bed and along one sleeper spacing, and sleepers in the texture
  const across = 48,
    along = 8,
    sleepers = 4;
  const canvas = document.createElement('canvas');
  canvas.width = across;
  canvas.height = along * sleepers;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const stone = new THREE.Color(r.ballastColor),
    sleeper = new THREE.Color(r.sleeperColor);
  const inset = Math.round((across * (1 - r.sleeperLength / r.bedWidth)) / 2);
  const thick = Math.max(1, Math.round((along * r.sleeperWidth) / r.sleeperSpacing));
  let seed = 5;
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < across; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const onSleeper = y % along < thick && x >= inset && x < across - inset;
      const grain = 1 + (seed / 4294967296 - 0.5) * (onSleeper ? 0.08 : 0.35);
      g.fillStyle = '#' + (onSleeper ? sleeper : stone).clone().multiplyScalar(grain).getHexString();
      g.fillRect(x, y, 1, 1);
    }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.y = 1 / sleepers;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The train tracks of one tile, null when it has none.
 * @param {import('./railwayGeometry.js').RailwayGround} ground @param {number[][] | undefined} records
 * @param {number[]} origin tile origin (m) @param {Settings['railway']} r @param {number} gauge
 * @param {{road: number, sidewalk: number}} lifts @param {number[]} grass colour of the banks for the season, sRGB 0..1
 * @returns {THREE.Group | null}
 */
export function railway(ground, records, origin, r, gauge, lifts, grass) {
  if (!records?.length) return null;
  const { bed, faces, flush } = railwayGeometry(ground, records, origin, r, gauge, lifts);
  materials ??= {
    bed: weathered(new THREE.MeshLambertMaterial({ map: bedTexture(r), side: THREE.DoubleSide }), 'ground'),
    faces: weathered(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'ground'),
    flush: weathered(
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        // over the road, like the tram tracks
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -12,
      }),
      'road',
    ),
  };
  const colours = {
    rail: new THREE.Color(r.railColor),
    ballast: new THREE.Color(r.ballastColor),
    bank: new THREE.Color().setRGB(grass[0], grass[1], grass[2], THREE.SRGBColorSpace),
    wall: new THREE.Color(r.wallColor),
    deck: new THREE.Color(r.deckColor),
    crossing: new THREE.Color(r.crossingColor),
  };
  const group = new THREE.Group();
  /** @param {number[]} positions @param {THREE.Material} material */
  const add = (positions, material) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (bed.positions.length)
    add(bed.positions, materials.bed).geometry.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(bed.uvs, 2),
    );
  /** @param {import('./railwayGeometry.js').Faces} some @param {THREE.Material} material */
  const addColoured = ({ positions, parts }, material) => {
    const rgb = new Float32Array(positions.length);
    parts.forEach((part, k) => {
      const { r: red, g: green, b: blue } = colours[part];
      for (let v = 0; v < 6; v++) rgb.set([red, green, blue], (k * 6 + v) * 3);
    });
    const mesh = add(positions, material);
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    return mesh;
  };
  if (faces.parts.length) addColoured(faces, materials.faces).castShadow = true;
  if (flush.parts.length) addColoured(flush, materials.flush).renderOrder = 3;
  return group;
}
