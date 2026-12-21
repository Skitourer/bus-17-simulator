// @ts-check
import { describe, expect, it } from 'vitest';
import {
  BINDINGS,
  SEAT_ACTIONS,
  SECOND_SEAT,
  guessLayout,
  isAction,
  keyLabel,
  keyPlaceholders,
  seatBindings,
  seatOfKey,
  seatPlaceholders,
} from '../../src/common/keys.js';

/** @param {string} code */
const named = (code) => ({ Space: 'Espace', ShiftLeft: 'Maj', ShiftRight: 'Maj' })[code];

describe('isAction', () => {
  it('binds physical keys, whatever the layout', () => {
    expect(isAction('accelerate', 'KeyW')).toBe(true);
    expect(isAction('accelerate', 'ArrowUp')).toBe(true);
    expect(isAction('accelerate', 'KeyZ')).toBe(false);
    expect(isAction('doors', 'Space', { ...BINDINGS, doors: ['KeyO'] })).toBe(false);
  });

  it('gives every action at least one key, and no key to two driving actions', () => {
    for (const codes of Object.values(BINDINGS)) expect(codes.length).toBeGreaterThan(0);
    const driving = [...BINDINGS.accelerate, ...BINDINGS.brake, ...BINDINGS.left, ...BINDINGS.right];
    expect(new Set(driving).size).toBe(driving.length);
  });
});

describe('guessLayout', () => {
  it('guesses AZERTY for French from France and Belgium only', () => {
    expect(guessLayout(['fr-FR', 'en'])).toBe('azerty');
    expect(guessLayout(['fr'])).toBe('azerty');
    expect(guessLayout(['fr-BE'])).toBe('azerty');
    expect(guessLayout(['fr-CA'])).toBe('qwerty');
    expect(guessLayout(['fr-CH'])).toBe('qwertz');
    expect(guessLayout(['de-DE'])).toBe('qwertz');
    expect(guessLayout(['en-GB'])).toBe('qwerty');
    expect(guessLayout([])).toBe('qwerty');
  });
});

describe('keyLabel', () => {
  it('prefers the browser layout map', () => {
    const map = new Map([['KeyW', 'z']]);
    expect(keyLabel('KeyW', map, 'qwerty', named)).toBe('Z');
  });

  it('falls back on the guessed layout, then on the QWERTY name', () => {
    expect(keyLabel('KeyW', null, 'azerty', named)).toBe('Z');
    expect(keyLabel('KeyA', new Map(), 'azerty', named)).toBe('Q');
    expect(keyLabel('KeyW', null, 'qwerty', named)).toBe('W');
    expect(keyLabel('KeyZ', null, 'qwertz', named)).toBe('Y');
    expect(keyLabel('Digit1', null, 'qwerty', named)).toBe('1');
    expect(keyLabel('Backquote', null, 'qwerty', named)).toBe('Backquote');
    // the second player's headlight key, printed differently on each layout
    expect(keyLabel('Backslash', null, 'qwerty', named)).toBe('\\');
    expect(keyLabel('Backslash', null, 'azerty', named)).toBe('*');
    expect(keyLabel('Backslash', null, 'qwertz', named)).toBe('#');
  });

  it('draws the arrows and names the other keys', () => {
    expect(keyLabel('ArrowLeft', null, 'qwerty', named)).toBe('←');
    expect(keyLabel('Space', null, 'qwerty', named)).toBe('Espace');
  });
});

describe('keyPlaceholders', () => {
  it('fills the help texts for an AZERTY keyboard', () => {
    const keys = keyPlaceholders((code) => keyLabel(code, null, 'azerty', named));
    expect(keys.keyAccelerate).toBe('Z / ↑');
    expect(keys.keySteer).toBe('Q D / ← →');
    expect(keys.keyMove).toBe('ZQSD / ↑←↓→');
    expect(keys.keyDoors).toBe('Espace');
    expect(keys.keyTurbo).toBe('Maj'); // both Shift keys, one label
  });

  it('fills the help texts for a QWERTY keyboard', () => {
    const keys = keyPlaceholders((code) => keyLabel(code, null, 'qwerty', named));
    expect(keys.keySteer).toBe('A D / ← →');
    expect(keys.keyMove).toBe('WASD / ↑←↓→');
  });
});

