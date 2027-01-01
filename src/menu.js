// @ts-check
/**
 * Title screen (#46) with its three screens: the service choice (line, direction, bus, day, real GTFS
 * departure), the settings (preferences kept in the browser) and the credits. Choices are remembered
 * locally.
 */
import {
  MAX_PLAYERS,
  alignDate,
  dateLabel,
  dayLabel,
  dayTypeDates,
  toSec,
  weekdaysOn,
} from './common/service.js';
import {
  MENU_KEY,
  departuresNear,
  gameQuery,
  keptDeparture,
  parseMenuState,
  startsOnFoot,
} from './common/seats.js';
import { departuresOf, directionsOf, lineFamily, routeNote, showLineNumber } from './common/lines.js';
import { drivenLines, gridMove, linesByFamily, searchLines } from './common/linePicker.js';
import { directionStops, keptStop, passingTimes, startClock, startStopKey } from './common/walkStart.js';
import {
  ARCADE_MOMENTS,
  ARCADE_PLACES,
  arcadeChoice,
  arcadeConditions,
  arcadeDate,
  arcadeService,
  arcadeServiceDay,
  arcadeStartPlace,
  FREE_ROAM,
} from './common/arcadeStart.js';
import { MISSIONS, missionBefore, missionPlaces } from './common/missions.js';
import { readMissionRecords } from './common/missionRecords.js';
import { resultText } from './hd2d/mission.js';
import { loadSettings } from './settings/settings.js';
import { bestStarsOfLine, readRecords, recordKey, starText } from './common/records.js';
import { dateOfDay } from './hd2d/season.js';
import { WEATHERS, drawWeather, weatherParam } from './hd2d/weather.js';
import { menuMusicGain } from './hd2d/sounds.js';
import { createMusic, playMusic } from './common/music.js';
import { FIRST_LINE, rankOfBus, rankOfLine, reaches } from './common/unlocks.js';
import { CareerMenu } from './careerMenu.js';
import { SavedGamesMenu } from './savedGamesMenu.js';
import { LANGUAGES, initI18n, keyLabelParams, t } from './i18n/i18n.js';
import { releaseNotesUrl } from './hd2d/news.js';
import {
  PAD_BINDINGS,
  firstPressed,
  padBindingsWith,
  padConflict,
  padLabel,
  padState,
} from './common/gamepad.js';
import {
  CHOICES,
  DEFAULT_PREFERENCES,
  REMAPPABLE,
  bindingsWith,
  keyConflict,
  loadPreferences,
  savePreferences,
} from './settings/preferences.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
/** best score of each line and direction in a solo game (#280), read once when the menu opens */
const records = readRecords(storage());
/** @type {unknown} */
let stored = null;
try {
  stored = JSON.parse(localStorage.getItem(MENU_KEY) || 'null');
} catch (e) {
  stored = null;
}
const menuState = parseMenuState(stored);
/** what each player drives (#51); only the first `playerCount` ones play */
const seats = menuState.seats;
/**
 * a phone or a tablet without mouse (#281): one player only, the split screen needs keyboards or gamepads,
 * and the game shows its touch controls for one player
 */
const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
let playerCount = touchOnly ? 1 : menuState.count;
/** driving a vehicle, for the career of a driver or not (ADR 0026), or on foot (#205), with cars to take (ADR 0027) */
let mode = menuState.mode;
/** the drivers of the career mode */
const savedGames = new SavedGamesMenu(storage(), (id) => {
  const summary = lineIndex?.lines.find((l) => l.id === id);
  return summary ? [lineBadge(summary)] : [];
});
const career = new CareerMenu(storage(), savedGames);
/** the line and bus of the free drive while the career replaces them by open ones @type {{line: string, bus: string} | null} */
let freeChoice = null;
/** Whether the career keeps closed what a rank opens. @param {import('./common/career.js').Rank} needed */
function isClosed(needed) {
  const rank = mode === 'career' ? career.driverRank : null;
  return rank !== null && !reaches(rank, needed);
}

/** In the career, a line or a bus the driver has not opened yet gives way; the free drive finds its own again. */
function keepOpenChoice() {
  if (mode === 'career') career.prepare();
  const line = isClosed(rankOfLine(sel.line)) ? FIRST_LINE : sel.line,
    bus = isClosed(rankOfBus(sel.bus)) ? 'std' : sel.bus;
  if (mode !== 'career' && freeChoice) {
    Object.assign(seats[0], freeChoice, { dep: '' });
    freeChoice = null;
  } else if (line !== sel.line || bus !== sel.bus) {
    freeChoice ??= { line: sel.line, bus: sel.bus };
    if (line !== sel.line) sel.dep = '';
    Object.assign(sel, { line, bus });
  }
  if (!lineFiles.has(sel.line)) void readLine(sel.line).then((read) => read && render());
}

/** Players of the game: one in the career and on foot. */
const seatCount = () => (mode === 'drive' ? playerCount : 1);
/** the stop a walker starts at, by line and direction (#205); the first stop when none is kept */
const startStops = menuState.startStops;
/** the game, the place and the moment of the arcade mode (ADR 0027) */
let arcade = arcadeChoice(menuState.arcade);
document.body.classList.toggle('touch-only', touchOnly);
/** the player whose choices the screen shows */
let current = 0;
/** the seat on screen: the line, direction, bus and departure of the current player */
let sel = seats[0];
const save = () => {
  try {
    const kept = seats.map(({ line, direction, bus }) => ({ line, direction, bus }));
    const { season, customDate, weather } = shared;
    // the first player's choice also at the top level, as a solo menu kept it
    localStorage.setItem(
      MENU_KEY,
      JSON.stringify({
        ...kept[0],
        season,
        customDate,
        weather,
        mode,
        count: playerCount,
        seats: kept,
        startStops,
        arcade: {
          mission: arcade.mission?.id ?? FREE_ROAM,
          place: arcade.place.stop,
          moment: arcade.moment.id,
        },
      }),
    );
  } catch (e) {
    /* stockage indisponible */
  }
};

