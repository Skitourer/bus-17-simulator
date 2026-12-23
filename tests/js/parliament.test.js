// @ts-check
import { describe, expect, it } from 'vitest';
import { sectionParts } from '../../src/hd2d/parliament.js';
import { SETTINGS } from './fixtures.js';

describe('sectionParts', () => {
  it('reads the stone and the bays of a section in its kind', () => {
    expect(sectionParts('white')).toEqual({ stone: 'white', bay: 'windows', extension: false });
    expect(sectionParts('greyDoor')).toEqual({ stone: 'grey', bay: 'door', extension: false });
    expect(sectionParts('extensionPlain')).toEqual({ stone: 'white', bay: 'plain', extension: true });
  });
});

describe('the settings of the Palais du Parlement', () => {
  const r = SETTINGS.mansions.parliament;
  // its eaves, and the walls of the apse of its chapel (tools/landmarks.py)
  const EAVE = 12.5,
    APSE = 13.4;
  it('stack the ground floor and the main floor of the old parts under the cornice', () => {
    const string = r.stringTop - r.stringHeight;
    expect(r.lowerSill + r.lowerHeight).toBeLessThan(string);
    expect(r.doorHeight).toBeLessThan(string);
    expect(r.stringTop).toBeLessThan(r.mainSill);
    expect(r.mainSill + r.mainHeight * 0.8 + r.armsRadius).toBeLessThan(EAVE - r.corniceHeight);
    // the panel over the window keeps some height
    expect(r.mainSill + r.mainHeight + 3 * r.frame).toBeLessThan(EAVE - r.corniceHeight - 2 * r.frame);
  });
  it('stack the two rows of windows of the extension, the upper ones under their pediment', () => {
    expect(r.lowerSill + r.extensionLowerHeight).toBeLessThan(r.stringTop - r.stringHeight);
    expect(r.stringTop).toBeLessThan(r.extensionSill);
    const pediment = (r.extensionWidth / 2 + 2 * r.frame) / 2;
    expect(r.extensionSill + r.extensionHeight + 2 * r.frame + pediment).toBeLessThan(EAVE - r.corniceHeight);
  });
  it('stack the corbel, the pointed windows and the low windows of the apse', () => {
    expect(r.corbelHeight).toBeLessThan(r.apseSill);
    expect(r.apseSill + r.apseWindowHeight).toBeLessThan(APSE - r.corniceHeight - r.apseUpperHeight);
  });
});
