// @ts-check
/**
 * Defect reports of the debug mode (#193): the place and view of a defect seen while playing, sent to the
 * local server (`tools/serve.py`, POST /reports → `reports/defects.json`) or, on a static site, kept in the
 * browser until exported. Pure logic: the screen, the network and the storage are passed in.
 */

/** Kinds of defect, the same as `KINDS` of tools/reports.py. */
export const REPORT_KINDS = /** @type {const} */ ([
  'hole',
  'bridge',
  'tracks',
  'building',
  'platform',
  'road',
  'other',
]);

/** Browser storage key of the reports not sent to a server. */
const LOCAL_KEY = 'bus17.reports';

/**
 * @typedef {object} Report
 * @property {typeof REPORT_KINDS[number]} kind @property {string} text
 * @property {number} x @property {number} y @property {number} z place of the defect (m)
 * @property {number[]} eye view to come back to it: x, y, height above the ground (m), heading and pitch (°),
 * as the `eye=` parameter of hd2d.html
 * @property {string} line @property {number} route @property {string} vehicle
 * @property {number} [id] @property {string} [date] @property {string} [shot] JPEG data URL, or its file
 */

/**
 * The `eye` of a camera: where it stands and where it looks, as `?eye=` reads it (heading counter-clockwise
 * from east, pitch positive downwards).
 * @param {{x: number, y: number, z: number}} position Three.js frame (y up, z south)
 * @param {{x: number, y: number, z: number}} direction unit view direction, same frame
 * @param {number} ground height of the ground under the camera (m)
 * @returns {number[]}
 */
export function eyeOf(position, direction, ground) {
  const round = (/** @type {number} */ v) => Math.round(v * 10) / 10;
  const heading = (Math.atan2(-direction.z, direction.x) * 180) / Math.PI;
  const pitch = (-Math.asin(Math.max(-1, Math.min(1, direction.y))) * 180) / Math.PI;
  return [position.x, -position.z, position.y - ground, heading, pitch].map(round);
}

/**
 * The reports kept in the browser.
 * @param {Pick<Storage, 'getItem'> | null} storage @returns {Report[]}
 */
export function localReports(storage) {
  try {
    const list = JSON.parse(storage?.getItem(LOCAL_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * Keep a report in the browser, numbered after the others, without its screenshot (too large for the
 * browser storage).
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage @param {Report} report @param {Date} now
 * @returns {Report}
 */
export function keepReport(storage, report, now) {
  const list = localReports(storage);
  const { shot: _shot, ...fields } = report;
  const kept = {
    ...fields,
    id: list.reduce((top, r) => Math.max(top, r.id ?? 0), 0) + 1,
    date: now.toISOString().slice(0, 19) + 'Z',
  };
  storage?.setItem(LOCAL_KEY, JSON.stringify([...list, kept]));
  return kept;
}

/**
 * Send a report to the local server; false when there is none (static site) or it refuses.
 * @param {(url: string, init: RequestInit) => Promise<{ok: boolean}>} post fetch
 * @param {Report} report @returns {Promise<boolean>}
 */
export async function sendReport(post, report) {
  try {
    const reply = await post('reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    });
    return reply.ok;
  } catch {
    return false;
  }
}
