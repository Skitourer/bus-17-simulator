// @ts-check
import { describe, expect, it } from 'vitest';
import {
  clampPitch,
  clearDistance,
  eyeLevelView,
  lookMove,
  pitchRange,
  restPitch,
  thirdPersonView,
} from '../../src/hd2d/walkView.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.walk.camera;

describe('lookMove (#205)', () => {
  it('turns the walker to the right when the mouse moves right (a clockwise, negative turn)', () => {
    expect(lookMove(100, 0, 0, 0.01, P).turn).toBeCloseTo(-1);
    expect(lookMove(-100, 0, 0, 0.01, P).turn).toBeCloseTo(1);
  });

  it('raises the camera when the mouse moves down, within the pitch range', () => {
    expect(lookMove(0, 10, 0.2, 0.01, P).pitch).toBeCloseTo(0.3);
    expect(lookMove(0, 1e4, 0.2, 0.01, P).pitch).toBe(P.maxPitch);
    expect(lookMove(0, -1e4, 0.2, 0.01, P).pitch).toBe(P.minPitch);
  });

  it('keeps a pitch already in range', () => {
    expect(clampPitch(0.1, P)).toBe(0.1);
  });
});

describe('thirdPersonView (#205)', () => {
  it('stands behind the walker along its heading, above the horizon', () => {
    const { target, eye } = thirdPersonView({ x: 10, y: 20, z: 5 }, Math.PI / 2, 0.3, 4, P);
    expect(target).toEqual({ x: 10, y: 20, z: 5 + P.height });
    // heading north: the camera is south of the walker
    expect(eye.x).toBeCloseTo(10);
    expect(eye.y).toBeCloseTo(20 - Math.cos(0.3) * 4);
    expect(eye.z).toBeCloseTo(target.z + Math.sin(0.3) * 4);
  });
});

describe('clearDistance (#205)', () => {
  const target = { x: 0, y: 0, z: 1.5 };

  it('keeps the whole distance with nothing behind the walker', () => {
    expect(clearDistance(() => false, target, 0, 0, 4, P)).toBe(4);
  });

  it('comes in front of a wall behind the walker', () => {
    // heading east: a wall 2 m to the west
    const d = clearDistance((x) => x < -2, target, 0, 0, 4, P);
    expect(d).toBeLessThan(2);
    expect(d).toBeGreaterThan(2 - P.wallMargin - P.rayStep - 1e-9);
  });

  it('never comes nearer than its shortest distance', () => {
    expect(clearDistance(() => true, target, 0, 0, 4, P)).toBe(P.minDistance);
  });
});

describe('eyeLevelView (#205)', () => {
  it('looks from the eyes of the walker along its heading', () => {
    const { eye, target } = eyeLevelView({ x: 10, y: 20, z: 5 }, Math.PI / 2, 0, 1.6);
    expect(eye).toEqual({ x: 10, y: 20, z: 6.6 });
    expect(target.x).toBeCloseTo(10);
    expect(target.y).toBeCloseTo(21);
    expect(target.z).toBeCloseTo(6.6);
  });

  it('looks down when the pitch grows, as the mouse moves down', () => {
    const { eye, target } = eyeLevelView({ x: 0, y: 0, z: 0 }, 0, 0.5, 1.6);
    expect(target.z).toBeLessThan(eye.z);
    expect(target.x - eye.x).toBeCloseTo(Math.cos(0.5));
  });

  it('has its own pitch range and rest pitch: level at eye height, above the walker behind it', () => {
    expect(pitchRange(true, P)).toEqual({ minPitch: P.eyeMinPitch, maxPitch: P.eyeMaxPitch });
    expect(pitchRange(false, P)).toEqual({ minPitch: P.minPitch, maxPitch: P.maxPitch });
    expect(restPitch(true, P)).toBe(0);
    expect(restPitch(false, P)).toBe(P.pitch);
    // looking up at the buildings, beyond what the camera behind the walker allows
    expect(lookMove(0, -1e4, 0, 0.01, pitchRange(true, P)).pitch).toBe(P.eyeMinPitch);
  });
});
