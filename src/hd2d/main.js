// @ts-check
/**
 * Prototype HD-2D : Grenoble reelle (relief IGN, bati et arbres OSM) en 3D basse resolution + sprites,
 * conduite libre, suivi du parcours de la ligne choisie (17, 18, N62), desserte des arrets aux horaires reels.
 */
import * as THREE from 'three';
import { Track } from '../world/track.js';
import { departuresOf, showLineNumber } from '../common/lines.js';
import { tilesNear, tilesToDrop, tilesToStream } from './tiling.js';
import { Minimap } from '../ui/minimap.js';
import {
  readParams,
  ServiceClock,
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
import { Ground } from './ground.js';
import { buildWorld } from './world.js';
import { BuiltUpStreets } from './lamps.js';
import { makeBus, setBusLights } from './bus3d.js';
import { busGeometry } from './trailer.js';
import { Drive, obstacles } from './drive.js';
import { Post } from './post.js';
import { OrbitCamera } from './orbit.js';
import { FreeFly, findStop, stepStop, turboDrive } from './debug.js';
import { Doors, StopService, drawService, serviceSeed } from './stops.js';
import { Crowd } from './crowd.js';
import { StressTest } from './stress.js';
import { Fleet, projectOnTrack } from './fleet.js';
import { daySchedule, linesThrough, mapColours, networkBuses } from './lineNetwork.js';
import { OtherBuses } from './otherBuses.js';
import { RoadNetwork, Traffic } from './traffic.js';
import { TrafficLook } from './traffic3d.js';
import { RedLightWatch, SignalMap, approachSpeed, routeStopLines, stopLineAhead } from './signals.js';
import { SignalLook } from './signals3d.js';
import { calledGroups, limitAt, nextLimit, runAtStop, speedLimits, tramStopLines } from './tramSignals.js';
import { TramSignalLook } from './tramSignals3d.js';
import { Pedestrians, Walkways, crossingCentres } from './pedestrians.js';
import { peopleAtlas } from './crowd.js';
import { BillboardPool } from './instances.js';
import { SegmentGrid, kerbSegments, laneOffsets, offsetAt, placeStops } from './kerb.js';
import { drivingRoute, guidanceLanes, guidanceLine, laneSpot, offRoadStretches } from './guidance.js';
import { Mirrors } from './mirrors.js';
import { INTERIOR_LAYER } from './interior.js';
import { eyePosition, lookTarget, steeringWheelAngle } from './views.js';
import { REPORT_KINDS, eyeOf, keepReport, localReports, sendReport } from './reports.js';
/** @typedef {import('./stops.js').StopEvent} StopEvent */
import { LANGUAGES, initI18n, t } from '../i18n/i18n.js';
import { isAction } from '../common/keys.js';
import { loadSettings } from '../settings/settings.js';
import { bodyTilt, slopeAlong } from './tilt.js';
import { combineInput, padBindingsWith, padChanges, padDrive, padLook, padState } from '../common/gamepad.js';
import { applyPreferences, bindingsWith, loadPreferences, savePreferences } from '../settings/preferences.js';
import { SoundPlayer } from './audio.js';
import { doorSound, masterGain, menuMusicGain, reverseAlarm, stopBell } from './sounds.js';
import { createMusic, fadeOutMusic, playMusic } from '../common/music.js';
import { IndicatorSwitch, blinkOn } from './indicators.js';
import {
  RailDrive,
  doorOffsets,
  modulePoses,
  railChain,
  railGuide,
  resample,
  tramGeometry,
  tramHit,
  tramStops,
} from './tram.js';
import { OtherTrams } from './otherTrams.js';
import { LoadProgress } from './loading.js';
import { showLoadingBus, showLoadingTram } from './loadingBus.js';
import { makeTram } from './tram3d.js';
import { cameraInTunnel, daylightShare, tunnelShade } from './tunnel.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const P = readParams();
if (!location.search) location.replace('index.html');
const preferences = loadPreferences(storage(), LANGUAGES);
const bindings = bindingsWith(preferences.keys);
const padBindings = padBindingsWith(preferences.pad);
/** debug mode: forced by `?debug`, or chosen in the settings and switched in game (#67) */
let debug = P.debug || preferences.debug;
const S = await boot();
// the menu music goes on while the game loads, and fades out when the service starts
const music = createMusic();
playMusic(music, menuMusicGain(preferences.volume, S.audio));
/** the player drives a tram (#139): the menu passes `bus=tram` for a tram line */
const TRAM = P.bus === 'tram';
const tramShape = TRAM ? tramGeometry(S.tramCar, S.bus) : null;
/** @type {import('./trailer.js').BusGeometry} */
const B = tramShape ?? busGeometry(S, P.bus);
// sounds start at the first key press or click on the page (browser rule)
const sound = new SoundPlayer(
  S.audio,
  masterGain(preferences.volume, S.audio),
  { announce: preferences.announcements, language: document.documentElement.lang || 'fr' },
  TRAM ? 'tram' : 'bus',
);
for (const type of ['keydown', 'pointerdown']) addEventListener(type, () => sound.wake());
// a tram has no stop request: it serves every stop (#160)
for (const id of ['saeAlight', 'cabStop']) $(id).hidden = TRAM;
/** turn signals of the bus (#119), and whether their lamps were lit at the last frame (relay tick) */
const indicators = new IndicatorSwitch(S.indicators);
let blinkWasOn = false;
/** time before the next beep of the reversing alarm of the bus (s) */
let reverseTimer = 0;
/** state of the doors and people asking for the next stop at the last step, for their sounds */
let soundDoors = 'closed',
  soundAlight = 0,
  throttle = 0;

// ------------------------------------------------------------------ rendu
const canvas = /** @type {HTMLCanvasElement} */ ($('view'));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const post = new Post(renderer, S.render.internalLines, S.render.tiltShiftBand);
const scene = new THREE.Scene();
// sky, fog and lights follow the sun and the moon (#55): set by updateDaylight()
const fogColor = new THREE.Color();
scene.fog = new THREE.Fog(fogColor, S.render.fogNear, S.render.fogFar);
scene.background = fogColor;
const camera = new THREE.PerspectiveCamera(32, 16 / 9, 1, S.render.viewDistance);

// ciel en degrade (dome qui suit la camera)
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

// lumieres : ciel et sol, soleil (ou lune) avec les ombres autour du bus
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
// one beam per headlight, left and right
const headlights = [-1, 1].map(
  () => new THREE.SpotLight('#fff4dc', 0, S.lights.headlightDistance, S.lights.headlightAngle, 0.5),
);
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

function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post.resize(w, h);
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ etat de jeu
/** driving keys held down @type {Record<keyof import('../common/types.js').DriveInput, boolean>} */
const keys = { up: false, down: false, left: false, right: false };
/** @type {Record<string, keyof import('../common/types.js').DriveInput>} */
/**
 * Driving input held by a physical key, if any.
 * @param {string} code @returns {keyof import('../common/types.js').DriveInput | null}
 */
function driveKey(code) {
  if (isAction('accelerate', code, bindings)) return 'up';
  if (isAction('brake', code, bindings)) return 'down';
  if (isAction('left', code, bindings)) return 'left';
  if (isAction('right', code, bindings)) return 'right';
  return null;
}
// assigned once by load(), before the first frame
/** @type {Ground} */
let hf;
/** height of the bus on the drivable surface (decides between a bridge deck and the ground below) */
let busZ = 0;
/** darkness of the tunnel the vehicle is in (#175): 0 in the open, 1 deep inside */
let tunnelDark = 0;
/** @type {Track} */
let track;
/** offset of the bus lane at each route point (m to the right of the centre line), set by load() @type {Float64Array} */
let lane = new Float64Array(1);
/** @type {ReturnType<typeof buildWorld>} */
let world;
/** @type {ReturnType<typeof makeBus>} */
let bus;
/** @type {Minimap} */
let minimap;
/** @type {import('../common/types.js').LineData} */
let line;
/** @type {import('../common/types.js').LineIndex} */
let lineIndex;
/** the route along the right-most lane of the roads, where the buses drive (#85), set by load() @type {Track} */
let driveTrack;
/** stop lines of the traffic lights along the player's route, set by load() @type {import('./signals.js').RouteStopLine[]} */
let ownStopLines = [];
/** the traffic light rule of the buses: the decelerations of the traffic (#85) */
const lightRule = { braking: S.traffic.braking, maxBraking: S.traffic.maxBraking, atLine: S.signals.atLine };
/** the tram signals on the way of the tram, set by load() (#139) @type {import('./tramSignals.js').TramStopLine[]} */
let tramLines = [];
/** speed limit of every sample of the rail track (m/s), set by load() (#139) */
let tramLimits = new Float64Array(0);
/** junctions the tram calls for priority, the front of the tram at the last step, signals run, speeding */
let tramCalls = new Set();
let tramFront = 0;
let tramSignalsRun = 0;
let speeding = false;
/** @type {TramSignalLook | null} */
let tramSignalLook = null;
/** whether the test pilot is stopping at a traffic light */
let autopilotHolds = false;
/** driving parameters of the player's vehicle (the tram shares the speed rule of the bus) */
const driveParams = TRAM ? /** @type {typeof S.drive} */ (/** @type {unknown} */ (S.tramDrive)) : S.drive;
/** the tram on its track (#139), null for a bus */
const rail = tramShape ? new RailDrive(S.tramDrive, tramShape) : null;
const drive = rail ?? new Drive(S.drive, B);
/** overall length of the player's bus, both bodies of an articulated bus, or of the tram (m) */
const playerLength = tramShape
  ? tramShape.tram.length
  : B.trailer
    ? B.bodyLength -
      B.rearOverhang +
      B.trailer.hitchOffset +
      B.trailer.trailerWheelbase +
      B.trailer.trailerRearOverhang
    : B.bodyLength;
/** where each stop of the tram route is served, set by load() @type {import('./tram.js').TramStop[]} */
let tramStopList = [];
/** the 3D tram, set by load() @type {ReturnType<typeof makeTram> | null} */
let tramLook = null;
const clock = new ServiceClock(P.dep);
/** date of the game "YYYYMMDD" (#55), from the URL or the service @type {string} */
let gameDate = P.date;
/** debug mode: shift of the light from the clock (s) */
let lightShift = 0;
/** sun elevation of the last daylight update (°), for the debug panel */
let sunElevation = 0;
/** red lights run by the player (#77) */
let redLightsRun = 0;
/** test pilot: time it has been held by the traffic, and the longest such wait (s), for ?auto runs (#95) */
let trafficWait = 0,
  trafficWaitMax = 0;
let bumps = 0,
  progress = 0,
  offT = 0,
  paused = false,
  running = false;
const CAMS = /** @type {const} */ (['hd2d', 'chase', 'sky']).map((id) => ({
  name: 'camera.' + id,
  ...S.camera[id],
}));
/** Views from inside the bus, after the exterior cameras in the C cycle. */
const INTERIOR = /** @type {const} */ (['cabin', 'passenger']);
const VIEW_COUNT = CAMS.length + INTERIOR.length;
const mirrors = new Mirrors(renderer, S.camera.mirrors, B);
let camMode = +(new URLSearchParams(location.search).get('cam') || 0) % VIEW_COUNT,
  // a tram is far longer than a bus: the exterior cameras start further away (#139)
  zoom = TRAM ? S.tramCar.cameraZoom : 1,
  camYaw = 0;
const orbit = new OrbitCamera(S.camera.orbit);
const doors = new Doors(S.gameplay);
/** @type {StopService} */
let service;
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
/** @type {Crowd} */
let crowd;
/** dummy traffic of the performance test (?debug&stress=N) @type {StressTest | null} */
let stress = null;
/** the other buses of the line, set by load() @type {Fleet} */
let fleet;
/** @type {OtherBuses} */
let otherBuses;
/**
 * @typedef {import('./fleet.js').FleetDirection & {line: string, route: number,
 *   tramLines: import('./tramSignals.js').TramStopLine[]}} TramDirection a tram route of the fleet (#140)
 */
/** the other trams, on the tram lines through the loaded tiles (#140), set by load() @type {Fleet} */
let trams;
/** @type {TramDirection[]} */
let tramDirections = [];
/** @type {OtherTrams} */
let otherTrams;
/** the shape of a tram, whatever the player drives */
const TRAM_SHAPE = tramShape ?? tramGeometry(S.tramCar, S.bus);
/** distance from the front of the player's tram to each of its doors (m); the front door of a bus */
const TRAM_DOORS = doorOffsets(TRAM_SHAPE.tram, TRAM_SHAPE.frontDoorSetback);
/** the routes of every line on the service day, for the minimap (#130) @type {import('./lineNetwork.js').RouteSchedule[]} */
let networkRoutes = [];
let networkStep = 0;
/** line of each direction of the fleet: the chosen line, then the lines through its tiles @type {string[]} */
let fleetLines = [];
/** cars and bikes around the bus (#49) @type {Traffic} */
let traffic;
/** @type {TrafficLook} */
let trafficLook;
/** @type {SignalMap} */
let signals;
/** @type {SignalLook} */
let signalLook;
/** @type {RedLightWatch} */
let redLights;
/** people walking in the streets (#50) @type {Pedestrians} */
let walkers;
/** @type {BillboardPool} */
let walkerSprites;
/** what stops the player's bus besides the water: buildings and the other buses @type {{hit: (x: number, y: number) => boolean}} */
let solid;
/** called with the game canvas right after the next frame is drawn, for a report screenshot (#193) @type {((canvas: HTMLCanvasElement) => void) | null} */
let shotRequest = null;
/** road lanes and lane sizes where a debug minimap click puts the bus (#180) */
let pickLanes = /** @type {import('./guidance.js').GuidanceLane[]} */ ([]),
  pickSizes = { laneWidth: 0, bodyWidth: 0, kerbMargin: 0 };
// debug mode: free flight, collisions off (ghost), turbo
const fly = new FreeFly(S.debug, S.camera.orbit);
const turboParams = turboDrive(driveParams, S.debug);
const flyKeys = { up: false, down: false, fast: false };
let flying = false,
  ghost = false,
  fps = 60;

/** @param {string} text */
function toast(text, kind = 'info') {
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.textContent = text;
  $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 2800);
}

