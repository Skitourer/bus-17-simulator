// @ts-check
/**
 * Falling rain and snow around the camera (#78): a fixed cloud of drops or flakes that the vertex shader
 * moves down with the time and wraps in a box centred on the camera of each view, so that no buffer is
 * rewritten per frame. Rain is drawn as short slanted lines, snow as points drifting to and fro.
 */
import * as THREE from 'three';

/** @typedef {import('../settings/settings.js').Settings['weather']['precipitation']} PrecipitationSettings */

// bodies of a vehicle kept dry inside, one uniform slot each: a tram has at most seven modules
const CABIN_BOXES = 8;

const VERTEX = /* glsl */ `
uniform vec3 eye;
uniform float time;
uniform float speed;
uniform float width;
uniform float height;
uniform float streak;
uniform float slant;
uniform float sway;
uniform float pointSize;
uniform float maxPixels;
uniform float pixels;
uniform int boxCount;
uniform vec4 boxPlace[CABIN_BOXES];
uniform vec3 boxSize[CABIN_BOXES];
attribute float tip;
varying float fade;

void main() {
  vec3 p = position;
  float fall = time * speed;
  // place in the box around the eye: the same drop comes back at the top once it left the bottom
  float y = mod(p.y - fall - eye.y + height * 0.5, height);
  vec3 world = vec3(
    mod(p.x + fall * slant + sin(time * 0.9 + p.z) * sway - eye.x + width * 0.5, width),
    y,
    mod(p.z + cos(time * 0.7 + p.x) * sway - eye.z + width * 0.5, width)
  ) + eye - vec3(width, height, width) * 0.5;
  // the top of a streak, up the slant
  world += vec3(-slant, 1.0, 0.0) * streak * tip;
  vec3 away = world - eye;
  // the drops fade at the sides of the box, and none falls inside the vehicle seen from the cab (the same
  // rule as insideCabin in weather.js); the game plane is (x, -z)
  float edge = max(abs(away.x), abs(away.z)) / (width * 0.5);
  fade = 1.0 - smoothstep(0.7, 1.0, edge);
  for (int k = 0; k < CABIN_BOXES; k++) {
    if (k >= boxCount) break;
    vec2 d = vec2(world.x, -world.z) - boxPlace[k].xy;
    float along = dot(d, boxPlace[k].zw);
    float across = boxPlace[k].z * d.y - boxPlace[k].w * d.x;
    if (along >= 0.0 && along <= boxSize[k].x && abs(across) <= boxSize[k].y && world.y <= boxSize[k].z)
      fade = 0.0;
  }
  vec4 view = modelViewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = clamp(pointSize * pixels / max(0.1, -view.z), 1.0, maxPixels);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 colour;
uniform float opacity;
uniform float light;
uniform float roundDot;
varying float fade;

void main() {
  if (fade <= 0.0) discard;
  // a snowflake is a round dot, not the square of its point
  if (roundDot > 0.5 && length(gl_PointCoord - 0.5) > 0.5) discard;
  gl_FragColor = vec4(colour * light, opacity * fade);
}
`;

/**
 * The falling rain or snow of a game, null in dry weather.
 * @param {THREE.Scene} scene @param {import('./weather.js').Weather} weather @param {PrecipitationSettings} p
 * @param {() => number} random
 */
export function createPrecipitation(scene, weather, p, random = Math.random) {
  if (weather === 'dry') return null;
  const rain = weather === 'rain';
  const count = rain ? p.rainDrops : p.snowFlakes;
  const per = rain ? 2 : 1;
  const positions = new Float32Array(count * per * 3);
  const tips = new Float32Array(count * per);
  for (let k = 0; k < count; k++) {
    const x = random() * p.boxWidth,
      y = random() * p.boxHeight,
      z = random() * p.boxWidth;
    for (let v = 0; v < per; v++) {
      positions.set([x, y, z], (k * per + v) * 3);
      tips[k * per + v] = v;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tip', new THREE.BufferAttribute(tips, 1));
  const uniforms = {
    eye: { value: new THREE.Vector3() },
    time: { value: 0 },
    speed: { value: rain ? p.rainSpeed : p.snowSpeed },
    width: { value: p.boxWidth },
    height: { value: p.boxHeight },
    streak: { value: rain ? p.rainLength : 0 },
    slant: { value: rain ? p.rainSlant : 0 },
    sway: { value: rain ? 0 : p.snowSway },
    pointSize: { value: p.snowSize },
    maxPixels: { value: p.snowMaxPixels },
    roundDot: { value: rain ? 0 : 1 },
    pixels: { value: 1 },
    boxCount: { value: 0 },
    boxPlace: { value: Array.from({ length: CABIN_BOXES }, () => new THREE.Vector4()) },
    boxSize: { value: Array.from({ length: CABIN_BOXES }, () => new THREE.Vector3()) },
    colour: { value: new THREE.Color(rain ? p.rainColor : p.snowColor) },
    opacity: { value: rain ? p.rainOpacity : p.snowOpacity },
    light: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: { CABIN_BOXES },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = rain ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
  // the shader places the drops around the eye: the bounding box of the buffer means nothing
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    /**
     * Before drawing a view: the drops around its camera, at the time of the game.
     * @param {THREE.PerspectiveCamera} camera @param {number} time (s)
     * @param {{light: number, cabin: import('./weather.js').CabinBox[], shown: boolean, viewHeight: number}} view
     * brightness of the drops (0..1), bodies of the vehicle the view is inside, whether to draw the drops
     * (not in a tunnel) and the height of the view (px)
     */
    follow(camera, time, view) {
      mesh.visible = view.shown;
      uniforms.eye.value.copy(camera.position);
      uniforms.time.value = time;
      uniforms.light.value = view.light;
      const boxes = view.cabin.slice(0, CABIN_BOXES);
      uniforms.boxCount.value = boxes.length;
      boxes.forEach((box, k) => {
        uniforms.boxPlace.value[k].set(box.x, box.y, Math.cos(box.h), Math.sin(box.h));
        uniforms.boxSize.value[k].set(box.length, box.halfWidth, box.top);
      });
      // a world size at 1 m in pixels: half the view height over the tangent of half the field of view
      uniforms.pixels.value = view.viewHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
    },
  };
}
