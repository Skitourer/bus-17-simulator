# ADR 0024: Browser tests of the image and of the frame time

_[Français](0024-browser-tests.fr.md)_ · Status: accepted · Date: 2026-12-25

## Context

The unit tests cover the pure logic only (ADR 0001): a change could break the menu, spoil the 3D image or
slow the game down without any check failing (#19). The CI machines have no graphics card and differ from
one run to the next.

## Decision

- **Playwright** (`@playwright/test`, development only) opens the game in Chromium, which draws it in
  software (SwiftShader). `tests/e2e/harness.js` freezes the clock, the date and chance, and draws one
  frame at a time: the same code gives the same image. Each
  source file has its own random sequence, so that new scenery does not move the cars and the people. The game itself has no code for these tests.
- **Image**: from the menu to the game in both directions of line 17, then three views on the road (bus
  from outside, bus cab, tram). Each is compared with a reference picture in `tests/e2e/reference/`, up to
  40 different pixels (erasing the dashes of the road changes about 100 to 300); any console
  error fails the test. Only the 3D view is compared: the fonts of the interface around it depend on the machine.
- **Frame time**: the same drive runs in the version before and in the new one, on the same machine, in
  turns. CI fails when the new version takes more than 1.25 times the frame time of the one before
  (`tests/e2e/frameTimes.js`). The draw calls and triangles are printed, not limited.
- Both are CI jobs of their own; `npm run check` stays fast and needs no browser.

## Consequences

- A pull request that changes the look on purpose updates the reference pictures, and its reviewer looks at
  them. Two such pull requests conflict: the second one makes its pictures again from `main`.
- A data rebuild may change the pictures too, or end the timetable of the test date (`harness.js`).
- When a wanted addition goes over the frame time budget, first look for a cheaper way to draw it. Otherwise
  the pull request gives the measured slowdown and asks the owner; once they agree, it raises the budget, and
  the next pull request puts it back to 1.25.
- Several small slowdowns in a row, each within the budget, are not caught.
- The software renderer tells whether the game got slower, not how many frames per second a phone or a PC
  reaches: that is still measured on the real device.

## Rejected alternatives

- **A limit in milliseconds**: the CI machines are too different; it would fail at random or catch nothing.
- **A stored reference time**: the same problem, plus a value to maintain.
- **Limits on draw calls or triangles**: they fail for any new scenery, even cheap, and miss a slow shader
  or slow game logic.
- **Reference pictures of the whole page**: the fonts differ between the CI, Windows and the cloud.
