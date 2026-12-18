// @ts-check
/**
 * State of one player (#51): the vehicle and how it drives, its route and service, its score and its view.
 * The city (tiles, traffic, people, the other buses and trams), the clock and the debug tools stay shared in
 * main.js. Only state lives here; main.js still holds the code that drives it.
 */
import { Doors } from './stops.js';
import { Drive } from './drive.js';
import { IndicatorSwitch } from './indicators.js';
import { OrbitCamera } from './orbit.js';
import { RailDrive, tramGeometry } from './tram.js';
import { busGeometry } from './trailer.js';

/** @typedef {import('../settings/settings.js').Settings} Settings */
/** @typedef {import('../world/track.js').Track} Track */
/** @typedef {import('./mirrors.js').Mirrors} Mirrors */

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
   * @param {Settings} S @param {string} vehicle 'tram' or a bus model of game.json
   */
  constructor(S, vehicle) {
    /** drives a tram (#139): the menu passes `bus=tram` for a tram line */
    this.isTram = vehicle === 'tram';
    this.tramShape = this.isTram ? tramGeometry(S.tramCar, S.bus) : null;
    /** @type {import('./trailer.js').BusGeometry} */
    this.shape = this.tramShape ?? busGeometry(S, vehicle);
    /** driving parameters of the vehicle (the tram shares the speed rule of the bus) */
    this.driveParams = this.isTram
      ? /** @type {typeof S.drive} */ (/** @type {unknown} */ (S.tramDrive))
      : S.drive;
    /** the tram on its track (#139), null for a bus */
    this.rail = this.tramShape ? new RailDrive(S.tramDrive, this.tramShape) : null;
    /** @type {Drive | RailDrive} */
    this.drive = this.rail ?? new Drive(S.drive, this.shape);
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
    /** accelerator pressed, 0 to 1, for the engine sound */
    this.throttle = 0;
    /** tram manipulator asked by the keys or the gamepad: 1 traction, 0 neutral, -1 brake (#139, #51) */
    this.lever = 0;
    /** height of the vehicle on the drivable surface (decides between a bridge deck and the ground below) */
    this.busZ = 0;
    /** darkness of the tunnel the vehicle is in (#175): 0 in the open, 1 deep inside */
    this.tunnelDark = 0;
    this.doors = new Doors(S.gameplay);
    /** whether the test pilot is stopping at a traffic light */
    this.autopilotHolds = false;

    // route and service, set by load()
    /** @type {Track} */
    this.track = /** @type {any} */ (null);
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
    /** speed limit of every sample of the rail track (m/s) (#139) */
    this.tramLimits = new Float64Array(0);
    /** junctions the tram calls for priority, the front of the tram at the last step, signals run, speeding */
    this.tramCalls = new Set();
    this.tramFront = 0;
    this.tramSignalsRun = 0;
    this.speeding = false;
    /** @type {import('./tramSignals3d.js').TramSignalLook | null} */
    this.tramSignalLook = null;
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

    // score
    /** red lights run (#77) */
    this.redLightsRun = 0;
    /** test pilot: time it has been held by the traffic, and the longest such wait (s), for ?auto runs (#95) */
    this.trafficWait = 0;
    this.trafficWaitMax = 0;
    this.bumps = 0;

    // view
    /** set by main.js once the renderer exists @type {Mirrors} */
    this.mirrors = /** @type {any} */ (null);
    this.camMode = 0;
    /** a tram is far longer than a bus: the exterior cameras start further away (#139) */
    this.zoom = this.isTram ? S.tramCar.cameraZoom : 1;
    this.camYaw = 0;
    this.orbit = new OrbitCamera(S.camera.orbit);
  }
}
