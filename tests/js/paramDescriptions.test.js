// @ts-check
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../src/i18n/i18n.js';
import { entryAt } from '../../src/settings/overrides.js';
import { settingPaths } from '../../src/settings/settings.js';
import game from '../../src/settings/game.json';

/** The descriptions of the settings page in one language (src/i18n/params.<lang>.json). @param {string} lang */
async function descriptions(lang) {
  return /** @type {Record<string, unknown>} */ (
    (await import(`../../src/i18n/params.${lang}.json`)).default
  );
}

describe('parameter descriptions', () => {
  it.each(LANGUAGES)('params.%s.json describes every documented parameter of game.json', async (lang) => {
    const translated = await descriptions(lang);
    const missing = settingPaths(game).filter((path) => {
      const text = translated[path];
      return entryAt(game, path)?.doc && !(typeof text === 'string' && text.trim() !== '');
    });
    expect(missing).toEqual([]);
  });

  it.each(LANGUAGES)('params.%s.json describes only parameters of game.json', async (lang) => {
    const unknown = Object.keys(await descriptions(lang)).filter((path) => entryAt(game, path) === null);
    expect(unknown).toEqual([]);
  });
});
