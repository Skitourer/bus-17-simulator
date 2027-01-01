// @ts-check
/**
 * Touch controls on the screen of a phone (#281): a steering slider and two pedals for a bus, a lever for a
 * tram, and buttons for the doors, horn or gong, camera, pause, minimap and fullscreen. Pointer Events,
 * several fingers at once. Shown on touch screens only: from the start when the main pointer is coarse,
 * else from the first touch; the page then gets the `touch` class, which lays the HUD out around them.
 * The HUD is also scaled down, and made compact, on short screens, touch or not. On foot (#205), a walking
 * stick on the left and a zone to look around from on the right take the place of the driving controls; in
 * the arcade mode (ADR 0027), the player goes from one to the other.
 */
import {
  hudScale,
  leverFromY,
  stickFromSlide,
  touchDrive,
  touchLayout,
  walkLayout,
} from '../common/touch.js';
import { runsFromSlide } from '../common/run.js';

/** @typedef {import('../common/touch.js').TouchZone | import('../common/touch.js').WalkZone} TouchZone */
/** @typedef {import('../common/touch.js').TouchButton} TouchButton */
/** @typedef {import('../common/touch.js').Rect} Rect */
/** @typedef {'bus' | 'tram' | 'walk' | 'car'} TouchVehicle */

export class TouchControls {
  /**
   * @param {HTMLElement} root the `#touch` element: one `[data-zone]` child per control, one `[data-action]`
   * button per action
   * @param {import('../common/touch.js').TouchSettings} p
   * @param {import('../common/lever.js').LeverSettings} leverSettings neutral notch of the tram lever
   * @param {TouchVehicle} vehicle what the player drives, or 'walk' for the pedestrian
   * @param {(action: Exclude<TouchButton, 'fullscreen'>, down: boolean) => void} onAction a button goes
   * down, or up again
   */
  constructor(root, p, leverSettings, vehicle, onAction) {
    this.root = root;
    this.p = p;
    this.leverSettings = leverSettings;
    this.onAction = onAction;
    this.vehicle = vehicle;
    root.dataset.vehicle = vehicle;
    /** the walking stick pushed beyond its circle runs (arcade mode, ADR 0027) */
    this.canRun = false;
    /** how far the fingers on the look zone slid since the last frame read it (px) */
    this.looked = { x: 0, y: 0 };
    /** fingers down on a control, by pointer id, in the order they came down @type {Map<number, {zone: TouchZone, x0: number, y0: number, dx: number, dy: number}>} */
    this.fingers = new Map();
    /** tram lever position under the finger on it, -1 full brake to 1 full traction; null with no finger */
    this.leverFinger = /** @type {number | null} */ (null);
    /** position of the tram lever drawn, which springs back to neutral once the finger lifts */
    this.lever = 0;
    /** @type {Partial<Record<string, Rect>>} */
    this.rects = {};
    /** where each finger was at its last move, by pointer id @type {Map<number, {x: number, y: number}>} */
    this.lastLook = new Map();
    /** largest size of the speed panel or the cab dashboard seen on screen (each shows in its views) */
    this.speedSize = { w: 0, h: 0 };
    for (const element of root.querySelectorAll('[data-zone]'))
      this.listen(/** @type {HTMLElement} */ (element));
    for (const element of root.querySelectorAll('[data-action]'))
      this.button(/** @type {HTMLElement} */ (element));
    const fullscreen = /** @type {HTMLElement | null} */ (root.querySelector('[data-action=fullscreen]'));
    // iPhone Safari has no fullscreen for pages; its button would do nothing
    if (fullscreen) fullscreen.hidden = !document.fullscreenEnabled;
    this.scale();
    addEventListener('resize', () => {
      this.scale();
      if (!this.root.hidden) this.place();
    });
    if (matchMedia('(pointer: coarse)').matches) this.show();
    else
      addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') this.show();
      });
  }

  /**
   * Scale of the HUD for the height of the screen, as the `--hud-scale` CSS variable; the compact HUD on a
   * touch screen or a short one.
   */
  scale() {
    document.documentElement.style.setProperty('--hud-scale', String(hudScale(innerHeight, this.p)));
    document.body.classList.toggle('compact', !this.root.hidden || innerHeight < this.p.compactHeight);
  }

  /**
   * The controls of another way to move: the pedestrian takes a car or gets out of it. The fingers still
   * down on the controls that go away are forgotten.
   * @param {TouchVehicle} vehicle
   */
  setVehicle(vehicle) {
    this.vehicle = vehicle;
    this.root.dataset.vehicle = vehicle;
    this.fingers.clear();
    this.lastLook.clear();
    this.redraw();
    if (!this.root.hidden) this.place();
  }

  /** Show the controls and lay them and the HUD out. */
  show() {
    if (!this.root.hidden) return;
    this.root.hidden = false;
    document.body.classList.add('touch');
    // the minimap starts folded into its button: on a phone it would hide too much of the street
    document.getElementById('map')?.classList.replace('small', 'hidden');
    this.scale();
    this.place();
  }

  /** Place each control from the screen size, around the HUD; the minimap through CSS variables. */
  place() {
    const header = document.querySelector('.seat .syn');
    // the speed panel outside, the dashboard in the cab views: whichever shows, the larger is kept
    for (const panel of document.querySelectorAll('.seat .speed, .seat .cab .dash')) {
      const r = panel.getBoundingClientRect();
      if (r.width)
        this.speedSize = { w: Math.max(r.width, this.speedSize.w), h: Math.max(r.height, this.speedSize.h) };
    }
    const top = header?.getBoundingClientRect().bottom ?? 0;
    /** @type {Record<string, Rect>} */
    const rects =
      this.vehicle === 'walk'
        ? walkLayout(innerWidth, innerHeight, this.p, { top })
        : touchLayout(innerWidth, innerHeight, this.p, { top, speed: this.speedSize });
    // the driver of a car gets out with the button where a bus has its doors
    if (this.vehicle === 'car') rects.action = rects.doors;
    this.rects = rects;
    for (const element of this.root.querySelectorAll('[data-zone], [data-action]')) {
      const el = /** @type {HTMLElement} */ (element);
      // the controls of the other layout stay hidden, unplaced
      const r = rects[el.dataset.zone ?? el.dataset.action ?? ''];
      if (r)
        Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
    const style = document.documentElement.style;
    for (const [name, value] of Object.entries(rects.minimap))
      style.setProperty(`--touch-map-${name}`, `${value}px`);
    if (rects.speed) style.setProperty('--touch-speed-x', `${rects.speed.x}px`);
    for (const [name, value] of Object.entries(rects.camReset))
      style.setProperty(`--touch-reset-${name}`, `${value}px`);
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
      this.fingers.set(e.pointerId, { zone, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
      this.lastLook.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.follow(zone, e);
    });
    element.addEventListener('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      finger.dx = e.clientX - finger.x0;
      finger.dy = e.clientY - finger.y0;
      // the look zone turns by each move of the finger, not by its distance from where it came down
      const last = this.lastLook.get(e.pointerId);
      if (zone === 'look' && last) {
        this.looked.x += e.clientX - last.x;
        this.looked.y += e.clientY - last.y;
      }
      this.lastLook.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.follow(zone, e);
    });
    const lift = (/** @type {PointerEvent} */ e) => {
      this.fingers.delete(e.pointerId);
      this.lastLook.delete(e.pointerId);
      if (zone === 'lever' && ![...this.fingers.values()].some((f) => f.zone === 'lever'))
        this.leverFinger = null;
      this.redraw();
    };
    element.addEventListener('pointerup', lift);
    element.addEventListener('pointercancel', lift);
    // a control hidden under the finger (a board opens) never hears it go up
    element.addEventListener('lostpointercapture', lift);
  }

  /**
   * The lever is asked where the finger is; every control is drawn again.
   * @param {TouchZone} zone @param {PointerEvent} e
   */
  follow(zone, e) {
    const lever = this.rects.lever;
    if (zone === 'lever' && lever) this.leverFinger = leverFromY(e.clientY, lever, this.leverSettings);
    this.redraw();
  }

  /**
   * A button runs its action when the finger comes down, and tells when it is lifted (the horn is held).
   * @param {HTMLElement} element
   */
  button(element) {
    const action = /** @type {TouchButton} */ (element.dataset.action);
    element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      element.setPointerCapture(e.pointerId);
      element.classList.add('pressed');
      if (action === 'fullscreen') toggleFullscreen();
      else this.onAction(action, true);
    });
    const lift = () => {
      if (!element.classList.contains('pressed')) return;
      element.classList.remove('pressed');
      if (action !== 'fullscreen') this.onAction(action, false);
    };
    element.addEventListener('pointerup', lift);
    element.addEventListener('pointercancel', lift);
  }

  /** What the fingers on the pedals and the wheel ask of the vehicle, or null with no finger down. */
  input() {
    if (!this.fingers.size) return null;
    return touchDrive([...this.fingers.values()], this.p);
  }

  /**
   * What the thumb on the walking stick asks of the pedestrian (#205): forward and back, steps aside, each 0
   * to 1; null with no thumb on it.
   * @returns {import('../common/types.js').DriveInput | null}
   */
  walkInput() {
    const thumb = [...this.fingers.values()].filter((f) => f.zone === 'stick').at(-1);
    if (!thumb) return null;
    const { forward, strafe } = stickFromSlide(thumb.dx, thumb.dy, this.p);
    return {
      up: Math.max(0, forward),
      down: Math.max(0, -forward),
      left: Math.max(0, -strafe),
      right: Math.max(0, strafe),
    };
  }

  /** Whether the thumb on the walking stick asks to run. */
  walkRuns() {
    const thumb = [...this.fingers.values()].filter((f) => f.zone === 'stick').at(-1);
    return this.canRun && thumb !== undefined && runsFromSlide(thumb.dx, thumb.dy, this.p);
  }

  /** How far the fingers slid on the look zone since the last call (px, right and down > 0). */
  takeLook() {
    const looked = this.looked;
    this.looked = { x: 0, y: 0 };
    return looked;
  }

  /**
   * The lever knob at the position of the tram lever, each frame, as it follows the finger or springs back.
   * @param {number} position -1 full brake to 1 full traction
   */
  showLever(position) {
    if (position === this.lever || this.root.hidden) return;
    this.lever = position;
    this.redraw();
  }

  /** Pressed pedals lit, the steering knob where the wheel is, the lever knob at its position. */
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
    const knob = /** @type {HTMLElement | null} */ (this.root.querySelector('[data-zone=steer] .knob'));
    if (knob) knob.style.transform = `translateX(${steer * this.p.steerTravel}px)`;
    // the stick knob follows the thumb, as far as the slide that walks at full speed
    const thumb = fingers.filter((f) => f.zone === 'stick').at(-1);
    const stick = /** @type {HTMLElement | null} */ (this.root.querySelector('[data-zone=stick] .knob'));
    if (stick) {
      const length = thumb ? Math.hypot(thumb.dx, thumb.dy) : 0;
      const farthest = this.p.stickTravel * (this.canRun ? this.p.stickRun : 1);
      const k = length > farthest ? farthest / length : 1;
      stick.parentElement?.classList.toggle('running', this.walkRuns());
      stick.style.transform = thumb ? `translate(${thumb.dx * k}px, ${thumb.dy * k}px)` : '';
    }
    const handle = /** @type {HTMLElement | null} */ (this.root.querySelector('[data-zone=lever] .knob'));
    const lever = this.rects.lever;
    if (handle && lever)
      handle.style.transform = `translateY(${(-this.lever * (lever.h - handle.offsetHeight)) / 2}px)`;
    this.root.classList.toggle('traction', this.lever > 0);
    this.root.classList.toggle('braking', this.lever < 0);
  }
}

/** Fullscreen and landscape for the game, or back to the page. */
function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
    return;
  }
  void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() =>
    // most browsers lock the orientation only in fullscreen, and some never (they keep the rotation hint)
    screen.orientation?.lock?.('landscape').catch(() => undefined),
  );
}
