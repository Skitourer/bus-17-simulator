# ADR 0021: Touch input beside the keyboard and the gamepad

_[Français](0021-touch-input.fr.md)_ · Status: accepted · Date: 2026-12-20

## Context

The game could only be driven with a keyboard or a gamepad, so it could not even be measured on a
phone (#281). The keyboard gives on/off controls (`src/common/keys.js`), the gamepad analog ones
(`src/common/gamepad.js`); both end in one `DriveInput` (`up`, `down`, `left`, `right`, 0 to 1).

## Decision

- Touch is a third source of the same `DriveInput`: `src/common/touch.js` (pure) maps the fingers to
  it, `src/hd2d/touchControls.js` follows them with Pointer Events, several fingers at once and
  pointer capture. `combineInput` takes the stronger of the keys, the gamepad and the touch, so
  each of them works alone or together, unchanged.
- A steering slider on the left: the thumb comes down anywhere in the area and the sideways slide
  from there turns the wheel (dead zone and curve like the left stick); lifting it lets the wheel come
  back by itself. Two pedals on the right, fully pressed while a finger is on them.
- Shown only on touch screens: from the start when the main pointer is coarse, else from the first
  touch. One player driving a bus only for now; trams, doors, camera and split screen come later.
- Sizes, dead zone and travel in `game.json` (`touch`), texts in `fr.json` (`touch`). No dependency.

## Consequences

- Keyboard and gamepad behave as before; a phone can drive a bus away from a stop and along a route.
- The controls lie over the HUD (speed, minimap) on small screens until the HUD is scaled (lot 2).
- The pedals are on/off: speed is held by pressing and releasing, as with the keyboard.

## Rejected alternatives

- A steering wheel turned by the thumb: hard to turn precisely on a small screen, the thumb hides it,
  and its angle has no natural rest position to come back to.
- Tilting the phone (device orientation): needs a permission on iOS and a calibration, and makes the
  screen move under the eyes.
- A virtual joystick library: a dependency for a few dozen lines.