/** choices of the whole game: the timetable of the day and the date, shared by every player */
const shared = {
  // day type and its service date "YYYYMMDD"
  dayType: '',
  day: '',
  date: '',
  // '' the service date, a season, or 'custom' for the date field (#70)
  season: SEASONS.includes(menuState.season) || menuState.season === 'custom' ? menuState.season : '',
  customDate: menuState.customDate,
  // '' drawn for the date of the game, else dry, rain or snow (#78)
  weather: weatherParam(menuState.weather),
};
/** departures the other players may take around the first one's (s), from game.json */
let departureWindow = 1800;
/** shortcuts to the lines already driven, from game.json */
let drivenShortcuts = 3;
/** a walker starts this long before its service is due at its stop (s), from game.json */
let startLead = 60;
/** @type {import('./settings/settings.js').Settings['seasons']} */
let seasons;
/** @type {import('./settings/settings.js').Settings['weather']} */
let weatherSettings;
/** @type {import('./common/types.js').LineIndex | null} */
let lineIndex = null;
/** line files already read, by line id @type {Map<string, import('./common/types.js').LineData>} */
const lineFiles = new Map();

/**
 * @template T
 * @param {HTMLElement} root
 * @param {{value: T, label: string, detail?: string, title?: string, badge?: import('./common/types.js').LineSummary}[]} items
 * @param {T} current @param {(value: T) => void} onPick
 */
function chips(root, items, current, onPick) {
  root.replaceChildren();
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'chip' + (it.value === current ? ' on' : '');
    if (it.title) b.title = it.title;
    if (it.badge) b.append(lineBadge(it.badge));
    if (it.label) b.append(it.label);
    if (it.detail) {
      const small = document.createElement('small');
      small.textContent = it.detail;
      b.append(' ', small);
    }
    b.onclick = () => onPick(it.value);
    root.appendChild(b);
  }
}

/** Line number on its colour. @param {import('./common/types.js').LineSummary} summary */
function lineBadge(summary) {
  const badge = document.createElement('span');
  badge.className = 'badge line';
  fillBadge(badge, summary);
  return badge;
}

/** @param {HTMLElement} badge @param {import('./common/types.js').LineSummary} summary */
function fillBadge(badge, summary) {
  showLineNumber(badge, summary.id);
  badge.style.background = summary.color;
  badge.style.color = summary.text_color;
}

/** Pick a line: its file is read once, then the screen is drawn again. @param {string} id */
async function pickLine(id) {
  sel.line = id;
  sel.dep = '';
  render();
  if (await readLine(id)) render();
}

/**
 * Read the file of a line once; whether it was read now. @param {string} id
 */
