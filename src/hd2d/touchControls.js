// @ts-check
/**
 * Touch controls on the screen of a phone (#281): a steering slider on the left, the brake and the
 * accelerator on the right, driven with Pointer Events, several fingers at once. Shown on touch screens only:
 * from the start when the main pointer is coarse, else from the first touch.
 */
import { touchDrive, touchLayout } from '../common/touch.js';

/** @typedef {import('../common/touch.js').TouchZone} TouchZone */

export class TouchControls {
  /**
   * @param {HTMLElement} root the `#touch` element, holding one `[data-zone]` child per control
   * @param {import('../common/touch.js').TouchSettings} p
   */
  constructor(root, p) {
    this.root = root;
    this.p = p;
    /** fingers down on a control, by pointer id, in the order they came down @type {Map<number, {zone: TouchZone, x0: number, dx: number}>} */
    this.fingers = new Map();
    this.knob = /** @type {HTMLElement | null} */ (root.querySelector('.knob'));
    for (const element of root.querySelectorAll('[data-zone]'))
      this.listen(/** @type {HTMLElement} */ (element));
    addEventListener('resize', () => this.place());
    if (matchMedia('(pointer: coarse)').matches) this.show();
    else
      addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') this.show();
      });
  }

  /** Show the controls and lay them out. */
  show() {
    if (!this.root.hidden) return;
    this.root.hidden = false;
    this.place();
  }

  /** Place each control from the screen size. */
  place() {
    const rects = touchLayout(innerWidth, innerHeight, this.p);
    for (const element of this.root.querySelectorAll('[data-zone]')) {
      const el = /** @type {HTMLElement} */ (element);
      const r = rects[/** @type {TouchZone} */ (el.dataset.zone)];
      Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
  }

  /**
   * A control follows the fingers that come down on it, even when they slide off it (pointer capture).
   * @param {HTMLElement} element
   */
  listen(element) {
    const zone = /** @type {TouchZone} */ (element.dataset.zone);
    element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      element.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { zone, x0: e.clientX, dx: 0 });
      this.redraw();
    });
    element.addEventListener('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      finger.dx = e.clientX - finger.x0;
      this.redraw();
    });
    const lift = (/** @type {PointerEvent} */ e) => {
      this.fingers.delete(e.pointerId);
      this.redraw();
    };
    element.addEventListener('pointerup', lift);
    element.addEventListener('pointercancel', lift);
  }

  /** What the fingers ask of the vehicle, or null while no finger is on a control. */
  input() {
    if (!this.fingers.size) return null;
    return touchDrive([...this.fingers.values()], this.p);
  }

  /** Pressed pedals lit, the steering knob where the wheel is. */
  redraw() {
    const fingers = [...this.fingers.values()];
    for (const element of this.root.querySelectorAll('[data-zone]')) {
      const el = /** @type {HTMLElement} */ (element);
      el.classList.toggle(
        'pressed',
        fingers.some((f) => f.zone === el.dataset.zone),
      );
    }
    const drive = touchDrive(fingers, this.p);
    const steer = Number(drive.right) - Number(drive.left);
    if (this.knob) this.knob.style.transform = `translateX(${steer * this.p.steerTravel}px)`;
  }
}
