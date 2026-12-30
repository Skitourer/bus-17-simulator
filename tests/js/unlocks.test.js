// @ts-check
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RANKS } from '../../src/common/career.js';
import { openedLines, rankOfBus, rankOfLine, reaches } from '../../src/common/unlocks.js';

const lines = readdirSync('data/grenoble/lines').map((file) => ({ id: file.replace('.json', '') }));

describe('what the ranks open (ADR 0026)', () => {
  it('starts with line 17 and the standard bus', () => {
    expect(lines.filter((line) => rankOfLine(line.id) === 'apprentice')).toEqual([{ id: '17' }]);
    expect(rankOfBus('std')).toBe('apprentice');
    expect(rankOfBus('art')).toBe('qualified');
  });

  it('opens the lines by family', () => {
    expect(['18', 'C1', 'A', 'NAV7', 'NAVD', '40', 'N62'].map(rankOfLine)).toEqual([
      'trainee',
      'qualified',
      'experienced',
      'experienced',
      'experienced',
      'expert',
      'expert',
    ]);
  });

  it('opens something at each promotion, and every line at the last rank', () => {
    const opened = RANKS.slice(1).map((rank, k) => openedLines(lines, RANKS[k], rank));
    for (const some of opened) expect(some.length).toBeGreaterThan(0);
    expect(opened.flat().length).toBe(lines.length - 1);
    // two ranks at once
    expect(openedLines(lines, 'apprentice', 'qualified')).toHaveLength(opened[0].length + opened[1].length);
    expect(openedLines(lines, 'expert', 'expert')).toEqual([]);
  });

  it('compares the ranks', () => {
    expect(reaches('trainee', 'trainee')).toBe(true);
    expect(reaches('trainee', 'qualified')).toBe(false);
    expect(reaches('expert', 'apprentice')).toBe(true);
  });
});
