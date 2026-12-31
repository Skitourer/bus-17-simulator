# Bus 17 simulator

_[Français](README.fr.md)_

A bus and tram driving game in the browser, on the real network of Grenoble: about fifty bus lines of
the M réso area (17, 18, N62, the Chrono lines…) and the five tram lines A to E, in one shared world
(ADR 0010, ADR 0016). Real streets, real elevation, real stops and timetables. Made first for a
12-year-old bus fan, then for anyone.

The city is drawn in **HD-2D**, a low-resolution 3D world with a pixel-art look, where you drive freely in
the streets.

![Tram E crossing the Isère under the snow, the Bastille cable car behind, with the next-stop panel and the minimap](docs/screenshot-hd2d.png)

**Play online: <https://skitourer.github.io/bus-17-simulator/>**, in a browser on a computer or on a phone
held in landscape.

## Features

- Pick a line in a chooser (tabs by family, search by number, terminus or commune), a direction, a day and a departure of the real timetable, then serve the stops on time.
- On a phone, one player drives by touch: a steering slider and pedals for a bus, a lever that springs
  back to neutral for a tram, buttons for the doors, horn, view and map, and a lighter preset for a smooth
  frame rate (#281, #286, #287, #299).
- Career mode (choose "Carrière" in the menu): several drivers on the same device, without a password, each
  with its own look, seen at the wheel; each finished service earns points and the driver climbs the ranks, which open the lines; a service
  can be saved half-way and resumed (ADR 0026).
- Pedestrian mode (choose "À pied" in the menu): walk freely in the city from the stop of the chosen
  departure, steered as in an action game (the mouse turns, the arrows walk and step aside, Shift runs;
  gamepad sticks; a stick and a look zone on a phone); the cars brake for you, a bus or a tram pushes you
  aside (#205).
- Arcade mode (choose "Arcade" in the menu), walk or run in the city, take any car, and repair a broken-down bus 17 before the
  time is over, without breaking the car; or roam freely (ADR 0027).
- Split screen for 1 to 4 players (choose their number at the top of the menu): the first player drives on
  ZQSD, the second on the arrows, the others with a gamepad. Each player hears its own vehicle on the side
  of its view, and the map shows every player.
- Trams that run on block sections, with the signals at the switches (#247).
- Weather chosen in the menu or drawn for the date: dry, rain or snow, with less grip, wet streets and snow on the ground (#250, #254).
- Windscreen wipers (H key): without them the windscreen blurs in rain or snow; the blades clear only the arcs they sweep, and the side windows get wet too.
- Headlights (L key): automatic in the dark, or switched on or off by the player.
- A full settings page for every game parameter, with resets and a JSON export / import (#246).
- Take over any bus or tram in service by clicking it on the map (#251).
- At the terminus of a one-player game, a scored report (points line by line, 1 to 3 stars, best score
  of each line and direction, shown in the menu), then the next service in the other direction (#243,
  #280).
- Patrol mode: the autopilot drives and reports the defects it meets, up to a tour of every line (#249,
  #253).

## Quick start

Needs Python 3 (any recent version) and a recent desktop browser.

```sh
git clone https://github.com/Skitourer/bus-17-simulator.git
cd bus-17-simulator
python tools/serve.py
```

Then open <http://localhost:8017/>, pick a line, a direction, a day and a departure, and drive.
`tools/serve.py` only needs the standard library and turns off browser caching; with
[uv](https://docs.astral.sh/uv/), `uv run poe serve` does the same. Avoid `python -m http.server`: the
browser may mix cached and new modules after an update.

Keys (AZERTY labels; the keys keep their place on any layout): Z/↑ accelerate · S/↓ brake, press
again at a stop to reverse · Q D/← → steer · Space doors · P pause. The bar at the bottom of the
game lists every key.

## Development

Needs Node.js 22+ and [uv](https://docs.astral.sh/uv/).

```sh
npm ci && uv sync
uv run pre-commit install
npm run check        # Prettier, type check, JavaScript tests
uv run poe check     # ruff, pyright, Python tests
uv run poe serve     # http://localhost:8017/ without browser caching
```

### Browser tests (ADR 0024)

CI also plays the game in a real browser: pictures compared with `tests/e2e/reference/`, and frame time
compared with the version before. To run them here (about 2 minutes each, without sound or window):

```sh
npx playwright install chromium   # once; or set CHROMIUM_PATH to an installed Chromium
npm run test:visual               # differences in test-results/
npm run test:visual:update        # after a wanted change of look: check the new pictures, then commit them
```

The frame time test needs a checkout of the version to compare with:
`git worktree add ../bus-17-base origin/main`, then `npm run test:performance` with the environment variable
`PERFORMANCE_BASE=../bus-17-base`.

### Debug mode

- Switch it on in Settings, press F9 during the game, or open
  `http://localhost:8017/hd2d.html?debug&stop=saint-laurent` (any stop name of the line;
  `line=18&route=2` for another line and route, numbered as in `data/grenoble/lines/<line>.json`).
- Shift: turbo · N / B: next / previous stop (every player) · K: collisions on/off.
- Click on the minimap: puts the bus on the nearest road.
- F: free flight (arrows or ZQSD, Space / X up and down, mouse to look, Enter puts the bus below the
  camera).
- I: report the defect in view (kind, text, screenshot). With `uv run poe serve` the reports go to
  `reports/defects.json` (git-ignored) and `uv run poe audit` lists them with the view that reopens each
  one; elsewhere they stay in the browser (Export button).

### Patrol mode (#224)

- `hd2d.html?line=17&auto&patrol` lets the autopilot drive and report by itself, with its screenshot and
  view, each spot where a sensor fires: body tilted, height jump, off the ground, deck or tunnel floor,
  held by the traffic, bump, off the route. The thresholds are in the `patrol` group of
  `src/settings/game.json`.
- `&fast=4` runs the simulation 4 times faster (1 to 16).
- Tour of every line in both directions, in Microsoft Edge (headed, so that the GPU draws it):
  `uv run --with playwright python tools/patrol_tour.py` (`--line 17` for one line, `--help` for the
  options; not during a data rebuild). It saves a screenshot every 200 m and writes
  `reports/patrol/<date>/summary.md`: the runs, the reports per sensor and per line, and each report with
  its screenshot and a link that reopens its view.
- Review that file, set aside the false alarms, group the defects that share a cause, then open the
  issues by hand.

### Data

The JSON files in `data/grenoble/` are generated by the scripts in `tools/` (network
access needed; downloads are cached in `tools/cache/`):

```sh
uv run poe build-data                  # every step, with a progress bar
uv run poe build-data --from streets   # resume from a step
```

The steps (`build_line`, `build_map`, `build_terrain`, `build_buildings`, `build_roads`,
`build_streets`, `build_railways`, `build_roadside`, `build_landmarks`) can also be run one by one with `uv run python tools/<step>.py`.
The first build of the whole network takes about an hour of IGN elevation requests (ADR 0014).

The world tiles are built in parallel, one process per core but two (`--workers N` to change it). To
check a change quickly, rebuild only some tiles (their keys `i_j` are in `data/grenoble/tiles/`), as a list
or as a rectangle; a full build stays the reference (the terraces only see the tiles around them):

```sh
uv run python tools/build_streets.py --tiles 20_30,21_30
uv run python tools/build_streets.py --tiles 20_30:22_32
```

After a build, the audit checks every tile for visible defects (holes between tiles, decor on the tracks
or the roads, broken bridges, tilted tracks, steep ground under roads, far terrain above the ground) in
about a minute, and lists them by kind, worst first, with their coordinates in the game frame (#176):

```sh
uv run poe audit                              # the 10 worst places of each kind
uv run poe audit --top 30 --json audit.json   # more, and every place in a JSON file
```

## Documentation

- Requirements: [docs/requirements.md](docs/requirements.md)
- Decisions: [docs/adr/](docs/adr/)
- Game parameters (units, meaning, sources): [src/settings/game.json](src/settings/game.json); each can be
  changed in the game, Settings → All game parameters (`settings.html`)
- Releases and CHANGELOG (release-please): [docs/operations/releases.md](docs/operations/releases.md)
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md)

## Licence and data

- Source code: [MIT](LICENSE). Three.js (`vendor/`): MIT, © Three.js authors.
- Route, stops, timetables: GTFS M réso (SMMAG), [ODbL](https://opendatacommons.org/licenses/odbl/).
- Streets, buildings, trees, water, parks, train tracks, road signs and parked cars: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- Elevation: IGN RGE ALTI, and LiDAR HD where streets, trams and trains cross on several levels; buildings and height of the train tracks: IGN BD TOPO, completed with OpenStreetMap; [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
- Engine and door sounds: Work With Sounds on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Work_With_Sounds), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (see `assets/audio/CREDITS.md`).
- Menu music: "Vintage Menu" by iamoneabe on [OpenGameArt](https://opengameart.org/content/vintage-menu), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

The files in `data/` are derived databases and remain under ODbL / Licence Ouverte.
The bus livery is imaginary; this project is not affiliated with M réso or SMMAG.

Developed with the help of Claude (Anthropic).
