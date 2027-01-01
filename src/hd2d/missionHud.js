// @ts-check
/** What the player reads during a mission of the arcade mode (ADR 0027): the goal, the time left, the car, a hint. */
import { showLineNumber } from '../common/lines.js';
import { t } from '../i18n/i18n.js';
import { drawPortrait } from '../ui/portrait.js';
import { BoardView } from './boardView.js';
import { isBoard, timeLeft } from './mission.js';

/** Nadia, of the control room, who calls the player. @type {import('../common/look.js').Look} */
const NADIA = {
  sex: 'female',
  skin: '#c89468',
  hair: 'bun',
  hairColour: '#1b1614',
  beard: 'none',
  shirt: '#bcd8f2',
  suit: '#1f5540',
  tie: 'none',
  cap: 'off',
};

/** A distance by the streets as the player reads it: to 10 m, in km from 1 km on. @param {number} metres */
export function roadDistance(metres) {
  const tens = Math.round(metres / 10) * 10;
  if (tens < 1000) return `${tens} m`;
  const km = (tens / 1000).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1 });
  return `${km} km`;
}

/** A clue in words. @param {import('./carriage.js').Clue} clue */
function clueText(clue) {
  switch (clue.kind) {
    case 'zone':
    case 'notZone':
      return t(`mission.child_${clue.kind}_${clue.zone}`);
    case 'top':
    case 'tops': {
      const [top, other = top] = clue.tops.map((one) => t(`mission.colour_${one}`));
      return t(`mission.child_${clue.kind}`, { top, other });
    }
    default:
      return t(`mission.child_${clue.kind}_${clue.bag}`);
  }
}

export class MissionHud {
  /**
   * @param {Record<string, HTMLElement>} hud elements of the player's view by name
   * @param {{line: string, colour: string, text: string}} line the badge of the mission: its line, or a picture
   * @param {{bumps: number, call: string, act: () => void, pick: (column: number, row: number) => void, range?: {from: number, to: number}}} answers bumps a sound car takes, what Nadia says, what
   * the button of a panel does, a piece of a board clicked, and the distances to keep from a vehicle followed (m)
   */
  constructor(hud, line, { bumps, call, act, pick, range = { from: 0, to: 0 } }) {
    this.hud = hud;
    this.range = range;
    hud.mission.hidden = false;
    this.showBadge(line);
    hud.missionPips.replaceChildren(...Array.from({ length: bumps }, () => document.createElement('span')));
    drawPortrait(/** @type {HTMLCanvasElement} */ (hud.missionCaller), NADIA, 0);
    hud.missionMessage.textContent = call;
    this.board = new BoardView(/** @type {HTMLCanvasElement} */ (hud.missionBoard), pick);
    for (const button of [hud.missionAnswer, hud.missionPlug, hud.missionTurn]) {
      // never focused: the action key, often the space bar, would press it a second time
      button.tabIndex = -1;
      button.onpointerdown = (e) => e.preventDefault();
      button.onmousedown = (e) => e.preventDefault();
      button.onclick = act;
    }
  }

  /** @param {{line: string, colour: string, text: string}} line as for the constructor */
  showBadge({ line, colour, text }) {
    const { missionBadge } = this.hud;
    showLineNumber(missionBadge, line);
    missionBadge.style.background = colour;
    missionBadge.style.color = text;
  }

  /**
   * The panel over the bottom of the view: the call, the job or none.
   * @param {import('./mission.js').Mission} rules @param {boolean} pad whether the player holds a gamepad
   */
  showPanel({ state, job }, pad) {
    const { missionCall, missionAnswer, missionRepair, missionCircuit } = this.hud;
    const board = isBoard(job);
    missionCall.hidden = state !== 'called';
    missionRepair.hidden = state !== 'working' || board;
    missionCircuit.hidden = state !== 'working' || !board;
    if (state === 'called') missionAnswer.textContent = t(`ride.answer${pad ? 'Pad' : ''}`);
    if (state !== 'working' || !job) return;
    if (isBoard(job)) this.showBoard(job, pad);
    else this.showCables(job, pad);
  }

  /** The words beside a board. @param {import('./mission.js').Board} board @param {boolean} pad */
  showBoard(board, pad) {
    const { hud } = this;
    const { kind, p } = board;
    this.showClues(board);
    const device = pad ? 'pad' : document.body.classList.contains('touch') ? 'touch' : 'keys';
    hud.missionBoardTitle.textContent = t(`mission.board_${kind}`);
    hud.missionCircuitHelp.textContent = t(`mission.help_${kind}`, { seconds: p.missPenalty });
    hud.missionCircuitKeys.textContent = t(`mission.keys_${kind}_${device}`);
    hud.missionTurn.textContent = t(`ride.act_${kind}${pad ? 'Pad' : ''}`);
  }

