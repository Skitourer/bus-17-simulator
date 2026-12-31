# ADR 0027: Arcade mode, on foot and at the wheel of the parked cars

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
- Only the parked cars (ADR 0025) can be taken, never one with someone in it. A car taken leaves the parked cars and
  the drawing of its tile. A car left stays in the city as an obstacle and can be taken again; the oldest ones
  disappear beyond `arcade.keptCars`.
- The cars of the player are drawn with those of the traffic: same look, headlights at night, brake lights.
- Buildings, water, vehicles, high steps and the edge of a bridge stop the car. The traffic, the buses, the trams
  and the people who cross wait for it as for a player's bus, and a car pushed for long gives way.
- A car left in the way is no ghost: the traffic, the buses and the trams stop before it, whichever way it stands. Once
  it has kept them waiting for `arcade.towDelay` seconds in all, it is towed away (it disappears and the player is
  told), so that no line stays blocked. A car left beside the lane stays.
- The touch controls change during the game: the stick on foot, the steering slider and the pedals at the wheel.

## Consequences

- The next steps (timer, bumps, repair, police) build on this state.
- A person on a sidewalk stops before the car but does not jump aside: a car driven there passes through people,
  with no effect.
- The engine and the horn are those of the bus for now.
- The cars moved are forgotten when the page is loaded again.

## Rejected alternatives

- Replacing the pedestrian by a driver during the game: the code of a driver expects a route, a service, stops and
  a passenger panel, which a car has not.
- Taking the cars of the traffic: someone would have to be thrown out of them.
- Letting the buses pass through a car left on the road, or go round it: the first one shows, and the second one asks
  for a path that the fleet, which follows its route, does not have.
- Hiding every parked car near the player to draw them one by one: more draw calls in every street.
