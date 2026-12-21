# ADR 0004: Game parameters in one documented JSON file

_[Français](0004-game-settings.fr.md)_ · Status: accepted · Date: 2026-11-25

## Context

The tunable values of the game (bus physics, cameras, rendering, stop rules, street
geometry) were constants spread across `src/hd2d/`, some inline, few documented, and
the pure modules imported the bus size from a rendering module (#28).

## Decision

- Every tunable value lives in `src/settings/game.json`, grouped by topic. Each entry
  carries its documentation: `{value, unit, doc, source?, min, max, integer?}` for
  numbers, `{value, unit, doc}` for `#rrggbb` colours.
- `src/settings/settings.js` validates the file at start-up (type, range, integer,
  required fields, unknown fields) and returns plain values; a broken file stops the
  loading screen with one message listing every problem.
- The game modules receive their group as an argument, e.g.
  `new Drive(settings.drive, settings.bus)`, so the pure modules stay testable without
  fetching anything.
- The type of the settings is derived from the JSON file, so `tsc` rejects a read of a
  parameter that does not exist. A unit test checks that every parameter is read by the
  code and that no numeric `UPPER_CASE` constant is left in `src/`.
- Build constants of `tools/` stay in Python: the game only sees their result in `data/`.

## Consequences

- Tuning needs no code change, and each value states its unit, meaning and source.
- One more file fetched at start-up, before the city data.
- Art palettes (building, roof and bus colours) and texture coordinates stay in the code.

## Rejected alternatives

- **JavaScript module of constants**: no validation of hand edits, and comments are not
  data a test can check.
- **Values only in the JSON, documentation in a separate page**: the two would drift.
- **JSON imported as a module** (`import … with { type: 'json' }`): a broken file fails
  silently, before any error can be shown.

## Update 2026-11-25: player preferences (#46)

- The settings screen stores the player's choices (language, graphics quality, view
  distance, difficulty, main key of each action) in the browser (`localStorage`,
  `src/settings/preferences.js`); a missing, blocked or broken entry falls back to the
  defaults.
- Each choice has three levels. The middle one keeps the `game.json` values; the two
  others are presets documented in the `presets` group of `game.json` and copied over
  the values they replace, so every tunable value still lives in one file.
- The phone preset (`presets.mobile`, #281) is applied last and only caps values (render, tiles,
  traffic, pedestrians), so that a lighter choice of the player stays lighter. It applies by
  default on a touch screen with no mouse; the player can turn it on or off.
- Rejected: one full set of values per level (the middle level would duplicate the base
  values and drift from them).

## Update 2026-12-20: every parameter on a settings page (#238)

- `settings.html` lists every entry of `game.json` and keeps the changed values in the browser
  (`localStorage` key `bus17.overrides`, `src/settings/overrides.js`): one flat JSON object from a
  parameter path to its value, `{"drive.maxSpeed": 70}`. Only the changes are stored, so a new or
  changed default of the file still applies to every other value.
- The `doc` of each entry stays the English reference. The page shows it in the player's language
  from `src/i18n/params.<lang>.json` (one flat object from a parameter path to its translated `doc`,
  English when a translation is missing); a test checks that the French file covers every entry.
- Each stored value is checked against its entry like the file (type, bounds, integer); a refused or
  unknown one is dropped when read back. The game lays the changes over the file before validating it;
  the menu and the settings page read the file alone, so a change that breaks the game can always be
  reset.
- Rejected: storing a full copy of the file (it would hide later changes of the defaults); the same
  nested layout as the file (more code to walk and merge, nothing gained for a flat list of changes).
