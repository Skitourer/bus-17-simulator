import { describe, expect, it } from 'vitest';
import {
  PAD_BINDINGS,
  UNBOUND,
  assignPads,
  combineInput,
  deadZone,
  firstPressed,
  padBindingsWith,
  padChanges,
  padConflict,
  padDrive,
  padRunning,
  padWalk,
  padLabel,
  padLook,
  padPlaceholders,
  padState,
} from '../../src/common/gamepad.js';
import { NO_INPUT } from './fixtures.js';

const P = { stickDeadZone: 0.2, triggerDeadZone: 0.1, steerCurve: 1 };

/** A gamepad state with these button values and axes. @param {Record<number, number>} [buttons] @param {number[]} [axes] */
function pad(buttons = {}, axes = [0, 0, 0, 0]) {
  const values = Array.from({ length: 17 }, (_, i) => buttons[i] ?? 0);
  return { buttons: values, axes };
}

describe('padState', () => {
  const browserPad = (/** @type {string} */ mapping, connected = true) => ({
    mapping,
    connected,
    buttons: [
      { value: 0, pressed: true },
      { value: 0.3, pressed: false },
    ],
    axes: [0.5, -1],
  });

  it('reads a standard gamepad, a pressed digital button counting as pressed', () => {
    expect(padState(browserPad('standard'))).toEqual({ buttons: [0.5, 0.3], axes: [0.5, -1] });
  });

  it('ignores a missing, disconnected or non-standard gamepad', () => {
    expect(padState(null)).toBeNull();
    expect(padState(browserPad('standard', false))).toBeNull();
    expect(padState(browserPad(''))).toBeNull();
  });
});

describe('deadZone', () => {
  it('ignores the centre and stretches the rest to the full range', () => {
    expect(deadZone(0.1, 0.2)).toBe(0);
    expect(deadZone(-0.2, 0.2)).toBe(0);
    expect(deadZone(0.6, 0.2)).toBeCloseTo(0.5);
    expect(deadZone(-1, 0.2)).toBeCloseTo(-1);
  });
});

describe('padWalk (#205)', () => {
  /** @param {number} x @param {number} y */
  const stick = (x, y) => ({ buttons: [], axes: [x, y, 0, 0] });

  it('walks forward with the stick pushed up, back with it pulled down', () => {
    expect(padWalk(stick(0, -1), P)).toEqual({ move: { up: 1, down: 0, left: 0, right: 0 }, turn: 0 });
    expect(padWalk(stick(0, 1), P).move.down).toBe(1);
  });

  it('turns the walker with the stick pushed across, never steps aside (owner, 2026-12-21)', () => {
    expect(padWalk(stick(-1, 0), P)).toEqual({ move: { up: 0, down: 0, left: 0, right: 0 }, turn: -1 });
    expect(padWalk(stick(1, 0), P).turn).toBe(1);
  });

  it('ignores a stick resting in its dead zone, in every direction', () => {
    expect(padWalk(stick(0.14, -0.14), P)).toEqual({ move: { up: 0, down: 0, left: 0, right: 0 }, turn: 0 });
  });

  it('walks and turns at once on a diagonal, within the unit disc', () => {
    const walk = padWalk(stick(0.8, -0.8), P);
    expect(Math.hypot(Number(walk.move.up), walk.turn)).toBeCloseTo(1);
    expect(walk.move.up).toBeCloseTo(walk.turn);
    expect(padWalk(stick(0, -0.6), P).move.up).toBeCloseTo(0.5);
  });
});

describe('padRunning (#205)', () => {
  it('starts and stops running with a press of the run button', () => {
    expect(padRunning(false, true, true)).toBe(true);
    expect(padRunning(true, true, true)).toBe(false);
  });

  it('keeps running while the stick is pushed, stops once it rests', () => {
    expect(padRunning(true, false, true)).toBe(true);
    expect(padRunning(true, false, false)).toBe(false);
    expect(padRunning(false, false, true)).toBe(false);
  });

  it('runs on the press of the left stick, which the wipers of the driver share', () => {
    expect(PAD_BINDINGS.run).toBe(PAD_BINDINGS.wipers);
    expect(padLabel(PAD_BINDINGS.run)).toBe('LS');
    expect(padConflict(PAD_BINDINGS, 'run', PAD_BINDINGS.wipers)).toBeNull();
    // both are the pedestrian's: they never share a button
    expect(padConflict(PAD_BINDINGS, 'run', PAD_BINDINGS.stopRequest)).toBe('stopRequest');
    expect(padConflict(PAD_BINDINGS, 'run', PAD_BINDINGS.doors)).toBe('doors');
  });
});