  /** What is known of the child to find. @param {import('./mission.js').Board} board */
  showClues(board) {
    const { missionClues } = this.hud;
    missionClues.hidden = board.kind !== 'carriage';
    if (board.kind !== 'carriage') return;
    const lines = board.clues.map(clueText);
    if (missionClues.textContent === lines.join('')) return;
    missionClues.replaceChildren(
      ...lines.map((text) => Object.assign(document.createElement('li'), { textContent: text })),
    );
  }

  /** @param {import('./repair.js').Repair} repair @param {boolean} pad */
  showCables(repair, pad) {
    const { missionPlug, missionCableBars } = this.hud;
    missionPlug.textContent = t(`ride.act_cables${pad ? 'Pad' : ''}`);
    const { cables, missPenalty, amber } = repair.p;
    this.hud.missionCables.textContent = t('mission.cables', { done: repair.plugged, of: cables });
    this.hud.missionHelp.textContent = t('mission.repairHelp', { seconds: missPenalty });
    if (missionCableBars.children.length !== cables)
      missionCableBars.replaceChildren(
        ...Array.from({ length: cables }, () => document.createElement('span')),
      );
    [...missionCableBars.children].forEach((bar, k) => bar.classList.toggle('done', k < repair.plugged));
    const { from, to } = repair.green;
    const edges = { 'amber-from': from - amber, 'green-from': from, 'green-to': to, 'amber-to': to + amber };
    for (const [name, at] of Object.entries(edges))
      this.hud.missionBar.style.setProperty(`--${name}`, `${at * 100}%`);
  }

  /** What moves at every frame of the work: the cursor of the cables, or a board. @param {import('./mission.js').Job} job @param {number} now s */
  moveJob(job, now) {
    if (isBoard(job)) this.board.draw(job, now);
    else this.hud.missionCursor.style.left = `${job.cursor * 100}%`;
  }

  /** @param {string} title */
  showTitle(title) {
    this.hud.missionTitle.textContent = title;
  }

  /** The place to reach. @param {string} stop @param {string} distance as read by the player, '' while unknown */
  showPlace(stop, distance) {
    this.hud.missionPlace.textContent = distance ? t('mission.place', { stop, distance }) : stop;
  }

  /** What to do at the vehicle, in place of the way there. @param {import('./mission.js').Job} job */
  showWork(job) {
    this.hud.missionPlace.textContent = t(`mission.goal_${job.kind}`);
  }

  /** @param {number} left s @param {boolean} hurried */
  showTime(left, hurried) {
    this.hud.missionTime.textContent = timeLeft(left);
    this.hud.missionClock.classList.toggle('hurried', hurried);
  }

  /** How far the vehicle followed is, in place of the time. @param {number} distance m @param {boolean} wrong outside the right distances */
  showDistance(distance, wrong) {
    const { missionTime, missionClock, missionClockLabel } = this.hud;
    missionTime.textContent = `${Math.round(distance)} m`;
    missionClock.classList.toggle('hurried', wrong);
    missionClockLabel.textContent = t('mission.rightDistance', { from: this.range.from, to: this.range.to });
  }

  /** The state of the car, null on foot. @param {number | null} health bumps left */
  showCar(health) {
    this.hud.missionCar.hidden = health === null;
    if (health === null) return;
    const pips = [...this.hud.missionPips.children];
    pips.forEach((pip, k) => pip.classList.toggle('lost', k >= health));
    const share = health / pips.length;
    this.hud.missionPips.dataset.state = share > 0.6 ? 'good' : share > 0.2 ? 'worn' : 'last';
    this.hud.missionPips.setAttribute('aria-label', t('mission.carHealth', { health, of: pips.length }));
  }

  /** A gauge under the car, for what the mission asks to keep an eye on; null for none. @param {{name: string, share: number} | null} gauge `share` from 0 to 1 */
  showGauge(gauge) {
    const { missionGauge, missionGaugeName, missionGaugeLevel } = this.hud;
    missionGauge.hidden = gauge === null;
    if (!gauge) return;
    missionGaugeName.textContent = gauge.name;
    missionGaugeLevel.style.width = `${gauge.share * 100}%`;
    missionGauge.dataset.state = gauge.share > 0.6 ? 'good' : gauge.share > 0.3 ? 'worn' : 'last';
  }

  /** @param {string} text '' for none @param {'' | 'police' | 'fine'} [kind] a word of the police stands out */
  showHint(text, kind = '') {
    this.hud.missionHint.dataset.kind = kind;
    this.hud.missionHint.hidden = !text;
    if (text) this.hud.missionHint.textContent = text;
  }
}
