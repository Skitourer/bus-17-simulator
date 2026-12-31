// @ts-check
/** What the player reads during a mission of the arcade mode (ADR 0027): the goal, the time left, the car, a hint. */
import { showLineNumber } from '../common/lines.js';
import { t } from '../i18n/i18n.js';
import { drawPortrait } from '../ui/portrait.js';
import { timeLeft } from './mission.js';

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

export class MissionHud {
  /**
   * @param {Record<string, HTMLElement>} hud elements of the player's view by name
   * @param {{line: string, colour: string, text: string, stop: string}} goal the vehicle broken down, and where
   * @param {number} bumps those a sound car takes
   * @param {{call: string, act: () => void}} answers what Nadia says, and what the button of a panel does
   */
  constructor(hud, goal, bumps, { call, act }) {
    this.hud = hud;
    this.goal = goal;
    hud.mission.hidden = false;
    showLineNumber(hud.missionBadge, goal.line);
    hud.missionBadge.style.background = goal.colour;
    hud.missionBadge.style.color = goal.text;
    hud.missionTitle.textContent = t('mission.busDown', { line: goal.line });
    hud.missionPips.replaceChildren(...Array.from({ length: bumps }, () => document.createElement('span')));
    drawPortrait(/** @type {HTMLCanvasElement} */ (hud.missionCaller), NADIA, 0);
    hud.missionMessage.textContent = call;
    for (const button of [hud.missionAnswer, hud.missionPlug]) {
      // never focused: the action key, often the space bar, would press it a second time
      button.tabIndex = -1;
      button.onpointerdown = (e) => e.preventDefault();
      button.onmousedown = (e) => e.preventDefault();
      button.onclick = act;
    }
  }

  /**
   * The panel over the bottom of the view: the call, the repair or none.
   * @param {import('./mission.js').Mission} rules @param {boolean} pad whether the player holds a gamepad
   */
  showPanel({ state, repair }, pad) {
    const { missionCall, missionAnswer, missionRepair, missionPlug, missionCableBars } = this.hud;
    missionCall.hidden = state !== 'called';
    missionRepair.hidden = state !== 'repairing';
    if (state === 'called') missionAnswer.textContent = t(`ride.answer${pad ? 'Pad' : ''}`);
    if (state !== 'repairing') return;
    missionPlug.textContent = t(`ride.plug${pad ? 'Pad' : ''}`);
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

  /** The cursor of the repair, moved at every frame. @param {number} at from 0 to 1 */
  moveCursor(at) {
    this.hud.missionCursor.style.left = `${at * 100}%`;
  }

  /** @param {string} distance as read by the player, '' while unknown */
  showDistance(distance) {
    const { stop } = this.goal;
    this.hud.missionPlace.textContent = distance ? t('mission.place', { stop, distance }) : stop;
  }

  /** What to do at the vehicle, in place of the way there. */
  showRepairGoal() {
    this.hud.missionPlace.textContent = t('mission.repairGoal');
  }

  /** @param {number} left s @param {boolean} hurried */
  showTime(left, hurried) {
    this.hud.missionTime.textContent = timeLeft(left);
    this.hud.missionClock.classList.toggle('hurried', hurried);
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

  /** @param {string} text '' for none @param {'' | 'police' | 'fine'} [kind] a word of the police stands out */
  showHint(text, kind = '') {
    this.hud.missionHint.dataset.kind = kind;
    this.hud.missionHint.hidden = !text;
    if (text) this.hud.missionHint.textContent = text;
  }
}
