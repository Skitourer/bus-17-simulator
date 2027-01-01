// @ts-check
/**
 * HD-2D prototype: the real Grenoble (IGN relief, OSM buildings and trees) in low-resolution 3D + sprites,
 * free driving, progress along the route of the chosen line (17, 18, N62), stops served at the real times.
 */
import * as THREE from 'three';
import { Track } from '../world/track.js';
import { departuresOf, showLineNumber } from '../common/lines.js';
import { tilesNear, tilesToDrop, tilesToStream } from './tiling.js';
import { Minimap } from '../ui/minimap.js';
import { demandFactor } from './demand.js';
import {
  readParams,
  ServiceClock,
  startAt,
  dayLabel,
  dayTypeDates,
  dayTypeOn,
  weekdaysOn,
  alignDate,
  dateLabel,
  parisToUtc,
  hms,
  hm,
  delta,
  toSec,
} from '../common/service.js';
import { skyAt } from '../common/astro.js';
import { skyLook, towards } from './daylight.js';
import { setBillboardLight } from './instances.js';
import { dayOfYear, seasonLook } from './season.js';
import { DECK_DEPTH, Ground } from './ground.js';
import { buildWorld } from './world.js';
import { BuiltUpStreets } from './lamps.js';
import { busDriverWindows, busHeadlampGeometry, makeBus, makeHeadlamps, setBusLights } from './bus3d.js';
import { busGeometry } from './trailer.js';
import { Drive, obstacles } from './drive.js';
import { MovedCars, carBody, exitSpots, nearestDriven, settleLook, waitsBehind } from './freeCar.js';
import { Post } from './post.js';
import { splitRender, splitScreen, viewAt } from './split.js';
import { TouchControls } from './touchControls.js';
import { leverDrive, stepLever } from '../common/lever.js';
import { breakdown, maxPoints, points, positionGap, ranking, recordStop, stars, stopGap } from './score.js';
import {
  keepRecord,
  readRecords,
  recordAllowed,
  recordKey,
  saveRecords,
  starText,
} from '../common/records.js';
import { openedLines, rankOfBus, rankOfLine, reaches } from '../common/unlocks.js';
import { gameOf, readGames, saveGames, withGame, withoutGame } from '../common/savedGames.js';
import { resumeService, resumedPlan, savedService } from './savedService.js';
import { FreeFly, findStop, stepStop, turboDrive } from './debug.js';
import { StopService, drawService, serviceSeed } from './stops.js';
import { Crowd } from './crowd.js';
import { StressTest } from './stress.js';
import { Fleet, projectOnTrack, scheduledPosition } from './fleet.js';
import { motionOf } from './fleetMotion.js';
import { daySchedule, linesThrough, mapColours, networkBuses } from './lineNetwork.js';
import { OtherBuses } from './otherBuses.js';
import { RoadNetwork, Traffic, groundPose, nearestTo, polylinePoint } from './traffic.js';
import { TrafficLook } from './traffic3d.js';
import { RedLightWatch, SignalMap, routeStopLines, stopLineAhead } from './signals.js';
import { autopilotSpeed, bendSpeed } from './autopilot.js';
import { SignalLook } from './signals3d.js';
import {
  calledGroups,
  distinctPoles,
  limitAt,
  nextLimit,
  nextSignal,
  runAtStop,
  speedLimits,
  tramStopLines,
} from './tramSignals.js';
import { edgeLimits, overSpeedStep, routeLimits } from './speedLimits.js';
import { TramSignalLook } from './tramSignals3d.js';
import { addBufferStops } from './bufferStops3d.js';
import { BlockSystem, buildBlocks } from './tramBlocks.js';
import { Pedestrians, Walkways, crossingCentres } from './pedestrians.js';
import { PeoplePool, peopleSheet, personCell, walkerSheet } from './people.js';
import { OUTFITS, missionAfter, missionOf, missionPlaces } from '../common/missions.js';
import { keepMissionRecord, readMissionRecords, saveMissionRecords } from '../common/missionRecords.js';
import { Mission, arrowTo, isBoard, resultText, timeLeft } from './mission.js';
import { Repair } from './repair.js';
import { Circuit, CursorKeys } from './circuit.js';
import { AirTanks } from './airTanks.js';
import { Bag } from './bag.js';
import { Beacons3d } from './beacons3d.js';
import { CabinRoom } from './cabinRoom.js';
import { Climb } from './climb.js';
import { Winch } from './winch.js';
import { Carriage } from './carriage.js';
import { Roadblocks } from './roadblocks.js';
import { Tail } from './tail.js';
import { Van } from './van.js';
import { arrivals, lateness, serviceAgo, stopToMeet } from './chase.js';
import { Dishes } from './dishes.js';
import { BusRound, wayAlong } from './busRound.js';
import { FaultyBox, boxPlaces } from './faultyBox.js';
import { Boxes3d } from './boxes3d.js';
import { Police, patrol, policeDistance } from './police.js';
import { MissionHud, roadDistance } from './missionHud.js';
import { RouteFinder, headingAlong } from './routeFinder.js';
import { WayStrip } from './chevrons.js';
import { Smoke } from './smoke.js';
import { WalkerMotion } from './walkerMotion.js';
import {
  SegmentGrid,
  TileKerbs,
  kerbSegments,
  laneOffsets,
  offsetAt,
  placeStop,
  placeStops,
  shelterProbes,
} from './kerb.js';
import { networkStops, polesAround } from './cityStops.js';
import { CityStopsLook } from './stops3d.js';
import {
  drivingRoute,
  finish,
  guidanceLanes,
  guidanceLine,
  guidanceSteps,
  laneSpot,
  offRoadStretches,
} from './guidance.js';
import { linesNear, NearbyLines } from './nearbyLines.js';
import { Mirrors } from './mirrors.js';
import { Player } from './player.js';
import { INTERIOR_LAYER } from './interior.js';
import { framePoint } from './ridePlan.js';
import { DoubleTap } from '../common/run.js';
import { CarInside } from './carInside.js';
import { EvictedDrivers, wayOut } from './evicted.js';
import { grumblePool } from './grumble3d.js';
import { compactCabView, eyePosition, lookTarget, showsInsideMirror, steeringWheelAngle } from './views.js';
import { REPORT_KINDS, eyeOf, keepReport, localReports, sendReport } from './reports.js';
import { PatrolLog, patrolText, sensorReadings, spotEye } from './patrol.js';
/** @typedef {import('./stops.js').StopEvent} StopEvent */
import { LANGUAGES, initI18n, t } from '../i18n/i18n.js';
import { nextService, terminusChoice } from '../common/nextService.js';
import { MENU_KEY, gameQuery } from '../common/seats.js';
import { ARCADE_MOMENTS, menuOnMission, missionQuery } from '../common/arcadeStart.js';
import { RANKS, addService, driverOf, rankKey, readCareer, saveCareer, standing } from '../common/career.js';
import { drawPortrait } from '../ui/portrait.js';
import { showDriver } from './driverWindow.js';
import { alongStops, busRearAxle, nearestVehicle, takeOverQuery, timeParam, timeText } from './takeOver.js';
import { SEAT_ACTIONS, isAction, seatBindings, seatOfKey } from '../common/keys.js';
import { loadSettings } from '../settings/settings.js';
import { OVERRIDES_KEY } from '../settings/overrides.js';
import { bendRoll, bodyTilt, slopeAlong } from './tilt.js';
import {
  assignPads,
  combineInput,
  padBindingsWith,
  padChanges,
  padDrive,
  padLook,
  padState,
  padRunning,
  padWalk,
} from '../common/gamepad.js';
import { clearDistance, eyeLevelView, lookMove, pitchRange, restPitch, thirdPersonView } from './walkView.js';
import { overlaps, pushOut } from './walkRules.js';
import { messagesCorner } from './messages.js';
import { MouseLook } from './mouseLook.js';
import { applyPreferences, bindingsWith, loadPreferences, savePreferences } from '../settings/preferences.js';
import { Mixer, SoundPlayer } from './audio.js';
import { Kind } from './passingSounds.js';
import { RideSound } from './rideSound.js';
import { PassingVoices } from './passingVoices.js';
import {
  announceDue,
  announcesDirection,
  doorSound,
  masterGain,
  menuMusicGain,
  reverseAlarm,
  stopBell,
  viewPan,
} from './sounds.js';
import { createMusic, fadeOutMusic, playMusic } from '../common/music.js';
import { blinkOn } from './indicators.js';
import {
  NO_LIMITS,
  RailDrive,
  doorOffsets,
  evenGrade,
  modulePoses,
  railChain,
  progressBehindStart,
  trackEnds,
  railGuide,
  railLimits,
  railSpans,
  resample,
  roomAhead,
  tramGeometry,
  tramBody,
  tramHit,
  tramStops,
} from './tram.js';
import { OtherTrams } from './otherTrams.js';
import {
  flashLength,
  flashLevel,
  greetingGain,
  headOn,
  mayGreet,
  newGreetings,
  newGreetingState,
} from './greeting.js';
import { LoadProgress } from './loading.js';
import { showLoadingBus, showLoadingTram } from './loadingBus.js';
import { showLoadingNews } from './loadingNews.js';
import { makeTram, tramDriverWindows, tramHeadlampGeometry } from './tram3d.js';
import { cameraInTunnel, daylightShare, tunnelShade } from './tunnel.js';
import { ParkedCars, outlineDistance, placeNumber } from './roadside.js';
import { cameraUnderBridge, coversNear, railwayDecks } from './underBridge.js';
import {
  cabinBoxes,
  cloudySky,
  gameWeather,
  overcast,
  snowySeason,
  surfaceLook,
  weatherCar,
  weatherDrive,
} from './weather.js';
import { setSurfaceLook } from './surfaces.js';
import { createPrecipitation } from './precipitation.js';
import { Glass, buildUpRate } from './wipers.js';
import { GlassLook } from './glass3d.js';
import { groupAt, nextDepartures, stopGroups } from './stopDepartures.js';
import { DeparturesBoard } from './walkHud.js';
import { Ride, rideLeg, stopAt } from './ride.js';
import { RideInside } from './rideInside.js';
import { busDoorSetbacks } from './busRoom.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const P = readParams();
if (!location.search) location.replace('index.html');
const preferences = loadPreferences(storage(), LANGUAGES);
const bindings = bindingsWith(preferences.keys);
const padBindings = padBindingsWith(preferences.pad);
/** keys of each player on the keyboard: all of them for one player, two halves for more (#51) */
const seats = seatBindings(bindings, P.players.length);
/** debug mode: forced by `?debug`, or chosen in the settings and switched in game (#67) */
let debug = P.debug || preferences.debug;
/** the debug mode was on at some time of this game: no record can be kept (#280) */
let debugUsed = debug;
const S = await boot();
// the menu music goes on while the game loads, and fades out when the service starts
const music = createMusic();
playMusic(music, menuMusicGain(preferences.volume, S.audio));
/** every player of the game, one per seat of the address; the world lives around all of them (#51) */
const players = P.players.map((seat) => new Player(S, seat, P.mode !== 'drive'));
/**
 * the pedestrian of the pedestrian mode (#205, ADR 0022), played alone; null when driving. The vehicle-only
 * steps of the game skip it: drivePlayer, wipeGlass and the wipers, busRules / tramRules, pushTraffic, followService, startService,
 * addVehicle, placeVehicle, the crowd of a service, buildSynoptic, playerHud, greetPlayers, its own engine
 * sound, the take-over of a vehicle, the end of a service and the patrol
 */
const walker = players.find((one) => one.isWalker) ?? null;
/** the arcade mode (ADR 0027): the pedestrian may take the cars and drive them */
const arcade = P.mode === 'arcade';
/** what the player of the arcade mode has to do, null in a free roam */
const missionPlan = arcade ? missionOf(P.mission) : null;
/** how the pedestrian walks: the one of the arcade mode runs faster */
const walkParams = arcade
  ? {
      ...S.walk,
      runSpeed: S.arcade.run.speed,
      sprite: { ...S.walk.sprite, runCycle: S.arcade.run.cycle },
    }
  : S.walk;
if (walker?.walk) walker.walk.p = walkParams;
/** the players who drive a vehicle: all of them, or none in the pedestrian mode */
const drivers = players.filter((one) => !one.isWalker);
/** touch controls for a single player (#281): split screens need keyboards or gamepads */
const touch =
  players.length === 1
    ? new TouchControls(
        /** @type {HTMLElement} */ (document.getElementById('touch')),
        S.touch,
        S.tramLever,
        walker ? 'walk' : players[0].isTram ? 'tram' : 'bus',
        touchAction,
      )
    : null;
if (touch) touch.canRun = arcade;
// three or four views draw the city three or four times: a nearer horizon, mirrors drawn less often (#51)
const { mirrorInterval, ...viewRange } = splitRender(S.render, S.splitScreen, players.length);
Object.assign(S.render, viewRange);
/** frames drawn, to draw the mirrors again every mirrorInterval frames */
let frameCount = 0;
/**
 * The player the code at hand is about: its vehicle, route, service, score and view (#51). The first player
 * by default; forEachPlayer() makes each player the current one in turn.
 */
let player = players[0];

/**
 * Run `fn` for each player in turn, that player being the current one meanwhile.
 * @param {(one: Player, index: number) => void} fn
 */
function forEachPlayer(fn) {
  players.forEach((one, k) => withPlayer(k, () => fn(one, k)));
}

/**
 * Run `fn` with the k-th player as the current one, such as an action of its keys or gamepad.
 * @template T @param {number} k @param {() => T} fn @returns {T}
 */
function withPlayer(k, fn) {
  const before = player;
  player = players[k];
  try {
    return fn();
  } finally {
    player = before;
  }
}
// sounds start at the first key press or click on the page (browser rule); each player has its own (#51)
const mixer = new Mixer(masterGain(preferences.volume, S.audio));
const speech = {
  announce: preferences.announcements,
  language: document.documentElement.lang || 'fr',
  queue: players.length > 1,
};
const sounds = players.map((one) => new SoundPlayer(S.audio, mixer, speech, one.isTram ? 'tram' : 'bus'));
// a passenger hears the bus or the tram it rides with the sounds of its driver
const rideSound =
  walker &&
  new RideSound(
    {
      bus: new SoundPlayer(S.audio, mixer, speech, 'bus'),
      tram: new SoundPlayer(S.audio, mixer, speech, 'tram'),
    },
    { bus: S.drive, tram: S.tramDrive },
  );
/** the sounds of the current player */
const sound = () => sounds[players.indexOf(player)];
for (const type of ['keydown', 'pointerdown']) addEventListener(type, () => mixer.wake());
/**
 * the vehicles around each player, heard on its own side of a split screen like its own vehicle; none when
 * the player turned them off in the settings
 */
const passing =
  preferences.vehicleSounds && S.vehicleSounds.voices > 0
    ? players.map(() => new PassingVoices(S.vehicleSounds))
    : null;

// ------------------------------------------------------------------ rendering
const canvas = /** @type {HTMLCanvasElement} */ ($('view'));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
// the matrices of the world are brought up to date once per view (renderView), not again by every pass
// drawn from it (interior, mirrors): each update walks the whole city (#51)
scene.matrixWorldAutoUpdate = false;
// sky, fog and lights follow the sun and the moon (#55): set by updateDaylight()
const fogColor = new THREE.Color();
scene.fog = new THREE.Fog(fogColor, S.render.fogNear, S.render.fogFar);
scene.background = fogColor;
const camera = new THREE.PerspectiveCamera(32, 16 / 9, 1, S.render.viewDistance);

