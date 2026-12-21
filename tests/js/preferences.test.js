// @ts-check
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  STORAGE_KEY,
  applyPreferences,
  bindingsWith,
  keyConflict,
  REMAPPABLE,
  loadPreferences,
  parsePreferences,
  savePreferences,
} from '../../src/settings/preferences.js';
import { SETTINGS } from './fixtures.js';

describe('parsePreferences', () => {
  it('keeps valid choices and drops the rest', () => {
    const prefs = parsePreferences(
      {
        language: 'fr',
        quality: 'high',
        viewDistance: 'huge',
        difficulty: 'hard',
        traffic: 'jam',
        keys: { accelerate: 'KeyI', turbo: 'KeyT', doors: '<script>', brake: 5 },
      },
      ['fr'],
    );
    expect(prefs).toEqual({
      language: 'fr',
      quality: 'high',
      viewDistance: 'far',
      difficulty: 'hard',
      traffic: 'medium',
      pedestrians: 'medium',
      volume: 'medium',
      announcements: true,
      vehicleSounds: true,
      split: 'sideBySide',
      phone: 'auto',
      keys: { accelerate: 'KeyI' },
      pad: {},
      debug: false,
    });
  });

  it('keeps a valid split-screen layout (#51)', () => {
    expect(parsePreferences({ split: 'stacked' }, ['fr']).split).toBe('stacked');
    expect(parsePreferences({ split: 'diagonal' }, ['fr']).split).toBe('sideBySide');
  });

  it('keeps a valid volume and turns the announcements off only for a stored false', () => {
    expect(parsePreferences({ volume: 'off' }, ['fr']).volume).toBe('off');
    expect(parsePreferences({ volume: 'loud' }, ['fr']).volume).toBe('medium');
    expect(parsePreferences({ announcements: false }, ['fr']).announcements).toBe(false);
    expect(parsePreferences({ announcements: 'no' }, ['fr']).announcements).toBe(true);
    expect(parsePreferences({ vehicleSounds: false }, ['fr']).vehicleSounds).toBe(false);
    expect(parsePreferences({ vehicleSounds: 0 }, ['fr']).vehicleSounds).toBe(true);
  });

  it('turns the debug mode on only for a stored true', () => {
    expect(parsePreferences({ debug: true }, ['fr']).debug).toBe(true);
    expect(parsePreferences({ debug: 'yes' }, ['fr']).debug).toBe(false);
    expect(parsePreferences({ debug: 1 }, ['fr']).debug).toBe(false);
  });

  it('falls back to the defaults for anything but an object', () => {
    expect(parsePreferences(null, ['fr'])).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('high', ['fr'])).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ language: 'xx', keys: 3 }, ['fr'])).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps the valid gamepad buttons only (#51)', () => {
    const pad = { doors: 3, horn: 99, camera: 1.5, fly: 2, brake: '6' };
    expect(parsePreferences({ pad }, ['fr']).pad).toEqual({ doors: 3 });
  });
});

describe('loadPreferences and savePreferences', () => {
  it('round-trips through the storage', () => {
    /** @type {Map<string, string>} */
    const data = new Map();
    const storage = {
      getItem: (/** @type {string} */ k) => data.get(k) ?? null,
      setItem: (/** @type {string} */ k, /** @type {string} */ v) => void data.set(k, v),
    };
    const prefs = { ...DEFAULT_PREFERENCES, quality: /** @type {const} */ ('low'), debug: true };
    expect(savePreferences(storage, prefs)).toBe(true);
    expect(data.has(STORAGE_KEY)).toBe(true);
    expect(loadPreferences(storage, ['fr'])).toEqual(prefs);
  });

  it('survives a missing, broken or refusing storage', () => {
    expect(loadPreferences(null, ['fr'])).toEqual(DEFAULT_PREFERENCES);
    expect(loadPreferences({ getItem: () => '{broken' }, ['fr'])).toEqual(DEFAULT_PREFERENCES);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadPreferences(blocked, ['fr'])).toEqual(DEFAULT_PREFERENCES);
    expect(savePreferences(null, DEFAULT_PREFERENCES)).toBe(false);
    const full = {
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(savePreferences(full, DEFAULT_PREFERENCES)).toBe(false);
  });
});

describe('bindingsWith and keyConflict', () => {
  it('replaces the main key of an action and keeps the arrows', () => {
    const bindings = bindingsWith({ accelerate: 'KeyI', brake: 'ArrowDown' });
    expect(bindings.accelerate).toEqual(['KeyI', 'ArrowUp']);
    expect(bindings.brake).toEqual(['ArrowDown']);
    expect(bindings.doors).toEqual(['Space']);
  });

  it('finds the action already using a key, Escape included', () => {
    const bindings = bindingsWith({});
    expect(keyConflict(bindings, 'accelerate', 'Space')).toBe('doors');
    expect(keyConflict(bindings, 'accelerate', 'Escape')).toBe('menu');
    expect(keyConflict(bindings, 'accelerate', 'F9')).toBe('debug');
    expect(keyConflict(bindings, 'accelerate', 'KeyW')).toBeNull();
    expect(keyConflict(bindings, 'accelerate', 'KeyF')).toBeNull(); // debug keys are not checked
  });

  it('remaps the stop request of the passenger like the other actions (#205)', () => {
    expect(REMAPPABLE).toContain('stopRequest');
    const bindings = bindingsWith({ stopRequest: 'KeyJ' });
    expect(bindings.stopRequest).toEqual(['KeyJ']);
    expect(keyConflict(bindings, 'doors', 'KeyJ')).toBe('stopRequest');
    expect(parsePreferences({ keys: { stopRequest: 'KeyJ' } }, []).keys).toEqual({ stopRequest: 'KeyJ' });
  });
});

