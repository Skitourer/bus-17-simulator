// @ts-check
/**
 * The HUD of the pedestrian (#205): the "Prochains passages" board of the stop it stands at, written into
 * its HUD box. The departures come from `stopDepartures.js`.
 */
import { showLineNumber } from '../common/lines.js';
import { hm } from '../common/service.js';
import { t } from '../i18n/i18n.js';

/** @typedef {{color: string, text: string}} LineLook colours of a line badge */

export class DeparturesBoard {
  /** @param {HTMLElement} box the board, with its `.stop` title and its `ol` list */
  constructor(box) {
    this.box = box;
    this.title = /** @type {HTMLElement} */ (box.querySelector('.stop'));
    this.list = /** @type {HTMLElement} */ (box.querySelector('ol'));
    /** what the board shows now, so that the DOM is only rewritten when it changes */
    this.shown = '';
  }

  /**
   * The board of a stop: one row per departure, the line badge in its colours, the terminus, the time
   * (after midnight on the service clock, written modulo 24 h) and the minutes left.
   * @param {string} stop @param {readonly import('./stopDepartures.js').Departure[]} departures
   * @param {(line: string) => LineLook | undefined} lookOf
   */
  show(stop, departures, lookOf) {
    const rows = departures.map((d) => ({
      line: d.line,
      terminus: d.terminus,
      time: hm(d.time),
      left: d.minutes ? t('departures.inMinutes', { minutes: d.minutes }) : t('departures.approaching'),
    }));
    const shown = JSON.stringify([stop, rows]);
    this.box.hidden = false;
    if (shown === this.shown) return;
    this.shown = shown;
    this.title.textContent = stop;
    this.list.replaceChildren(
      ...(rows.length
        ? rows.map((row) => departureRow(row, lookOf(row.line)))
        : [element('li', 'none', t('departures.none'))]),
    );
  }

  hide() {
    this.box.hidden = true;
    this.shown = '';
  }
}

/**
 * @param {{line: string, terminus: string, time: string, left: string}} row
 * @param {LineLook | undefined} look
 */
function departureRow(row, look) {
  const badge = element('span', 'badge', '');
  showLineNumber(badge, row.line);
  if (look) {
    badge.style.background = look.color;
    badge.style.color = look.text;
  }
  const item = element('li', '', '');
  item.append(
    badge,
    element('span', 'terminus', row.terminus),
    element('span', 'time', row.time),
    element('span', 'left', row.left),
  );
  return item;
}

/** @param {string} tag @param {string} className @param {string} text */
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