describe('padDrive', () => {
  it('presses the pedals as far as the triggers', () => {
    const input = padDrive(pad({ 7: 0.55, 6: 0.05 }), PAD_BINDINGS, P);
    expect(input.up).toBeCloseTo(0.5);
    expect(input.down).toBe(0);
  });

  it('turns the wheel with the left stick, finer near the centre with a curve', () => {
    expect(padDrive(pad({}, [-0.6, 0]), PAD_BINDINGS, P)).toMatchObject({ right: 0 });
    expect(Number(padDrive(pad({}, [-0.6, 0]), PAD_BINDINGS, P).left)).toBeCloseTo(0.5);
    const curved = padDrive(pad({}, [0.6, 0]), PAD_BINDINGS, { ...P, steerCurve: 2 });
    expect(Number(curved.right)).toBeCloseTo(0.25);
  });

  it('turns fully with the D-pad', () => {
    expect(padDrive(pad({ 14: 1 }), PAD_BINDINGS, P)).toMatchObject({ left: 1, right: 0 });
  });

  it('follows the changed buttons', () => {
    const bindings = padBindingsWith({ accelerate: 0 });
    expect(padDrive(pad({ 0: 1 }), bindings, P).up).toBe(1);
  });
});

describe('padLook', () => {
  it('reads the right stick', () => {
    const look = padLook(pad({}, [0, 0, 0.6, -0.1]), P);
    expect(look.x).toBeCloseTo(0.5);
    expect(look.y).toBe(0);
  });
});

describe('padChanges', () => {
  it('fires an action once when its button goes down, and tells when it goes up', () => {
    const doorsDown = pad({ [PAD_BINDINGS.doors]: 1 });
    expect(padChanges(null, doorsDown, PAD_BINDINGS)).toEqual({ pressed: ['doors'], released: [] });
    expect(padChanges(doorsDown, doorsDown, PAD_BINDINGS)).toEqual({ pressed: [], released: [] });
    expect(padChanges(doorsDown, pad(), PAD_BINDINGS)).toEqual({ pressed: [], released: ['doors'] });
  });

  it('never fires an action bound to no button, until the player binds one', () => {
    expect(PAD_BINDINGS.headlights).toBe(UNBOUND);
    const every = pad(Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i, 1])));
    expect(padChanges(null, every, PAD_BINDINGS).pressed).not.toContain('headlights');
    const bound = padBindingsWith({ headlights: 16 });
    expect(padChanges(null, pad({ 16: 1 }), bound).pressed).toEqual(['headlights']);
  });

  it('leaves the pedals and the wheel to padDrive', () => {
    expect(padChanges(null, pad({ 7: 1, 14: 1 }), PAD_BINDINGS).pressed).toEqual([]);
  });
});

describe('firstPressed', () => {
  it('finds the button that just went down', () => {
    expect(firstPressed(pad({ 2: 1 }), pad({ 2: 1, 5: 1 }))).toBe(5);
    expect(firstPressed(null, pad({ 3: 0.8 }))).toBe(3);
    expect(firstPressed(pad({ 2: 1 }), pad({ 2: 1 }))).toBeNull();
  });
});

