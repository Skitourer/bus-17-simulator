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

/**
 * Lengths along a ring from its first corner, closing back to it: [0, |p0p1|, ..., perimeter].
 * @param {number[][]} ring @returns {number[]}
 */
export function runningLengths(ring) {
  const out = [0];
  for (let k = 0; k < ring.length; k++) {
    const [x0, y0] = ring[k],
      [x1, y1] = ring[(k + 1) % ring.length];
    out.push(out[k] + Math.hypot(x1 - x0, y1 - y0));
  }
  return out;
}

/**
 * A dark arched opening in a stone frame, its feet at y, `width` wide and `height` high to its crown.
 * @param {CanvasRenderingContext2D} g @param {number} x middle @param {number} y @param {number} width
 * @param {number} height @param {string} colour @param {number} frame width of the frame
 * @param {string} frameColour
 */
export function archedOpening(g, x, y, width, height, colour, frame, frameColour) {
  for (const [grow, fill] of [
    [frame, frameColour],
    [0, colour],
  ]) {
    const r = width / 2 + /** @type {number} */ (grow);
    g.fillStyle = /** @type {string} */ (fill);
    g.beginPath();
    g.moveTo(x - r, y - /** @type {number} */ (grow));
    g.lineTo(x - r, y + height - width / 2);
    g.arc(x, y + height - width / 2, r, Math.PI, 0, true);
    g.lineTo(x + r, y - /** @type {number} */ (grow));
    g.closePath();
    g.fill();
  }
}

/**
 * A clock: its dial in a stone ring, the hour marks and two hands, drawn `texel` fine.
 * @param {CanvasRenderingContext2D} g @param {number} x @param {number} y middle
 * @param {{radius: number, ring: number, stone: string, dial: string, marks: string}} k
 * @param {number} texel
 */
export function clockOn(g, x, y, k, texel) {
  const r = k.radius;
  g.fillStyle = k.stone;
  g.beginPath();
  g.arc(x, y, r + k.ring, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = k.dial;
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = k.marks;
  for (let h = 0; h < 12; h++) {
    const a = (h * Math.PI) / 6;
    g.fillRect(x + Math.cos(a) * r * 0.8 - texel / 2, y + Math.sin(a) * r * 0.8 - texel / 2, texel, texel);
  }
  g.strokeStyle = k.marks;
  g.lineWidth = texel;
  g.beginPath();
  g.moveTo(x - r * 0.35, y + r * 0.2);
  g.lineTo(x, y);
  g.lineTo(x + r * 0.15, y + r * 0.6);
  g.stroke();
}

/**
 * Courses of ashlar of `colour` from the bottom of the canvas up to `top`, the joints of `joint` staggered.
 * @param {CanvasRenderingContext2D} g @param {number} width @param {number} top @param {string} colour
 * @param {number} course height of a course @param {string} joint @param {number} texel
 */
export function ashlar(g, width, top, colour, course, joint, texel) {
  g.fillStyle = colour;
  g.fillRect(0, 0, width, top);
  g.fillStyle = joint;
  for (let row = 0, y = 0; y < top; y += course, row++) {
    g.fillRect(0, y, width, texel);
    for (let x = row % 2 ? course : 0; x < width; x += 2 * course) g.fillRect(x, y, texel, course);
  }
}
