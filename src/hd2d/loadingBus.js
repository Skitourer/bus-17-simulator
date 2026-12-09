// @ts-check
/**
 * The vehicle of the player shown on the loading screen, in 3D from three-quarters front, with its line on
 * the destination sign: the bus with its number, or the tram with its letter. Drawn once in a small picture
 * scaled up without smoothing (HD-2D look); its own WebGL context is released when the game starts.
 */
import * as THREE from 'three';
import { makeBus } from './bus3d.js';
import { makeTram } from './tram3d.js';
import { loadingBusView } from './loading.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */

/**
 * Draw `parts` (vehicle frame: +X forward, +Y up, +Z door side) in `canvas`; returns the function that
 * releases the picture.
 * @param {HTMLCanvasElement} canvas @param {Settings} S @param {THREE.Object3D[]} parts
 * @param {{front: number, back: number, width: number, height: number}} extent along X and size (m)
 */
function draw(canvas, S, parts, extent) {
  const p = S.loadingBus;
  const width = Math.round(p.pixelWidth);
  const height = Math.round((width * 9) / 16);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#dfe9ff', '#5a5f52', 1.6));
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2);
  sun.position.set(20, 30, 25);
  scene.add(sun, ...parts);
  const view = loadingBusView(extent, p);
  const camera = new THREE.PerspectiveCamera(p.fieldOfView, width / height, 0.5, 300);
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  renderer.render(scene, camera);
  return () => {
    renderer.dispose();
    renderer.forceContextLoss();
  };
}

/**
 * The bus of the player, with its line number.
 * @param {HTMLCanvasElement} canvas @param {import('./trailer.js').BusGeometry} B @param {Settings} S
 * @param {string} lineNumber
 */
export function showLoadingBus(canvas, B, S, lineNumber) {
  const bus = makeBus(B, S.lights, S.camera, S.indicators, lineNumber);
  const parts = [bus.group];
  const t = B.trailer;
  if (bus.trailer && t) {
    // rear body straight behind the front one, hinged at the joint
    bus.trailer.group.position.x = -t.hitchOffset;
    parts.push(bus.trailer.group);
  }
  const back = t ? -t.hitchOffset - t.trailerWheelbase - t.trailerRearOverhang : -B.rearOverhang;
  return draw(canvas, S, parts, {
    front: B.bodyLength - B.rearOverhang,
    back,
    width: B.bodyWidth,
    height: B.bodyHeight,
  });
}

/**
 * The tram of the player, its modules in a straight line, with the letter of its line.
 * @param {HTMLCanvasElement} canvas @param {import('./tram3d.js').TramBus} geometry @param {Settings} S
 * @param {{id: string, color: string}} line
 */
export function showLoadingTram(canvas, geometry, S, line) {
  const tram = makeTram(geometry, S, line);
  const { modules, gap } = geometry.tram;
  // module frame: origin at the back of the module; each one behind the previous, a bellows gap apart
  let back = 0;
  tram.others.forEach((group, k) => {
    back -= modules[k + 1] + gap;
    group.position.x = back;
  });
  // framed on the first two modules, so that the letter of the line can be read; the rest trails behind
  return draw(canvas, S, [tram.group, ...tram.others], {
    front: modules[0],
    back: modules.length > 1 ? -(modules[1] + gap) : 0,
    width: geometry.bodyWidth,
    height: S.tramCar.bodyHeight,
  });
}
