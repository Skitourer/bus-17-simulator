// @ts-check
/**
 * Loading screen news: the card with the highlights of the current version and the line that sums up the
 * rest, while the version is new to the player, one line at a time with a cross-fade, else the version
 * number in a corner (rules in news.js).
 */
import { childKeys, t } from '../i18n/i18n.js';
import { linePeriod, markVersionSeen, newsLines, newsMode, readSeenVersion } from './news.js';

/**
 * Show the news of the version on the loading screen; the returned function stops the rotation once the
 * loading has gone to its end, and only then counts the news as seen.
 * @param {{itemPeriod: number, readingSpeed: number, fade: number}} settings group `news` of game.json
 * @param {Storage | null} storage
 * @returns {() => void}
 */
export function showLoadingNews(settings, storage) {
  const version = t('news.version');
  const lines = newsLines(
    childKeys('news.items').map((key) => t(key)),
    t('news.also'),
  );
  if (newsMode(readSeenVersion(storage), version, lines.length) === 'version') {
    const corner = /** @type {HTMLElement} */ (document.getElementById('loadVersion'));
    corner.textContent = t('news.versionOnly', { version });
    corner.hidden = false;
    return () => {};
  }
  const card = /** @type {HTMLElement} */ (document.getElementById('loadNews'));
  const title = /** @type {HTMLElement} */ (card.querySelector('.title'));
  const item = /** @type {HTMLElement} */ (card.querySelector('.item'));
  title.textContent = t('news.title', { version });
  /** @param {{text: string, also: boolean}} line */
  const show = (line) => {
    item.textContent = line.text;
    item.classList.toggle('also', line.also);
  };
  show(lines[0]);
  card.hidden = false;
  const fade = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : settings.fade;
  card.style.setProperty('--news-fade', fade + 's');
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @param {number} index line on the card, whose time to be read starts now */
  const scheduleNext = (index) => {
    const next = (index + 1) % lines.length;
    timer = setTimeout(
      () => {
        // fade out, change the text while it is invisible, fade back in
        item.classList.add('out');
        timer = setTimeout(() => {
          show(lines[next]);
          item.classList.remove('out');
          scheduleNext(next);
        }, fade * 1000);
      },
      linePeriod(lines[index].text, settings) * 1000,
    );
  };
  if (lines.length > 1) scheduleNext(0);
  return () => {
    clearTimeout(timer);
    // a card the screen could not show (display: none) has not been seen: it comes back next time
    if (card.getClientRects().length > 0) markVersionSeen(storage, version);
  };
}
