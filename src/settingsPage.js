// @ts-check
/**
 * Settings page (#238): every parameter of src/settings/game.json, grouped as in the file, with its doc
 * (in the player's language from src/i18n/params.<lang>.json, else the file's English), unit and bounds. Changed values are kept in the browser (overrides.js) and apply to the next game; each
 * one, each group and all of them can be reset to the file. The page reads the file alone, never the game,
 * so it still opens when a change keeps the game from starting.
 */
import { LANGUAGES, initI18n, t } from './i18n/i18n.js';
import { loadPreferences } from './settings/preferences.js';
import { fetchSettingsFile } from './settings/settings.js';
import {
  entryAt,
  loadOverrides,
  parseOverrides,
  sameValue,
  saveOverrides,
  valueProblem,
  withoutPrefix,
} from './settings/overrides.js';

/** @typedef {import('./settings/overrides.js').Entry} Entry */
/** @typedef {import('./settings/overrides.js').Overrides} Overrides */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** The browser storage, or null where it is blocked (some private modes throw on access). */
function storage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** @type {Record<string, unknown>} */
let file = {};
/** @type {Record<string, string>} */
let descriptions = {};
/** @type {Overrides} */
let overrides = {};
/** @type {Map<string, {row: HTMLElement, input: HTMLInputElement, entry: Entry, text: string}>} */
const rows = new Map();
/** @type {Map<string, HTMLDetailsElement>} */
const groups = new Map();

/**
 * Create an element with a class and a text.
 * @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} [className] @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {number | string} value */
const shown = (value) => String(value);

/**
 * The row of one parameter: its name, input, unit, bounds, doc and reset button.
 * @param {string} path @param {string} key @param {Entry} entry
 */
function parameterRow(path, key, entry) {
  const row = el('div', 'param');
  const head = el('div', 'param-head');
  head.append(el('span', 'param-name', key), el('code', 'param-path', path));
  const input = el('input');
  input.id = `param-${path}`;
  if (typeof entry.value === 'string') input.type = 'color';
  else {
    input.type = 'number';
    input.min = String(entry.min);
    input.max = String(entry.max);
    input.step = entry.integer ? '1' : 'any';
  }
  input.addEventListener('change', () => changeValue(path, input));
  const reset = el('button', 'param-reset', t('allSettings.resetValue'));
  reset.title = t('allSettings.defaultValue', { value: shown(entry.value) });
  reset.addEventListener('click', () => setOverrides(withoutPrefix(overrides, path)));
  const unit = el('span', 'param-unit', entry.unit);
  const bounds =
    typeof entry.value === 'number'
      ? t(entry.integer ? 'allSettings.boundsInteger' : 'allSettings.bounds', {
          min: shown(/** @type {number} */ (entry.min)),
          max: shown(/** @type {number} */ (entry.max)),
        })
      : '';
  const field = el('div', 'param-field');
  field.append(input, unit, el('span', 'param-bounds', bounds), reset);
  const description = descriptions[path] || entry.doc;
  row.append(head, field, el('p', 'note param-doc', description));
  if (entry.source) row.append(el('p', 'note param-source', entry.source));
  row.append(el('p', 'note warn param-error'));
  // the English doc stays searchable: it is the wording of the code, the issues and the PRs
  const text = `${path} ${description} ${entry.doc} ${entry.source ?? ''}`.toLowerCase();
  rows.set(path, { row, input, entry, text });
  return row;
}

/**
 * A collapsible group of the file, with its parameters and subgroups.
 * @param {string} path @param {string} key @param {Record<string, unknown>} node
 */
function groupBlock(path, key, node) {
  const block = /** @type {HTMLDetailsElement} */ (el('details', 'group param-group'));
  const summary = el('summary');
  summary.append(el('span', 'group-name', key), el('span', 'group-count'));
  const reset = el('button', 'param-reset group-reset', t('allSettings.resetGroup'));
  reset.addEventListener('click', (event) => {
    event.preventDefault();
    setOverrides(withoutPrefix(overrides, path));
  });
  summary.append(reset);
  block.append(summary);
  for (const [child, value] of Object.entries(node)) {
    const at = `${path}.${child}`;
    const entry = entryAt(file, at);
    if (entry) block.append(parameterRow(at, child, entry));
    else block.append(groupBlock(at, child, /** @type {Record<string, unknown>} */ (value)));
  }
  groups.set(path, block);
  return block;
}

/**
 * A value typed in an input: kept when the file would accept it, refused otherwise.
 * @param {string} path @param {HTMLInputElement} input
 */
function changeValue(path, input) {
  const { entry, row } = /** @type {NonNullable<ReturnType<typeof rows.get>>} */ (rows.get(path));
  const value =
    typeof entry.value === 'string' ? input.value : input.value === '' ? NaN : Number(input.value);
  const problem = valueProblem(entry, value);
  const error = /** @type {HTMLElement} */ (row.querySelector('.param-error'));
  if (problem) {
    error.textContent = t(`allSettings.refused_${problem}`, {
      min: shown(entry.min ?? ''),
      max: shown(entry.max ?? ''),
    });
    row.classList.add('refused');
    return;
  }
  const next = withoutPrefix(overrides, path);
  if (!sameValue(entry, value)) next[path] = value;
  setOverrides(next);
}