describe('applyPreferences', () => {
  it('keeps game.json for the middle choices', () => {
    const out = applyPreferences(SETTINGS, DEFAULT_PREFERENCES);
    expect(out.render).toEqual(SETTINGS.render);
    expect(out.gameplay).toEqual(SETTINGS.gameplay);
  });

  it('applies the presets of the other choices without touching the input', () => {
    const low = applyPreferences(SETTINGS, {
      ...DEFAULT_PREFERENCES,
      quality: 'low',
      viewDistance: 'near',
      difficulty: 'easy',
    });
    expect(low.render.internalLines).toBe(SETTINGS.presets.quality.low.internalLines);
    expect(low.render.fogFar).toBe(SETTINGS.presets.viewDistance.near.fogFar);
    expect(low.gameplay.stopDistance).toBe(SETTINGS.presets.difficulty.easy.stopDistance);
    expect(low.render.fogNear).toBe(SETTINGS.render.fogNear);
    const high = applyPreferences(SETTINGS, {
      ...DEFAULT_PREFERENCES,
      quality: 'high',
      viewDistance: 'medium',
      difficulty: 'hard',
    });
    expect(high.render.shadowMapSize).toBe(SETTINGS.presets.quality.high.shadowMapSize);
    expect(high.render.viewDistance).toBe(SETTINGS.presets.viewDistance.medium.viewDistance);
    expect(high.gameplay.onTimeTolerance).toBe(SETTINGS.presets.difficulty.hard.onTimeTolerance);
    expect(SETTINGS.render.internalLines).not.toBe(low.render.internalLines);
    for (const traffic of /** @type {const} */ (['none', 'low', 'high']))
      expect(applyPreferences(SETTINGS, { ...DEFAULT_PREFERENCES, traffic }).traffic.vehicles).toBe(
        SETTINGS.presets.traffic[traffic].vehicles,
      );
    expect(applyPreferences(SETTINGS, DEFAULT_PREFERENCES).traffic).toEqual(SETTINGS.traffic);
    for (const pedestrians of /** @type {const} */ (['none', 'low', 'high']))
      expect(applyPreferences(SETTINGS, { ...DEFAULT_PREFERENCES, pedestrians }).pedestrians.count).toBe(
        SETTINGS.presets.pedestrians[pedestrians].count,
      );
  });

  it('applies the phone preset on a touch-only device, or when chosen, as caps', () => {
    const { mobile } = SETTINGS.presets;
    const auto = applyPreferences(SETTINGS, DEFAULT_PREFERENCES, true);
    expect(auto.render.internalLines).toBe(mobile.render.internalLines);
    expect(auto.tiles.loadRadius).toBe(mobile.tiles.loadRadius);
    expect(auto.traffic.vehicles).toBe(mobile.traffic.vehicles);
    expect(auto.pedestrians.count).toBe(mobile.pedestrians.count);
    expect(auto.render.fogNear).toBe(SETTINGS.render.fogNear);
    expect(applyPreferences(SETTINGS, DEFAULT_PREFERENCES).tiles).toEqual(SETTINGS.tiles);
    expect(applyPreferences(SETTINGS, { ...DEFAULT_PREFERENCES, phone: 'off' }, true).render).toEqual(
      SETTINGS.render,
    );
    const forced = applyPreferences(SETTINGS, { ...DEFAULT_PREFERENCES, phone: 'on', traffic: 'none' });
    expect(forced.render.shadowMapSize).toBe(mobile.render.shadowMapSize);
    // a lighter choice of the player stays lighter
    expect(forced.traffic.vehicles).toBe(0);
  });

  it('keeps every phone cap within its game.json range and below the default', () => {
    const { mobile } = SETTINGS.presets;
    for (const [group, caps] of Object.entries(mobile))
      for (const [key, cap] of Object.entries(caps))
        expect(cap, `${group}.${key}`).toBeLessThanOrEqual(
          /** @type {Record<string, Record<string, number>>} */ (/** @type {unknown} */ (SETTINGS))[group][
            key
          ],
        );
    expect(mobile.tiles.unloadRadius).toBeGreaterThan(mobile.tiles.loadRadius);
    expect(mobile.tiles.streamUnloadRadius).toBeGreaterThan(mobile.tiles.streamRadius);
  });

  it('reads the phone choice, falling back to auto', () => {
    expect(parsePreferences({ phone: 'on' }, ['fr']).phone).toBe('on');
    expect(parsePreferences({ phone: 'maybe' }, ['fr']).phone).toBe('auto');
  });

  it('orders the presets around the game.json values', () => {
    const { presets, render, gameplay } = SETTINGS;
    expect(presets.quality.low.internalLines).toBeLessThan(render.internalLines);
    expect(presets.quality.high.internalLines).toBeGreaterThan(render.internalLines);
    expect(presets.viewDistance.near.fogFar).toBeLessThan(presets.viewDistance.medium.fogFar);
    expect(presets.viewDistance.medium.fogFar).toBeLessThan(render.fogFar);
    expect(presets.viewDistance.near.fogFar).toBeLessThan(presets.viewDistance.near.viewDistance);
    expect(presets.difficulty.easy.stopDistance).toBeGreaterThan(gameplay.stopDistance);
    expect(presets.difficulty.hard.stopDistance).toBeLessThan(gameplay.stopDistance);
    expect(presets.traffic.none.vehicles).toBe(0);
    expect(presets.traffic.low.vehicles).toBeLessThan(SETTINGS.traffic.vehicles);
    expect(presets.traffic.high.vehicles).toBeGreaterThan(SETTINGS.traffic.vehicles);
  });
});
