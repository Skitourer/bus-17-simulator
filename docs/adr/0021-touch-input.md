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
- A tram gets a lever instead of the wheel and the pedals: the finger sets its position (up traction,
  down brake, a neutral notch in the middle) and it stays there when the finger lifts, like the real
  manipulator, so that the thumb is free for the doors and the gong.
- Buttons run the same game actions as their keys (`runAction`): doors, horn or gong (held), view,
  pause, map; a fullscreen button where the browser has page fullscreen, which also locks landscape
  where it can. A phone held upright shows a hint to turn it.
- One layout (`touchLayout`) places every control and the minimap, around the header and the speed
  panel measured on the page, so that nothing covers anything else; the HUD is scaled down on short
  screens (`--hud-scale`).
- Shown only on touch screens: from the start when the main pointer is coarse, else from the first
  touch; one player only. A device with no fine pointer gets a one-player menu (no split screen).
- On a touch screen or a short one (`touch.compactHeight`), a compact HUD: the next stop on two lines,
  a thinner line strip, a small speed panel, a one-line debug panel, the minimap folded behind its
  button. The bus and tram cabs stay whole, as on a PC; the driver's view is framed again instead
  (`camera.cabin` and `camera.tramCabin`, `compact*` values): the eye nearer the windscreen and
  pitched a little lower, the field of view set across the screen (never taller than on a PC), so that
  the road fills the middle and the roof, header and pillars only frame the edges. The mirrors and the
  button that brings the view back are placed clear of the touch buttons.
- Rejected: hiding the top of the cab and the pillars on a phone (tried first): the owner found it felt
  like driving a convertible.
- Sizes, dead zone and travel in `game.json` (`touch`), texts in `fr.json` (`touch`). No dependency.

## Consequences

- Keyboard and gamepad behave as before; a whole service can be played by touch on a phone.
- The pedals are on/off: speed is held by pressing and releasing, as with the keyboard.

## Rejected alternatives

- A steering wheel turned by the thumb: hard to turn precisely on a small screen, the thumb hides it,
  and its angle has no natural rest position to come back to.
- Tilting the phone (device orientation): needs a permission on iOS and a calibration, and makes the
  screen move under the eyes.
- A virtual joystick library: a dependency for a few dozen lines.
- A tram lever in notches (like the keys) or springing back to neutral: the thumb would have to hold it
  all the way, and a held lever covers the doors and gong buttons.