describe('seatBindings (#51)', () => {
  it('gives every key of its actions to a single player', () => {
    const [seat, ...others] = seatBindings(BINDINGS, 1);
    expect(others).toEqual([]);
    expect(seat.accelerate).toEqual(['KeyW', 'ArrowUp']);
    expect(seat.doors).toEqual(['Space']);
    expect(Object.keys(seat)).toEqual([...SEAT_ACTIONS]);
  });

  it('gives the main keys to the first player and the arrows to the second one', () => {
    const seats = seatBindings(BINDINGS, 4);
    expect(seats).toHaveLength(2);
    expect(seats[0].accelerate).toEqual(['KeyW']);
    expect(seats[0].left).toEqual(['KeyA']);
    expect(seats[1].accelerate).toEqual(['ArrowUp']);
    expect(seats[1].doors).toContain('Slash');
    // both players keep their own headlight key
    expect(seats[0].headlights).toEqual(['KeyL']);
    expect(seats[1].headlights).toEqual(['Backslash']);
  });

  it('keeps a moved main key, or gives back its default when the second player has it', () => {
    const moved = { ...BINDINGS, doors: ['KeyO'], accelerate: ['ArrowUp'] };
    const [first, second] = seatBindings(moved, 2);
    expect(first.doors).toEqual(['Space']); // KeyO is the guidance key of the second player
    expect(first.accelerate).toEqual(['KeyW']);
    expect(second.accelerate).toEqual(['ArrowUp']);
    const own = seatBindings({ ...BINDINGS, doors: ['KeyH'] }, 2)[0];
    expect(own.doors).toEqual(['KeyH']);
  });

  it('gives the second player keys clear of every other key of the game', () => {
    const second = Object.values(SECOND_SEAT).flat();
    expect(new Set(second).size).toBe(second.length);
    const others = Object.entries(BINDINGS)
      .filter(([action]) => !['accelerate', 'brake', 'left', 'right'].includes(action))
      .flatMap(([, codes]) => codes);
    const firstDriving = ['accelerate', 'brake', 'left', 'right'].map(
      (a) => BINDINGS[/** @type {'left'} */ (a)][0],
    );
    for (const code of [...others, ...firstDriving]) expect(second).not.toContain(code);
  });

  it('has for every action of the second player a key that laptops have', () => {
    for (const codes of Object.values(SECOND_SEAT))
      expect(codes.some((c) => !c.startsWith('Numpad'))).toBe(true);
  });
});

describe('seatOfKey (#51)', () => {
  it('finds the player of a key, the first one winning a shared key', () => {
    const seats = seatBindings(BINDINGS, 2);
    expect(seatOfKey(seats, 'accelerate', 'KeyW')).toBe(0);
    expect(seatOfKey(seats, 'accelerate', 'ArrowUp')).toBe(1);
    expect(seatOfKey(seats, 'doors', 'KeyW')).toBe(-1);
    expect(seatOfKey([seats[0], seats[0]], 'doors', 'Space')).toBe(0);
  });
});

describe('seatPlaceholders (#51)', () => {
  it('names the main key of each action of each keyboard player', () => {
    const keys = seatPlaceholders((code) => keyLabel(code, null, 'azerty', named), seatBindings(BINDINGS, 2));
    expect(keys.p1Move).toBe('ZQSD');
    expect(keys.p1Doors).toBe('Espace');
    expect(keys.p2Move).toBe('↑←↓→');
    expect(keys.p2Doors).toBe('!');
    expect(keys.p2IndicatorLeft).toBe(';');
  });
});

describe('keyLabel of punctuation keys (#51)', () => {
  it('names them on each layout without the browser map', () => {
    expect(keyLabel('Slash', null, 'qwerty', named)).toBe('/');
    expect(keyLabel('Slash', null, 'azerty', named)).toBe('!');
    expect(keyLabel('Period', null, 'qwertz', named)).toBe('.');
  });
});
