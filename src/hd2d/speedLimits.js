// @ts-check
/**
 * Speed limits of the buses (#266): the limit of each road edge, from its OSM `maxspeed` when the road
 * graph has one, otherwise a default of its class; the limit at each point of a bus route; and the
 * over-speed rule (above the limit plus a tolerance for a while). Pure logic, no DOM.
 */

/** @typedef {import('../settings/settings.js').Settings['busLimits']} BusLimitSettings */

/**
 * Default limit of a road edge (km/h) when OSM gives none, from its class and flags.
 * @param {string} roadClass class name of the graph (primary, secondary, minor, service, busway)
 * @param {{expressway: boolean, link: boolean, builtUp: boolean}} flags @param {BusLimitSettings} p
 */
export function defaultLimit(roadClass, flags, p) {
  if (flags.expressway) return p.expressway;
  if (flags.link) return p.link;
  if (roadClass === 'service') return p.service;
  if (roadClass === 'busway') return p.busway;
  // a main road with no OSM limit, even on its carried stretches, is most often a town boulevard: the
  // built-up flag comes from the building density and misses half of them (#266); the country main roads
  // nearly all have their 80 or 90 mapped. The same flag misses town streets, hence the low `rural`
  if (roadClass !== 'minor') return p.urban;
  return flags.builtUp ? p.minor : p.rural;
}

/**
 * Limit of every road edge (km/h): its `maxspeed` when the graph has one above 0, otherwise the default
 * of its class.
 * @param {Pick<import('../common/types.js').RoadsData, 'classes' | 'flags' | 'edges' | 'maxspeed'>} roads
 * @param {BusLimitSettings} p @returns {Float32Array}
 */
export function edgeLimits(roads, p) {
  /** @param {string} name */
  const bit = (name) => {
    const k = roads.flags.indexOf(name);
    return k < 0 ? 0 : 1 << k;
  };
  const expressway = bit('expressway'),
    link = bit('link'),
    builtUp = bit('built_up');
  const out = new Float32Array(roads.edges.length);
  roads.edges.forEach((edge, k) => {
    const mapped = roads.maxspeed?.[k] ?? 0;
    const mask = edge[5];
    out[k] =
      mapped > 0
        ? mapped
        : defaultLimit(
            roads.classes[edge[2]],
            {
              expressway: Boolean(mask & expressway),
              link: Boolean(mask & link),
              builtUp: Boolean(mask & builtUp),
            },
            p,
          );
  });
  return out;
}

/**
 * Limit at each point of a bus route (m/s), from the road edge its guidance matched there. A point off the
 * roads keeps the limit of the point before it (a short gap in the matching does not change the sign), the
 * first ones the urban default.
 * @param {ArrayLike<number>} lanes matched lane of each route point, -1 off the roads
 * @param {readonly {edge: number}[]} roadLanes @param {ArrayLike<number>} limits km/h per edge
 * @param {number} fallback km/h @returns {Float64Array}
 */
export function routeLimits(lanes, roadLanes, limits, fallback) {
  const out = new Float64Array(lanes.length);
  let last = fallback;
  for (let i = 0; i < lanes.length; i++) {
    if (lanes[i] >= 0) last = limits[roadLanes[lanes[i]].edge];
    out[i] = last / 3.6;
  }
  return out;
}

/**
 * @typedef {object} OverSpeed what the over-speed rule remembers of a driver
 * @property {number} above time spent above the limit plus the tolerance (s)
 * @property {boolean} speeding counted as speeding, until back under the limit
 */

/** @returns {OverSpeed} */
export function newOverSpeed() {
  return { above: 0, speeding: false };
}

/**
 * One step of the over-speed rule: a driver above the limit plus `tolerance` for `duration` s is speeding,
 * once, until it is back under the limit itself. Returns whether it starts speeding now.
 * @param {OverSpeed} state changed in place @param {number} speed m/s @param {number} limit m/s
 * @param {number} dt s @param {{tolerance: number, duration: number}} p tolerance in km/h, duration in s
 */
export function overSpeedStep(state, speed, limit, dt, p) {
  if (speed > limit + p.tolerance / 3.6) state.above += dt;
  else state.above = 0;
  if (speed <= limit) state.speeding = false;
  if (state.speeding || state.above < p.duration) return false;
  state.speeding = true;
  return true;
}
