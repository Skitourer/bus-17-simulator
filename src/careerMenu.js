// @ts-check
/**
 * "Who is driving?" on the service screen of the career mode (ADR 0026): a card per driver of this device,
 * and the box that renames a driver, changes its colour or deletes it. The career is read again before each
 * change: a game in another tab may have added points to it.
 */
import {
  DRIVER_COLOURS,
  addDriver,
  changeDriver,
  RANKS,
  driverOf,
  rankKey,
  readCareer,
  removeDriver,
  saveCareer,
  standing,
} from './common/career.js';
import { LOOKS, randomLook } from './common/look.js';
import { drawPortrait } from './ui/portrait.js';
import { t } from './i18n/i18n.js';

/** @typedef {import('./common/career.js').Career} Career */
/** @typedef {import('./common/career.js').Driver} Driver */
/** @typedef {import('./common/career.js').CareerSettings} CareerSettings */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {string} tag @param {string} className @param {string} [text] */
function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** A number as the language of the page writes it. @param {number} value */
const number = (value) => value.toLocaleString(document.documentElement.lang);

export class CareerMenu {
  /** @param {Storage | null} storage @param {import('./savedGamesMenu.js').SavedGamesMenu} games */
  constructor(storage, games) {
    this.storage = storage;
    /** the services its drivers left half-way */
    this.games = games;
    /** called after a change of the career or of its driver, to draw the screen again */
    this.onChange = () => this.render();
    /** @type {CareerSettings | null} thresholds of the ranks, once the settings are read */
    this.settings = null;
    /** the career when the browser refuses to keep it: it lasts as long as the page @type {Career | null} */
    this.unsaved = null;
    this.editor = /** @type {HTMLDialogElement} */ ($('driverEditor'));
    /** rank of the driver in the box, 0 for the first */
    this.rank = 0;
    this.nameInput = /** @type {HTMLInputElement} */ ($('driverName'));
    this.colour = '';
    /** the look being changed in the box @type {import('./common/look.js').Look | null} */
    this.look = null;
    $('editDriver').onclick = () => this.openEditor();
    $('randomLook').onclick = () => {
      if (this.look) this.look = { ...randomLook(Math.random), cap: this.look.cap };
      this.renderEditor();
    };
    $('closeEditor').onclick = () => this.editor.close();
    $('driverForm').addEventListener('submit', () => this.keepEditor());
    $('deleteDriver').onclick = () => this.askDelete(true);
    $('keepDriver').onclick = () => this.askDelete(false);
    $('confirmDelete').onclick = () => {
      this.games.forget(this.driver);
      this.change((career) => removeDriver(career, career.current));
      this.editor.close();
    };
    // a click on the dialog itself is on the backdrop
    this.editor.addEventListener('click', (e) => e.target === this.editor && this.editor.close());
  }

  /** @returns {Career} */
  read() {
    return this.unsaved ?? readCareer(this.storage);
  }

  /** Id of the chosen driver, '' without any. */
  get driver() {
    return this.read().current;
  }

  /** Rank of the chosen driver, null before the settings are read or without any driver. */
  get driverRank() {
    const career = this.read();
    const driver = driverOf(career, career.current);
    return driver && this.settings ? standing(driver.points, this.settings).rank : null;
  }

  /** @param {(career: Career) => Career} update */
  keep(update) {
    const career = update(this.read());
    this.unsaved = saveCareer(this.storage, career) ? null : career;
  }

  /** @param {(career: Career) => Career} update */
  change(update) {
    this.keep(update);
    this.onChange();
  }

  /** @param {Career} career */
  withNewDriver(career) {
    return addDriver(career, Date.now().toString(36), (n, sex) => t('career.defaultName_' + sex, { n }));
  }

  /** The first driver is created at once, so that a new player can start without a choice. */
  prepare() {
    if (!this.read().drivers.length) this.keep((career) => this.withNewDriver(career));
  }

  /** Draw the cards. */
  render() {
    if (!this.settings) return;
    const { settings } = this;
    this.prepare();
    const career = this.read();
    $('driverCards').replaceChildren(
      ...career.drivers.map((driver) => this.card(driver, driver.id === career.current, settings)),
    );
    if (career.drivers.length < settings.maxDrivers) {
      const add = element('button', 'driver-card new', t('career.newDriver'));
      add.onclick = () => this.change((career) => this.withNewDriver(career));
      $('driverCards').append(add);
    }
    const current = /** @type {Driver} */ (driverOf(career, career.current));
    $('editDriver').textContent = t('career.edit', { name: current.name });
    this.games.render(current.id);
    $('careerNote').textContent = t(this.unsaved ? 'career.notSaved' : 'career.note');
    const { next } = standing(current.points, settings);
    $('nextOpens').textContent = next
      ? t('career.nextOpens', { rank: t(rankKey(next, current)), opens: t('career.opens_' + next) })
      : t('career.allOpen');
  }

