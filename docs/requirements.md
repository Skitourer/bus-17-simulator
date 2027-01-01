# Requirements – Bus simulator "Bus World Tour"

> Reference document for a development AI (and for humans).
> Languages: interface in French; code, comments and documentation in English, the documentation with a French mirror (`requirements.fr.md`).
> Version: 2.0 – 22/11/2026 (project restart).
> **Public repository**: https://github.com/Skitourer/bus-17-simulator (code under the MIT licence, data under ODbL / Licence Ouverte), since 24/11/2026.

## 0. How to read this document

- Requirements carry an identifier (`GFX-01`, `GAME-03`…). Cite them in commits and PRs.
- Priorities: **P0** = essential for the next version; **P1** = the version after; **P2** = later.
- Statuses: `DONE` (present in the prototype), `TO DO`, `TO DECIDE` (open question: do not decide alone, ask).
- In case of doubt or conflict between two requirements, **ask the owner** rather than choose.
- Mandatory work order: **graphics rendering first** (section 3), gameplay next.
- **Pseudo-3D OutRun-style rendering dropped (24/11/2026)**: only the **HD-2D** engine (Three.js, free driving) is kept. The passages of this document that describe the pseudo-3D (§3.1, GFX-01, GFX-03, §7, §8, §9) are **outdated**: they are kept as a record until they are rewritten.
- **Restart of 22/11/2026**: the previous implementation (made with another AI) is abandoned. The "Status" columns of the tables below are **no longer reliable**: only §10 (progress tracking) is authoritative.

---

## 1. Vision

Browser game of driving a line bus, with an **OutRun-style pseudo-3D** rendering (road made of segments, parallax) and a **16-bit pixel-art art direction** in the spirit of the Street Fighter 2 backgrounds.

- **Audience**: a 12-year-old boy who loves buses, then any player. Readable and fun without a manual.
- **Content**: the player chooses a **city** among cities of the world, then a **real bus line** of that city.
- **World**: the **whole city** (or at least an area around the line) is represented. The player **is not stuck on their line**: they drive freely in the streets, but must **follow the right route** of the line (deviation reported, penalty).
- **Scenery**: **iconic drawn backgrounds** of each city (monuments, panoramas), the rest generated **procedurally** from the map data (OSM: buildings, parks, water, tram…).
- **Reference line**: Grenoble line **17** (M réso network), _Verdun – Préfecture ⇄ Lycée du Grésivaudan_. The bus is imaginary (no official livery).
- **Two modes**: **Simulation** (realistic, real timetables) and **Arcade** (short, punchy, score).
- **Open-source project** (MIT licence), published on GitHub on 24/11/2026.

## 2. General constraints

