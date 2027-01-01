# ADR 0027: Arcade mode, on foot and at the wheel of the cars

_[Français](0027-arcade-mode.fr.md)_ · Status: accepted · Date: 2026-12-31

## Context

The owner wants an arcade mode, "Grenoble en panne !": a repairer of the transit network runs to a car, drives to
a broken-down bus or tram and repairs it, without violence. It is built in steps. The first one is the free roam:
walk, take a parked car, drive it, get out. Until now the game chose once, when it loaded, between a pedestrian
and a driver.

## Decision

- The arcade is a mode of the menu, played alone, that starts at a stop like the pedestrian mode (`mode=arcade` in
  the address, with the same stop and time). Its menu offers a few places and moments instead of a service; it finds
  by itself the line and the departure the game needs to place the start.
- The player stays the pedestrian of ADR 0022 all along. Being at the wheel is a state, as riding a bus is: the
  car is a `Drive` (the bicycle model of the bus) with the body of a car and values of its own
  (`arcade` in `game.json`), and the pedestrian is carried at its middle. The tiles, the map, the lines around and
  the street lights, which follow the pedestrian, need no change.
- Any car can be taken, parked (ADR 0025) or in the traffic, even moving; the nearest one is. The owner asked for it on
  2026-12-31, after a first version limited to the parked cars. A parked car taken leaves the drawing of its tile; a
  car of the traffic leaves the simulation and stops at once, so that the player drives off. A car left stays in the city as an obstacle and
  can be taken again; the oldest ones disappear beyond `arcade.keptCars`.
- Nobody is hurt or pulled out: the driver of a car taken is next to it at once, walks to the nearest sidewalk (the
  traffic brakes for them) and grumbles there, jumping under a bubble (`src/hd2d/evicted.js`, `arcade.evicted`).
- The player runs at twice the jog of the pedestrian mode, without tiring: the run key, forward tapped twice and held,
  the stick of a gamepad pushed fully, or the thumb slid beyond the circle of the touch stick (`src/common/run.js`,
  `arcade.run`).
- The car is seen from behind or from its driver's seat (C, "Vue" on a phone). The inside is one model for every car,
  drawn over the world as the inside of the bus is; the bonnet is the one of the car itself (`src/hd2d/carInside.js`).
- The cars of the player are drawn with those of the traffic: same look, headlights at night, brake lights.
- Buildings, water, vehicles, high steps and the edge of a bridge stop the car. The traffic, the buses, the trams
  and the people who cross wait for it as for a player's bus, and a car pushed for long gives way.
- A car left in the way is no ghost: the traffic, the buses and the trams stop before it, whichever way it stands. Once
  it has kept them waiting for `arcade.towDelay` seconds in all, it is towed away (it disappears and the player is
  told), so that no line stays blocked. A car left beside the lane stays.
- A mission (`src/common/missions.js`) is the free roam with rules on top (`src/hd2d/mission.js`): `mission=nap` in the
  address, a start of its own, a broken-down bus that is an obstacle like a car left, but never towed. The way there is
  worked out once, backwards from the bus over the lanes of the traffic (about 0.1 s for the whole city), so that it is
  read at once from any street, four times a second. A new try puts the player back at the start without loading again.
- The rules of a mission hold the whole game as one state (called, running, repairing, repaired, late). The player stands
  still for the call and the repair, and the action key does the one thing to do: one button on every device. The results
  are kept apart from the records of the lines and from the career.
- A tram out of order is a service of the fleet of trams that stands for good (`Fleet.strand`): the block signals, the
  collisions, the map and the drawing take it like the others. A bus out of order stays apart, against the kerb.
- The bus the player drives in a mission is the same state as the car, with the size and the driving of the bus: nothing to
  load again. It has no panel nor inside view, which stay with the driver mode.
- A mission is a list of places to reach one after the other, with a job at some of them.
- Each mission has a repair that shows what is mended. They share one small contract (time passes, one action, done, cost of
  a mistake), so the rules of a mission do not know which one it is.
- The police cars are cars of the traffic with a mark, changed out of sight: they obey the lights and the other drivers
  like the rest, and need no driving of their own. They do not chase the player.
- The touch controls change during the game: the stick on foot, the steering slider and the pedals at the wheel.

## Consequences

- The next steps (other characters) build on this state.
- A person on a sidewalk stops before the car but does not jump aside: a car driven there passes through people,
  with no effect.
- The engine and the horn are those of the bus for now.
- The mirrors of the inside show nothing, and the seat view has no wipers.
- The cars moved are forgotten when the page is loaded again.

## Rejected alternatives

- Searching the way from the player each time (A*): the same search many times over, and a way that flickers between two
  streets of about the same length.
- Replacing the pedestrian by a driver during the game: the code of a driver expects a route, a service, stops and
  a passenger panel, which a car has not.
- A breath gauge that limits the run: one more thing to watch in the city, for no gain before the timed missions.
- Letting the buses pass through a car left on the road, or go round it: the first one shows, and the second one asks
  for a path that the fleet, which follows its route, does not have.
- Hiding every parked car near the player to draw them one by one: more draw calls in every street.
