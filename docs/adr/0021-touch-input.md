# ADR 0021: Touch input beside the keyboard and the gamepad

_[Français](0021-touch-input.fr.md)_ · Status: accepted · Date: 2026-12-20 · Amended: 2026-12-21 (the tram lever springs back; the walking layout), 2026-12-23 (the button of a stuck bus; no interior mirror)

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
  down brake, a neutral notch in the middle). Amended 2026-12-21 at the owner's request: when the finger
  lifts, the lever springs back to neutral, with a speed proportional to its distance from neutral
  (`src/common/lever.js`, `tramLever` in `game.json`), as it does on a PC when the key is released (a
  held key moves it at a limited rate, so a short press gives partial traction or braking). Lifting the
  thumb for the doors or the gong therefore cuts the traction, like a dead man's handle.
- Buttons run the same game actions as their keys (`runAction`): doors, horn or gong (held), view,
  pause, map; a fullscreen button where the browser has page fullscreen, which also locks landscape
  where it can. A phone held upright shows a hint to turn it.
- The button that puts a bus back on its route (R on a keyboard) shows only when it is of use (owner's
  choice, 2026-12-23): the driver has pushed for a few seconds without moving, doors closed, or the bus has
  been off any road for a few seconds (`src/hd2d/stuck.js`, `stuck` in `game.json`). A tram cannot leave its
  track and has no such button.
- One layout (`touchLayout`) places every control and the minimap, around the header and the speed
  panel measured on the page, so that nothing covers anything else; the HUD is scaled down on short
  screens (`--hud-scale`).
- On foot (pedestrian mode, #205, ADR 0022), added 2026-12-21: a second layout, `walkLayout`, beside
  `touchLayout`. A floating stick on the left: the left thumb comes down anywhere in the stick area and
  the slide from there walks along the heading (`stickFromSlide`: up forward, across a step aside), with
  a dead zone and a curve on the length of the slide and the result kept in the unit disc. A big action
  button at the bottom right (get on, get off), the view button over it and, on its left, the "stop
  requested" button shown on board. Between the stick and them, a zone in which a swipe of the right
  thumb turns the heading and the view, as the mouse does. The minimap, the pause, map and fullscreen
  buttons and the button that brings the view back are placed by the same code as at the wheel, so that
  they do not move when the player gets on or off. Every target is at least 44 px (`touch.stick*`,
  `touch.actionSize`).
- Shown only on touch screens: from the start when the main pointer is coarse, else from the first
  touch; one player only. A device with no fine pointer gets a one-player menu (no split screen).
- On a touch screen or a short one (`touch.compactHeight`), a compact HUD: the next stop on two lines,
  a thinner line strip, a small speed panel, a one-line debug panel, the minimap folded behind its
  button. The bus and tram cabs stay whole, as on a PC; the driver's view is framed again instead
  (`camera.cabin` and `camera.tramCabin`, `compact*` values): the eye nearer the windscreen and
  pitched a little lower, the field of view set across the screen (never taller than on a PC), so that
  the road fills the middle and the roof, header and pillars only frame the edges. The exterior
  mirrors sit between the next-stop panel and the touch buttons, and the interior mirror of the bus is left
  out (owner's choice, 2026-12-23). The button that brings the view back is clear of them all.
- Rejected: hiding the top of the cab and the pillars on a phone (tried first): the owner found it felt
  like driving a convertible.
- Sizes, dead zone and travel in `game.json` (`touch`, and `tramLever` for the lever), texts in `fr.json`
  (`touch`). No dependency.

## Consequences

- Keyboard and gamepad behave as before; a whole service can be played by touch on a phone.
- The pedals are on/off: speed is held by pressing and releasing, as with the keyboard.

## Rejected alternatives

- A steering wheel turned by the thumb: hard to turn precisely on a small screen, the thumb hides it,
  and its angle has no natural rest position to come back to.
- Tilting the phone (device orientation): needs a permission on iOS and a calibration, and makes the
  screen move under the eyes.
- A virtual joystick library: a dependency for a few dozen lines.
- A tram lever in notches (like the keys).
- A walking stick with its dead zone and clamp on each axis: walking on a diagonal would be faster (up to
  1.41 times) and the dead zone a cross instead of a disc.
- A walking stick that turns the pedestrian instead of stepping aside: the owner wants the controls of
  an action game, the heading set by the look (mouse, right stick, swipe on the right).
- A stick fixed on the screen instead of one that starts under the thumb: the thumb has to find its
  centre without looking, and it drifts off it.
- A tram lever that stays where the finger left it (the first choice, until 2026-12-21): the owner
  preferred it to come back to neutral by itself, on a phone as on a PC, even if the thumb has to hold
  it to keep pulling.