| ID     | Requirement                                                                                                                                                                                        | Priority | Status                                                                                                                        |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| GEN-01 | Runs in a recent browser, on PC and on a phone in **landscape** (one player by touch, fullscreen button, a hint to turn a phone held upright; #281).                                               | P0       | DONE                                                                                                                          |
| GEN-02 | Works offline once loaded (no external resource required at run time, apart from the font).                                                                                                        | P1       | TO DO                                                                                                                         |
| GEN-03 | 60 frames/s targeted on an average PC and a recent phone.                                                                                                                                          | P0       | IN PROGRESS: phone done, phone preset (#281), 13 → 50–60 fps on the owner's Android phone (2026-12-23); average PC to measure |
| GEN-04 | No heavy dependency: native 2D canvas, no 3D engine.                                                                                                                                               | P0       | DONE                                                                                                                          |
| GEN-05 | Interface and texts in French; stop names in the local language of the city.                                                                                                                       | P0       | DONE                                                                                                                          |
| GEN-06 | Published on GitHub on 24/11/2026 (conventions: `AGENTS.md`). **Engine restarted from scratch as ES modules** (§7) on 22/11/2026; `bus17-outrun.html` kept as the reference proof of concept (§9). | P0       | IN PROGRESS                                                                                                                   |

---

## 3. Graphics engine (current priority)

### 3.1 Rendering principle

Pseudo-3D road made of **segments** (OutRun / "Javascript Racer" technique):

- The road is a list of fixed-length segments. Each segment has a **curvature** (`curve`) and an end **altitude** (`y`).
- Bends come from accumulating the curvature (growing lateral offset `dx`); hills from projecting the altitude.
- The road is rendered front to back (with `maxy` clipping), then sprites and vehicles back to front (painter's algorithm, clipping per segment).
- Distance fog per segment.

### 3.2 Reference parameters (prototype)

| Parameter           | Value                                                                                                                                                                      | Comment                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Internal resolution | 960 × 540 px (decided 22/11/2026; 480×270 in the PoC was too pixelated). Scaled ×2 without smoothing (`image-rendering: pixelated`), adaptive 16:9 canvas up to 1920×1080. |
| Horizon line        | 40 % of the height                                                                                                                                                         |                                             |
| Scale               | 1 m ≈ 570 world units                                                                                                                                                      | One lane = 2000 u ≈ 3.5 m.                  |
| Segment length      | 200 u (≈ 0.35 m)                                                                                                                                                           |                                             |
| Draw distance       | 420 segments                                                                                                                                                               |                                             |
| Field of view       | 100°                                                                                                                                                                       |                                             |
| External camera     | height 2600 u (≈ 4.5 m), 3800 u (≈ 6.7 m) back from the front of the bus                                                                                                   |                                             |
| Top speed           | 70 km/h                                                                                                                                                                    | Simulation value; the arcade may go faster. |
| Standard bus        | 12 m × 2.55 m × 3 m                                                                                                                                                        |                                             |
| Car                 | 4.3 m × 1.8 m × 1.45 m                                                                                                                                                     |                                             |
| Articulated bus     | ≈ 18 m                                                                                                                                                                     | TO DO                                       |

### 3.3 Graphics requirements

| ID     | Requirement                                                                                                                                                                        | Priority | Status                                                                                                                                                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GFX-01 | Pseudo-3D road with bends and hills, 2 lanes, sidewalks, dashed markings, alternating stripes.                                                                                     | P0       | IN PROGRESS (straight road delivered in Phase 0; bends/hills in Phase 1)                                                                                                                                                                    |
| GFX-02 | **Parallax on two axes**: 3 scenery planes that slide sideways in bends and vertically with the relief (different coefficients per plane).                                         | P0       | DONE (offset tied to the renderer's xSum → turns in bends; vertical = camera altitude × py)                                                                                                                                                 |
| GFX-03 | **Solid vehicles**: each vehicle is a box that follows the road (roof, side visible from the camera, front or rear face). The buses have windows and a livery band on their sides. | P0       | DONE — **OutRun-style 2D sprites** (decision of 22/11/2026: the 3D box projection of the bus had failed). Player bus = pixel-art sprite (rear, window, livery band, lights, wheels) leaning in bends; traffic in Phase 3 as scaled sprites. |
| GFX-04 | **External view**: high camera behind the bus, following lane changes with a slight delay (the side of the bus shows when turning).                                                | P0       | DONE (smoothed camX, exponential delay)                                                                                                                                                                                                     |
| GFX-05 | **Internal view (cab)**: driver's station (steering wheel, dashboard, windscreen), road seen at the driver's height.                                                               | P0       | TO DO                                                                                                                                                                                                                                       |
| GFX-06 | **Camera switch** button / key, external ⇄ cab.                                                                                                                                    | P0       | TO DO                                                                                                                                                                                                                                       |
| GFX-07 | **Inset rear-view mirror** in one of the two views, showing the door and the passengers getting on and off.                                                                        | P1       | TO DO                                                                                                                                                                                                                                       |
| GFX-08 | Roadside scenery: trees (species by city), street lamps, buildings, bus shelters with a stop pole.                                                                                 | P0       | DONE                                                                                                                                                                                                                                        |
| GFX-09 | Time of day: dawn, day, evening, night (sky, colours, street lamps and headlights on at night).                                                                                    | P1       | Partial (one fixed mood per city)                                                                                                                                                                                                           |
| GFX-10 | Crossroads and traffic lights.                                                                                                                                                     | P1       | TO DO                                                                                                                                                                                                                                       |
| GFX-11 | Vehicle shadows, scenery variety by district.                                                                                                                                      | P2       | TO DO                                                                                                                                                                                                                                       |
| GFX-12 | Visual landmark of the terminus: turning loop, "Terminus 17" sign, platform, drivers' shelter, parked buses.                                                                       | P1       | TO DO                                                                                                                                                                                                                                       |
| GFX-13 | Monuments repeated often enough to stay visible in bends.                                                                                                                          | P1       | TO DO                                                                                                                                                                                                                                       |
| GFX-14 | Small animated background elements (passers-by, pigeons, flags).                                                                                                                   | P2       | TO DO                                                                                                                                                                                                                                       |
| GFX-15 | Train tracks in the scenery (ADR 0023): rails, sleepers and ballast, embankments, bridges and level crossings; no trains running.                                                  | P1       | DONE                                                                                                                                                                                                                                        |
| GFX-16 | Road signs (stop, give way, speed limits, one way, no entry) and parked cars where OpenStreetMap maps them (#80, ADR 0025); parked cars stop the bus and the pedestrian.           | P1       | DONE                                                                                                                                                                                                                                        |

### 3.4 Art direction

- **Style**: 16-bit pixel art, in the spirit of the Street Fighter 2 backgrounds. Flat colours, no smooth gradients: skies in **dithered horizontal bands**, limited palettes per city.
- **Font**: pixel ("Press Start 2P" in the prototype).
- **Identity per city**: each city has a **theme** (sky, time of day, ground/road palette, monuments, architecture, vegetation, bus livery, traffic).
- **Monuments** drawn procedurally in pixels (no external images in the prototype). For the final version, hand-drawn sprites are possible (`TO DECIDE`).

### 3.5 Existing city themes (prototype)

| City     | Mood                    | Background (far → near)                                  | Foreground                                        | Vegetation           | Bus livery    | Traffic                  |
| -------- | ----------------------- | -------------------------------------------------------- | ------------------------------------------------- | -------------------- | ------------- | ------------------------ |
| Paris    | Sunset, pink-orange sky | Butte + Sacré-Cœur → Eiffel Tower + roofs                | Haussmann facades, zinc roofs, dormers, balconies | Plane trees          | White + green | Sober colours            |
| München  | Broad daylight, clouds  | Snowy Alps → Frauenkirche, Alter Peter, red roofs        | Pastel houses with stepped gables                 | Broadleaf trees      | White + blue  | Neutral colours          |
| Roma     | Golden hour             | St Peter's dome + umbrella pines → Colosseum + cypresses | Ochre / terracotta buildings, green shutters      | Umbrella pines       | White + red   | Bright colours           |
| New York | Starry night            | Skyline + Empire State + Art Deco tower → water towers   | Brownstones, fire escapes, neon signs             | Dark broadleaf trees | White + blue  | Yellow cabs, yellow line |

Demonstration stops (fictitious, in order):

- Paris: Hôtel de Ville, Châtelet, Louvre, Concorde, Alma, Trocadéro, Tour Eiffel.
- München: Hauptbahnhof, Karlsplatz, Marienplatz, Odeonsplatz, Universität, Englischer Garten, Olympiapark.
- Roma: Termini, Piazza Venezia, Colosseo, Circo Massimo, Trastevere, San Pietro, Vaticano.
- New York: Battery Park, Wall Street, SoHo, Union Square, Empire State, Times Square, Central Park.

Structure of a theme (to be kept in the code):

```js
{
  name, term: [7 stop names],
  sky: [band colours, top → bottom], sun|moon: [colour, x, y, radius], stars?, clouds?, night?,
  fog, grass: [2], side: [2], road: [2], curb: [2], lane,
  tree: { k: 'round'|'pine', trunk, dark, light }, lamp,
  bld: { cols: [], roof, win, lit? },
  livery: [body, band], traffic: [car colours],
  layers: [[parallaxX, parallaxY, width, drawFunction], ...]  // 3 planes
}
```

---

## 4. Gameplay

### 4.1 Service and stops

| ID      | Requirement                                                                                                                                                                                                                                                                                                      | Priority | Status                                                                                                                                                                                                                                                                                         |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GAME-01 | Service selection menu: **city → line → direction → day → departure time**.                                                                                                                                                                                                                                      | P0       | Partial (city choice only)                                                                                                                                                                                                                                                                     |
| GAME-02 | To serve a stop: stop (speed < 0.7 km/h) **along the kerb** (right-hand lane) **level with the shelter**. The doors open for ≈ 2.4 s, the passengers get on and off.                                                                                                                                             | P0       | DONE (without visible passengers)                                                                                                                                                                                                                                                              |
| GAME-03 | Display: next stop, distance, speed in km/h, stops served.                                                                                                                                                                                                                                                       | P0       | DONE                                                                                                                                                                                                                                                                                           |
| GAME-04 | **Line diagram of the stops** (list of the line with the position of the bus) and **minimap**.                                                                                                                                                                                                                   | P0       | Partial — minimap OK: **OpenStreetMap background** (roads, Isère, parks, boundaries; `lines/grenoble/map.json`, © OSM ODbL, attribution shown), route of the line, stops, **bus in the centre**, initial auto-fit (the whole area visible), zoom +/- and wheel, M to hide. Line diagram to do. |
| GAME-05 | Real timetables and realistic time (simulation).                                                                                                                                                                                                                                                                 | P1       | TO DO                                                                                                                                                                                                                                                                                          |
| GAME-06 | Terminus: end of service, summary, back to the menu or return service.                                                                                                                                                                                                                                           | P0       | Partial                                                                                                                                                                                                                                                                                        |
| GAME-07 | Start of a service: taken one minute before the departure; the tram stands 50 m before its first stop where its track runs on behind it (most buses start at it: their route begins there); a buffer stop with an end-of-track sign at the track ends of the termini. Being early at the first stop is no fault. | P1       | DONE                                                                                                                                                                                                                                                                                           |

### 4.2 Traffic

| ID      | Requirement                                                                                                                                                                                                  | Priority | Status                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------ |
| TRAF-01 | Buses of the same line **in the opposite direction**, set on the real timetables if possible.                                                                                                                | P0       | DONE (without timetables)            |
| TRAF-02 | Buses of the same line **ahead and behind**, also on the real timetables.                                                                                                                                    | P0       | DONE (without timetables)            |
| TRAF-03 | Cars in both directions; a vehicle behind the player does not drive through them, it waits.                                                                                                                  | P0       | DONE                                 |
| TRAF-04 | After a bump, **the bus never stays stuck**: reverse available + "put the bus back on the road" button.                                                                                                      | P0       | Partial (reverse done, button to do) |
| TRAF-05 | Cars and the other buses **never wait on the tram tracks**: at a crossing they enter only with the room to clear the tracks beyond, and one caught on them when the light turns red drives on to clear them. | P0       | DONE                                 |

### 4.3 Vehicles and progression

| ID      | Requirement                                                                                                          | Priority | Status |
| ------- | -------------------------------------------------------------------------------------------------------------------- | -------- | ------ |
| VEH-01  | Choice between a **standard bus** (12 m) and an **articulated bus** (accordion, ≈ 18 m), an idea of the owner's son. | P1       | TO DO  |
| PROG-01 | Points accumulated over the services, from apprentice to expert driver (career mode, ADR 0026).                      | P1       | DONE   |
| PROG-02 | Ranks unlock content, notably **new lines** (career mode, ADR 0026).                                                 | P1       | DONE   |

### 4.4 Controls and sound

| ID      | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                 | Priority | Status                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------- |
| CTRL-01 | PC: ZQSD or arrows. Up = accelerate; Down = brake then, after a new press when stopped, reverse; Left/Right = turn. On a tram, Up / Down push the lever at a limited rate and it springs back to neutral when released.                                                                                                                                                                                                     | P0       | DONE (ZQSD + WASD + arrows) |
| CTRL-02 | Phone: **touch steering slider** (thumb slid sideways, ADR 0021) + accelerator / brake pedals; tram lever with a neutral notch, springing back to neutral when released (as with the keys); buttons for the doors, horn or gong, view, pause, map and fullscreen; a button that puts the bus back on its route, shown only while it is stuck or off the road (#281).                                                        | P2       | DONE                        |
| CTRL-03 | C key / "City" button: change city (prototype only).                                                                                                                                                                                                                                                                                                                                                                        | —        | DONE                        |
| CTRL-04 | Camera switch key / button (see GFX-06).                                                                                                                                                                                                                                                                                                                                                                                    | P0       | TO DO                       |
| CTRL-05 | Windscreen wipers of the bus and the tram: one key (H), gamepad button (left stick press) or touch button cycles off → intermittent → fast. Without them, rain or snow builds up on the windscreen (faster at speed) and blurs the view; the blades clear only the arcs they sweep, the rest stays covered. The side windows get lighter rain or snow, never wiped. Seen from the cab, the passenger seat and from outside. | P2       | DONE                        |
| CTRL-06 | Headlights of the bus and the tram: automatic at the start (lit in the dark); one key (L), touch button or a gamepad button the player binds in the settings (none by default) forces them on or off, the first press to the opposite of what they show, then on ↔ off. Off: no beam and unlit lamps; on by day: lit lamps and a weak beam. A dipped-beam lamp on the speed panel and the dashboard.                        | P2       | DONE                        |
| SND-01  | Simple sound: engine, brakes, doors, stop announcement. Audio starts after a user interaction.                                                                                                                                                                                                                                                                                                                              | P1       | TO DO                       |

### 4.5 Physics (prototype, indicative values)

- Acceleration: 0 → 50 km/h in ≈ 8 s; braking ≈ 1.1 s from 50 km/h; coasting deceleration ≈ 6 s.
- Reverse limited to ≈ 8 km/h.
- Off the road (|x| > 1.05 road width): strong deceleration above 12 km/h.
- Bends: the wheels turn less as the speed grows, so that the sideways acceleration stays below 6 m/s²; the body leans outwards by 3° at most.
- Collision with a vehicle ahead (same direction): slowdown + "Distance de sécurité !" message.
- Collision with an oncoming vehicle: pushed back + "Accrochage !" message.

---

## 5. Game modes

|                  | Simulation                              | Arcade                               |
| ---------------- | --------------------------------------- | ------------------------------------ |
| Goal             | Keep to the timetable, serve every stop | Best score before the timer runs out |
| Time             | Real, network timetables                | Countdown with time bonuses          |
| Top speed        | Realistic (70 km/h, 50 in town)         | Higher, with turbo                   |
| Bumps            | Penalty, incident report                | Slowdown, combo lost                 |
| Passengers       | Comfort, complaints on harsh braking    | Bonuses, combos                      |
| Length of a game | A full service (20 to 40 min)           | 3 to 5 min                           |

### Career mode (ADR 0026)

Chosen in the menu ("Conduire / Carrière / À pied"), played alone; the free drive keeps every line open.

- Several drivers on the same device, without a password: "Qui conduit ?" shows a card per driver (name,
  colour, rank, points), up to `career.maxDrivers`. The first one is created at once with a provisional name;
  changing it is optional. Deleting a driver asks first.
- Each driver has a look, drawn at random at first, then changed in "Ton profil" or drawn again: sex, skin, haircut
  and its colour, facial hair, shirt, suit, tie, background of the portrait. All are open to everyone. The portrait
  shows on the card and in the terminus report; the driver sits at the wheel, seen from outside through the windows.
- A sign on the suit follows the rank: a badge, one silver stripe, two gold ones, three with a tie clip, four with a
  cap that can be taken off.
- Each service driven to its terminus adds its points (`score`) to the driver, who never loses any. As for the
  records, the debug mode, the autopilot and the debug jumps earn nothing.
- Ranks: apprentice, trainee, qualified, experienced, expert; the points of each are in `game.json` (`career`).
  The terminus report shows the total, the rank and the way to the next one.
- A service can be left half-way: "Sauvegarder et quitter" on the pause screen, and a save after each stop served.
  "Parties en cours" lists the services of the chosen driver, one per line, to resume or delete; a new service on
  the line asks before replacing one. The vehicle comes back stopped at the same place and time, with its stops,
  passengers, points and faults; the traffic around differs. The save goes at the terminus.
- The ranks open the lines (`src/common/unlocks.js`): apprentice, line 17 and the standard bus; trainee, the other
  Proximo lines; qualified, the Chrono lines and the articulated bus; experienced, the trams and their shuttles;
  expert, the Flexo lines and N62. The menu shows the rank that opens each closed line, and the map does not offer
  its vehicles.
- A promotion comes before the terminus report: the portrait with its new sign, and what the rank opens.

### Pedestrian mode (#205, ADR 0022)

Chosen in the menu ("À pied"), played alone. First version, a free walk with no score:

- The walker appears near the stop chosen in the menu ("Arrêt de départ", any stop of the line and
  direction, the first one by default, kept per line and direction), a little before the time the chosen
  service is due there (`gameplay.serviceLeadTime`); that bus or tram of the timetable comes to the stop.
- It walks anywhere (sidewalks, squares, crossings, carriageway) with no penalty; buildings, water and
  vehicles stop it, it climbs a kerb but not a terrace wall, and never falls off a bridge.
- Controls of an action game: the mouse turns the walker and its view (click to capture it, Esc gives it
  back; Esc or P opens the pause), up and down walk forward and back, left and right step aside, Shift runs;
  the gamepad's left stick walks forward and back and turns the walker, its press runs until the stick
  rests, its right stick turns the camera around the walker (at eye level, it looks); on a phone, a stick under the left
  thumb and a swipe on the right to look.
- The camera stays behind the walker (third person), in front of a wall behind it; C (gamepad Y, the
  "Vue" button on a phone) switches to the eye-level view (`walk.eyeHeight`, the walker unseen) and back.
- The walker is an animated pixel-art sprite, drawn by code (`src/hd2d/walkerSprite.js`): seen from 8 sides
  according to the camera, it breathes at rest, walks and runs, its steps in pace with the ground
  (`walk.sprite`). Its body turns to the way it walks; at rest it keeps its place while the view turns around it.
- Everybody else is drawn the same way (`src/hd2d/people.js`): people in the streets, at the stops and on board,
  walking, standing or seated, drivers included. The player's pedestrian is the only one
  on foot with a backpack.
- So are the cyclists (`src/hd2d/bikeSprite.js`): they pedal at the pace of the road, most of them on the yellow and
  black rental bikes of the area, the others on a city, road or cargo bike, with or without a helmet, a basket or a
  child seat; their lamps shine at night.
- The cars brake for it; a bus or a tram that drives onto it pushes it aside with a warning (no game over).
- "Replace" (R) puts it back on the nearest free sidewalk.
- At a bus pole or along a tram platform (`walk.stopReach`), a "Prochains passages" board lists the next
  departures of every line of the stop by time (`departures.shown`, within `departures.horizon`): line,
  terminus, time, "dans N min" or "à l'approche".
- The other buses and trams speed up and slow down like the vehicle a player drives (`drive`, `tramDrive`) and
  keep to the speed limits; a late one still serves every stop, for `fleet.lateDwellTime`.
- The stops of every line stand around the walker (`walk.stops.radius`): shelter and pole for a bus, pole on
  the platform for a tram, each once, its sign with the number of every line that serves it. The map shows
  all the stops of the network; those near the walker have the coloured badges of their lines, and their
  name once zoomed in, where there is room.
- Any bus or tram of any line can be boarded, anywhere on the map: the bus lines run around the walker
  (`walk.lines`) and follow it, all the tram lines run.
- On board, the passenger hears the engine and the doors as when driving that bus or tram.
- Riding as a passenger: a bus or a tram at a stop waits up to `ride.holdTime` for the walker at one of its
  doors; "Monter" (Space, gamepad A, the big button on a phone) boards it. On board, the panel shows its next stop, distance, time and gap to the timetable, the strip its stops,
  and the next stop is announced halfway to it. On a bus, the stop request (B, gamepad X, both changeable in the settings; the "Arrêt demandé" button
  on a phone; once per stop) rings the bell and lights the lamp; the passenger gets off at the next stop. A
  tram has no stop request (no button, key, bell nor lamp): "Descendre" gets off at any platform. Trams and
  buses serve every stop, late ones too (`fleet.lateDwellTime`). At the terminus everyone gets off. The passenger is put
  off beside the doors, never on a tram track.
- Walking about on board: the walker sees through its eyes and moves as on the ground (keyboard, mouse,
  gamepad, touch stick), carried along by the vehicle, through every module of a tram. Walls, seats, the
  driver's cab and standing passengers stop it, never in the aisle nor on the way to a door. The doors open at
  the stops, on the platform side: walking out through one gets off there, asked for or not; "Descendre" and
  the stop request work from anywhere on board, and the passenger comes out by the nearest door. C ("Vue")
  switches to the view behind the vehicle (the walker then stays where it is) and back; the choice is kept
  for the next ride.
- Other passengers ride along, seated and standing, as many as when driving that service (day, hour, stop);
  they keep their places between two stops, some get off and on at each stop, and nobody stands where the
  player is. The room is lit at night (`ride.inside`).

### Arcade mode, "Grenoble en panne !" (ADR 0027)

Chosen in the menu ("Arcade"), played alone, without violence. The player chooses a mission or a free roam. Built in steps;
the first one is the free roam:

- The menu asks for no line, direction nor departure: a well-known place of the city, a moment of the day, the
  season and the weather (`src/common/arcadeStart.js`). Parked cars stand near every place.
- The game takes the real date of the player, the middle of a season or the date chosen, never moved; the buses follow
  the timetable of that date, or of the same kind of day when the timetables do not cover it.
- The player starts on foot there, with everything the pedestrian mode offers.
- The player runs at about 20 km/h: Shift, forward tapped twice and held, the gamepad stick pushed fully or pressed, or
  the thumb slid beyond the circle of the stick on a phone (`arcade.run`).
- Beside any car, parked, stopped or moving, "Prendre la voiture" (space, gamepad doors button, "Conduire" on a phone)
  takes the wheel. A car stops before a player who stands in its way. The driver of a car taken walks to the sidewalk
  and grumbles there under a bubble (`arcade.evicted`); nobody is hurt.
- C ("Vue" on a phone) goes from the view behind the car to the driver's seat and back; the choice is kept for the next
  car of the game (`arcade.inside`).
- The car drives like a small car (`arcade.drive`): livelier than the bus, same keys, gamepad triggers, or touch
  slider and pedals. The camera stays behind it; the mouse or the right stick turns the view, which comes back.
- Buildings, water, vehicles and the edge of a bridge stop it. The traffic, the buses and the trams wait behind it.
- Once stopped, "Sortir" puts the player beside the car, which stays there and can be taken again. A car
  left in the way of the traffic, a bus or a tram is towed after 20 s of waiting (`arcade.towDelay`).
- R puts a car that is stuck on the nearest road ("Replacer" shows on a phone when it is needed).

The second step is the first mission, "Le bus 17 fait la sieste" (`src/common/missions.js`, `arcade.mission`):

- The repairer, in an orange overall, starts at the stop Gares; a bus 17 has broken down at Notre-Dame – Musée and smokes,
  1.5 km away along the quays. It stands in the street: the traffic and the buses wait behind it.
- Nadia, of the control room, calls on the radio; the time starts when the player answers (not again after "Rejouer").
- The player has 3 min 30 to reach the bus and repair it. The time stops with the pause and turns red for the last
  30 s.
- Green chevrons on the ground show the quickest way by the streets, one-way streets included, and follow the player
  whichever street it takes (`src/hd2d/routeFinder.js`, `arcade.route`). The player starts facing them. The minimap marks
  the bus.
- On foot, the nearest parked car is told with its distance and an arrow.
- Each car takes 5 bumps, shown by a gauge. At the fifth one it smokes, stops, and cannot be taken again: the player
  finds another car, which starts with a full gauge.
- The police (`src/hd2d/police.js`, `arcade.police`): one car of the traffic around the player is a police car. The player
  is told when it is within 80 m; a red light run within 60 m of it costs a fine: the car stands still for 15 s while
  the time goes on. No fine without the warning first, nor close to the bus,
  where the player is told to stop; no police in the free roam. Police cars cannot be taken.
- At the bus, the repair (`src/hd2d/repair.js`, `arcade.repair`): a cursor goes back and forth over a bar, and one button
  plugs a cable in when it is in the green. Three cables, each faster than the last; a miss costs 5 s.
- One star for the repair in time, two with 20 s left, three with 45 s left and at most 2 bumps. The report shows them with
  the time left, the bumps, the mood of the passengers, the record and a clue. The most time left and the most stars are
  kept in the browser (`src/common/missionRecords.js`) and shown in the menu; never after a use of the debug mode.
- Late, the report tells how far the bus still was, or the cables plugged in. "Rejouer" starts again at once, without
  loading the city, with the parked cars back in their places.

The third step is the second mission, "Le tram B a le hoquet" (`arcade.boxes`, `arcade.circuit`, 5 min in
`arcade.times`), which opens once the first one is won:

- The repairer starts at the stop Victor Hugo; a tram B has broken down at its platform of Ile Verte, 1.9 km away by the
  streets. The trams of its track wait behind it.
- Three electric boxes hang on the platform side of the tram. One is faulty and throws sparks now and then
  (`src/hd2d/faultyBox.js`); opening another one costs 5 s.
- The repair is a puzzle against the clock (`src/hd2d/circuit.js`): a board of pieces of wire to turn, so that the current
  goes from the pantograph to the motor. The current comes after 9 s and runs along the wires by itself: at a gap, the
  fuse blows, 5 s are lost and it starts again. Rusted pieces cannot be turned; those of the way are in place. Once the
  way is whole, the current runs to the motor at once. Every board has an answer and is drawn anew at each try.
- The arrow keys or the left stick choose a piece and the action key turns it; a click or a tap does both.
- The menu shows the missions with their stars. A mission opens when the one before is won, even with one star.

The fourth step is the third mission, "Le bus sans chauffeur" (`arcade.tanks`, `arcade.round`, 4 min to reach the bus, then
5 min more):

- A bus 17 waits without a driver at Notre-Dame – Musée. The player starts at Verdun – Préfecture and reaches it by car.
- It fills the three air tanks first (`src/hd2d/airTanks.js`): the compressor fills a tank, which fills another one, which
  fills the last one; the plan changes at each game. Each valve is shut when its needle is in the green, from the end of the
  chain. Too much pressure, and a safety valve blows: 5 seconds lost.
- It then takes the wheel of the bus, without loading the page again, and serves the last four stops
  (`src/hd2d/busRound.js`): Hôtel de Police, Saint-Roch, Mutualité and the terminus. The action key opens the doors at the
  stop. A stop forgotten costs 15 seconds and the third star. The bumps count, but the bus never breaks down; "Replace" puts
  it back on its route. It is only seen from behind.

The fifth step is the fourth mission, "Ravioles express" (`arcade.bag`, `arcade.dishes`, 7 min):

- A courier starts at Caserne de Bonne with three dishes for Victor Hugo, Gares and Notre-Dame – Musée, in the order they
  like: 3.1 km at the shortest, 4.8 km at the longest. The chevrons lead to the nearest place; the map shows those left, and
  a column of light marks each one on its sidewalk.
- The boxes are packed in the bag first (`src/hd2d/bag.js`): they come from the counter one after the other and must all
  fit. A box that falls off the belt, or that fits no more, costs 5 seconds. There is always an answer.
- At the wheel, a gauge goes down with hard braking, bends taken too fast and bumps (`src/hd2d/dishes.js`). Empty, it spills
  a dish. The stars are the number of dishes delivered whole, one at least.
- Each character has its clothes: an orange repairer, a green driver, a red courier.

The sixth step is the fifth mission, "Le doudou du tram A" (`arcade.chase`, `arcade.carriage`, 6 min 10 s):

- A ticket inspector starts at Chavant; the tram A of the child left 4 minutes ago (`src/hd2d/chase.js`). It is a tram of the
  timetable, or one more when there is none. The chevrons lead to the next platform where the player can be before it,
  Victor Hugo (720 m) or Alsace-Lorraine (1.4 km); a tram missed can be tried at the next one. The clock is the time the
  tram takes to reach Gares, where the child gets off: it stands still while the tram is late.
- The player boards as in the free roam, then finds the child among 16 passengers (`src/hd2d/carriage.js`) with three clues:
  the seat, the clothes, the luggage. One passenger only fits them all, and no clue can be left out.
- The handles swing before the tram brakes: whoever moves then falls and loses 12 seconds, as for asking the wrong person,
  which also costs the third star.

The seventh step is the sixth mission, "Le chauffard aux noisettes" (`arcade.van`, `arcade.tail`, `arcade.roadblocks`):

- A police officer starts at Hôtel de Police, at the wheel of a police car, behind a van that speeds and overtakes
  (`src/hd2d/van.js`) for 2.4 km, as far as the quays. There is no clock: the distance to the van takes its place.
- The player stays between 20 and 60 m (`src/hd2d/tail.js`). Ten seconds in a row too near or too far lose the van, and a
  countdown says so. The traffic is halved, and a van too far ahead slows down. The stars are the share of the time spent
  at the right distance.
- The siren works near the end only; before that it makes the van flee and costs a star. It opens the roadblocks: a plan of
  the district where three barriers shut the van in before it reaches an exit (`src/hd2d/roadblocks.js`). The van takes the
  shortest way at each step, and there is always an answer. An escape costs a star and brings another district.

The eighth step is the seventh mission, "La marmotte de la Bastille" (`arcade.winch`, `arcade.climb`, 8 min), which ends the
story:

- It is always played in winter, at night, under the snow, whatever the menu says (`conditions` in `missions.js`). On the
  snow a car brakes badly and goes straight on in a bend taken too fast (`arcade.snowSideways`).
- A repairer starts at Gares, mends the circuit of a tram E at Casamaures, which sets off, then goes to the lower station of
  the Bastille cable car: 2.8 km.
- The winch has two parts (`src/hd2d/winch.js`). Gears of three sizes go on pegs, so that the motor turns the big wheel the
  way of its arrow: there is always an answer, and often a chain that turns it the wrong way. Then small strokes tighten
  the cable while the wind shakes it: 6 seconds in the green lift the cabin, and too much tension snaps the cable (10 s).
- The player goes up in the cabin with the marmot while the city lights up below (`src/hd2d/climb.js`). The ride can be
  skipped.

After a mission won, the player can go on to the next one, play it again or go back to the menu. The next one keeps the date,
the moment and the weather, but for those it asks for.

The seven missions are done. The stars of the arcade are apart from the career points.

### Ideas for the arcade (`TO DECIDE`: keep 3 or 4 for V1)

1. **Timer and checkpoints** OutRun-style: each stop served well adds seconds.
2. **Forks**: at some crossroads, choice of the branch (17, C1, 18…) leading to termini of different difficulty.
3. **Perfect stop**: precision gauge; chained perfect stops raise a multiplier.
4. **Late passengers** running and waving: stopping earns a bonus.
5. **Comfort gauge**: standing passengers stagger; a smooth ride = "zen driver" bonus.
6. **Bus-lane turbo**: staying in the bus lane fills a turbo gauge.
7. **Events**: parked delivery truck, roadworks, cyclists, snow, night.
8. **Ghost**: race against the best recorded run (translucent bus).
9. **Daily challenges**: "The crowded 7:32", "Zero bumps", "Only perfect stops".

---

## 6. Real cities and lines

A line is playable only if its **route**, its **relief** and its **timetables** are available. The data are converted outside the game into a compact **line file** (see §7).

| Data                                       | Considered source                                                                         | Note                                                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Timetables, stops, line route              | GTFS of the network (`stops.txt`, `trips.txt`, `stop_times.txt`, `shapes.txt`)            | Thousands of published networks                                                       |
| Detailed street layout, base map, land use | OpenStreetMap (Geofabrik extract, ADR 0015)                                               | `tools/build_map.py` → `data/grenoble/map.json`. **ODbL** licence, attribution shown. |
| Altitude                                   | IGN Géoplateforme, RGE ALTI (`ign_rge_alti_wld`); Open-Meteo as a fallback (rate-limited) | Used by `tools/build_line.py` (local cache `tools/cache/elevation_ign.json`).         |
| Scenery                                    | OpenStreetMap (buildings, parks) → district "moods"                                       |                                                                                       |

> These sources are quoted from memory: **check licences, formats and access terms** before coding.

Open questions (`TO DECIDE`):

- Lines prepared in advance (one file per line, shipped with the game) or generated on the fly?
- List of cities at launch (Grenoble first, then Paris, Munich, Rome, New York?).
- Simplification of complex crossroads and roundabouts in pseudo-3D.
- Scenery specific to each city: global theme (as in the prototype) or per district?

---

## 7. Technical architecture (restart of 22/11/2026)

- **Game**: vanilla JavaScript as **ES modules**, 2D canvas, **no build tool**, `// @ts-check` + JSDoc for type checking in VS Code. Run: `python -m http.server 8000` then http://localhost:8000 (modules require http).
- **Data**: **Python** scripts outside the game (standard library only), JSON results in `data/`, download cache in `tools/cache/`.
- **Central principle**: the **distance along the route `s`** (metres along the route) is the only reference; pseudo-3D road, scenery, stops and minimap derive from it. Local frame in metres (x = east, y = north), origin = first point of the line.

```
index.html             shared home page (direction, bus, day, real GTFS departure, engine) — inspired by the v2 prototype
outrun.html            prototype 1: OutRun-style pseudo-3D (on the route)
hd2d.html              prototype 2: HD-2D (Three.js, free driving in the city)
vendor/three.module.min.js   Three.js r170 (local, works offline)
src/
  menu.js, menu.css    home page
  common/service.js    GTFS services (labels, service of the day), service clock, URL parameters
  common/linePicker.js line chooser: lines by family, search, arrow keys
  world/track.js       real route: points every 2 m, heading, curvature, altitude; pos(s, offset)  [shared]
  ui/minimap.js        vector OSM map, zoomable / pannable, route, stops, bus                     [shared]
  outrun_main.js       prototype 1: loop, stop service
  world/road_geom.js, world/scenery.js, render/*, sim/bus.js, ui/hud.js   prototype 1
  hd2d/main.js         prototype 2: loop, cameras (HD-2D, chase, sky), progress along the route, stop service, SAE-style HUD
  hd2d/heightfield.js  IGN relief (fine 40 m grid + wide 300 m grid)
  hd2d/world.js        ground = OSM map painted in pixel art, streets as ribbons, extruded OSM buildings, OSM trees as sprites, shelters
  hd2d/bus3d.js        solid 12 m bus, pixel-art textures
  hd2d/drive.js        free driving (bicycle model), slope, collisions with the buildings and the landmarks
  hd2d/post.js         low-resolution rendering (300 lines) + focus blur, grading, vignette
tools/
  build_line.py        M réso GTFS + IGN altitudes → data/grenoble/17.json (route, stops + timetables, skylines)
  build_map.py         OSM (Geofabrik extract) → data/grenoble/map.json (water, parks, woods, roads, tram, rail)
  build_terrain.py     IGN → data/grenoble/terrain.json (fine 40 m grid over the city, wide 300 m grid over 36 km)
  build_buildings.py   OSM → data/grenoble/buildings.json (5,598 buildings within 450 m of the line, 8,698 trees)
data/grenoble/
```

### 7.1 Rendering alternatives considered

The prototype keeps the **OutRun-style pseudo-3D**. Leads for later (the "classic" 3D tried before was not satisfying):

| Technique                                                                                     | For                                                             | Against                                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| Pseudo-3D by segments (OutRun) — **current prototype**                                        | Retro look, drawn scenery as parallax/sprites, light            | Approximate crossroads, roundabouts and 90° bends                |
| "Mode 7" (flat textured ground, SNES Mario Kart)                                              | The pixel-art OSM map _is_ the ground; real crossroads          | Flat ground: relief lost or faked                                |
| "HD-2D" (light low-resolution 3D + drawn 2D sprites, Octopath-style)                          | Exact geometry (relief, crossroads) + drawn art direction       | More work, Three.js needed — **chosen for the second prototype** |
| Voxel space / raycasting (Comanche, Wolfenstein)                                              | Spectacular real relief                                         | Poorly suited to a dense city                                    |
| Top-down / isometric view (GTA 1, SimCity 2000) — considered, then dropped in favour of HD-2D | Free driving across the whole network, tiles generated from OSM | Less driving feel                                                |
| Photorealistic 3D (Google tiles, Cesium)                                                      | —                                                               | Licences, no art direction, heavy                                |

## 8. Roadmap (restart)

1. **Line 17 base in pseudo-3D**: real route and altitude, zoomable OSM minimap, buses as sprites, generated scenery, stop service. _(delivered, see §10)_
2. **Street graph**: `build_map.py` keeps the OSM topology (streets + crossroads); free driving, choice of branch at crossroads (turn signal / steering wheel, like the OutRun forks); check that the route is followed ("Hors parcours !"), route recalculation on the minimap.
3. **Second "HD-2D" prototype** (decided 22/11/2026, instead of the GTA 1 view): light low-resolution 3D (Three.js) + drawn 2D sprites, on the same data (`data/`). Free driving in the city, real geometry of the crossroads and the relief. _(first version delivered, see §10)_
4. **Scenery**: real OSM buildings along the streets, drawn monuments (Bastille and cable car, Isère, Belledonne…), crossroads and lights, traffic.
5. **Gameplay** (§4, ideas §12): service menu (direction, day, time), real timetables, cab view, rear-view mirror, doors, announcements.
6. Arcade, progression, other lines and cities.

## 9. Archive: proof of concept

- `bus17-outrun.html`: single-file proof of concept (Paris / München / Roma / New York themes, fictitious road). Serves as a **mood reference** only.
- `bus17-simulateur-v2.html`: older prototype (cab view, SAE, rear-view mirror, ranks, articulated bus, timetables). **Interface reference**: the home page and the SAE panel of the HD-2D draw on it; its features (cab, mirror, doors, turn signals, ranks) are to be carried over.

## 10. Progress tracking (authoritative)

- **22/11/2026 — Restart, step 1 delivered**:
  - Data: SMMAG/M réso GTFS (`data.mobilites-m.fr/api/gtfs/SEM`, ODbL) → 2 directions of the 17 (~7.2 km, 20–21 stops, departures by service and calendar). Route smoothed (12 m Gaussian) and resampled every 2 m. **IGN RGE ALTI** altitudes (Géoplateforme API, 1 m DTM) every 10 m, bridges filled (60 m morphological closing), smoothed over 40 m: 210–289 m, steepest grade 9.4 %. Real skyline in 2 planes: distant mountains (7–31 km, from the centre) and nearby relief (< 6.4 km) recomputed from 19 viewpoints along the route, interpolated by the camera position.
  - Minimap: vector OSM background (Geofabrik extract, ODbL, attribution shown), north up, wheel/buttons, drag, follows the bus, 3 sizes (M).
  - Rendering: true perspective projection of each route point (heading + altitude), chase camera pitching with the slope, road as nested bands, fog, dithered sky, sprites (bus in 5 views + brake lights, buildings, trees, street lamps, shelters + "17" poles).
  - Minimal gameplay: stop service (front of the bus within ±7 m of the pole, right-hand lane, full stop), missed stop, terminus, pause, R to put the bus back.
  - Test: `index.html?dir=0&s=1500&auto` starts straight away with an autopilot.

- **22/11/2026 — Home page + HD-2D prototype (v0)**:
  - Shared home page (`index.html`) inspired by the v2 prototype: direction ("ça monte / ça descend"), bus (articulated: soon), day (GTFS services, service of the day preselected), grid of the real departures (next departure highlighted), choice of engine. Choices remembered locally.
  - Service clock in both prototypes: real departure time, scheduled time at each stop (GTFS stop_times), early / late.
  - HD-2D: Three.js rendering in 300 pixelated lines + focus blur; real IGN relief (city + mountains up to 18 km: snowy Belledonne); ground = painted OSM map; OSM streets as ribbons (sidewalks, markings); 5,598 extruded OSM buildings (OSM heights, otherwise estimated); 8,698 OSM trees + scattered trees in the parks; shelters at the real positions of the stops; solid 12 m bus (doors on the right, brake lights); sun + shadows.
  - Free driving (bicycle model, steering by speed, real slope), collisions with the buildings (buildings touching the route ignored, penetration > 1 m), progress along the route ("HORS PARCOURS"), ground guidance (green chevrons, G), line diagram of the stops, SAE panel, 3 cameras (C), wheel zoom, R to put the bus back.
  - Tests: `hd2d.html?dir=1&day=x&dep=07:32&s=2900&auto&ff=60` (start at 2,900 m, 60 s simulated at once). Full run of both directions on autopilot without getting stuck.
  - Known limits: streets = overlapping ribbons (crossroads not handled), no lights or traffic, basic shelters, OSM buildings sometimes spilling over the roadway.

## 11. Glossary

- **Service**: a full trip from one terminus to the other at a given time.
- **Line diagram** (synoptique): linear diagram of the stops of the line with the position of the bus.
- **Segment**: elementary slice of road in the pseudo-3D engine.
- **Parallax**: scenery planes scrolling at different speeds depending on their distance.
- **GTFS**: standard format for transit data (stops, timetables, routes).
- **DTM** (MNT): digital terrain model (altitude).

## 12. Ideas noted (idees.txt, 22/11/2026)

| Idea                                                                                                               | Requirement equivalent                            |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Home page: bus type (accordion / normal)                                                                           | VEH-01                                            |
| Home page: time, direction of travel, day type (holidays, weekday, Saturday, Sunday, public holidays)              | GAME-01 + services (GTFS calendar/calendar_dates) |
| Day/night handling                                                                                                 | GFX-09                                            |
| Cab view                                                                                                           | GFX-05                                            |
| Passenger view                                                                                                     | to be created (P2)                                |
| Rear-view mirror (passengers getting on/off)                                                                       | GFX-07                                            |
| Door button                                                                                                        | GAME-02                                           |
| Cockpit: "stop requested" sign, expected arrival time at the next stop, name of the next stop, audio announcements | GAME-03, SND-01                                   |
| Linear passenger information panel (previous / next / following)                                                   | GAME-04 (line diagram)                            |
| Bus shelters                                                                                                       | GFX-08                                            |

## 13. Wishlist

Ideas of the owner's wishlist (`idees.txt`, merged here on 20/12/2026) that no requirement covers yet. The detailed follow-up is in the GitHub issues (#n).

- Richer buildings and hand-drawn monuments (#16).
- Two-player co-operative mode, screen split vertically or horizontally (#51).