describe('bindings', () => {
  it('replaces the changed buttons only', () => {
    const bindings = padBindingsWith({ horn: 11 });
    expect(bindings.horn).toBe(11);
    expect(bindings.doors).toBe(PAD_BINDINGS.doors);
  });

  it('finds the action already on a button', () => {
    expect(padConflict(PAD_BINDINGS, 'horn', PAD_BINDINGS.doors)).toBe('doors');
    expect(padConflict(PAD_BINDINGS, 'doors', PAD_BINDINGS.doors)).toBeNull();
    expect(padConflict(PAD_BINDINGS, 'horn', 16)).toBeNull();
    expect(padConflict(PAD_BINDINGS, 'horn', 10)).toBe('wipers');
    expect(padConflict(PAD_BINDINGS, 'horn', 11)).toBe('resetView');
  });

  it('lets the stop request of the passenger share the horn button of the driver (#205)', () => {
    expect(PAD_BINDINGS.stopRequest).toBe(PAD_BINDINGS.horn);
    expect(padConflict(PAD_BINDINGS, 'stopRequest', PAD_BINDINGS.horn)).toBeNull();
    expect(padConflict(PAD_BINDINGS, 'horn', PAD_BINDINGS.stopRequest)).toBeNull();
    // the pedestrian also uses the doors button: the stop request cannot take it
    expect(padConflict(PAD_BINDINGS, 'stopRequest', PAD_BINDINGS.doors)).toBe('doors');
    // a driving action only, on a button of its own: shared too
    expect(padConflict(PAD_BINDINGS, 'stopRequest', PAD_BINDINGS.guidance)).toBeNull();
    const moved = padBindingsWith({ stopRequest: PAD_BINDINGS.guidance });
    expect(padChanges(null, pad({ [PAD_BINDINGS.guidance]: 1 }), moved).pressed).toEqual([
      'guidance',
      'stopRequest',
    ]);
  });

  it('keeps the stop request off the camera button, which the pedestrian uses for its eye-level view', () => {
    expect(padConflict(PAD_BINDINGS, 'stopRequest', PAD_BINDINGS.camera)).toBe('camera');
  });

  it('names the buttons as printed on an Xbox gamepad', () => {
    expect(padLabel(0)).toBe('A');
    expect(padLabel(7)).toBe('RT');
    expect(padLabel(20)).toBe('20');
    expect(padLabel(UNBOUND)).toBe('—');
    const labels = padPlaceholders(PAD_BINDINGS);
    expect(labels.padDoors).toBe('A');
    expect(labels.padAccelerate).toBe('RT');
    expect(labels.padSteer).toBe('LS / ✚← ✚→');
    expect(labels.padGuidance).toBe('✚↑');
    expect(labels.padStopRequest).toBe('X');
  });
});

describe('combineInput', () => {
  it('keeps the stronger of the keyboard and the gamepad', () => {
    const keys = { ...NO_INPUT, up: true };
    expect(combineInput(keys, null)).toBe(keys);
    expect(combineInput(keys, { up: 0.2, down: 0.4, left: 0, right: 0.7 })).toEqual({
      up: 1,
      down: 0.4,
      left: 0,
      right: 0.7,
    });
  });
});

describe('assignPads (#51)', () => {
  it('gives the gamepad of a single player to that player', () => {
    expect([...assignPads(new Map(), [2], 1, 1)]).toEqual([[2, 0]]);
    expect([...assignPads(new Map(), [0, 1], 1, 1)]).toEqual([[0, 0]]);
  });

  it('serves the players without keys first, then the others in order', () => {
    expect([...assignPads(new Map(), [0, 1, 2], 3, 2)]).toEqual([
      [0, 2],
      [1, 0],
      [2, 1],
    ]);
    expect([...assignPads(new Map(), [0], 2, 2)]).toEqual([[0, 0]]);
  });

  it('keeps the player of a gamepad while it stays connected', () => {
    const before = new Map([
      [0, 2],
      [1, 0],
    ]);
    // gamepad 0 unplugged, then a new one: it takes the player left without a gamepad
    const after = assignPads(before, [1], 3, 2);
    expect([...after]).toEqual([[1, 0]]);
    expect([...assignPads(after, [1, 3], 3, 2)]).toEqual([
      [1, 0],
      [3, 2],
    ]);
  });

  it('drops the players who left the game', () => {
    expect([...assignPads(new Map([[0, 3]]), [0], 2, 2)]).toEqual([[0, 0]]);
  });
});
