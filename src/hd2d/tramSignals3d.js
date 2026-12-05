// @ts-check
/**
 * Drawing of the tram signals (#139): a pole and a black square head at each tram stop line, facing the
 * tram, with one white bar, horizontal at stop and vertical to go (R17 signals). Three instanced draws; the
 * bar is unlit, bright day and night.
 */
import * as THREE from 'three';

export class TramSignalLook {
  /**
   * @param {THREE.Scene} scene @param {readonly import('./tramSignals.js').TramStopLine[]} lines
   * @param {(x: number, y: number) => number} ground height at (x, y)
   * @param {{poleHeight: number, headSize: number}} settings
   */
  constructor(scene, lines, ground, settings) {
    this.lines = lines;
    const pole = settings.poleHeight,
      size = settings.headSize;
    const count = Math.max(1, lines.length);
    const poles = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.12, pole + size, 0.12).translate(0, (pole + size) / 2, 0),
      new THREE.MeshLambertMaterial({ color: '#3b3f44' }),
      count,
    );
    const heads = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, size, size).translate(-0.1, pole + size / 2, 0),
      new THREE.MeshLambertMaterial({ color: '#111214' }),
      count,
    );
    // the bar faces the tram coming along the track: on the -x side of the head (x forward)
    this.bars = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(size * 0.18, size * 0.8).rotateY(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#f4f4f0', toneMapped: false }),
      count,
    );
    this.pole = pole;
    this.size = size;
    this.ground = ground;
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      one = new THREE.Vector3(1, 1, 1);
    lines.forEach((line, i) => {
      q.setFromAxisAngle(UP, line.h);
      m.compose(new THREE.Vector3(line.x, ground(line.x, line.y), -line.y), q, one);
      poles.setMatrixAt(i, m);
      heads.setMatrixAt(i, m);
    });
    /** @type {string[]} state shown by each head, to move only the bars that change */
    this.shown = lines.map(() => '');
    // the bars in place before their bounds are computed: at the origin, the whole draw was culled
    this.update(() => 'stop');
    for (const mesh of [poles, heads, this.bars]) {
      mesh.count = lines.length;
      mesh.castShadow = mesh !== this.bars;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }

  /** Turn the bars to the signals of the moment. @param {(group: number) => 'stop' | 'go'} light */
  update(light) {
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      turn = new THREE.Quaternion(),
      one = new THREE.Vector3(1, 1, 1);
    let changed = false;
    this.lines.forEach((line, i) => {
      const state = light(line.group);
      if (state === this.shown[i]) return;
      this.shown[i] = state;
      changed = true;
      q.setFromAxisAngle(UP, line.h);
      // the bar is drawn upright (go); turned a quarter about the forward axis it lies flat (stop)
      if (state === 'stop') q.multiply(turn.setFromAxisAngle(FORWARD, Math.PI / 2));
      const local = new THREE.Vector3(-0.19, this.pole + this.size / 2, 0).applyQuaternion(
        new THREE.Quaternion().setFromAxisAngle(UP, line.h),
      );
      const z = this.ground(line.x, line.y);
      m.compose(new THREE.Vector3(line.x + local.x, z + local.y, -line.y + local.z), q, one);
      this.bars.setMatrixAt(i, m);
    });
    if (changed) this.bars.instanceMatrix.needsUpdate = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(1, 0, 0);
