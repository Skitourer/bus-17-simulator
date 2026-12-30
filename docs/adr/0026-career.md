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

## Consequences

- No account, no personal data sent anywhere, nothing to secure on a server.
- The career stays on its device: another browser starts from zero, and clearing the data of the site deletes
  it. The menu says so.
- Anyone using the device can play as any driver, or delete one after a confirmation: accepted by the owner.

## Rejected alternatives

- Accounts on a server: passwords, hosting and personal data for a family game.
- Ranks that close lines in the free drive too: it would take away what players already have.
- One career per browser: the owner asked for several players on one device.