/**
 * abscisse du point du trace le plus proche (recherche locale autour de `hint`, ou globale)
 * @param {number} x @param {number} y @param {number} hint @param {number} win 0 = global search
 */
function nearest(x, y, hint, win) {
  const st = track.step;
  const i0 = win ? Math.max(0, Math.floor((hint - win) / st)) : 0;
  const i1 = win ? Math.min(track.n - 1, Math.ceil((hint + win) / st)) : track.n - 1;
  let best = 1e18,
    bi = i0;
  for (let i = i0; i <= i1; i++) {
    const d = (track.x[i] - x) ** 2 + (track.y[i] - y) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return { s: bi * st, d: Math.sqrt(best) };
}

/** Distance to the right of the route centre line where the bus drives, at `s` (m along the route). @param {number} s */
function laneAt(s) {
  return offsetAt(lane, track.step, s);
}

/** Place the bus on the line the buses drive (#85), at `s` m along the route. @param {number} s */
function placeOnRoute(s) {
  if (rail) {
    const p = track.pos(s);
    rail.place(p.x, p.y, p.h);
    return afterTramMove();
  }
  const p = driveTrack.pos(s);
  drive.place(p.x, p.y, p.h);
  busZ = p.z; // route altitude: picks the deck when the route is on a bridge
  progress = s + B.rearOverhang;
  camYaw = p.h;
}

/** Put the front of the tram `front` m along its track (#139). @param {number} front */
function placeTram(front) {
  /** @type {RailDrive} */ (rail).placeAt(front);
  afterTramMove();
}

/** Height of the rail track under the back of the front module: the deck on a bridge (#164). */
function tramZ() {
  return driveTrack.pos(/** @type {RailDrive} */ (rail).front - B.bodyLength).z;
}

/** Height, progress along the route and camera of the tram after a move. */
function afterTramMove() {
  const r = /** @type {RailDrive} */ (rail);
  busZ = tramZ();
  tramFront = r.front;
  const c = drive.center;
  progress = nearest(c.x, c.y, 0, 0).s;
  camYaw = drive.h;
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
  const pts = points.flatMap(([x, y], k) => [x, y, (levels[k] === 1 ? hf.deckAt(x, y) : null) ?? hf.h(x, y)]);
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
 * The view settings of an inside view: the cab of the tram has its own (#139).
 * @param {(typeof INTERIOR)[number]} id
 */
function insideView(id) {
  return TRAM && id === 'cabin' ? S.camera.tramCabin : S.camera[id];
}

/** Side of the doors at the next stop: 1 right, -1 left (the platform of a tram stop). */
function doorSide() {
  return tramStopList[service.next]?.side ?? 1;
}

/**
 * Load the tiles of the world near the viewer that are off the corridor of the line, a few at a time, and
 * forget them once far (#149). Without a tile the ground is the natural terrain.
 * @param {number} x @param {number} y viewer (m)
 */
function streamTiles(x, y) {
  const index = stream.index;
  if (!index) return;
  const busy = {
    has: (/** @type {string} */ key) =>
      stream.tiles.has(key) || stream.pending.has(key) || stream.failed.has(key),
  };
  for (const key of tilesToStream(index, busy, x, y, S.tiles.streamRadius)) {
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
  for (const key of tilesToDrop(index, stream.streamed, x, y, S.tiles.streamUnloadRadius)) {
    world.removeTile(key);
    hf.removeTile(key);
    stream.streamed.delete(key);
  }
}

// ------------------------------------------------------------------ chargement
/** Draw the loading percentage (#201). @param {number} percent */
function showLoadPercent(percent) {
  $('loadFill').style.width = percent + '%';
  $('loadBar').setAttribute('aria-valuenow', String(percent));
  $('loadPercent').textContent = t('game.loadingPercent', { percent });
}

async function load() {
  document.title = t('game.pageTitle', { line: P.line });
  for (const badge of document.querySelectorAll('.badge'))
    showLineNumber(/** @type {HTMLElement} */ (badge), P.line);
  $('loadMsg').textContent = t('game.loadingCity');
  // the vehicle of the line, from three-quarters front, while the city loads: the bus at once, the tram
  // once its line (colour) is read
  const loadBus = /** @type {HTMLCanvasElement} */ ($('loadBus'));
  loadBus.hidden = TRAM;
  let releaseLoadBus = TRAM ? () => {} : showLoadingBus(loadBus, B, S, P.line);
  const loadProgress = new LoadProgress(S.loading, showLoadPercent);
  /** @param {string} f */
  const get = (f) =>
    fetch('data/grenoble/' + f).then((r) => {
      if (!r.ok) throw new Error(f);
      return r.json();
    });
  const [index, l, networkData, map, terrain, tileIndex, roads, landmarks, tracks] = await Promise.all(
    loadProgress.track('data', [
      get('lines/index.json'),
      get(`lines/${encodeURIComponent(P.line)}.json`),
      // every line on the minimap (#130); the game runs without it
      get('lines/network.json').catch(() => null),
      get('map.json').catch(() => null),
      get('terrain.json'),
      get('tiles/index.json'),
      get('roads.json'),
      // landmarks drawn by hand (#16); the world stands without them
      get('landmarks.json').catch(() => null),
      // the tracks of every tram: the player's, and the other trams in the world (#140)
      get('tracks.json').catch(() => null),
    ]),
  );
  lineIndex = index;
  line = l;
  // a tram line is driven with a tram, a bus line with a bus: fix an address typed by hand
  if ((line.mode === 'tram') !== TRAM) {
    const q = new URLSearchParams(location.search);
    q.set('bus', line.mode === 'tram' ? 'tram' : 'std');
    location.replace('hd2d.html?' + q);
    return;
  }
  if (tramShape) {
    releaseLoadBus = showLoadingTram(loadBus, tramShape, S, line);
    loadBus.hidden = false;
  }
  if (!line.routes[P.route]) throw new Error(`route ${P.route} of line ${line.id}`);
  const routes = line.routes.map((route) => new Track(route, line.step));
  track = routes[P.route];
  // only the part of the shared world around the line (ADR 0010)
  /** @type {Map<string, import('./ground.js').TileData>} */
  const tiles = new Map();
  $('loadMsg').textContent = t('game.loadingTiles');
  await Promise.all(
    loadProgress.track(
      'tiles',
      tilesNear(tileIndex, routes, S.tiles.lineMargin).map((key) =>
        get(`tiles/t_${key}.json`).then((tile) => void tiles.set(key, tile)),
      ),
    ),
  );
  $('loadMsg').textContent = t('game.loadingLines');
  hf = new Ground(terrain, tileIndex, tiles, S.world.deckCatch, S.world.deckMargin);
  stream.index = tileIndex;
  stream.tiles = tiles;
  stream.get = get;
  for (const badge of document.querySelectorAll('.badge')) {
    /** @type {HTMLElement} */ (badge).style.background = line.color;
    /** @type {HTMLElement} */ (badge).style.color = line.text_color;
  }
  // 16 m cells: a ray is at most kerbSearch (12 m) long, so it looks at a few cells only
  const kerbs = new SegmentGrid(kerbSegments(tiles, tileIndex), 16);
  const laneParams = {
    kerbSearch: S.world.kerbSearch,
    laneOffset: S.gameplay.laneOffset,
    bodyWidth: B.bodyWidth,
    kerbMargin: S.gameplay.kerbMargin,
  };
  lane = laneOffsets(track, kerbs, laneParams);
  const roadLanes = guidanceLanes(roads);
  const guideParams = { ...S.guidance, bodyWidth: B.bodyWidth, kerbMargin: S.gameplay.kerbMargin };
  pickLanes = roadLanes;
  pickSizes = guideParams;
  const ownRail = TRAM && tracks ? railOf(tracks, line, P.route, []) : null;
  if (TRAM && !ownRail) throw new Error(`no track for tram ${line.id} route ${P.route}`);
  const rails = ownRail?.track ?? null;
  if (ownRail) tramLimits = ownRail.limits;
  const guide = rails ? railGuide(track, rails) : guidanceLine(track, roadLanes, lane, guideParams);
  // the buses drive the guidance line and stop at the traffic lights on their way (#85)
  const network = new RoadNetwork(roads, S.traffic.speeds);
  signals = new SignalMap(roads, network, S.signals);
  /** @param {import('./guidance.js').GuidanceLine} g */
  const stopLinesOf = (g) =>
    routeStopLines(g, roadLanes, (from, to) => signals.approachOf(from, to), line.step);
  driveTrack = rails ?? new Track(drivingRoute(line.routes[P.route], guide), line.step);
  rail?.setTrack(driveTrack);
  // the tram stops at its own signals, not at the road lights (#139)
  tramLines = rails ? tramStopLines(rails, signals.junctions, S.tramSignals.poleSetback) : [];
  ownStopLines = rails ? tramLines.map((l) => ({ s: l.s, group: l.group, phase: 0 })) : stopLinesOf(guide);
  if (debug)
    console.info('guidance off the roads (m along the route):', offRoadStretches(guide.onRoad, track.step));
  // the service date of the timetable; without one, the first day type of the line
  const serviceDay = P.day || dayTypeDates(line.calendar, new Date())[0]?.date || '';
  if (networkData) {
    networkRoutes = daySchedule(networkData, serviceDay, S.fleet);
    networkStep = networkData.step;
  }
  // the other services of the day on every route of the line (the player's route shares its track and lane)
  const fleetRoutes = routes
    .map((route, i) => ({
      route,
      i,
      departures: departuresOf(line, [i], serviceDay).map((d) => toSec(d.time)),
    }))
    // the other trams of the line come with #140: none of them for now
    .filter((r) => !TRAM && (r.i === P.route || r.departures.length));
  const fleetDirections = fleetRoutes.map(({ route, i, departures }) => {
    const g =
      i === P.route
        ? guide
        : guidanceLine(route, roadLanes, laneOffsets(route, kerbs, laneParams), guideParams);
    return {
      track: i === P.route ? driveTrack : new Track(drivingRoute(line.routes[i], g), line.step),
      departures,
      lane: () => 0,
      lines: i === P.route ? ownStopLines : stopLinesOf(g),
    };
  });
  fleetLines = fleetDirections.map(() => line.id);
  if (networkData)
    await addOtherLines(
      networkData,
      tileIndex,
      tiles,
      serviceDay,
      fleetDirections,
      (route, step) => {
        const routeTrack = new Track(route, step);
        const g = guidanceLine(
          routeTrack,
          roadLanes,
          laneOffsets(routeTrack, kerbs, laneParams),
          guideParams,
        );
        return { track: new Track(drivingRoute(route, g), step), lines: stopLinesOf(g) };
      },
      get,
      // the trams take the last part of the stage; a task break draws the bar
      async (done, count) => {
        loadProgress.step('lines', done, count + 1);
        await new Promise((r) => setTimeout(r, 0));
      },
    );
  fleet = new Fleet(
    fleetDirections,
    S.fleet,
    S.bus,
    { dir: fleetRoutes.findIndex((r) => r.i === P.route), dep: toSec(P.dep) },
    { light: (group, phase) => signals.light(group, phase), ...lightRule },
  );
  tramDirections =
    networkData && tracks ? await tramRoutes(networkData, tracks, tileIndex, tiles, serviceDay, get) : [];
  // the trams stop at their own signals (#139), the front of the tram at its platforms
  trams = new Fleet(
    tramDirections,
    S.fleet,
    { bodyLength: TRAM_SHAPE.tram.length, bodyWidth: TRAM_SHAPE.bodyWidth, frontDoorSetback: 0 },
    {
      dir: TRAM ? tramDirections.findIndex((d) => d.line === line.id && d.route === P.route) : -1,
      dep: toSec(P.dep),
    },
    { light: (group) => (signals.tramLight(group) === 'go' ? 'green' : 'red'), ...lightRule },
  );
  const busPlaces = placeStops(track, kerbs, {
    kerbSearch: S.world.kerbSearch,
    shelterSetback: S.world.shelterSetback,
    laneOffset: S.gameplay.laneOffset,
    bodyWidth: B.bodyWidth,
  });
  // the stops of the other routes of the line too (the other direction): one more place per stop not
  // already drawn
  const stopParams = {
    kerbSearch: S.world.kerbSearch,
    shelterSetback: S.world.shelterSetback,
    laneOffset: S.gameplay.laneOffset,
    bodyWidth: B.bodyWidth,
  };
  /** @type {import('./kerb.js').StopPlace[]} */
  const otherPlaces = [];
  if (tracks && rails)
    tramStopList = tramStops(
      rails,
      track.stops,
      tracks.routes[line.id]?.[P.route]?.stops ?? [],
      tracks.platforms,
      {
        length: playerLength,
        halfWidth: B.bodyWidth / 2,
        frontDoorSetback: B.frontDoorSetback,
        stopMargin: S.tramCar.stopMargin,
        waitOffset: S.tramCar.waitOffset,
        doors: TRAM_DOORS,
      },
    );
  // the tram stops at its platforms: no bus stop drawn, the people wait on the platform
  /** @type {import('./kerb.js').StopPlace[]} */
  const places = TRAM
    ? tramStopList.map((stop) => ({
        x: stop.door.x,
        y: stop.door.y,
        shelterX: stop.wait.x,
        shelterY: stop.wait.y,
        h: stop.wait.h,
        kerb: true,
      }))
    : busPlaces;
  routes.forEach((route, i) => {
    if (i === P.route || TRAM) return;
    for (const p of placeStops(route, kerbs, stopParams))
      if (![...places, ...otherPlaces].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < S.world.stopMerge))
        otherPlaces.push(p);
  });
  track.stops.forEach((s, i) => {
    // the front door must reach the kerb, not the GTFS point that may lie on the carriageway
    s.x = places[i].x;
    s.y = places[i].y;
    // a tram stop is where its first door stands, along the platform
    if (TRAM) s.s = nearest(s.x, s.y, s.s, 80).s;
    s.served = false;
    s.missed = false;
  });
  loadProgress.step('world', 0, 1);
  $('loadMsg').textContent = t('game.loadingStreets');
  // one frame to draw the bar before the long build below
  await new Promise((r) => setTimeout(r, 30));
  // the date only sets the light and the season; the timetable stays the one of the chosen day (#70)
  gameDate = P.date ? alignDate(P.date, weekdaysOn(line.calendar, serviceDay)) : serviceDay;
  const season = seasonLook(dayOfYear(gameDate), S.seasons);
  const streets = new BuiltUpStreets(roads, S.lights.lampReach);
  world = buildWorld(
    scene,
    hf,
    { map, tiles, stops: TRAM ? [] : [...places, ...otherPlaces], guide, line, streets, landmarks },
    track,
    S,
    season,
  );
  // a tram cannot leave its rails: no guidance strip over them (#172)
  world.route.visible = !TRAM;
  otherBuses = new OtherBuses(scene, busGeometry(S, 'std'), S.budget, S.lights);
  redLights = new RedLightWatch(signals, S.signals.redMinSpeed, S.signals.redLineMargin);
  traffic = new Traffic(network, S.traffic, Math.random, signals);
  // cars on a bridge drive on its deck, the others on the ground below it (#75)
  traffic.indicators = S.indicators;
  traffic.heightAt = (x, y, lane) =>
    (lane.bridge ? hf.deckAt(x, y) : lane.tunnel ? hf.tunnelAt(x, y) : null) ?? hf.h(x, y);
  const walkways = new Walkways(roads, S.traffic.speeds);
  walkways.addCrossings(
    crossingCentres(tiles, tileIndex, S.pedestrians.crossingGather),
    S.pedestrians.crossingReach,
  );
  // nobody walks along the rails where a sidewalk of the street data falls on them (#191)
  if (tracks)
    walkways.keepOffTracks(
      tracks.edges.filter((/** @type {number[]} */ e) => e[3] === 0),
      S.pedestrians.sidewalkOffset,
      S.pedestrians,
    );
  walkers = new Pedestrians(walkways, S.pedestrians, S.passengers.looks, Math.random);
  walkerSprites = new BillboardPool(peopleAtlas(S.passengers.looks), S.passengers.looks, S.budget.capacity);
  scene.add(walkerSprites.mesh);
  trafficLook = new TrafficLook(scene, S.traffic, S.lights, S.budget.capacity, S.indicators);
  signalLook = new SignalLook(scene, signals, (x, y) => hf.h(x, y), S.signals);
  // the signals of every tram route, once each (the routes of a line share their tracks)
  const seen = new Set();
  const signalHeads = [...tramLines, ...tramDirections.flatMap((d) => d.tramLines)].filter((l) => {
    const key = Math.round(l.x) + '_' + Math.round(l.y);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  tramSignalLook = new TramSignalLook(scene, signalHeads, (x, y) => hf.h(x, y), {
    poleHeight: S.signals.poleHeight,
    headSize: S.tramSignals.headSize,
  });
  solid = {
    hit: (x, y) => world.index.hit(x, y) || fleet.hit(x, y) || tramAt(x, y) || traffic.hit(x, y, busZ),
  };
  otherTrams = new OtherTrams(scene, TRAM_SHAPE, S, (id) => ({
    id,
    color: networkData?.lines.find((/** @type {{id: string}} */ l) => l.id === id)?.color ?? '#808080',
  }));
  if (tramShape) {
    tramLook = makeTram(tramShape, S, line);
    bus = /** @type {ReturnType<typeof makeBus>} */ (/** @type {unknown} */ (tramLook));
    scene.add(...tramLook.others);
  } else bus = makeBus(B, S.lights, S.camera, S.indicators, line.id);
  scene.add(bus.group);
  // headlights at the front corners of the bus, aimed at the road ahead
  headlights.forEach((light, i) => {
    const side = (i ? 1 : -1) * (B.bodyWidth / 2 - 0.35);
    light.position.set(B.bodyLength - B.rearOverhang, 0.9, side);
    light.target.position.set(B.bodyLength - B.rearOverhang + 30, 0, side);
    bus.group.add(light, light.target);
  });
  if (bus.trailer) scene.add(bus.trailer.group);
  minimap = new Minimap($('map'), map, line);
  minimap.setTrack(track);
  minimap.setOtherStops(otherPlaces);
  const lineIds = networkData ? networkData.lines.map((/** @type {{id: string}} */ l) => l.id) : [line.id];
  minimap.setColours(mapColours(lineIds, S.minimap));
  if (P.map) minimap.zoomBy(P.map);
  buildSynoptic();
  $('svc').textContent = t('game.serviceInfo', {
    date: dateLabel(gameDate, document.documentElement.lang),
    day: dayLabel(dayTypeOn(line.calendar, serviceDay)),
    time: P.dep,
  });
  updateDaylight();
  if (TRAM && P.s === null) placeTram(tramStopList[0].front);
  else placeOnRoute(P.s !== null ? P.s : Math.max(0, track.stops[0].s - 4));
  // arrets deja derriere le point de depart (mode test)
  const seed = serviceSeed(P.dep, P.route);
  const plan = drawService(track.stops.length, seed, S.gameplay, S.passengers, TRAM);
  // people get off and on through every door of a tram, through the front door of a bus
  service = new StopService(track.stops, plan, S.gameplay, S.passengers, TRAM, TRAM ? TRAM_DOORS.length : 1);
  const PX = S.passengers;
  crowd = new Crowd(
    scene,
    hf,
    TRAM
      ? tramStopList.map((stop) => stop.waits)
      : places.map((p, i) => busWaitAnchors(p, world.shelters[i])),
    plan.stops.map((r) => r.board),
    TRAM
      ? { along: PX.tramWaitSpread, front: 0, back: PX.tramWaitDepth, gap: PX.waitGap }
      : { along: PX.waitSpread, front: PX.waitFront, back: PX.waitBack, gap: PX.waitGap },
    seed,
    S.passengers,
    S.budget,
    bus.interior,
  );
  if (debug && P.stress > 0) stress = new StressTest(scene, track, laneAt, (x, y) => hf.h(x, y), P.stress, S);
  service.reset(progress);
  if (P.stop) {
    const i = findStop(track.stops, P.stop);
    if (i >= 0) placeAtStop(i);
    else
      toast(
        t('debug.unknownStop', { stop: P.stop, stops: track.stops.map((st) => st.name).join(', ') }),
        'bad',
      );
  }
  // debug: start at a place of the map (?debug&at=x,y,heading)
  if (debug && P.at) teleport(P.at.x, P.at.y, P.at.h ?? drive.h);
  // debug: free flight from a camera place (?debug&eye=x,y,height,heading,pitch)
  if (debug && P.eye) {
    setFlying(true);
    fly.start(P.eye.x, P.eye.y, hf.h(P.eye.x, P.eye.y) + P.eye.height, P.eye.yaw, P.eye.pitch);
    world.tiles.update(fly.x, fly.y, Infinity);
  }
  if (debug) showDebug(true);
  // mode test : ?auto&ff=40 -> simule 40 s d'un coup (pilote automatique)
  const ff = +(new URLSearchParams(location.search).get('ff') || 0);
  for (let i = 0; i < ff * S.simulation.stepsPerSecond; i++) update(STEP);
  // the tiles around the start (or the test position), before the first frame
  world.tiles.update(drive.x, drive.y, Infinity);
  document.body.dataset.progress =
    progress.toFixed(1) +
    ' / off ' +
    offT.toFixed(1) +
    ' / v ' +
    drive.v.toFixed(2) +
    ' / next ' +
    service.next +
    ' / bumps ' +
    bumps +
    ' / red ' +
    redLightsRun +
    ' / traffic wait ' +
    trafficWaitMax.toFixed(1) +
    ' / lat ' +
    nearest(drive.center.x, drive.center.y, progress, 60).d.toFixed(1);
  loadProgress.step('world', 1, 1);
  $('loading').hidden = true;
  releaseLoadBus();
  fadeOutMusic(music, S.audio.menuMusicFade);
  running = true;
  toast(t('toast.serviceStart', { time: P.dep, stop: track.stops[track.stops.length - 1].name }), 'info');
}

function buildSynoptic() {
  const box = $('trStops');
  box.innerHTML = '';
  track.stops.forEach((st, i) => {
    const d = document.createElement('div');
    d.className = 'st';
    d.id = 'st' + i;
    d.title = st.name;
    d.style.left = (st.s / track.length) * 100 + '%';
    box.appendChild(d);
  });
}

// ------------------------------------------------------------------ simulation
/**
 * The trams call the junctions ahead for priority and release them once cleared (#139): the player's tram
 * and the other trams (#140).
 */
function callJunctions() {
  const reach = S.tramSignals.callDistance,
    length = TRAM_SHAPE.tram.length;
  const wanted = rail ? calledGroups(tramLines, rail.front, length, reach) : new Set();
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
  const run = runAtStop(tramLines, tramFront, tram.front, (group) => signals.tramLight(group));
  // the farthest point reached: a signal passed again after backing up is not run twice (#165)
  tramFront = Math.max(tramFront, tram.front);
  if (run && tram.v >= p.runMinSpeed) {
    tramSignalsRun++;
    toast(t('toast.tramSignal'), 'bad');
  }
  const limit = currentLimit(tram);
  if (!speeding && tram.v > limit + p.overspeedTolerance / 3.6) {
    speeding = true;
    toast(t('toast.tramSpeeding', { limit: Math.round(limit * 3.6) }), 'bad');
  } else if (tram.v <= limit) speeding = false;
}

/** Speed limit of the tram now (m/s). @param {RailDrive} tram */
function currentLimit(tram) {
  return limitAt(tramLimits, driveTrack.step, tram.front, tram.tram.length);
}

/**
 * What the cars and bikes stop before: the player's bus and the other buses near it, as discs along each bus.
 * @param {{x: number, y: number}} centre @returns {import('./traffic.js').Obstacle[]}
 */
function trafficObstacles(centre) {
  const r = B.bodyWidth / 2 + 0.3;
  /** @type {import('./traffic.js').Obstacle[]} */
  const out = [];
  /**
   * @param {number} x @param {number} y @param {number} h @param {number} length @param {number} v centre
   * @param {boolean} priority the player's bus (#95) @param {number} [z] height, to tell the levels apart (#75)
   */
  const discs = (x, y, h, length, v, priority, z = undefined) => {
    const count = Math.max(2, Math.ceil(length / r));
    for (let k = 0; k < count; k++) {
      const along = -length / 2 + r / 2 + ((length - r) * k) / (count - 1);
      out.push({ x: x + Math.cos(h) * along, y: y + Math.sin(h) * along, r, v, h, priority, z });
    }
  };
  // the tram: each module along its own heading (#139)
  if (rail)
    rail.modules().forEach((pose, k) => {
      const length = rail.tram.modules[k];
      const x = pose.x + (Math.cos(pose.h) * length) / 2,
        y = pose.y + (Math.sin(pose.h) * length) / 2;
      discs(x, y, pose.h, length, Math.max(0, drive.v), true, busZ);
    });
  // the player's bus: from its front back over its whole length, rear body included (taken straight)
  const middle = B.bodyLength / 2 - playerLength / 2;
  if (!rail)
    discs(
      centre.x + Math.cos(drive.h) * middle,
      centre.y + Math.sin(drive.h) * middle,
      drive.h,
      playerLength,
      Math.max(0, drive.v),
      true,
      busZ,
    );
  // and the room just before its nose, where a crossing car would stop it (#95)
  const claim = B.bodyLength / 2 + r;
  out.push({
    x: centre.x + Math.cos(drive.h) * claim,
    y: centre.y + Math.sin(drive.h) * claim,
    r,
    v: Math.max(0, drive.v),
    h: drive.h,
    priority: true,
    z: busZ,
  });
  for (const b of fleet.buses)
    if (Math.hypot(b.x - centre.x, b.y - centre.y) < S.traffic.despawnRadius)
      discs(b.x, b.y, b.h, S.bus.bodyLength, 0, false);
  // the other trams, module by module; the traffic gives way to them (#140)
  for (const b of trams.buses)
    if (Math.hypot(b.x - centre.x, b.y - centre.y) < S.traffic.despawnRadius)
      modulePoses(tramDirections[b.dir].track, b.s, TRAM_SHAPE.tram).forEach((pose, k) => {
        const length = TRAM_SHAPE.tram.modules[k];
        const x = pose.x + (Math.cos(pose.h) * length) / 2,
          y = pose.y + (Math.sin(pose.h) * length) / 2;
        discs(x, y, pose.h, length, b.v, true, b.z);
      });
  return out;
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
 * Whether the player's bus is about to drive over a point, by the rule of Traffic.approaching.
 * @param {number} x @param {number} y @param {boolean} impatient only when very close
 */
function busComing(x, y, impatient) {
  const c = drive.center;
  const dx = x - c.x,
    dy = y - c.y;
  const d = Math.hypot(dx, dy);
  if (drive.v <= 0.5) return false;
  if (d < S.pedestrians.clearNear + B.bodyLength / 2) return true;
  return !impatient && d < S.pedestrians.clearRadius && dx * Math.cos(drive.h) + dy * Math.sin(drive.h) > 0;
}

/**
 * The people of the streets nearest to the camera, as sprites.
 * @param {number} x @param {number} y camera (m)
 */
function drawWalkers(x, y) {
  const near = walkers.people
    .map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) }))
    .filter((item) => item.d <= S.pedestrians.drawDistance)
    .sort((a, b) => a.d - b.d)
    .slice(0, walkerSprites.capacity);
  const h = S.passengers.height;
  near.forEach(({ q }, i) =>
    walkerSprites.set(i, q.x, q.y, hf.surface(q.x, q.y, hf.h(q.x, q.y)), h * 0.5, h, q.look),
  );
  walkerSprites.show(near.length);
}

/** @param {number} dt */
function update(dt) {
  const G = S.gameplay;
  clock.tick(dt);
  /** @type {import('../common/types.js').DriveInput} */
  let inp = flying ? { up: false, down: false, left: false, right: false } : combineInput(keys, padInput);
  if (P.auto) inp = autopilot();
  const wasClosed = doors.closed;
  doors.update(dt);
  if (!wasClosed && doors.closed) announceNextStop();
  const doorNoise = doorSound(soundDoors, doors.state);
  if (doorNoise) sound.doors(doorNoise);
  soundDoors = doors.state;
  indicators.update(drive.delta);
  throttle = doors.closed ? Number(inp.up) : 0;
  lever = Number(inp.up) - Number(inp.down);
  const alight = service.request.alight;
  if (!TRAM && stopBell(soundAlight, alight)) sound.bell();
  soundAlight = alight;
  if (!TRAM) {
    const alarm = reverseAlarm(reverseTimer, dt, drive.v, S.audio);
    reverseTimer = alarm.timer;
    if (alarm.beep) sound.reverseBeep();
  }
  const walls = obstacles(solid, hf, () => busZ, ghost);
  // the bus stands still until the doors are closed again (brake on, even on a slope)
  /** @type {'bump' | null} */
  let ev = null;
  /** @param {number} x @param {number} y */
  const onSurface = (x, y) => hf.surface(x, y, busZ);
  const slope = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ hd) =>
    slopeAlong(onSurface, x, y, hd, busZ, 6, S.drive);
  if (doors.closed) ev = drive.update(inp, dt, { slope }, walls);
  else drive.hold();
  // height on the drivable surface, kept by the simulation (fast-forward runs without rendering)
  // a tram keeps the height of its rail track, even after a jump (debug): the deck on a bridge (#164)
  busZ = hf.surface(drive.x, drive.y, rail ? tramZ() : busZ);
  if (drive.bump === 0) bumps++;
  const centre = drive.center;
  const player = { x: centre.x, y: centre.y, h: drive.h, length: playerLength };
  fleet.update(clock.t, dt, player);
  trams.update(clock.t, dt, player);
  const busDiscs = trafficObstacles(centre);
  signals.advance(dt);
  callJunctions();
  if (rail) tramRules(rail);
  traffic.update(dt, centre, [...busDiscs, ...walkers.obstacles()]);
  // a car the driver keeps pushing against, or standing just before the bus held by it, gives way (#95)
  if (doors.closed && !ghost && (inp.up || inp.down || trafficWait > 0)) {
    const nose = B.bodyLength - B.rearOverhang + S.traffic.busGap / 2;
    const ahead = inp.down ? [] : [-1, 0, 1].map((side) => drive.point(nose, (side * B.bodyWidth) / 2));
    // and over its whole body, for a car or a bike that got inside the bus in a turn
    const body = [];
    for (let f = -B.rearOverhang; f <= B.bodyLength - B.rearOverhang; f += 1.5)
      for (const side of [-1, 0, 1]) body.push(drive.point(f, (side * B.bodyWidth) / 2));
    traffic.pushedBy([...drive.probes(), ...ahead, ...body], drive.h, dt, busZ);
  }
  walkers.update(dt, centre, {
    vehicleComing: (x, y, impatient) =>
      traffic.approaching(x, y, impatient ? 0 : S.pedestrians.clearRadius, S.pedestrians.clearNear) ||
      busComing(x, y, impatient),
    vehicleWaiting: (x, y) =>
      traffic.waiting(x, y, S.pedestrians.clearNear) ||
      (drive.v <= 0.5 && Math.hypot(x - centre.x, y - centre.y) < S.pedestrians.clearNear + B.bodyLength / 2),
    blocked: (x, y) => busDiscs.some((o) => Math.hypot(o.x - x, o.y - y) < o.r),
  });
  if (ev) toast(t('toast.' + ev), 'bad');
  const nose = drive.point(B.bodyLength - B.rearOverhang, 0);
  if (!TRAM && redLights.step(nose.x, nose.y, drive.h, drive.v) >= 0) {
    redLightsRun++;
    toast(t('toast.redLight'), 'bad');
  }

  // suivi du parcours
  const c = drive.center;
  let n = nearest(c.x, c.y, progress, 60);
  if (n.d > 25) {
    const g = nearest(c.x, c.y, 0, 0);
    if (g.d < n.d) n = g;
  }
  progress = n.s;
  offT = n.d > G.offRouteDistance ? offT + dt : 0;
  $('offroute').hidden = offT < G.offRouteDelay;

  // stop service: the front door (front right of the bus) at the stop, doors open long enough; the first
  // door of a tram on the platform side, anywhere near its place (#139)
  const st = track.stops[service.next];
  const side = doorSide();
  const door = drive.point(doorAhead(), (side * B.bodyWidth) / 2);
  const allDoors = rail?.rail
    ? TRAM_DOORS.map((offset) => rail.rail?.pos(rail.front - offset, (side * B.bodyWidth) / 2) ?? door)
    : [door];
  const at = service.next;
  const slack = TRAM ? S.tramCar.stopSlack : 0;
  const { event, moves } = service.update(dt, {
    progress,
    doorDistance: st ? Math.max(0, Math.hypot(door.x - st.x, door.y - st.y) - slack) : Infinity,
    doorsOpen: doors.open,
    onRoute: n.d < 25,
  });
  for (const move of moves) {
    if (move === 'board') crowd.board(at, allDoors);
    // people step off away from the vehicle, on the platform side
    else crowd.alight(allDoors, side > 0 ? drive.h : drive.h + Math.PI);
  }
  if (event) stopToast(event);
}

/**
 * The speed limit sign and the next tram signal on the dashboards (#139).
 * @param {RailDrive} tram
 */
function tramHud(tram) {
  const now = currentLimit(tram);
  const limit = String(Math.round(now * 3.6));
  for (const id of ['limitSign', 'cabLimit']) {
    $(id).hidden = false;
    $(id).textContent = limit;
    $(id).classList.toggle('over', speeding);
  }
  // the next lower limit, so that the driver brakes before it (#190)
  const ahead = nextLimit(tramLimits, driveTrack.step, tram.front, now, S.tramSignals.limitLookAhead);
  for (const id of ['nextLimit', 'cabNextLimit']) {
    const box = $(id);
    box.hidden = !ahead;
    if (!ahead) continue;
    /** @type {HTMLElement} */ (box.querySelector('.limit')).textContent = String(
      Math.round(ahead.limit * 3.6),
    );
    /** @type {HTMLElement} */ (box.querySelector('.distance')).textContent = t('game.nextLimitDistance', {
      distance: Math.round(ahead.distance / 10) * 10,
    });
  }
  const next = tramLines.find((l) => l.s >= tram.front - 1 && l.s - tram.front < S.tramSignals.callDistance);
  for (const id of ['tramSignal', 'cabSignal']) {
    $(id).hidden = !next;
    $(id).className = 'tramSignal ' + (next ? signals.tramLight(next.group) : '');
  }
}

/** Test pilot (?auto): drives the line the buses drive (#85) and stops at the red lights. */
function autopilot() {
  // 8 m ahead: a longer look cuts the corners onto the bridges, over the quays (water collision)
  const look = driveTrack.pos(progress + 8);
  const c = drive.point(B.wheelbase, 0);
  const want = Math.atan2(look.y - c.y, look.x - c.x);
  let err = want - drive.h;
  while (err > Math.PI) err -= 2 * Math.PI;
  while (err < -Math.PI) err += 2 * Math.PI;
  const nose = drive.point(B.bodyLength - B.rearOverhang, 0);
  const front = rail
    ? rail.front
    : projectOnTrack(driveTrack, nose.x, nose.y, progress + B.bodyLength / 2, 20).s;
  // once it brakes for a line, it waits there until green (its speed no longer decides); the tram waits
  // for its own signal (#139)
  const gap = stopLineAhead(
    ownStopLines,
    front,
    rail
      ? (group) => (signals.tramLight(group) === 'go' ? 'green' : 'red')
      : (group, phase) => signals.light(group, phase),
    autopilotHolds ? 0 : drive.v,
    lightRule,
  );
  autopilotHolds = gap !== null;
  // and it keeps its distance from the vehicles ahead on its line (the cars do the same with it)
  let clear = Infinity;
  for (let d = 1; d <= 15 && clear === Infinity; d += 1.5) {
    const p = driveTrack.pos(front + d);
    if (traffic.hit(p.x, p.y) || fleet.hit(p.x, p.y)) clear = d - S.fleet.gap;
  }
  // aim a metre before the line: the bus brakes progressively
  const room = Math.min(gap === null ? Infinity : gap - 1, clear);
  const top = rail ? Math.min(S.simulation.autopilotSpeed, currentLimit(rail)) : S.simulation.autopilotSpeed;
  const speed = Math.min(top, approachSpeed(room, S.traffic.braking));
  // held by the traffic: waiting for a vehicle ahead, or wanting to go and not moving (pushed back)
  const held = (clear < 3 || speed > 1) && drive.v < S.traffic.stuckSpeed;
  trafficWait = held ? trafficWait + STEP : 0;
  trafficWaitMax = Math.max(trafficWaitMax, trafficWait);
  // never the brake at a standstill: it would reverse
  return {
    up: drive.v < speed,
    down: drive.v > speed + 0.5 && drive.v > 0.3,
    left: err > 0.03,
    right: err < -0.03,
  };
}

/** Toast for a stop that was served, missed or passed without request. @param {StopEvent} event */
function stopToast(event) {
  const st = track.stops[event.index];
  if (event.type === 'served') {
    const late = clock.t - clock.sched(st);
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
  const on = indicators.side !== null && blinkOn(clock.t, S.indicators);
  const left = on && indicators.side === 'left',
    right = on && indicators.side === 'right';
  bus.setIndicators(left, right);
  for (const id of ['blinkL', 'cabBlinkL']) $(id).classList.toggle('on', left);
  for (const id of ['blinkR', 'cabBlinkR']) $(id).classList.toggle('on', right);
  if (on !== blinkWasOn && (on || indicators.side)) sound.tick(S.indicators.tickHz, S.indicators.tickGain);
  blinkWasOn = on;
}

function announceNextStop() {
  const st = track.stops[service.next];
  if (st) toast(t('toast.nextStop', { stop: st.name }), 'info');
  else toast(t('toast.endOfService'), 'good');
  // like the on-board announcements, the line and its direction (its last stop) at every stop
  const terminus = track.stops[track.stops.length - 1]?.name ?? '';
  const direction = t('speech.direction', { line: line.id, terminus });
  sound.say(st ? `${direction} ${t('speech.nextStop', { stop: st.name })}` : t('speech.terminus'));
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

// ------------------------------------------------------------------ rendu
const tmpV = new THREE.Vector3();

/**
 * Rear body of an articulated bus: at the joint, along the trailer heading, tilted with the ground.
 * @param {number} dt @param {(x: number, y: number) => number} surface ground height under the bus
 */
function renderRearBody(dt, surface) {
  const rear = bus.trailer,
    trailer = drive.trailer;
  if (!rear || !trailer) return;
  const joint = trailer.hitch(drive.x, drive.y, drive.h);
  const axle = trailer.state;
  const zJoint = surface(joint.x, joint.y);
  rear.group.position.set(joint.x, zJoint, -joint.y);
  rear.group.rotation.set(0, axle.h, 0);
  const back = trailer.point(-trailer.g.trailerRearOverhang);
  const length = trailer.g.trailerWheelbase + trailer.g.trailerRearOverhang;
  rear.body.rotation.set(0, 0, Math.atan2(zJoint - surface(back.x, back.y), length));
  for (const w of rear.wheels) w.rotation.z -= (drive.v * dt) / 0.5;
}
/** @param {number} dt */
function render(dt) {
  // bus : position, cap, assiette selon le relief
  const g = bus.group,
    c = drive.center;
  /** @param {number} x @param {number} y */
  const sh = (x, y) => hf.surface(x, y, busZ);
  busZ = sh(drive.x, drive.y);
  const z = sh(c.x, c.y);
  g.position.set(drive.x, busZ, -drive.y);
  g.rotation.set(0, drive.h, 0);
  /** surface height at a point of the bus frame (ahead, to the right), with its distance from the bus point */
  const sample = (/** @type {number} */ ahead, /** @type {number} */ side) => {
    const q = drive.point(ahead, side);
    return { z: sh(q.x, q.y), distance: Math.hypot(ahead, side) };
  };
  const tilt = bodyTilt(
    {
      front: sample(B.bodyLength - B.rearOverhang, 0),
      rear: sample(-B.rearOverhang, 0),
      left: sample(B.wheelbase / 2, -1.2),
      right: sample(B.wheelbase / 2, 1.2),
    },
    busZ,
    B.bodyLength,
    2.4,
    S.drive,
  );
  const pitch = tilt.pitch;
  const roll = tilt.roll + ((drive.v * drive.v * Math.tan(drive.delta)) / B.wheelbase) * 0.012;
  bus.body.rotation.set(roll, 0, pitch);
  bus.setBrake(drive.braking || !doors.closed);
  showIndicators();
  for (const w of bus.wheels) w.rotation.z -= (drive.v * dt) / 0.5;
  renderRearBody(dt, sh);
  if (rail && tramLook) {
    tramLook.placeModules(rail.modules(), sh);
    tramLook.setCab(lever, dt, Math.abs(drive.v) * 3.6, !doors.closed);
  }

  tunnelDark = tunnelShade(tunnelDark, !flying && inTunnel(c.x, c.y, z) !== null, dt, S.tunnels);

  // camera
  const inside = flying ? null : interiorView();
  const m = CAMS[Math.min(camMode, CAMS.length - 1)];
  if (flying) flyCamera(dt);
  else if (inside) insideCamera(dt, inside);
  else followCamera(dt, m, sh);
  bus.interior.visible = inside !== null;
  document.body.classList.toggle('cabin', inside === 'cabin');
  const fov = inside ? insideView(inside).fov : m.fov,
    near = inside ? S.camera.interiorNear : 1;
  if (camera.fov !== fov || camera.near !== near) {
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  // the steering wheel of the dashboard turns about its column (#42)
  bus.interior.userData.wheel.rotation.y = steeringWheelAngle(drive.delta, B.steeringRatio);
  sky.position.copy(camera.position);
  world.water.uniforms.time.value += dt;
  world.landmarks?.update(clock.t);
  crowd.update(dt, service.onBoard);
  crowd.draw(camera.position.x, -camera.position.z);
  // the detailed tiles follow the free-flight camera while flying (#124), the bus otherwise
  if (flying) streamTiles(fly.x, fly.y);
  else streamTiles(c.x, c.y);
  if (flying) world.tiles.update(fly.x, fly.y, S.tiles.buildBudget);
  else world.tiles.update(c.x, c.y, S.tiles.buildBudget);
  otherTrams.draw(trams.buses, tramDirections, camera.position.x, -camera.position.z, (x, y, zRef) =>
    hf.surface(x, y, zRef),
  );
  otherBuses.draw(fleet.buses, fleetLines, camera.position.x, -camera.position.z, (x, y, zRef) =>
    hf.surface(x, y, zRef),
  );
  drawWalkers(camera.position.x, -camera.position.z);
  signalLook.update();
  tramSignalLook?.update((group) => signals.tramLight(group));
  trafficLook.draw(
    traffic.vehicles,
    camera.position.x,
    -camera.position.z,
    (x, y, zRef) => hf.surface(x, y, zRef ?? hf.h(x, y)),
    clock.t,
  );
  if (stress) {
    stress.update(dt, { x: c.x, y: c.y, h: drive.h });
    stress.draw(camera.position.x, -camera.position.z);
  }

  // soleil et ombres centres sur le bus
  sun.target.position.set(c.x, z, -c.y);
  sun.position.copy(tmpV.copy(sunDir).multiplyScalar(400).add(sun.target.position));
  post.mat.uniforms.focus.value = m.focus;
  // no tilt-shift blur from inside the bus
  post.mat.uniforms.blur.value = inside ? 0 : m.blur;
  renderer.info.reset(); // counted over the whole frame (post-processing and mirrors draw several passes)
  post.render(scene, camera, inside ? bus.interior : null);
  // a screenshot must be read right after the frame is drawn, before the browser clears it (#193)
  if (shotRequest) {
    shotRequest(canvas);
    shotRequest = null;
  }
  if (inside === 'cabin') {
    mirrors.render(scene, bus.body, bus.interior, innerWidth, innerHeight);
    const rects = mirrors.rects(innerWidth, innerHeight);
    placeFrame($('mirrorL'), rects.left);
    placeFrame($('mirrorR'), rects.right);
    placeFrame($('mirrorC'), rects.inside);
  }

  hud();
  // the simulated buses (the chosen line and the lines through its tiles), then the timetable of the others
  const simulated = [
    ...fleet.buses.map((b) => ({ x: b.x, y: b.y, line: fleetLines[b.dir], tram: false })),
    ...trams.buses.map((b) => ({ x: b.x, y: b.y, line: tramDirections[b.dir].line, tram: true })),
  ];
  const skip = new Set([...fleetLines, ...tramDirections.map((d) => d.line)]);
  const scheduled = networkBuses(networkRoutes, networkStep, clock.t, S.fleet, skip);
  minimap.draw({ x: c.x, y: c.y, h: drive.h }, service.next, [...simulated, ...scheduled]);
}

/**
 * The buses of the other lines through the loaded tiles drive in the world too (#130): their line files are
 * loaded and each route with departures that day becomes a direction of the fleet.
 * @param {import('./lineNetwork.js').NetworkData} network @param {{x0: number, y0: number, size: number}} tileIndex
 * @param {Map<string, unknown>} tiles loaded tiles @param {string} serviceDay "YYYYMMDD"
 * @param {import('./fleet.js').FleetDirection[]} directions completed in place
 * @param {(route: import('../common/types.js').Route, step: number) => {track: Track, lines: import('./signals.js').RouteStopLine[]}} drivable
 * @param {(file: string) => Promise<import('../common/types.js').LineData>} get
 * @param {(done: number, count: number) => Promise<void>} lineDone after each line: the loading goes on (#201)
 */
async function addOtherLines(network, tileIndex, tiles, serviceDay, directions, drivable, get, lineDone) {
  const trams = new Set(network.lines.filter((l) => l.mode === 'tram').map((l) => l.id));
  const ids = linesThrough(network, tileLoaded(tileIndex, tiles)).filter(
    (id) => id !== line.id && !trams.has(id),
  );
  const others = await Promise.all(ids.map((id) => get(`lines/${encodeURIComponent(id)}.json`)));
  for (const [k, other] of others.entries()) {
    other.routes.forEach((route, i) => {
      const departures = departuresOf(other, [i], serviceDay).map((d) => toSec(d.time));
      if (!departures.length) return;
      directions.push({ ...drivable(route, other.step), departures, lane: () => 0 });
      fleetLines.push(other.id);
    });
    await lineDone(k + 1, others.length);
  }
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
 * @param {{x0: number, y0: number, size: number}} tileIndex @param {Map<string, unknown>} tiles
 * @param {string} serviceDay @param {(path: string) => Promise<any>} get
 * @returns {Promise<TramDirection[]>}
 */
async function tramRoutes(network, tracks, tileIndex, tiles, serviceDay, get) {
  const ids = new Set(network.lines.filter((l) => l.mode === 'tram').map((l) => l.id));
  const through = linesThrough(network, tileLoaded(tileIndex, tiles)).filter((id) => ids.has(id));
  /** @type {import('../common/types.js').LineData[]} */
  const datas = await Promise.all(
    through.map((id) => (id === line.id ? line : get(`lines/${encodeURIComponent(id)}.json`))),
  );
  /** @type {TramDirection[]} */
  const out = [];
  for (const data of datas)
    data.routes.forEach((route, i) => {
      const departures = departuresOf(data, [i], serviceDay).map((d) => toSec(d.time));
      const bare = departures.length ? railOf(tracks, data, i, []) : null;
      if (!bare) return;
      const fronts = tramStopsOf(tracks, bare.track, data.id, i, route.stops);
      // the timetable of each stop, at the place where the front of the tram stops
      const stops = route.stops.map((stop, k) => ({ ...stop, s: fronts[k].front }));
      const rail = new Track({ ...route, pts: trackPoints(bare.track), stops }, data.step);
      const tramLines = tramStopLines(rail, signals.junctions, S.tramSignals.poleSetback);
      out.push({
        track: rail,
        departures,
        lane: () => 0,
        lines: tramLines.map((l) => ({ s: l.s, group: l.group, phase: /** @type {0} */ (0) })),
        tramLines,
        line: data.id,
        route: i,
      });
    });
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
  return camMode >= CAMS.length ? INTERIOR[camMode - CAMS.length] : null;
}

/**
 * Automatic yaw and pitch of the current view (start and end of a mouse drag). The views from inside turn
 * in the frame of the vehicle (yaw 0 straight ahead), like the head of the driver (#174).
 */
function autoView() {
  const inside = interiorView();
  return inside ? { yaw: 0, pitch: insideView(inside).pitch } : { yaw: camYaw, pitch: CAMS[camMode].pitch };
}

/**
 * Camera at an eye inside the bus, moving with the body (slope and roll), looking ahead or where the mouse
 * turned it.
 * @param {number} dt @param {(typeof INTERIOR)[number]} id
 */
function insideCamera(dt, id) {
  const eye = eyePosition(insideView(id), B);
  bus.group.updateMatrixWorld();
  const p = bus.body.localToWorld(tmpV.set(eye.x, eye.y, eye.z));
  // the view turned with the mouse keeps its angle to the vehicle when it turns (#174)
  const view = orbit.view(dt, 0, insideView(id).pitch);
  const look = lookTarget({ x: p.x, y: -p.z, z: p.y }, drive.h + view.yaw, view.pitch);
  $('camReset').hidden = orbit.state === 'auto';
  camera.position.copy(p);
  camera.lookAt(look.x, look.z, -look.y);
  // keep the exterior cameras turned with the bus for when the player switches back
  camYaw = drive.h;
}

/**
 * Camera following the bus in the current camera mode, or orbiting it after a mouse drag.
 * @param {number} dt @param {(typeof CAMS)[number]} m @param {(x: number, y: number) => number} sh
 */
function followCamera(dt, m, sh) {
  const c = drive.center;
  let dy = drive.h - camYaw;
  while (dy > Math.PI) dy -= 2 * Math.PI;
  while (dy < -Math.PI) dy += 2 * Math.PI;
  camYaw += dy * (1 - Math.exp(-dt / m.followTime));
  const view = orbit.view(dt, camYaw, m.pitch);
  const D = m.distance * zoom;
  const tx = c.x + Math.cos(drive.h) * m.ahead,
    ty = c.y + Math.sin(drive.h) * m.ahead;
  const tz = sh(tx, ty) + S.camera.targetHeight;
  const cx = tx - Math.cos(view.yaw) * Math.cos(view.pitch) * D,
    cy = ty - Math.sin(view.yaw) * Math.cos(view.pitch) * D;
  const high = tz + Math.sin(view.pitch) * D;
  const floor = inTunnel(c.x, c.y, busZ);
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
  $('camReset').hidden = orbit.state === 'auto';
  camera.position.set(place.x, place.z, -place.y);
  camera.lookAt(tx, tz, -ty);
}

/** Debug free flight: arrows / ZQSD move, Space / X rise and sink, Shift goes faster. @param {number} dt */
function flyCamera(dt) {
  fly.update(
    {
      forward: keys.up,
      back: keys.down,
      left: keys.left,
      right: keys.right,
      up: flyKeys.up,
      down: flyKeys.down,
      fast: flyKeys.fast,
    },
    dt,
    (x, y) => hf.h(x, y),
  );
  const look = fly.target;
  $('camReset').hidden = true;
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
  const [latitude, longitude] = lineIndex.origin;
  const now = skyAt(parisToUtc(gameDate, clock.t + lightShift), latitude, longitude);
  const look = skyLook(now.sun, now.moon, now.moonLit, S.daylight);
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
  // the tunnel lights the vehicle, not the sky (#175)
  hemi.intensity = look.ambientIntensity * daylightShare(tunnelDark, S.tunnels);
  sun.color.setRGB(...look.light.colour, srgb);
  sun.intensity = look.light.intensity * (1 - tunnelDark);
  sunDir.set(...towards(look.light));
  world.setNight(look.night);
  setBillboardLight(look.billboard);
  trafficLook.setNight(look.night);
  setBusLights(look.night * S.lights.vehicleLightGlow);
  for (const light of headlights) light.intensity = (look.night * S.lights.headlightIntensity) / 2;
  const c = drive.center;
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
  $('clk').textContent = hms(clock.t);
  $('spd').textContent = String(Math.round(Math.abs(drive.v) * 3.6));
  if (rail) tramHud(rail);
  const c = drive.center;
  $('alt').textContent = Math.round(busZ) + ' m';
  const sl = slopeAlong((x, y) => hf.surface(x, y, busZ), c.x, c.y, drive.h, busZ, 10, S.drive) * 100;
  $('slope').textContent = (sl > 0 ? '+' : '') + sl.toFixed(1) + ' %';
  const st = track.stops[service.next];
  const request = service.request;
  $('saeAlight').classList.toggle('on', request.alight > 0);
  $('saeBoard').classList.toggle('on', request.board > 0);
  $('saeOnBoard').textContent = t('game.onBoard', { count: service.onBoard });
  $('doorsState').textContent = t('game.doors.' + doors.state);
  $('doorsState').className = 'doors ' + doors.state;
  $('cabSpeed').textContent = String(Math.round(Math.abs(drive.v) * 3.6));
  $('cabStop').classList.toggle('on', request.alight > 0);
  $('cabDoors').classList.toggle('on', !doors.closed);
  if (st) {
    $('saeStop').textContent = st.name;
    const d = Math.max(0, st.s - progress - (B.bodyLength - B.rearOverhang));
    $('saeDist').textContent = d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m';
    $('saeSched').textContent = t('game.scheduled', { time: hm(clock.sched(st)) });
    const late = clock.t - clock.sched(st);
    const e = $('saeDelta');
    const shown = S.gameplay.saeDeltaThreshold,
      coloured = S.gameplay.onTimeTolerance;
    e.textContent =
      late > shown
        ? t('game.late', { delta: delta(late) })
        : late < -shown
          ? t('game.early', { delta: delta(late) })
          : t('game.onTime');
    e.className = late > coloured ? 'late' : late < -coloured ? 'early' : '';
  } else {
    $('saeStop').textContent = t('game.terminus');
    $('saeDist').textContent = '';
    $('saeSched').textContent = '';
    $('saeDelta').textContent = '';
  }
  $('trDone').style.width = (progress / track.length) * 100 + '%';
  $('trBus').style.left = (progress / track.length) * 100 + '%';
  track.stops.forEach((s, i) => {
    const el = $('st' + i);
    el.className = 'st' + (s.served ? ' ok' : s.missed ? ' miss' : i === service.next ? ' nx' : '');
  });
}

// ------------------------------------------------------------------ debug (?debug or settings, src/hd2d/debug.js)
/** Distance along the route of the front door when the bus stands at a stop. */
const doorAhead = () => B.bodyLength - B.rearOverhang - B.frontDoorSetback;

/** Place the bus with its front door at stop `i`. @param {number} i */
function placeAtStop(i) {
  if (TRAM) placeTram(tramStopList[i].front);
  else placeOnRoute(Math.max(0, track.stops[i].s - doorAhead()));
  service.reset(progress);
  doors.reset();
  toast(t('debug.teleported', { stop: track.stops[i].name }));
}

/**
 * Move the bus anywhere: its centre at (x, y), heading `h` (by default its own); refused where a building or
 * the water touches it, unless collisions are off (K). Returns whether the bus moved.
 * @param {number} x @param {number} y @param {number} [h]
 */
function teleport(x, y, h = drive.h) {
  const before = { x: drive.x, y: drive.y, h: drive.h, z: busZ };
  drive.placeCentre(x, y, h);
  // on a bridge the deck wins over the ground below (within reach of the ground height)
  busZ = hf.surface(x, y, hf.h(x, y));
  if (drive.blocked(obstacles(solid, hf, () => busZ, ghost))) {
    drive.place(before.x, before.y, before.h);
    busZ = before.z;
    toast(t('debug.blocked'), 'bad');
    return false;
  }
  progress = nearest(x, y, 0, 0).s;
  camYaw = drive.h;
  service.reset(progress);
  doors.reset();
  const st = track.stops[service.next];
  toast(t('debug.moved', { stop: st ? st.name : t('game.terminus') }));
  return true;
}

/**
 * Minimap click in debug mode (#180): a tram goes to the nearest point of its rails, a bus onto the
 * right-hand lane of the nearest road, heading with the traffic; with no road in reach it stays put.
 * @param {number} x @param {number} y
 */
function pickPlace(x, y) {
  if (rail) return void teleport(x, y);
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
    line: line.id,
    route: P.route,
    vehicle: TRAM ? 'tram' : P.bus,
  };
  shotRequest = (source) => {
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
    if (reportDraft) reportDraft.shot = shot.toDataURL('image/jpeg', 0.7);
  };
  const kinds = /** @type {HTMLSelectElement} */ ($('reportKind'));
  if (!kinds.options.length)
    for (const kind of REPORT_KINDS) kinds.add(new Option(t('report.kinds.' + kind), kind));
  kinds.value = 'other';
  const text = /** @type {HTMLTextAreaElement} */ ($('reportText'));
  text.value = '';
  text.placeholder = t('report.text');
  $('reportPlace').textContent = t('report.place', { x: Math.round(px), y: Math.round(py) });
  for (const k of Object.keys(keys)) keys[/** @type {keyof typeof keys} */ (k)] = false;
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
  } else orbit.snap();
  toast(t(on ? 'debug.flyOn' : 'debug.flyOff'));
}

/** Show or hide what the debug mode adds to the screen. @param {boolean} on */
function showDebug(on) {
  $('debug').hidden = !on;
  minimap.onPick = on ? pickPlace : null;
  if (on) void loadReportMarks();
  else minimap.marks = [];
  toast(t(on ? 'debug.on' : 'debug.off'), 'info');
}

/**
 * Switch the debug mode during the game and remember it in the settings; leaving it lands the free
 * flight and gives back the collisions and the normal driving.
 * @param {boolean} on
 */
function setDebug(on) {
  debug = on;
  if (!on) {
    if (flying) setFlying(false);
    ghost = false;
    flyKeys.up = flyKeys.down = flyKeys.fast = false;
    drive.tune(driveParams);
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
    drive.tune(turboParams);
  } else if (is('nextStop') || is('previousStop')) {
    placeAtStop(stepStop(track.stops, progress - B.rearOverhang + doorAhead(), is('nextStop') ? 1 : -1));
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
    drive.tune(driveParams);
  }
  if (isAction('flyUp', e.code, bindings)) flyKeys.up = false;
  if (isAction('flyDown', e.code, bindings)) flyKeys.down = false;
}

function debugPanel() {
  const c = drive.center,
    water = hf.waterLevel(c.x, c.y);
  $('debugInfo').textContent = t('debug.panel', {
    x: c.x.toFixed(1),
    y: c.y.toFixed(1),
    s: progress.toFixed(0),
    ground: hf.h(c.x, c.y).toFixed(1),
    water: water === null ? t('debug.noWater') : water.toFixed(1) + ' m',
    fps: Math.round(fps),
    calls: renderer.info.render.calls,
    triangles: Math.round(renderer.info.render.triangles / 1000),
    models: (stress?.shown.models ?? 0) + otherBuses.shown,
    buses: fleet.buses.length,
    tiles: world.tiles.count,
    sun: sunElevation.toFixed(1),
    traffic: traffic.vehicles.length,
    walkers: walkers.people.length,
    sprites: (stress?.shown.sprites ?? 0) + crowd.pool.geometry.instanceCount,
  });
}

// ------------------------------------------------------------------ manette (#51)
/** state of the gamepad at the last frame, null without one @type {import('../common/gamepad.js').PadState | null} */
let padBefore = null;
/** pedals and wheel from the gamepad, null without one @type {import('../common/types.js').DriveInput | null} */
let padInput = null;
/** tram manipulator asked by the keys or the gamepad: 1 traction, 0 neutral, -1 brake (#139, #51) */
let lever = 0;

/** First gamepad in the standard layout, if any. */
function connectedPad() {
  for (const gamepad of navigator.getGamepads?.() ?? []) {
    const state = padState(gamepad);
    if (state) return state;
  }
  return null;
}

/** Read the gamepad: actions on the buttons that went down, pedals and wheel, view on the right stick. */
function pollPad(/** @type {number} */ dt) {
  const pad = connectedPad();
  if (Boolean(pad) !== Boolean(padBefore)) showControls(pad !== null);
  if (!pad || reportOpen()) {
    padBefore = pad;
    padInput = null;
    return;
  }
  const { pressed, released } = padChanges(padBefore, pad, padBindings);
  padBefore = pad;
  for (const action of pressed) runAction(action, false);
  if (released.includes('horn')) sound.hornStop();
  padInput = paused ? null : padDrive(pad, padBindings, S.gamepad);
  const look = padLook(pad, S.gamepad);
  if ((look.x || look.y) && !flying) {
    const auto = autoView();
    orbit.drag(look.x * S.gamepad.lookSpeed * dt, look.y * S.gamepad.lookSpeed * dt, auto.yaw, auto.pitch);
  }
}

/** Whether the defect report box is open: it takes the controls (#193). */
function reportOpen() {
  return /** @type {HTMLDialogElement} */ ($('reportBox')).open;
}

/** Help bar of the keyboard, or of the gamepad while one is connected. */
function showControls(/** @type {boolean} */ pad) {
  const help = $('keys');
  help.dataset.i18nHtml = pad ? 'game.padKeys' : 'game.keys';
  help.innerHTML = t(help.dataset.i18nHtml);
  if (pad) toast(t('toast.gamepad'));
}

// ------------------------------------------------------------------ boucle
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
  pollPad(el);
  if (!paused) {
    acc += el;
    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
    }
  }
  sound.setEngine(drive.v, throttle, paused, drive.braking);
  render(el);
}
requestAnimationFrame(frame);

/** @param {boolean} p */
function setPause(p) {
  paused = p;
  $('pause').hidden = !p;
}
/**
 * Run a game action pressed on the keyboard or the gamepad.
 * @param {import('../common/keys.js').Action} action @param {boolean} repeat the key is held (auto-repeat)
 * @returns {boolean} whether the action was used
 */
function runAction(action, repeat) {
  if (action === 'doors' && !flying) {
    if (doors.toggle(drive.v)) toast(t('toast.doorsTooFast'), 'bad');
  } else if (action === 'horn' && !flying) {
    // horn of the bus, gong of the tram (#139)
    if (repeat) return true;
    if (TRAM) sound.gong();
    else sound.hornStart();
  } else if (action === 'indicatorLeft') indicators.press('left');
  else if (action === 'indicatorRight') indicators.press('right');
  else if (action === 'map') minimap.cycleSize();
  else if (action === 'pause') setPause(!paused);
  else if (action === 'menu') {
    if (paused) location.href = 'index.html';
    else setPause(true);
  } else if (action === 'camera') {
    camMode = (camMode + 1) % VIEW_COUNT;
    zoom = TRAM ? S.tramCar.cameraZoom : 1;
    orbit.snap();
    const id = interiorView();
    toast(t('toast.camera', { name: t(id ? 'camera.' + id : CAMS[camMode].name) }));
  } else if (action === 'resetView') orbit.reset();
  else if (action === 'guidance' && !TRAM) {
    world.route.visible = !world.route.visible;
    toast(t(world.route.visible ? 'toast.guidanceOn' : 'toast.guidanceOff'));
  } else if (action === 'replace') {
    placeOnRoute(progress - B.rearOverhang);
    toast(t('toast.busReplaced'));
  } else return false;
  return true;
}

/** Actions of the game keys, in the order they are checked. */
const GAME_ACTIONS = /** @type {const} */ ([
  'doors',
  'horn',
  'indicatorLeft',
  'indicatorRight',
  'map',
  'pause',
  'menu',
  'camera',
  'resetView',
  'guidance',
  'replace',
]);

addEventListener('keydown', (e) => {
  // typing a report drives nothing (#193)
  if (/** @type {HTMLDialogElement} */ ($('reportBox')).open) return;
  const k = driveKey(e.code);
  if (k) {
    keys[k] = true;
    e.preventDefault();
  }
  if (!running) return;
  for (const action of GAME_ACTIONS)
    if (isAction(action, e.code, bindings) && runAction(action, e.repeat) && action === 'doors')
      e.preventDefault();
  if (isAction('debug', e.code, bindings)) {
    setDebug(!debug);
    e.preventDefault();
  } else if (debug && debugKey(e)) e.preventDefault();
});
addEventListener('keyup', (e) => {
  const k = driveKey(e.code);
  if (k) keys[k] = false;
  if (isAction('horn', e.code, bindings)) sound.hornStop();
  if (debug) debugKeyUp(e);
});
addEventListener('blur', () => {
  keys.up = keys.down = keys.left = keys.right = false;
  sound.hornStop();
});
// camera libre : glisser avec le bouton gauche sur la vue 3D
/** @type {{x: number, y: number} | null} */
let orbitDrag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !running) return;
  orbitDrag = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('drag');
});
canvas.addEventListener('pointermove', (e) => {
  if (!orbitDrag) return;
  if (flying) fly.turn(e.clientX - orbitDrag.x, e.clientY - orbitDrag.y);
  else {
    const auto = autoView();
    orbit.drag(e.clientX - orbitDrag.x, e.clientY - orbitDrag.y, auto.yaw, auto.pitch);
  }
  orbitDrag = { x: e.clientX, y: e.clientY };
});
const endOrbitDrag = () => {
  orbitDrag = null;
  canvas.classList.remove('drag');
};
canvas.addEventListener('pointerup', endOrbitDrag);
canvas.addEventListener('pointercancel', endOrbitDrag);
$('camReset').onclick = () => orbit.reset();
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const C = S.camera;
    zoom = Math.max(C.zoomMin, Math.min(C.zoomMax, zoom * Math.exp(e.deltaY * C.zoomPerWheelUnit)));
  },
  { passive: false },
);
$('resume').onclick = () => setPause(false);
$('quit').onclick = () => {
  location.href = 'index.html';
};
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
    await initI18n({ language: preferences.language, bindings, pad: padBindings });
    return applyPreferences(await loadSettings(), preferences);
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
  } catch {
    // the language file itself is missing: show the raw error
  }
  $('loadMsg').textContent = text;
  document.body.dataset.error = message;
}
