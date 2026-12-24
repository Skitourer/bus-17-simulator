// @ts-check
/**
 * The chase camera while a vehicle passes under a bridge, of a railway (ADR 0023) or of a road: from its usual height the deck
 * would hide the vehicle, so the camera comes down and closer, and sees it from under the deck. Pure logic.
 */
import { deckFromRecord, deckHeight } from './ground.js';
import { PIECE } from './railwayGeometry.js';

/** @typedef {import('./ground.js').Deck} Deck */
/** @typedef {import('../settings/settings.js').Settings['camera']['underBridge']} UnderBridgeSettings */
/** @typedef {{x: number, y: number, z: number}} Spot */
/** @typedef {{under: number, top: number}} Cover heights of the underside and of the top of a bridge */
/** @typedef {{decks: Deck[], depth: number, edge: number}} Bridges decks, their thickness, and the height of their edge above them (m) */

/**
 * The decks of the railway bridges, their heights being the top of the ballast.
 * @param {Record<string, number[][]>} tiles pieces of railways.json by tile
 * @param {(key: string) => number[]} originOf tile origin (m)
 * @param {import('../settings/settings.js').Settings['railway']} r @returns {Deck[]}
 */
export function railwayDecks(tiles, originOf, r) {
  const width = (r.bedWidth + 2 * r.deckMargin) * 10;
  return Object.entries(tiles).flatMap(([key, records]) => {
    const [ox, oy] = originOf(key);
    return records
      .filter(([kind]) => kind === PIECE.bridge)
      .map(([, ...points]) =>
        // railways.json counts heights in centimetres, a deck record in decimetres
        deckFromRecord([width, ...points.map((v, k) => (k % 3 === 2 ? v / 10 : v))], ox, oy),
      );
  });
}

/**
 * The bridges near a place: what covers a point there, null in the open.
 * @param {Bridges[]} bridges @param {Spot} at place of the vehicle, on its road: a deck that carries it, or
 * passes below, covers nothing @param {number} reach (m)
 * @returns {((x: number, y: number) => Cover | null) | null} null without a bridge in reach
 */
export function coversNear(bridges, at, reach) {
  const near = bridges.flatMap(({ decks, depth, edge }) =>
    decks
      .filter(
        ({ box: [x0, y0, x1, y1] }) =>
          at.x > x0 - reach && at.x < x1 + reach && at.y > y0 - reach && at.y < y1 + reach,
      )
      .map((deck) => ({ deck, depth, edge })),
  );
  if (!near.length) return null;
  return (x, y) => {
    let under = Infinity,
      top = -Infinity;
    for (const { deck, depth, edge } of near) {
      const z = deckHeight(deck, x, y);
      if (z === null || z - depth <= at.z) continue;
      under = Math.min(under, z - depth);
      top = Math.max(top, z + edge);
    }
    return under === Infinity ? null : { under, top };
  };
}

/**
 * Where the camera goes to see a vehicle that a bridge hides from its usual place, null when none does.
 * @param {Spot & {h: number, half: number}} vehicle centre on the road, heading and half length
 * @param {Spot} wanted the usual place of the camera
 * @param {(x: number, y: number) => Cover | null} cover @param {(x: number, y: number) => boolean} blocked
 * whether a building stands there
 * @param {UnderBridgeSettings} p @returns {Spot | null}
 */
export function cameraUnderBridge(vehicle, wanted, cover, blocked, p) {
  const eye = vehicle.z + p.sightHeight;
  const cos = Math.cos(vehicle.h),
    sin = Math.sin(vehicle.h);
  /** A place `d` m ahead of the centre of the vehicle. @param {number} d */
  const along = (d) => ({ x: vehicle.x + cos * d, y: vehicle.y + sin * d });
  // a point ahead too: the camera is down before the deck hides the front
  const seen = [-vehicle.half, 0, vehicle.half, vehicle.half + p.lookAhead].map(along);
  const heights = [eye, vehicle.z + p.roofHeight];
  if (!seen.some((from) => heights.some((z) => hidden({ ...from, z }, wanted, cover, p.step)))) return null;

  const dx = wanted.x - vehicle.x,
    dy = wanted.y - vehicle.y;
  const far = Math.hypot(dx, dy) || 1;
  const reach = Math.min(far, vehicle.half + p.distance);
  let back = 0;
  const steps = Math.ceil(reach / p.step);
  for (let k = 1; k <= steps; k++) {
    const d = (reach * k) / steps;
    if (blocked(vehicle.x + (dx * d) / far, vehicle.y + (dy * d) / far)) break;
    back = d;
  }
  // a building close behind leaves no room for the camera
  if (back <= vehicle.half) return null;
  const place = { x: vehicle.x + (dx * back) / far, y: vehicle.y + (dy * back) / far, z: wanted.z };
  for (const from of seen) place.z = Math.min(place.z, ceiling({ ...from, z: eye }, place, cover, p));
  return place;
}

/**
 * The highest camera above a place that sees a point under every stretch of deck between them.
 * @param {Spot} from @param {{x: number, y: number}} place
 * @param {(x: number, y: number) => Cover | null} cover @param {UnderBridgeSettings} p
 */
function ceiling(from, place, cover, p) {
  const steps = Math.max(1, Math.ceil(Math.hypot(place.x - from.x, place.y - from.y) / p.step));
  let highest = Infinity;
  for (let k = 1; k <= steps; k++) {
    const f = k / steps;
    const deck = cover(from.x + (place.x - from.x) * f, from.y + (place.y - from.y) * f);
    if (!deck || deck.under < from.z) continue;
    highest = Math.min(highest, from.z + Math.max(0, deck.under - p.margin - from.z) / f);
  }
  return highest;
}

/**
 * Whether a deck stands between a point under it and the camera above it.
 * @param {Spot} from @param {Spot} camera @param {(x: number, y: number) => Cover | null} cover
 * @param {number} step (m)
 */
function hidden(from, camera, cover, step) {
  const dx = camera.x - from.x,
    dy = camera.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
  let below = false,
    above = false;
  for (let k = 0; k <= steps; k++) {
    const f = k / steps;
    const deck = cover(from.x + dx * f, from.y + dy * f);
    // a deck lower than the vehicle carries it, or passes below
    if (!deck || deck.under < from.z) continue;
    const z = from.z + (camera.z - from.z) * f;
    below ||= z < deck.top;
    above ||= z > deck.under;
  }
  return below && above;
}