  /** What a choice closed to the driver says: the rank that opens it. @param {import('./common/career.js').Rank} rank */
  lockText(rank) {
    const career = this.read();
    const driver = driverOf(career, career.current);
    return driver ? t('career.locked', { rank: t(rankKey(rank, driver)) }) : '';
  }

  /** @param {Driver} driver @param {boolean} on @param {CareerSettings} settings */
  card(driver, on, settings) {
    const { rank, next, missing, share } = standing(driver.points, settings);
    const card = element('button', 'driver-card' + (on ? ' on' : ''));
    card.setAttribute('aria-pressed', String(on));
    const face = document.createElement('canvas');
    face.className = 'driver-face';
    face.style.background = driver.colour;
    face.setAttribute('aria-hidden', 'true');
    drawPortrait(face, driver.look, RANKS.indexOf(rank));
    const bar = element('span', 'rank-bar');
    const done = element('span', '');
    done.style.width = `${share * 100}%`;
    bar.append(done);
    const text = element('span', 'driver-text');
    text.append(
      element('b', '', driver.name),
      element('span', 'driver-rank', t(rankKey(rank, driver))),
      bar,
      element(
        'small',
        '',
        next
          ? t('career.toNext', {
              points: number(driver.points),
              missing: number(missing),
            })
          : t('career.points', { points: number(driver.points) }),
      ),
    );
    card.append(face, text);
    card.onclick = () => this.change((career) => ({ ...career, current: driver.id }));
    return card;
  }

  openEditor() {
    const career = this.read();
    const driver = driverOf(career, career.current);
    if (!driver || !this.settings) return;
    this.nameInput.maxLength = this.settings.nameLength;
    this.nameInput.value = driver.name;
    this.colour = driver.colour;
    this.look = driver.look;
    this.rank = RANKS.indexOf(standing(driver.points, this.settings).rank);
    this.renderEditor();
    this.askDelete(false);
    this.editor.showModal();
    this.editor.scrollTop = 0;
  }

  /** The portrait, then a row per choice: the colours as swatches, the others as words. */
  renderEditor() {
    const { look } = this;
    if (!look) return;
    const portrait = /** @type {HTMLCanvasElement} */ ($('editorPortrait'));
    portrait.style.background = this.colour;
    portrait.setAttribute('aria-label', t('career.portrait'));
    drawPortrait(portrait, look, this.rank);
    const rows = Object.entries(LOOKS)
      // the cap comes with the last rank
      .filter(([key]) => key !== 'cap' || this.rank === RANKS.length - 1)
      .map(([key, values]) =>
        this.choiceRow(key, values, look[/** @type {keyof typeof look} */ (key)], (value) => {
          this.look = { ...look, [key]: value };
        }),
      );
    rows.push(
      this.choiceRow('colour', DRIVER_COLOURS, this.colour, (value) => {
        this.colour = value;
      }),
    );
    $('lookChoices').replaceChildren(...rows);
  }

  /**
   * @param {string} key of the choice @param {readonly string[]} values @param {string} chosen
   * @param {(value: string) => void} pick
   */
  choiceRow(key, values, chosen, pick) {
    const row = document.createElement('fieldset');
    row.append(element('legend', '', t('career.choice.' + key)));
    const colours = values.some((value) => value.startsWith('#'));
    const list = element('div', colours ? 'swatches' : 'chips');
    list.append(
      ...values.map((value, k) => {
        const colour = value.startsWith('#');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = (colours ? 'swatch' : 'chip') + (value === chosen ? ' on' : '');
        if (colour) button.style.background = value;
        else if (colours) button.textContent = '✕';
        else button.textContent = t(`career.choice.${key}_${value}`);
        if (colours)
          button.setAttribute(
            'aria-label',
            colour ? t('career.colour', { n: k + 1 }) : t(`career.choice.${key}_${value}`),
          );
        button.setAttribute('aria-pressed', String(value === chosen));
        button.onclick = () => {
          pick(value);
          this.renderEditor();
          // the rows were drawn again: the focus stays on the choice
          /** @type {HTMLElement | null} */ (
            $('lookChoices').querySelector(`[data-key="${key}"] .on`)
          )?.focus();
        };
        return button;
      }),
    );
    row.dataset.key = key;
    row.append(list);
    return row;
  }

  /** Keep the name, the colour and the look; the form closes the box by itself (`method="dialog"`). */
  keepEditor() {
    if (!this.look) return;
    const change = { name: this.nameInput.value, colour: this.colour, look: this.look };
    this.change((career) => changeDriver(career, career.current, change));
  }

  /** Ask before deleting: the points of a driver cannot be brought back. @param {boolean} asked */
  askDelete(asked) {
    $('editorButtons').hidden = asked;
    $('deleteConfirm').hidden = !asked;
    if (asked) $('deleteQuestion').textContent = t('career.deleteQuestion', { name: this.nameOfCurrent() });
    if (asked) $('keepDriver').focus();
  }

  nameOfCurrent() {
    const career = this.read();
    return driverOf(career, career.current)?.name ?? '';
  }
}