async function readLine(id) {
  if (lineFiles.has(id)) return false;
  try {
    const res = await fetch(`data/grenoble/lines/${encodeURIComponent(id)}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    lineFiles.set(id, await res.json());
  } catch (e) {
    const message = t('menu.loadError', { error: String(e) });
    $('dirChips').replaceChildren(emptyNote(message));
    // the arcade mode hides the directions: its error shows under its games
    if (id === arcadeStartPlace(arcade).line) $('arcadeNote').textContent = message;
    return false;
  }
  return true;
}

/**
 * Routes of the chosen direction of a seat, the direction moved to the first one the line has.
 * @param {import('./common/seats.js').MenuSeat} seat @param {import('./common/types.js').LineData} line
 */
function seatRoutes(seat, line) {
  const directions = directionsOf(line);
  if (!directions.some((d) => d.direction === seat.direction)) seat.direction = directions[0].direction;
  return directions.find((d) => d.direction === seat.direction)?.routes ?? [];
}

/**
 * Departures the k-th player may take on the service date: all of them for the first player, those near
 * the first player's departure and not taken by a player before it for the others (#51).
 * @param {number} k @param {import('./common/types.js').LineData} line @param {number[]} routes
 */
function offeredDepartures(k, line, routes) {
  const all = shared.day ? departuresOf(line, routes, shared.day) : [];
  if (!k) return all;
  const taken = seats
    .slice(0, k)
    .filter((other) => other.line === seats[k].line)
    .map((other) => ({ time: other.dep, route: other.route }));
  return departuresNear(all, seats[0].dep, departureWindow, taken);
}

/**
 * Keep the departure of every other player valid once the first player's or another one's changed: its
 * own if still offered, else the nearest one; their line files are read on the way.
 */
function fixSeats() {
  for (let k = 1; k < seatCount(); k++) {
    if (k === current) continue;
    const seat = seats[k];
    const line = lineFiles.get(seat.line);
    if (!line) {
      seat.dep = '';
      void readLine(seat.line).then((read) => read && render());
      continue;
    }
    const kept = keptDeparture(
      offeredDepartures(k, line, seatRoutes(seat, line)),
      { time: seat.dep, route: seat.route },
      seats[0].dep,
    );
    seat.dep = kept?.time ?? '';
    seat.route = kept?.route ?? -1;
  }
}

/** Driving, the career (ADR 0026) or walking (#205): one player but for a free drive, no bus on foot. */
function renderMode() {
  chips(
    $('modeChips'),
    /** @type {{value: import('./common/seats.js').GameMode, label: string}[]} */ ([
      { value: 'drive', label: t('menu.modeDrive') },
      { value: 'career', label: t('menu.modeCareer') },
      { value: 'walk', label: t('menu.modeWalk') },
      { value: 'arcade', label: t('menu.modeArcade') },
    ]),
    mode,
    (chosen) => {
      mode = chosen;
      if (mode !== 'drive') showSeat(0);
      render();
    },
  );
  const notes = {
    drive: 'menu.modeDriveNote',
    career: 'menu.modeCareerNote',
    walk: 'menu.modeWalkNote',
    arcade: 'menu.modeArcadeNote',
  };
  $('modeNote').textContent = t(notes[mode]);
  $('driverGroup').hidden = mode !== 'career';
  if (mode === 'career') career.render();
}

/** Number of players, then a tab per player when there are several (#51). */
function renderPlayers() {
  $('playerChips')
    .closest('section')
    ?.toggleAttribute('hidden', touchOnly || mode !== 'drive');
  chips(
    $('playerChips'),
    Array.from({ length: MAX_PLAYERS }, (_, k) => ({ value: k + 1, label: String(k + 1) })),
    playerCount,
    (count) => {
      playerCount = count;
      if (current >= count) showSeat(0);
      render();
    },
  );
  const tabs = $('seatChips');
  tabs.hidden = seatCount() === 1;
  chips(
    tabs,
    seats.slice(0, seatCount()).map((seat, k) => {
      const summary = lineIndex?.lines.find((l) => l.id === seat.line);
      return {
        value: k,
        label: t('menu.player', { n: k + 1 }),
        detail: seat.dep,
        ...(summary ? { badge: summary } : {}),
      };
    }),
    current,
    (k) => {
      showSeat(k);
      render();
    },
  );
  $('seatNote').hidden = current === 0;
  $('seatNote').textContent = t('menu.otherPlayer', {
    minutes: Math.round(departureWindow / 60),
    dep: seats[0].dep || '—',
  });
}

/** Show the choices of the k-th player. @param {number} k */
function showSeat(k) {
  current = k;
  sel = seats[k];
  if (!lineFiles.has(sel.line)) void readLine(sel.line).then((read) => read && render());
}

/** The chosen line of the player on screen: its number, termini and best result, then the shortcuts. */
function renderLine(/** @type {import('./common/types.js').LineSummary} */ summary) {
  $('lineStatus').hidden = true;
  const card = $('lineCard');
  card.hidden = false;
  card.style.setProperty('--line-color', summary.color);
  fillBadge($('lineNumber'), summary);
  $('lineFamily').textContent = t(`menu.family_${lineFamily(summary.id)}`);
  $('lineTermini').replaceChildren(
    ...summary.termini.map((terminus) => {
      const item = document.createElement('li');
      item.textContent = terminus;
      return item;
    }),
  );
  const best = bestStarsOfLine(records, summary.id);
  $('lineBest').hidden = !best;
  $('lineBest').textContent = t('menu.bestStars', { stars: starText(best) });

  const open = (lineIndex?.lines ?? []).filter((l) => !isClosed(rankOfLine(l.id)));
  const driven = drivenLines(records, open, summary.id, drivenShortcuts);
  $('drivenLines').hidden = !driven.length;
  chips(
    $('drivenChips'),
    driven.map((l) => ({
      value: l.id,
      label: '',
      badge: l,
      detail: starText(bestStarsOfLine(records, l.id)),
      title: terminiText(l),
    })),
    '',
    (id) => void pickLine(id),
  );
}

/** The vehicle of the title screen: a bus or a tram in the colour of the chosen line, with its number. */
function renderTitleScene(/** @type {import('./common/types.js').LineSummary} */ summary) {
  const scene = $('titleScene');
  scene.style.setProperty('--line-color', summary.color);
  scene.style.setProperty('--line-text', summary.text_color);
  const tram = summary.mode === 'tram';
  $('titleBus').toggleAttribute('hidden', tram);
  $('titleTram').toggleAttribute('hidden', !tram);
  $('titleNumber').textContent = summary.id;
  // under the longest window of each vehicle, clear of the doors and of the joint of the tram
  $('titleNumber').setAttribute('x', tram ? '240' : '189');
}

/** @param {import('./common/types.js').LineSummary} summary */
function terminiText(summary) {
  return t('menu.termini', { from: summary.termini[0], to: summary.termini[1] });
}

function render() {
  if (!lineIndex) return;
  keepOpenChoice();
  const summary = lineIndex.lines.find((l) => l.id === sel.line) ?? lineIndex.lines[0];
  for (const badge of document.querySelectorAll('header .badge')) {
    fillBadge(/** @type {HTMLElement} */ (badge), summary);
  }
  renderTitleScene(summary);
  renderLine(summary);
  renderMode();
  renderPlayers();
  const goButton = /** @type {HTMLButtonElement} */ ($('goBtn'));
  goButton.disabled = true;
  showGroups();
  if (mode === 'arcade') return renderArcade(goButton);
  const line = lineFiles.get(sel.line);
  if (!line) {
    $('dirChips').replaceChildren(emptyNote(t('menu.loading')));
    return;
  }
  const routes = seatRoutes(sel, line);
  const directions = directionsOf(line);
  chips(
    $('dirChips'),
    directions.map(({ direction, routes }) => {
      const d = line.routes[routes[0]];
      const z = d.pts,
        dz = z[z.length - 1] - z[2];
      const hint = t(dz > 20 ? 'menu.uphill' : dz < -20 ? 'menu.downhill' : 'menu.flat');
      const record = records[recordKey(line.id, direction)];
      const info = t('menu.directionInfo', { hint, km: (d.length / 1000).toFixed(1), stops: d.stops.length });
      return {
        value: direction,
        label: t('menu.towards', { stop: d.stops[d.stops.length - 1].name }),
        detail: record
          ? info + ' · ' + t('menu.directionRecord', { points: record.points, stars: starText(record.stars) })
          : info,
      };
    }),
    sel.direction,
    (v) => {
      sel.direction = v;
      sel.dep = '';
      render();
    },
  );

  // the day and the date are the first player's, for every player: one timetable, one clock
  for (const id of ['dayChips', 'seasonChips'])
    /** @type {HTMLElement} */ ($(id).closest('.group')).hidden = current > 0;
  if (current === 0) renderDay(line, routes);
  renderStartStop(line, routes);
  renderDepartures(line, routes);
  fixSeats();
  renderPlayers();

  // a tram line is driven with its tram (#139): no bus to choose
  const tram = line.mode === 'tram';
  /** @type {HTMLElement} */ ($('busChips').closest('.group')).hidden = tram || startsOnFoot(mode);
  for (const chip of $('busChips').querySelectorAll('[data-bus]')) {
    const button = /** @type {HTMLButtonElement} */ (chip);
    button.classList.toggle('on', button.dataset.bus === sel.bus);
    button.disabled = isClosed(rankOfBus(button.dataset.bus || 'std'));
    button.onclick = () => {
      sel.bus = button.dataset.bus || 'std';
      render();
    };
  }

  $('articulatedLock').hidden = !isClosed(rankOfBus('art'));
  $('articulatedLock').textContent = career.lockText(rankOfBus('art'));

  goButton.disabled = seats.slice(0, seatCount()).some((seat) => !seat.dep);
  save();
}

/** The choices of a service, or those of the arcade mode, which has no line, no direction and no departure. */
function showGroups() {
  const arcadeMode = mode === 'arcade';
  const show = (/** @type {string} */ id, /** @type {boolean} */ shown) =>
    $(id).closest('.group')?.toggleAttribute('hidden', !shown);
  for (const id of ['lineCard', 'dirChips', 'dayChips', 'deps']) show(id, !arcadeMode);
  show('arcadeChips', arcadeMode);
  // a mission has a start of its own
  show('placeChips', arcadeMode && !arcade.mission);
  if (arcadeMode) for (const id of ['startStop', 'busChips']) show(id, false);
  // a mission may also have its own moment, season and weather
  const free = !arcade.mission?.conditions;
  show('momentChips', arcadeMode && free);
  if (arcadeMode) show('seasonChips', free);
  show('weatherChips', !arcadeMode || free);
  $('helpArcade').hidden = !arcadeMode;
  $('helpService').hidden = arcadeMode;
  $('goBtn').textContent = t(arcadeMode ? 'menu.startArcade' : 'menu.start');
}

/** The arcade mode (ADR 0027): a mission or a free roam from a place of the city, a moment, the season and the weather. @param {HTMLButtonElement} goButton */
function renderArcade(goButton) {
  const records = readMissionRecords(storage());
  chips(
    $('arcadeChips'),
    [...MISSIONS.map((mission) => missionChip(mission, records)), { value: null, label: t('menu.freeRoam') }],
    arcade.mission,
    (mission) => {
      arcade = { ...arcade, mission };
      render();
    },
  );
  chips(
    $('placeChips'),
    ARCADE_PLACES.map((place) => ({ value: place, label: place.stop })),
    arcade.place,
    (place) => {
      arcade = { ...arcade, place };
      render();
    },
  );
  chips(
    $('momentChips'),
    ARCADE_MOMENTS.map((moment) => ({
      value: moment,
      label: t(`menu.moment_${moment.id}`),
      detail: moment.time.slice(0, 5),
    })),
    arcade.moment,
    (moment) => {
      arcade = { ...arcade, moment };
      render();
    },
  );
  save();
  $('arcadeNote').textContent = arcadeGameNote();
  $('placeNote').textContent = t('menu.placeNote');
  // the date is the player's own, and the timetable follows it without a word to the other modes
  const { season } = arcadeConditions(arcade, shared);
  shared.date = arcadeDate(season, shared.customDate, new Date(), seasons.keys);
  renderSeasonChoice();
  renderWeather();
  const id = arcadeStartPlace(arcade).line;
  const line = lineFiles.get(id);
  if (!line) return void readLine(id).then((read) => read && render());
  shared.day = arcadeServiceDay(line.calendar, shared.date);
  goButton.disabled = !arcadeSeat() || Boolean(arcade.mission && missionBefore(arcade.mission, records));
}

/** A mission of the list, with its stars once won, or locked. @param {import('./common/missions.js').MissionPlan} mission @param {import('./common/missionRecords.js').MissionRecords} records */
function missionChip(mission, records) {
  const title = t(`menu.mission_${mission.id}`);
  const best = records[mission.id];
  return {
    value: mission,
    label: missionBefore(mission, records) ? t('menu.missionLocked', { title }) : title,
    detail: best && starText(best.stars),
  };
}

/** What the player does in the arcade game chosen. */
function arcadeGameNote() {
  const { mission } = arcade;
  if (!mission) return t('menu.freeRoamNote');
  const records = readMissionRecords(storage());
  if (missionBefore(mission, records)) return t('menu.missionLockedNote');
  const note = t(`menu.missionNote_${mission.id}`, missionPlaces(mission));
  const best = records[mission.id];
  if (!best) return note;
  const result = resultText(best.left, Boolean(mission.tail));
  return `${note} ${t('menu.missionRecord', { stars: starText(best.stars), time: result })}`;
}

/** The seat of an arcade game: the line, route and departure that place its start, null while unknown. */
function arcadeSeat() {
  const { time } = arcadeConditions(arcade, shared);
  const place = arcadeStartPlace(arcade);
  const line = lineFiles.get(place.line);
  const service = line && shared.day ? arcadeService(line, place.stop, shared.day, time) : null;
  return service && { line: place.line, ...service, bus: 'std' };
}

/**
 * Day types of the first player's line, and the date of the game.
 * @param {import('./common/types.js').LineData} line @param {number[]} routes
 */
function renderDay(line, routes) {
  const days = dayTypeDates(line.calendar, new Date()).filter(
    (d) => departuresOf(line, routes, d.date).length,
  );
  const chosen = days.find((d) => d.type === shared.dayType) ?? days[0];
  shared.dayType = chosen?.type ?? '';
  shared.day = chosen?.date ?? '';
  chips(
    $('dayChips'),
    days.map((d) => ({ value: d.type, label: dayLabel(d.type) })),
    shared.dayType,
    (v) => {
      shared.dayType = v;
      sel.dep = '';
      render();
    },
  );
  renderSeason(line);
  renderWeather();
}

/** Weather of the game (#78): chosen, or drawn for the date of the game (shown under the choices). */
function renderWeather() {
  const label = (/** @type {string} */ value) => t('menu.weather' + value[0].toUpperCase() + value.slice(1));
  chips(
    $('weatherChips'),
    [
      { value: '', label: t('menu.weatherAuto') },
      ...WEATHERS.map((value) => ({ value, label: label(value) })),
    ],
    shared.weather,
    (value) => {
      shared.weather = weatherParam(value);
      render();
    },
  );
  $('weatherNote').textContent =
    shared.weather || !shared.date
      ? ''
      : t(mode === 'arcade' ? 'menu.weatherDrawnArcade' : 'menu.weatherDrawn', {
          weather: label(drawWeather(shared.date, weatherSettings)).toLowerCase(),
        });
}

/**
 * Departures of the direction on the service date, each with its terminus when it is not the main one.
 * @param {import('./common/types.js').LineData} line @param {number[]} routes
 */
function renderDepartures(line, routes) {
  const walking = startsOnFoot(mode);
  $('departureTitle').textContent = t(walking ? 'menu.passing' : 'menu.departure');
  const offered = offeredDepartures(current, line, routes);
  // on foot, the services as they pass at the start stop, each still known by its departure
  const deps = walking
    ? passingTimes(line, offered, startStop(line, routes))
    : offered.map((d) => ({ ...d, dep: d.time, at: toSec(d.time) }));
  const now = new Date(),
    nowS = now.getHours() * 3600 + now.getMinutes() * 60;
  // the next service of the day, or for another player the nearest to the first player's
  const next = current
    ? deps.find((d) => d === keptDeparture(deps, { time: '', route: -1 }, seats[0].dep))
    : deps.find((d) => d.at >= nowS) || deps[0];
  if (!deps.some((d) => d.dep === sel.dep && d.route === sel.route)) {
    sel.dep = next?.dep ?? '';
    sel.route = next?.route ?? -1;
  }
  const box = $('deps');
  box.replaceChildren();
  for (const d of deps) {
    const b = document.createElement('button');
    const on = d.dep === sel.dep && d.route === sel.route;
    b.className = 'dep' + (on ? ' on' : '') + (d === next ? ' next' : '');
    b.textContent = d.time;
    const note = routeNote(line, d.route, routes[0]);
    if (note) {
      const small = document.createElement('small');
      small.textContent = t(note.kind === 'to' ? 'menu.routeTo' : 'menu.routeFrom', { stop: note.stop });
      b.append(' ', small);
    }
    if (walking) b.title = t('menu.passingDeparture', { time: d.dep });
    else b.title = d === next ? t('menu.nextDeparture') : '';
    b.onclick = () => {
      sel.dep = d.dep;
      sel.route = d.route;
      render();
    };
    box.appendChild(b);
  }
  if (!deps.length) box.append(emptyNote(t('menu.noDeparture')));
}

/**
 * The stop the walker starts at (#205): the one kept for the line and direction, else its first stop.
 * @param {import('./common/types.js').LineData} line @param {number[]} routes
 */
function startStop(line, routes) {
  const key = startStopKey(sel.line, sel.direction);
  const stop = keptStop(directionStops(line, routes), startStops[key]);
  startStops[key] = stop;
  return stop;
}

/**
 * On foot (#205), the start stop: a native list (a picker on phones) of the stops of the direction.
 * @param {import('./common/types.js').LineData} line @param {number[]} routes
 */
function renderStartStop(line, routes) {
  const group = /** @type {HTMLElement} */ ($('startStop').closest('.group'));
  group.hidden = !startsOnFoot(mode);
  if (group.hidden) return;
  const select = /** @type {HTMLSelectElement} */ ($('startStop'));
  const chosen = startStop(line, routes);
  select.replaceChildren(
    ...directionStops(line, routes).map((name, k) => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = `${k + 1}. ${name}`;
      return option;
    }),
  );
  select.value = chosen;
  select.onchange = () => {
    startStops[startStopKey(sel.line, sel.direction)] = select.value;
    // the next service due at the new stop, as for a new line or direction
    sel.dep = '';
    render();
  };
}

/** The start stop and the game clock of a walk: a little before the chosen service is due there. */
function walkStart() {
  if (mode === 'arcade')
    return {
      stop: arcadeStartPlace(arcade).stop,
      time: arcadeConditions(arcade, shared).time,
      mission: arcade.mission?.id,
    };
  const line = lineFiles.get(sel.line);
  if (!startsOnFoot(mode) || !line) return {};
  const stop = startStop(line, seatRoutes(sel, line));
  const passing = passingTimes(line, [{ time: sel.dep, route: sel.route }], stop)[0];
  return passing ? { stop, time: startClock(passing.at, startLead) } : {};
}

$('goBtn').onclick = () => {
  const arcadeStart = mode === 'arcade' ? arcadeSeat() : null;
  const weather = arcadeStart ? { weather: arcadeConditions(arcade, shared).weather } : {};
  const q = gameQuery(
    { ...shared, ...weather, mode, ...walkStart(), career: mode === 'career' ? career.driver : '' },
    arcadeStart ? [arcadeStart] : seats.slice(0, seatCount()),
    (id) => lineFiles.get(id)?.mode === 'tram',
  );
  const start = () => {
    location.href = 'hd2d.html?' + q;
  };
  if (mode === 'career') savedGames.startNew(career.driver, sel.line, start);
  else start();
};

/**
 * Date of the game (#55, #70): the service date, the middle of a season or a date of the player, moved to
 * the nearest day of the chosen day type.
 * @param {import('./common/types.js').LineData} line
 */
function renderSeason(line) {
  const serviceDay = shared.day;
  if (!serviceDay) return;
  const year = +serviceDay.slice(0, 4);
  /** @type {string} */
  let wanted = serviceDay;
  if (shared.season === 'custom' && shared.customDate) wanted = shared.customDate;
  else if (SEASONS.includes(shared.season))
    wanted = dateOfDay(year, seasons.keys[/** @type {keyof typeof seasons.keys} */ (shared.season)].day);
  shared.date = alignDate(wanted, weekdaysOn(line.calendar, serviceDay));
  renderSeasonChoice();
}

/** The seasons and the date field, with the date of the game under them. */
function renderSeasonChoice() {
  chips(
    $('seasonChips'),
    [
      { value: '', label: t(mode === 'arcade' ? 'menu.seasonToday' : 'menu.seasonService') },
      ...SEASONS.map((value) => ({ value, label: t('menu.' + value) })),
    ],
    shared.season,
    (season) => {
      shared.season = season;
      render();
    },
  );
  const input = /** @type {HTMLInputElement} */ ($('dateInput'));
  input.value = `${shared.date.slice(0, 4)}-${shared.date.slice(4, 6)}-${shared.date.slice(6, 8)}`;
  input.onchange = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value)) return;
    shared.season = 'custom';
    shared.customDate = input.value.replaceAll('-', '');
    render();
  };
  $('dateNote').textContent = t(mode === 'arcade' ? 'menu.arcadeDate' : 'menu.gameDate', {
    date: dateLabel(shared.date, document.documentElement.lang),
  });
}

/** @param {string} text */
function emptyNote(text) {
  const span = document.createElement('span');
  span.className = 'empty';
  span.textContent = text;
  return span;
}

// ------------------------------------------------------------------ line picker
const picker = /** @type {HTMLDialogElement} */ ($('linePicker'));
const lineSearch = /** @type {HTMLInputElement} */ ($('lineSearch'));
/** the family on screen while nothing is searched @type {import('./common/lines.js').LineFamily} */
let pickerFamily = 'proximo';

/** Open the picker on the family of the chosen line. */
function openPicker() {
  if (!lineIndex) return;
  $('pickerTitle').textContent =
    seatCount() > 1 ? t('menu.pickLinePlayer', { n: current + 1 }) : t('menu.pickLine');
  lineSearch.placeholder = t('menu.searchLine');
  lineSearch.setAttribute('aria-label', t('menu.searchLine'));
  $('familyTabs').setAttribute('aria-label', t('menu.families'));
  $('closePicker').setAttribute('aria-label', t('menu.closePicker'));
  lineSearch.value = '';
  pickerFamily = lineFamily(sel.line);
  renderPicker();
  picker.showModal();
  // ready to type with a keyboard; on a phone the search would open the screen keyboard over the lines
  const chosen = /** @type {HTMLElement | null} */ ($('lineTiles').querySelector('.on'));
  if (touchOnly) chosen?.focus();
  else lineSearch.focus();
  chosen?.scrollIntoView({ block: 'nearest' });
}

/** The tabs, then the lines of the chosen family, or those found in every family by the search. */
function renderPicker() {
  const lines = lineIndex?.lines ?? [];
  const query = lineSearch.value.trim();
  const groups = linesByFamily(lines);
  $('familyTabs').replaceChildren(
    ...groups.map((group) => familyTab(group, !query && group.family === pickerFamily)),
  );
  // while searching no tab is chosen: the keyboard still reaches the first one
  if (query) /** @type {HTMLElement} */ ($('familyTabs').firstElementChild).tabIndex = 0;
  const shown = query
    ? searchLines(lines, query, (l) => t('menu.line') + ' ' + t(`menu.family_${lineFamily(l.id)}`))
    : (groups.find((group) => group.family === pickerFamily)?.lines ?? []);
  $('lineTiles').replaceChildren(...shown.map(lineTile));
  $('lineTiles').scrollTop = 0;
  $('noLine').textContent = shown.length ? '' : t('menu.noLine', { query });
}

/**
 * @param {ReturnType<typeof linesByFamily>[number]} group @param {boolean} on
 */
function familyTab({ family, lines }, on) {
  const tab = document.createElement('button');
  tab.className = 'chip' + (on ? ' on' : '');
  tab.dataset.family = family;
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-selected', String(on));
  tab.setAttribute('aria-controls', 'lineTiles');
  tab.tabIndex = on ? 0 : -1;
  const count = document.createElement('small');
  count.textContent = String(lines.length);
  tab.append(t(`menu.family_${family}`), ' ', count);
  tab.onclick = () => showFamily(family);
  return tab;
}

/** @param {import('./common/lines.js').LineFamily} family */
function showFamily(family) {
  pickerFamily = family;
  lineSearch.value = '';
  renderPicker();
  // the tabs were drawn again: the focus stays on the chosen one
  /** @type {HTMLElement | null} */ ($('familyTabs').querySelector('.on'))?.focus();
}

/** @param {import('./common/types.js').LineSummary} line */
function lineTile(line) {
  const best = bestStarsOfLine(records, line.id);
  const needed = rankOfLine(line.id);
  const closed = isClosed(needed);
  const tile = document.createElement('button');
  tile.className = 'line-tile' + (line.id === sel.line ? ' on' : '');
  tile.style.setProperty('--line-color', line.color);
  if (line.id === sel.line) tile.setAttribute('aria-current', 'true');
  tile.setAttribute(
    'aria-label',
    t('menu.lineLabel', { line: line.id, termini: terminiText(line) }) +
      (best ? ' · ' + t('menu.bestStars', { stars: `${best}/3` }) : '') +
      (closed ? ' · ' + career.lockText(needed) : ''),
  );
  const termini = document.createElement('span');
  termini.className = 'tile-termini';
  for (const terminus of line.termini) {
    const row = document.createElement('span');
    row.textContent = terminus;
    termini.append(row);
  }
  tile.append(lineBadge(line), termini);
  if (closed) {
    const lock = document.createElement('small');
    lock.className = 'lock';
    lock.textContent = career.lockText(needed);
    termini.append(lock);
    // still reached by the arrow keys, which tell what opens it
    tile.setAttribute('aria-disabled', 'true');
    return tile;
  }
  if (best) {
    const stars = document.createElement('small');
    stars.textContent = starText(best);
    tile.append(stars);
  }
  tile.onclick = () => {
    picker.close();
    void pickLine(line.id);
  };
  return tile;
}

/**
 * The arrows, Home and End move the focus in a list of buttons laid out in rows; the button reached, if any.
 * @param {KeyboardEvent} event @param {HTMLElement} root
 */
function moveFocus(event, root) {
  const buttons = /** @type {HTMLElement[]} */ ([...root.children]);
  const from = buttons.indexOf(/** @type {HTMLElement} */ (event.target));
  if (from < 0) return null;
  const columns = buttons.filter((button) => button.offsetTop === buttons[0].offsetTop).length;
  const to = gridMove(event.key, from, buttons.length, columns);
  if (to === null) return null;
  event.preventDefault();
  buttons[to].focus();
  return buttons[to];
}

$('changeLine').onclick = openPicker;
$('closePicker').onclick = () => picker.close();
// the dialog box is filled by its content: a click on the dialog itself is on the backdrop
picker.addEventListener('click', (e) => e.target === picker && picker.close());
lineSearch.addEventListener('input', renderPicker);
lineSearch.addEventListener('keydown', (e) => {
  const first = /** @type {HTMLElement | null} */ ($('lineTiles').firstElementChild);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    first?.focus();
  } else if (e.key === 'Enter' && lineSearch.value.trim()) {
    e.preventDefault();
    first?.click();
  }
});
$('lineTiles').addEventListener('keydown', (e) => moveFocus(e, $('lineTiles')));
$('familyTabs').addEventListener('keydown', (e) => moveFocus(e, $('familyTabs'))?.click());

// ------------------------------------------------------------------ screens
const SCREENS = ['title', 'play', 'settings', 'credits'];

/** Show the screen named in the URL hash (title by default), so that the browser back button works. */
function showScreen() {
  const name = SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'title';
  // the back button of a phone leaves the screen under the picker
  picker.close();
  career.editor.close();
  savedGames.box.close();
  for (const screen of SCREENS) $('screen-' + screen).hidden = screen !== name;
  // keyboard players land on the first button of the screen
  const first = /** @type {HTMLElement | null} */ (
    $('screen-' + name).querySelector('button:not(:disabled)')
  );
  first?.focus();
}

for (const button of document.querySelectorAll('[data-screen]'))
  /** @type {HTMLElement} */ (button).addEventListener('click', () => {
    const name = /** @type {HTMLElement} */ (button).dataset.screen || 'title';
    location.hash = name === 'title' ? '' : name;
  });
addEventListener('hashchange', showScreen);
// back from a game with the page kept by the browser: the driver has new points
addEventListener('pageshow', (e) => e.persisted && render());
career.onChange = render;
addEventListener('keydown', (e) => {
  // Escape in a dialog box closes only the box, natively
  if (
    e.code === 'Escape' &&
    !document.querySelector('dialog[open]') &&
    !listening &&
    !listeningPad &&
    location.hash
  )
    location.hash = '';
});

// ------------------------------------------------------------------ settings
/** The browser storage, or null where it is blocked (some private modes throw on access). */
function storage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

let preferences = loadPreferences(storage(), LANGUAGES);
/** Action waiting for its new key, if any. @type {import('./common/keys.js').Action | null} */
let listening = null;
/** Action waiting for its new gamepad button, if any. @type {import('./common/gamepad.js').PadAction | null} */
let listeningPad = null;

// ------------------------------------------------------------------ music
const music = createMusic();
/** @type {import('./settings/settings.js').Settings['audio'] | null} */
let audioSettings = null;

/** Play the menu music at the chosen volume, or pause it when the sound is off. */
function playMenuMusic() {
  if (audioSettings) playMusic(music, menuMusicGain(preferences.volume, audioSettings));
}

/** Store the preferences and redraw the settings. */
async function changePreferences(/** @type {Partial<typeof preferences>} */ change) {
  const languageChanged = 'language' in change && change.language !== preferences.language;
  preferences = { ...preferences, ...change };
  const saved = savePreferences(storage(), preferences);
  if (languageChanged || 'keys' in change || 'pad' in change) await translate();
  renderSettings();
  if ('volume' in change) playMenuMusic();
  $('saveMessage').textContent = t(saved ? 'settings.saved' : 'settings.notSaved');
}

/** Translate the page in the chosen language, with the labels of the chosen keys. */
async function translate() {
  await initI18n({
    language: preferences.language,
    bindings: bindingsWith(preferences.keys),
    pad: padBindingsWith(preferences.pad),
  });
  document.title = t('menu.pageTitle');
  showReleaseNotesLink();
  render();
}

/** The discreet link to the whole detail of the current version, on the forge. */
function showReleaseNotesLink() {
  const version = t('news.version');
  const link = /** @type {HTMLAnchorElement} */ ($('releaseNotes'));
  link.href = releaseNotesUrl(version);
  link.textContent = t('news.details', { version });
}

function renderSettings() {
  chips(
    $('languageChips'),
    [
      { value: '', label: t('settings.languageAuto') },
      // each language is named in itself; only French exists so far
      ...LANGUAGES.map((lang) => ({ value: lang, label: t('settings.languageName') })),
    ],
    preferences.language,
    (language) => changePreferences({ language }),
  );
  const labels = {
    quality: { low: 'settings.low', medium: 'settings.medium', high: 'settings.high' },
    viewDistance: { near: 'settings.near', medium: 'settings.mediumDistance', far: 'settings.far' },
    difficulty: { easy: 'settings.easy', normal: 'settings.normal', hard: 'settings.hard' },
    traffic: {
      none: 'settings.trafficNone',
      low: 'settings.trafficLow',
      medium: 'settings.trafficMedium',
      high: 'settings.trafficHigh',
    },
    pedestrians: {
      none: 'settings.pedestriansNone',
      low: 'settings.pedestriansLow',
      medium: 'settings.pedestriansMedium',
      high: 'settings.pedestriansHigh',
    },
    volume: {
      off: 'settings.volumeOff',
      low: 'settings.volumeLow',
      medium: 'settings.volumeMedium',
      high: 'settings.volumeHigh',
    },
  };
  chips(
    $('qualityChips'),
    CHOICES.quality.map((value) => ({ value, label: t(labels.quality[value]) })),
    preferences.quality,
    (quality) => changePreferences({ quality }),
  );
  chips(
    $('phoneChips'),
    CHOICES.phone.map((value) => ({ value, label: t('settings.phone_' + value) })),
    preferences.phone,
    (phone) => changePreferences({ phone }),
  );
  chips(
    $('viewDistanceChips'),
    CHOICES.viewDistance.map((value) => ({ value, label: t(labels.viewDistance[value]) })),
    preferences.viewDistance,
    (viewDistance) => changePreferences({ viewDistance }),
  );
  chips(
    $('difficultyChips'),
    CHOICES.difficulty.map((value) => ({ value, label: t(labels.difficulty[value]) })),
    preferences.difficulty,
    (difficulty) => changePreferences({ difficulty }),
  );
  chips(
    $('trafficChips'),
    CHOICES.traffic.map((value) => ({ value, label: t(labels.traffic[value]) })),
    preferences.traffic,
    (traffic) => changePreferences({ traffic }),
  );
  chips(
    $('pedestrianChips'),
    CHOICES.pedestrians.map((value) => ({ value, label: t(labels.pedestrians[value]) })),
    preferences.pedestrians,
    (pedestrians) => changePreferences({ pedestrians }),
  );
  chips(
    $('volumeChips'),
    CHOICES.volume.map((value) => ({ value, label: t(labels.volume[value]) })),
    preferences.volume,
    (volume) => changePreferences({ volume }),
  );
  chips(
    $('splitChips'),
    CHOICES.split.map((value) => ({ value, label: t('settings.split_' + value) })),
    preferences.split,
    (split) => changePreferences({ split }),
  );
  $('splitChips').closest('section')?.toggleAttribute('hidden', touchOnly);
  chips(
    $('announcementChips'),
    [
      { value: false, label: t('settings.off') },
      { value: true, label: t('settings.on') },
    ],
    preferences.announcements,
    (announcements) => changePreferences({ announcements }),
  );
  chips(
    $('vehicleSoundChips'),
    [
      { value: false, label: t('settings.off') },
      { value: true, label: t('settings.on') },
    ],
    preferences.vehicleSounds,
    (vehicleSounds) => changePreferences({ vehicleSounds }),
  );
  chips(
    $('debugChips'),
    [
      { value: false, label: t('settings.off') },
      { value: true, label: t('settings.on') },
    ],
    preferences.debug,
    (debug) => changePreferences({ debug }),
  );
  renderKeys();
  renderPad();
}

async function renderKeys() {
  const bindings = bindingsWith(preferences.keys);
  const labels = await keyLabelParams(bindings);
  const list = $('keyList');
  list.replaceChildren();
  for (const action of REMAPPABLE) {
    const row = document.createElement('label');
    row.className = 'key-row';
    row.textContent = t('settings.action.' + action);
    const button = document.createElement('button');
    button.className = 'key' + (listening === action ? ' listening' : '');
    button.textContent =
      listening === action
        ? t('settings.pressKey')
        : labels['key' + action[0].toUpperCase() + action.slice(1)];
    button.onclick = () => {
      listening = action;
      $('keyMessage').textContent = '';
      renderKeys();
    };
    row.append(button);
    list.append(row);
    if (listening === action) button.focus();
  }
}

// the new key of the action being changed: captured before the page reacts to it
addEventListener(
  'keydown',
  (e) => {
    if (!listening) return;
    e.preventDefault();
    e.stopPropagation();
    const action = listening;
    listening = null;
    if (e.code === 'Escape') {
      renderKeys();
      return;
    }
    const taken = keyConflict(bindingsWith(preferences.keys), action, e.code);
    if (taken) {
      $('keyMessage').textContent = t('settings.keyTaken', { action: t('settings.action.' + taken) });
      renderKeys();
      return;
    }
    changePreferences({ keys: { ...preferences.keys, [action]: e.code } });
  },
  { capture: true },
);

// Escape stops waiting for a gamepad button
addEventListener(
  'keydown',
  (e) => {
    if (!listeningPad || e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    listeningPad = null;
    renderPad();
  },
  { capture: true },
);

/** Gamepad buttons of the actions (#51), each changed by a click then a press on the gamepad. */
function renderPad() {
  const bindings = padBindingsWith(preferences.pad);
  const list = $('padList');
  list.replaceChildren();
  for (const name of Object.keys(PAD_BINDINGS)) {
    const action = /** @type {import('./common/gamepad.js').PadAction} */ (name);
    const row = document.createElement('label');
    row.className = 'key-row';
    row.textContent = t('settings.action.' + action);
    const button = document.createElement('button');
    button.className = 'key' + (listeningPad === action ? ' listening' : '');
    button.textContent = listeningPad === action ? t('settings.pressButton') : padLabel(bindings[action]);
    button.onclick = () => {
      // a button already held when the click comes is not taken as the answer
      const before = firstPad();
      listeningPad = action;
      $('padMessage').textContent = '';
      renderPad();
      requestAnimationFrame(() => waitForButton(before));
    };
    row.append(button);
    list.append(row);
    if (listeningPad === action) button.focus();
  }
}

/** First gamepad in the standard layout, if any. */
function firstPad() {
  for (const gamepad of navigator.getGamepads?.() ?? []) {
    const state = padState(gamepad);
    if (state) return state;
  }
  return null;
}

/**
 * Poll the gamepad until a button goes down, then bind it to the action waiting for one.
 * @param {import('./common/gamepad.js').PadState | null} before
 */
function waitForButton(before) {
  const action = listeningPad;
  if (!action) return;
  const now = firstPad();
  const index = now ? firstPressed(before, now) : null;
  if (index === null) {
    requestAnimationFrame(() => waitForButton(now));
    return;
  }
  listeningPad = null;
  const taken = padConflict(padBindingsWith(preferences.pad), action, index);
  if (taken) {
    $('padMessage').textContent = t('settings.buttonTaken', { action: t('settings.action.' + taken) });
    renderPad();
    return;
  }
  changePreferences({ pad: { ...preferences.pad, [action]: index } });
}

$('resetBtn').onclick = () => {
  $('keyMessage').textContent = '';
  $('padMessage').textContent = '';
  changePreferences({ ...DEFAULT_PREFERENCES, keys: {}, pad: {} });
};

async function start() {
  await translate();
  renderSettings();
  showScreen();
  try {
    const settings = await loadSettings();
    seasons = settings.seasons;
    weatherSettings = settings.weather;
    departureWindow = settings.gameplay.seatDepartureWindow;
    drivenShortcuts = settings.gameplay.drivenLineShortcuts;
    startLead = settings.gameplay.serviceLeadTime;
    audioSettings = settings.audio;
    career.settings = settings.career;
    playMenuMusic();
    const res = await fetch('data/grenoble/lines/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const index = /** @type {import('./common/types.js').LineIndex} */ (await res.json());
    lineIndex = index;
  } catch (e) {
    $('lineStatus').textContent = t('menu.loadError', { error: String(e) });
    return;
  }
  const lines = lineIndex.lines;
  for (const seat of seats) if (!lines.some((l) => l.id === seat.line)) seat.line = lines[0].id;
  await pickLine(sel.line);
}

start().catch((e) => {
  // the language file itself failed: nothing to translate with
  document.body.textContent = String(e);
});
