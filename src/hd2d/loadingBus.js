// @ts-check
/**
 * The bus of the player shown on the loading screen, in 3D from three-quarters front, drawn once in a small
 * picture scaled up without smoothing (HD-2D look). Its own WebGL context is released when the game starts.
 */
import * as THREE from 'three';
import { makeBus } from './bus3d.js';
import { loadingBusView } from './loading.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */

/**
 * Draw the bus with its line number in `canvas`; returns the function that releases it.
 * @param {HTMLCanvasElement} canvas @param {import('./trailer.js').BusGeometry} B @param {Settings} S
 * @param {string} lineNumber
 */
export function showLoadingBus(canvas, B, S, lineNumber) {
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
  scene.add(sun);
  const bus = makeBus(B, S.lights, S.camera, S.indicators, lineNumber);
  scene.add(bus.group);
  const t = B.trailer;
  if (bus.trailer && t) {
    // rear body straight behind the front one, hinged at the joint
    bus.trailer.group.position.x = -t.hitchOffset;
    scene.add(bus.trailer.group);
  }
  const back = t ? -t.hitchOffset - t.trailerWheelbase - t.trailerRearOverhang : -B.rearOverhang;
  const view = loadingBusView(
    { front: B.bodyLength - B.rearOverhang, back, width: B.bodyWidth, height: B.bodyHeight },
    p,
  );
  const camera = new THREE.PerspectiveCamera(p.fieldOfView, width / height, 0.5, 200);
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  renderer.render(scene, camera);
  return () => {
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
