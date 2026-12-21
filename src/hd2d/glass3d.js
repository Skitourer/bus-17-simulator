// @ts-check
/**
 * The wet or snowy glass of the player's vehicle, drawn on thin sheets just in front of the windscreen and
 * outside the side windows of the front body: seen through from the cab and passenger views, where the
 * dashboard and the pillars of the interior pass stay sharp in front of it, and seen on the vehicle from
 * the exterior views. The cover of each windscreen cell (wipers.js) goes to a small texture; the drops,
 * the flakes and the blades are drawn by the shader. No allocation per frame.
 */
import * as THREE from 'three';
import { bladeAngle } from './wipers.js';

/** @typedef {import('./wipers.js').WiperSettings} WiperSettings */
/** @typedef {import('./wipers.js').GlassSettings} GlassSettings */
/** @typedef {import('./wipers.js').Glass} Glass */

const VERTEX =
  'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// drops of rain catch the light at their edge; flakes of snow are white specks that thicken into a layer
const FRAGMENT = `
  uniform sampler2D tCover; uniform vec3 colour, bladeColour; uniform float opacity, snow, aspect, drops, light;
  uniform int bladeCount; uniform vec2 pivot[2]; uniform float angle[2]; uniform float inner, reach, width;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float c = texture2D(tCover, vUv).r;
    vec2 q = vec2(vUv.x * aspect, vUv.y);
    vec2 g = q * drops, id = floor(g), f = fract(g) - 0.5;
    float h = hash(id);
    vec2 o = vec2(hash(id + 3.7), hash(id + 9.1)) - 0.5;
    // drops of uneven sizes, off the centre of their cell, so that no grid shows
    float size = 0.08 + 0.3 * h * h;
    float drop = (1.0 - smoothstep(size * 0.5, size, length(f - o * 0.6))) * step(1.0 - c, h);
    vec3 col = colour;
    float a = c * opacity;
    if (snow > 0.5) a = max(a, drop * min(1.0, c * 1.6) * 0.95);
    else {
      col = mix(col, min(vec3(1.0), col * 1.7), drop * 0.7);
      a = clamp(a * (0.7 + 0.6 * drop), 0.0, 1.0);
    }
    for (int b = 0; b < 2; b++) {
      if (b >= bladeCount) break;
      vec2 p = q - pivot[b];
      vec2 dir = vec2(cos(angle[b]), sin(angle[b]));
      float along = dot(p, dir), across = abs(dot(p, vec2(-dir.y, dir.x)));
      // the arm is thinner than the rubber blade it carries
      float thick = along < inner ? width * 0.35 : width * 0.5;
      if (along > 0.0 && along < reach && across < thick) { col = bladeColour; a = 1.0; }
    }
    if (a < 0.004) discard;
    gl_FragColor = vec4(col * light, a);
    #include <colorspace_fragment>
  }`;

/**
 * Material of a sheet of glass.
 * @param {THREE.Texture} cover @param {number} aspect width / height of the sheet @param {WiperSettings} p
 */
function glassMaterial(cover, aspect, p) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tCover: { value: cover },
      colour: { value: new THREE.Color() },
      bladeColour: { value: new THREE.Color(p.bladeColor) },
      opacity: { value: 0 },
      snow: { value: 0 },
      aspect: { value: aspect },
      drops: { value: p.dropsAcross },
      light: { value: 1 },
      bladeCount: { value: 0 },
      pivot: { value: [new THREE.Vector2(), new THREE.Vector2()] },
      angle: { value: [0, 0] },
      inner: { value: 0 },
      reach: { value: 0 },
      width: { value: p.bladeWidth },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** A texture of one byte per cell, read by the shader with a soft blend between cells. */
function coverTexture(/** @type {number} */ columns, /** @type {number} */ rows) {
  const texture = new THREE.DataTexture(new Uint8Array(columns * rows), columns, rows, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class GlassLook {
  /**
   * @param {THREE.Object3D} body front body of the vehicle (+x forward, +y up, +z right)
   * @param {{bodyLength: number, bodyWidth: number, rearOverhang: number}} shape
   * @param {GlassSettings} g @param {WiperSettings} p @param {Glass} glass
   */
  constructor(body, shape, g, p, glass) {
    this.p = p;
    this.glass = glass;
    this.screenCover = coverTexture(glass.columns, glass.rows);
    this.sideCover = coverTexture(1, 1);
    const front = shape.bodyLength - shape.rearOverhang;
    this.screen = glassMaterial(this.screenCover, g.width / g.height, p);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(g.width, g.height).rotateY(-Math.PI / 2),
      this.screen,
    );
    screen.position.set(front + p.glassOffset, g.bottom + g.height / 2, 0);
    const u = this.screen.uniforms;
    u.bladeCount.value = glass.blades.length;
    glass.blades.forEach((blade, k) => u.pivot.value[k].set(blade.x, blade.y));
    u.inner.value = g.bladeInner;
    u.reach.value = g.bladeLength;
    this.side = glassMaterial(this.sideCover, shape.bodyLength / g.height, p);
    const sideGeometry = new THREE.PlaneGeometry(shape.bodyLength, g.height);
    const sides = [-1, 1].map((s) => {
      const sheet = new THREE.Mesh(sideGeometry, this.side);
      sheet.position.set(
        front - shape.bodyLength / 2,
        g.bottom + g.height / 2,
        s * (shape.bodyWidth / 2 + p.glassOffset),
      );
      return sheet;
    });
    // the weather of a game does not change: its colour and opacity are set once
    const snow = glass.weather === 'snow';
    for (const material of [this.screen, this.side]) {
      const v = material.uniforms;
      v.colour.value.set(snow ? p.snowColor : p.rainColor);
      v.snow.value = snow ? 1 : 0;
      v.opacity.value = snow ? p.snowOpacity : p.rainOpacity;
    }
    this.meshes = [screen, ...sides];
    body.add(...this.meshes);
  }

  /**
   * Draw the glass as it is now.
   * @param {number} travel of the blades, 0 parked to 1 (WiperStalk) @param {number} light 0 to 1: darker at
   * night and in tunnels
   */
  show(travel, light) {
    const { glass, p } = this;
    const data = /** @type {Uint8Array} */ (this.screenCover.image.data);
    const { columns, rows, cover } = glass;
    // the texture starts at the bottom row, the cells at the top one
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++)
        data[(rows - 1 - j) * columns + i] = Math.round(cover[j * columns + i] * 255);
    this.screenCover.needsUpdate = true;
    const sideData = /** @type {Uint8Array} */ (this.sideCover.image.data);
    sideData[0] = Math.round(glass.side * p.sideStrength * 255);
    this.sideCover.needsUpdate = true;
    this.screen.uniforms.light.value = light;
    this.side.uniforms.light.value = light;
    glass.blades.forEach((blade, k) => (this.screen.uniforms.angle.value[k] = bladeAngle(blade, travel)));
  }
}