// gradient sky (dome following the camera)
const sky = new THREE.Mesh(
  // just inside the far plane, so it is never clipped
  new THREE.SphereGeometry((S.render.viewDistance * 8) / 9, 24, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color() },
      mid: { value: new THREE.Color() },
      bot: { value: fogColor },
    },
    vertexShader:
      'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, bot; varying vec3 vDir;
    void main(){ float h = vDir.y; vec3 c = h < 0.03 ? bot : (h < 0.25 ? mix(bot, mid, (h-0.03)/0.22) : mix(mid, top, min(1.0,(h-0.25)/0.5)));
    float band = floor(h * 40.0) / 40.0; c = mix(c, c * 0.985, step(0.5, fract(band * 20.0)));
    gl_FragColor = vec4(c, 1.0);
    // a preprocessor directive must start its own line
    #include <colorspace_fragment>
    }`,
  }),
);
sky.renderOrder = -1;
scene.add(sky);

// lights: sky and ground, sun (or moon) with the shadows around the bus
const hemi = new THREE.HemisphereLight();
scene.add(hemi);
const sun = new THREE.DirectionalLight();
const sunDir = new THREE.Vector3(0, 1, 0);
// the street lights nearest to the bus really light the scene at night; a fixed count keeps the shaders
const lampLights = Array.from({ length: S.lights.realLights }, () => {
  const light = new THREE.PointLight(S.lights.lampColor, 0, S.lights.realLightDistance);
  scene.add(light);
  return light;
});
// the interior mirror draws the inside of the bus in its own pass, lit by the same lights
for (const light of [hemi, sun, ...lampLights]) light.layers.enable(INTERIOR_LAYER);
sun.castShadow = true;
sun.shadow.mapSize.set(S.render.shadowMapSize, S.render.shadowMapSize);
const shadowRadius = S.render.shadowRadius;
Object.assign(sun.shadow.camera, {
  left: -shadowRadius,
  right: shadowRadius,
  top: shadowRadius,
  bottom: -shadowRadius,
  near: 10,
  far: 900,
});
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// the view of each player: the first one of the page, cloned for the others (#51)
const firstFrame = /** @type {HTMLElement} */ (document.querySelector('.seat'));
players.forEach((one, k) => {
  const frame = k ? /** @type {HTMLElement} */ (firstFrame.cloneNode(true)) : firstFrame;
  frame.dataset.seat = String(k);
  if (k) players[k - 1].frame.after(frame);
  one.frame = frame;
  one.hud = Object.fromEntries(
    [...frame.querySelectorAll('[data-hud]')].map((el) => [/** @type {HTMLElement} */ (el).dataset.hud, el]),
  );
});
for (const one of players) {
  one.post = new Post(renderer, S.render.internalLines, S.render.tiltShiftBand);
  // the HUD keeps the places of the tram read-outs (next limit, next signal) even when they are hidden
  one.frame.dataset.vehicle = one.isWalker ? 'walk' : one.isTram ? 'tram' : 'bus';
  // a tram has no stop request: it serves every stop (#160)
  for (const id of ['saeAlight', 'cabStop']) one.hud[id].hidden = one.isTram;
  one.hud.camReset.onclick = () => one.orbit.reset();
}

/**
 * The part of the screen of each player's view (#51), and of the map with three players; each player's HUD
 * and HD-2D pass take the size of its view.
 */
let layout = splitScreen(1, innerWidth, innerHeight, false);
function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h, false);
  layout = splitScreen(players.length, w, h, preferences.split === 'sideBySide');
  players.forEach((one, k) => {
    const rect = layout.views[k];
    placeFrame(one.frame, rect);
    one.post.resize(rect.w, rect.h);
    sounds[k].setPan(players.length > 1 ? viewPan(rect, w, S.audio.splitPan) : 0);
  });
  const mapCell = layout.map;
  const map = $('map');
  map.classList.toggle('cell', mapCell !== null);
  if (mapCell) placeFrame(map, mapCell);
  else map.removeAttribute('style');
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ game state
/** driving input held by each driving action */
const DRIVE_KEYS = /** @type {const} */ ([
  ['accelerate', 'up'],
  ['brake', 'down'],
  ['left', 'left'],
  ['right', 'right'],
]);

/**
 * Set the driving input of the physical key on the player whose key it is; whether it was a driving key.
 * @param {string} code @param {boolean} down
 */
function holdDriveKey(code, down) {
  let used = false;
  for (const [action, input] of DRIVE_KEYS) {
    const k = seatOfKey(seats, action, code);
    if (k < 0) continue;
    players[k].keys[input] = down;
    used = true;
  }
  return used;
}

/** Release every driving key of every player (lost focus, report box). */
function releaseKeys() {
  for (const one of players) one.keys.up = one.keys.down = one.keys.left = one.keys.right = false;
}
// assigned once by load(), before the first frame
/** @type {Ground} */
let hf;
/** @type {ReturnType<typeof buildWorld>} */
let world;
/** decks of the railway bridges, for the exterior camera @type {import('./ground.js').Deck[]} */
let railDecks = [];
/** @type {Minimap} */
let minimap;
/** weather of the game (#78), its light under the clouds and its falling rain or snow (null when dry) */
/** @type {import('./weather.js').Weather} */
let weather = 'dry';
let clouds = { sun: 1, sky: 1 };
/** @type {ReturnType<typeof createPrecipitation>} */
let precipitation = null;
/** the traffic light rule of the buses: the decelerations of the traffic (#85) */
const lightRule = { braking: S.traffic.braking, maxBraking: S.traffic.maxBraking, atLine: S.signals.atLine };
// the other buses and trams speed up and slow down as when a player drives them
const busMotion = motionOf(S.drive, S.traffic.braking);
const tramMotion = motionOf(S.tramDrive, S.tramDrive.brakingStart);
// the game starts at the first departure of the players, the service taken a little before it to reach the
// first stop: the others wait for theirs (#51)
const clock = new ServiceClock(players.map((one) => one.seat.dep).sort()[0], S.gameplay.serviceLeadTime);
// a vehicle taken over mid-route goes on at the time of the game it was taken in (#218)
const takenAt = timeParam(new URLSearchParams(location.search).get('time'));
if (takenAt !== null && players.length === 1) clock.t = takenAt;
/** the saved game of the career the player goes on with, null for a service from its start (ADR 0026) */
let resumed = P.resume ? gameOf(readGames(storage()), { driver: P.career, line: P.line }) : null;
if (resumed && (resumed.route !== P.route || resumed.dep !== P.dep || resumed.bus !== P.bus)) resumed = null;
if (resumed) clock.t = resumed.time;
// every player leaves at once, its own clock showing its departure (#51): nobody waits at a terminus
for (const one of players) one.clockOffset = one.departure - clock.t0;
/** date of the game "YYYYMMDD" (#55), from the URL or the service @type {string} */
let gameDate = P.date;
/** service date "YYYYMMDD" whose timetable the game runs, set once the line is read @type {string} */
let timetableDay = '';
/** the terminus screen of a solo game (#232): how to take the offered service, null when none; `again` plays a mission again @type {{accept: (() => void) | null, again?: () => void} | null} */
let terminusScreen = null;
/** debug mode: shift of the light from the clock (s) */
let lightShift = 0;
/** sun elevation of the last daylight update (°), for the debug panel */
let sunElevation = 0;
let paused = false,
  running = false;
const CAMS = /** @type {const} */ (['hd2d', 'chase', 'sky']).map((id) => ({
  name: 'camera.' + id,
  ...S.camera[id],
}));
/** Views from inside the bus, after the exterior cameras in the C cycle. */
const INTERIOR = /** @type {const} */ (['cabin', 'passenger']);
const VIEW_COUNT = CAMS.length + INTERIOR.length;
const splitView = players.length > 1;
for (const one of players) {
  one.mirrors = new Mirrors(renderer, S.camera.mirrors, one.shape);
  // the pedestrian has a single view (#205)
  one.camMode = one.isWalker ? 0 : +(new URLSearchParams(location.search).get('cam') || 0) % VIEW_COUNT;
}
/**
 * Tiles of the world loaded on the way, off the corridor of the line (#149): the index, the loaded tiles,
 * a reader of the data files, and the tiles being fetched, loaded on the way or missing.
 */
const stream = {
  /** @type {import('./ground.js').TileIndex | null} */
  index: null,
  /** @type {Map<string, import('./ground.js').TileData>} */
  tiles: new Map(),
  /** @type {(file: string) => Promise<import('./ground.js').TileData>} */
  get: () => Promise.reject(new Error('not loaded')),
  /** @type {Set<string>} */
  pending: new Set(),
  /** @type {Set<string>} */
  streamed: new Set(),
  /** @type {Set<string>} */
  failed: new Set(),
};
/** dummy traffic of the performance test (?debug&stress=N) @type {StressTest | null} */
let stress = null;
/** the other buses of the line, set by load() @type {Fleet} */
let fleet;
/** @type {OtherBuses} */
let otherBuses;
/**
 * @typedef {import('./fleet.js').FleetDirection & {line: string, route: number,
 *   tramLines: import('./tramSignals.js').TramStopLine[], blockLines?: import('./tramSignals.js').TramStopLine[],
 *   gtfsStops: number[], waits: {x: number, y: number, h: number}[], sides: number[]}} TramDirection a tram
 *   route of the fleet (#140), with the places of its stops along its line route (#218), where people wait on
 *   their platforms and the side of each platform (1 right, -1 left), where a passenger gets off (#205)
 */
/** the other trams, on the tram lines through the loaded tiles (#140), set by load() @type {Fleet} */
let trams;
/** @type {TramDirection[]} */
let tramDirections = [];
/** @type {OtherTrams} */
let otherTrams;
/** the shape of a tram, whatever the players drive */
const TRAM_SHAPE = players.find((one) => one.tramShape)?.tramShape ?? tramGeometry(S.tramCar, S.bus);
/** distance from the front of the player's tram to each of its doors (m); the front door of a bus */
const TRAM_DOORS = doorOffsets(TRAM_SHAPE.tram, TRAM_SHAPE.frontDoorSetback);
/** the routes of every line on the service day, for the minimap (#130) @type {import('./lineNetwork.js').RouteSchedule[]} */
let networkRoutes = [];
let networkStep = 0;
/** line of each direction of the fleet: the chosen line, then the lines through its tiles @type {string[]} */
let fleetLines = [];
/** route of each direction of the fleet in its line file, to take its buses over (#218) @type {number[]} */
let fleetRoutes = [];
/**
 * the bus lines run around the pedestrian, asleep once far away (#205); null for the drivers, whose lines
 * all run
 * @type {NearbyLines<import('../common/types.js').LineData, import('./fleet.js').FleetDirection & {route?: number}> | null}
 */
let nearbyLines = null;
/**
 * every stop of the city around the pedestrian (#205): how it is drawn, the kerbs it stands at, all the stops
 * of the map, and what it was made for the last time
 * @type {{look: CityStopsLook, kerbs: TileKerbs, all: import('./cityStops.js').CityStop[], at: {x: number, y: number} | null, tiles: number, next: number} | null}
 */
let cityStops = null;
/** cars and bikes around the bus (#49) @type {Traffic} */
let traffic;
/** @type {TrafficLook} */
let trafficLook;
/** @type {SignalMap} */
let signals;
/** @type {SignalLook} */
let signalLook;
/** the tram signals of every tram route, the players' ones included @type {TramSignalLook | null} */
let tramSignalLook = null;
/** junctions the trams call for priority at the last step (#139) @type {Set<number>} */
let tramCalls = new Set();
/** the block sections of the tram tracks (#237), set by load() @type {BlockSystem | null} */
let blocks = null;
/** people walking in the streets (#50) @type {Pedestrians} */
let walkers;
/** the sidewalks they walk on, where "replace" puts the pedestrian back (#205) @type {Walkways} */
let walkways;
/** the captured mouse that turns the pedestrian (#205) */
const mouseLook = new MouseLook(canvas);
/** the run key is held (#205) */
let runHeld = false;
/** the pedestrian runs, from the press of the left stick until the stick rests (#205) */
let padRun = false;
/** forward tapped twice and held runs too in the arcade mode */
const forwardTap = new DoubleTap(S.arcade.run.doubleTap);
/** game time of the last warning of the pedestrian pushed by a vehicle (s) */
let pushedAt = -Infinity;
/** @type {PeoplePool} */
let walkerSprites;
/** the animated sprite of the pedestrian of the player, none when driving (#205) @type {PeoplePool | null} */
let ownSprite = null;
/** how the pedestrian of the player moves its body */
const walkerMotion = new WalkerMotion(walkParams);
/** the bus and tram directions of the fleets, for the boards of the stops (#205) @type {import('./stopDepartures.js').DepartureDirection[]} */
let departureDirections = [];
/** the stops the pedestrian reads a board at, one per pole or platform edge @type {import('./stopDepartures.js').StopGroup[]} */
let stopBoards = [];
/** the badge colours of the loaded lines, by line id (#205) @type {Map<string, import('./walkHud.js').LineLook>} */
const lineLooks = new Map();
/** the board of the next departures of the pedestrian, made at its first HUD @type {DeparturesBoard | null} */
let departuresBoard = null;
/** the buses and the trams the pedestrian rides (#205): fleet 0 the buses, 1 the trams @type {import('./ride.js').RideFleet[]} */
let rideFleets = [];
/** the pedestrian's ride: waiting at a door, on board, getting off (#205) */
const ride = new Ride(S.ride);
/** the action (board, get off) and the stop request pressed since the last step of the ride */
const rideAsked = { action: false, request: false, out: false };
/** the inside of the vehicle ridden, where the pedestrian walks among the passengers @type {RideInside | null} */
let rideInside = null;
/** On board, the view from inside (C), rather than from behind the vehicle (#205) */
let insideRide = true;
/** index of the stop last announced to the passenger, so that each is announced once, halfway to it */
let rideAnnounced = -1;
/** how far the view turned around the walker (right stick) or the vehicle ridden (mouse too), from behind it (rad) */
let viewYaw = 0;
/** The pedestrian looks through its own eyes (C), rather than from behind it (#205) */
let eyeLevel = false;
/** what stops the player's bus besides the water: buildings and the other buses @type {{hit: (x: number, y: number) => boolean}} */
let solid;
/** the cars parked beside the roads (#80) @type {ParkedCars} */
let parkedAround;
/**
 * The car the player of the arcade mode drives (ADR 0027).
 * @typedef {object} PlayerCar
 * @property {Drive} drive
 * @property {number} z height (m)
 * @property {number} colour number its colour is drawn from
 * @property {boolean} backing the brake or the reverse is pressed
 * @property {number} yaw heading the camera follows, a little late (rad)
 * @property {number} viewZ height the camera follows (m)
 * @property {number} idle time since the player last looked around (s)
 * @property {number} bumps those it took in a mission
 * @property {boolean} broken it broke down after too many of them
 * @property {typeof S.bus} body its size and its axles
 * @property {boolean} bus it is the bus of a mission, not a car
 * @property {boolean} [police] it is a police car
 */
/** the car the pedestrian drives, null on foot */
let carDriven = /** @type {PlayerCar | null} */ (null);
/** the cars it left on its way */
const movedCars = new MovedCars(S.traffic, S.arcade.keptCars, S.roadside.levelGap);
/** a car drives like a bus but for the values of its own @type {typeof S.drive} */
let carParams = { ...S.drive, ...S.arcade.drive };
/** the car is seen from its driver's seat (C), rather than from behind */
let insideCar = false;
/**
 * The mission of the arcade mode under way (ADR 0027).
 * @typedef {object} MissionGame
 * @property {import('../common/missions.js').MissionPlan['id']} id of its plan @property {Mission} rules
 * @property {Police} police
 * @property {boolean} atWork whether the player got to the job of this place
 * @property {BrokenDown | null} vehicle the one that has broken down @property {string} stop where it stands
 * @property {Visit[]} visits the places to reach on foot, in any order @property {Beacons3d | null} beacons their light
 * @property {Dishes | null} dishes those to deliver @property {Chase | null} chase the tram to catch
 * @property {Pursuit | null} pursuit the van to follow
 * @property {Lift | null} lift the cable car to mend once the tram is
 * @property {Goal} target the place to reach now
 * @property {Round | null} round the end of its service, once the player drives it
 * @property {FaultyBox | null} search the boxes along a tram, null for a bus @property {Boxes3d | null} boxes their drawing
 * @property {CursorKeys} cursor
 * @property {RouteFinder} finder @property {WayStrip} strip @property {MissionHud} hud
 * @property {number} wait time before the way and the hints are worked out again (s)
 * @property {number} left distance to the vehicle by the streets (m)
 */
/**
 * A vehicle that has broken down, at its middle; its outline as `outlineDistance` takes it.
 * @typedef {{kind: 'bus' | 'tram', line: string, x: number, y: number, z: number, h: number,
 *   size: {carLength: number, carWidth: number}}} BrokenDown
 */
/** A place to reach: the vehicle, or a stop it must call at. @typedef {Omit<BrokenDown, 'kind'> & {kind: BrokenDown['kind'] | 'stop' | 'visit' | 'platform' | 'van', name: string, along?: number}} Goal */
/** One of the places to reach on foot, and the way there from everywhere. @typedef {{goal: Goal, finder: RouteFinder, done: boolean}} Visit */
/**
 * The tram to catch: its direction, its departure (s since midnight, null before it is chosen), the platforms where it
 * can be boarded with the index of their stops, the one to go to, the stop where the child gets off, when the tram
 * gets to the platform (s), and how late it is (s).
 * @typedef {{dir: number, from: number, end: number, dep: number | null, at: number, wait: number, late: number,
 *   platforms: {goal: Goal, finder: RouteFinder, stop: number}[]}} Chase
 */
/**
 * The van to follow: its way from the start, itself and its height (m) once it drives, how the player follows it, the
 * time the siren still sounds (s), the times it was used too early, whether the van is stopped, and how it was lost.
 * @typedef {{way: import('./routeFinder.js').WayAhead, van: Van | null, z: number, tail: Tail, siren: number, faults: number,
 *   caught: boolean, lost: 'near' | 'far' | 'gone'}} Pursuit
 */
/**
 * The cable car: the place of its station and the way there, the way to the tram before, the inside of a cabin, and the
 * ride up once it is mended.
 * @typedef {{goal: Goal, finder: RouteFinder, before: RouteFinder, room: CabinRoom, climb: Climb | null}} Lift
 */
/**
 * The bus driven to its terminus: its route, its place along it (m), the stops left, and where it starts (m).
 * @typedef {{track: Track, s: number, aside: number, rules: BusRound, goals: Goal[], from: number}} Round
 */
let missionGame = /** @type {MissionGame | null} */ (null);
/** where the left stick of the gamepad pushes on a board @type {import('../common/types.js').DriveInput | null} */
let padPieces = null;
/** the smoke of what has broken down, only in a mission @type {Smoke | null} */
let smoke = null;
/** the inside of the car, made at its first view @type {CarInside | null} */
let carInside = null;
/** the drivers whose car the player took, at the roadside */
const evicted = new EvictedDrivers(S.arcade.evicted, S.pedestrians.speed, S.pedestrians.obstacleRadius);
/** the bubbles over them, only in the arcade mode @type {ReturnType<typeof grumblePool> | null} */
let grumbles = null;
const CAR_BODY = /** @type {typeof S.bus} */ ({ ...S.bus, ...carBody(S.traffic) });
/** the outline of a car for `outlineDistance` */
const CAR_OUTLINE = { carLength: S.traffic.carLength, carWidth: S.traffic.carWidth };
/** called with the game canvas right after the next frame is drawn, for a report screenshot (#193) @type {((canvas: HTMLCanvasElement) => void) | null} */
let shotRequest = null;
/** road lanes and lane sizes where a debug minimap click puts the bus (#180) */
let pickLanes = /** @type {import('./guidance.js').GuidanceLane[]} */ ([]),
  pickSizes = { laneWidth: 0, bodyWidth: 0, kerbMargin: 0 };
// debug mode: free flight, collisions off (ghost), turbo
const fly = new FreeFly(S.debug, S.camera.orbit);
const flyKeys = { up: false, down: false, fast: false };
let flying = false,
  ghost = false,
  fps = 60;

/** @param {string} text */
function toast(text, kind = 'info') {
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.textContent = text;
  player.hud.toasts.appendChild(d);
  setTimeout(() => d.remove(), 2800);
}

/**
 * On the compact HUD of a phone, the messages of a player go under what shows in the left column.
 * @param {Player['hud']} hud
 */
function placeMessages(hud) {
  if (!document.body.classList.contains('compact')) return;
  const seat = /** @type {HTMLElement} */ (hud.toasts.parentElement);
  const origin = seat.getBoundingClientRect();
  const shown = (/** @type {HTMLElement[]} */ ...elements) =>
    elements
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0)
      .map((box) => ({
        left: box.left - origin.left,
        right: box.right - origin.left,
        top: box.top - origin.top,
        bottom: box.bottom - origin.top,
      }));
  const header = /** @type {HTMLElement} */ (seat.querySelector('.syn'));
  const goal = /** @type {HTMLElement} */ (seat.querySelector('.mission .goal'));
  const panels = [hud.sae, hud.departures, hud.mirrorC, header, goal, hud.missionClock, hud.missionHint];
  const mirror = shown(hud.mirrorL)[0] ?? null;
  const warning = messagesCorner(shown(...panels), mirror, S.touch.gap);
  const list = messagesCorner(shown(...panels, hud.offroute), mirror, S.touch.gap);
  seat.style.setProperty('--messages-x', `${warning.x}px`);
  seat.style.setProperty('--off-route-y', `${warning.y}px`);
  seat.style.setProperty('--messages-y', `${list.y}px`);
}
// a panel that shows, hides or grows moves the messages, even one already on screen
for (const { hud } of players) {
  const observer = new ResizeObserver(() => placeMessages(hud));
  for (const panel of [
    hud.sae,
    hud.departures,
    hud.offroute,
    hud.mirrorL,
    hud.mirrorC,
    hud.mission,
    hud.missionHint,
  ])
    observer.observe(panel);
}

/**
 * distance along the route of its nearest point (local search around `hint`, or global)
 * @param {number} x @param {number} y @param {number} hint @param {number} win 0 = global search
 */
function nearest(x, y, hint, win) {
  const st = player.track.step;
  const i0 = win ? Math.max(0, Math.floor((hint - win) / st)) : 0;
  const i1 = win ? Math.min(player.track.n - 1, Math.ceil((hint + win) / st)) : player.track.n - 1;
  let best = 1e18,
    bi = i0;
  for (let i = i0; i <= i1; i++) {
    const d = (player.track.x[i] - x) ** 2 + (player.track.y[i] - y) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return { s: bi * st, d: Math.sqrt(best) };
}

/** Distance to the right of the route centre line where the bus drives, at `s` (m along the route). @param {number} s */
function laneAt(s) {
  return offsetAt(player.lane, player.track.step, s);
}

/** Place the bus on the line the buses drive (#85), at `s` m along the route. @param {number} s */
function placeOnRoute(s) {
  if (player.rail) {
    const p = player.track.pos(s);
    player.rail.place(p.x, p.y, p.h);
    return afterTramMove();
  }
  const p = player.driveTrack.pos(s);
  player.drive.place(p.x, p.y, p.h);
  player.busZ = hf.routeHeight(player.driveTrack, s); // on the deck or under it, as the route goes
  player.progress = s + player.shape.rearOverhang;
  player.camYaw = p.h;
}

/** Put the front of the tram `front` m along its track (#139). @param {number} front */
function placeTram(front) {
  /** @type {RailDrive} */ (player.rail).placeAt(front);
  afterTramMove();
}

/** Put the vehicle back where a saved game left it, stopped. @param {import('../common/savedGames.js').SavedGame['place']} place */
function placeSaved(place) {
  if (player.isTram) return placeTram(place.front);
  player.drive.place(place.x, place.y, place.h);
  if (player.drive.trailer && place.trailer) player.drive.trailer.commit({ ...place.trailer });
  player.busZ = place.z;
  player.progress = place.progress;
  player.camYaw = place.h;
}

/** Progress of the tram while it stands behind its first stop, null past it. */
function tramBehindStart() {
  const first = player.tramStopList[0];
  return first ? progressBehindStart(player.tramFront, first.front, player.track.stops[0].s) : null;
}

/** Height of the rail track under the back of the front module: the deck on a bridge (#164). */
function tramZ() {
  return player.driveTrack.pos(/** @type {RailDrive} */ (player.rail).front - player.shape.bodyLength).z;
}

/**
 * Surface under the current player's vehicle at (x, y), near height `zRef`. A tram stays on its track: the
 * height of the track as far ahead of its front module's back as the point lies, whatever crosses it there.
 * @param {number} x @param {number} y @param {number} zRef
 */
function underPlayer(x, y, zRef) {
  if (!player.rail) return hf.surface(x, y, zRef);
  const { x: x0, y: y0, h } = player.drive;
  const ahead = (x - x0) * Math.cos(h) + (y - y0) * Math.sin(h);
  return player.driveTrack.pos(player.rail.front - player.shape.bodyLength + ahead).z;
}

/** Height, progress along the route and camera of the tram after a move. */
function afterTramMove() {
  const r = /** @type {RailDrive} */ (player.rail);
  player.busZ = tramZ();
  player.tramFront = r.front;
  const c = player.drive.center;
  player.progress = tramBehindStart() ?? nearest(c.x, c.y, 0, 0).s;
  player.camYaw = player.drive.h;
}

/**
 * The rail track of a tram route (#139): its matched tracks resampled every `step` m, at the height of the
 * ground, or of the deck on a bridge, with the given stops; and the speed limit of every point (m/s). Null
 * when the route has no matched track.
 * @param {import('./tram.js').TracksData} tracks @param {import('../common/types.js').LineData} data
 * @param {number} routeIndex @param {import('../common/types.js').Stop[]} stops
 */
function railOf(tracks, data, routeIndex, stops) {
  const chain = railChain(tracks, data.id, routeIndex);
  if (!chain) return null;
  const { points, levels, limits } = resample(chain.points, chain.levels, data.step, chain.limits);
  const heights = evenGrade(
    points.map(([x, y], k) => (levels[k] === 1 ? hf.deckAt(x, y) : null) ?? hf.trackHeight(x, y)),
    data.step,
    S.trams.maxGrade,
  );
  const pts = points.flatMap(([x, y], k) => [x, y, heights[k]]);
  return {
    track: new Track({ ...data.routes[routeIndex], pts, stops }, data.step),
    limits: speedLimits(limits, S.tramSignals.defaultSpeedLimit),
  };
}

/** Where the stops of a tram route lie along its rail track (#139). @param {import('./tram.js').TracksData} tracks @param {Track} rail @param {string} lineId @param {number} routeIndex @param {{x: number, y: number}[]} stops */
function tramStopsOf(tracks, rail, lineId, routeIndex, stops) {
  return tramStops(rail, stops, tracks.routes[lineId]?.[routeIndex]?.stops ?? [], tracks.platforms, {
    length: TRAM_SHAPE.tram.length,
    halfWidth: TRAM_SHAPE.bodyWidth / 2,
    frontDoorSetback: TRAM_SHAPE.frontDoorSetback,
    stopMargin: S.tramCar.stopMargin,
    waitOffset: S.tramCar.waitOffset,
  });
}

/**
 * The view settings of an inside view: the cab of the tram has its own (#139); a phone frames the cab
 * views its own way (#281).
 * @param {(typeof INTERIOR)[number]} id
 */
function insideView(id) {
  if (id !== 'cabin') return S.camera[id];
  const view = player.isTram ? S.camera.tramCabin : S.camera.cabin;
  if (!document.body.classList.contains('compact')) return view;
  const frame = player.frame;
  return compactCabView(view, frame.clientWidth / Math.max(1, frame.clientHeight));
}

/** Side of the doors at the next stop: 1 right, -1 left (the platform of a tram stop). */
function doorSide() {
  return player.tramStopList[player.service.next]?.side ?? 1;
}

/**
 * Where the world is seen from: the free-flight camera while flying (#124), the vehicle of each player
 * otherwise (#51).
 * @returns {{x: number, y: number}[]}
 */
function viewers() {
  return flying ? [{ x: fly.x, y: fly.y }] : players.map((one) => one.drive.center);
}

/**
 * Load the tiles of the world near the viewers that are off the corridor of the line, a few at a time, and
 * forget them once far from all of them (#149). Without a tile the ground is the natural terrain.
 * @param {{x: number, y: number}[]} points viewers (m)
 */
function streamTiles(points) {
  const index = stream.index;
  if (!index) return;
  const busy = {
    has: (/** @type {string} */ key) =>
      stream.tiles.has(key) || stream.pending.has(key) || stream.failed.has(key),
  };
  for (const key of tilesToStream(index, busy, points, S.tiles.streamRadius)) {
    if (stream.pending.size >= S.tiles.streamFetches) break;
    stream.pending.add(key);
    stream
      .get(`tiles/t_${key}.json`)
      .then((tile) => {
        if (stream.tiles.has(key)) return;
        hf.addTile(key, tile);
        world.addTile(key, tile);
        stream.streamed.add(key);
      })
      .catch((error) => {
        stream.failed.add(key);
        console.warn('tile not loaded', key, error);
      })
      .finally(() => stream.pending.delete(key));
  }
  for (const key of tilesToDrop(index, stream.streamed, points, S.tiles.streamUnloadRadius)) {
    world.removeTile(key);
    hf.removeTile(key);
    stream.streamed.delete(key);
  }
}

// ------------------------------------------------------------------ loading
/** Draw the loading percentage (#201). @param {number} percent */
function showLoadPercent(percent) {
  $('loadFill').style.width = percent + '%';
  $('loadBar').setAttribute('aria-valuenow', String(percent));
  $('loadPercent').textContent = t('game.loadingPercent', { percent });
}

async function load() {
  const first = players[0];
  document.title = t('game.pageTitle', { line: P.line });
  for (const badge of document.querySelectorAll('.badge'))
    showLineNumber(/** @type {HTMLElement} */ (badge), P.line);
  $('loadMsg').textContent = t('game.loadingCity');
  // the vehicle of the line, from three-quarters front, while the city loads: the bus at once, the tram
  // once its line (colour) is read
  const loadBus = /** @type {HTMLCanvasElement} */ ($('loadBus'));
  // no vehicle to show for a pedestrian (#205)
  loadBus.hidden = first.isTram || first.isWalker;
  let releaseLoadBus = loadBus.hidden ? () => {} : showLoadingBus(loadBus, first.shape, S, P.line);
  const loadProgress = new LoadProgress(S.loading, showLoadPercent);
  const newsSeen = showLoadingNews(S.news, storage());
  const get = readData;
  const [
    index,
    networkData,
    map,
    terrain,
    tileIndex,
    roads,
    landmarks,
    tracks,
    railways,
    roadside,
    ...lineDatas
  ] = await Promise.all(
    loadProgress.track('data', [
      get('lines/index.json'),
      // every line on the minimap (#130); the game runs without it
      get('lines/network.json').catch(() => null),
      get('map.json').catch(() => null),
      get('terrain.json'),
      get('tiles/index.json'),
      get('roads.json'),
      // landmarks drawn by hand (#16); the world stands without them
      get('landmarks.json').catch(() => null),
      // the tracks of every tram: the players', and the other trams in the world (#140)
      get('tracks.json').catch(() => null),
      // the train tracks (ADR 0023), only drawn
      get('railways.json').catch(() => null),
      // the road signs and the parked cars (ADR 0025)
      get('roadside.json').catch(() => null),
      // the line of each player (#51)
      ...players.map((one) => get(`lines/${encodeURIComponent(one.seat.line)}.json`)),
    ]),
  );
  // a tram line is driven with a tram, a bus line with a bus: fix an address typed by hand
  const vehicles = players.map((one, k) =>
    lineDatas[k].mode === 'tram' ? 'tram' : one.isTram ? 'std' : one.seat.bus,
  );
  if (players.some((one, k) => vehicles[k] !== one.seat.bus)) {
    const q = new URLSearchParams(location.search);
    q.delete('bus');
    for (const vehicle of vehicles) q.append('bus', vehicle);
    location.replace('hd2d.html?' + q);
    return;
  }
  players.forEach((one, k) => {
    one.lineIndex = index;
    one.line = lineDatas[k];
  });
  if (first.tramShape) {
    releaseLoadBus = showLoadingTram(loadBus, first.tramShape, S, first.line);
    loadBus.hidden = false;
  }
  for (const one of players) {
    if (!one.line.routes[one.seat.route]) throw new Error(`route ${one.seat.route} of line ${one.line.id}`);
    one.routes = one.line.routes.map((route) => new Track(route, one.line.step));
    one.track = one.routes[one.seat.route];
  }
  // only the part of the shared world around the lines (ADR 0010)
  /** @type {Map<string, import('./ground.js').TileData>} */
  const tiles = new Map();
  $('loadMsg').textContent = t('game.loadingTiles');
  await Promise.all(
    loadProgress.track(
      'tiles',
      tilesNear(
        tileIndex,
        players.flatMap((one) => one.routes),
        S.tiles.lineMargin,
      ).map((key) => get(`tiles/t_${key}.json`).then((tile) => void tiles.set(key, tile))),
    ),
  );
  $('loadMsg').textContent = t('game.loadingLines');
  hf = new Ground(terrain, tileIndex, tiles, S.world.deckCatch, S.world.deckMargin, S.world.terraceBlend);
  stream.index = tileIndex;
  stream.tiles = tiles;
  stream.get = get;
  for (const badge of document.querySelectorAll('.badge')) {
    // each player's line in its own view, the first player's while loading
    const one = players.find((other) => other.hud.badge === badge) ?? first;
    showLineNumber(/** @type {HTMLElement} */ (badge), one.line.id);
    /** @type {HTMLElement} */ (badge).style.background = one.line.color;
    /** @type {HTMLElement} */ (badge).style.color = one.line.text_color;
  }
  // 16 m cells: a ray is at most kerbSearch (12 m) long, so it looks at a few cells only
  const kerbs = new SegmentGrid(kerbSegments(tiles, tileIndex), 16);
  /** @param {Player} one */
  const laneParamsOf = (one) => ({
    kerbSearch: S.world.kerbSearch,
    laneOffset: S.gameplay.laneOffset,
    bodyWidth: one.shape.bodyWidth,
    kerbMargin: S.gameplay.kerbMargin,
  });
  /** @param {Player} one */
  const guideParamsOf = (one) => ({
    ...S.guidance,
    bodyWidth: one.shape.bodyWidth,
    kerbMargin: S.gameplay.kerbMargin,
  });
  const roadLanes = guidanceLanes(roads);
  // the speed limit of every road edge, from OSM where the graph has it (#266)
  const roadLimits = edgeLimits(roads, S.busLimits);
  /** @param {import('./guidance.js').GuidanceLine} g */
  const limitsOf = (g) => routeLimits(g.lane, roadLanes, roadLimits, S.busLimits.urban);
  pickLanes = roadLanes;
  pickSizes = guideParamsOf(first);
  // the buses drive the guidance line and stop at the traffic lights on their way (#85)
  const network = new RoadNetwork(roads, S.traffic.speeds);
  signals = new SignalMap(roads, network, S.signals);
  /** @param {import('./guidance.js').GuidanceLine} g */
  const stopLinesOf = (g) =>
    routeStopLines(g, roadLanes, (from, to) => signals.approachOf(from, to), first.line.step);
  for (const one of drivers) {
    one.lane = laneOffsets(one.track, kerbs, laneParamsOf(one));
    const ownRail = one.isTram && tracks ? railOf(tracks, one.line, one.seat.route, []) : null;
    if (one.isTram && !ownRail) throw new Error(`no track for tram ${one.line.id} route ${one.seat.route}`);
    const rails = ownRail?.track ?? null;
    if (ownRail) one.tramLimits = ownRail.limits;
    one.guide = rails
      ? railGuide(one.track, rails)
      : guidanceLine(one.track, roadLanes, one.lane, guideParamsOf(one));
    one.driveTrack =
      rails ?? new Track(drivingRoute(one.line.routes[one.seat.route], one.guide), one.line.step);
    if (!rails) one.busLimits = limitsOf(one.guide);
    one.rail?.setTrack(one.driveTrack);
    // the tram stops at its own signals, not at the road lights (#139)
    one.tramLines = rails
      ? tramStopLines(rails, signals.junctions, S.tramSignals.poleSetback, S.tramSignals.rejoinGap)
      : [];
    one.ownStopLines = rails
      ? one.tramLines.map((l) => ({ s: l.s, group: l.group, phase: /** @type {0} */ (0) }))
      : stopLinesOf(one.guide);
  }
  if (debug && !first.isWalker)
    console.info(
      'guidance off the roads (m along the route):',
      offRoadStretches(first.guide.onRoad, first.track.step),
    );
  // the service date of the timetable; without one, the first day type of the first player's line
  const serviceDay = P.day || dayTypeDates(first.line.calendar, new Date())[0]?.date || '';
  timetableDay = serviceDay;
  if (networkData) {
    networkRoutes = daySchedule(networkData, serviceDay, S.fleet);
    networkStep = networkData.step;
  }
  /**
   * The route the fleet buses drive along a line route, with its lights and limits, for the vehicle of a
   * player; in steps, for the lines started while the game runs.
   * @param {import('../common/types.js').Route} route @param {number} step @param {Player} owner
   */
  const routeSteps = function* (route, step, owner) {
    const routeTrack = new Track(route, step);
    const g = yield* guidanceSteps(
      routeTrack,
      roadLanes,
      laneOffsets(routeTrack, kerbs, laneParamsOf(owner)),
      guideParamsOf(owner),
    );
    yield;
    return {
      track: new Track(drivingRoute(route, g), step),
      lines: stopLinesOf(g),
      limits: limitsOf(g),
      ground: g.ground,
    };
  };
  // the other services of the day on every route of the players' lines (a player's route shares its track
  // and lane)
  const { directions: fleetDirections, own } = playerLineFleet(serviceDay, (owner, i) =>
    finish(routeSteps(owner.line.routes[i], owner.line.step, owner)),
  );
  if (networkData) {
    const busLines = networkData.lines.filter((/** @type {{mode?: string}} */ l) => l.mode !== 'tram');
    // around a driver, every line through the loaded tiles; around a pedestrian, those near its stop
    const start = first.track.stops[walkStartStop(first)];
    const ids = walker
      ? linesNear(busLines, start.x, start.y, S.walk.lines.loadRadius).map((line) => line.id)
      : linesThrough(networkData, tileLoaded(tileIndex, tiles));
    await addOtherLines(
      ids.filter((id) => busLines.some((/** @type {{id: string}} */ l) => l.id === id)),
      serviceDay,
      fleetDirections,
      (route, step) => finish(routeSteps(route, step, first)),
      get,
      // the trams take the last part of the stage; a task break draws the bar
      async (done, count) => {
        loadProgress.step('lines', done, count + 1);
        await new Promise((r) => setTimeout(r, 0));
      },
    );
    if (walker)
      nearbyLines = linesAround(busLines, fleetDirections, serviceDay, get, (route, step) =>
        routeSteps(route, step, first),
      );
  }
  fleet = new Fleet(fleetDirections, S.fleet, { ...S.bus, motion: busMotion }, own, {
    light: (group, phase) => signals.light(group, phase),
    atLine: S.signals.atLine,
  });
  tramDirections =
    networkData && tracks
      ? await tramRoutes(
          networkData,
          tracks,
          // a pedestrian may ride to any tram line: they are few, all of them run
          walker ? () => true : tileLoaded(tileIndex, tiles),
          serviceDay,
          get,
        )
      : [];
  // the trams stop at their own signals (#139), the front of the tram at its platforms
  trams = new Fleet(
    tramDirections,
    // on one track, the player's tram blocks them whichever way it heads; the other track does not (#236)
    { ...S.fleet, laneTolerance: S.tramDrive.trackTolerance, headingTolerance: Infinity },
    {
      bodyLength: TRAM_SHAPE.tram.length,
      bodyWidth: TRAM_SHAPE.bodyWidth,
      frontDoorSetback: 0,
      motion: tramMotion,
    },
    players
      .filter((one) => one.isTram)
      .map((one) => ({
        dir: tramDirections.findIndex((d) => d.line === one.line.id && d.route === one.seat.route),
        dep: one.departure,
      })),
    {
      light: (group) => (signals.tramLight(group) === 'go' ? 'green' : 'red'),
      atLine: S.signals.atLine,
      // the block signals (#237): the trams of the fleet are routes 0.. of the block sections
      blockGap: (dir, key, front) => blocks?.gap(dir, key, front) ?? null,
      appear: (dir, key, front) => blocks?.appear(dir, key, front, TRAM_SHAPE.tram.length) ?? true,
    },
  );
  if (walker) {
    stopBoardsOf();
    rideFleets = [
      {
        kind: 'bus',
        directions: fleetDirections,
        doors: [0],
        exits: busDoorSetbacks().map((setback) => setback - S.bus.frontDoorSetback),
        halfWidth: S.bus.bodyWidth / 2,
        fleet,
      },
      {
        kind: 'tram',
        directions: tramDirections,
        doors: TRAM_DOORS,
        halfWidth: TRAM_SHAPE.bodyWidth / 2,
        fleet: trams,
      },
    ];
  }
  const otherPlaces = placePlayerStops(kerbs, tracks);
  if (tracks) blocks = tramBlocks(tracks);
  loadProgress.step('world', 0, 1);
  $('loadMsg').textContent = t('game.loadingStreets');
  // one frame to draw the bar before the long build below
  await new Promise((r) => setTimeout(r, 30));
  // the date only sets the light and the season; the timetable stays the one of the chosen day (#70)
  // the arcade mode keeps the date as it is: the player sees no timetable the date should agree with
  if (P.mode === 'arcade') gameDate = P.date || serviceDay;
  else gameDate = P.date ? alignDate(P.date, weekdaysOn(first.line.calendar, serviceDay)) : serviceDay;
  setWeather(gameWeather(P.weather, gameDate, S.weather));
  const season = snowySeason(seasonLook(dayOfYear(gameDate), S.seasons), weather, S.weather);
  const streets = new BuiltUpStreets(roads, S.lights.lampReach);
  // the stops of the bus players, then those of the other routes of their lines
  let drawn = 0;
  for (const one of players) {
    one.firstStop = drawn;
    if (!one.isTram) drawn += one.places.length;
  }
  if (railways)
    railDecks = railwayDecks(
      railways.tiles,
      (key) => {
        const [i, j] = key.split('_').map(Number);
        return [tileIndex.x0 + i * tileIndex.size, tileIndex.y0 + j * tileIndex.size];
      },
      S.railway,
    );
  world = buildWorld(
    scene,
    hf,
    {
      map,
      tiles,
      // around a pedestrian, the stops of every line (followCityStops)
      stops: walker ? [] : [...players.flatMap((one) => (one.isTram ? [] : one.places)), ...otherPlaces],
      guides: drivers.map((one) => one.guide),
      line: first.line,
      streets,
      landmarks,
      railways,
      roadside,
      roads,
    },
    // a pedestrian has no route: no guidance strip, and no building is left out of its collisions (#205)
    drivers.map((one) => one.track),
    S,
    season,
  );
  // a tram cannot leave its rails: no guidance strip over them (#172)
  drivers.forEach((one, k) => (world.routes[k].visible = !one.isTram));
  otherBuses = new OtherBuses(scene, busGeometry(S, 'std'), S.budget, S.lights, S.tramGreeting);
  for (const one of players)
    one.redLights = new RedLightWatch(signals, S.signals.redMinSpeed, S.signals.redLineMargin);
  traffic = new Traffic(network, S.traffic, Math.random, signals);
  // the cars and the other buses never wait on the tram tracks where a road crosses them
  if (tracks) traffic.crossTracks(tracks.edges, S.tramCar.bodyWidth);
  if (tracks) fleet.crossTracks(tracks.edges, S.tramCar.bodyWidth, S.traffic);
  // cars on a bridge drive on its deck, the others on the ground below it (#75)
  traffic.indicators = S.indicators;
  traffic.heightAt = (x, y, lane) =>
    (lane.bridge ? hf.deckAt(x, y) : lane.tunnel ? hf.tunnelAt(x, y) : null) ?? hf.h(x, y);
  walkways = new Walkways(roads, S.traffic.speeds);
  walkways.addCrossings(
    crossingCentres(tiles, tileIndex, S.pedestrians.crossingGather),
    S.pedestrians.crossingReach,
  );
  if (roadside) walkways.behindParkedCars(roadside.walk);
  // nobody walks along the rails where a sidewalk of the street data falls on them (#191)
  if (tracks)
    walkways.keepOffTracks(
      tracks.edges.filter((/** @type {number[]} */ e) => e[3] === 0),
      S.pedestrians.sidewalkOffset,
      S.pedestrians,
    );
  walkers = new Pedestrians(walkways, S.pedestrians, S.passengers.looks, Math.random);
  const { looks, height } = S.passengers;
  walkerSprites = new PeoplePool(peopleSheet(looks), S.budget.capacity, height);
  scene.add(walkerSprites.mesh);
  if (arcade) grumbles = grumblePool(scene, S.arcade.evicted.most);
  if (missionPlan) await prepareMission(missionPlan, network, get);
  if (walker) {
    ownSprite = new PeoplePool(
      walkerSheet(S.walk.look % looks, missionPlan ? OUTFITS[missionPlan.outfit] : undefined),
      1,
      height,
    );
    scene.add(ownSprite.mesh);
  }
  trafficLook = new TrafficLook(scene, S.traffic, S.lights, S.budget.capacity, S.indicators, height);
  signalLook = new SignalLook(scene, signals, (x, y) => hf.h(x, y), S.signals);
  // the signals of every tram route, once each where routes share their tracks (#235)
  const signalHeads = distinctPoles(
    [
      ...players.flatMap((one) => [...one.tramLines, ...one.blockLines]),
      ...tramDirections.flatMap((d) => [...d.tramLines, ...(d.blockLines ?? [])]),
    ],
    S.tramSignals.poleMerge,
  );
  tramSignalLook = new TramSignalLook(scene, signalHeads, {
    poleHeight: S.signals.poleHeight,
    headSize: S.tramSignals.headSize,
  });
  if (tracks)
    addBufferStops(
      scene,
      trackEnds(tracks, S.bufferStops.reach, S.bufferStops.maxTurn),
      (x, y) => hf.h(x, y),
      S.bufferStops,
    );
  parkedAround = new ParkedCars(roadside, tileIndex, S.traffic);
  solid = {
    hit: (x, y) =>
      world.index.hit(x, y) ||
      parkedAt(x, y, player.busZ, -S.roadside.graze) ||
      fleet.hit(x, y) ||
      tramAt(x, y) ||
      traffic.hit(x, y, player.busZ) ||
      otherPlayerAt(x, y),
  };
  otherTrams = new OtherTrams(
    scene,
    TRAM_SHAPE,
    S,
    (id) => ({
      id,
      color: networkData?.lines.find((/** @type {{id: string}} */ l) => l.id === id)?.color ?? '#808080',
    }),
    world.wireAt,
  );
  for (const one of drivers) addVehicle(one);
  minimap = new Minimap($('map'), map, first.line);
  minimap.onPick = pickOnMap;
  minimap.setTrack(first.track);
  if (walker)
    cityStops = {
      look: new CityStopsLook(scene),
      kerbs: new TileKerbs(tiles, tileIndex, 16),
      all: networkData ? networkStops(networkData, S.world.stopMerge) : [],
      at: null,
      tiles: 0,
      next: 0,
    };
  else minimap.setOtherStops(otherPlaces);
  const lineIds = networkData
    ? networkData.lines.map((/** @type {{id: string}} */ l) => l.id)
    : [first.line.id];
  minimap.setColours(mapColours(lineIds, S.minimap));
  if (P.map) minimap.zoomBy(P.map);
  minimap.marks = missionMarks();
  forEachPlayer((one) => {
    if (!one.isWalker) buildSynoptic();
    const date = dateLabel(gameDate, document.documentElement.lang);
    one.frame.classList.toggle('arcade', arcade);
    if (arcade) one.hud.svc.textContent = t('game.arcadeInfo', { date });
    else
      one.hud.svc.textContent = t('game.serviceInfo', {
        date,
        day: dayLabel(dayTypeOn(first.line.calendar, serviceDay)),
        time: one.seat.dep,
      });
  });
  updateDaylight();
  forEachPlayer((one, k) => (one.isWalker ? startWalk(one) : startService(one, k)));
  // a tram has no room behind the end of its track: the players who start on each other pass through each
  // other until they are clear
  forEachPlayer((one) => (one.overlapping = !one.isWalker && onOtherPlayer()));
  // debug: start at a place of the map (?debug&at=x,y,heading)
  if (debug && P.at) teleport(P.at.x, P.at.y, P.at.h ?? player.drive.h);
  // debug: free flight from a camera place (?debug&eye=x,y,height,heading,pitch)
  if (debug && P.eye) {
    setFlying(true);
    fly.start(P.eye.x, P.eye.y, hf.h(P.eye.x, P.eye.y) + P.eye.height, P.eye.yaw, P.eye.pitch);
    world.tiles.update(viewers(), Infinity);
  }
  if (debug) showDebug(true);
  // test mode: ?auto&ff=40 -> simulates 40 s at once (autopilot)
  const ff = +(new URLSearchParams(location.search).get('ff') || 0);
  for (let i = 0; i < ff * S.simulation.stepsPerSecond; i++) update(STEP);
  // the tiles around the start (or the test position), before the first frame
  world.tiles.update(viewers(), Infinity);
  if (!walker)
    document.body.dataset.progress =
      player.progress.toFixed(1) +
      ' / off ' +
      player.offT.toFixed(1) +
      ' / v ' +
      player.drive.v.toFixed(2) +
      ' / next ' +
      player.service.next +
      ' / bumps ' +
      player.bumps +
      ' / red ' +
      player.redLightsRun +
      ' / traffic wait ' +
      player.trafficWaitMax.toFixed(1) +
      ' / lat ' +
      nearest(player.drive.center.x, player.drive.center.y, player.progress, 60).d.toFixed(1);
  loadProgress.step('world', 1, 1);
  $('loading').hidden = true;
  releaseLoadBus();
  newsSeen();
  fadeOutMusic(music, S.audio.menuMusicFade);
  running = true;
  const terminus = player.track.stops[player.track.stops.length - 1].name;
  if (walker) {
    // a pedestrian has no service to leave
    $('quit').textContent = t('game.backToMenu');
    // the time the chosen service is due at the start stop, not its departure from the first one
    const stop = player.track.stops[walkStartStop(walker)];
    // the call of a mission says what to do
    if (arcade && !missionGame) toast(t('toast.arcadeStart', { stop: stop.name }), 'info');
    else if (!arcade)
      toast(t('toast.walkStart', { stop: stop.name, time: hm(clock.sched(stop)), terminus }), 'info');
  } else if (resumed) {
    const stop = player.track.stops[player.service.next];
    // saved between the last stop and the closing of the doors: the service only has to end
    if (stop) toast(t('career.resumed', { stop: stop.name }), 'info');
    else announceNextStop();
  } else toast(t('toast.serviceStart', { time: P.dep, stop: terminus }), 'info');
  if (P.resume && !resumed) toast(t('career.cannotResume'), 'bad');
  if (P.career && !gameOver) $('quit').textContent = t('career.saveAndQuit');
  if (weather !== 'dry') toast(t(`toast.weather_${weather}`), 'info');
}

/**
 * Weather of the game (#78): the buses grip less on a wet or snowy road (the trams keep their rail
 * adhesion), the clouds dim the light, rain or snow falls around the camera, and the streets of the world
 * about to be built are wet or white.
 * @param {import('./weather.js').Weather} chosen
 */
function setWeather(chosen) {
  weather = chosen;
  clouds = overcast(weather, S.weather);
  for (const one of drivers)
    if (!one.isTram) {
      one.driveParams = weatherDrive(one.driveParams, weather, S.weather);
      one.drive.tune(one.driveParams);
    }
  carParams = weatherCar(carParams, weather, S.weather, S.arcade.snowSideways);
  precipitation = createPrecipitation(scene, weather, S.weather.precipitation);
  setSurfaceLook(surfaceLook(weather, S.weather));
}

/** The bodies of the current player's vehicle, kept dry inside in the cab and passenger views. */
function playerCabin() {
  /** @type {{x: number, y: number, h: number, length: number}[]} */
  let bodies;
  let { bodyWidth, bodyHeight } = player.shape;
  if (carDriven) {
    const { carLength: length, carWidth } = S.traffic;
    const { center, h } = carDriven.drive;
    const back = { x: center.x - (Math.cos(h) * length) / 2, y: center.y - (Math.sin(h) * length) / 2 };
    bodies = [{ ...back, h, length }];
    bodyWidth = carWidth;
  } else if (player.isWalker) {
    bodies = rideInside?.dryBodies() ?? [];
    ({ bodyWidth, bodyHeight } = ride.service?.fleet === 1 ? TRAM_SHAPE : S.bus);
  } else if (player.rail) {
    const lengths = player.rail.tram.modules;
    bodies = player.rail.modules().map((pose, k) => ({ ...pose, length: lengths[k] }));
  } else {
    const shape = player.shape,
      drive = player.drive;
    const front = drive.point(shape.bodyLength - shape.rearOverhang, 0);
    const trailer = drive.trailer;
    const frontLength = trailer ? shape.bodyLength : player.length;
    bodies = [
      {
        x: front.x - Math.cos(drive.h) * frontLength,
        y: front.y - Math.sin(drive.h) * frontLength,
        h: drive.h,
        length: frontLength,
      },
    ];
    if (trailer && shape.trailer) {
      const t = shape.trailer,
        axle = trailer.state;
      const back = trailer.point(-t.trailerRearOverhang);
      bodies.push({ x: back.x, y: back.y, h: axle.h, length: t.trailerWheelbase + t.trailerRearOverhang });
    }
  }
  return cabinBoxes(bodies, {
    halfWidth: bodyWidth / 2,
    ground: player.busZ,
    height: bodyHeight,
    margin: S.weather.precipitation.cabinMargin,
  });
}

/**
 * The falling rain or snow around the camera of the current view, dimmed at night, out of the tunnels and
 * kept out of the vehicle in the cab views.
 * @param {boolean} inside cab or passenger view @param {number} viewHeight (px)
 */
function followPrecipitation(inside, viewHeight) {
  if (!precipitation) return;
  const night = daylight?.night ?? 0;
  precipitation.follow(camera, performance.now() / 1000, {
    light: 1 - night * (1 - S.weather.precipitation.nightLight),
    cabin: inside ? playerCabin() : [],
    shown: player.tunnelDark < 0.5,
    viewHeight,
  });
}

/**
 * The fleet of the bus lines of the players (#51): every route of each line with departures that day, the
 * players' own routes always, with the services the players drive set apart. A player's route is driven along
 * its own guidance line; `drivable` makes the line of another route of a player's line.
 * @param {string} serviceDay
 * @param {(owner: Player, route: number) => {track: Track, lines: import('./signals.js').RouteStopLine[], limits: Float64Array, ground: Uint8Array}} drivable
 */
function playerLineFleet(serviceDay, drivable) {
  /** @type {import('./fleet.js').FleetDirection[]} */
  const directions = [];
  /** @type {{dir: number, dep: number}[]} */
  const own = [];
  fleetLines = [];
  fleetRoutes = [];
  // a pedestrian on a bus line has every route of it run by the fleet, its own departure included: it is a
  // bus to take (#205); on a tram line, the trams run them
  const busPlayers = players.filter((one) => !one.isTram && !walksTramLine(one));
  for (const id of new Set(busPlayers.map((one) => one.line.id))) {
    const owners = busPlayers.filter((one) => one.line.id === id);
    const data = owners[0].line;
    lineLooks.set(id, { color: data.color, text: data.text_color });
    owners[0].routes.forEach((_, i) => {
      const departures = departuresOf(data, [i], serviceDay).map((d) => toSec(d.time));
      const driver = owners.find((one) => !one.isWalker && one.seat.route === i);
      if (!driver && !departures.length) return;
      const drive = driver
        ? {
            track: driver.driveTrack,
            lines: driver.ownStopLines,
            limits: driver.busLimits,
            ground: driver.guide.ground,
          }
        : drivable(owners[0], i);
      directions.push({ ...drive, departures, lane: () => 0 });
      fleetLines.push(id);
      fleetRoutes.push(i);
      for (const one of owners)
        if (!one.isWalker && one.seat.route === i)
          own.push({ dir: directions.length - 1, dep: one.departure });
    });
  }
  return { directions, own };
}

/**
 * Where each player serves its stops: at the kerb for a bus, along the platform for a tram (#139); and the
 * stops of the other routes of the bus players' lines (the other direction), each place once.
 * @param {SegmentGrid} kerbs @param {import('./tram.js').TracksData | null} tracks
 * @returns {import('./kerb.js').StopPlace[]} the places of the other routes
 */
function placePlayerStops(kerbs, tracks) {
  // a pedestrian on a tram line has the platforms of its trams, no bus stop (#205)
  const busStops = (/** @type {Player} */ one) => !one.isTram && !walksTramLine(one);
  /** @param {Player} one */
  const stopParams = (one) => ({
    kerbSearch: S.world.kerbSearch,
    shelterSetback: S.world.shelterSetback,
    laneOffset: S.gameplay.laneOffset,
    bodyWidth: one.shape.bodyWidth,
  });
  for (const one of players) {
    if (one.isTram && tracks)
      one.tramStopList = tramStops(
        one.driveTrack,
        one.track.stops,
        tracks.routes[one.line.id]?.[one.seat.route]?.stops ?? [],
        tracks.platforms,
        {
          length: one.length,
          halfWidth: one.shape.bodyWidth / 2,
          frontDoorSetback: one.shape.frontDoorSetback,
          stopMargin: S.tramCar.stopMargin,
          waitOffset: S.tramCar.waitOffset,
          doors: TRAM_DOORS,
        },
      );
    // the tram stops at its platforms: no bus stop drawn, the people wait on the platform
    one.places = !busStops(one)
      ? one.tramStopList.map((stop) => ({
          x: stop.door.x,
          y: stop.door.y,
          shelterX: stop.wait.x,
          shelterY: stop.wait.y,
          h: stop.wait.h,
          kerb: true,
        }))
      : placeStops(one.track, kerbs, stopParams(one));
  }
  /** @type {import('./kerb.js').StopPlace[]} */
  const otherPlaces = [];
  const taken = players.flatMap((one) => (one.isTram ? [] : one.places));
  for (const one of players)
    one.routes.forEach((route, i) => {
      if (i === one.seat.route || !busStops(one)) return;
      for (const p of placeStops(route, kerbs, stopParams(one)))
        if (![...taken, ...otherPlaces].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < S.world.stopMerge))
          otherPlaces.push(p);
    });
  // the stops of a driver's service, where its door must stand
  forEachPlayer((one) =>
    one.track.stops.forEach((s, i) => {
      if (one.isWalker) return;
      // the front door must reach the kerb, not the GTFS point that may lie on the carriageway
      s.x = one.places[i].x;
      s.y = one.places[i].y;
      // a tram stop is where its first door stands, along the platform
      if (one.isTram) s.s = nearest(s.x, s.y, s.s, 80).s;
      s.served = false;
      s.missed = false;
    }),
  );
  return otherPlaces;
}

/**
 * The 3D vehicle of a player, with its headlights at the front corners aimed at the road ahead.
 * @param {Player} one
 */
function addVehicle(one) {
  if (one.tramShape) {
    one.tramLook = makeTram(one.tramShape, S, one.line, world.wireAt);
    one.bus = /** @type {ReturnType<typeof makeBus>} */ (/** @type {unknown} */ (one.tramLook));
    scene.add(...one.tramLook.others);
  } else one.bus = makeBus(one.shape, S.lights, S.camera, S.indicators, one.line.id);
  scene.add(one.bus.group);
  const driver = driverOf(readCareer(storage()), P.career);
  if (driver)
    one.bus.body.add(
      showDriver(
        driver.look,
        RANKS.indexOf(standing(driver.points, S.career).rank),
        one.tramShape
          ? tramDriverWindows(S.tramCar, one.tramShape.tram.modules[0])
          : busDriverWindows(one.shape),
        S.passengers.height,
      ),
    );
  one.headlights = [-1, 1].map((sign) => {
    const light = new THREE.SpotLight('#fff4dc', 0, S.lights.headlightDistance, S.lights.headlightAngle, 0.5);
    const side = sign * (one.shape.bodyWidth / 2 - 0.35);
    light.position.set(one.shape.bodyLength - one.shape.rearOverhang, 0.9, side);
    light.target.position.set(one.shape.bodyLength - one.shape.rearOverhang + 30, 0, side);
    one.bus.group.add(light, light.target);
    // seen by the interior pass too, though their beam points away from it: with the same lights in both
    // passes, three.js keeps the shader programs instead of choosing them again for every object (#51)
    light.layers.enable(INTERIOR_LAYER);
    return light;
  });
  const lamps = one.tramShape
    ? tramHeadlampGeometry(S.tramCar, one.tramShape.tram.modules[0])
    : busHeadlampGeometry(one.shape);
  one.headlamps = makeHeadlamps(lamps, S.headlights);
  one.bus.body.add(one.headlamps.mesh);
  if (one.bus.trailer) scene.add(one.bus.trailer.group);
  const glass = one.isTram ? S.wipers.tram : S.wipers.bus;
  one.glass = new Glass(glass, S.wipers, weather);
  one.glassLook = new GlassLook(one.bus.body, one.shape, glass, S.wipers, one.glass);
}

/**
 * The wipers of the current player move on, and the rain or snow builds up on the glass they leave; each
 * stroke swishes.
 * @param {number} dt
 */
function wipeGlass(dt) {
  const stalk = player.wipers,
    from = stalk.travel;
  if (stalk.step(dt)) sound().swish(stalk.cycle() / 2, S.wipers.swishHz, S.wipers.swishGain);
  const rate = buildUpRate(weather, player.drive.v, player.tunnelDark > 0.5, S.wipers);
  player.glass.step(dt, rate, from, stalk.travel);
}

// ------------------------------------------------------------------ taking over a vehicle (#218)
/** @typedef {{x: number, y: number, line: string, tram?: boolean, take?: import('./takeOver.js').TakeOver}} MapVehicle */

/** The bus driven after taking a bus over: the player's own, a standard one after a tram (#218). */
const takeOverBus = P.bus === 'tram' ? 'std' : P.bus;
/** Where the bus taken over stands, its door `door` m along its route (the drive route keeps the distances
 * of the line route). @param {number} door */
const busBack = (door) => busRearAxle(door, busGeometry(S, takeOverBus));

/**
 * A click on the minimap: the vehicle under it is offered to the player of a solo game; elsewhere the
 * debug mode teleports there.
 * @param {number} x @param {number} y @param {number} perPixel m of one CSS pixel
 */
function pickOnMap(x, y, perPixel) {
  const shown = /** @type {readonly MapVehicle[]} */ (minimap.shown);
  // a pedestrian takes no vehicle over (#205)
  const vehicle =
    players.length === 1 && !walker ? nearestVehicle(shown, x, y, S.takeOver.pickPixels * perPixel) : null;
  if (vehicle?.take) void offerTakeOver(vehicle.take);
  else pickPlace(x, y);
}

/**
 * Ask the player whether to take over a vehicle (its line, departure and terminus; the current service is
 * lost), the game stopped meanwhile; then resume the game in it.
 * @param {import('./takeOver.js').TakeOver} take
 */
async function offerTakeOver(take) {
  const box = /** @type {HTMLDialogElement} */ ($('takeOverBox'));
  if (box.open) return;
  // the map does not open the lines the ranks still close (ADR 0026)
  const driver = driverOf(readCareer(storage()), P.career);
  const needed = rankOfLine(take.line);
  if (driver && !reaches(standing(driver.points, S.career).rank, needed)) {
    toast(t('career.closedLine', { line: take.line, rank: t(rankKey(needed, driver)) }), 'info');
    return;
  }
  const wasPaused = paused;
  paused = true;
  const data = take.line === player.line.id ? player.line : await fetchLine(take.line);
  const route = data?.routes[take.route];
  const terminus = route?.stops[route.stops.length - 1]?.name ?? route?.headsign ?? '';
  $('takeOverText').textContent = t('takeOver.question', { line: take.line, time: hm(take.dep), terminus });
  $('takeOverWarning').textContent = takeOverWarning(take.line);
  box.onclose = () => {
    if (box.returnValue === 'take') {
      location.href =
        'hd2d.html?' +
        takeOverQuery(
          take,
          { day: timetableDay, date: P.date, career: P.career },
          takeOverBus,
          player.time(clock.t),
        );
    } else paused = wasPaused;
  };
  box.returnValue = '';
  box.showModal();
}

/**
 * What becomes of the current service, saved now unless a vehicle of its line takes its place, and of the one
 * saved on the line taken over. @param {string} line
 */
function takeOverWarning(line) {
  if (!P.career || line === P.line || !saveCareerGame()) return t('takeOver.warning');
  const replaced = gameOf(readGames(storage()), { driver: P.career, line });
  return replaced ? t('career.takeOverReplaces', { line }) : t('career.takeOverSaved');
}

/** A line file, or null when it cannot be read. @param {string} id */
async function fetchLine(id) {
  const res = await fetch('data/grenoble/lines/' + encodeURIComponent(id) + '.json', { cache: 'no-cache' });
  return res.ok ? /** @type {Promise<import('../common/types.js').LineData>} */ (res.json()) : null;
}

/**
 * Put a player's vehicle at the start of its service, with its passengers waiting at the stops. The debug
 * start options (?s, ?stop, ?stress) apply to the first player.
 * @param {Player} one @param {number} k index of the player
 */
function startService(one, k) {
  const debugStart = k === 0;
  // the route may have changed with the data since the game was saved
  if (resumed && resumed.stopCount !== one.track.stops.length) {
    resumed = null;
    clock.t = clock.t0 - S.gameplay.serviceLeadTime;
  }
  const s = debugStart ? P.s : null;
  // the players on the same route who leave earlier stand ahead at the terminus: it waits behind them,
  // before the start of the route if need be (the route goes on straight)
  const queue = players
    .filter(
      (other, j) =>
        other.line.id === one.line.id &&
        other.seat.route === one.seat.route &&
        (other.departure < one.departure || (other.departure === one.departure && j < k)),
    )
    .reduce((room, other) => room + other.length + S.fleet.gap, 0);
  const approach = S.gameplay.startApproach;
  if (resumed) placeSaved(resumed.place);
  else if (s !== null) placeOnRoute(s);
  else if (one.isTram) {
    // the whole tram on its track, the track ending a tram length behind the place of its front at the earliest
    const front = one.tramStopList[0].front;
    placeTram(startAt(front, front - one.length, queue, approach));
  } else {
    // a bus route goes on straight before its start, off the roads: the bus never starts before it
    const stop = one.track.stops[0].s - 4;
    placeOnRoute(startAt(stop, stop, queue, approach));
  }
  const seed = serviceSeed(one.seat.dep, one.seat.route);
  // as many people as the hour and the day bring when the vehicle reaches each stop, on its timetable
  const dayType = dayTypeOn(one.line.calendar, timetableDay);
  const demand = one.track.stops.map((stop) => demandFactor(S.demand, dayType, one.sched(stop)));
  const drawn = drawService(one.track.stops.length, seed, S.gameplay, S.passengers, one.isTram, demand);
  const plan = resumed ? resumedPlan(drawn, resumed) : drawn;
  one.announced = -1;
  // people get off and on through every door of a tram, through the front door of a bus
  one.service = new StopService(
    one.track.stops,
    plan,
    S.gameplay,
    S.passengers,
    one.isTram,
    one.isTram ? TRAM_DOORS.length : 1,
  );
  const PX = S.passengers;
  one.crowd = new Crowd(
    scene,
    hf,
    one.isTram
      ? one.tramStopList.map((stop) => stop.waits)
      : one.places.map((p, i) => busWaitAnchors(p, world.shelters[one.firstStop + i])),
    plan.stops.map((r) => r.board),
    one.isTram
      ? { along: PX.tramWaitSpread, front: 0, back: PX.tramWaitDepth, gap: PX.waitGap }
      : { along: PX.waitSpread, front: PX.waitFront, back: PX.waitBack, gap: PX.waitGap },
    seed,
    S.passengers,
    S.budget,
    S.walk.sprite.walkCycle,
    one.bus.interior,
  );
  if (debugStart && debug && P.stress > 0)
    stress = new StressTest(scene, one.track, laneAt, (x, y) => hf.h(x, y), P.stress, S);
  one.service.reset(one.progress);
  if (resumed) resumeService(one, resumed);
  if (debugStart && P.stop) {
    const i = findStop(one.track.stops, P.stop);
    if (i >= 0) placeAtStop(i);
    else
      toast(
        t('debug.unknownStop', { stop: P.stop, stops: one.track.stops.map((st) => st.name).join(', ') }),
        'bad',
      );
  }
}

/**
 * Whether (x, y) is inside the vehicle of another player than the current one (#51): the players do not
 * drive through each other, unless one of them started on the other and is not clear of it yet.
 * @param {number} x @param {number} y
 */
function otherPlayerAt(x, y) {
  if (player.overlapping) return false;
  return players.some((one) => one !== player && !one.overlapping && vehicleAt(one, x, y));
}

/**
 * Whether (x, y) is inside a player's vehicle: the modules of a tram, the body of a bus from its front back
 * over its whole length, taken straight.
 * @param {Player} one @param {number} x @param {number} y
 */
function vehicleAt(one, x, y) {
  const c = one.drive.center;
  if (Math.abs(c.x - x) > one.length || Math.abs(c.y - y) > one.length) return false;
  if (one.rail) return tramHit(one.rail.modules(), one.rail.tram.modules, one.shape.bodyWidth / 2, x, y);
  const front = one.drive.point(one.shape.bodyLength - one.shape.rearOverhang, 0);
  const dx = x - front.x,
    dy = y - front.y;
  const back = -(dx * Math.cos(one.drive.h) + dy * Math.sin(one.drive.h)),
    across = -dx * Math.sin(one.drive.h) + dy * Math.cos(one.drive.h);
  return back >= 0 && back <= one.length && Math.abs(across) <= one.shape.bodyWidth / 2;
}

/** Whether the current player's vehicle stands on another player's, along its centre line every metre. */
function onOtherPlayer() {
  const front = player.shape.bodyLength - player.shape.rearOverhang;
  for (let d = 0; d <= player.length; d += 1) {
    const p = player.drive.point(front - d, 0);
    if (players.some((one) => one !== player && vehicleAt(one, p.x, p.y))) return true;
  }
  return false;
}

function buildSynoptic() {
  const box = player.hud.trStops;
  box.innerHTML = '';
  player.stopMarks = player.track.stops.map((st) => {
    const d = document.createElement('div');
    d.className = 'st';
    d.title = st.name;
    d.style.left = (st.s / player.track.length) * 100 + '%';
    box.appendChild(d);
    return d;
  });
}

// ------------------------------------------------------------------ simulation
/**
 * The trams call the junctions ahead for priority and release them once cleared (#139): the players' trams
 * and the other trams (#140).
 */
function callJunctions() {
  const reach = S.tramSignals.callDistance,
    length = TRAM_SHAPE.tram.length;
  /** @type {Set<number>} */
  const wanted = new Set();
  for (const one of players)
    if (one.rail)
      for (const group of calledGroups(one.tramLines, one.rail.front, length, reach)) wanted.add(group);
  for (const b of trams.buses)
    for (const group of calledGroups(tramDirections[b.dir].tramLines, b.s, length, reach)) wanted.add(group);
  for (const group of tramCalls) if (!wanted.has(group)) signals.release(group);
  for (const group of wanted) signals.call(group);
  tramCalls = wanted;
}

/**
 * The rules of the player's tram (#139): it is told when it passes its signal at stop or drives above its
 * speed limit.
 * @param {RailDrive} tram
 */
function tramRules(tram) {
  const p = S.tramSignals;
  const run = runAtStop(tramSignalsOf(player), player.tramFront, tram.front, (group) =>
    tramLight(group, blockKey(player)),
  );
  // the farthest point reached: a signal passed again after backing up is not run twice (#165)
  player.tramFront = Math.max(player.tramFront, tram.front);
  if (run && tram.v >= p.runMinSpeed) {
    player.tramSignalsRun++;
    toast(t('toast.tramSignal'), 'bad');
  }
  const limit = currentLimit(tram);
  if (!player.speeding && tram.v > limit + p.overspeedTolerance / 3.6) {
    player.speeding = true;
    player.overSpeeds++;
    toast(t('toast.tramSpeeding', { limit: Math.round(limit * 3.6) }), 'bad');
  } else if (tram.v <= limit) player.speeding = false;
}

/**
 * The speed rule of the player's bus (#266): above its limit plus the tolerance for a while, it is told and
 * the over-speed is counted.
 * @param {number} dt
 */
function busRules(dt) {
  const limit = busLimit();
  if (overSpeedStep(player.overSpeed, Math.abs(player.drive.v), limit, dt, S.busLimits)) {
    player.overSpeeds++;
    toast(t('toast.busSpeeding', { limit: Math.round(limit * 3.6) }), 'bad');
  }
  player.speeding = player.overSpeed.speeding;
}

/** Where the front of the player's bus is along its drive route (m). */
function busFront() {
  return player.progress + player.shape.bodyLength - player.shape.rearOverhang;
}

/** Speed limit of the player's bus now (m/s): the lowest under its whole body (#266). */
function busLimit() {
  return limitAt(player.busLimits, player.driveTrack.step, busFront(), player.shape.bodyLength);
}

/** Speed limit of the tram now (m/s). @param {RailDrive} tram */
function currentLimit(tram) {
  return limitAt(player.tramLimits, player.driveTrack.step, tram.front, tram.tram.length);
}

/**
 * What the cars and bikes stop before: the players' vehicles and the other buses and trams near them, as
 * discs along each vehicle (#51).
 * @returns {import('./traffic.js').Obstacle[]}
 */
function trafficObstacles() {
  /** @type {import('./traffic.js').Obstacle[]} */
  const out = [];
  /**
   * @param {number} width of the vehicle @param {number} x @param {number} y @param {number} h
   * @param {number} length @param {number} v centre @param {boolean} priority a player's vehicle (#95)
   * @param {number} [z] height, to tell the levels apart (#75)
   */
  const discs = (width, x, y, h, length, v, priority, z = undefined) => {
    const r = width / 2 + 0.3;
    const count = Math.max(2, Math.ceil(length / r));
    for (let k = 0; k < count; k++) {
      const along = -length / 2 + r / 2 + ((length - r) * k) / (count - 1);
      out.push({ x: x + Math.cos(h) * along, y: y + Math.sin(h) * along, r, v, h, priority, z });
    }
  };
  for (const one of drivers) playerDiscs(one, discs, out);
  const { carLength, carWidth } = S.traffic;
  if (carDriven) {
    const { center: at, h, v } = carDriven.drive;
    const { bodyWidth, bodyLength } = carDriven.body;
    discs(bodyWidth, at.x, at.y, h, bodyLength, Math.max(0, v), true, carDriven.z);
  }
  const van = vanDrawn();
  if (van && missionGame?.pursuit?.van)
    discs(carWidth, van.x, van.y, van.h, carLength, missionGame.pursuit.van.v, false, van.z);
  for (const car of movedCars.cars) discs(carWidth, car.x, car.y, car.h, carLength, 0, false, car.z);
  const stranded = brokenBus();
  if (stranded) {
    const { x, y, z, h } = stranded;
    discs(S.bus.bodyWidth, x, y, h, S.bus.bodyLength, 0, false, z);
  }
  const centres = players.map((one) => one.drive.center);
  const near = (/** @type {{x: number, y: number}} */ b) =>
    nearestTo(centres, b.x, b.y) < S.traffic.despawnRadius;
  for (const b of fleet.buses) if (near(b)) discs(S.bus.bodyWidth, b.x, b.y, b.h, S.bus.bodyLength, 0, false);
  // the other trams, module by module; the traffic gives way to them (#140)
  for (const b of trams.buses)
    if (near(b))
      modulePoses(tramDirections[b.dir].track, b.s, TRAM_SHAPE.tram).forEach((pose, k) => {
        const length = TRAM_SHAPE.tram.modules[k];
        const x = pose.x + (Math.cos(pose.h) * length) / 2,
          y = pose.y + (Math.sin(pose.h) * length) / 2;
        discs(TRAM_SHAPE.bodyWidth, x, y, pose.h, length, b.v, true, b.z);
      });
  return out;
}

/**
 * The discs of a player's vehicle for the traffic, and the room just before its nose (#95).
 * @param {Player} one
 * @param {(width: number, x: number, y: number, h: number, length: number, v: number, priority: boolean, z?: number) => void} discs
 * @param {import('./traffic.js').Obstacle[]} out
 */
function playerDiscs(one, discs, out) {
  const width = one.shape.bodyWidth;
  const r = width / 2 + 0.3;
  const centre = one.drive.center;
  const v = Math.max(0, one.drive.v);
  // the tram: each module along its own heading (#139)
  const rail = one.rail;
  if (rail)
    rail.modules().forEach((pose, k) => {
      const length = rail.tram.modules[k];
      const x = pose.x + (Math.cos(pose.h) * length) / 2,
        y = pose.y + (Math.sin(pose.h) * length) / 2;
      discs(width, x, y, pose.h, length, v, true, one.busZ);
    });
  // a bus: from its front back over its whole length, rear body included (taken straight)
  const middle = one.shape.bodyLength / 2 - one.length / 2;
  if (!rail)
    discs(
      width,
      centre.x + Math.cos(one.drive.h) * middle,
      centre.y + Math.sin(one.drive.h) * middle,
      one.drive.h,
      one.length,
      v,
      true,
      one.busZ,
    );
  // and the room just before its nose, where a crossing car would stop it (#95)
  const claim = one.shape.bodyLength / 2 + r;
  out.push({
    x: centre.x + Math.cos(one.drive.h) * claim,
    y: centre.y + Math.sin(one.drive.h) * claim,
    r,
    v,
    h: one.drive.h,
    priority: true,
    z: one.busZ,
  });
}

/** Whether (x, y) is inside one of the other trams (#140). @param {number} x @param {number} y */
function tramAt(x, y) {
  const reach = TRAM_SHAPE.tram.length;
  for (const b of trams.buses) {
    if (Math.abs(b.x - x) > reach || Math.abs(b.y - y) > reach) continue;
    const poses = modulePoses(tramDirections[b.dir].track, b.s, TRAM_SHAPE.tram);
    if (tramHit(poses, TRAM_SHAPE.tram.modules, TRAM_SHAPE.bodyWidth / 2, x, y)) return true;
  }
  return false;
}

/**
 * The block sections of the tram tracks (#237): built on the track graph for the routes of the fleet, then
 * those of the players' trams, cut at the platforms where their fronts stop; gives each its block signals.
 * @param {import('./tram.js').TracksData} tracks
 */
function tramBlocks(tracks) {
  const tramPlayers = players.filter((one) => one.isTram);
  const routes = [
    ...tramDirections.map((d) => ({ edges: tracks.routes[d.line][d.route].edges, rail: d.track })),
    ...tramPlayers.map((one) => ({
      edges: tracks.routes[one.line.id][one.seat.route].edges,
      rail: one.driveTrack,
    })),
  ];
  const cuts = [
    ...tramDirections.flatMap((d) => d.track.stops.map((stop) => d.track.pos(stop.s))),
    ...tramPlayers.flatMap((one) => one.tramStopList.map((stop) => one.driveTrack.pos(stop.front))),
  ];
  const length = TRAM_SHAPE.tram.length;
  const layout = buildBlocks(tracks, routes, cuts, S.tramBlocks, {
    length,
    setback: S.tramSignals.poleSetback,
    tolerance: S.tramDrive.trackTolerance,
  });
  // block signals come after the junction groups in the tram signal groups
  const base = signals.junctions.length;
  /** @param {number} route @returns {import('./tramSignals.js').TramStopLine[]} */
  const linesOf = (route) =>
    layout.routes[route].entries.map((e) => ({
      s: e.s,
      clear: e.s,
      group: base + e.signal,
      ...layout.signals[e.signal],
    }));
  tramDirections.forEach((d, k) => (d.blockLines = linesOf(k)));
  tramPlayers.forEach((one, k) => {
    one.blockRoute = tramDirections.length + k;
    one.blockLines = linesOf(one.blockRoute);
    // the autopilot stops at the block signals too
    one.ownStopLines = tramSignalsOf(one).map((l) => ({
      s: l.s,
      group: l.group,
      phase: /** @type {0} */ (0),
    }));
  });
  if (debug)
    console.info(
      `tram blocks: ${layout.count} (${layout.zones} junction areas), ${layout.signals.length} block signals`,
    );
  return new BlockSystem(layout, S.tramBlocks, S.tramDrive.braking);
}

/** The junction and block signals on the way of a player's tram, in order (#237). @param {Player} one */
function tramSignalsOf(one) {
  return [...one.tramLines, ...one.blockLines].sort((a, b) => a.s - b.s);
}

/**
 * Light of a tram signal: a junction (#139), or a block signal after them (#237), as the tram `key` sees
 * it (its own block does not close it); as drawn, without a key.
 * @param {number} group @param {string} [key] @returns {import('./tramSignals.js').TramLight}
 */
function tramLight(group, key) {
  const base = signals.junctions.length;
  return group < base ? signals.tramLight(group) : blocks ? blocks.light(group - base, key) : 'go';
}

/** The key of a player's tram in the block sections. @param {Player} one */
function blockKey(one) {
  return 'player' + players.indexOf(one);
}

/** Every tram on the block sections: the players' (not through the others in ghost mode) and the fleet's. */
function blockTrams() {
  const length = TRAM_SHAPE.tram.length;
  return [
    ...players.flatMap((one) =>
      one.rail && !ghost
        ? [{ key: blockKey(one), route: one.blockRoute, front: one.rail.front, length, v: one.rail.v }]
        : [],
    ),
    ...trams.buses.map((b) => ({
      key: b.dir + ':' + b.dep,
      route: b.dir,
      front: b.s,
      length,
      v: b.v,
      fleet: true,
    })),
  ];
}

/**
 * The middle of a player's tram, its whole length, for the other vehicles: its drive centre is the middle of
 * its front module only (#236).
 * @param {Player} one
 */
function tramPlace(one) {
  const pos = one.driveTrack.pos(/** @type {RailDrive} */ (one.rail).front - one.length / 2);
  return { x: pos.x, y: pos.y, h: pos.h, length: one.length };
}

/**
 * How far the front of a player's tram may go, clear of the trams of the fleet on its track (#236).
 * @param {RailDrive} rail
 */
function tramLimits(rail) {
  const track = /** @type {Track} */ (rail.rail),
    length = TRAM_SHAPE.tram.length;
  const middle = track.pos(rail.front - length / 2);
  // two lengths apart at most, the middles of two trams on one track can touch
  const bodies = trams.buses
    .filter((b) => Math.hypot(b.x - middle.x, b.y - middle.y) < 2 * length)
    .map((b) => tramBody(tramDirections[b.dir].track, b.s, length, track.step));
  const spans = railSpans(track, bodies, rail.front - length / 2, 2 * length, S.tramDrive.trackTolerance);
  return railLimits(spans, rail.front, length, S.tramDrive.contactGap);
}

/** The vehicles driven by the players, the car of the arcade mode included. */
function drivenVehicles() {
  return carDriven ? [{ drive: carDriven.drive, shape: carDriven.body }] : drivers;
}

/**
 * Whether a player's vehicle is about to drive over a point, by the rule of Traffic.approaching (#51).
 * @param {number} x @param {number} y @param {boolean} impatient only when very close
 */
function busComing(x, y, impatient) {
  return drivenVehicles().some((one) => {
    const c = one.drive.center;
    const dx = x - c.x,
      dy = y - c.y;
    const d = Math.hypot(dx, dy);
    if (one.drive.v <= 0.5) return false;
    if (d < S.pedestrians.clearNear + one.shape.bodyLength / 2) return true;
    return (
      !impatient &&
      d < S.pedestrians.clearRadius &&
      dx * Math.cos(one.drive.h) + dy * Math.sin(one.drive.h) > 0
    );
  });
}

/**
 * Whether a player's vehicle stands near a point, letting people cross before it (#51).
 * @param {number} x @param {number} y
 */
function busWaiting(x, y) {
  return drivenVehicles().some((one) => {
    const c = one.drive.center;
    return (
      one.drive.v <= 0.5 && Math.hypot(x - c.x, y - c.y) < S.pedestrians.clearNear + one.shape.bodyLength / 2
    );
  });
}

/**
 * The people of the streets nearest to the camera, as sprites.
 * @param {number} x @param {number} y camera (m)
 */
function drawWalkers(x, y) {
  drawGrumbles();
  const near = [...walkers.people, ...evicted.people.map((q) => ({ ...q, hop: evicted.hop(q) }))]
    .map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) }))
    .filter((item) => item.d <= S.pedestrians.drawDistance)
    .sort((a, b) => a.d - b.d)
    .slice(0, walkerSprites.capacity);
  near.forEach(({ q }, i) => {
    const cell = personCell(q.look, q.moving ? 'walk' : 'stand', q.walked / S.walk.sprite.walkCycle);
    // a driver whose car was taken jumps with anger, on the level of the road it left
    const own = 'hop' in q ? q : { z: hf.h(q.x, q.y), hop: 0 };
    walkerSprites.set(i, q.x, q.y, hf.surface(q.x, q.y, own.z) + own.hop, q.h, cell);
  });
  walkerSprites.show(near.length);
  drawOwnWalker();
}

/** The bubbles of the drivers who grumble for their car, over their heads. */
function drawGrumbles() {
  if (!grumbles) return;
  const width = S.arcade.evicted.bubbleWidth;
  const angry = evicted.people.filter((one) => evicted.grumbles(one));
  angry.forEach((one, i) => {
    const z = hf.surface(one.x, one.y, one.z) + S.passengers.height + evicted.hop(one);
    grumbles?.set(i, one.x, one.y, z, width, (width * 28) / 48, 0);
  });
  grumbles.show(angry.length);
}

/** The pedestrian of the player (#205), not drawn while it rides a vehicle or when the player looks through its eyes. */
function drawOwnWalker() {
  const walk = walker?.walk;
  if (!ownSprite || !walk) return;
  ownSprite.set(0, walk.x, walk.y, walk.z, walkerMotion.facing, { column: walkerMotion.picture, row: 0 });
  ownSprite.show(aboard() || atWheel() || eyeLevel || climbing() ? 0 : 1);
}

// ------------------------------------------------------------------ the pedestrian (#205, ADR 0022)
/** Whether a player is a pedestrian on a tram line: the trams of the fleet serve its stops. @param {Player} one */
function walksTramLine(one) {
  return one.isWalker && one.line.mode === 'tram';
}

/** The stop the pedestrian starts at: the first one of its route, or the one of `?stop=`. @param {Player} one */
function walkStartStop(one) {
  return Math.max(0, P.stop ? findStop(one.track.stops, P.stop) : 0);
}

/**
 * Where people wait at stop `i` of the pedestrian's route: under the shelter of a bus stop, on the platform
 * of a tram stop; `h` turned so that the street lies on the left.
 * @param {Player} one @param {number} i @returns {{x: number, y: number, h: number}}
 */
function waitingPlace(one, i) {
  if (!walksTramLine(one)) {
    const place = one.places[i];
    return { x: place.shelterX, y: place.shelterY, h: place.h };
  }
  const direction = tramDirections.find((d) => d.line === one.line.id && d.route === one.seat.route);
  const wait = direction?.waits[i];
  if (wait) return wait;
  const stop = one.track.stops[i];
  return { x: stop.x, y: stop.y, h: one.track.pos(stop.s).h };
}

/**
 * The pedestrian near its stop, the service it chose coming (`gameplay.serviceLeadTime` before its
 * departure, the clock of the game): a little before the stop on the way the vehicle comes, facing the
 * stop; put on the nearest free sidewalk when something stands there.
 * @param {Player} one
 */
function startWalk(one) {
  const walk = /** @type {import('./walk.js').Walk} */ (one.walk);
  const place = waitingPlace(one, walkStartStop(one));
  const x = place.x - Math.cos(place.h) * S.walk.startBehind,
    y = place.y - Math.sin(place.h) * S.walk.startBehind;
  walk.place(x, y, place.h, hf.surface(x, y, hf.h(x, y)));
  walkerMotion.reset(walk.h);
  if (walkerBlocked(walk)(walk.x, walk.y, walk.z)) replaceWalker(walk, false);
  if (missionGame) faceTheWay(walk, missionGame.finder);
  one.busZ = walk.z;
}

/**
 * The player of a mission starts with the chevrons in view, whichever way its stop faces.
 * @param {import('./walk.js').Walk} walk @param {RouteFinder} finder
 */
function faceTheWay(walk, finder) {
  const from = finder.join(walk.x, walk.y, null);
  const h = from && headingAlong(finder.wayAhead(from), walk.x, walk.y, S.arcade.mission.faceReach);
  if (h === null) return;
  walk.place(walk.x, walk.y, h, walk.z);
  walkerMotion.reset(h);
}

/**
 * What stops the pedestrian: buildings, without the tolerance of the buses; water; and the vehicles, unless
 * it stands in one already (pushed out of it next, it must not be stuck inside).
 * @param {import('./walk.js').Walk} walk @returns {import('./walk.js').Blocked}
 */
function walkerBlocked(walk) {
  const r = S.walk.radius;
  const inside = vehicleAround(walk.x, walk.y, walk.z, r);
  return (x, y, z) =>
    !ghost &&
    (world.index.hitWithin(x, y, r) || hf.waterBlocks(x, y, z) || (!inside && vehicleAround(x, y, z, r)));
}

/**
 * Whether a bus, a tram or a car covers the disc of radius `r` at (x, y), at the height z: its centre and
 * four points of its edge.
 * @param {number} x @param {number} y @param {number} z @param {number} r
 */
function vehicleAround(x, y, z, r) {
  for (const [dx, dy] of [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ])
    if (
      fleet.hit(x + dx, y + dy) ||
      tramAt(x + dx, y + dy) ||
      traffic.hit(x + dx, y + dy, z) ||
      brokenBusAt(x + dx, y + dy, z)
    )
      return true;
  return parkedAt(x, y, z, r);
}

/**
 * Whether a parked car comes within `margin` m of (x, y) for someone at the height z: not from the deck of a
 * bridge over its street.
 * @param {number} x @param {number} y @param {number} z @param {number} margin
 */
function parkedAt(x, y, z, margin) {
  if (movedCars.hit(x, y, z, margin)) return true;
  return parkedAround.hit(x, y, margin) && Math.abs(hf.h(x, y) - z) < S.roadside.levelGap;
}

/** One step of the pedestrian: its keys, gamepad or touch stick, then the walk itself. @param {number} dt */
function stepWalker(dt) {
  // stepping in; a passenger walks about in the vehicle, which carries it along (rideStep)
  if (ride.phase === 'boarding') return;
  if (atWheel()) return stepCar(dt);
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  const still = { up: 0, down: 0, left: 0, right: 0 };
  const held = missionAction() !== null;
  // behind the vehicle, the walker is out of sight: it stays where it is
  const asked =
    flying || held || (aboard() && !insideRide)
      ? still
      : combineInput(combineInput(player.keys, player.padInput), touch?.walkInput() ?? null);
  const input = { ...asked, run: runHeld || padRun || arcadeRun() };
  if (aboard()) {
    rideAsked.out = rideInside?.step(input, dt) ?? false;
    return;
  }
  walk.update(input, dt, (x, y, zRef) => hf.surface(x, y, zRef), walkerBlocked(walk));
  walkerMotion.update(walk, dt);
  player.busZ = walk.z;
}

/** The other ways to run in the arcade mode: a double tap forward, a stick pushed as far as it goes. */
function arcadeRun() {
  if (!arcade) return false;
  const pushed = Number(player.padInput?.up ?? 0) >= S.arcade.run.padPush;
  return forwardTap.running || pushed || (touch?.walkRuns() ?? false);
}

/**
 * The moves of the captured mouse and of the fingers on the look zone turn the pedestrian and tilt its
 * camera, once per frame.
 * @param {Player} one
 */
function lookAround(one) {
  const walk = /** @type {import('./walk.js').Walk} */ (one.walk);
  const C = S.walk.camera;
  for (const [moved, sensitivity] of /** @type {const} */ ([
    [mouseLook.take(), C.mouseSensitivity],
    [touch?.takeLook() ?? { x: 0, y: 0 }, C.touchSensitivity],
  ])) {
    if (flying || (!moved.x && !moved.y)) continue;
    const look = lookMove(
      moved.x,
      moved.y,
      one.lookPitch,
      sensitivity,
      pitchRange(eyeView() || seatView(), C),
    );
    // behind the vehicle ridden, the view turns around it; the vehicle keeps its way
    if (atWheel()) turnCarView(look.turn);
    else if (aboard() && !insideRide) viewYaw += look.turn;
    else lookingWalk(walk).look(look.turn);
    one.lookPitch = look.pitch;
  }
}

/** The walk the player turns: on board, the one in the frame of the vehicle. @param {import('./walk.js').Walk} walk */
function lookingWalk(walk) {
  return aboard() && rideInside ? rideInside.walk : walk;
}

// ------------------------------------------------------------------ the cars of the arcade mode (ADR 0027)
/** Whether the pedestrian drives a car it took. */
function atWheel() {
  return carDriven !== null;
}

/** Whether the player sees the road from the driver's seat of its car. */
function seatView() {
  return atWheel() && insideCar && !carDriven?.bus;
}

/** The view at the wheel back to rest, straight on. */
function restCarView() {
  viewYaw = 0;
  player.lookPitch = seatView() ? S.arcade.inside.pitch : S.arcade.camera.pitch;
}

/** Whether nothing keeps the pedestrian from taking a car: on foot, no bus or tram at its door. */
function mayTakeCar() {
  return arcade && !flying && !atWheel() && ride.phase === 'walking';
}

/**
 * The car the pedestrian may take: parked in the city, left by it, or in the traffic, even moving: the nearest one.
 * @returns {{kind: 'moved', car: import('./freeCar.js').MovedCar} | {kind: 'parked', car: import('./freeCar.js').ParkedCar}
 *   | {kind: 'driven', car: import('./traffic.js').Vehicle} | null}
 */
function carInReach() {
  const walk = walker?.walk;
  if (!walk || !mayTakeCar()) return null;
  const { x, y, z } = walk;
  const reach = S.arcade.reach;
  const sameLevel = traffic.vehicles.filter((v) => !v.police && traffic.sameLevel(v, z));
  const driven = nearestDriven(sameLevel, S.traffic, x, y, S.arcade.trafficReach);
  // an empty car further than the driven one gives way to it
  const moved = movedCars.nearest(x, y, z, Math.min(reach, driven?.distance ?? reach));
  const parked = parkedAround.nearest(x, y, Math.min(reach, moved?.distance ?? driven?.distance ?? reach));
  if (parked && Math.abs(hf.h(parked.car.x, parked.car.y) - z) < S.roadside.levelGap)
    return { kind: 'parked', car: parked.car };
  if (moved) return { kind: 'moved', car: moved.car };
  return driven && { kind: 'driven', car: driven.car };
}

/** Whether the police keeps the car of the player where it is. */
function heldByPolice() {
  return missionGame !== null && missionGame.police.held > 0;
}

/** What the action key does about cars now: take the one in reach, or get out of the one that stands. */
function carAction() {
  if (carDriven && heldByPolice()) return null;
  if (carDriven?.bus) return doorsReady() ? 'openDoors' : null;
  if (carDriven && missionGame?.pursuit) return 'siren';
  if (carDriven) return canLeaveCar(carDriven) ? 'leaveCar' : null;
  return carInReach() ? 'takeCar' : null;
}

/** @param {PlayerCar} car */
function canLeaveCar(car) {
  return Math.abs(car.drive.v) * 3.6 < S.arcade.exitSpeed;
}

/** The action key in the arcade mode: false when there is no car to take or to leave. */
function useCar() {
  // nobody leaves a fine by getting out
  if (carDriven && heldByPolice()) return true;
  if (carDriven?.bus) {
    openBusDoors();
    return true;
  }
  // nobody gets out in the middle of a pursuit
  if (carDriven && missionGame?.pursuit) {
    soundSiren(missionGame, missionGame.pursuit);
    return true;
  }
  if (carDriven) {
    if (canLeaveCar(carDriven)) leaveCar(carDriven);
    else toast(t('toast.carTooFast'), 'bad');
    return true;
  }
  const found = carInReach();
  if (!found) return false;
  takeCar(found);
  return true;
}

/** The pedestrian takes the wheel. @param {NonNullable<ReturnType<typeof carInReach>>} found */
function takeCar(found) {
  const { car } = found;
  if (found.kind === 'moved') movedCars.take(found.car);
  else if (found.kind === 'parked') {
    parkedAround.take(car);
    world.hideParkedCar(car);
  } else traffic.remove(found.car);
  const drive = new Drive(carParams, CAR_BODY);
  drive.placeCentre(car.x, car.y, car.h);
  const z = hf.surface(car.x, car.y, /** @type {{z?: number}} */ (car).z ?? hf.h(car.x, car.y));
  // even taken while moving, the car starts at a standstill: it is the player who drives off
  if (found.kind === 'driven') evictDriver(found.car, z);
  const bumps = found.kind === 'moved' ? (found.car.bumps ?? 0) : 0;
  takeWheel(drive, z, { body: CAR_BODY, colour: carColour(found), bumps, bus: false });
}

/** The pedestrian is at the wheel of a car or of the bus. @param {Drive} drive where it stands @param {number} z @param {Pick<PlayerCar, 'body' | 'colour' | 'bumps' | 'bus' | 'police'>} look */
function takeWheel(drive, z, look) {
  carDriven = { drive, z, backing: false, yaw: drive.h, viewZ: z, idle: 0, broken: false, ...look };
  carryWalker(carDriven);
  restCarView();
  changeSeat('car');
}

/** The colour of a car taken; a parked car keeps the one drawn from its place. @param {NonNullable<ReturnType<typeof carInReach>>} found */
function carColour(found) {
  if (found.kind === 'moved') return found.car.colour;
  return found.kind === 'driven' ? found.car.variant : placeNumber(found.car.x, found.car.y);
}

/** The driver of a car taken goes to stand at the roadside, unhappy. @param {import('./traffic.js').Vehicle} car @param {number} z */
function evictDriver(car, z) {
  const p = S.arcade.evicted;
  const doors = exitSpots(car, S.traffic, S.arcade.exitClearance).slice(0, 2);
  const roadside = walkways
    .sidewalkSpots(car.x, car.y, p.roadsideReach, p.roadsideStep, S.pedestrians.sidewalkOffset)
    .filter((spot) => !world.index.hitWithin(spot.x, spot.y, S.walk.radius));
  evicted.add(wayOut(doors, roadside), z, car.id % S.passengers.looks);
  toast(t('toast.carBorrowed'), 'info');
}

/** The pedestrian gets out beside its car, which stays there; told when there is no room. @param {PlayerCar} car */
function leaveCar(car) {
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  const { z, colour, bumps, broken } = car;
  const left = { ...car.drive.center, h: car.drive.h, z, colour, bumps, broken };
  // the spots are clear of the car itself, so it can join the others once the player is out
  const spot = exitSpots(left, S.traffic, S.arcade.exitClearance).find((p) => standsFree(p.x, p.y, car.z));
  if (!spot) {
    toast(t('toast.noRoomToLeave'), 'bad');
    return;
  }
  movedCars.leave(left);
  carDriven = null;
  walk.place(spot.x, spot.y, car.drive.h, hf.surface(spot.x, spot.y, car.z));
  walkerMotion.reset(walk.h);
  player.busZ = walk.z;
  viewYaw = 0;
  player.lookPitch = restPitch(eyeView(), S.walk.camera);
  changeSeat('walk');
}

/** Whether the pedestrian can stand at (x, y), stepping there from the height z. @param {number} x @param {number} y @param {number} z */
function standsFree(x, y, z) {
  const r = S.walk.radius;
  const step = Math.abs(hf.surface(x, y, z) - z);
  return (
    step < S.arcade.maxStep &&
    !world.index.hitWithin(x, y, r) &&
    !hf.waterBlocks(x, y, z) &&
    !vehicleAround(x, y, z, r)
  );
}

/** The controls and the read-outs of the walk or of the car. @param {'walk' | 'car'} seat */
function changeSeat(seat) {
  player.frame.classList.toggle('driving', seat === 'car');
  document.body.classList.toggle('missionBus', carDriven?.bus === true);
  touch?.setVehicle(seat);
  player.stuck.reset();
  showReplace(false);
  showHelp(padInUse());
}

/** What stops the car: what stops a bus, the cars the player left, a wall or the edge of a bridge. @param {PlayerCar} car */
function carWalls(car) {
  /** @param {number} x @param {number} y */
  const wall = (x, y) =>
    // the bus grazes the imprecise outlines, as the other buses of the players
    (car.bus ? world.index.hit(x, y) : world.index.hitWithin(x, y, 0)) ||
    parkedAt(x, y, car.z, -S.roadside.graze) ||
    fleet.hit(x, y) ||
    tramAt(x, y) ||
    traffic.hit(x, y, car.z) ||
    (!car.bus && brokenBusAt(x, y, car.z)) ||
    vanAt(x, y, car.z) ||
    Math.abs(hf.surface(x, y, car.z) - car.z) > S.arcade.maxStep;
  return obstacles({ hit: wall }, hf, () => car.z, ghost);
}

/** One step of the car driven by the pedestrian, who goes with it. @param {number} dt */
function stepCar(dt) {
  const car = /** @type {PlayerCar} */ (carDriven);
  const released = { up: 0, down: 0, left: 0, right: 0 };
  const pedals = flying
    ? released
    : combineInput(combineInput(player.keys, player.padInput), touch?.input() ?? null);
  // a car that broke down rolls to a stop, whatever its driver does
  const fined =
    heldByPolice() || Boolean(missionGame?.rules.holding || (car.bus && missionGame?.round?.rules.open));
  const slow = Math.abs(car.drive.v) * 3.6 < S.arcade.exitSpeed;
  // the brake pedal would drive a car that stands backwards: `hold` below keeps it still
  const asked = fined
    ? { ...released, down: car.drive.v > 0 && !slow ? 1 : 0 }
    : car.broken
      ? released
      : pedals;
  const slope = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ h) =>
    slopeAlong((px, py) => hf.surface(px, py, car.z), x, y, h, car.z, car.body.bodyLength, S.drive);
  player.throttle = Number(asked.up);
  car.backing = !fined && Boolean(asked.down);
  if (car.drive.update(asked, dt, { slope }, carWalls(car)) === 'bump') bumpCar(car);
  if ((car.broken || fined) && Math.abs(car.drive.v) * 3.6 < S.arcade.exitSpeed) car.drive.hold();
  const { x, y } = car.drive.center;
  car.z = hf.surface(x, y, car.z);
  carryWalker(car);
  // a car may go anywhere: it is only put back when it cannot move
  const pushing = !fined && (Boolean(pedals.up) || (Boolean(pedals.down) && !car.drive.braking));
  showReplace(player.stuck.update(dt, { x, y, pushing, doorsClosed: true, onRoad: true, routeDistance: 0 }));
}

/** The car hit something; in a mission, it breaks down in the end. @param {PlayerCar} car */
function bumpCar(car) {
  if (missionGame?.rules.running && missionGame.dishes?.bump()) toast(t('mission.spilled'), 'bad');
  if (car.bus) {
    missionGame?.rules.knock();
    toast(t('toast.bump'), 'bad');
    return;
  }
  car.broken = car.broken || Boolean(missionGame?.rules.bump(car));
  toast(car.broken ? t('mission.carBroken', { bumps: S.arcade.mission.bumps }) : t('toast.bump'), 'bad');
}

/** The pedestrian at the middle of its car: the city lives around it. @param {PlayerCar} car */
function carryWalker(car) {
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  const { x, y } = car.drive.center;
  walk.place(x, y, car.drive.h, car.z);
  walk.vx = Math.cos(car.drive.h) * car.drive.v;
  walk.vy = Math.sin(car.drive.h) * car.drive.v;
  player.busZ = car.z;
}

/** The cars and bikes the car keeps pushing against give way, as for a bus (#95). @param {PlayerCar} car @param {number} dt */
function pushTrafficByCar(car, dt) {
  if (ghost || !(player.throttle || car.backing)) return;
  pushCars(car.drive, car.body, car.backing, car.z, dt);
}

/** "Replace" (R) at the wheel: the car on the right-hand lane of the nearest road. @param {PlayerCar} car */
function replaceCar(car) {
  const { x, y } = car.drive.center;
  const round = car.bus ? missionGame?.round : null;
  if (round) {
    // back on its route, and before its stop: nobody is asked to drive round the block
    const front = Math.min(round.s, round.rules.next?.s ?? round.s) - S.arcade.round.stopReach;
    const at = round.track.pos(front + S.bus.frontDoorSetback - S.bus.bodyLength / 2);
    if (moveCar(car, at.x, at.y, at.h)) toast(t('toast.busReplaced'));
    return;
  }
  const sizes = { ...pickSizes, bodyWidth: S.traffic.carWidth };
  const spot = laneSpot(pickLanes, x, y, S.arcade.replaceReach, sizes);
  if (spot && moveCar(car, spot.x, spot.y, spot.h)) toast(t('toast.carReplaced'));
}

/**
 * The car put anywhere, stopped; back where it was, and false, when something stands there.
 * @param {PlayerCar} car @param {number} x @param {number} y @param {number} h
 */
function moveCar(car, x, y, h) {
  const { drive, z } = car;
  const before = { x: drive.x, y: drive.y, h: drive.h };
  drive.placeCentre(x, y, h);
  car.z = hf.surface(x, y, hf.h(x, y));
  if (drive.blocked(carWalls(car))) {
    drive.place(before.x, before.y, before.h);
    car.z = z;
    toast(t('toast.noFreeRoad'), 'bad');
    return false;
  }
  car.yaw = h;
  car.viewZ = car.z;
  viewYaw = 0;
  player.stuck.reset();
  carryWalker(car);
  return true;
}

/** The player looks around from the wheel. @param {number} turn rad */
function turnCarView(turn) {
  viewYaw += turn;
  if (carDriven && turn) carDriven.idle = 0;
}

/** The camera behind the car: it turns with it, a little late. @param {number} dt @param {PlayerCar} car */
function carCamera(dt, car) {
  const C = S.arcade.camera;
  const { h, v } = car.drive;
  const eased = 1 - Math.exp(-dt / C.followTime);
  car.yaw += Math.atan2(Math.sin(h - car.yaw), Math.cos(h - car.yaw)) * eased;
  // the kerbs do not shake the view
  car.viewZ += (car.z - car.viewZ) * eased;
  car.idle += dt;
  if (seatView()) return seatCamera(car, dt);
  viewYaw = settleLook(viewYaw, car.idle, Math.abs(v) > 1, dt, C);
  const { x, y } = car.drive.center;
  const { distance, height } = car.bus ? S.arcade.busCamera : C;
  viewFromBehind(
    { x, y, z: car.viewZ },
    car.yaw + viewYaw,
    distance * player.zoom,
    { height },
    S.walk.camera,
  );
}

/** The car on the slope of the road under its wheels, as it is drawn. @param {PlayerCar} car */
function carPose(car) {
  const { x, y } = car.drive.center;
  const { carLength, carWidth: width, wheelbaseShare } = S.traffic;
  const at = { x, y, h: car.drive.h, width };
  return { ...at, ...groundPose(at, carLength * wheelbaseShare, (px, py) => hf.surface(px, py, car.z)) };
}

/** The camera at the eyes of the driver of the car. @param {PlayerCar} car @param {number} dt */
function seatCamera(car, dt) {
  const p = S.arcade.inside;
  viewYaw = settleLook(viewYaw, car.idle, Math.abs(car.drive.v) > 1, dt, S.arcade.camera);
  const pose = carPose(car);
  const eye = framePoint(pose, p.eyeAlong, p.eyeHeight, -p.eyeLeft);
  const target = lookTarget(eye, pose.h + viewYaw, player.lookPitch - pose.pitch * Math.cos(viewYaw));
  camera.position.set(eye.x, eye.z, -eye.y);
  camera.lookAt(target.x, target.z, -target.y);
}

/** The inside of the car around its driver, null when it is not seen. */
function carRoom() {
  if (!carDriven || !seatView()) {
    carInside?.hide();
    return null;
  }
  const p = S.arcade.inside;
  const { drive } = carDriven;
  carInside ??= new CarInside(scene, S.traffic.carWidth);
  const wheel = steeringWheelAngle(drive.delta, p.steeringRatio);
  const speed = (Math.abs(drive.v) * 3.6) / S.arcade.drive.maxSpeed;
  return carInside.show(carPose(carDriven), wheel, speed, (daylight?.night ?? 0) * p.nightLight);
}

/**
 * A car of the player for the buses and the trams; one that stands blocks them whichever way it heads.
 * @param {{x: number, y: number, h: number, z: number}} car @param {boolean} stands @param {typeof S.bus} [body]
 * @returns {import('./fleet.js').FleetPlayer}
 */
function carPlace({ x, y, h, z }, stands, { bodyLength: length, bodyWidth: width } = CAR_BODY) {
  const place = { x, y, h, length };
  return stands ? { ...place, standing: { width, z, levelGap: S.roadside.levelGap } } : place;
}

/**
 * The cars left in the way of the traffic, a bus or a tram are towed after a while.
 * @param {import('./fleet.js').FleetPlayer[]} places of the cars left, in order @param {number} dt
 */
function towCars(places, dt) {
  const placeOf = new Map(movedCars.cars.map((car, k) => [car, places[k]]));
  const towed = movedCars.tow(
    dt,
    (car) => {
      const place = placeOf.get(car);
      if (place && (fleet.heldBy.has(place) || trams.heldBy.has(place))) return true;
      return traffic.vehicles.some(
        (v) => !v.gone && traffic.sameLevel(v, car.z) && waitsBehind(v, car, S.traffic, S.arcade),
      );
    },
    S.arcade.towDelay,
  );
  if (towed.length) toast(t('toast.carTowed'), 'info');
}

/** The speed of the car, in the panel of the vehicles. @param {PlayerCar} car */
function carHud(car) {
  player.hud.spd.textContent = String(Math.round(Math.abs(car.drive.v) * 3.6));
  player.hud.alt.textContent = Math.round(car.z) + ' m';
}

/** The cars the player drives or left, drawn like those of the traffic. */
function playerCars() {
  const { carLength: length, carWidth: width } = S.traffic;
  /** @type {import('./traffic3d.js').DrawnVehicle[]} */
  const cars = movedCars.cars.map((car, k) => ({
    ...{ x: car.x, y: car.y, z: car.z, h: car.h, length, width, variant: car.colour, id: -2 - k },
    parked: true,
  }));
  const van = vanDrawn();
  if (van) cars.push(van);
  // the bus is drawn with the buses
  if (!carDriven || carDriven.bus) return cars;
  const { drive, z, colour, police } = carDriven;
  const { x, y } = drive.center;
  const driven = {
    x,
    y,
    z,
    h: drive.h,
    length,
    width,
    variant: colour,
    id: -1,
    braking: drive.braking,
    police,
  };
  return [{ ...driven, parked: false }, ...cars];
}

// ------------------------------------------------------------------ the missions of the arcade mode (ADR 0027)
/** The cable car, in place of a line. */
const LIFT_BADGE = { line: '🚠', colour: '#c43a32', text: '#ffffff' };

/**
 * The places of a mission, and the way there from everywhere.
 * @param {import('../common/missions.js').MissionPlan} plan @param {RoadNetwork} network
 * @param {(file: string) => Promise<any>} get reads a data file
 */
async function prepareMission(plan, network, get) {
  const { id } = plan;
  const broken = plan.broken ? await findBroken(plan.broken, network, get) : null;
  const visits = await Promise.all((plan.visits ?? []).map((visit) => findVisit(visit, network, get)));
  const round = plan.driven && broken ? roundFrom(broken.track, broken.at, broken.vehicle) : null;
  const chase = plan.chase ? findChase(plan.chase, network) : null;
  const tailed = plan.tail ? await findTail(plan.start, plan.tail, network, get) : null;
  const first = broken ?? chase?.platforms[0] ?? tailed ?? visits[0];
  const lift = plan.lift && broken ? await findLift(broken.finder, network, get) : null;
  const lights = visits.length || (chase ? 2 : tailed || lift ? 1 : 0);
  const { ahead, step } = S.arcade.route;
  const one = /** @type {Player} */ (walker);
  one.frame.classList.add('onMission');
  const places = broken?.boxes ?? null;
  missionGame = {
    id,
    rules: newMission(id, round),
    police: new Police(S.arcade.police),
    atWork: false,
    vehicle: broken?.vehicle ?? null,
    stop: first.goal.name,
    target: first.goal,
    round,
    visits,
    beacons: lights ? new Beacons3d(scene, S.arcade.beacon, lights) : null,
    dishes: id === 'ravioles' ? new Dishes(S.arcade.dishes, visits.length) : null,
    chase,
    pursuit: tailed?.pursuit ?? null,
    lift,
    search: places && new FaultyBox(places, S.arcade.boxes, Math.random),
    boxes: places && new Boxes3d(scene, places, S.arcade.boxes),
    cursor: new CursorKeys(S.arcade.circuit),
    finder: first.finder,
    strip: new WayStrip(scene, Math.ceil(ahead / step) + 1),
    hud: new MissionHud(one.hud, broken?.badge ?? missionBadge(plan), {
      bumps: S.arcade.mission.bumps,
      call: t(`mission.call_${id}`, missionPlaces(plan)),
      act: actInMission,
      pick: pickPiece,
      range: { from: S.arcade.tail.nearest, to: S.arcade.tail.farthest },
    }),
    wait: 0,
    left: 0,
  };
  // the vehicle, and every car the player may have broken
  smoke = new Smoke(scene, S.arcade.smoke, 2 + S.arcade.keptCars);
}

/**
 * The vehicle broken down at its stop.
 * @param {NonNullable<import('../common/missions.js').MissionPlan['broken']>} broken @param {RoadNetwork} network
 * @param {(file: string) => Promise<any>} get reads a data file
 */
async function findBroken(broken, network, get) {
  /** @type {import('../common/types.js').LineData} */
  const line = await get(`lines/${encodeURIComponent(broken.line)}.json`);
  const track = new Track(line.routes[broken.route], line.step);
  const at = findStop(track.stops, broken.stop);
  const { s, name } = track.stops[at];
  const tram = broken.kind === 'tram' ? strandTram(broken) : null;
  const middle = tram?.target ?? track.pos(s + S.bus.frontDoorSetback - S.bus.bodyLength / 2);
  const { finder, lane, along } = findWay(network, middle, broken.stop);
  const vehicle = tram?.target ?? strandBus(broken.line, lane, along);
  const badge = { line: line.id, colour: line.color, text: line.text_color };
  /** @type {Goal} */
  const goal = { ...vehicle, name };
  return { track, at, finder, vehicle, goal, badge, boxes: tram?.places ?? null };
}

/** The badge of a mission without a vehicle to mend: the tram to catch, or what is carried. @param {import('../common/missions.js').MissionPlan} plan */
function missionBadge({ chase, tail }) {
  if (tail) return { line: '🌰', colour: '#8a5a2b', text: '#ffffff' };
  const look = chase && lineLooks.get(chase.line);
  if (!chase || !look) return { line: '🥟', colour: '#d8342c', text: '#ffffff' };
  return { line: chase.line, colour: look.color, text: look.text };
}

/** The way to a place by the streets, and the lane where it ends. @param {RoadNetwork} network @param {{x: number, y: number, h: number}} place @param {string} name */
function findWay(network, place, name) {
  const sizes = { ...pickSizes, bodyWidth: S.traffic.carWidth };
  const finder = new RouteFinder(network, place, S.arcade.route, sizes);
  if (!finder.end) throw new Error(`no street at ${name}`);
  return { finder, lane: network.lanes[finder.end.lane], along: finder.end.along };
}

/**
 * A place to reach on foot, on the sidewalk nearest to a stop.
 * @param {{stop: string, line: string}} place @param {RoadNetwork} network
 * @param {(file: string) => Promise<any>} get reads a data file @returns {Promise<Visit>}
 */
async function findVisit({ stop, line: id }, network, get) {
  /** @type {import('../common/types.js').LineData} */
  const line = await get(`lines/${encodeURIComponent(id)}.json`);
  const track = new Track(line.routes[0], line.step);
  const { s, name } = track.stops[findStop(track.stops, stop)];
  return visitAt(track.pos(s), id, name, network);
}

/**
 * The place to reach on foot nearest to a point.
 * @param {{x: number, y: number, h: number}} at @param {string} line @param {string} name @param {RoadNetwork} network
 * @returns {Visit}
 */
function visitAt(at, line, name, network) {
  const spots = walkways
    .sidewalkSpots(at.x, at.y, S.arcade.beacon.shopReach, 1, S.pedestrians.sidewalkOffset)
    .filter((spot) => !world.index.hitWithin(spot.x, spot.y, S.walk.radius));
  const { x, y } = spots[nearestIndex(spots, at)] ?? at;
  const size = { carLength: 0, carWidth: 0 };
  const z = hf.surface(x, y, hf.h(x, y));
  return {
    goal: { kind: 'visit', line, name, x, y, z, h: at.h, size },
    finder: findWay(network, at, name).finder,
    done: false,
  };
}

/**
 * The lower station of the cable car.
 * @param {RouteFinder} before the way to the tram mended first @param {RoadNetwork} network
 * @param {(file: string) => Promise<any>} get reads a data file @returns {Promise<Lift>}
 */
async function findLift(before, network, get) {
  /** @type {import('./landmarks.js').LandmarksData} */
  const { cable_car: cable } = await get('landmarks.json');
  const [[x, y]] = cable.stations;
  const { goal, finder } = visitAt({ x, y, h: 0 }, '', t('mission.lift'), network);
  return { goal, finder, before, room: new CabinRoom(scene), climb: null };
}

/** Index of the spot nearest to a place, -1 without any. @param {{x: number, y: number}[]} spots @param {{x: number, y: number}} at */
function nearestIndex(spots, { x, y }) {
  const distances = spots.map((spot) => Math.hypot(spot.x - x, spot.y - y));
  return distances.indexOf(Math.min(...distances));
}

/**
 * A bus out of order against the right edge of its road.
 * @param {string} line @param {RoadNetwork['lanes'][number]} lane @param {number} along it (m) @returns {BrokenDown}
 */
function strandBus(line, lane, along) {
  const aside = Math.max(0, lane.width / 2 - S.bus.bodyWidth / 2 - S.arcade.mission.kerbGap);
  const { x, y, h } = polylinePoint(lane.pts, lane.cum, along, aside);
  const size = { carLength: S.bus.bodyLength, carWidth: S.bus.bodyWidth };
  return { kind: 'bus', line, x, y, h, z: hf.surface(x, y, hf.h(x, y)), size };
}

/** Index of a route of a tram line in its fleet. @param {string} line @param {number} route */
function tramDirection(line, route) {
  const dir = tramDirections.findIndex((d) => d.line === line && d.route === route);
  if (dir < 0) throw new Error(`no tram ${line} route ${route}`);
  return dir;
}

/**
 * A tram out of order at its platform, with the others of the fleet, and the places of its boxes on the platform side.
 * @param {NonNullable<import('../common/missions.js').MissionPlan['broken']>} broken
 */
function strandTram({ line, route, stop }) {
  const dir = tramDirection(line, route);
  const { track, sides } = tramDirections[dir];
  const at = findStop(track.stops, stop);
  const { s, x, y, z, h } = trams.strand(dir, at);
  const { tram, bodyWidth } = TRAM_SHAPE;
  const places = boxPlaces(
    modulePoses(track, s, tram),
    tram.modules,
    bodyWidth / 2,
    sides[at],
    S.arcade.boxes,
  );
  /** @type {BrokenDown} */
  const target = { kind: 'tram', line, x, y, z, h, size: { carLength: tram.length, carWidth: bodyWidth } };
  return { target, places };
}

// ---- the tram to catch
/**
 * The platforms where a tram can be caught, and the way to each of them.
 * @param {NonNullable<import('../common/missions.js').MissionPlan['chase']>} plan @param {RoadNetwork} network
 * @returns {Chase}
 */
function findChase({ line, route, from, before }, network) {
  const dir = tramDirection(line, route);
  const { track, sides } = tramDirections[dir];
  const [first, end] = [from, before].map((name) => findStop(track.stops, name));
  const { tram, bodyWidth } = TRAM_SHAPE;
  const platforms = track.stops.slice(first + 1, end).map(({ s, name }, k) => {
    const stop = first + 1 + k;
    const beside = sides[stop] * (bodyWidth / 2 + S.arcade.chase.platformGap);
    const { x, y, h } = track.pos(s - tram.length / 2, beside);
    /** @type {Goal} */
    const goal = {
      ...{ kind: 'platform', line, name, x, y, h, z: hf.surface(x, y, hf.h(x, y)) },
      size: { carLength: 0, carWidth: 0 },
    };
    return { goal, finder: findWay(network, { x, y, h }, name).finder, stop };
  });
  return { dir, from: first, end, dep: null, at: 0, wait: 0, late: 0, platforms };
}

/** The tram left a while ago: one of the timetable, or one more; the child gets off when it reaches its stop. @param {Mission} rules @param {Chase} chase */
function launchChase(rules, chase) {
  const { departures, track } = trams.directions[chase.dir];
  const free = (/** @type {number} */ dep) => {
    const at = scheduledPosition(track.stops, clock.t - dep, trams.p);
    const key = chase.dir + ':' + dep;
    if (trams.running.has(key)) return true;
    return (
      at !== null && trams.signals?.appear?.(chase.dir, key, at.s + trams.bus.frontDoorSetback) !== false
    );
  };
  const dep = serviceAgo(departures, track.stops[chase.from].t, clock.t, S.arcade.chase, free);
  if (!departures.includes(dep)) departures.push(dep);
  chase.dep = dep;
  chase.at = -1;
  chase.late = 0;
  rules.left = dep + track.stops[chase.end].t - clock.t;
}

/** The tram to catch, undefined while it is not in the streets. @param {Chase} chase */
function chasedTram({ dir, dep }) {
  return trams.running.get(dir + ':' + dep);
}

/** The child stays on board as long as its tram is late: so much more time. @param {Mission} rules @param {Chase} chase */
function followChase(rules, chase) {
  const tram = chasedTram(chase);
  if (!tram) return;
  const { stops } = trams.directions[chase.dir].track;
  const due = (/** @type {number} */ elapsed) => scheduledPosition(stops, elapsed, trams.p)?.s ?? Infinity;
  const late = lateness(due, tram.s, clock.t - tram.dep);
  rules.left += late - chase.late;
  chase.late = late;
}

/** Whether the player is on board of the tram to catch. @param {Chase} chase */
function aboardChased({ dir, dep }) {
  const ref = ride.service;
  return aboard() && ref !== null && rideFleets[ref.fleet].fleet === trams && ref.key === dir + ':' + dep;
}

/** The platform to go to: the next one where the player can be before the tram. @param {MissionGame} game @param {Chase} chase */
function choosePlatform(game, chase) {
  const { x, y } = player.drive.center;
  const h = carDriven ? carDriven.drive.h : null;
  const { stops } = trams.directions[chase.dir].track;
  // while the radio calls, as it will be at the start
  const dep = chase.dep ?? clock.t - stops[chase.from].t - S.arcade.chase.ago;
  const tram = chasedTram(chase);
  const etas = arrivals(stops, clock.t - dep, tram ? { ...tram, late: chase.late } : null);
  const meetings = chase.platforms.map(({ goal, finder, stop }) => {
    const straight = Math.hypot(goal.x - x, goal.y - y);
    // the last metres are walked, whatever the way round by the streets
    const near = straight < S.arcade.mission.getOutReach;
    return { eta: etas[stop], distance: near ? straight : (finder.join(x, y, h)?.distance ?? straight) };
  });
  const at = stopToMeet(meetings, chase.at, S.arcade.chase);
  const shown = meetings[chase.at];
  const { goal, finder } = chase.platforms[Math.max(0, at)];
  // it has just left without the player, who was waiting for it
  if (at > chase.at && shown && shown.eta < 0) toast(t('mission.chaseMissed', { stop: goal.name }), 'bad');
  chase.wait = at < 0 ? -1 : meetings[at].eta;
  chase.at = at;
  Object.assign(game, { target: goal, finder });
}

/** What to do near the platform, or on board of another tram; '' when the way says it all. @param {Chase} chase @param {Goal} target */
function chaseHint(chase, { line, x, y }) {
  if (aboard()) return aboardChased(chase) ? '' : t('mission.chaseWrong');
  const here = player.drive.center;
  const close = Math.hypot(x - here.x, y - here.y) < TRAM_SHAPE.tram.length / 2;
  if (!close || carDriven || chase.wait < 0) return '';
  return chase.wait ? t('mission.chaseWait', { line, wait: timeLeft(chase.wait) }) : t('mission.chaseBoard');
}

// ---- the van to follow
/**
 * The way of the van through the streets, and the place where it ends.
 * @param {{stop: string, line: string}} start @param {{stop: string, line: string}} end @param {RoadNetwork} network
 * @param {(file: string) => Promise<any>} get reads a data file
 * @returns {Promise<{goal: Goal, finder: RouteFinder, pursuit: Pursuit}>}
 */
async function findTail(start, end, network, get) {
  const [from, to] = await Promise.all(
    [start, end].map(async ({ stop, line: id }) => {
      /** @type {import('../common/types.js').LineData} */
      const line = await get(`lines/${encodeURIComponent(id)}.json`);
      const track = new Track(line.routes[0], line.step);
      return track.pos(track.stops[findStop(track.stops, stop)].s);
    }),
  );
  const sizes = { ...pickSizes, bodyWidth: S.traffic.carWidth };
  const finder = new RouteFinder(network, to, { ...S.arcade.route, ahead: Infinity }, sizes);
  const { traffic: share } = S.arcade.tail;
  // a jam between the two cars would lose the van, whatever the player does
  traffic.p = { ...traffic.p, density: traffic.p.density * share, vehicles: traffic.p.vehicles * share };
  const at = finder.join(from.x, from.y, null);
  if (!at) throw new Error(`no street from ${start.stop} to ${end.stop}`);
  const tail = new Tail(S.arcade.tail);
  /** @type {Goal} */
  const goal = { ...{ kind: 'van', line: '', name: t('mission.roadblocks') }, ...from, size: CAR_OUTLINE };
  const way = finder.wayAhead(at);
  return {
    goal,
    finder: findWay(network, to, end.stop).finder,
    pursuit: { way, van: null, z: 0, tail, siren: 0, faults: 0, caught: false, lost: 'far' },
  };
}

/** The player at the wheel of a police car on the way of the van, which drives off before it. @param {Pursuit} pursuit */
function launchPursuit(pursuit) {
  const { way } = pursuit;
  const { start, spotStep } = S.arcade.tail;
  const van = new Van(S.arcade.van, way, 0, Math.random);
  const drive = new Drive(carParams, CAR_BODY);
  const look = { body: CAR_BODY, colour: 0, bumps: 0, bus: false, police: true };
  let z = 0;
  // the first place on the way where nothing stands
  for (let s = spotStep; s < start; s += spotStep) {
    van.s = s;
    const { x, y, h } = van.place;
    for (const car of traffic.vehicles) if (Math.hypot(car.x - x, car.y - y) < start) car.gone = true;
    traffic.despawnGone();
    drive.placeCentre(x, y, h);
    z = hf.surface(x, y, hf.h(x, y));
    if (
      !drive.blocked(
        carWalls({ drive, z, backing: false, yaw: h, viewZ: z, idle: 0, broken: false, ...look }),
      )
    )
      break;
  }
  takeWheel(drive, z, look);
  van.s += start;
  Object.assign(pursuit, { van, z, tail: new Tail(S.arcade.tail), siren: 0, faults: 0, caught: false });
}

/** One step of the pursuit: the van drives on, and may be lost. @param {MissionGame} game @param {Pursuit} pursuit @param {number} dt */
function stepPursuit({ rules, target }, pursuit, dt) {
  if (!pursuit.van) launchPursuit(pursuit);
  const { van, tail } = pursuit;
  if (!van) return;
  const before = van.place;
  van.update(dt, tail.distance, inTheWayOfVan(before, pursuit.z));
  const { x, y, h } = van.place;
  pursuit.z = hf.surface(x, y, pursuit.z);
  pursuit.siren = Math.max(0, pursuit.siren - dt);
  Object.assign(target, { x, y, h, z: pursuit.z });
  const me = player.drive.center;
  const lost = tail.update(dt, Math.hypot(me.x - x, me.y - y));
  if (!lost && van.left > 0) return;
  pursuit.lost = !lost || tail.range === 'right' ? 'gone' : tail.range;
  rules.fail();
}

/** What the van must overtake or wait for. @param {{x: number, y: number}} van @param {number} z */
function inTheWayOfVan(van, z) {
  const near = (/** @type {{x: number, y: number}} */ one) =>
    Math.hypot(one.x - van.x, one.y - van.y) < TRAM_SHAPE.tram.length + S.arcade.van.lookahead;
  const { carLength } = S.traffic;
  return [
    ...traffic.vehicles.filter((v) => near(v) && traffic.sameLevel(v, z)),
    ...[...fleet.running.values()].map((v) => ({ ...v, length: S.bus.bodyLength })).filter(near),
    ...[...trams.running.values()].map((v) => ({ ...v, length: TRAM_SHAPE.tram.length })).filter(near),
    ...movedCars.cars.map((car) => ({ ...car, v: 0, length: carLength })).filter(near),
  ];
}

/** The van as it is drawn with the cars, null before it drives. @returns {import('./traffic3d.js').DrawnVehicle | null} */
function vanDrawn() {
  const pursuit = missionGame?.pursuit;
  if (!pursuit?.van) return null;
  const { carLength: length, carWidth: width } = S.traffic;
  const { van, z } = pursuit;
  return {
    ...van.place,
    z,
    length,
    width,
    variant: 0,
    id: -3 - S.arcade.keptCars,
    braking: van.braking,
    van: true,
  };
}

/** Whether the van covers (x, y) at the height z. @param {number} x @param {number} y @param {number} z */
function vanAt(x, y, z) {
  const van = vanDrawn();
  if (!van || Math.abs((van.z ?? z) - z) > S.roadside.levelGap) return false;
  return outlineDistance(van, CAR_OUTLINE, x, y) <= 0;
}

/** The siren: it stops the van near the end of its way, and makes it flee before. @param {MissionGame} game @param {Pursuit} pursuit */
function soundSiren({ rules }, pursuit) {
  const { van, tail } = pursuit;
  const { sirenReach, sirenTime } = S.arcade.tail;
  if (!van || !rules.running || pursuit.siren > 0) return;
  pursuit.siren = sirenTime;
  sound().siren(sirenTime);
  if (van.left <= sirenReach && tail.range !== 'far') {
    pursuit.caught = true;
    return;
  }
  pursuit.faults++;
  van.scare();
  toast(t('mission.sirenEarly'), 'bad');
}

/** What the player who follows the van should do now. @param {Pursuit} pursuit */
function pursuitHint({ van, tail }) {
  const seconds = Math.ceil(tail.countdown ?? 0);
  if (tail.countdown !== null) return t(`mission.tail_${tail.range}`, { seconds });
  return van && van.left <= S.arcade.tail.sirenReach && tail.range !== 'far' ? t('mission.sirenNow') : '';
}

/** The bus out of order of the mission, null without one, or once it is driven: a tram is one of the fleet. */
function brokenBus() {
  return missionGame?.vehicle?.kind === 'bus' && !carDriven?.bus ? missionGame.vehicle : null;
}

/** The bus of the mission as it is drawn with the others, standing or driven; null without one. @returns {import('./fleet.js').FleetBus | null} */
function missionBus() {
  const broken = brokenBus();
  if (broken) return strandedBus(broken);
  if (!carDriven?.bus) return null;
  const { drive, z } = carDriven;
  const dwelling = missionGame?.round?.rules.open === true;
  return { ...strandedBus({ ...drive.center, z, h: drive.h }), v: drive.v, braking: drive.braking, dwelling };
}

/** The place to reach on the minimap. */
function missionMarks() {
  if (!missionGame) return [];
  const { visits, target, chase, pursuit, lift } = missionGame;
  if (lift?.climb || (lift && searching(missionGame))) return [];
  if (pursuit) return pursuit.van ? [target] : [];
  const tram = chase && chasedTram(chase);
  // no light in the eyes of the player once on board
  if (chase && aboard()) return [];
  const { x, y } = player.drive.center;
  // nor while it waits at the platform
  const waiting = chase && Math.hypot(target.x - x, target.y - y) < S.arcade.mission.arriveReach;
  if (tram) return waiting ? [tram] : [target, tram];
  return visits.length ? visits.filter((visit) => !visit.done).map(({ goal }) => goal) : [target];
}

/** Whether the bus of the mission covers (x, y) at the height z. @param {number} x @param {number} y @param {number} z */
function brokenBusAt(x, y, z) {
  const bus = brokenBus();
  return Boolean(
    bus && Math.abs(bus.z - z) < S.roadside.levelGap && outlineDistance(bus, bus.size, x, y) <= 0,
  );
}

/** The bus of the mission for the other buses and the trams: they wait behind it. @param {BrokenDown} bus */
function brokenBusPlace({ x, y, z, h }) {
  const standing = { width: S.bus.bodyWidth, z, levelGap: S.roadside.levelGap };
  return { x, y, h, length: S.bus.bodyLength, standing };
}

/** A bus that stands outside the timetable, as those of the fleet are drawn. @param {{x: number, y: number, z: number, h: number}} bus @returns {import('./fleet.js').FleetBus} */
function strandedBus({ x, y, z, h }) {
  const still = { s: 0, v: 0, acceleration: 0, dwelling: false, stop: 0, stood: 0, yielding: null };
  return { ...still, dir: fleetLines.length, dep: -1, braking: false, x, y, z, h };
}

/** Where smoke comes out: the engine at the back of a bus, the roof of a tram, the bonnet of each car broken down. */
function smokePlaces() {
  if (!missionGame) return [];
  const { vehicle, rules } = missionGame;
  const repaired = rules.step > 0;
  const cars = movedCars.cars.filter((car) => car.broken);
  const all = cars.map((car) => ({ x: car.x, y: car.y, h: car.h, z: car.z }));
  if (carDriven?.broken) all.push({ ...carDriven.drive.center, h: carDriven.drive.h, z: carDriven.z });
  const bonnet = S.traffic.carLength / 2 - 0.7;
  const places = all.map((car) => framePoint({ ...car, pitch: 0, roll: 0 }, bonnet, 1, 0));
  if (!vehicle) return places;
  // over the middle of a tram: its faulty box is for the player to find
  const back = vehicle.kind === 'bus' ? 0.6 - S.bus.bodyLength / 2 : 0;
  const roof = vehicle.kind === 'bus' ? S.bus.bodyHeight : S.tramCar.bodyHeight;
  // nothing burns in a bus that only misses its driver
  if (!repaired && !missionGame.round)
    places.push(framePoint({ ...vehicle, pitch: 0, roll: 0 }, back, roof, 0));
  return places;
}

/** One step of the mission: the time, the place reached, the way there. @param {number} dt */
function stepMission(dt) {
  const game = /** @type {MissionGame} */ (missionGame);
  const { rules } = game;
  if (game.lift?.climb) return stepClimb(game, game.lift.climb, dt);
  document.body.classList.toggle('missionHeld', rules.holding);
  const { step, mistakes, job } = rules;
  if (rules.running && game.chase?.dep === null) launchChase(rules, game.chase);
  if (game.chase) followChase(rules, game.chase);
  if (rules.running && game.pursuit) stepPursuit(game, game.pursuit, dt);
  if (rules.update(dt, placeReached(game, dt))) return endMission(game);
  // the round may have run out of time by a stop forgotten
  if (rules.state === 'late') return endMission(game);
  if (job && rules.mistakes > mistakes)
    toast(t(`mission.mistake_${job.kind}`, { seconds: job.p.missPenalty }), 'bad');
  if (rules.step > step) return placeDone(game);
  if (rules.state === 'working' && rules.job) {
    if (!game.atWork) startWork(game);
    game.atWork = true;
    chooseInMission(game, dt);
    game.hud.moveJob(rules.job, clock.t);
    return;
  }
  // the police does not fine itself
  if (rules.running && !game.pursuit) {
    stepPolice(game.police, dt);
    if (game.dishes) carryDishes(game.dishes, dt);
  }
  game.wait -= dt;
  if (game.wait > 0) return;
  game.wait = S.arcade.mission.refresh;
  showWay(game);
}

/** Whether the player is at the place to reach: at the box of a tram, at a stop of the bus it drives, on foot elsewhere. @param {MissionGame} game @param {number} dt */
function placeReached(game, dt) {
  const { search, target, rules, chase, pursuit } = game;
  if (!rules.running) return false;
  if (pursuit) return pursuit.caught;
  if (carDriven?.bus && game.round) return callAtStop(game, game.round, carDriven, dt);
  if (search && searching(game)) return search.found;
  if (chase) return aboardChased(chase);
  // what is packed or mended where the mission starts
  if (rules.job?.kind === 'bag') return true;
  const { x, y } = player.drive.center;
  if (game.visits.length) return !inVehicle() && visitReached(game, x, y);
  return !inVehicle() && outlineDistance(target, target.size, x, y) <= S.arcade.mission.arriveReach;
}

/** Whether the faulty box of the tram is still to be found or mended. @param {MissionGame} game */
function searching({ search, rules }) {
  return search !== null && rules.step === 0;
}

/** Whether the player stands at one of the places left, which becomes the one reached. @param {MissionGame} game @param {number} x @param {number} y */
function visitReached(game, x, y) {
  const here = game.visits.find(
    ({ goal, done }) => !done && Math.hypot(goal.x - x, goal.y - y) <= S.arcade.mission.arriveReach,
  );
  if (here) game.target = here.goal;
  return here !== undefined;
}

/** The place shown among those left: the nearest by the streets, kept until another one is much nearer. @param {MissionGame} game */
function chooseVisit(game) {
  const { x, y } = player.drive.center;
  const h = carDriven ? carDriven.drive.h : null;
  let least = Infinity;
  for (const { goal, finder, done } of game.visits) {
    if (done) continue;
    const distance = finder.join(x, y, h)?.distance ?? Math.hypot(goal.x - x, goal.y - y);
    const cost = goal === game.target ? distance * S.arcade.beacon.keep : distance;
    if (cost >= least) continue;
    least = cost;
    Object.assign(game, { target: goal, finder });
  }
}

/** The way to the place on the ground, the distance left, and the police around. @param {MissionGame} game */
function showWay(game) {
  if (game.pursuit) {
    const { van, way } = game.pursuit;
    game.left = van ? Math.max(0, van.left - S.arcade.tail.sirenReach) : 0;
    if (!van) return game.strip.hide();
    const { x, y } = player.drive.center;
    const trail = van.trail(way, x, y, S.arcade.route.ahead);
    return game.strip.show(trail, player.busZ, (px, py, zRef) => hf.surface(px, py, zRef));
  }
  if (game.visits.length) chooseVisit(game);
  if (game.chase) choosePlatform(game, game.chase);
  const { target, finder, strip, round } = game;
  const { x, y } = player.drive.center;
  /** @type {import('./routeFinder.js').WayAhead | null} */
  let way = null;
  if (carDriven?.bus && round) {
    way = wayAlong(round.track, round.s, target.along ?? round.s, S.arcade.route);
    game.left = Math.max(0, (target.along ?? 0) - round.s);
  } else {
    const from = finder.join(x, y, carDriven ? carDriven.drive.h : null);
    way = from && finder.wayAhead(from);
    const straight = Math.hypot(target.x - x, target.y - y);
    // along a platform, the way round by the streets says nothing
    const onFoot = target.kind === 'platform' && straight < S.arcade.mission.getOutReach;
    game.left = onFoot ? straight : (from?.distance ?? straight);
  }
  if (way) strip.show(way, player.busZ, (px, py, zRef) => hf.surface(px, py, zRef));
  else strip.hide();
  const ahead = way?.x.length ? { x: way.x[way.x.length - 1], y: way.y[way.y.length - 1] } : target;
  patrol(traffic.vehicles, { x, y }, ahead, S.arcade.police);
}

/** The place is done: the mission is won, or the next one is shown. @param {MissionGame} game */
function placeDone(game) {
  const { rules, round, visits, pursuit, lift } = game;
  const { job } = rules;
  if (pursuit && job?.kind === 'roadblocks') rules.grade = pursuit.tail.stars(pursuit.faults + job.escapes);
  game.atWork = false;
  game.wait = 0;
  document.body.classList.toggle('missionHeld', rules.holding);
  if (visits.length) visitDone(game);
  if (rules.state === 'won') return lift ? startClimb(game, lift) : endMission(game);
  if (lift) return goToLift(game, lift);
  if (!round) return;
  if (!carDriven) takeBus(game, round);
  game.target = round.goals[round.rules.at];
}

// ---- the cable car
/** The tram sets off, and the cable car is next. @param {MissionGame} game @param {Lift} lift */
function goToLift(game, { goal, finder }) {
  for (const tram of trams.stranded) trams.setOff(tram, S.arcade.boxes.leaveReach);
  game.boxes?.hide();
  Object.assign(game, { target: goal, finder });
  game.hud.showBadge(LIFT_BADGE);
  toast(t('mission.liftNext'), 'good');
}

/** The cabin leaves with the player and the marmot. @param {MissionGame} game @param {Lift} lift */
function startClimb(game, lift) {
  lift.climb = new Climb(S.arcade.climb);
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  world.landmarks?.update(clock.t, 0);
  walk.h = world.landmarks?.rearCabin().h ?? walk.h;
  viewYaw = 0;
  player.lookPitch = S.arcade.climb.pitch;
  document.body.classList.add('missionHeld');
  game.strip.hide();
  stepClimb(game, lift.climb, 0);
  showMission(game);
}

/** The cabin goes up; the streets under it are drawn around the player. @param {MissionGame} game @param {Climb} climb @param {number} dt */
function stepClimb(game, climb, dt) {
  climb.update(dt);
  const at = world.landmarks?.rearCabin();
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  if (at) walk.place(at.x, at.y, walk.h, hf.h(at.x, at.y));
  if (climb.done) endMission(game);
}

/** The ride in the cable car, null when the player is not in it. */
function climbing() {
  return missionGame?.lift?.climb ?? null;
}

/** The eyes of the player in the cabin. */
function cabinEyes() {
  const at = world.landmarks?.rearCabin();
  return at && { ...at, z: at.z + S.arcade.climb.eyeAbove };
}

// ---- the dishes to deliver
/** The bag is packed, or a dish is handed over at the place reached. @param {MissionGame} game */
function visitDone({ rules, visits, target, dishes }) {
  if (!dishes) return;
  // the first job packed them, where the mission starts
  if (rules.step === 1) return toast(t('mission.bagReady'), 'info');
  const visit = visits.find(({ goal }) => goal === target);
  if (visit) visit.done = true;
  const whole = dishes.deliver();
  rules.grade = Math.max(1, dishes.served);
  toast(
    t(whole ? 'mission.servedWhole' : 'mission.servedSpilled', { stop: target.name }),
    whole ? 'good' : 'bad',
  );
}

/** The dishes feel how the car is driven. @param {Dishes} dishes @param {number} dt */
function carryDishes(dishes, dt) {
  const drive = carDriven?.drive;
  const ride = drive && { v: drive.v, turn: (drive.v * Math.tan(drive.delta)) / drive.bus.wheelbase };
  if (dishes.ride(dt, ride ?? null)) toast(t('mission.spilled'), 'bad');
}

// ---- the bus driven to its terminus
/**
 * The end of the service of a bus, from the stop where it waits.
 * @param {Track} track @param {number} from index of that stop @param {BrokenDown} vehicle @returns {Round}
 */
function roundFrom(track, from, vehicle) {
  const size = { carLength: 0, carWidth: 0 };
  const goals = track.stops.slice(from + 1).map(({ name, s }) => {
    const { x, y, h } = track.pos(s);
    const place = { x, y, h, z: hf.surface(x, y, hf.h(x, y)) };
    return { kind: /** @type {const} */ ('stop'), line: vehicle.line, name, along: s, size, ...place };
  });
  return startRound({ track, goals, from: track.stops[from].s });
}

/** A round before its first stop. @param {Pick<Round, 'track' | 'goals' | 'from'>} round @returns {Round} */
function startRound({ track, goals, from }) {
  const stops = goals.map(({ name, along = 0 }) => ({ name, s: along }));
  return { track, goals, from, s: from, aside: 0, rules: new BusRound(S.arcade.round, stops) };
}

/** The player takes the wheel of the bus it got ready, with more time to finish the service. @param {MissionGame} game @param {Round} round */
function takeBus({ vehicle, rules }, round) {
  if (!vehicle) return;
  const drive = new Drive(weatherDrive(S.drive, weather, S.weather), S.bus);
  drive.placeCentre(vehicle.x, vehicle.y, vehicle.h);
  takeWheel(drive, vehicle.z, { body: S.bus, colour: 0, bumps: 0, bus: true });
  const { driverlessRound } = S.arcade.times;
  rules.left += driverlessRound;
  round.s = busPlace(round, drive).s;
  toast(t('mission.roundStart', { minutes: Math.round(driverlessRound / 60) }), 'info');
}

/** The front door of the bus along its route. @param {Round} round @param {Drive} drive @returns {import('./busRound.js').BusPlace} */
function busPlace({ track, s }, drive) {
  const { bodyLength, rearOverhang, frontDoorSetback } = S.bus;
  const door = drive.point(bodyLength - rearOverhang - frontDoorSetback);
  const window = S.fleet.searchWindow;
  const near = projectOnTrack(track, door.x, door.y, s, window);
  // put back on its route, or back from another street: looked for along all of it
  const at = near.d > window / 2 ? projectOnTrack(track, door.x, door.y, 0, 0) : near;
  return { s: at.s, aside: at.d, v: drive.v };
}

/** One step of the bus between two stops: whether the one ahead is over, served or forgotten. @param {MissionGame} game @param {Round} round @param {PlayerCar} bus @param {number} dt */
function callAtStop({ rules, target }, round, bus, dt) {
  const place = busPlace(round, bus.drive);
  Object.assign(round, place);
  const over = round.rules.update(dt, place);
  if (over === 'served') sound().doors('close');
  if (over !== 'missed') return over === 'served';
  const seconds = S.arcade.round.missPenalty;
  toast(t('mission.roundMissed', { stop: target.name, seconds }), 'bad');
  rules.spoiled = true;
  return !rules.spend(seconds);
}

/** Whether the bus of the mission stands at its stop, its doors shut. */
function doorsReady() {
  const round = missionGame?.round;
  if (!carDriven?.bus || !round || round.rules.open) return false;
  return round.rules.atStop({ s: round.s, aside: round.aside, v: carDriven.drive.v });
}

/** The action key at the wheel of the bus: its doors open at the stop. */
function openBusDoors() {
  const round = missionGame?.round;
  if (!carDriven?.bus || !round || round.rules.open) return;
  const before = round.rules.aboard;
  if (!round.rules.openDoors({ s: round.s, aside: round.aside, v: carDriven.drive.v }))
    return toast(t('mission.roundNotHere'));
  sound().doors('open');
  toast(t('mission.roundServed', { count: before - round.rules.aboard }), 'info');
}

/** The police watches the car of the player at the red lights. @param {Police} police @param {number} dt */
function stepPolice(police, dt) {
  if (!carDriven) {
    player.redLights.last = null;
    return police.rest();
  }
  const { drive, z } = carDriven;
  const nose = drive.point(carDriven.body.bodyLength - carDriven.body.rearOverhang);
  const ranRed = player.redLights.step(nose.x, nose.y, drive.h, drive.v) >= 0;
  // the car is told something else to do (stop at the bus, leave the wreck): no warning, so no fine either
  const busy = missionHint() !== '';
  // not from a bridge over the street
  const around = traffic.vehicles.filter((v) => traffic.sameLevel(v, z));
  if (police.update(dt, busy ? Infinity : policeDistance(around, drive.center), ranRed))
    toast(t('mission.fined'), 'bad');
}

/** The panel of the mission, refreshed with the rest of the HUD. @param {MissionGame} game */
function showMission({
  id,
  rules,
  police,
  hud,
  left,
  atWork,
  target,
  round,
  visits,
  dishes,
  chase,
  pursuit,
  lift,
}) {
  departuresBoard?.hide();
  if (pursuit) hud.showDistance(pursuit.tail.distance, pursuit.tail.range !== 'right');
  else hud.showTime(rules.left, rules.hurried);
  const { line } = target;
  hud.showTitle(
    carDriven?.bus && round
      ? t('mission.roundTitle', { line, passengers: round.rules.aboard })
      : chase
        ? chaseTitle(chase, line)
        : lift && rules.step
          ? t(lift.climb ? 'mission.climbTitle' : 'mission.liftDown')
          : t(`mission.down_${id}`, { line, count: visits.filter((visit) => !visit.done).length }),
  );
  if (atWork && rules.job) hud.showWork(rules.job);
  else if (lift?.climb) hud.showPlace(t('mission.climbPlace'), '');
  else hud.showPlace(target.name, left ? roadDistance(left) : '');
  hud.showGauge(
    dishes && carDriven
      ? { name: t('mission.dishes', { whole: dishes.whole }), share: dishes.whole ? dishes.calm : 0 }
      : pursuit?.van
        ? { name: t('mission.tailGauge'), share: pursuit.tail.ease }
        : null,
  );
  hud.showCar(carDriven && !carDriven.bus ? rules.health(carDriven) : null);
  if (rules.running && carDriven && police.held > 0)
    hud.showHint(t('mission.held', { seconds: Math.ceil(police.held) }), 'fine');
  else if (rules.running && police.near) hud.showHint(t('mission.policeNear'), 'police');
  else hud.showHint(rules.running ? missionHint() : '');
  hud.showPanel(rules, padInUse());
}

/** When the tram to catch gets to the platform. @param {Chase} chase @param {string} line */
function chaseTitle({ wait }, line) {
  if (aboard()) return t('mission.chaseAboard', { line });
  if (wait < 0) return t('mission.chaseGone', { line });
  return wait ? t('mission.down_doudou', { line, wait: timeLeft(wait) }) : t('mission.chaseHere', { line });
}

/** What the player should do now, '' when the way on the ground says it all. */
function missionHint() {
  const M = S.arcade.mission;
  const game = /** @type {MissionGame} */ (missionGame);
  const { target, search, round, chase, pursuit } = game;
  if (carDriven?.bus) return round ? roundHint(round, target) : '';
  if (pursuit) return pursuitHint(pursuit);
  const waiting = chase && chaseHint(chase, target);
  if (waiting) return waiting;
  const { x, y } = player.drive.center;
  const left = outlineDistance(target, target.size, x, y);
  if (carDriven) {
    if (carDriven.broken) return t('mission.leaveBroken');
    return left < M.getOutReach ? t(`mission.getOut_${target.kind}`) : '';
  }
  if (inVehicle()) return '';
  const look = walkerViewHeading();
  /** @param {string} key @param {{x: number, y: number}} to @param {number} distance */
  const towards = (key, to, distance) =>
    t(key, { stop: target.name, distance: Math.round(distance), arrow: arrowTo(to.x - x, to.y - y, look) });
  if (search && searching(game) && left < M.getOutReach) return t('mission.findBox');
  if (left < M.getOutReach) return towards(`mission.near_${target.kind}`, target, left);
  const car = parkedAround.nearest(x, y, M.hintReach);
  return car && !carInReach() ? towards('mission.freeCar', car.car, car.distance) : '';
}

/** What to do at the wheel of the bus. @param {Round} round @param {Goal} target */
function roundHint({ s, rules }, target) {
  if (rules.open) return '';
  if (doorsReady()) return t('mission.roundStop');
  const distance = Math.round((target.along ?? s) - s);
  return distance < S.arcade.round.hintReach
    ? t('mission.roundAhead', { stop: target.name, distance: Math.max(0, distance) })
    : '';
}

/** The way the camera of the pedestrian looks (rad). */
function walkerViewHeading() {
  return /** @type {import('./walk.js').Walk} */ (player.walk).h + viewYaw;
}

/** A mission about to start: its time, and a job for each place to reach. @param {MissionGame['id']} id @param {Round | null} round */
function newMission(id, round) {
  const { nap, hiccup, driverless, ravioles, doudou, chauffard, marmotte } = S.arcade.times;
  const time = { nap, hiccup, driverless, ravioles, doudou, chauffard, marmotte }[id];
  return new Mission({ ...S.arcade.mission, time }, missionJobs(id, round));
}

/** @param {MissionGame['id']} id @param {Round | null} round @returns {(import('./mission.js').Job | null)[]} */
function missionJobs(id, round) {
  if (id === 'nap') return [new Repair(S.arcade.repair, Math.random)];
  if (id === 'hiccup') return [new Circuit(S.arcade.circuit, Math.random)];
  if (id === 'marmotte')
    return [new Circuit(S.arcade.circuit, Math.random), new Winch(S.arcade.winch, Math.random)];
  if (id === 'chauffard') return [new Roadblocks(S.arcade.roadblocks, Math.random)];
  if (id === 'doudou') return [new Carriage(S.arcade.carriage, Math.random)];
  if (id === 'ravioles')
    return [new Bag(S.arcade.bag, Math.random), ...(missionPlan?.visits ?? []).map(() => null)];
  return [new AirTanks(S.arcade.tanks, Math.random), ...(round?.goals ?? []).map(() => null)];
}

/** The direction keys, or the left stick, go from piece to piece of a board. @param {MissionGame} game @param {number} dt */
function chooseInMission({ rules: { job }, cursor }, dt) {
  if (!isBoard(job)) return;
  const step = cursor.step(combineInput(player.keys, padPieces), dt);
  if (step) job.move(step.column, step.row);
}

/** A piece of a board is clicked or tapped: the action works on it at once. @param {number} column @param {number} row */
function pickPiece(column, row) {
  const job = missionGame?.rules.job;
  if (!isBoard(job) || missionGame?.rules.state !== 'working' || paused) return;
  // a box of the bag comes under the finger first
  if ('pick' in job) {
    if (!job.pick(column, row)) return;
  } else job.choose(column, row);
  actInMission();
}

/** Whether the player works at a board, whose pieces are chosen. */
function atBoard() {
  return missionGame?.rules.state === 'working' && isBoard(missionGame.rules.job);
}

/** The box the player can open now, null for none. */
function boxInReach() {
  if (!missionGame?.search || !searching(missionGame) || !missionGame.rules.running || inVehicle())
    return null;
  const { x, y } = player.drive.center;
  return missionGame.search.inReach(x, y);
}

/** The action key at a box of the tram: false when there is none in reach. */
function openBox() {
  const box = boxInReach();
  const game = missionGame;
  if (box === null || !game?.search) return false;
  if (game.search.open(box)) sound().bell();
  else {
    const seconds = S.arcade.boxes.missPenalty;
    toast(t('mission.wrongBox', { seconds }), 'bad');
    if (game.rules.spend(seconds)) endMission(game);
  }
  return true;
}

/** What the action key does while the player stands still in a mission, null when it moves. */
function missionAction() {
  if (climbing()) return 'skipClimb';
  if (!missionGame?.rules.holding) return null;
  const { state, job } = missionGame.rules;
  return state === 'called' || !job ? 'answer' : /** @type {const} */ (`act_${job.kind}`);
}

/** The action key, or the button of the panel: the call is heard, or the work goes on. */
function actInMission() {
  const game = missionGame;
  if (!game || paused) return;
  const climb = climbing();
  if (climb) return climb.time < S.arcade.mission.endPause ? undefined : endMission(game);
  const { rules } = game;
  const { step, job } = rules;
  if (rules.state === 'called') rules.answer();
  else if (rules.state === 'working' && job) {
    const act = rules.act();
    if (act === 'miss' && job.kind === 'carriage') rules.spoiled = true;
    if (act === 'miss') toast(t(`mission.miss_${job.kind}`, { seconds: job.p.missPenalty }), 'bad');
    else if (act === 'nothing') toast(t(`mission.nothing_${job.kind}`));
    else if (job.kind === 'cables') sound().bell();
    if (!rules.left) return endMission(game);
    if (rules.step > step) return placeDone(game);
  }
  showMission(game);
}

/** The player gets to work: it stands still, turned to what it mends: the engine at the back, or the box. @param {MissionGame} game */
function startWork(game) {
  const { strip } = game;
  strip.hide();
  if (atBoard()) mouseLook.release();
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  // nothing to turn to at the cable car
  const [vehicle, search] = game.lift && !searching(game) ? [null, null] : [game.vehicle, game.search];
  const engine =
    search?.places[search.faulty] ??
    (vehicle && framePoint({ ...vehicle, pitch: 0, roll: 0 }, -vehicle.size.carLength / 2, 0, 0));
  viewYaw = 0;
  if (!engine) return;
  walk.place(walk.x, walk.y, Math.atan2(engine.y - walk.y, engine.x - walk.x), walk.z);
  walkerMotion.reset(walk.h);
}

/** The vehicle is repaired, or its passengers have left: the result, then another try or the menu. @param {MissionGame} game */
function endMission(game) {
  const { rules, vehicle, strip, id } = game;
  strip.hide();
  showMission(game);
  $('pauseTitle').textContent = t(`mission.${rules.stars ? 'won' : 'over'}_${id}`, {
    line: vehicle?.line ?? '',
  });
  if (rules.stars) showMissionReport(game);
  else {
    $('nextService').textContent = lateDetail(game);
    $('nextService').hidden = false;
  }
  offerMissions(rules.stars ? missionAfter(id) : null);
  $('resume').hidden = true;
  gameOver = true;
  setPause(true);
  $($('nextMission').hidden ? 'nextGo' : 'nextMission').focus();
}

/** What to play now: the mission that follows one that is won, or the same again. @param {import('../common/missions.js').MissionPlan | null} next */
function offerMissions(next) {
  const shown = performance.now();
  // the last quick presses of the work do not choose for the player
  const settled = (/** @type {() => void} */ choose) => () => {
    if (performance.now() - shown >= S.arcade.mission.endPause * 1000) choose();
  };
  const replay = settled(restartMission);
  const goOn = next && settled(() => playMission(next));
  const again = $('nextGo');
  again.textContent = t(goOn && padInUse() ? 'mission.againPad' : 'mission.again');
  again.hidden = false;
  again.onclick = replay;
  $('nextMission').textContent = t(padInUse() ? 'mission.nextPad' : 'mission.next');
  $('nextMission').hidden = goOn === null;
  $('nextMission').onclick = goOn;
  terminusScreen = goOn ? { accept: goOn, again: replay } : { accept: replay };
}

/** A file of the city. @param {string} file */
async function readData(file) {
  // revalidated at each load, like game.json: data cached before a deploy may lack what the code expects
  const answer = await fetch('data/grenoble/' + file, { cache: 'no-cache' });
  if (!answer.ok) throw new Error(file);
  return answer.json();
}

/** Another mission, on the same day and in the same weather unless it asks for its own. @param {import('../common/missions.js').MissionPlan} next */
async function playMission(next) {
  const last = {
    date: gameDate,
    time: takenAt === null ? ARCADE_MOMENTS[0].time : timeText(takenAt, true),
    weather: P.weather,
  };
  $('nextMission').textContent = t('mission.nextLoading');
  try {
    const line = await readData(`lines/${encodeURIComponent(next.start.line)}.json`);
    const query = missionQuery(next, line, last, S.seasons.keys);
    const kept = storage();
    kept?.setItem(MENU_KEY, menuOnMission(kept.getItem(MENU_KEY), next.id));
    location.href = query ? 'hd2d.html?' + query : 'index.html';
  } catch (error) {
    console.error(error);
    // offline, or a browser that keeps nothing: the button can be pressed again
    $('nextMission').textContent = t('mission.next');
    toast(t('mission.nextFailed'), 'bad');
  }
}

/** How close the player was when the time ran out. @param {MissionGame} game */
function lateDetail({ rules: { job }, target, atWork, left, search, pursuit }) {
  if (pursuit)
    return t(`mission.lost_${pursuit.lost}`, { from: S.arcade.tail.nearest, to: S.arcade.tail.farthest });
  if (atWork && job)
    return t(
      `mission.late_${job.kind}`,
      job.kind === 'cables' ? { done: job.plugged, of: job.p.cables } : undefined,
    );
  const { x, y } = player.drive.center;
  if (search && !search.found && outlineDistance(target, target.size, x, y) < S.arcade.mission.arriveReach)
    return t('mission.lateBox');
  const distance = roadDistance(left);
  return target.kind === 'stop' || target.kind === 'visit'
    ? t(`mission.late_${target.kind}`, { stop: target.name, distance })
    : t(`mission.lateDetail_${target.kind}`, { distance });
}

/** The stars of a mission won, what they come from, and the record, kept in the browser. @param {MissionGame} game */
function showMissionReport({ rules, police, id, round, dishes, pursuit, lift }) {
  const left = pursuit ? pursuit.tail.share : rules.left;
  const kept = keepMissionRecord(readMissionRecords(storage()), id, { left, stars: rules.stars });
  const allowed = recordAllowed({ debug: debugUsed, autopilot: false, jumped: player.jumped });
  if (allowed) saveMissionRecords(storage(), kept.records);
  const time = resultText(left, pursuit !== null);
  const before = kept.previous && resultText(kept.previous.left, pursuit !== null);
  /** @type {[string, string][]} */
  const rows = [
    [t(pursuit ? 'mission.resultShare' : 'mission.resultTime'), time],
    [t('mission.resultBumps'), String(rules.bumps)],
    dishes
      ? [
          t('mission.resultDishes'),
          t('mission.resultOf', { count: dishes.served, of: missionPlan?.visits?.length ?? 0 }),
        ]
      : id === 'doudou'
        ? [t('mission.resultChild'), t(`mission.child_${rules.stars}`)]
        : pursuit
          ? [t('mission.resultVan'), t(`mission.van_${rules.stars}`)]
          : lift
            ? [t('mission.resultMarmot'), t(`mission.marmot_${rules.stars}`)]
            : [t('mission.resultPassengers'), t(`mission.passengers_${rules.stars}`)],
  ];
  if (police.fines) rows.splice(2, 0, [t('mission.resultFines'), String(police.fines)]);
  if (rules.broken) rows.splice(2, 0, [t('mission.resultCars'), String(rules.broken)]);
  if (round?.rules.missed) rows.splice(2, 0, [t('mission.resultMissed'), String(round.rules.missed)]);
  const beaten = allowed && kept.beaten;
  if (allowed)
    rows.push([t('mission.resultRecord'), !before ? time : beaten ? `${before} → ${time}` : before]);
  $('reportLines').replaceChildren(
    ...rows.map((cells) => {
      const row = document.createElement('tr');
      for (const text of cells) row.insertCell().textContent = text;
      return row;
    }),
  );
  if (beaten) $('reportLines').lastElementChild?.classList.add('won');
  $('reportStars').textContent = starText(rules.stars);
  $('reportStars').className = 'big';
  $('reportRecord').textContent = allowed ? '' : t('game.reportNoRecord');
  const clue = t(`mission.clue_${id}`);
  const opened = allowed && !kept.previous && missionAfter(id);
  const next = opened && t('mission.opens', { title: t(`menu.mission_${opened.id}`) });
  $('missionClue').textContent = next ? `${clue} ${next}` : clue;
  $('missionClue').hidden = false;
  $('report').hidden = false;
}

/** The mission again from its start, without loading the city again. */
function restartMission() {
  const game = missionGame;
  if (!game || !walker) return;
  withPlayer(players.indexOf(walker), () => {
    if (aboard()) leaveVehicle();
    ride.reset();
    movedCars.cars.length = 0;
    for (const key of parkedAround.putBack()) world.redrawParkedCars(key);
    evicted.people.length = 0;
    if (carDriven) {
      carDriven = null;
      changeSeat('walk');
    }
    startWalk(player);
    viewYaw = 0;
    player.lookPitch = restPitch(eyeView(), S.walk.camera);
  });
  // the call was heard at the first try
  game.rules = newMission(game.id, game.round);
  if (game.vehicle) game.target = { ...game.vehicle, name: game.stop };
  for (const visit of game.visits) visit.done = false;
  if (game.dishes) game.dishes = new Dishes(S.arcade.dishes, game.visits.length);
  if (game.chase) game.chase.dep = null;
  if (game.pursuit) game.pursuit.van = null;
  if (game.round) game.round = startRound(game.round);
  if (game.lift) putBackTram(game, game.lift);
  if (game.search) game.search = new FaultyBox(game.search.places, S.arcade.boxes, Math.random);
  game.police = new Police(S.arcade.police);
  game.rules.answer();
  game.wait = 0;
  game.atWork = false;
  terminusScreen = null;
  gameOver = false;
  $('pauseTitle').textContent = t('game.pause');
  $('nextService').hidden = $('nextGo').hidden = $('nextMission').hidden = $('report').hidden = true;
  $('resume').hidden = false;
  world.tiles.update(viewers(), Infinity);
  setPause(false);
}

/** The tram of a mission with a cable car is broken down again. @param {MissionGame} game @param {Lift} lift */
function putBackTram(game, lift) {
  lift.climb = null;
  lift.room.hide();
  game.finder = lift.before;
  trams.clearStranded();
  const broken = missionPlan?.broken;
  if (!broken) return;
  strandTram(broken);
  const look = lineLooks.get(broken.line);
  if (look) game.hud.showBadge({ line: broken.line, colour: look.color, text: look.text });
}

// ------------------------------------------------------------------ riding as a passenger (#205, ride.js)
/** Whether the pedestrian rides a vehicle. */
function aboard() {
  return ride.phase === 'onBoard' || ride.phase === 'stopRequested';
}

/** Whether the pedestrian is in a vehicle or stepping into it: it does not walk, nothing pushes it. */
function inVehicle() {
  return aboard() || atWheel() || ride.phase === 'boarding';
}

/**
 * The vehicle the pedestrian waits for or rides, with its fleet, its direction and its line; null when
 * there is none or its service is over.
 */
function rideVehicle() {
  const ref = ride.service;
  if (!ref) return null;
  const owner = rideFleets[ref.fleet];
  const vehicle = owner.fleet.running.get(ref.key);
  if (!vehicle) return null;
  const line = owner.kind === 'tram' ? tramDirections[vehicle.dir].line : fleetLines[vehicle.dir];
  const route = owner.kind === 'tram' ? tramDirections[vehicle.dir].route : fleetRoutes[vehicle.dir];
  return { owner, vehicle, direction: owner.directions[vehicle.dir], line, route };
}

/** @param {import('./ride.js').RideDirection} direction */
function terminusOf(direction) {
  const stops = direction.track.stops;
  return direction.track.headsign || stops[stops.length - 1].name;
}

/**
 * One step of the ride, once the vehicles have moved: the vehicle at a stop waits for the pedestrian at its
 * door, the action boards it, the passenger goes with it and gets off at the stop asked for.
 * @param {number} dt
 */
function rideStep(dt) {
  if (atWheel()) return;
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  const events = ride.update(clock.t, { pos: walk, ...rideAsked }, rideFleets, alightFree(walk));
  rideAsked.action = rideAsked.request = rideAsked.out = false;
  for (const event of events) rideEvent(event, walk);
  if (aboard()) rideAlong(walk, dt);
}

/**
 * What a step of the ride brings: into the door, on board, the bell, off the vehicle.
 * @param {import('./ride.js').RideEvent} event @param {import('./walk.js').Walk} walk
 */
function rideEvent(event, walk) {
  if (event === 'board' && ride.door) walk.place(ride.door.x, ride.door.y, walk.h, walk.z);
  else if (event === 'aboard') boardVehicle();
  else if (event === 'bell') sound().bell();
  else if ((event === 'alight' || event === 'terminus') && ride.at) {
    const last = ride.last ? rideFleets[/** @type {{fleet: number}} */ (ride.service).fleet] : null;
    const stop =
      last && ride.last ? stopAt(last.directions[ride.last.dir], ride.last.s, S.ride.stopTolerance) : -1;
    const name = last && ride.last && stop >= 0 ? last.directions[ride.last.dir].track.stops[stop].name : '';
    const at = ride.at;
    walk.place(at.x, at.y, at.h, hf.surface(at.x, at.y, walk.z));
    player.busZ = walk.z;
    leaveVehicle();
    walkerMotion.reset(walk.h);
    if (event === 'terminus') {
      toast(t('ride.terminus'), 'info');
      sound().say(t('speech.terminus'));
    } else if (name) toast(t('ride.gotOff', { stop: name }), 'info');
  }
}

/** On board: the route strip of the vehicle, its line on the badge, the view behind it. */
function boardVehicle() {
  const at = rideVehicle();
  if (!at) return;
  const leg = rideLeg(at.direction, at.vehicle.s, S.ride.stopTolerance);
  // boarded at a stop: the next one is announced halfway to it, as on board
  rideAnnounced = leg ? leg.next - 1 : Infinity;
  viewYaw = 0;
  enterVehicle(at);
  player.lookPitch = restPitch(insideRide, S.walk.camera);
  const track = at.direction.track;
  player.stopMarks = track.stops.map((stop) => {
    const mark = document.createElement('div');
    mark.className = 'st';
    mark.title = stop.name;
    mark.style.left = (stop.s / track.length) * 100 + '%';
    return mark;
  });
  player.hud.trStops.replaceChildren(...player.stopMarks);
  showBadge(at.line);
  toast(t('ride.aboard', { line: at.line, terminus: terminusOf(at.direction) }), 'info');
}

/**
 * Into the vehicle, among the passengers of that service: as many as when a player drives it.
 * @param {NonNullable<ReturnType<typeof rideVehicle>>} at
 */
function enterVehicle({ owner, vehicle, direction, line, route }) {
  const tram = owner.kind === 'tram';
  const stops = direction.track.stops;
  const dayType = dayTypeOn(player.line.calendar, timetableDay);
  const demand = stops.map((stop) => demandFactor(S.demand, dayType, vehicle.dep + stop.t));
  const seed = serviceSeed(hm(vehicle.dep), route);
  const stop = Math.max(0, stopAt(direction, vehicle.s, S.ride.stopTolerance));
  rideInside ??= new RideInside(S, scene, TRAM_SHAPE, (x, y, zRef) => hf.surface(x, y, zRef), world.wireAt);
  rideInside.enter({
    kind: owner.kind,
    line: { id: line, color: lineLooks.get(line)?.color ?? S.tramCar.bodyColor },
    vehicle,
    z: tram ? vehicle.z : fleetBusHeight(vehicle),
    track: direction.track,
    service: drawService(stops.length, seed, S.gameplay, S.passengers, tram, demand),
    seed,
    stop,
    side: direction.sides?.[stop] ?? 1,
    door: ride.door ?? vehicle,
  });
}

/** Off the vehicle: the pedestrian's own line on the badge again, and its own view. */
function leaveVehicle() {
  rideInside?.leave();
  viewYaw = 0;
  player.lookPitch = restPitch(eyeLevel, S.walk.camera);
  player.hud.trStops.replaceChildren();
  player.stopMarks = [];
  showBadge(player.line.id);
}

/** @param {string} line */
function showBadge(line) {
  const badge = player.hud.badge;
  showLineNumber(badge, line);
  const look = lineLooks.get(line);
  badge.style.background = look?.color ?? '';
  badge.style.color = look?.text ?? '';
}

/**
 * The passenger goes with the vehicle: the walker keeps its place on board, carried along (for the tiles, the
 * minimap and the doors to get off by), and hears the next stop announced halfway to it.
 * @param {import('./walk.js').Walk} walk @param {number} dt
 */
function rideAlong(walk, dt) {
  const at = rideVehicle();
  // the service is over: the next step of the ride puts the passenger off where it was last seen
  if (!at) return;
  const { vehicle, direction } = at;
  const stopped = vehicle.dwelling ? stopAt(direction, vehicle.s, S.ride.stopTolerance) : -1;
  rideInside?.follow(vehicle, direction.track);
  rideInside?.passengers(dt, stopped, direction.sides?.[stopped] ?? 1);
  const place = rideInside?.worldPlace() ?? vehicle;
  walk.place(place.x, place.y, place.h, place.z);
  player.busZ = place.z;
  const leg = rideLeg(direction, vehicle.s, S.ride.stopTolerance);
  if (!leg) return;
  const due = announceDue({
    index: leg.next,
    announced: rideAnnounced,
    from: leg.from,
    to: leg.to,
    front: vehicle.s,
    share: S.announcements.share,
  });
  if (!due) return;
  rideAnnounced = leg.next;
  const stop = direction.track.stops[leg.next];
  const line = announcesDirection(leg.next, S.announcements.directionEvery)
    ? t('speech.direction', { line: at.line, terminus: terminusOf(direction) }) + ' '
    : '';
  toast(t('toast.nextStop', { stop: stop.name }), 'info');
  sound().say(line + t('speech.nextStop', { stop: stop.name }));
}

/**
 * Where a passenger may get off: clear of the buildings, the water and the vehicles, and never on a tram
 * track.
 * @param {import('./walk.js').Walk} walk @returns {(x: number, y: number) => boolean}
 */
function alightFree(walk) {
  const r = S.walk.radius;
  return (x, y) => {
    const z = hf.surface(x, y, walk.z);
    return (
      !world.index.hitWithin(x, y, r) &&
      !hf.waterBlocks(x, y, z) &&
      !vehicleAround(x, y, z, r) &&
      !onRails(x, y)
    );
  };
}

/** Whether (x, y) lies on a tram track, `ride.railClearance` from its axis. @param {number} x @param {number} y */
function onRails(x, y) {
  for (const { track } of tramDirections) {
    // the track is a point every step: half a step more covers its axis between two points
    const near = S.ride.railClearance + track.step / 2;
    for (let i = 0; i < track.n; i++)
      if (
        Math.abs(track.x[i] - x) < near &&
        Math.abs(track.y[i] - y) < near &&
        Math.hypot(track.x[i] - x, track.y[i] - y) < near
      )
        return true;
  }
  return false;
}

/** What the pedestrian sees of its ride: what it can do now, the panel and route strip of its vehicle. */
function passengerHud() {
  const at = rideVehicle();
  const riding = aboard() && at !== null;
  player.frame.classList.toggle('riding', riding);
  showRideAction(at);
  if (riding && at) passengerSae(at);
  if (carDriven) carHud(carDriven);
}

/**
 * The action at hand, as a prompt with its key, or as the touch buttons: board the vehicle waiting at the
 * door, get off a tram at a platform, request the stop on board a bus (a tram has no stop request), take
 * a parked car or get out of it in the arcade mode.
 * @param {ReturnType<typeof rideVehicle>} at
 */
function showRideAction(at) {
  const onTram = at?.owner.kind === 'tram';
  const atPlatform =
    at !== null &&
    onTram &&
    at.vehicle.dwelling &&
    stopAt(at.direction, at.vehicle.s, S.ride.stopTolerance) >= 0;
  const inMission = missionAction();
  const what = inMission
    ? inMission
    : ride.phase === 'waiting'
      ? 'board'
      : aboard() && atPlatform
        ? 'alight'
        : ride.phase === 'onBoard' && !onTram
          ? 'request'
          : boxInReach() !== null
            ? 'openBox'
            : carAction();
  const pad = padInUse();
  const prompt = player.hud.prompt;
  // the panels of a mission have their own button
  prompt.hidden = what === null || (inMission !== null && !climbing());
  if (what) prompt.textContent = t(`ride.${what}${pad ? 'Pad' : ''}`);
  if (!touch) return;
  const action = /** @type {HTMLElement} */ (document.querySelector('#touch [data-action=action]'));
  const request = /** @type {HTMLElement} */ (document.querySelector('#touch [data-action=stopRequest]'));
  // the pieces of a circuit are tapped themselves
  action.hidden = what === null || what === 'request' || atBoard();
  if (what && !action.hidden) action.textContent = t(`touch.${what}`);
  action.classList.toggle('now', inMission !== null || what === 'openBox');
  request.hidden = !aboard() || onTram;
  request.classList.toggle('lit', ride.phase === 'stopRequested');
}

/**
 * The SAE of the vehicle ridden, as its passengers see it: the next stop, the distance to it, its time and
 * the gap to the timetable, the stop request lamp of a bus, the route strip.
 * @param {NonNullable<ReturnType<typeof rideVehicle>>} at
 */
function passengerSae(at) {
  const { vehicle, direction } = at;
  const hud = player.hud;
  const stops = direction.track.stops;
  const leg = rideLeg(direction, vehicle.s, S.ride.stopTolerance);
  hud.saeAlight.hidden = at.owner.kind === 'tram';
  hud.saeAlight.classList.toggle('on', ride.phase === 'stopRequested');
  if (leg) {
    const stop = stops[leg.next];
    hud.saeStop.textContent = stop.name;
    hud.saeDist.textContent = saeDistance(leg.remaining);
    hud.saeSched.textContent = t('game.scheduled', { time: hm(vehicle.dep + stop.t) });
    showSaeDelta(
      positionGap({
        index: leg.next,
        now: clock.t,
        previous: leg.from === null ? null : vehicle.dep + stops[leg.next - 1].t,
        next: vehicle.dep + stop.t,
        remaining: leg.remaining,
        length: leg.from === null ? 0 : leg.to - leg.from,
      }),
    );
  } else {
    hud.saeStop.textContent = t('game.terminus');
    hud.saeDist.textContent = hud.saeSched.textContent = hud.saeDelta.textContent = '';
  }
  const share = (vehicle.s / direction.track.length) * 100 + '%';
  hud.trDone.style.width = share;
  hud.trBus.style.left = share;
  const next = leg?.next ?? stops.length;
  player.stopMarks.forEach((mark, i) => {
    mark.className = 'st' + (i < next ? ' ok' : i === next ? ' nx' : '');
  });
}

/** The pedestrian for the cars: a person on the carriageway, whom they brake for. */
function walkerObstacles() {
  const walk = walker?.walk;
  if (!walk || inVehicle()) return [];
  return [{ x: walk.x, y: walk.y, r: S.pedestrians.obstacleRadius, v: walk.v, h: walk.h, z: walk.z }];
}

/**
 * The outlines of the buses, trams and cars near (x, y), at the height z, with their kind.
 * @param {number} x @param {number} y @param {number} z
 * @returns {{kind: 'bus' | 'tram' | 'car', box: import('./walkRules.js').Box}[]}
 */
function vehicleBoxes(x, y, z) {
  const reach = TRAM_SHAPE.tram.length;
  /** @param {{x: number, y: number}} b */
  const near = (b) => Math.abs(b.x - x) < reach && Math.abs(b.y - y) < reach;
  /** @type {{kind: 'bus' | 'tram' | 'car', box: import('./walkRules.js').Box}[]} */
  const out = [];
  const bus = { halfLength: S.bus.bodyLength / 2, halfWidth: S.bus.bodyWidth / 2 };
  for (const b of fleet.running.values())
    if (near(b)) out.push({ kind: 'bus', box: { x: b.x, y: b.y, h: b.h, ...bus } });
  for (const b of trams.running.values())
    if (near(b))
      modulePoses(tramDirections[b.dir].track, b.s, TRAM_SHAPE.tram).forEach((pose, k) => {
        const length = TRAM_SHAPE.tram.modules[k];
        const middle = {
          x: pose.x + (Math.cos(pose.h) * length) / 2,
          y: pose.y + (Math.sin(pose.h) * length) / 2,
        };
        out.push({
          kind: 'tram',
          box: { ...middle, h: pose.h, halfLength: length / 2, halfWidth: TRAM_SHAPE.bodyWidth / 2 },
        });
      });
  const stranded = brokenBus();
  if (stranded && near(stranded)) out.push({ kind: 'bus', box: { ...stranded, ...bus } });
  for (const v of traffic.vehicles)
    if (!v.gone && near(v) && traffic.sameLevel(v, z))
      out.push({
        kind: 'car',
        box: { x: v.x, y: v.y, h: v.h, halfLength: v.length / 2, halfWidth: v.width / 2 },
      });
  return out;
}

/**
 * A bus, a tram or a car that drove onto the pedestrian pushes it out of its outline, clear of the
 * buildings and the water; the player is warned, now and then (#205: no game over).
 * @param {Player} one
 */
function pushWalker(one) {
  const walk = /** @type {import('./walk.js').Walk} */ (one.walk);
  if (ghost || inVehicle()) return;
  const r = S.walk.radius;
  const around = vehicleBoxes(walk.x, walk.y, walk.z);
  const free = (/** @type {number} */ x, /** @type {number} */ y) =>
    !world.index.hitWithin(x, y, r) && !hf.waterBlocks(x, y, walk.z);
  const out = pushOut(
    walk.x,
    walk.y,
    r,
    around.map((v) => v.box),
    S.walk.pushMargin,
    free,
  );
  if (!out.pushed) return;
  const by = /** @type {{kind: 'bus' | 'tram' | 'car'}} */ (
    around.find((v) => overlaps(v.box, walk.x, walk.y, r))
  );
  // with no free place around the vehicle the walker stays, still walking: it may step out by itself
  if (out.x !== walk.x || out.y !== walk.y)
    walk.place(out.x, out.y, walk.h, hf.surface(out.x, out.y, walk.z));
  one.busZ = walk.z;
  if (clock.t - pushedAt < S.walk.pushWarningInterval) return;
  pushedAt = clock.t;
  withPlayer(players.indexOf(one), () =>
    toast(
      t({ bus: 'toast.pushedByBus', tram: 'toast.pushedByTram', car: 'toast.pushedByCar' }[by.kind]),
      'bad',
    ),
  );
}

/**
 * "Replace" (R): the pedestrian back on the nearest free point of a sidewalk; told when asked by the player.
 * @param {import('./walk.js').Walk} walk @param {boolean} told
 */
function replaceWalker(walk, told) {
  const W = S.walk;
  const spots = (/** @type {number} */ x, /** @type {number} */ y) =>
    walkways.sidewalkSpots(x, y, W.replaceReach, W.replaceStep, S.pedestrians.sidewalkOffset);
  const moved = walk.replace(spots, (x, y, zRef) => hf.surface(x, y, zRef), walkerBlocked(walk));
  player.busZ = walk.z;
  if (told || !moved)
    toast(t(moved ? 'toast.walkerReplaced' : 'toast.noFreeSidewalk'), moved ? 'info' : 'bad');
}

/**
 * Debug: the pedestrian anywhere, standing on the deck of a bridge there rather than on the ground below;
 * refused inside a building, the water or a vehicle unless the collisions are off (K).
 * @param {import('./walk.js').Walk} walk @param {number} x @param {number} y @param {number} h
 */
function teleportWalker(walk, x, y, h) {
  const z = hf.surface(x, y, hf.h(x, y));
  if (carDriven) return moveCar(carDriven, x, y, h);
  if (walkerBlocked(walk)(x, y, z)) {
    toast(t('debug.blocked'), 'bad');
    return false;
  }
  walk.place(x, y, h, z);
  player.busZ = z;
  toast(t('debug.walkerMoved'));
  return true;
}

/**
 * The camera behind the pedestrian, turned with its heading and tilted by the mouse; in front of a wall
 * behind it, never under the ground.
 * @param {number} dt @param {import('./walk.js').Walk} walk
 */
function walkerCamera(dt, walk) {
  const C = S.walk.camera;
  const feet = { x: walk.x, y: walk.y, z: walk.z };
  if (eyeView()) {
    // on board, the eyes are above the floor of the vehicle, not above the road
    const cabin = climbing() && cabinEyes();
    const at = cabin
      ? { ...cabin, h: walk.h, z: cabin.z - S.walk.eyeHeight }
      : (ridesInside() && rideInside?.floorPlace()) || { ...feet, h: walk.h };
    const { eye, target } = eyeLevelView(at, at.h, player.lookPitch, S.walk.eyeHeight);
    if (cabin) missionGame?.lift?.room.show(cabin);
    camera.position.set(eye.x, eye.z, -eye.y);
    camera.lookAt(target.x, target.z, -target.y);
  } else if (carDriven) carCamera(dt, carDriven);
  else behindWalker(walk, feet, C);
  player.hud.camReset.hidden = true;
  player.tunnelDark = tunnelShade(
    player.tunnelDark,
    inTunnel(walk.x, walk.y, walk.z) !== null,
    dt,
    S.tunnels,
  );
}

/** Whether the camera is at the pedestrian's eyes: asked with C, on the ground and on board alike. */
function eyeView() {
  if (atWheel()) return false;
  if (climbing()) return true;
  return aboard() ? insideRide : eyeLevel;
}

/** Whether the pedestrian looks around from inside the vehicle it rides. */
function ridesInside() {
  return aboard() && insideRide && rideInside !== null;
}

/**
 * The camera behind the pedestrian, or behind the vehicle it rides.
 * @param {import('./walk.js').Walk} walk @param {{x: number, y: number, z: number}} feet
 * @param {import('../settings/settings.js').Settings['walk']['camera']} C
 */
function behindWalker(walk, feet, C) {
  // on board, behind the vehicle ridden
  const at = aboard() ? rideVehicle() : null;
  const riding = at?.owner.kind ?? null;
  if (at) feet = at.vehicle;
  const h = (at?.vehicle.h ?? walk.h) + viewYaw;
  const view = riding ? { height: S.ride.cameraHeight } : C;
  const halfLength = riding === 'tram' ? TRAM_SHAPE.tram.length / 2 : S.bus.bodyLength / 2;
  const far = (riding ? halfLength + S.ride.cameraBehind : C.distance) * player.zoom;
  viewFromBehind(feet, h, far, view, C);
}

/**
 * The camera `far` m behind a place, tilted as the player looks, in front of a wall behind it and never
 * under the ground.
 * @param {{x: number, y: number, z: number}} feet @param {number} h rad @param {number} far m
 * @param {{height: number}} view height of the target above the feet
 * @param {import('../settings/settings.js').Settings['walk']['camera']} C
 */
function viewFromBehind(feet, h, far, view, C) {
  const { target } = thirdPersonView(feet, h, player.lookPitch, far, view);
  const inBuilding = (/** @type {number} */ x, /** @type {number} */ y) => world.index.hitWithin(x, y, 0);
  const distance = clearDistance(inBuilding, target, h, player.lookPitch, far, C);
  const { eye } = thirdPersonView(feet, h, player.lookPitch, distance, view);
  const floor = hf.surface(eye.x, eye.y, feet.z) + C.groundClearance;
  camera.position.set(eye.x, Math.max(eye.z, floor), -eye.y);
  camera.lookAt(target.x, target.z, -target.y);
}

/**
 * The stops of the buses and trams of the fleets, where the pedestrian reads their next departures (#205):
 * every simulated direction, the bus ones with the line of each.
 */
function stopBoardsOf() {
  departureDirections = [
    ...fleet.directions.map((d, k) => ({ ...d, line: fleetLines[k], length: S.bus.bodyLength })),
    ...tramDirections.map((d) => ({ ...d, tram: true, length: TRAM_SHAPE.tram.length })),
  ];
  stopBoards = stopGroups(departureDirections, S.departures);
}

/** The HUD of the pedestrian (#205): the clock of the game, the board of the stop it stands at. */
function walkerHud() {
  const now = player.time(clock.t);
  player.hud.clk.textContent = hms(now);
  const walk = /** @type {import('./walk.js').Walk} */ (player.walk);
  departuresBoard ??= new DeparturesBoard(player.hud.departures);
  passengerHud();
  if (missionGame) return showMission(missionGame);
  const group = inVehicle()
    ? null
    : groupAt(departureDirections, stopBoards, walk.x, walk.y, S.walk.stopReach);
  if (!group) return departuresBoard.hide();
  const next = nextDepartures(departureDirections, group, now, S.departures.shown, S.departures.horizon);
  departuresBoard.show(group.name, next, (line) => lineLooks.get(line));
}

/** @param {number} dt */
function update(dt) {
  clock.tick(dt);
  forEachPlayer((one, k) => {
    if (one.isWalker) return stepWalker(dt);
    one.input = playerInput(k);
    drivePlayer(dt);
    wipeGlass(dt);
  });
  const centres = players.map((one) => one.drive.center);
  // the buses never wait behind the pedestrian (#205): it is no player of the fleet, unless it drives a car
  const places = drivers.map((one) =>
    one.rail ? tramPlace(one) : { ...one.drive.center, h: one.drive.h, length: one.length },
  );
  const leftPlaces = movedCars.cars.map((car) => carPlace(car, true));
  if (carDriven) {
    const { center, h, v } = carDriven.drive;
    places.push(carPlace({ ...center, h, z: carDriven.z }, Math.abs(v) < S.arcade.waitSpeed, carDriven.body));
  }
  places.push(...leftPlaces);
  const outOfOrder = brokenBus();
  if (outOfOrder) places.push(brokenBusPlace(outOfOrder));
  fleet.update(clock.t, dt, places);
  blocks?.update(blockTrams(), dt);
  trams.update(clock.t, dt, places);
  if (walker) withPlayer(players.indexOf(walker), () => rideStep(dt));
  greetPlayers();
  const busDiscs = trafficObstacles();
  signals.advance(dt);
  callJunctions();
  forEachPlayer((one) => {
    if (one.isWalker) return;
    if (one.rail) tramRules(one.rail);
    else busRules(dt);
  });
  // the cars brake for the pedestrian as for a person on a crossing (#205)
  traffic.update(dt, centres, [
    ...busDiscs,
    ...walkers.obstacles(),
    ...walkerObstacles(),
    ...evicted.obstacles(),
  ]);
  if (walker) evicted.update(dt, walker.drive.center);
  if (walker) pushWalker(walker);
  if (carDriven) pushTrafficByCar(carDriven, dt);
  if (leftPlaces.length) towCars(leftPlaces, dt);
  forEachPlayer((one) => !one.isWalker && pushTraffic(dt));
  walkers.update(dt, centres, {
    vehicleComing: (x, y, impatient) =>
      traffic.approaching(x, y, impatient ? 0 : S.pedestrians.clearRadius, S.pedestrians.clearNear) ||
      busComing(x, y, impatient),
    vehicleWaiting: (x, y) => traffic.waiting(x, y, S.pedestrians.clearNear) || busWaiting(x, y),
    blocked: (x, y) => busDiscs.some((o) => Math.hypot(o.x - x, o.y - y) < o.r),
  });
  forEachPlayer((one) => !one.isWalker && followService(dt));
  if (missionGame && walker) withPlayer(players.indexOf(walker), () => stepMission(dt));
  if (patrolLog && !walker) withPlayer(0, patrolSense);
}

/** what each player remembers of the oncoming trams and buses that greeted it */
const greetingStates = players.map(() => newGreetingState());
/** when each tram or bus of the traffic started flashing its headlights at a player (s, game time) */
const greetingFlashes = new Map();
/** @param {import('./fleet.js').FleetBus} tram */
const tramKey = (tram) => `${tram.dir}:${tram.dep}`;
/** @param {import('./fleet.js').FleetBus} bus */
const busKey = (bus) => `bus:${bus.dir}:${bus.dep}`;

/**
 * Oncoming trams greet the players they meet head-on, every one of them, standing or running: a headlight
 * flash seen in every view, and the gong on the side of the player greeted. The buses of a bus driver's own
 * line flash their headlights only: a bus has no gong.
 */
function greetPlayers() {
  const p = S.tramGreeting,
    busRules = S.busGreeting;
  const enabled = { trams: p.enabled, buses: busRules.enabled };
  for (const [key, start] of greetingFlashes)
    if (clock.t - start >= flashLength(p)) greetingFlashes.delete(key);
  forEachPlayer((one, k) => {
    if (one.isWalker) return;
    const me = { x: one.drive.center.x, y: one.drive.center.y, h: one.drive.h };
    const driver = { tram: one.isTram, line: one.line.id };
    /** @type {Map<string, {distance: number, gong: boolean}>} each tram or bus met head-on */
    const meeting = new Map();
    /** @type {Map<string, number>} the player cooldown of each of them (s) */
    const cooldowns = new Map();
    /** @param {import('./fleet.js').FleetBus} vehicle @param {string} key @param {boolean} tram */
    const meet = (vehicle, key, tram) => {
      const rules = tram ? p : busRules;
      if (!headOn(me, vehicle, p, rules.minSpeed)) return;
      meeting.set(key, { distance: Math.hypot(vehicle.x - me.x, vehicle.y - me.y), gong: tram });
      cooldowns.set(key, rules.playerCooldown);
    };
    for (const tram of trams.buses)
      if (mayGreet({ tram: true, line: tramDirections[tram.dir].line }, driver, enabled))
        meet(tram, tramKey(tram), true);
    for (const bus of fleet.buses)
      if (mayGreet({ tram: false, line: fleetLines[bus.dir] }, driver, enabled))
        meet(bus, busKey(bus), false);
    for (const key of newGreetings(greetingStates[k], cooldowns, clock.t, p)) {
      greetingFlashes.set(key, clock.t);
      const met = /** @type {{distance: number, gong: boolean}} */ (meeting.get(key));
      if (met.gong) sound().gong(greetingGain(met.distance, p));
    }
  });
}

/** Headlight flash of a vehicle of the traffic, 0 or 1. @param {string} key */
function greetingFlash(key) {
  const start = greetingFlashes.get(key);
  return start === undefined ? 0 : flashLevel(clock.t - start, S.tramGreeting);
}

/**
 * What a player asks of its vehicle: its keys and its gamepad (#51), or the test pilot (?auto).
 * @param {number} k index of the player @returns {import('../common/types.js').DriveInput}
 */
function playerInput(k) {
  if (P.auto) return autopilot();
  if (flying) return { up: false, down: false, left: false, right: false };
  const keysAndPad = combineInput(players[k].keys, players[k].padInput);
  return k === 0 ? combineInput(keysAndPad, touch?.input() ?? null) : keysAndPad;
}

/**
 * The current player's tram lever after `dt`, and the traction or brake it gives in place of the pedals:
 * the keys and the gamepad push it at a limited rate, a finger on the touch lever puts it where it is, and
 * let go it springs back to neutral (`src/common/lever.js`). The test pilot keeps its own pedals: its speed
 * control expects them without delay.
 * @param {import('../common/types.js').DriveInput} inp @param {number} dt
 * @returns {import('../common/types.js').DriveInput}
 */
function moveLever(inp, dt) {
  const asked = Number(inp.up) - Number(inp.down);
  const first = player === players[0];
  if (P.auto) player.lever = asked;
  else
    player.lever = stepLever(
      player.lever,
      asked,
      first ? (touch?.leverFinger ?? null) : null,
      dt,
      S.tramLever,
    );
  if (first) touch?.showLever(player.lever);
  return P.auto ? inp : { ...inp, ...leverDrive(player.lever) };
}

/**
 * One step of the current player's vehicle: its doors and their sounds, then the drive itself.
 * @param {number} dt
 */
function drivePlayer(dt) {
  if (player.isTram) player.input = moveLever(player.input, dt);
  const inp = player.input;
  const wasClosed = player.doors.closed;
  player.doors.update(dt);
  if (!wasClosed && player.doors.closed && !player.track.stops[player.service.next]) announceNextStop();
  announceHalfway();
  const doorNoise = doorSound(player.soundDoors, player.doors.state);
  if (doorNoise) sound().doors(doorNoise);
  player.soundDoors = player.doors.state;
  player.indicators.update(player.drive.delta);
  player.throttle = player.doors.closed ? Number(inp.up) : 0;
  const alight = player.service.request.alight;
  if (!player.isTram && stopBell(player.soundAlight, alight)) sound().bell();
  player.soundAlight = alight;
  if (!player.isTram) {
    const alarm = reverseAlarm(player.reverseTimer, dt, player.drive.v, S.audio);
    player.reverseTimer = alarm.timer;
    if (alarm.beep) sound().reverseBeep();
  }
  const walls = obstacles(solid, hf, () => player.busZ, ghost);
  if (player.rail) player.rail.limits = ghost ? NO_LIMITS : tramLimits(player.rail);
  /** @param {number} x @param {number} y */
  const onSurface = (x, y) => underPlayer(x, y, player.busZ);
  const slope = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ hd) =>
    slopeAlong(onSurface, x, y, hd, player.busZ, 6, S.drive);
  // the bus stands still until the doors are closed again (brake on, even on a slope)
  player.event = null;
  if (player.doors.closed) player.event = player.drive.update(inp, dt, { slope }, walls);
  else player.drive.hold();
  // height on the drivable surface, kept by the simulation (fast-forward runs without rendering)
  // a tram keeps the height of its rail track, even after a jump (debug): the deck on a bridge (#164)
  player.busZ = underPlayer(player.drive.x, player.drive.y, player.busZ);
  if (player.drive.bump === 0) player.bumps++;
  if (player.overlapping) player.overlapping = onOtherPlayer();
}

/**
 * A car the driver of the current player keeps pushing against, or standing just before the bus held by
 * it, gives way (#95).
 * @param {number} dt
 */
function pushTraffic(dt) {
  const inp = player.input;
  if (!player.doors.closed || ghost || !(inp.up || inp.down || player.trafficWait > 0)) return;
  pushCars(player.drive, player.shape, Boolean(inp.down), player.busZ, dt);
}

/**
 * The cars and bikes that a vehicle touches, or has just before its nose, are told that it pushes them.
 * @param {Drive | RailDrive} drive
 * @param {{bodyLength: number, bodyWidth: number, rearOverhang: number}} shape
 * @param {boolean} backing nothing before the nose then @param {number} z height (m) @param {number} dt
 */
function pushCars(drive, shape, backing, z, dt) {
  const front = shape.bodyLength - shape.rearOverhang;
  const nose = front + S.traffic.busGap / 2;
  const ahead = backing ? [] : [-1, 0, 1].map((side) => drive.point(nose, (side * shape.bodyWidth) / 2));
  // and over its whole body, for a car or a bike that got inside the bus in a turn
  const body = [];
  for (let f = -shape.rearOverhang; f <= front; f += 1.5)
    for (const side of [-1, 0, 1]) body.push(drive.point(f, (side * shape.bodyWidth) / 2));
  traffic.pushedBy([...drive.probes(), ...ahead, ...body], drive.h, dt, z);
}

/**
 * The touch button that puts the bus back on its route, only while it is stuck or off the road (#281); a tram
 * cannot leave its track.
 * @param {number} dt @param {number} routeDistance m, from the bus to its route
 */
function offerReplace(dt, routeDistance) {
  const { x, y } = player.drive.center;
  const stuck = player.stuck.update(dt, {
    x,
    y,
    // the brake that holds the bus still is not a try to back up
    pushing: Boolean(player.input.up) || (Boolean(player.input.down) && !player.drive.braking),
    doorsClosed: player.doors.closed,
    onRoad: hf.onRoad(x, y) || hf.onDeck(x, y, player.busZ) || hf.tunnelAt(x, y) !== null,
    routeDistance,
  });
  showReplace(stuck);
}

/** The touch button that puts the vehicle back on the road. @param {boolean} shown */
function showReplace(shown) {
  /** @type {HTMLElement} */ (document.querySelector('#touch [data-action=replace]')).hidden = !shown;
}

/**
 * The current player along its route once the world has moved: its bump and red lights, its progress, and
 * the service of its stops.
 * @param {number} dt
 */
function followService(dt) {
  const G = S.gameplay;
  if (player.event) {
    toast(t('toast.' + player.event), 'bad');
    if (player.event === 'bump') player.collisions++;
  }
  const nose = player.drive.point(player.shape.bodyLength - player.shape.rearOverhang, 0);
  if (!player.isTram && player.redLights.step(nose.x, nose.y, player.drive.h, player.drive.v) >= 0) {
    player.redLightsRun++;
    toast(t('toast.redLight'), 'bad');
  }

  // progress along the route
  const c = player.drive.center;
  let n = nearest(c.x, c.y, player.progress, 60);
  if (n.d > 25) {
    const g = nearest(c.x, c.y, 0, 0);
    if (g.d < n.d) n = g;
  }
  const behind = player.isTram ? tramBehindStart() : null;
  if (behind !== null) n = { s: behind, d: 0 };
  player.progress = n.s;
  // a tram cannot leave its track, which runs on behind the start of the route where its service starts
  player.offT = !player.isTram && n.d > G.offRouteDistance ? player.offT + dt : 0;
  player.hud.offroute.hidden = player.offT < G.offRouteDelay;
  if (touch && !player.isTram) offerReplace(dt, n.d);

  // stop service: the front door (front right of the bus) at the stop, doors open long enough; the first
  // door of a tram on the platform side, anywhere near its place (#139)
  const st = player.track.stops[player.service.next];
  const side = doorSide();
  const door = player.drive.point(doorAhead(), (side * player.shape.bodyWidth) / 2);
  const rail = player.rail;
  const allDoors = rail?.rail
    ? TRAM_DOORS.map(
        (offset) => rail.rail?.pos(rail.front - offset, (side * player.shape.bodyWidth) / 2) ?? door,
      )
    : [door];
  const at = player.service.next;
  const slack = player.isTram ? S.tramCar.stopSlack : 0;
  const { event, moves } = player.service.update(dt, {
    progress: player.progress,
    doorDistance: st ? Math.max(0, Math.hypot(door.x - st.x, door.y - st.y) - slack) : Infinity,
    doorsOpen: player.doors.open,
    onRoute: n.d < 25,
  });
  for (const move of moves) {
    if (move === 'board') player.crowd.board(at, allDoors);
    // people step off away from the vehicle, on the platform side
    else player.crowd.alight(allDoors, side > 0 ? player.drive.h : player.drive.h + Math.PI);
  }
  if (event) {
    stopToast(event);
    const st = player.track.stops[event.index];
    const gap = stopGap(event.index, player.time(clock.t) - player.sched(st));
    recordStop(player.record, event.type, gap, S.gameplay.onTimeTolerance, S.score.maxMinutesOff * 60);
    if (event.type === 'served') saveCareerGame();
  }
}

/**
 * The speed limit sign and the next tram signal on the dashboards (#139).
 * @param {RailDrive} tram
 */
function tramHud(tram) {
  const now = currentLimit(tram);
  // the next lower limit, so that the driver brakes before it (#190)
  limitHud(
    now,
    nextLimit(player.tramLimits, player.driveTrack.step, tram.front, now, S.tramSignals.limitLookAhead),
  );
  // the next signal repeated in the cab, with the distance left to it (asked by the owner)
  const next = nextSignal(tramSignalsOf(player), tram.front, S.tramSignals.signalLookAhead);
  for (const id of ['tramSignal', 'cabSignal']) {
    const box = player.hud[id];
    box.hidden = !next;
    if (!next) continue;
    /** @type {HTMLElement} */ (box.querySelector('.tramSignal')).className =
      'tramSignal ' + tramLight(next.line.group, blockKey(player));
    /** @type {HTMLElement} */ (box.querySelector('.distance')).textContent = t('game.nextSignalDistance', {
      distance: Math.round(next.distance / 10) * 10,
    });
  }
}

/** The speed limit sign of the bus (#266); unlike the tram, no next limit ahead (asked by the owner). */
function busHud() {
  limitHud(busLimit(), null);
}

/**
 * The speed limit sign on the dashboards, red while speeding, and the next lower limit with the distance
 * left to it.
 * @param {number} now m/s @param {{limit: number, distance: number} | null} ahead
 */
function limitHud(now, ahead) {
  const limit = String(Math.round(now * 3.6));
  for (const id of ['limitSign', 'cabLimit']) {
    player.hud[id].hidden = false;
    player.hud[id].textContent = limit;
    player.hud[id].classList.toggle('over', player.speeding);
  }
  for (const id of ['nextLimit', 'cabNextLimit']) {
    const box = player.hud[id];
    box.hidden = !ahead;
    if (!ahead) continue;
    /** @type {HTMLElement} */ (box.querySelector('.limit')).textContent = String(
      Math.round(ahead.limit * 3.6),
    );
    /** @type {HTMLElement} */ (box.querySelector('.distance')).textContent = t('game.nextLimitDistance', {
      distance: Math.round(ahead.distance / 10) * 10,
    });
  }
}

/** Test pilot (?auto): drives the line the buses drive (#85) and stops at the red lights. */
function autopilot() {
  // 8 m ahead: a longer look cuts the corners onto the bridges, over the quays (water collision)
  const look = player.driveTrack.pos(player.progress + 8);
  const c = player.drive.point(player.shape.wheelbase, 0);
  const want = Math.atan2(look.y - c.y, look.x - c.x);
  let err = want - player.drive.h;
  while (err > Math.PI) err -= 2 * Math.PI;
  while (err < -Math.PI) err += 2 * Math.PI;
  const nose = player.drive.point(player.shape.bodyLength - player.shape.rearOverhang, 0);
  const front = player.rail
    ? player.rail.front
    : projectOnTrack(player.driveTrack, nose.x, nose.y, player.progress + player.shape.bodyLength / 2, 20).s;
  // once it brakes for a line, it waits there until green (its speed no longer decides); the tram waits
  // for its own signal (#139)
  const gap = stopLineAhead(
    player.ownStopLines,
    front,
    player.rail
      ? (group) => (tramLight(group, blockKey(player)) === 'go' ? 'green' : 'red')
      : (group, phase) => signals.light(group, phase),
    player.autopilotHolds ? 0 : player.drive.v,
    lightRule,
  );
  player.autopilotHolds = gap !== null;
  // and it keeps its distance from the vehicles ahead on its line (the cars do the same with it)
  let clear = Infinity;
  for (let d = 1; d <= 15 && clear === Infinity; d += 1.5) {
    const p = player.driveTrack.pos(front + d);
    if (traffic.hit(p.x, p.y) || fleet.hit(p.x, p.y)) clear = d - S.fleet.gap;
  }
  // a tram brakes for the tram ahead on its track, which it may no longer run through (#236)
  if (player.rail) clear = Math.min(clear, roomAhead(player.rail.limits, front, S.fleet.gap));
  const speed = autopilotSpeed({
    stopLine: gap,
    clear,
    // a tram runs on along its track past its route, up to the tram ahead or the end of the track
    toRouteEnd: player.rail ? Infinity : player.track.length - player.progress,
    // the rails hold a tram in its bends
    bend: player.rail
      ? Infinity
      : bendSpeed(
          player.driveTrack,
          player.progress,
          S.simulation.autopilotBendReach,
          S.simulation.autopilotBendAcceleration,
        ),
    top: Math.min(S.simulation.autopilotSpeed, player.rail ? currentLimit(player.rail) : busLimit()),
    braking: S.traffic.braking,
  });
  // held by the traffic: waiting for a vehicle ahead, or wanting to go and not moving (pushed back)
  const held = (clear < 3 || speed > 1) && player.drive.v < S.traffic.stuckSpeed;
  player.trafficWait = held ? player.trafficWait + STEP : 0;
  player.trafficWaitMax = Math.max(player.trafficWaitMax, player.trafficWait);
  // never the brake at a standstill: it would reverse
  return {
    up: player.drive.v < speed,
    down: player.drive.v > speed + 0.5 && player.drive.v > 0.3,
    left: err > 0.03,
    right: err < -0.03,
  };
}

/** Toast for a stop that was served, missed or passed without request. @param {StopEvent} event */
function stopToast(event) {
  const st = player.track.stops[event.index];
  if (event.type === 'served') {
    const late = stopGap(event.index, player.time(clock.t) - player.sched(st));
    toast(
      Math.abs(late) < S.gameplay.onTimeTolerance
        ? t('toast.servedOnTime', { stop: st.name })
        : t('toast.servedDelta', { stop: st.name, delta: delta(late) }),
      'good',
    );
  } else if (event.type === 'missed') toast(t('toast.missedStop', { stop: st.name }), 'bad');
  else toast(t('toast.passedStop', { stop: st.name }), 'info');
}

/** Toast once the doors are closed: the next stop, or the end of the service. */
/** Turn signal lamps of the bus, the arrows of the dashboard and the relay tick (#119). */
function showIndicators() {
  const on = player.indicators.side !== null && blinkOn(clock.t, S.indicators);
  const left = on && player.indicators.side === 'left',
    right = on && player.indicators.side === 'right';
  player.bus.setIndicators(left, right);
  for (const id of ['blinkL', 'cabBlinkL']) player.hud[id].classList.toggle('on', left);
  for (const id of ['blinkR', 'cabBlinkR']) player.hud[id].classList.toggle('on', right);
  if (on !== player.blinkWasOn && (on || player.indicators.side))
    sound().tick(S.indicators.tickHz, S.indicators.tickGain);
  player.blinkWasOn = on;
}

/** The beams and lamps of the player's headlights and the lamp of the dashboard, as its switch says. */
function showHeadlights() {
  const night = daylight?.night ?? 0,
    lights = player.lightSwitch;
  for (const light of player.headlights)
    light.intensity = (lights.beam(night) * S.lights.headlightIntensity) / 2;
  player.headlamps.set(lights.lamps());
  for (const id of ['headlamp', 'cabHeadlamp']) player.hud[id].classList.toggle('on', lights.lit(night));
}

/**
 * Where the stops and the vehicle front are along the route, as the SAE measures them: a tram along its
 * track (before the start of its route, the route gives no distance), a bus along its route.
 */
function stopDistances() {
  const along = player.isTram
    ? /** @param {number} i */ (i) => player.tramStopList[i].front
    : /** @param {number} i */ (i) => player.track.stops[i].s;
  const front = player.isTram
    ? player.tramFront
    : player.progress + player.shape.bodyLength - player.shape.rearOverhang;
  return { along, front };
}

/** The next stop announced halfway from the stop left (owner, 2026-12-21), once, doors closed. */
function announceHalfway() {
  const next = player.service.next;
  if (!player.doors.closed || !player.track.stops[next]) return;
  const { along, front } = stopDistances();
  const due = announceDue({
    index: next,
    announced: player.announced,
    from: next > 0 ? along(next - 1) : null,
    to: along(next),
    front,
    share: S.announcements.share,
  });
  if (!due) return;
  player.announced = next;
  announceNextStop();
}

function announceNextStop() {
  const st = player.track.stops[player.service.next];
  if (st) toast(t('toast.nextStop', { stop: st.name }), 'info');
  else {
    toast(t('toast.endOfService'), 'good');
    finishService();
  }
  // like the on-board announcements, the line and its direction (its last stop) on leaving the first stop
  // and every few stops after it (#233), the next stop at every stop
  const terminus = player.track.stops[player.track.stops.length - 1]?.name ?? '';
  const direction = announcesDirection(player.service.next, S.announcements.directionEvery)
    ? t('speech.direction', { line: player.line.id, terminus }) + ' '
    : '';
  sound().say(st ? direction + t('speech.nextStop', { stop: st.name }) : t('speech.terminus'));
}

/**
 * Where people wait at a bus stop: under the shelter, or on the sidewalk behind the kerb where a building
 * leaves no room for one, never on the carriageway.
 * @param {import('./kerb.js').StopPlace} place @param {boolean} shelter
 * @returns {import('./stops.js').WaitAnchor[]}
 */
function busWaitAnchors(place, shelter) {
  if (shelter) return [{ x: place.shelterX, y: place.shelterY, h: place.h }];
  return [{ x: place.x, y: place.y, h: place.h, front: -0.3, back: 0.8 }];
}

// ------------------------------------------------------------------ rendering
const tmpV = new THREE.Vector3();

/**
 * Rear body of an articulated bus: at the joint, along the trailer heading, tilted with the ground.
 * @param {number} dt @param {(x: number, y: number) => number} surface ground height under the bus
 */
function renderRearBody(dt, surface) {
  const rear = player.bus.trailer,
    trailer = player.drive.trailer;
  if (!rear || !trailer) return;
  const joint = trailer.hitch(player.drive.x, player.drive.y, player.drive.h);
  const axle = trailer.state;
  const zJoint = surface(joint.x, joint.y);
  rear.group.position.set(joint.x, zJoint, -joint.y);
  rear.group.rotation.set(0, axle.h, 0);
  const back = trailer.point(-trailer.g.trailerRearOverhang);
  const length = trailer.g.trailerWheelbase + trailer.g.trailerRearOverhang;
  rear.body.rotation.set(0, 0, Math.atan2(zJoint - surface(back.x, back.y), length));
  for (const w of rear.wheels) w.rotation.z -= (player.drive.v * dt) / 0.5;
}
/**
 * The current player's vehicle where the simulation put it: tilted with the ground, its wheels, lights,
 * rear body or tram modules, its steering wheel, and the darkness of the tunnel it is in (#175).
 * @param {number} dt
 */
function placeVehicle(dt) {
  // bus: position, heading, attitude on the slope
  const g = player.bus.group,
    c = player.drive.center;
  /** @param {number} x @param {number} y */
  const sh = (x, y) => underPlayer(x, y, player.busZ);
  player.busZ = sh(player.drive.x, player.drive.y);
  const z = sh(c.x, c.y);
  g.position.set(player.drive.x, player.busZ, -player.drive.y);
  g.rotation.set(0, player.drive.h, 0);
  const { v, delta: wheels } = player.drive;
  const lean = bendRoll(v, wheels, player.shape.wheelbase, player.driveParams.bendLean);
  player.lean += (lean - player.lean) * (1 - Math.exp(-dt / S.drive.bendLeanTime));
  const { roll, pitch } = bodyPose();
  player.bus.body.rotation.set(roll, 0, pitch);
  player.bus.setBrake(player.drive.braking || !player.doors.closed);
  showIndicators();
  showHeadlights();
  for (const w of player.bus.wheels) w.rotation.z -= (player.drive.v * dt) / 0.5;
  renderRearBody(dt, sh);
  if (player.rail && player.tramLook) {
    player.tramLook.placeModules(player.rail.modules());
    player.tramLook.setCab(player.lever, Math.abs(player.drive.v) * 3.6, !player.doors.closed);
  }

  player.tunnelDark = tunnelShade(
    player.tunnelDark,
    !flying && inTunnel(c.x, c.y, z) !== null,
    dt,
    S.tunnels,
  );

  // the steering wheel of the dashboard turns about its column (#42)
  player.bus.interior.userData.wheel.rotation.y = steeringWheelAngle(
    player.drive.delta,
    player.shape.steeringRatio,
  );
}

/**
 * Roll and pitch of the current player's body (rad): it follows the surface under its corners, and leans
 * out of the bends.
 */
function bodyPose() {
  /** surface height at a point of the bus frame (ahead, to the right), with its distance from the bus point */
  const sample = (/** @type {number} */ ahead, /** @type {number} */ side) => {
    const q = player.drive.point(ahead, side);
    return { z: underPlayer(q.x, q.y, player.busZ), distance: Math.hypot(ahead, side) };
  };
  const tilt = bodyTilt(
    {
      front: sample(player.shape.bodyLength - player.shape.rearOverhang, 0),
      rear: sample(-player.shape.rearOverhang, 0),
      left: sample(player.shape.wheelbase / 2, -1.2),
      right: sample(player.shape.wheelbase / 2, 1.2),
    },
    player.busZ,
    player.shape.bodyLength,
    2.4,
    S.drive,
  );
  return { roll: tilt.roll + player.lean, pitch: tilt.pitch };
}

/** @param {number} dt */
function render(dt) {
  forEachPlayer((one) => !one.isWalker && placeVehicle(dt));
  if (patrolLog && !walker) patrolReport();
  world.water.uniforms.time.value += dt;
  world.landmarks?.update(clock.t, climbing()?.share);
  for (const one of drivers) one.crowd.update(dt, one.service.onBoard);
  streamTiles(viewers());
  followNearbyLines();
  followCityStops();
  world.tiles.update(viewers(), S.tiles.buildBudget);
  signalLook.update();
  tramSignalLook?.update(tramLight);
  if (stress) stress.update(dt, { ...players[0].drive.center, h: players[0].drive.h });
  renderer.info.reset(); // counted over the whole frame (post-processing and mirrors draw several passes)
  frameCount++;
  forEachPlayer((_, k) => renderView(dt, layout.views[k]));
  // a screenshot must be read right after the frame is drawn, before the browser clears it (#193)
  if (shotRequest) {
    shotRequest(canvas);
    shotRequest = null;
  }
  hud();
  // the simulated buses (the chosen line and the lines through its tiles), then the timetable of the others
  const simulated = [
    ...fleet.buses.map((b) => ({
      x: b.x,
      y: b.y,
      line: fleetLines[b.dir],
      tram: false,
      take: { line: fleetLines[b.dir], route: fleetRoutes[b.dir], dep: b.dep, s: busBack(b.s), tram: false },
    })),
    ...trams.buses.map((b) => {
      const d = tramDirections[b.dir];
      const back = alongStops(
        b.s - TRAM_SHAPE.bodyLength,
        d.track.stops.map((stop) => stop.s),
        d.gtfsStops,
      );
      return {
        x: b.x,
        y: b.y,
        line: d.line,
        tram: true,
        take: { line: d.line, route: d.route, dep: b.dep, s: back, tram: true },
      };
    }),
  ];
  const skip = new Set([...(nearbyLines?.awake ?? fleetLines), ...tramDirections.map((d) => d.line)]);
  const scheduled = networkBuses(networkRoutes, networkStep, clock.t, S.fleet, skip).map((o) => ({
    ...o,
    take: {
      line: o.line,
      route: o.route,
      dep: o.dep,
      s: o.tram ? o.s - TRAM_SHAPE.bodyLength : busBack(o.s),
      tram: o.tram,
    },
  }));
  const first = players[0];
  const c = first.drive.center;
  const others = players.slice(1).map((one) => ({ ...one.drive.center, h: one.drive.h }));
  minimap.draw(
    { x: c.x, y: c.y, h: first.drive.h },
    first.isWalker ? -1 : first.service.next,
    [...simulated, ...scheduled],
    others,
  );
}

/**
 * Height of the road under another bus where its route goes, on a bridge or under it (m).
 * @param {import('./fleet.js').FleetBus} bus
 */
function fleetBusHeight(bus) {
  const centre = bus.s + S.bus.frontDoorSetback - S.bus.bodyLength / 2;
  return hf.routeHeight(fleet.directions[bus.dir].track, centre);
}

/**
 * The view of the current player in its part of the screen (#51): its camera, the things drawn near it, its
 * lights and shadows, then the HD-2D pass and its mirrors.
 * @param {number} dt @param {import('./split.js').Rect} rect
 */
function renderView(dt, rect) {
  const c = player.drive.center;
  /** @param {number} x @param {number} y */
  const sh = (x, y) => hf.surface(x, y, player.busZ);
  const z = sh(c.x, c.y);
  // debug free flight is the first player's view
  const flight = flying && player === players[0];
  const inside = flight ? null : interiorView();
  const m = CAMS[Math.min(player.camMode, CAMS.length - 1)];
  const walkView = player.walk && !flight ? player.walk : null;
  if (flight) flyCamera(dt);
  else if (walkView) walkerCamera(dt, walkView);
  else if (inside) insideCamera(dt, inside);
  else followCamera(dt, m, sh);
  for (const one of drivers) one.bus.interior.visible = one === player && inside !== null;
  // the vehicle ridden, seen from inside: its room, and for a tram its own open modules
  const room = rideInside?.show(!flight && ridesInside(), daylight) ?? null;
  const riddenTram = room && ride.service && ride.service.fleet === 1 ? ride.service.key : null;
  player.frame.classList.toggle('cabin', inside === 'cabin');
  const seat = flight ? null : carRoom();
  // the pedestrian's camera stands close to it, and to the walls behind it (#205)
  const fov = walkView
      ? eyeView()
        ? S.walk.camera.firstPersonFov
        : atWheel()
          ? S.arcade[seatView() ? 'inside' : 'camera'].fov
          : S.walk.camera.fov
      : inside
        ? insideView(inside).fov
        : m.fov,
    near = room ? S.camera.interiorNear : walkView ? S.walk.camera.near : inside ? S.camera.interiorNear : 1,
    aspect = rect.w / rect.h;
  if (camera.fov !== fov || camera.near !== near || camera.aspect !== aspect) {
    camera.fov = fov;
    camera.near = near;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  sky.position.copy(camera.position);
  // what is drawn nearest to the camera, within a budget, is chosen again for each view
  const cx = camera.position.x,
    cy = -camera.position.z;
  for (const one of drivers) one.crowd.draw(cx, cy);
  otherTrams.draw(
    riddenTram === null
      ? trams.buses
      : [...trams.running].filter(([key]) => key !== riddenTram).map((e) => e[1]),
    tramDirections,
    cx,
    cy,
    (tram) => greetingFlash(tramKey(tram)),
  );
  // the bus that broke down is drawn with the others, as one more line
  const own = missionBus();
  otherBuses.draw(
    own ? [...fleet.buses, own] : fleet.buses,
    own && missionGame?.vehicle ? [...fleetLines, missionGame.vehicle.line] : fleetLines,
    cx,
    cy,
    (x, y, zRef) => hf.surface(x, y, zRef),
    (bus) => (bus === own ? bus.z : fleetBusHeight(bus)),
    (bus) => greetingFlash(busKey(bus)),
  );
  drawWalkers(cx, cy);
  const flashes = heldByPolice() || missionGame?.pursuit?.caught || (missionGame?.pursuit?.siren ?? 0) > 0;
  trafficLook.flashing = !flashes ? -1 : (clock.t * S.arcade.police.flashRate) % 1 < 0.5 ? 0 : 1;
  trafficLook.draw(
    arcade ? [...traffic.vehicles, ...playerCars()] : traffic.vehicles,
    cx,
    cy,
    (x, y, zRef) => hf.surface(x, y, zRef ?? hf.h(x, y)),
    clock.t,
  );
  smoke?.draw(smokePlaces(), clock.t);
  if (missionGame?.search && (!missionGame.lift || searching(missionGame)))
    missionGame.boxes?.draw(missionGame.search, clock.t, daylight?.night ?? 0);
  if (missionGame?.beacons) missionGame.beacons.draw(missionMarks(), clock.t);
  stress?.draw(cx, cy);
  lightView();
  followPrecipitation(inside !== null || room !== null || seat !== null, rect.h);
  // sun and shadows centred on the bus
  sun.target.position.set(c.x, z, -c.y);
  sun.position.copy(tmpV.copy(sunDir).multiplyScalar(400).add(sun.target.position));
  scene.updateMatrixWorld();
  if (inside) player.crowd.drawRiders();
  // the glass as dark as the falling rain or snow around it
  const night = daylight?.night ?? 0;
  // a pedestrian has no windscreen (#205)
  player.glassLook?.show(
    player.wipers.travel,
    (1 - night * (1 - S.weather.precipitation.nightLight)) * (1 - player.tunnelDark * S.wipers.tunnelDim),
  );
  const post = player.post;
  post.mat.uniforms.focus.value = m.focus;
  // no tilt-shift blur from inside the bus
  post.mat.uniforms.blur.value = inside || room || seat ? 0 : m.blur;
  if (seat) post.render(scene, camera, seat, rect, innerHeight, S.arcade.inside.near);
  else if (room) post.render(scene, camera, room, rect, innerHeight, S.ride.inside.near);
  else post.render(scene, camera, inside ? player.bus.interior : null, rect, innerHeight);
  if (inside === 'cabin') {
    // smaller mirrors on a phone, clear of the touch controls (#281)
    const compact = document.body.classList.contains('compact');
    player.mirrors.compact = compact;
    const insideMirror = showsInsideMirror(player.isTram, splitView, compact);
    player.hud.mirrorC.hidden = !insideMirror;
    // the players in turn, so that the frames stay even
    const refresh = (frameCount + players.indexOf(player)) % mirrorInterval === 0;
    player.mirrors.render(
      scene,
      player.bus.body,
      player.bus.interior,
      rect,
      innerHeight,
      insideMirror,
      refresh,
    );
    const rects = player.mirrors.rects(rect.w, rect.h);
    placeFrame(player.hud.mirrorL, rects.left);
    placeFrame(player.hud.mirrorR, rects.right);
    placeFrame(player.hud.mirrorC, rects.inside);
  }
}

/**
 * The buses of the other lines through the loaded tiles drive in the world too (#130): their line files are
 * loaded and each route with departures that day becomes a direction of the fleet.
 * @param {readonly string[]} through ids of the lines @param {string} serviceDay "YYYYMMDD"
 * @param {import('./fleet.js').FleetDirection[]} directions completed in place
 * @param {(route: import('../common/types.js').Route, step: number) => {track: Track, lines: import('./signals.js').RouteStopLine[], limits: Float64Array, ground: Uint8Array}} drivable
 * @param {(file: string) => Promise<import('../common/types.js').LineData>} get
 * @param {(done: number, count: number) => Promise<void>} lineDone after each line: the loading goes on (#201)
 */
async function addOtherLines(through, serviceDay, directions, drivable, get, lineDone) {
  const ids = through.filter((id) => !players.some((one) => one.line.id === id));
  const others = await Promise.all(ids.map((id) => get(`lines/${encodeURIComponent(id)}.json`)));
  for (const [k, other] of others.entries()) {
    lineLooks.set(other.id, { color: other.color, text: other.text_color });
    other.routes.forEach((route, i) => {
      const departures = departuresOf(other, [i], serviceDay).map((d) => toSec(d.time));
      if (!departures.length) return;
      directions.push({ ...drivable(route, other.step), departures, lane: () => 0 });
      fleetLines.push(other.id);
      fleetRoutes.push(i);
    });
    await lineDone(k + 1, others.length);
  }
}

/**
 * The bus lines around the pedestrian (#205): those of the fleet so far, and those that will come near it,
 * read and built while the game runs.
 * @param {import('./lineNetwork.js').NetworkData['lines']} busLines
 * @param {import('./fleet.js').FleetDirection[]} directions of the fleet, with their lines in `fleetLines`
 * @param {string} serviceDay "YYYYMMDD" @param {(file: string) => Promise<import('../common/types.js').LineData>} get
 * @param {(route: import('../common/types.js').Route, step: number) => Generator<void, {track: Track, lines: import('./signals.js').RouteStopLine[], limits: Float64Array, ground: Uint8Array}>} routeSteps
 */
function linesAround(busLines, directions, serviceDay, get, routeSteps) {
  /** @type {NonNullable<typeof nearbyLines>} */
  const around = new NearbyLines(busLines, S.walk.lines, {
    clock: () => performance.now(),
    fetch: (id) => get(`lines/${encodeURIComponent(id)}.json`),
    *build(_, data) {
      /** @type {(import('./fleet.js').FleetDirection & {route?: number})[]} */
      const built = [];
      for (const [route, shape] of data.routes.entries()) {
        const departures = departuresOf(data, [route], serviceDay).map((d) => toSec(d.time));
        if (!departures.length) continue;
        const direction = { ...(yield* routeSteps(shape, data.step)), departures, lane: () => 0, route };
        yield;
        fleet.prepare(direction);
        built.push(direction);
        yield;
      }
      lineLooks.set(data.id, { color: data.color, text: data.text_color });
      return built;
    },
    start(id, built) {
      for (const direction of built) {
        fleet.add(direction);
        fleetLines.push(id);
        fleetRoutes.push(direction.route ?? 0);
      }
    },
  });
  for (const id of new Set(fleetLines))
    around.add(
      id,
      directions.filter((_, k) => fleetLines[k] === id),
    );
  return around;
}

/** Once per frame: the bus lines near the pedestrian run, the far ones sleep; the boards follow (#205). */
function followNearbyLines() {
  if (!walker || !nearbyLines) return;
  if (!nearbyLines.update(walker.drive.center, rideVehicle()?.line ?? null)) return;
  stopBoardsOf();
  if (cityStops) cityStops.at = null;
}

/**
 * The stops of every line around the pedestrian (#205), in the city and on the map: placed again when it has
 * moved, when a line has joined or left, or when a tile has brought its kerbs.
 */
function followCityStops() {
  if (!walker || !cityStops) return;
  const p = S.walk.stops,
    { x, y } = walker.drive.center;
  const moved = cityStops.at ? Math.hypot(cityStops.at.x - x, cityStops.at.y - y) : Infinity;
  if (moved < p.refreshDistance && cityStops.tiles === stream.streamed.size) return;
  if (performance.now() < cityStops.next) return;
  cityStops.next = performance.now() + p.refreshInterval * 1000;
  cityStops.at = { x, y };
  cityStops.tiles = stream.streamed.size;
  const { kerbs } = cityStops;
  // the vehicles of the fleet drive in their lane: the kerb is on the right of their own track
  const params = { ...S.world, laneOffset: 0, bodyWidth: S.bus.bodyWidth };
  const poles = polesAround(
    departureDirections.filter((direction) => direction.departures.length),
    x,
    y,
    p.radius,
    (track, stop) => placeStop(track, stop, kerbs, params),
    S.world.stopMerge,
  ).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  /** @param {string} line */
  const look = (line) => lineLooks.get(line) ?? { color: '#808080', text: '#ffffff' };
  cityStops.look.show(
    poles.map((pole) => ({
      ...pole,
      z: hf.h(pole.shelterX, pole.shelterY) + (pole.tram ? S.trams.platformHeight : 0),
      // the platforms have their own shelters (#187); a narrow sidewalk only has room for the pole
      shelter:
        !pole.tram && !shelterProbes({ ...pole, kerb: true }).some((at) => world.index.hitWithin(...at, 0)),
      badges: pole.lines.map((id) => ({ id, ...look(id) })),
    })),
  );
  minimap.setCityStops({
    near: poles,
    far: cityStops.all.filter((stop) => Math.hypot(stop.x - x, stop.y - y) > p.radius),
    look,
  });
}

/**
 * Whether a point lies on a loaded tile.
 * @param {{x0: number, y0: number, size: number}} tileIndex @param {Map<string, unknown>} tiles
 */
function tileLoaded(tileIndex, tiles) {
  /** @param {number} x @param {number} y */
  return (x, y) =>
    tiles.has(
      Math.floor((x - tileIndex.x0) / tileIndex.size) + '_' + Math.floor((y - tileIndex.y0) / tileIndex.size),
    );
}

/**
 * The routes of the tram lines through the loaded tiles (#140), on their rail tracks, with their stops at
 * the platforms and their tram signals.
 * @param {import('./lineNetwork.js').NetworkData} network @param {import('./tram.js').TracksData} tracks
 * @param {(x: number, y: number) => boolean} inside whether a point is on the part of the world they run in
 * @param {string} serviceDay @param {(path: string) => Promise<any>} get
 * @returns {Promise<TramDirection[]>}
 */
async function tramRoutes(network, tracks, inside, serviceDay, get) {
  const ids = new Set(network.lines.filter((l) => l.mode === 'tram').map((l) => l.id));
  const through = linesThrough(network, inside).filter((id) => ids.has(id));
  /** @type {import('../common/types.js').LineData[]} */
  const datas = await Promise.all(
    through.map(
      (id) => players.find((one) => one.line.id === id)?.line ?? get(`lines/${encodeURIComponent(id)}.json`),
    ),
  );
  /** @type {TramDirection[]} */
  const out = [];
  for (const data of datas) {
    lineLooks.set(data.id, { color: data.color, text: data.text_color });
    data.routes.forEach((route, i) => {
      const departures = departuresOf(data, [i], serviceDay).map((d) => toSec(d.time));
      const bare = departures.length ? railOf(tracks, data, i, []) : null;
      if (!bare) return;
      const fronts = tramStopsOf(tracks, bare.track, data.id, i, route.stops);
      // the timetable of each stop, at the place where the front of the tram stops
      const stops = route.stops.map((stop, k) => ({ ...stop, s: fronts[k].front }));
      const rail = new Track({ ...route, pts: trackPoints(bare.track), stops }, data.step);
      const tramLines = tramStopLines(
        rail,
        signals.junctions,
        S.tramSignals.poleSetback,
        S.tramSignals.rejoinGap,
      );
      out.push({
        track: rail,
        departures,
        lane: () => 0,
        limits: bare.limits,
        lines: tramLines.map((l) => ({ s: l.s, group: l.group, phase: /** @type {0} */ (0) })),
        tramLines,
        line: data.id,
        route: i,
        gtfsStops: route.stops.map((stop) => stop.s),
        waits: fronts.map((stop) => stop.wait),
        sides: fronts.map((stop) => stop.side),
      });
    });
  }
  return out;
}

/** The points [x, y, z, ...] of a track. @param {Track} track */
function trackPoints(track) {
  /** @type {number[]} */
  const pts = [];
  for (let i = 0; i < track.n; i++) pts.push(track.x[i], track.y[i], track.z[i]);
  return pts;
}

/**
 * Put an HTML frame over a screen rectangle.
 * @param {HTMLElement} el @param {{x: number, y: number, w: number, h: number}} r
 */
function placeFrame(el, r) {
  Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
}

/** The view from inside the bus currently selected, or null for an exterior camera. */
function interiorView() {
  return player.camMode >= CAMS.length ? INTERIOR[player.camMode - CAMS.length] : null;
}

/**
 * Automatic yaw and pitch of the current view (start and end of a mouse drag). The views from inside turn
 * in the frame of the vehicle (yaw 0 straight ahead), like the head of the driver (#174).
 */
function autoView() {
  const inside = interiorView();
  return inside
    ? { yaw: 0, pitch: insideView(inside).pitch }
    : { yaw: player.camYaw, pitch: CAMS[player.camMode].pitch };
}

/**
 * Camera at an eye inside the bus, moving with the body (slope and roll), looking ahead or where the mouse
 * turned it.
 * @param {number} dt @param {(typeof INTERIOR)[number]} id
 */
function insideCamera(dt, id) {
  const eye = eyePosition(insideView(id), player.shape);
  player.bus.group.updateMatrixWorld();
  const p = player.bus.body.localToWorld(tmpV.set(eye.x, eye.y, eye.z));
  // the view turned with the mouse keeps its angle to the vehicle when it turns (#174)
  const view = player.orbit.view(dt, 0, insideView(id).pitch);
  const look = lookTarget({ x: p.x, y: -p.z, z: p.y }, player.drive.h + view.yaw, view.pitch);
  player.hud.camReset.hidden = player.orbit.state === 'auto';
  camera.position.copy(p);
  camera.lookAt(look.x, look.z, -look.y);
  // keep the exterior cameras turned with the bus for when the player switches back
  player.camYaw = player.drive.h;
}

/**
 * Camera following the bus in the current camera mode, or orbiting it after a mouse drag.
 * @param {number} dt @param {(typeof CAMS)[number]} m @param {(x: number, y: number) => number} sh
 */
function followCamera(dt, m, sh) {
  const c = player.drive.center;
  let dy = player.drive.h - player.camYaw;
  while (dy > Math.PI) dy -= 2 * Math.PI;
  while (dy < -Math.PI) dy += 2 * Math.PI;
  player.camYaw += dy * (1 - Math.exp(-dt / m.followTime));
  const view = player.orbit.view(dt, player.camYaw, m.pitch);
  const D = m.distance * player.zoom;
  const tx = c.x + Math.cos(player.drive.h) * m.ahead,
    ty = c.y + Math.sin(player.drive.h) * m.ahead;
  const tz = sh(tx, ty) + S.camera.targetHeight;
  const cx = tx - Math.cos(view.yaw) * Math.cos(view.pitch) * D,
    cy = ty - Math.sin(view.yaw) * Math.cos(view.pitch) * D;
  const high = tz + Math.sin(view.pitch) * D;
  const floor = inTunnel(c.x, c.y, player.busZ);
  // in a tunnel the camera stays under the vault and out of the rock (#175)
  const place =
    floor === null
      ? { x: cx, y: cy, z: Math.max(high, hf.h(cx, cy) + S.camera.groundClearance) }
      : cameraInTunnel(
          { x: tx, y: ty, floor },
          { x: cx, y: cy, z: high },
          (x, y) => ({ floor: hf.tunnelAt(x, y), ground: hf.h(x, y) }),
          S.tunnels,
          S.camera.groundClearance,
        );
  if (floor === null && view.pitch < S.camera.underBridge.maxPitch) passUnderBridge(dt, place);
  player.hud.camReset.hidden = player.orbit.state === 'auto';
  camera.position.set(place.x, place.z, -place.y);
  camera.lookAt(tx, tz, -ty);
}

/**
 * Move the place of the exterior camera under the bridge that would hide the vehicle, and back to its
 * usual place after it, both eased.
 * @param {number} dt @param {{x: number, y: number, z: number}} place changed in place
 */
function passUnderBridge(dt, place) {
  const p = S.camera.underBridge;
  const { x, y } = player.drive.center;
  const vehicle = { x, y, z: player.busZ, h: player.drive.h, half: player.length / 2 };
  const reach = Math.hypot(place.x - x, place.y - y) + vehicle.half + p.lookAhead;
  const cover = coversNear(
    [
      { decks: railDecks, depth: S.railway.deckDepth, edge: S.railway.deckKerb },
      { decks: hf.decks, depth: DECK_DEPTH, edge: S.world.bridgeParapet },
    ],
    vehicle,
    reach,
  );
  const inBuilding = (/** @type {number} */ bx, /** @type {number} */ by) => world.index.hitWithin(bx, by, 0);
  const under = cover && cameraUnderBridge(vehicle, place, cover, inBuilding, p);
  const shift = player.bridgeShift;
  const ease = 1 - Math.exp(-dt / p.time);
  for (const axis of /** @type {const} */ (['x', 'y', 'z'])) {
    shift[axis] += ((under ? under[axis] - place[axis] : 0) - shift[axis]) * ease;
    place[axis] += shift[axis];
  }
  // a change of view while the camera is away must not send it under the ground
  place.z = Math.max(place.z, hf.h(place.x, place.y) + p.sightHeight);
}

/** Debug free flight: arrows / ZQSD move, Space / X rise and sink, Shift goes faster. @param {number} dt */
function flyCamera(dt) {
  // any player's driving keys fly the camera
  const held = (/** @type {keyof Player['keys']} */ input) => players.some((one) => one.keys[input]);
  fly.update(
    {
      forward: held('up'),
      back: held('down'),
      left: held('left'),
      right: held('right'),
      up: flyKeys.up,
      down: flyKeys.down,
      fast: flyKeys.fast,
    },
    dt,
    (x, y) => hf.h(x, y),
  );
  const look = fly.target;
  player.hud.camReset.hidden = true;
  camera.position.set(fly.x, fly.z, -fly.y);
  camera.lookAt(look.x, look.z, -look.y);
}

/**
 * Floor height of the tunnel a vehicle at height z is driving in at (x, y), null in the open.
 * @param {number} x @param {number} y @param {number} z
 */
function inTunnel(x, y, z) {
  const floor = hf.tunnelAt(x, y);
  return floor !== null && Math.abs(floor - z) < S.world.deckCatch ? floor : null;
}

/** Sky, fog and lights for the sun and the moon over Grenoble at the time of the game (#55). */
function updateDaylight() {
  const [latitude, longitude] = player.lineIndex.origin;
  const now = skyAt(parisToUtc(gameDate, clock.t + lightShift), latitude, longitude);
  const look = cloudySky(skyLook(now.sun, now.moon, now.moonLit, S.daylight), weather, S.weather);
  sunElevation = now.sun.elevation;
  const srgb = THREE.SRGBColorSpace;
  fogColor.setRGB(...look.horizon, srgb);
  /** @type {THREE.Fog} */ (scene.fog).color.copy(fogColor);
  sky.material.uniforms.top.value.setRGB(...look.skyTop, srgb);
  sky.material.uniforms.mid.value.setRGB(...look.skyMiddle, srgb);
  world.water.uniforms.skyTop.value.setRGB(...look.skyTop, srgb);
  world.water.uniforms.skyMid.value.setRGB(...look.skyMiddle, srgb);
  hemi.color.setRGB(...look.ambientSky, srgb);
  hemi.groundColor.setRGB(...look.ambientGround, srgb);
  sun.color.setRGB(...look.light.colour, srgb);
  sunDir.set(...towards(look.light));
  // the city is dark when the cable car leaves (ADR 0027)
  const lit = look.night * (climbing()?.light ?? 1);
  world.setNight(lit);
  setBillboardLight(look.billboard);
  trafficLook.setNight(lit);
  setBusLights(look.night * S.lights.vehicleLightGlow);
  daylight = look;
}

/** Light of the sky and the sun at the last daylight update (#55), for each view @type {ReturnType<typeof skyLook> | null} */
let daylight = null;

/**
 * The lights of the current player's view: the tunnel it drives in lights it, not the sky (#175), and the
 * street lamps nearest to it light the scene at night.
 */
function lightView() {
  const look = daylight;
  if (!look) return;
  hemi.intensity = look.ambientIntensity * clouds.sky * daylightShare(player.tunnelDark, S.tunnels);
  sun.intensity = look.light.intensity * clouds.sun * (1 - player.tunnelDark);
  const c = player.drive.center;
  const near = world.lamps.nearest(c.x, c.y, lampLights.length);
  lampLights.forEach((light, i) => {
    const place = near[i];
    // the farther lamp fades out before its light moves to another lamp
    const fade = place
      ? Math.max(0, 1 - Math.hypot(place[0] - c.x, place[1] - c.y) / S.lights.realLightFade)
      : 0;
    light.intensity = look.night * S.lights.realLightIntensity * fade;
    if (place) light.position.set(place[0], hf.h(place[0], place[1]) + S.lights.lampHeight - 0.5, -place[1]);
  });
}

let lastHud = 0;
function hud() {
  const now = performance.now();
  if (now - lastHud < 100) return;
  lastHud = now;
  updateDaylight();
  if (debug) debugPanel();
  forEachPlayer((one) => (one.isWalker ? walkerHud() : playerHud()));
}

/** The HUD of the current player: clock, speed, SAE, dashboard and synoptic. */
function playerHud() {
  player.hud.clk.textContent = hms(player.time(clock.t));
  player.hud.spd.textContent = String(Math.round(Math.abs(player.drive.v) * 3.6));
  if (player.rail) tramHud(player.rail);
  else busHud();
  const c = player.drive.center;
  player.hud.alt.textContent = Math.round(player.busZ) + ' m';
  const sl =
    slopeAlong((x, y) => underPlayer(x, y, player.busZ), c.x, c.y, player.drive.h, player.busZ, 10, S.drive) *
    100;
  player.hud.slope.textContent = (sl > 0 ? '+' : '') + sl.toFixed(1) + ' %';
  const st = player.track.stops[player.service.next];
  const request = player.service.request;
  player.hud.saeAlight.classList.toggle('on', request.alight > 0);
  player.hud.saeBoard.classList.toggle('on', request.board > 0);
  player.hud.saeOnBoard.textContent = t('game.onBoard', { count: player.service.onBoard });
  player.hud.doorsState.textContent = t('game.doors.' + player.doors.state);
  player.hud.doorsState.className = 'doors ' + player.doors.state;
  player.hud.cabSpeed.textContent = String(Math.round(Math.abs(player.drive.v) * 3.6));
  player.hud.cabStop.classList.toggle('on', request.alight > 0);
  player.hud.cabDoors.classList.toggle('on', !player.doors.closed);
  if (st) {
    player.hud.saeStop.textContent = st.name;
    const next = player.service.next;
    const { along, front } = stopDistances();
    const remaining = along(next) - front;
    player.hud.saeDist.textContent = saeDistance(remaining);
    player.hud.saeSched.textContent = t('game.scheduled', { time: hm(player.sched(st)) });
    const late = positionGap({
      index: next,
      now: player.time(clock.t),
      previous: next > 0 ? player.sched(player.track.stops[next - 1]) : null,
      next: player.sched(st),
      remaining,
      length: next > 0 ? along(next) - along(next - 1) : 0,
    });
    showSaeDelta(late);
  } else {
    player.hud.saeStop.textContent = t('game.terminus');
    player.hud.saeDist.textContent = '';
    player.hud.saeSched.textContent = '';
    player.hud.saeDelta.textContent = '';
  }
  player.hud.trDone.style.width = (player.progress / player.track.length) * 100 + '%';
  player.hud.trBus.style.left = (player.progress / player.track.length) * 100 + '%';
  player.track.stops.forEach((s, i) => {
    player.stopMarks[i].className =
      'st' + (s.served ? ' ok' : s.missed ? ' miss' : i === player.service.next ? ' nx' : '');
  });
}

/** The distance to the next stop on the SAE, to 10 m, in km beyond 1 km. @param {number} metres */
function saeDistance(metres) {
  const d = Math.max(0, metres);
  return d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m';
}

/** The gap to the timetable on the SAE: on time, late or early, coloured past the tolerance. @param {number} late s */
function showSaeDelta(late) {
  const e = player.hud.saeDelta;
  const shown = S.gameplay.saeDeltaThreshold,
    coloured = S.gameplay.onTimeTolerance;
  e.textContent =
    late > shown
      ? t('game.late', { delta: delta(late) })
      : late < -shown
        ? t('game.early', { delta: delta(late) })
        : t('game.onTime');
  e.className = late > coloured ? 'late' : late < -coloured ? 'early' : '';
}

// ------------------------------------------------------------------ debug (?debug or settings, src/hd2d/debug.js)
/** Distance along the route of the front door when the bus stands at a stop. */
const doorAhead = () => player.shape.bodyLength - player.shape.rearOverhang - player.shape.frontDoorSetback;

/** Place the bus with its front door at stop `i`. @param {number} i */
function placeAtStop(i) {
  player.jumped = true;
  if (player.isTram) placeTram(player.tramStopList[i].front);
  else placeOnRoute(Math.max(0, player.track.stops[i].s - doorAhead()));
  player.service.reset(player.progress);
  player.doors.reset();
  toast(t('debug.teleported', { stop: player.track.stops[i].name }));
}

/**
 * Move the bus anywhere: its centre at (x, y), heading `h` (by default its own); refused where a building or
 * the water touches it, unless collisions are off (K). Returns whether the bus moved.
 * @param {number} x @param {number} y @param {number} [h]
 */
function teleport(x, y, h = player.drive.h) {
  if (player.walk) return teleportWalker(player.walk, x, y, h);
  const before = { x: player.drive.x, y: player.drive.y, h: player.drive.h, z: player.busZ };
  player.drive.placeCentre(x, y, h);
  // on a bridge the deck wins over the ground below (within reach of the ground height)
  player.busZ = hf.surface(x, y, hf.h(x, y));
  if (player.drive.blocked(obstacles(solid, hf, () => player.busZ, ghost))) {
    player.drive.place(before.x, before.y, before.h);
    player.busZ = before.z;
    toast(t('debug.blocked'), 'bad');
    return false;
  }
  player.jumped = true;
  player.progress = nearest(x, y, 0, 0).s;
  player.camYaw = player.drive.h;
  player.service.reset(player.progress);
  player.doors.reset();
  const st = player.track.stops[player.service.next];
  toast(t('debug.moved', { stop: st ? st.name : t('game.terminus') }));
  return true;
}

/**
 * Minimap click in debug mode (#180): a tram goes to the nearest point of its rails, a bus onto the
 * right-hand lane of the nearest road, heading with the traffic; with no road in reach it stays put.
 * @param {number} x @param {number} y
 */
function pickPlace(x, y) {
  if (!debug) return;
  if (player.rail || player.walk) return void teleport(x, y);
  const reach = S.debug.pickReach;
  const spot = laneSpot(pickLanes, x, y, reach, pickSizes);
  if (spot) teleport(spot.x, spot.y, spot.h);
  else toast(t('debug.noRoad', { reach }), 'bad');
}

// ------------------------------------------------------------------ defect reports (#193)
/** The defect being reported: place, view and screenshot, filled when the window opens. */
let reportDraft = /** @type {import('./reports.js').Report | null} */ (null);

/** Open the report window for the current view, with a screenshot of it. */
function openReport() {
  const box = /** @type {HTMLDialogElement} */ ($('reportBox'));
  if (box.open) return;
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const x = camera.position.x,
    y = -camera.position.z;
  // the place: where the view meets the ground ahead, or under the camera when it looks up
  const reach = dir.y < -0.05 ? Math.min(200, (camera.position.y - hf.h(x, y)) / -dir.y) : 0;
  const px = x + dir.x * reach,
    py = y - dir.z * reach;
  reportDraft = {
    kind: 'other',
    text: '',
    x: Math.round(px * 10) / 10,
    y: Math.round(py * 10) / 10,
    z: Math.round(hf.h(px, py) * 10) / 10,
    eye: eyeOf(camera.position, dir, hf.h(x, y)),
    line: player.line.id,
    route: P.route,
    vehicle: player.isTram ? 'tram' : P.bus,
  };
  // a patrol report waiting for its screenshot gets it as well (#224)
  const waiting = shotRequest;
  shotRequest = (source) => {
    waiting?.(source);
    if (reportDraft) reportDraft.shot = reportShot(source);
  };
  const kinds = /** @type {HTMLSelectElement} */ ($('reportKind'));
  if (!kinds.options.length)
    for (const kind of REPORT_KINDS) kinds.add(new Option(t('report.kinds.' + kind), kind));
  kinds.value = 'other';
  const text = /** @type {HTMLTextAreaElement} */ ($('reportText'));
  text.value = '';
  text.placeholder = t('report.text');
  $('reportPlace').textContent = t('report.place', { x: Math.round(px), y: Math.round(py) });
  releaseKeys();
  // the report window needs the mouse (#205)
  mouseLook.release();
  box.showModal();
  text.focus();
}

/** Send the report (or keep it in the browser) when the window closes with "send". */
async function closeReport() {
  const box = /** @type {HTMLDialogElement} */ ($('reportBox'));
  const draft = reportDraft;
  reportDraft = null;
  if (box.returnValue !== 'send' || !draft) return;
  draft.kind = /** @type {import('./reports.js').Report['kind']} */ (
    /** @type {HTMLSelectElement} */ ($('reportKind')).value
  );
  draft.text = /** @type {HTMLTextAreaElement} */ ($('reportText')).value.trim();
  if (await sendReport((url, init) => fetch(url, init), draft)) {
    const stored = await reportsOnServer();
    toast(t('report.sent', { id: stored.at(-1)?.id ?? '?' }), 'info');
  } else toast(t('report.kept', { id: keepReport(storage(), draft, new Date()).id ?? '?' }), 'info');
  void loadReportMarks();
}

/** The reports written by the local server, none on a static site. */
async function reportsOnServer() {
  try {
    const reply = await fetch('reports/defects.json', { cache: 'no-store' });
    return reply.ok ? /** @type {import('./reports.js').Report[]} */ (await reply.json()) : [];
  } catch {
    return [];
  }
}

/** Show every report on the minimap in debug mode. */
async function loadReportMarks() {
  const all = [...(await reportsOnServer()), ...localReports(storage())];
  if (debug) minimap.marks = all.map((r) => ({ x: r.x, y: r.y }));
}

/** Download the reports kept in the browser, to hand them over without a local server. */
function exportReports() {
  const list = localReports(storage());
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(list, null, 1)], { type: 'application/json' }));
  link.download = 'defects.json';
  link.click();
  URL.revokeObjectURL(link.href);
  toast(t('report.exported', { count: list.length }), 'info');
}

/**
 * Screenshot of a report: the frame just drawn, at most 640 px wide, as a JPEG data URL.
 * @param {HTMLCanvasElement} source
 */
function reportShot(source) {
  const width = Math.min(640, source.width);
  const shot = document.createElement('canvas');
  shot.width = width;
  shot.height = Math.round((source.height * width) / source.width);
  /** @type {CanvasRenderingContext2D} */ (shot.getContext('2d')).drawImage(
    source,
    0,
    0,
    shot.width,
    shot.height,
  );
  return shot.toDataURL('image/jpeg', 0.7);
}

// ------------------------------------------------------------------ patrol mode (#224)
/** the reports of the patrol (?auto&patrol): its sensors read the first player's vehicle at each step */
const patrolLog = P.auto && P.patrol ? new PatrolLog(S.patrol) : null;
/** what the sensors read at the step before @type {import('./patrol.js').PatrolSample | null} */
let patrolBefore = null;
/** new defects waiting for the next frame and its screenshot @type {{reading: import('./patrol.js').Reading, sample: import('./patrol.js').PatrolSample}[]} */
const patrolPending = [];

/**
 * Read the sensors on the current player's vehicle at a simulation step, so that a fast-forward (`ff=`,
 * `fast=`) is sensed as well, and keep each new defect for the next frame.
 */
function patrolSense() {
  if (!patrolLog) return;
  const { x, y, h } = player.drive;
  const surfaces = [hf.h(x, y), hf.deckAt(x, y), hf.tunnelAt(x, y)].filter((z) => z !== null);
  const sample = {
    x,
    y,
    h,
    z: player.busZ,
    ...bodyPose(),
    surfaces,
    held: player.trafficWait,
    offRoute: player.offT,
    bumps: player.collisions,
  };
  for (const reading of sensorReadings(sample, patrolBefore, S.patrol))
    if (patrolLog.accept(reading, x, y)) patrolPending.push({ reading, sample });
  patrolBefore = sample;
}

/** Send the defects found since the last frame with the view of this one, and show where the patrol is. */
function patrolReport() {
  const one = players[0];
  document.body.dataset.patrol = JSON.stringify({
    progress: Math.round(one.progress),
    length: Math.round(one.track.length),
    reports: patrolLog?.spots.length ?? 0,
    // the autopilot does not serve the terminus: the run ends where its route does
    done: one.finished || one.progress >= one.track.length - S.patrol.arrivalMargin,
  });
  // a report window waiting for its screenshot keeps it
  if (!patrolPending.length || shotRequest) return;
  const found = patrolPending.splice(0);
  shotRequest = (source) => void sendPatrolReports(found, one, reportShot(source));
}

/**
 * Send the reports of the sensors that fired (or keep them in the browser). A defect still in view gets
 * the screenshot and the eye of the frame just drawn, one left behind during a fast-forward a view from
 * above its spot.
 * @param {{reading: import('./patrol.js').Reading, sample: import('./patrol.js').PatrolSample}[]} found
 * @param {Player} one @param {string} shot
 */
async function sendPatrolReports(found, one, shot) {
  const eye = eyeOf(
    camera.position,
    camera.getWorldDirection(new THREE.Vector3()),
    hf.h(camera.position.x, -camera.position.z),
  );
  const here = one.drive;
  for (const { reading, sample } of found) {
    const inView = Math.hypot(sample.x - here.x, sample.y - here.y) < S.patrol.shotReach;
    /** @type {import('./reports.js').Report} */
    const report = {
      kind: 'other',
      text: patrolText(reading),
      x: sample.x,
      y: sample.y,
      z: sample.z,
      eye: inView ? eye : spotEye(sample, S.patrol),
      line: one.line.id,
      route: one.seat.route,
      vehicle: one.isTram ? 'tram' : one.seat.bus,
      ...(inView ? { shot } : {}),
    };
    if (!(await sendReport((url, init) => fetch(url, init), report)))
      keepReport(storage(), report, new Date());
  }
}

$('reportBox').addEventListener('close', () => void closeReport());
$('reportExport').addEventListener('click', exportReports);

/** @param {boolean} on */
function setFlying(on) {
  flying = on;
  if (on) {
    const dir = camera.getWorldDirection(new THREE.Vector3());
    fly.start(
      camera.position.x,
      -camera.position.z,
      camera.position.y,
      Math.atan2(-dir.z, dir.x),
      -Math.asin(dir.y),
    );
  } else player.orbit.snap();
  toast(t(on ? 'debug.flyOn' : 'debug.flyOff'));
}

/** Show or hide what the debug mode adds to the screen. @param {boolean} on */
function showDebug(on) {
  $('debug').hidden = !on;
  if (on) void loadReportMarks();
  else minimap.marks = missionMarks();
  toast(t(on ? 'debug.on' : 'debug.off'), 'info');
}

/**
 * Switch the debug mode during the game and remember it in the settings; leaving it lands the free
 * flight and gives back the collisions and the normal driving.
 * @param {boolean} on
 */
function setDebug(on) {
  debug = on;
  if (on) debugUsed = true;
  if (!on) {
    if (flying) setFlying(false);
    ghost = false;
    flyKeys.up = flyKeys.down = flyKeys.fast = false;
    if (!player.isWalker) player.drive.tune(player.driveParams);
  }
  preferences.debug = on;
  savePreferences(storage(), preferences);
  showDebug(on);
}

/** Debug keys; returns true when the key was used. @param {KeyboardEvent} e */
function debugKey(e) {
  const is = (/** @type {import('../common/keys.js').Action} */ action) => isAction(action, e.code, bindings);
  if (is('turbo')) {
    flyKeys.fast = true;
    // a pedestrian runs with the same key instead (#205)
    if (!player.isWalker) player.drive.tune(turboDrive(player.driveParams, S.debug));
  } else if ((is('nextStop') || is('previousStop')) && !walker) {
    // every player of a split-screen game, to try its end quickly (#51)
    forEachPlayer(() =>
      placeAtStop(
        stepStop(
          player.track.stops,
          player.progress - player.shape.rearOverhang + doorAhead(),
          is('nextStop') ? 1 : -1,
        ),
      ),
    );
  } else if (is('laterLight') || is('earlierLight')) {
    lightShift += (is('laterLight') ? 1 : -1) * S.debug.timeStep;
    updateDaylight();
    toast(t('debug.lightTime', { time: hm(clock.t + lightShift) }));
  } else if (is('ghost')) {
    ghost = !ghost;
    toast(t(ghost ? 'debug.ghostOn' : 'debug.ghostOff'));
  } else if (is('fly')) setFlying(!flying);
  else if (is('report') && !e.repeat) {
    e.preventDefault();
    openReport();
  } else if (is('flyUp')) flyKeys.up = true;
  else if (is('flyDown')) flyKeys.down = true;
  else if (is('land') && flying) {
    // the bus lands below the camera, facing where the camera looks
    if (teleport(fly.x, fly.y, fly.yaw)) setFlying(false);
  } else return false;
  return true;
}

/** @param {KeyboardEvent} e */
function debugKeyUp(e) {
  if (isAction('turbo', e.code, bindings)) {
    flyKeys.fast = false;
    if (!player.isWalker) player.drive.tune(player.driveParams);
  }
  if (isAction('flyUp', e.code, bindings)) flyKeys.up = false;
  if (isAction('flyDown', e.code, bindings)) flyKeys.down = false;
}

function debugPanel() {
  const c = player.drive.center,
    water = hf.waterLevel(c.x, c.y),
    heard = passing?.[players.indexOf(player)];
  const figures = {
    x: c.x.toFixed(1),
    y: c.y.toFixed(1),
    s: player.progress.toFixed(0),
    ground: hf.h(c.x, c.y).toFixed(1),
    water: water === null ? t('debug.noWater') : water.toFixed(1) + ' m',
    fps: Math.round(fps),
    calls: renderer.info.render.calls,
    triangles: Math.round(renderer.info.render.triangles / 1000),
    models: (stress?.shown.models ?? 0) + otherBuses.shown,
    buses: fleet.buses.length,
    tiles: world.tiles.count,
    sun: sunElevation.toFixed(1),
    lever: player.lever.toFixed(2),
    traffic: traffic.vehicles.length,
    walkers: walkers.people.length,
    sprites: (stress?.shown.sprites ?? 0) + (player.isWalker ? 0 : player.crowd.pool.geometry.instanceCount),
    heard: heard?.heard ?? 0,
    nearest: heard?.heard ? heard.nearest.distance.toFixed(0) : '-',
    doppler: (heard?.heard ? heard.nearest.factor : 1).toFixed(3),
  };
  const info = $('debugInfo');
  // a compact HUD (phone) shows one short line of figures, the whole panel stays in the tooltip (#281)
  const full = t('debug.panel', figures);
  info.textContent = document.body.classList.contains('compact') ? t('debug.panelShort', figures) : full;
  info.title = full;
}

// ------------------------------------------------------------------ gamepads (#51)
/** state of each gamepad at the last frame, by browser index @type {Map<number, import('../common/gamepad.js').PadState>} */
const padsBefore = new Map();
/** player of each gamepad, by browser index @type {Map<number, number>} */
let padOwners = new Map();

/** Gamepads in the standard layout connected now, by browser index. */
function connectedPads() {
  /** @type {Map<number, import('../common/gamepad.js').PadState>} */
  const pads = new Map();
  for (const gamepad of navigator.getGamepads?.() ?? []) {
    const state = padState(gamepad);
    if (gamepad && state) pads.set(gamepad.index, state);
  }
  return pads;
}

/** Read every gamepad and hand it to its player: actions, pedals and wheel, view on the right stick. */
function pollPads(/** @type {number} */ dt) {
  const pads = connectedPads();
  const owners = assignPads(padOwners, [...pads.keys()], players.length, seats.length);
  players.forEach((one, k) => {
    const had = [...padOwners.values()].includes(k),
      has = [...owners.values()].includes(k);
    if (had !== has) withPlayer(k, () => showControls(has));
    one.padInput = null;
  });
  padOwners = owners;
  for (const [index, pad] of pads) {
    const before = padsBefore.get(index) ?? null;
    padsBefore.set(index, pad);
    const k = owners.get(index);
    if (k === undefined || reportOpen()) continue;
    withPlayer(k, () => usePad(before, pad, dt));
  }
  for (const index of [...padsBefore.keys()]) if (!pads.has(index)) padsBefore.delete(index);
}

/**
 * The current player's gamepad: actions on the buttons that went down, pedals and wheel, view.
 * @param {import('../common/gamepad.js').PadState | null} before @param {import('../common/gamepad.js').PadState} pad
 * @param {number} dt
 */
function usePad(before, pad, dt) {
  const { pressed, released } = padChanges(before, pad, padBindings);
  for (const action of pressed) {
    // running is read with the left stick, below
    if (action === 'run') continue;
    const choice =
      terminusScreen && terminusChoice(action, terminusScreen.accept !== null, Boolean(terminusScreen.again));
    if (choice === 'accept') terminusScreen?.accept?.();
    else if (choice === 'again') terminusScreen?.again?.();
    else if (choice === 'menu') location.href = 'index.html';
    // the back button leaves for the menu from the pause screen, and does nothing while playing (owner, 2026-12-21)
    else if (action === 'menu' && !paused) continue;
    // the horn and the stop request share a button: each player has only one of them (runAction)
    else runAction(action, false);
  }
  if (released.includes('horn')) sound().hornStop();
  const stick = padWalk(pad, S.gamepad);
  player.padInput = paused
    ? null
    : player.walk && !atWheel()
      ? stick.move
      : padDrive(pad, padBindings, S.gamepad);
  // on a board, the stick goes from piece to piece
  const choosing = atBoard();
  if (choosing) padPieces = { ...stick.move, left: Math.max(0, -stick.turn), right: Math.max(0, stick.turn) };
  const look = padLook(pad, S.gamepad);
  // the left stick walks and turns the pedestrian; the right stick turns the camera around it, or around the
  // vehicle it rides, and tilts it, at the turn rate pushed fully; at eye level it turns the walker (#205)
  if (player.walk && !flying && !paused) {
    padRun = padRunning(
      padRun,
      pressed.includes('run'),
      stick.turn !== 0 || stick.move.up !== 0 || stick.move.down !== 0,
    );
    const turned = lookingWalk(player.walk);
    if (!choosing && !atWheel() && (!aboard() || insideRide)) turned.turn(-stick.turn, dt);
    if (eyeView()) turned.turn(-look.x, dt);
    else if (atWheel()) turnCarView(-look.x * S.walk.turnRate * dt);
    else viewYaw -= look.x * S.walk.turnRate * dt;
    const range = pitchRange(eyeView() || seatView(), S.walk.camera);
    player.lookPitch = lookMove(0, look.y, player.lookPitch, S.walk.turnRate * dt, range).pitch;
  } else if ((look.x || look.y) && !flying) {
    const auto = autoView();
    player.orbit.drag(
      look.x * S.gamepad.lookSpeed * dt,
      look.y * S.gamepad.lookSpeed * dt,
      auto.yaw,
      auto.pitch,
    );
  }
}

/** Whether the defect report box (#193) or the take-over question (#218) is open: it takes the controls. */
function reportOpen() {
  return ['reportBox', 'takeOverBox'].some((id) => /** @type {HTMLDialogElement} */ ($(id)).open);
}

/** Whether the current player plays with a gamepad. */
function padInUse() {
  return [...padOwners.values()].includes(players.indexOf(player));
}

/** Help bar of the keyboard, or of the gamepad while one is connected. */
function showControls(/** @type {boolean} */ pad) {
  showHelp(pad);
  if (pad) toast(t('toast.gamepad'));
}

/**
 * Help bar of the keys: of the keyboard or, while one is connected, of the gamepad for one player; of both
 * keyboard players with more (#51).
 * @param {boolean} pad
 */
function showHelp(pad) {
  const help = $('keys');
  // a tram cannot leave its rails: no key to put it back on the route, nor a route guidance to show; it
  // has no turn signals either (owner, 2026-12-21)
  const wheel = carDriven?.bus ? 'missionBus' : missionGame?.pursuit ? 'missionPolice' : 'car';
  const kind = atWheel() ? wheel : arcade ? 'arcade' : walker ? 'walk' : player.isTram ? 'tram' : '';
  const solo = kind ? `game.${kind}${pad ? 'PadKeys' : 'Keys'}` : pad ? 'game.padKeys' : 'game.keys';
  help.dataset.i18nHtml = players.length > 1 ? 'game.seatKeys' : solo;
  help.innerHTML = t(help.dataset.i18nHtml);
}
showHelp(false);

// ------------------------------------------------------------------ loop
let last = performance.now(),
  acc = 0;
const STEP = 1 / S.simulation.stepsPerSecond;
/** @param {number} t */
function frame(t) {
  requestAnimationFrame(frame);
  const el = Math.min(0.1, (t - last) / 1000);
  if (el > 0) fps += (1 / el - fps) * 0.05;
  last = t;
  if (!running) return;
  pollPads(el);
  if (walker && !paused) lookAround(walker);
  if (!paused) {
    // the autopilot may run the simulation faster than the clock (?auto&fast=4, #224)
    acc += el * (P.auto ? P.fast : 1);
    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
    }
  }
  // a pedestrian has no engine: its sound stays muted (#205), unless it drives a car
  players.forEach((one, k) =>
    sounds[k].setEngine(
      one.drive.v,
      one.throttle,
      paused || (one.isWalker && !atWheel()),
      (carDriven ?? one).drive.braking,
    ),
  );
  const at = aboard() ? rideVehicle() : null;
  const ridden = at && { kind: at.owner.kind, vehicle: at.vehicle };
  rideSound?.update(ridden, paused);
  hearVehicles(ridden?.vehicle);
  render(el);
}
requestAnimationFrame(frame);

// keys of the vehicles heard, one range per source: players, cars by id, buses and trams by direction and
// departure (a vehicle of the fleet is a new object at each frame)
const KEY_CAR = 1e3,
  KEY_BUS = 1e12,
  KEY_TRAM = 2e12;
/** @param {import('./fleet.js').FleetBus} b */
const serviceKey = (b) => b.dir * 1e6 + b.dep;

/**
 * The cars, buses and trams around each player, offered to its voices (nothing before the audio starts).
 * @param {import('./fleet.js').FleetBus} [ridden] vehicle the pedestrian rides, heard from inside instead
 */
function hearVehicles(ridden) {
  if (!passing || !mixer.context) return;
  for (let k = 0; k < players.length; k++) {
    const voices = passing[k],
      output = sounds[k],
      me = players[k].drive;
    if (!output.context || !output.master) continue;
    if (!voices.context) voices.start(output.context, output.master);
    voices.begin(me.center.x, me.center.y, ridden?.v ?? me.v, me.h);
    for (let j = 0; j < players.length; j++) {
      const other = players[j];
      if (j !== k)
        voices.offer(
          j,
          other.isTram ? Kind.TRAM : Kind.BUS,
          other.drive.center.x,
          other.drive.center.y,
          other.drive.v,
          other.drive.h,
        );
    }
    for (const v of traffic.vehicles)
      if (!v.bike && !v.gone) voices.offer(KEY_CAR + v.id, Kind.CAR, v.x, v.y, v.v, v.h);
    for (const b of fleet.running.values())
      if (b !== ridden) voices.offer(KEY_BUS + serviceKey(b), Kind.BUS, b.x, b.y, b.v, b.h);
    for (const b of trams.running.values())
      if (b !== ridden) voices.offer(KEY_TRAM + serviceKey(b), Kind.TRAM, b.x, b.y, b.v, b.h);
    voices.play(paused);
  }
}

/** the players of a split-screen game all reached their terminus (#51) */
let gameOver = false;
/** the browser refused to save the service of the career: the player may leave without it */
let quitUnsaved = false;

/** @param {boolean} p */
function setPause(p) {
  if (gameOver && !p) return;
  paused = p;
  $('pause').hidden = !p;
  // the pause menu needs the mouse
  if (p) mouseLook.release();
  if (p) showRanking();
}

/** Points of the current player, kept as they were at its terminus. */
function playerPoints() {
  if (player.finalPoints !== null) return player.finalPoints;
  return points(
    player.record,
    { redLights: player.redLightsRun, bumps: player.collisions, overSpeeds: player.overSpeeds },
    S.score,
  );
}

/**
 * The current player reached its terminus: in a split-screen game its view shows its points, and the game
 * ends with the ranking once every player is there (#51).
 */
function finishService() {
  if (player.finished) return;
  if (players.length === 1) return offerNextService();
  player.finished = true;
  player.finalPoints = playerPoints();
  const result = player.hud.result;
  result.textContent = t('game.result', { points: player.finalPoints });
  result.hidden = false;
  if (!players.every((one) => one.finished)) return;
  gameOver = true;
  $('pauseTitle').textContent = t('game.gameOver');
  $('resume').hidden = true;
  setPause(true);
}

/**
 * Keep the service of the career as it is now, in the place of the one its driver had on the line (ADR 0026):
 * after each stop served, and when the player leaves. False when the browser refuses.
 */
function saveCareerGame() {
  // nothing to keep outside the career, or for a driver deleted from the menu in another tab
  if (!P.career || !driverOf(readCareer(storage()), P.career)) return true;
  const game = {
    driver: P.career,
    line: P.line,
    route: P.route,
    dep: P.dep,
    bus: P.bus,
    day: timetableDay,
    date: P.date,
    weather: P.weather,
    time: player.time(clock.t),
    counted: recordAllowed({ debug: debugUsed, autopilot: P.auto, jumped: player.jumped }),
    ...savedService(player),
  };
  const saved = saveGames(storage(), withGame(readGames(storage()), game));
  if (saved) resumeOnReload(true);
  return saved;
}

/**
 * Whether loading the page again goes on with the saved game: a phone often reloads a tab left in the
 * background, which must not start the service again. @param {boolean} on
 */
function resumeOnReload(on) {
  const url = new URL(location.href);
  if (on) url.searchParams.set('resume', '');
  else url.searchParams.delete('resume');
  history.replaceState(history.state, '', url);
}

/** Back to the menu; a service of the career is saved first, or the player told that it cannot be. */
function quitGame() {
  if (gameOver || quitUnsaved || saveCareerGame()) location.href = 'index.html';
  else {
    quitUnsaved = true;
    $('pauseTitle').textContent = t('career.saveFailed');
    $('quit').textContent = t('career.quitAnyway');
  }
}

/**
 * A solo game at its terminus (#232): its points, then the next service of the other direction from there
 * with the same vehicle, or back to the menu when none is left that day.
 */
function offerNextService() {
  player.finished = true;
  player.finalPoints = playerPoints();
  if (P.career) {
    saveGames(storage(), withoutGame(readGames(storage()), { driver: P.career, line: P.line }));
    resumeOnReload(false);
  }
  const now = player.time(clock.t);
  const next = nextService(player.line, player.seat.route, timetableDay, now, S.terminus.returnGap);
  $('pauseTitle').textContent = t('game.terminusPoints', { points: player.finalPoints });
  showReport(player.finalPoints);
  const offer = $('nextService');
  offer.textContent = next
    ? t('game.nextService', { stop: next.terminus, time: next.time })
    : t('game.noNextService', { stop: player.track.stops[player.track.stops.length - 1].name });
  offer.hidden = false;
  const go = $('nextGo');
  go.hidden = !next;
  const accept = next
    ? () => {
        const seat = { line: player.line.id, route: next.route, dep: next.time, bus: P.bus };
        location.href =
          'hd2d.html?' +
          gameQuery({ day: timetableDay, date: P.date, career: P.career }, [seat], () => player.isTram);
      }
    : null;
  go.onclick = accept;
  terminusScreen = { accept };
  $('quit').textContent = t('game.backToMenu');
  $('resume').hidden = true;
  gameOver = true;
  setPause(true);
  const focusChoice = () => (next ? go : $('quit')).focus();
  if ($('promotion').hidden) return focusChoice();
  const goOn = () => {
    $('promotion').hidden = true;
    terminusScreen = { accept };
    focusChoice();
  };
  // the gamepad accepts the promotion first, then the next service
  terminusScreen = { accept: goOn };
  $('promotionGo').onclick = goOn;
  $('promotionGo').focus();
}

/**
 * The end-of-service report of a solo game (#280): the points line by line, the stars, and the record of the
 * line and direction, kept in the browser when beaten.
 * @param {number} earned points of the service
 */
function showReport(earned) {
  const faults = { redLights: player.redLightsRun, bumps: player.collisions, overSpeeds: player.overSpeeds };
  const best = maxPoints(player.record, S.score);
  const won = stars(earned, best, S.score);
  $('reportStars').textContent = t('game.reportStars', { stars: starText(won), points: earned, best });
  const table = $('reportLines');
  table.replaceChildren(
    ...breakdown(player.record, faults, S.score).map((line) => {
      const row = document.createElement('tr');
      for (const text of [
        t(`game.report${line.key[0].toUpperCase()}${line.key.slice(1)}`),
        String(line.count),
        (line.points > 0 ? '+' : '') + line.points,
      ]) {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      }
      row.className = line.points < 0 ? 'lost' : 'won';
      return row;
    }),
  );
  const direction = player.line.routes[player.seat.route].direction;
  const where = { line: player.line.id, stop: player.track.stops[player.track.stops.length - 1].name };
  const allowed = recordAllowed({ debug: debugUsed, autopilot: P.auto, jumped: player.jumped });
  const kept = keepRecord(readRecords(storage()), recordKey(player.line.id, direction), {
    points: earned,
    stars: won,
    date: gameDate,
  });
  if (allowed && kept.beaten) saveRecords(storage(), kept.records);
  $('reportRecord').textContent = !allowed
    ? t('game.reportNoRecord')
    : !kept.previous
      ? t('game.reportFirstRecord', where)
      : kept.beaten
        ? t('game.reportNewRecord', { ...where, previous: kept.previous.points })
        : t('game.reportRecord', {
            ...where,
            points: kept.previous.points,
            stars: starText(kept.previous.stars),
          });
  if (P.career) showCareer(earned, allowed);
  $('report').hidden = false;
}

/**
 * Add the points of a finished service to the career of its driver (ADR 0026), and show the total, the rank
 * and the way to the next one.
 * @param {number} earned points of the service @param {boolean} allowed as for the records (#280)
 */
function showCareer(earned, allowed) {
  const before = readCareer(storage());
  const driver = driverOf(before, P.career);
  // deleted from the menu in another tab
  if (!driver) return;
  const after = addService(before, driver.id, allowed ? earned : 0);
  const saved = !allowed || saveCareer(storage(), after);
  const total = allowed ? driver.points + earned : driver.points;
  const { rank, next, missing, share } = standing(total, S.career);
  const number = (/** @type {number} */ value) => value.toLocaleString(document.documentElement.lang);
  $('careerPoints').textContent = !allowed
    ? t('career.notCounted')
    : !saved
      ? t('career.notSaved')
      : t('career.earned', { name: driver.name, points: number(earned), total: number(total) });
  const promoted = rank !== standing(driver.points, S.career).rank;
  const name = t(rankKey(rank, driver));
  const portrait = /** @type {HTMLCanvasElement} */ ($('careerPortrait'));
  portrait.style.background = driver.colour;
  drawPortrait(portrait, driver.look, RANKS.indexOf(rank));
  $('careerRank').textContent = promoted ? t('career.promoted', { rank: name }) : name;
  $('careerRank').classList.toggle('promoted', promoted);
  $('careerBar').style.width = `${share * 100}%`;
  $('careerNext').textContent = next
    ? t('career.missing', { missing: number(missing), rank: t(rankKey(next, driver)) })
    : '';
  $('reportCareer').hidden = false;
  if (promoted) showPromotion(driver, standing(driver.points, S.career).rank, rank);
}

/**
 * The promotion of a driver, over the report until the player goes on: its portrait with the new sign of its
 * rank, and what the rank opens (ADR 0026).
 * @param {import('../common/career.js').Driver} driver @param {import('../common/career.js').Rank} before
 * @param {import('../common/career.js').Rank} rank
 */
function showPromotion(driver, before, rank) {
  const portrait = /** @type {HTMLCanvasElement} */ ($('promotionPortrait'));
  portrait.style.background = driver.colour;
  drawPortrait(portrait, driver.look, RANKS.indexOf(rank));
  $('promotionRank').textContent = t(rankKey(rank, driver));
  $('promotionSign').textContent = t('career.sign_' + rank);
  $('promotionLines').replaceChildren(
    ...openedLines(player.lineIndex.lines, before, rank).map((line) => {
      const badge = document.createElement('span');
      badge.className = 'badge';
      showLineNumber(badge, line.id);
      badge.style.background = line.color;
      badge.style.color = line.text_color;
      return badge;
    }),
  );
  const needed = rankOfBus('art');
  $('promotionBus').hidden = reaches(before, needed) || !reaches(rank, needed);
  $('promotion').hidden = false;
}

/** Table of the players of a split-screen game on the pause screen, best first (#51). */
function showRanking() {
  const table = /** @type {HTMLTableElement} */ ($('ranking'));
  table.hidden = players.length === 1;
  if (table.hidden) return;
  const rows = players.map((one, k) =>
    withPlayer(k, () => ({
      points: playerPoints(),
      missed: one.record.missed,
      cells: [
        t('menu.player', { n: k + 1 }),
        one.line.id,
        String(one.record.served),
        String(one.record.onTime),
        String(one.record.missed),
        String(one.redLightsRun),
        String(one.collisions),
        String(one.overSpeeds),
        t(one.finished ? 'game.finished' : 'game.driving'),
      ],
    })),
  );
  const head = [
    'rankingPlayer',
    'rankingLine',
    'rankingServed',
    'rankingOnTime',
    'rankingMissed',
    'rankingRedLights',
    'rankingBumps',
    'rankingOverSpeeds',
    'rankingState',
  ];
  const line = (/** @type {string[]} */ cells, tag = 'td') => {
    const tr = document.createElement('tr');
    for (const text of cells) {
      const cell = document.createElement(tag);
      cell.textContent = text;
      tr.append(cell);
    }
    return tr;
  };
  table.replaceChildren(
    line(['#', ...head.map((key) => t('game.' + key)), t('game.rankingPoints')], 'th'),
    ...ranking(rows).map((k, place) => line([String(place + 1), ...rows[k].cells, String(rows[k].points)])),
  );
}
/**
 * Run a game action pressed on the keyboard or the gamepad.
 * @param {import('../common/keys.js').Action} action @param {boolean} repeat the key is held (auto-repeat)
 * @returns {boolean} whether the action was used
 */
function runAction(action, repeat) {
  if (player.isWalker && !(atWheel() ? CAR_ACTIONS : WALK_ACTIONS).includes(action)) return false;
  // the key belongs to the buttons of the pause screen
  if (arcade && paused && action === 'doors') return false;
  if (action === 'doors' && missionAction()) {
    if (!repeat) actInMission();
    return true;
  }
  if (arcade && action === 'doors' && (repeat || openBox() || useCar())) return true;
  // the pedestrian's action boards, or gets off a tram; the stop request rings on board a bus (#205)
  if (player.isWalker && (action === 'doors' || action === 'stopRequest')) {
    if (!repeat) rideAsked[action === 'doors' ? 'action' : 'request'] = true;
    return true;
  }
  if (action === 'doors' && !flying) {
    if (player.doors.toggle(player.drive.v)) toast(t('toast.doorsTooFast'), 'bad');
  } else if (action === 'horn' && !flying) {
    // horn of the bus, gong of the tram (#139)
    if (repeat) return true;
    if (player.isTram) sound().gong();
    else sound().hornStart();
  } else if (action === 'wipers') {
    // a held key moves the stalk once
    if (repeat) return true;
    player.wipers.press();
    toast(t('toast.wipers_' + player.wipers.mode));
  } else if (action === 'headlights') {
    if (repeat) return true;
    toast(t(player.lightSwitch.press(daylight?.night ?? 0) ? 'toast.headlights_on' : 'toast.headlights_off'));
  } else if (action === 'indicatorLeft' && !player.isTram) player.indicators.press('left');
  else if (action === 'indicatorRight' && !player.isTram) player.indicators.press('right');
  else if (action === 'map') minimap.cycleSize();
  else if (action === 'pause') setPause(!paused);
  else if (action === 'menu') {
    if (paused) quitGame();
    else setPause(true);
  } else if (atWheel() && (action === 'camera' || action === 'resetView')) {
    // from behind or from the driver's seat (C); V brings the view straight again
    if (action === 'camera') {
      if (repeat) return true;
      // the bus of a mission is only seen from behind
      if (carDriven?.bus) return true;
      insideCar = !insideCar;
      toast(t('toast.camera', { name: t(insideCar ? 'camera.insideCar' : 'camera.behindCar') }));
    }
    restCarView();
  } else if (action === 'camera' && player.isWalker) {
    if (aboard()) insideRide = !insideRide;
    else eyeLevel = !eyeLevel;
    viewYaw = 0;
    player.lookPitch = restPitch(eyeView(), S.walk.camera);
    const outside = aboard() ? 'camera.behindVehicle' : 'camera.thirdPerson';
    toast(t('toast.camera', { name: t(eyeView() ? 'camera.eyeLevel' : outside) }));
  } else if (action === 'camera') {
    player.camMode = (player.camMode + 1) % VIEW_COUNT;
    player.zoom = player.isTram ? S.tramCar.cameraZoom : 1;
    player.orbit.snap();
    const id = interiorView();
    toast(t('toast.camera', { name: t(id ? 'camera.' + id : CAMS[player.camMode].name) }));
  } else if (action === 'resetView' && player.isWalker) {
    player.lookPitch = restPitch(eyeView(), S.walk.camera);
    viewYaw = 0;
  } else if (action === 'resetView') player.orbit.reset();
  else if (action === 'guidance' && !player.isTram) {
    const strip = world.routes[players.indexOf(player)];
    strip.visible = !strip.visible;
    toast(t(strip.visible ? 'toast.guidanceOn' : 'toast.guidanceOff'));
  } else if (action === 'replace' && player.walk) {
    if (carDriven) replaceCar(carDriven);
    else if (!inVehicle()) replaceWalker(player.walk, true);
  } else if (action === 'replace' && !player.isTram) {
    placeOnRoute(player.progress - player.shape.rearOverhang);
    player.stuck.reset();
    toast(t('toast.busReplaced'));
  } else return false;
  return true;
}

/**
 * A touch button (#281): it runs its action like its key, and the horn sounds while the finger stays on it.
 * @param {Exclude<import('../common/touch.js').TouchButton, 'fullscreen'>} action @param {boolean} down
 */
function touchAction(action, down) {
  if (!running || reportOpen()) return;
  if (down) withPlayer(0, () => runAction(action === 'action' ? 'doors' : action, false));
  else if (action === 'horn') sounds[0].hornStop();
  // the speed panel shows again outside the cab: the steering area leaves it room
  if (action === 'camera' && down) touch?.place();
}

/** What a pedestrian can do with the game keys (#205): no vehicle to drive, a single view. */
const WALK_ACTIONS = /** @type {readonly import('../common/keys.js').Action[]} */ ([
  'map',
  'pause',
  'menu',
  'resetView',
  'replace',
  'doors',
  'stopRequest',
  'camera',
]);

/** What the pedestrian can do at the wheel of a car (arcade mode, ADR 0027). */
const CAR_ACTIONS = /** @type {readonly import('../common/keys.js').Action[]} */ ([
  'map',
  'pause',
  'menu',
  'resetView',
  'replace',
  'doors',
  'horn',
  'camera',
]);

/** Actions of the game keys shared by every player (#51). */
const SHARED_ACTIONS = /** @type {const} */ (['map', 'pause', 'menu']);

addEventListener('keydown', (e) => {
  // typing a report drives nothing (#193), nor answering the take-over question (#218)
  if (reportOpen()) return;
  if (holdDriveKey(e.code, true)) e.preventDefault();
  if (isAction('run', e.code, bindings)) runHeld = true;
  if (!e.repeat && isAction('accelerate', e.code, bindings)) forwardTap.press(e.timeStamp / 1000);
  if (!running) return;
  for (const action of SEAT_ACTIONS) {
    const k = seatOfKey(seats, action, e.code);
    // the driving actions are held by holdDriveKey; others fire on the player whose key it is
    if (k >= 0 && withPlayer(k, () => runAction(action, e.repeat))) e.preventDefault();
  }
  for (const action of SHARED_ACTIONS) if (isAction(action, e.code, bindings)) runAction(action, e.repeat);
  if (walker && isAction('stopRequest', e.code, bindings) && runAction('stopRequest', e.repeat))
    e.preventDefault();
  if (isAction('debug', e.code, bindings)) {
    setDebug(!debug);
    e.preventDefault();
  } else if (debug && debugKey(e)) e.preventDefault();
});
addEventListener('keyup', (e) => {
  holdDriveKey(e.code, false);
  if (isAction('run', e.code, bindings)) runHeld = false;
  if (isAction('accelerate', e.code, bindings)) forwardTap.release();
  const k = seatOfKey(seats, 'horn', e.code);
  if (k >= 0) sounds[k].hornStop();
  if (debug) debugKeyUp(e);
});
addEventListener('blur', () => {
  releaseKeys();
  runHeld = false;
  forwardTap.release();
  for (const one of sounds) one.hornStop();
});
// free camera: drag with the left button on the 3D view
/** where the drag is and the player whose view it turns (#51) @type {{x: number, y: number, seat: number} | null} */
let orbitDrag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !running) return;
  // the pedestrian is steered with the captured mouse, as in an action game (#205); a finger looks around
  // from the look zone of the touch controls
  if (walker && !flying) {
    // the pieces of a circuit are clicked: a click beside them keeps the pointer free
    if (e.pointerType === 'mouse' && !paused && !atBoard()) mouseLook.capture();
    return;
  }
  const seat = viewAt(layout, e.clientX, e.clientY);
  if (seat < 0) return;
  orbitDrag = { x: e.clientX, y: e.clientY, seat };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('drag');
});
canvas.addEventListener('pointermove', (e) => {
  if (!orbitDrag) return;
  const { x, y, seat } = orbitDrag;
  if (flying) fly.turn(e.clientX - x, e.clientY - y);
  else
    withPlayer(seat, () => {
      const auto = autoView();
      player.orbit.drag(e.clientX - x, e.clientY - y, auto.yaw, auto.pitch);
    });
  orbitDrag = { x: e.clientX, y: e.clientY, seat };
});
const endOrbitDrag = () => {
  orbitDrag = null;
  canvas.classList.remove('drag');
};
canvas.addEventListener('pointerup', endOrbitDrag);
canvas.addEventListener('pointercancel', endOrbitDrag);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const C = S.camera;
    const one = players[viewAt(layout, e.clientX, e.clientY)];
    if (one)
      one.zoom = Math.max(C.zoomMin, Math.min(C.zoomMax, one.zoom * Math.exp(e.deltaY * C.zoomPerWheelUnit)));
  },
  { passive: false },
);
$('resume').onclick = () => setPause(false);
$('quit').onclick = quitGame;
window.addEventListener('error', (e) => {
  document.body.dataset.error = String(e.message);
});

load().catch(showLoadError);

/** Language and settings, needed before anything is built; a failure stays on the loading screen. */
/** The browser storage, or null where it is blocked (some private modes throw on access). */
function storage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

async function boot() {
  try {
    await initI18n({ language: preferences.language, bindings, seats, pad: padBindings });
    // a touch screen with no mouse is a phone or a tablet: the phone preset applies unless the player says no
    const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    return applyPreferences(await loadSettings(storage()), preferences, touchOnly);
  } catch (e) {
    showLoadError(e);
    throw e;
  }
}

/** @param {unknown} e */
function showLoadError(e) {
  const message = e instanceof Error ? e.message : String(e);
  let text = message;
  try {
    text = t('game.loadError', { error: message });
    // a parameter changed on the settings page (#238) may be the cause: say where to reset it
    if (storage()?.getItem(OVERRIDES_KEY)) text += ' ' + t('game.overridesHint');
  } catch {
    // the language file itself is missing: show the raw error
  }
  $('loadMsg').textContent = text;
  document.body.dataset.error = message;
}
