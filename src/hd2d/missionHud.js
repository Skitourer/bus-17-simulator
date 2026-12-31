// @ts-check
/** What the player reads during a mission of the arcade mode (ADR 0027): the goal, the time left, the car, a hint. */
import { showLineNumber } from '../common/lines.js';
import { t } from '../i18n/i18n.js';
import { timeLeft } from './mission.js';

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
   */
  constructor(hud, goal, bumps) {
    this.hud = hud;
    this.goal = goal;
    hud.mission.hidden = false;
    showLineNumber(hud.missionBadge, goal.line);
    hud.missionBadge.style.background = goal.colour;
    hud.missionBadge.style.color = goal.text;
    hud.missionTitle.textContent = t('mission.busDown', { line: goal.line });
    hud.missionPips.replaceChildren(...Array.from({ length: bumps }, () => document.createElement('span')));
  }

  /** @param {string} distance as read by the player, '' while unknown */
  showDistance(distance) {
    const { stop } = this.goal;
    this.hud.missionPlace.textContent = distance ? t('mission.place', { stop, distance }) : stop;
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

  /** @param {string} text '' for none */
  showHint(text) {
    this.hud.missionHint.hidden = !text;
    if (text) this.hud.missionHint.textContent = text;
  }
}
