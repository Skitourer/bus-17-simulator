// @ts-check
/**
 * State of one player (#51): the vehicle and how it drives, its route and service, its score and its view.
 * The city (tiles, traffic, people, the other buses and trams), the clock and the debug tools stay shared in
 * main.js. Only state lives here; main.js still holds the code that drives it.
 */
import { Doors } from './stops.js';
import { newOverSpeed } from './speedLimits.js';
import { Drive } from './drive.js';
import { Walk } from './walk.js';
import { IndicatorSwitch } from './indicators.js';
import { OrbitCamera } from './orbit.js';
import { RailDrive, tramGeometry } from './tram.js';
import { busGeometry } from './trailer.js';
import { toSec } from '../common/service.js';
import { newRecord } from './score.js';
import { WiperStalk } from './wipers.js';
import { HeadlightSwitch } from './headlights.js';
import { StuckWatch } from './stuck.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {import('./mirrors.js').Mirrors} Mirrors */
/** @typedef {import('../common/service.js').Seat} Seat */

/**
 * Overall length of a bus, both bodies of an articulated bus, or of a tram (m).
 * @param {import('./trailer.js').BusGeometry} shape @param {ReturnType<typeof tramGeometry> | null} tramShape
 */
function vehicleLength(shape, tramShape) {
  if (tramShape) return tramShape.tram.length;
  const t = shape.trailer;
  return t
    ? shape.bodyLength - shape.rearOverhang + t.hitchOffset + t.trailerWheelbase + t.trailerRearOverhang
    : shape.bodyLength;
}

