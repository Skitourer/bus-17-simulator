// @ts-check
/**
 * Pieces shared by the monuments drawn by hand with canvas textures (#298): lit meshes of flat colour or
 * of a drawing, and the canvases of the drawings, in metres.
 */
import * as THREE from 'three';

/** @param {number[]} P @param {string} colour @param {boolean} [flat] */
export function lambert(P, colour, flat = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide, flatShading: flat }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * @param {{P: number[], U: number[]}} w @param {HTMLCanvasElement} canvas
 * @param {boolean} [repeat] the drawing repeats along u (a bay along a wall)
 */
export function textured(w, canvas, repeat = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(w.P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(w.U, 2));
  geo.computeVertexNormals();
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * A canvas `width` × `height` metres at `texel` metres a pixel, its drawing context in metres from its
 * bottom-left corner.
 * @param {number} width @param {number} height @param {number} texel
 */
export function canvasOf(width, height, texel) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(width / texel);
  c.height = Math.ceil(height / texel);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  // metres, y up from the bottom of the wall
  g.setTransform(1 / texel, 0, 0, -1 / texel, 0, c.height);
  return { c, g };
}
