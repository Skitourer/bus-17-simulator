# ADR 0026: Career mode, several drivers kept in the browser

_[Français](0026-career.fr.md)_ · Status: accepted · Date: 2026-12-30

## Context

The owner wants a career (PROG-01, PROG-02): points that add up, ranks, and several players on the same
device without a password. The game is a static site with no server and no accounts; the best score of each
line is already kept in the browser (#280).

## Decision

- The career is a third mode of the menu, beside the free drive and the walk. The free drive does not change:
  every line stays open there.
- The drivers are kept in the browser (`localStorage`, key `bus17.career`): a list with the id, name, colour,
  points and finished services of each, and the last one chosen. `src/common/career.js` (pure) reads it,
  dropping a broken driver and keeping the others.
- The menu gives the game the id of the driver in the address (`career=`), kept from a service to the next one.
  The game adds the points at the terminus. The menu and the game both read the career again just before they
  change it, so that a menu left open in another tab does not erase points.
- The points are those of the terminus report (`score`), under the same conditions as the records. They never
  go down, so a bad service costs time, not a rank.
- The thresholds of the ranks are in `game.json` (`career`), from the older prototype.
- The look of a driver is a set of choices (`src/common/look.js`) kept with it. Two drawings come from it, both
  computed pixel by pixel, without an image file: the portrait of the menu and the report (`src/ui/portrait.js`)
  and the walking sprite of the crowd with a suit (`driverSprite`, ADR 0022). A driver kept without a look gets one
  drawn from its id, always the same.
- The windows of the vehicles are painted on their body, so the driver at the wheel is two flat pictures just
  outside the glass, one from the front and one from its left (`driverWindow.js`). They face away from the inside
  views.
- A service left half-way is a saved game (`bus17.games`, `src/common/savedGames.js`): one per driver and line, with
  the place of the vehicle, the clock, the stops behind, the passengers and the score. The address keeps the
  service, with `resume` from the first save on, so that a page loaded again goes on; the game reads the rest. The city is not saved: it follows the clock, and the traffic is
  drawn again.
- A saved game holds the number of stops of its route: when the data changed it, the service starts again, and the
  player is told.
- What a rank opens is a rule of the code by family of line (`src/common/unlocks.js`), not a setting per line: a
  line added to the network finds its rank by its number. The menu and the map apply it; an address written by hand
  is not checked, as nobody else plays with this career.
- A game saved on a line or a bus still closed can only date from before the ranks closed them, as the menu and the
  map start none: it stays in the list and can be resumed, so that nobody loses a service begun.

## Consequences

- No account, no personal data sent anywhere, nothing to secure on a server.
- The career stays on its device: another browser starts from zero, and clearing the data of the site deletes
  it. The menu says so.
- Anyone using the device can play as any driver, or delete one after a confirmation: accepted by the owner.
- The driver at the wheel does not move, and does not show from the right side of the vehicle.

## Rejected alternatives

- Accounts on a server: passwords, hosting and personal data for a family game.
- Ranks that close lines in the free drive too: it would take away what players already have.
- Several saves per line, or the whole city in the save: a list to manage and a heavy file, for a service of 20 to
  40 minutes.
- Windows cut out of the vehicles, with a driver in the cab: every body to draw again, for a detail seen from afar.
- One career per browser: the owner asked for several players on one device.
