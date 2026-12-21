// @ts-check
import { describe, expect, it } from 'vitest';
import {
  Kind,
  VoicePicker,
  closingSpeed,
  distanceGain,
  dopplerFactor,
  newTone,
  sidePan,
  vehicleDetune,
  vehicleTone,
} from '../../src/hd2d/passingSounds.js';
import { SETTINGS } from './fixtures.js';

const V = SETTINGS.vehicleSounds;

describe('closingSpeed', () => {
  it('is positive for a vehicle coming head-on, the sum of both speeds', () => {
    // the vehicle 50 m east drives west at 10 m/s, the listener east at 5 m/s
    expect(closingSpeed(50, 0, -10, 0, 5, 0)).toBeCloseTo(15);
  });

  it('is negative once it has passed, and 0 for a vehicle followed at the same speed', () => {
    expect(closingSpeed(-50, 0, -10, 0, 5, 0)).toBeCloseTo(-15);
    expect(closingSpeed(30, 0, 12, 0, 12, 0)).toBeCloseTo(0);
  });

  it('only counts the speed along the line between them', () => {
    // a car crossing in front, 20 m ahead, drives across the line of sight
    expect(closingSpeed(20, 0, 0, 14, 0, 0)).toBeCloseTo(0);
    expect(closingSpeed(0, 0, 10, 0, 0, 0)).toBe(0);
  });
});

describe('dopplerFactor', () => {
  it('follows f · c / (c − v): higher when drawing nearer, lower when parting', () => {
    expect(dopplerFactor(15, V)).toBeCloseTo(343 / 328);
    expect(dopplerFactor(-15, V)).toBeCloseTo(343 / 358);
    expect(dopplerFactor(0, V)).toBe(1);
  });

  it('caps the closing speed and can be turned off', () => {
    expect(dopplerFactor(1e6, V)).toBeCloseTo(V.soundSpeed / (V.soundSpeed - V.maxClosingSpeed));
    expect(dopplerFactor(15, { ...V, doppler: 0 })).toBe(1);
  });
});

describe('distanceGain', () => {
  it('is full within the reference distance and falls with the distance', () => {
    expect(distanceGain(0, V)).toBeCloseTo(1 - (0 / V.radius) ** 2);
    const gains = [V.referenceDistance, 20, 40, 80, V.radius - 1].map((d) => distanceGain(d, V));
    for (let k = 1; k < gains.length; k++) expect(gains[k]).toBeLessThan(gains[k - 1]);
  });

  it('roughly halves when the distance doubles, and is 0 at the hearing radius', () => {
    const ratio = distanceGain(40, V) / distanceGain(20, V);
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.5);
    expect(distanceGain(V.radius, V)).toBe(0);
    expect(distanceGain(V.radius * 2, V)).toBe(0);
  });
});

describe('sidePan', () => {
  it('puts a vehicle on the left of the heading in the left ear', () => {
    // heading north (π/2): west is on the left
    expect(sidePan(-10, 0, Math.PI / 2, V)).toBeCloseTo(-V.pan);
    expect(sidePan(10, 0, Math.PI / 2, V)).toBeCloseTo(V.pan);
    expect(sidePan(0, 10, Math.PI / 2, V)).toBeCloseTo(0);
    expect(sidePan(0, 0, 0, V)).toBe(0);
  });
});

describe('vehicleDetune', () => {
  it('gives each vehicle its own pitch, the same at every frame, within the spread', () => {
    const ratios = [1, 2, 3, 4, 5, 6, 7, -3].map((key) => vehicleDetune(key, V));
    for (const ratio of ratios) expect(Math.abs(ratio - 1)).toBeLessThanOrEqual(V.detune + 1e-9);
    expect(new Set(ratios).size).toBeGreaterThan(3);
    expect(vehicleDetune(1003, V)).toBe(vehicleDetune(1003, V));
  });
});

describe('vehicleTone', () => {
  it('raises the pitch and the noise with the speed, up to the top speed', () => {
    const still = vehicleTone(Kind.CAR, 0, V, newTone());
    expect(still.toneHz).toBe(V.carLowHz);
    expect(still.noiseGain).toBe(0);
    expect(still.toneGain).toBeCloseTo(V.carToneGain * V.carIdleShare);
    const fast = vehicleTone(Kind.CAR, 100, V, newTone());
    expect(fast.toneHz).toBe(V.carHighHz);
    expect(fast.noiseGain).toBe(V.carNoiseGain);
    expect(fast.noiseHz).toBe(V.carNoiseHighHz);
    expect(fast.filterHz).toBeCloseTo(V.carHighHz * V.carFilterRatio);
  });

  it('gives each kind its own sound and fills the tone it is given', () => {
    const out = newTone();
    expect(vehicleTone(Kind.BUS, -7, V, out)).toBe(out);
    const bus = out.toneHz;
    expect(vehicleTone(Kind.TRAM, 7, V, out).toneHz).toBeGreaterThan(bus * 3);
    expect(bus).toBeGreaterThan(V.busLowHz);
  });
});

describe('VoicePicker', () => {
  /** @param {VoicePicker} picker @param {[number, number][]} cars key and x of each car */
  const frame = (picker, cars, now = 0) => {
    picker.begin(0, 0, 100);
    for (const [key, x] of cars) picker.offer(key, Kind.CAR, x, 0, 0, 0);
    picker.assign(now);
  };
  /** @param {VoicePicker} picker vehicle key of each voice */
  const keys = (picker) => [...picker.voiceKey].map((k) => (Number.isNaN(k) ? null : k));

  it('keeps the nearest vehicles within the radius, nearest first', () => {
    const picker = new VoicePicker(2, 0.25);
    frame(picker, [
      [1, 50],
      [2, 10],
      [3, 150],
      [4, 30],
    ]);
    expect(picker.size).toBe(2);
    expect([...picker.key]).toEqual([2, 4]);
    expect(keys(picker)).toEqual([2, 4]);
    expect([...picker.fresh]).toEqual([1, 1]);
  });

  it('keeps a vehicle on its voice while it is heard, even when another one gets nearer', () => {
    const picker = new VoicePicker(2, 0.25);
    frame(picker, [
      [1, 50],
      [2, 10],
    ]);
    frame(
      picker,
      [
        [1, 5],
        [2, 40],
      ],
      0.1,
    );
    expect(keys(picker)).toEqual([2, 1]);
    expect([...picker.fresh]).toEqual([0, 0]);
    expect(picker.key[picker.voiceOf[0]]).toBe(2);
  });

  it('lets a voice left by its vehicle fall silent before it takes another one', () => {
    const picker = new VoicePicker(1, 0.25);
    frame(picker, [[1, 20]], 0);
    frame(picker, [[2, 30]], 0.1);
    expect(keys(picker)).toEqual([null]);
    expect(picker.voiceOf[0]).toBe(-1);
    frame(picker, [[2, 30]], 0.2);
    expect(keys(picker)).toEqual([null]);
    frame(picker, [[2, 30]], 0.4);
    expect(keys(picker)).toEqual([2]);
    expect(picker.fresh[0]).toBe(1);
  });

  it('hears nothing when nothing is near', () => {
    const picker = new VoicePicker(3, 0.25);
    frame(picker, [[1, 120]]);
    expect(picker.size).toBe(0);
    expect([...picker.voiceOf]).toEqual([-1, -1, -1]);
  });
});
