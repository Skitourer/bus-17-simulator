// @ts-check
/**
 * "Parties en cours" on the service screen of the career mode (ADR 0026): the services the chosen driver left
 * half-way, to resume or delete, and the question asked before a new service replaces one.
 */
import { gameQuery } from './common/seats.js';
import { gameOf, readGames, saveGames, withoutGame } from './common/savedGames.js';
import { hm } from './common/service.js';
import { t } from './i18n/i18n.js';

/** @typedef {import('./common/savedGames.js').SavedGame} SavedGame */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {string} text @param {string} className @param {() => void} act */
function button(text, className, act) {
  const node = document.createElement('button');
  node.className = className;
  node.textContent = text;
  node.onclick = act;
  return node;
}

/** Resume a saved game. @param {SavedGame} game */
function resume(game) {
  const { day, date, weather, driver } = game;
  const query = gameQuery({ day, date, weather, career: driver }, [game], () => game.bus === 'tram');
  location.href = `hd2d.html?${query}&resume`;
}

export class SavedGamesMenu {
  /** @param {Storage | null} storage @param {(line: string) => Node[]} badgeOf the number of a line on its colour */
  constructor(storage, badgeOf) {
    this.storage = storage;
    this.badgeOf = badgeOf;
    this.box = /** @type {HTMLDialogElement} */ ($('gameBox'));
    // a click on the dialog itself is on the backdrop
    this.box.addEventListener('click', (e) => e.target === this.box && this.box.close());
  }

  /** The games of a driver, the last one saved first; nothing without any. @param {string} driver */
  render(driver) {
    const games = readGames(this.storage).filter((game) => game.driver === driver);
    $('savedGames').hidden = !games.length;
    $('savedGameList').replaceChildren(...games.map((game) => this.row(game)));
  }

  /** @param {SavedGame} game */
  row(game) {
    const row = document.createElement('li');
    const text = document.createElement('span');
    text.className = 'saved-text';
    const title = document.createElement('b');
    title.textContent = t('menu.towards', { stop: game.terminus });
    const detail = document.createElement('small');
    detail.textContent = t('career.savedDetail', { stop: game.nextStop, time: hm(game.time) });
    text.append(title, detail);
    row.append(
      ...this.badgeOf(game.line),
      text,
      button(t('career.resume'), 'menu-button', () => resume(game)),
      button(t('career.delete'), 'menu-button', () => this.askDelete(game)),
    );
    return row;
  }

  /** @param {SavedGame} game */
  askDelete(game) {
    this.ask(t('career.deleteGame', { line: game.line, stop: game.nextStop }), [
      button(t('career.keep'), 'menu-button', () => this.box.close()),
      button(t('career.delete'), 'menu-button', () => {
        saveGames(this.storage, withoutGame(readGames(this.storage), game));
        this.box.close();
        this.render(game.driver);
      }),
    ]);
  }

  /**
   * Start a new service, after a question when the driver has a game on the line: it would be replaced.
   * @param {string} driver @param {string} line @param {() => void} start
   */
  startNew(driver, line, start) {
    const game = gameOf(readGames(this.storage), { driver, line });
    if (!game) return start();
    this.ask(t('career.replaceGame', { line, stop: game.nextStop }), [
      button(t('career.resume'), 'go', () => resume(game)),
      button(t('career.startNew'), 'menu-button', start),
      button(t('career.cancel'), 'menu-button', () => this.box.close()),
    ]);
  }

  /** @param {string} question @param {HTMLButtonElement[]} answers the first one gets the focus */
  ask(question, answers) {
    $('gameQuestion').textContent = question;
    $('gameAnswers').replaceChildren(...answers);
    this.box.showModal();
    answers[0].focus();
  }

  /** Delete every game of a driver, deleted too. @param {string} driver */
  forget(driver) {
    const games = readGames(this.storage);
    if (games.some((game) => game.driver === driver))
      saveGames(
        this.storage,
        games.filter((game) => game.driver !== driver),
      );
  }
}