export class Player {
  /**
   * @param {Settings} S @param {Seat} seat line, route, departure and vehicle chosen in the menu
   * @param {boolean} [walking] a pedestrian (#205): it walks in the city, its line and departure only tell
   * where and when it starts
   */
  constructor(S, seat, walking = false) {
    this.seat = seat;
    const vehicle = seat.bus;
    /** a pedestrian of the pedestrian mode (#205, ADR 0022), which drives nothing */
    this.isWalker = walking;
    /** departure of the service (s since midnight): the timetable of its stops counts from it */
    this.departure = toSec(seat.dep);
    /** its departure after the game clock's start, the earliest departure of the players (s): set by main.js */
    this.clockOffset = 0;
    /** drives a tram (#139): the menu passes `bus=tram` for a tram line */
    this.isTram = !walking && vehicle === 'tram';
    this.tramShape = this.isTram ? tramGeometry(S.tramCar, S.bus) : null;
    /** @type {import('./trailer.js').BusGeometry} */
    this.shape = this.tramShape ?? busGeometry(S, walking ? 'std' : vehicle);
    /** driving parameters of the vehicle (the tram shares the speed rule of the bus) */
    this.driveParams = this.isTram
      ? /** @type {typeof S.drive} */ (/** @type {unknown} */ (S.tramDrive))
      : S.drive;
    /** the tram on its track (#139), null for a bus */
    this.rail = this.tramShape ? new RailDrive(S.tramDrive, this.tramShape) : null;
    /** how the pedestrian walks, null for a driver */
    this.walk = walking ? new Walk(S.walk) : null;
    /**
     * the vehicle as it drives; a pedestrian's is its walk, which has the same place, heading and speed for
     * the code that only reads them (tiles, minimap, sounds around); the code of the vehicles skips it
     * @type {Drive | RailDrive}
     */
    this.drive = this.walk
      ? /** @type {Drive} */ (/** @type {unknown} */ (this.walk))
      : (this.rail ?? new Drive(S.drive, this.shape));
    /** overall length of the vehicle (m) */
    this.length = vehicleLength(this.shape, this.tramShape);
    /** turn signals (#119), and whether their lamps were lit at the last frame (relay tick) */
    this.indicators = new IndicatorSwitch(S.indicators);
    this.blinkWasOn = false;
    /** time before the next beep of the reversing alarm of the bus (s) */
    this.reverseTimer = 0;
    /** state of the doors and people asking for the next stop at the last step, for their sounds */
    this.soundDoors = 'closed';
    this.soundAlight = 0;
    /** index of the last stop announced, so that each is announced once, halfway to it */
    this.announced = -1;
    /** accelerator pressed, 0 to 1, for the engine sound */
    this.throttle = 0;
    /** tram manipulator position, 1 traction, 0 neutral, -1 brake (#139, #51); it springs back when let go */
    this.lever = 0;
    /** height of the vehicle on the drivable surface (decides between a bridge deck and the ground below) */
    this.busZ = 0;
    /** lean of the body in the bend, left side up positive (rad) */
    this.lean = 0;
    /** darkness of the tunnel the vehicle is in (#175): 0 in the open, 1 deep inside */
    this.tunnelDark = 0;
    this.doors = new Doors(S.gameplay);
    /** whether the test pilot is stopping at a traffic light */
    this.autopilotHolds = false;
    /** driving keys of this player held down @type {Record<keyof import('../common/types.js').DriveInput, boolean>} */
    this.keys = { up: false, down: false, left: false, right: false };
    /** pedals and wheel from this player's gamepad, null without one @type {import('../common/types.js').DriveInput | null} */
    this.padInput = null;

    // route and service, set by load()
    /** every route of the line, the player's one included @type {Track[]} */
    this.routes = [];
    /** @type {Track} */
    this.track = /** @type {any} */ (null);
    /** the guidance line of the route (#85) @type {import('./guidance.js').GuidanceLine} */
    this.guide = /** @type {any} */ (null);
    /** where the vehicle serves each stop @type {import('./kerb.js').StopPlace[]} */
    this.places = [];
    /** index of the first of its stops among the stops drawn in the world */
    this.firstStop = 0;
    /** red lights the bus crossed (#77) @type {import('./signals.js').RedLightWatch} */
    this.redLights = /** @type {any} */ (null);
    /** the two beams of its headlights, left and right @type {import('three').SpotLight[]} */
    this.headlights = [];
    /** the headlight switch: automatic, or forced on or off by the player */
    this.lightSwitch = new HeadlightSwitch(S.headlights);
    /** the lamps the switch lights, set by main.js with the vehicle @type {ReturnType<typeof import('./bus3d.js').makeHeadlamps>} */
    this.headlamps = /** @type {any} */ (null);
    /** the input of the last simulation step @type {import('../common/types.js').DriveInput} */
    this.input = { up: false, down: false, left: false, right: false };
    /** a bump of the last step, told once the world has moved @type {'bump' | null} */
    this.event = null;
    /** started on another player's vehicle (#51): they pass through each other until they are clear */
    this.overlapping = false;
    /** offset of the bus lane at each route point (m to the right of the centre line) @type {Float64Array<ArrayBufferLike>} */
    this.lane = new Float64Array(1);
    /** @type {import('../common/types.js').LineData} */
    this.line = /** @type {any} */ (null);
    /** @type {import('../common/types.js').LineIndex} */
    this.lineIndex = /** @type {any} */ (null);
    /** the route along the right-most lane of the roads, where the buses drive (#85) @type {Track} */
    this.driveTrack = /** @type {any} */ (null);
    /** stop lines of the traffic lights along the route @type {import('./signals.js').RouteStopLine[]} */
    this.ownStopLines = [];
    /** the tram signals on the way of the tram (#139) @type {import('./tramSignals.js').TramStopLine[]} */
    this.tramLines = [];
    /** the block signals on its way (#237), and its route in the block sections @type {import('./tramSignals.js').TramStopLine[]} */
    this.blockLines = [];
    this.blockRoute = -1;
    /** speed limit of every sample of the rail track (m/s) (#139) */
    this.tramLimits = new Float64Array(0);
    /** the front of the tram at the last step, signals run, speeding */
    this.tramFront = 0;
    this.tramSignalsRun = 0;
    this.speeding = false;
    /** speed limit of every sample of the bus drive route (m/s) (#266) @type {Float64Array} */
    this.busLimits = new Float64Array(0);
    /** the over-speed rule of the bus, and the over-speeds of the bus or the tram (#266) */
    this.overSpeed = newOverSpeed();
    this.overSpeeds = 0;
    /** where each stop of the tram route is served @type {import('./tram.js').TramStop[]} */
    this.tramStopList = [];
    /** the 3D tram @type {ReturnType<typeof import('./tram3d.js').makeTram> | null} */
    this.tramLook = null;
    /** @type {ReturnType<typeof import('./bus3d.js').makeBus>} */
    this.bus = /** @type {any} */ (null);
    /** @type {import('./stops.js').StopService} */
    this.service = /** @type {any} */ (null);
    /** @type {import('./crowd.js').Crowd} */
    this.crowd = /** @type {any} */ (null);
    /** distance along the route (m) and time spent off it (s) */
    this.progress = 0;
    this.offT = 0;
    /** whether the bus is stuck or off the road (#281) */
    this.stuck = new StuckWatch(S.stuck);

    // score
    /** red lights run (#77) */
    this.redLightsRun = 0;
    /** test pilot: time it has been held by the traffic, and the longest such wait (s), for ?auto runs (#95) */
    this.trafficWait = 0;
    this.trafficWaitMax = 0;
    this.bumps = 0;
    /** bumps reported to the player (fast enough, after the cool-down), for its score (#51) */
    this.collisions = 0;
    /** stops served, on time or not, and missed, for the score of a split-screen game (#51) */
    this.record = newRecord();
    /** the service reached its terminus and its doors closed, and the points it had then */
    this.finished = false;
    this.finalPoints = /** @type {number | null} */ (null);
    /** the service was moved by a debug jump or teleport: its score is not a record (#280) */
    this.jumped = false;

    // view
    /** its part of the screen, with its HUD (#51): set by main.js @type {HTMLElement} */
    this.frame = /** @type {any} */ (null);
    /** the elements of its HUD by their data-hud name @type {Record<string, HTMLElement>} */
    this.hud = {};
    /** the stops on the synoptic of its route @type {HTMLElement[]} */
    this.stopMarks = [];
    /** its HD-2D pass, at the size of its view: set by main.js @type {import('./post.js').Post} */
    this.post = /** @type {any} */ (null);
    /** set by main.js once the renderer exists @type {Mirrors} */
    this.mirrors = /** @type {any} */ (null);
    /** the windscreen wipers, and the wet or snowy glass set by main.js with the vehicle */
    this.wipers = new WiperStalk(S.wipers);
    /** @type {import('./wipers.js').Glass} */
    this.glass = /** @type {any} */ (null);
    /** @type {import('./glass3d.js').GlassLook} */
    this.glassLook = /** @type {any} */ (null);
    this.camMode = 0;
    /** a tram is far longer than a bus: the exterior cameras start further away (#139) */
    this.zoom = this.isTram ? S.tramCar.cameraZoom : 1;
    this.camYaw = 0;
    /** how far the exterior camera has moved from its usual place to pass under a bridge (m) */
    this.bridgeShift = { x: 0, y: 0, z: 0 };
    /** angle of the pedestrian's camera above the horizon, set by the mouse (#205) */
    this.lookPitch = S.walk.camera.pitch;
    this.orbit = new OrbitCamera(S.camera.orbit);
  }

  /**
   * The player's own time (s since midnight) at the game time `t`: the game clock starts at the earliest
   * departure of the players, and each player leaves at once on its own timetable (#51).
   * @param {number} t
   */
  time(t) {
    return t + this.clockOffset;
  }

  /** Time the timetable gives for a stop (s since midnight). @param {{t?: number}} stop */
  sched(stop) {
    return this.departure + (stop.t || 0);
  }
}
