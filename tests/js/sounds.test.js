// @ts-check
import { describe, expect, it } from 'vitest';
import {
  announceDue,
  announcesDirection,
  doorChimeNotes,
  viewPan,
  doorSound,
  engineTone,
  masterGain,
  menuMusicGain,
  musicResumeTime,
  reverseAlarm,
  stopBell,
  tramTone,
} from '../../src/hd2d/sounds.js';
import { SETTINGS } from './fixtures.js';

const A = SETTINGS.audio;

describe('engineTone', () => {
  it('idles at the recorded rate, and turns faster with the speed up to its top', () => {
    expect(engineTone(0, 0, A)).toEqual({ rate: 1, gain: A.engineIdleGain, cutoff: A.engineCutoffHz });
    expect(engineTone(A.engineTopSpeed, 0, A).rate).toBeCloseTo(A.engineTopRate);
    expect(engineTone(2 * A.engineTopSpeed, 0, A).rate).toBeCloseTo(A.engineTopRate);
    expect(engineTone(-A.engineTopSpeed / 2, 0, A).rate).toBeGreaterThan(1);
  });

  it('is louder, faster and brighter under throttle', () => {
    const pushed = engineTone(5, 1, A);
    expect(pushed.gain).toBeCloseTo(A.engineLoadGain);
    expect(pushed.cutoff).toBeCloseTo(2 * A.engineCutoffHz);
    expect(pushed.rate - engineTone(5, 0, A).rate).toBeCloseTo(A.engineLoadRate);
    expect(engineTone(5, 0, A).gain).toBeLessThan(pushed.gain);
  });
});

describe('masterGain', () => {
  it('follows the volume chosen in the settings', () => {
    expect(masterGain('off', A)).toBe(0);
    expect(masterGain('low', A)).toBe(A.volumeLow);
    expect(masterGain('medium', A)).toBe(A.volumeMedium);
    expect(masterGain('high', A)).toBe(A.volumeHigh);
  });
});

describe('menuMusicGain', () => {
  it('is silent when the sound is off, and quieter than the game sounds otherwise', () => {
    expect(menuMusicGain('off', A)).toBe(0);
    expect(menuMusicGain('high', A)).toBeCloseTo(A.volumeHigh * A.menuMusicGain);
    expect(menuMusicGain('medium', A)).toBeLessThan(masterGain('medium', A));
  });
});

describe('musicResumeTime', () => {
  it('goes on where the previous page left the music', () => {
    expect(musicResumeTime('42.5')).toBe(42.5);
  });

  it('starts from the beginning without a valid stored position', () => {
    expect(musicResumeTime(null)).toBe(0);
    expect(musicResumeTime('')).toBe(0);
    expect(musicResumeTime('abc')).toBe(0);
    expect(musicResumeTime('-3')).toBe(0);
    expect(musicResumeTime('Infinity')).toBe(0);
  });
});

describe('door and bell events', () => {
  it('hisses when the doors start to open and beeps when they start to close', () => {
    expect(doorSound('closed', 'opening')).toBe('open');
    expect(doorSound('open', 'closing')).toBe('close');
    expect(doorSound('opening', 'open')).toBeNull();
    expect(doorSound('open', 'open')).toBeNull();
  });

  it('rings when someone asks for the next stop', () => {
    expect(stopBell(0, 1)).toBe(true);
    expect(stopBell(1, 2)).toBe(false);
    expect(stopBell(2, 0)).toBe(false);
  });
});

describe('tramTone', () => {
  const p = SETTINGS.audio;

  it('is silent at a standstill without traction', () => {
    const tone = tramTone(0, 0, false, p);
    expect(tone.whineGain).toBe(0);
    expect(tone.rollGain).toBe(0);
    expect(tone.squealGain).toBe(0);
  });

  it('whines higher and rolls louder with the speed', () => {
    const slow = tramTone(3, 1, false, p),
      fast = tramTone(15, 1, false, p);
    expect(fast.whineHz).toBeGreaterThan(slow.whineHz);
    expect(fast.rollGain).toBeGreaterThan(slow.rollGain);
    expect(tramTone(p.tramTopSpeed * 2, 1, false, p).whineHz).toBe(p.tramWhineHighHz);
  });

  it('squeals only when braking slowly', () => {
    expect(tramTone(2, 0, true, p).squealGain).toBeGreaterThan(0);
    expect(tramTone(2, 0, false, p).squealGain).toBe(0);
    expect(tramTone(p.tramSquealSpeed + 1, 0, true, p).squealGain).toBe(0);
  });
});