/** @param {Overrides} next */
function setOverrides(next) {
  overrides = next;
  const saved = saveOverrides(storage(), overrides);
  $('message').textContent = saved ? '' : t('allSettings.notSaved');
  render();
}

/** Show the values, mark the changed ones and count them per group. */
function render() {
  for (const [path, { row, input, entry }] of rows) {
    const changed = Object.hasOwn(overrides, path);
    input.value = shown(changed ? overrides[path] : entry.value);
    row.classList.toggle('changed', changed);
    row.classList.remove('refused');
    /** @type {HTMLElement} */ (row.querySelector('.param-error')).textContent = '';
  }
  for (const [path, block] of groups) {
    const count = Object.keys(overrides).filter((p) => p.startsWith(path + '.')).length;
    /** @type {HTMLElement} */ (block.querySelector(':scope > summary .group-count')).textContent = count
      ? t('allSettings.changedCount', { count })
      : '';
    block.classList.toggle('changed', count > 0);
  }
  const count = Object.keys(overrides).length;
  $('summary').textContent = t('allSettings.summary', { total: rows.size, count });
  filter();
}

/** Show the parameters matching the search (and only the changed ones when asked), opening their groups. */
function filter() {
  const query = /** @type {HTMLInputElement} */ ($('search')).value.trim().toLowerCase();
  const onlyChanged = /** @type {HTMLInputElement} */ ($('onlyChanged')).checked;
  const searching = query !== '' || onlyChanged;
  for (const [path, { row, text }] of rows)
    row.hidden = (query !== '' && !text.includes(query)) || (onlyChanged && !Object.hasOwn(overrides, path));
  let any = false;
  // groups are listed after their subgroups: a group knows whether one of its subgroups shows
  for (const block of groups.values()) {
    const visible = [...block.children].some(
      (child) => child.tagName !== 'SUMMARY' && !(/** @type {HTMLElement} */ (child).hidden),
    );
    block.hidden = !visible;
    if (searching) block.open = visible;
    any ||= visible;
  }
  $('noMatch').hidden = any;
}

/** Download the changed values as a JSON file. */
function exportOverrides() {
  const blob = new Blob([JSON.stringify(overrides, null, 2) + '\n'], { type: 'application/json' });
  const link = el('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'bus17-settings.json';
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Replace the changed values by those of a JSON file, keeping only the ones the game file accepts. */
async function importOverrides() {
  const input = /** @type {HTMLInputElement} */ ($('importFile'));
  const chosen = input.files?.[0];
  input.value = '';
  if (!chosen) return;
  let raw;
  try {
    raw = JSON.parse(await chosen.text());
  } catch {
    $('message').textContent = t('allSettings.importBroken');
    return;
  }
  const { overrides: kept, refused } = parseOverrides(file, raw);
  setOverrides(kept);
  $('message').textContent = refused.length
    ? t('allSettings.importRefused', { count: Object.keys(kept).length, refused: refused.join(', ') })
    : t('allSettings.imported', { count: Object.keys(kept).length });
}

/**
 * The descriptions of the parameters in the page's language, by path; none (the English docs of the
 * file) when the language has no such file or it cannot be read.
 * @returns {Promise<Record<string, string>>}
 */
async function fetchDescriptions() {
  const lang = document.documentElement.lang;
  try {
    const res = await fetch(new URL(`./i18n/params.${lang}.json`, import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.warn(`settings page: params.${lang}.json: ${e instanceof Error ? e.message : e}`);
    return {};
  }
}

async function start() {
  const preferences = loadPreferences(storage(), LANGUAGES);
  await initI18n({ language: preferences.language });
  document.title = t('allSettings.pageTitle');
  /** @type {HTMLInputElement} */ ($('search')).placeholder = t('allSettings.search');
  try {
    [file, descriptions] = await Promise.all([fetchSettingsFile(), fetchDescriptions()]);
  } catch (e) {
    $('message').textContent = t('allSettings.loadError', { error: String(e) });
    return;
  }
  const loaded = loadOverrides(storage(), file);
  overrides = loaded.overrides;
  // values the file no longer accepts (an older game, a hand edit) are dropped from the storage
  if (loaded.refused.length) {
    saveOverrides(storage(), overrides);
    $('message').textContent = t('allSettings.dropped', { refused: loaded.refused.join(', ') });
  }
  $('groups').replaceChildren(
    ...Object.entries(file).map(([key, node]) =>
      groupBlock(key, key, /** @type {Record<string, unknown>} */ (node)),
    ),
  );
  $('search').addEventListener('input', filter);
  $('onlyChanged').addEventListener('change', filter);
  $('exportBtn').addEventListener('click', exportOverrides);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', () => void importOverrides());
  $('resetAllBtn').addEventListener('click', () => {
    if (confirm(t('allSettings.confirmResetAll'))) setOverrides({});
  });
  render();
}

start().catch((e) => {
  // the language file itself failed: nothing to translate with
  document.body.textContent = String(e);
});
