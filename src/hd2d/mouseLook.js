// @ts-check
/**
 * The mouse captured by the game view, as in an action game (#205, ADR 0022): a click on the view captures
 * it (pointer lock), its moves turn the pedestrian and its view, Esc gives it back to the page.
 */
export class MouseLook {
  /** @param {HTMLElement} element the game view */
  constructor(element) {
    this.element = element;
    /** how far the captured mouse moved since the last frame read it (px, right and down > 0) */
    this.moved = { x: 0, y: 0 };
    element.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.moved.x += e.movementX;
      this.moved.y += e.movementY;
    });
  }

  /** Whether the mouse is captured by the view. */
  get locked() {
    return document.pointerLockElement === this.element;
  }

  /** Capture the mouse (after a click: browsers ask for a gesture of the player). */
  capture() {
    if (this.locked) return;
    // a browser refuses it right after Esc released it, or without a click: the next click tries again
    Promise.resolve(this.element.requestPointerLock()).catch((error) =>
      console.info('mouse not captured', error),
    );
  }

  /** Give the mouse back to the page. */
  release() {
    if (this.locked) document.exitPointerLock();
  }

  /** The moves of the captured mouse since the last call (px). */
  take() {
    const moved = this.moved;
    this.moved = { x: 0, y: 0 };
    return moved;
  }
}