describe('reverseAlarm', () => {
  const A = SETTINGS.audio;

  it('beeps at once when the bus starts reversing, then once a period', () => {
    let state = reverseAlarm(0, 0.1, -1, A);
    expect(state.beep).toBe(true);
    let beeps = 1;
    // 10 s backwards: one beep a period
    for (let k = 0; k < 100; k++) {
      state = reverseAlarm(state.timer, 0.1, -1, A);
      if (state.beep) beeps++;
    }
    expect(beeps).toBeGreaterThanOrEqual(Math.floor(10 / (A.reverseBeepPeriod + 0.1)));
    expect(beeps).toBeLessThanOrEqual(Math.ceil(10 / A.reverseBeepPeriod) + 1);
  });

  it('stays quiet forwards and at a standstill, and starts again from the first beep', () => {
    expect(reverseAlarm(0.5, 0.1, 5, A)).toEqual({ timer: 0, beep: false });
    expect(reverseAlarm(0.5, 0.1, 0, A)).toEqual({ timer: 0, beep: false });
    expect(reverseAlarm(0, 0.1, -1, A).beep).toBe(true);
  });
});

describe('viewPan (#51)', () => {
  it('pans each view of a side-by-side screen towards its side', () => {
    expect(viewPan({ x: 0, w: 500 }, 1000, 0.7)).toBeCloseTo(-0.35);
    expect(viewPan({ x: 500, w: 500 }, 1000, 0.7)).toBeCloseTo(0.35);
  });

  it('keeps views across the whole width in the middle', () => {
    expect(viewPan({ x: 0, w: 1000 }, 1000, 0.7)).toBeCloseTo(0);
    expect(viewPan({ x: 0, w: 0 }, 0, 0.7)).toBe(0);
  });
});

describe('doorChimeNotes', () => {
  it('rings pairs of a high then a low note', () => {
    const notes = doorChimeNotes(A);
    expect(notes.length).toBe(2 * A.doorChimePairs);
    notes.forEach((note, k) => {
      expect(note.partials[0].frequency).toBe(k % 2 ? A.doorChimeLowHz : A.doorChimeHighHz);
      const pair = Math.floor(k / 2);
      expect(note.at).toBeCloseTo(pair * A.doorChimePairSpacing + (k % 2) * A.doorChimeNoteSpacing);
    });
    expect(A.doorChimeHighHz).toBeGreaterThan(A.doorChimeLowHz);
  });

  it('gives each note its second and third harmonics, softer than the fundamental', () => {
    const [first] = doorChimeNotes(A);
    expect(first.partials.map((partial) => partial.frequency)).toEqual(
      [1, 2, 3].map((n) => n * A.doorChimeHighHz),
    );
    expect(first.partials.map((partial) => partial.gain)).toEqual([
      A.doorChimeGain,
      A.doorChimeGain * A.doorChimeOvertone2,
      A.doorChimeGain * A.doorChimeOvertone3,
    ]);
  });

  it('leaves out a harmonic turned off', () => {
    const [first] = doorChimeNotes({ ...A, doorChimeOvertone2: 0, doorChimeOvertone3: 0 });
    expect(first.partials.length).toBe(1);
  });
});

describe('announceDue', () => {
  const leg = { index: 3, announced: 2, from: 100, to: 500, share: 0.5 };

  it('announces the next stop halfway between the two stops, not on leaving the last one', () => {
    expect(announceDue({ ...leg, front: 120 })).toBe(false);
    expect(announceDue({ ...leg, front: 299 })).toBe(false);
    expect(announceDue({ ...leg, front: 300 })).toBe(true);
  });

  it('announces a stop only once', () => {
    expect(announceDue({ ...leg, announced: 3, front: 400 })).toBe(false);
  });

  it('announces at once a stop whose halfway point is already behind', () => {
    expect(announceDue({ ...leg, front: 480 })).toBe(true);
  });

  it('says nothing before the first stop: there is no leg yet', () => {
    expect(announceDue({ ...leg, index: 0, announced: -1, from: null, front: 50 })).toBe(false);
  });
});

describe('announcesDirection', () => {
  it('announces the direction on leaving the first stop, then every 3 stops (#233)', () => {
    // next = 1: the first stop (index 0) has just been left
    const said = Array.from({ length: 11 }, (_, next) => next).filter((next) => announcesDirection(next, 3));
    expect(said).toEqual([1, 4, 7, 10]);
  });

  it('says nothing before the first stop is left', () => {
    expect(announcesDirection(0, 3)).toBe(false);
  });

  it('announces it at every stop with a period of 1', () => {
    expect([1, 2, 3].every((next) => announcesDirection(next, 1))).toBe(true);
  });

  it('follows the period of the settings', () => {
    expect(SETTINGS.announcements.directionEvery).toBe(3);
  });
});
