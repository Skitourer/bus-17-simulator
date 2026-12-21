// @ts-check
/**
 * News of the current version on the loading screen: the card with its items is shown while the version is
 * new to the player, until one loading has gone to its end with it; afterwards only the version number.
 * Pure logic: the storage and the screen are passed in.
 */

/** Storage key in the browser: the last version whose news the player has seen. */
export const NEWS_SEEN_KEY = 'bus17.newsSeen';

/**
 * What the loading screen shows: the card while the version is new and has news, else the version alone.
 * @param {string | null} seen version stored after the last full loading (null: never)
 * @param {string} version current version @param {number} itemCount lines of the card of the version
 * @returns {'card' | 'version'}
 */
export function newsMode(seen, version, itemCount) {
  return seen !== version && itemCount > 0 ? 'card' : 'version';
}

/**
 * Lines of the card in their order: the highlights, then the line that sums up the rest, when there is one.
 * @param {string[]} highlights @param {string} also @returns {{text: string, also: boolean}[]}
 */
export function newsLines(highlights, also) {
  const lines = highlights.map((text) => ({ text, also: false }));
  return also.trim() ? [...lines, { text: also, also: true }] : lines;
}

/**
 * Release notes of a version on the forge, where the whole detail of its changes is.
 * @param {string} version such as "0.6.0"
 */
export function releaseNotesUrl(version) {
  return `https://github.com/Skitourer/bus-17-simulator/releases/tag/v${encodeURIComponent(version)}`;
}

/**
 * Item shown `elapsed` seconds after the card appeared, each one for `period` seconds, then round again.
 * @param {number} elapsed s @param {number} period s, above 0 @param {number} itemCount above 0
 */
export function newsIndex(elapsed, period, itemCount) {
  if (!(period > 0) || !(itemCount > 0)) throw new Error('news period and item count must be above 0');
  return Math.floor(Math.max(0, elapsed) / period) % itemCount;
}

/**
 * The last version seen, null when the storage is blocked or empty.
 * @param {Pick<Storage, 'getItem'> | null} storage
 */
export function readSeenVersion(storage) {
  try {
    return storage?.getItem(NEWS_SEEN_KEY) ?? null;
  } catch {
    // some private modes throw on access: the card is then shown at each loading
    return null;
  }
}

/**
 * Remember that the news of `version` has been seen; a blocked storage keeps nothing.
 * @param {Pick<Storage, 'setItem'> | null} storage @param {string} version
 */
export function markVersionSeen(storage, version) {
  try {
    storage?.setItem(NEWS_SEEN_KEY, version);
  } catch {
    // full or blocked storage: the card comes back at the next loading, nothing else is lost
  }
}
