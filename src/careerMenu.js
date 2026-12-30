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
  driverOf,
  readCareer,
  removeDriver,
  saveCareer,
  standing,
} from './common/career.js';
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
  /** @param {Storage | null} storage */
  constructor(storage) {
    this.storage = storage;
    /** @type {CareerSettings | null} thresholds of the ranks, once the settings are read */
    this.settings = null;
    /** the career when the browser refuses to keep it: it lasts as long as the page @type {Career | null} */
    this.unsaved = null;
    this.editor = /** @type {HTMLDialogElement} */ ($('driverEditor'));
    this.nameInput = /** @type {HTMLInputElement} */ ($('driverName'));
    this.colour = '';
    $('editDriver').onclick = () => this.openEditor();
    $('closeEditor').onclick = () => this.editor.close();
    $('driverForm').addEventListener('submit', () => this.keepEditor());
    $('deleteDriver').onclick = () => this.askDelete(true);
    $('keepDriver').onclick = () => this.askDelete(false);
    $('confirmDelete').onclick = () => {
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

  /** @param {(career: Career) => Career} update */
  change(update) {
    const career = update(this.read());
    this.unsaved = saveCareer(this.storage, career) ? null : career;
    this.render();
  }

  create() {
    this.change((career) =>
      addDriver(career, Date.now().toString(36), (n) => t('career.defaultName', { n })),
    );
  }

  /** Draw the cards; the first driver is created at once, so that a new player can start without a choice. */
  render() {
    if (!this.settings) return;
    const { settings } = this;
    let career = this.read();
    if (!career.drivers.length) return this.create();
    $('driverCards').replaceChildren(
      ...career.drivers.map((driver) => this.card(driver, driver.id === career.current, settings)),
    );
    if (career.drivers.length < settings.maxDrivers) {
      const add = element('button', 'driver-card new', t('career.newDriver'));
      add.onclick = () => this.create();
      $('driverCards').append(add);
    }
    const current = /** @type {Driver} */ (driverOf(career, career.current));
    $('editDriver').textContent = t('career.edit', { name: current.name });
    $('careerNote').textContent = t(this.unsaved ? 'career.notSaved' : 'career.note');
  }

  /** @param {Driver} driver @param {boolean} on @param {CareerSettings} settings */
  card(driver, on, settings) {
    const { rank, next, missing, share } = standing(driver.points, settings);
    const card = element('button', 'driver-card' + (on ? ' on' : ''));
    card.setAttribute('aria-pressed', String(on));
    const face = element('span', 'driver-face', [...driver.name][0].toUpperCase());
    face.style.background = driver.colour;
    face.setAttribute('aria-hidden', 'true');
    const bar = element('span', 'rank-bar');
    const done = element('span', '');
    done.style.width = `${share * 100}%`;
    bar.append(done);
    const text = element('span', 'driver-text');
    text.append(
      element('b', '', driver.name),
      element('span', 'driver-rank', t('career.rank_' + rank)),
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
    this.renderColours();
    this.askDelete(false);
    this.editor.showModal();
  }

  renderColours() {
    $('driverColours').replaceChildren(
      ...DRIVER_COLOURS.map((colour, k) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'swatch' + (colour === this.colour ? ' on' : '');
        button.style.background = colour;
        button.setAttribute('aria-label', t('career.colour', { n: k + 1 }));
        button.setAttribute('aria-pressed', String(colour === this.colour));
        button.onclick = () => {
          this.colour = colour;
          this.renderColours();
          /** @type {HTMLElement} */ ($('driverColours').children[k]).focus();
        };
        return button;
      }),
    );
  }

  /** Keep the name and the colour; the form closes the box by itself (`method="dialog"`). */
  keepEditor() {
    const change = { name: this.nameInput.value, colour: this.colour };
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
