// @ts-check
/** The inside of a cabin of the cable car around the eyes of the player, with the marmot across (arcade mode, ADR 0027). */
import * as THREE from 'three';
import { MARMOT, drawMarmot } from './marmot.js';

/** Sizes of the cabin (m), from the eyes: the window in front, its sill, its uprights, and the marmot on the bench. */
const ROOM = {
  ahead: 1.15,
  sill: -0.8,
  bar: 0.06,
  aside: [-0.95, 0.95],
  top: 0.75,
  marmot: 0.5,
  seat: -0.58,
};
const COLOURS = { frame: '#8f2a24', sill: '#54493c' };

export class CabinRoom {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    const frame = new THREE.MeshBasicMaterial({ color: COLOURS.frame, fog: false });
    const wood = new THREE.MeshBasicMaterial({ color: COLOURS.sill, fog: false });
    /** @param {[number, number, number]} size ahead, up, aside @param {[number, number, number]} at @param {THREE.Material} material */
    const box = (size, at, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...at);
      this.group.add(mesh);
    };
    const { ahead, sill, bar, aside, top } = ROOM;
    const tall = top - sill;
    for (const side of aside) box([bar, tall, bar], [ahead, sill + tall / 2, side], frame);
    box([bar, bar, aside[1] - aside[0]], [ahead, top, 0], frame);
    box([0.5, 0.05, 2.4], [ahead, sill, 0], wood);
    this.group.add(marmotPicture());
    scene.add(this.group);
  }

  /** Around the eyes, its window towards `h`. @param {{x: number, y: number, z: number, h: number}} eye */
  show({ x, y, z, h }) {
    this.group.visible = true;
    this.group.position.set(x, z, -y);
    this.group.rotation.y = h;
  }

  hide() {
    this.group.visible = false;
  }
}

/** The marmot with its bag of nuts, turned to the player. */
function marmotPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MARMOT.side;
  drawMarmot(/** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')), 0, MARMOT.side, 1, 'nuts');
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  const picture = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.marmot, ROOM.marmot),
    new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, fog: false }),
  );
  picture.position.set(ROOM.ahead - 0.15, ROOM.seat + ROOM.marmot / 2, -0.5);
  picture.rotation.y = -Math.PI / 2;
  return picture;
}
