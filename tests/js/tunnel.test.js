// @ts-check
import { describe, expect, it } from 'vitest';
import {
  cameraInTunnel,
  coveredSegments,
  daylightShare,
  headwallShown,
  mitredSides,
  roofHeights,
  tunnelShade,
  tunnelTriangles,
} from '../../src/hd2d/tunnel.js';
import { SETTINGS } from './fixtures.js';

const P = SETTINGS.tunnels;

/** A straight tunnel floor 8 m wide along x from 0 to 100 m, at 50 m. */
const floor = { halfWidth: 4, x: [0, 50, 100], y: [0, 0, 0], z: [50, 50, 50], box: [0, -4, 100, 4] };

/** Heights (Three.js y) of a flat triangle list. @param {number[]} flat */
const heights = (flat) => flat.filter((_, k) => k % 3 === 1);

describe('tunnelTriangles', () => {
  it('builds the floor, the walls and the vault around the road, and the lights under the vault', () => {
    const parts = tunnelTriangles(floor, P);
    expect(parts.floor).toHaveLength(2 * 18);
    expect(parts.skirt).toHaveLength(2 * 2 * 18);
    expect(Math.max(...heights(parts.vault))).toBeCloseTo(50 + P.clearance);
    expect(Math.min(...heights(parts.wall))).toBeCloseTo(50 + P.skirt);
    // the walls stand wallMargin beyond the carriageway (the Three.js z is -y)
    const across = parts.wall.filter((_, k) => k % 3 === 2).map(Math.abs);
    expect(Math.min(...across)).toBeCloseTo(4 + P.wallMargin);
    expect(parts.lamp).toHaveLength(Math.floor(100 / P.lampSpacing + 0.5) * 18);
    expect(Math.min(...heights(parts.lamp))).toBeGreaterThan(50 + P.haunch);
    expect(Math.min(...heights(parts.top))).toBeCloseTo(50 + P.clearance + P.slab);
  });
});

describe('tunnelTriangles over a floor partly in the open (#219)', () => {
  it('draws only the floor of the segments left uncovered', () => {
    const parts = tunnelTriangles(floor, P, [true, false]);
    expect(parts.floor).toHaveLength(2 * 18);
    expect(parts.skirt).toHaveLength(2 * 18);
    expect(parts.top).toHaveLength(18);
    // walls, vault and lights stay over the first 50 m
    const along = [...parts.wall, ...parts.vault, ...parts.lamp, ...parts.top].filter((_, k) => k % 3 === 0);
    expect(Math.max(...along)).toBeLessThanOrEqual(50);
    expect(parts.lamp).toHaveLength(Math.floor(50 / P.lampSpacing + 0.5) * 18);
  });
});

/** A straight floor at 50 m along x, one point every 5 m up to `length`. @param {number} length */
const line = (length) => {
  const x = Array.from({ length: length / 5 + 1 }, (_, k) => k * 5);
  return { halfWidth: 3, x, y: x.map(() => 0), z: x.map(() => 50), box: [0, -3, length, 3] };
};
const cover = 50 + P.clearance + 1;

describe('roofHeights', () => {
  const full = P.clearance + P.slab;

  it('keeps the slab under a tram track that runs close over the vault (#219)', () => {
    const track = 50 + P.clearance + 0.3;
    const roof = roofHeights(line(25), [50, track, 60, 60, 60, 50], P);
    // the mouths follow the point covered next to them, so the slab does not climb over the track
    expect(roof.map((h) => Math.round(h * 10) / 10)).toEqual([4.7, 4.7, full, full, full, full]);
    const top = tunnelTriangles(line(25), P, undefined, roof).top;
    expect(Math.min(...heights(top))).toBeCloseTo(track - P.roofGap);
    expect(Math.max(...heights(top))).toBeCloseTo(50 + full);
  });

  it('never goes under the vault, and stays whole with no cover', () => {
    expect(roofHeights(line(5), [50 + P.clearance, 50], P)).toEqual([P.clearance, P.clearance]);
    expect(roofHeights(line(5), [50, 50], P)).toEqual([full, full]);
  });
});

describe('coveredSegments', () => {
  it('keeps every segment of a tunnel under a hill, the ramp of the ground at its mouths included', () => {
    const ground = [50, 50.5, cover, cover, cover, cover, 51, 50];
    expect(coveredSegments(line(35), ground, P)).toEqual(Array(7).fill(true));
  });

  it('keeps no segment of a floor at grade', () => {
    expect(coveredSegments(line(20), [50, 50, 50.1, 50, 50], P)).toEqual(Array(4).fill(false));
  });

  it('drops a long stretch at grade between the cover and a mouth', () => {
    // under a road at the start, then 20 m at grade to the far mouth (Champ Roman, edge 7593)
    const ground = [50, cover, cover, 50.1, 50.1, 50.1, 50];
    expect(coveredSegments(line(30), ground, P)).toEqual([true, true, true, false, false, false]);
  });

  it('counts the ground within coverTolerance under the vault as a cover', () => {
    const low = 50 + P.clearance - P.coverTolerance / 2;
    expect(coveredSegments(line(30), [50, low, low, 50, 50, 50, 50], P)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('headwallShown', () => {
  const tunnel = { floor: line(30), covered: [true, true, true, false, false, false] };

  it('keeps the headwall of a mouth that opens on a covered stretch', () => {
    expect(headwallShown([tunnel], 0.3, 0.2)).toBe(true);
  });

  it('drops the headwall of a mouth whose floor runs in the open', () => {
    expect(headwallShown([tunnel], 30, 0)).toBe(false);
  });

  it('keeps a headwall away from every floor end', () => {
    expect(headwallShown([tunnel], 15, 0)).toBe(true);
  });
});

describe('cameraInTunnel', () => {
  // a tunnel from x = 0 to 100 under a hill 30 m high; open road at 50 m before x = 0
  /** @param {number} x @param {number} y */
  const probe = (x, y) => ({
    floor: x >= 0 && x <= 100 && Math.abs(y) <= 4 ? 50 : null,
    ground: x >= 0 ? 80 : 50,
  });
  const target = { x: 50, y: 0, floor: 50 };

  it('keeps the camera under the vault along the tunnel', () => {
    const place = cameraInTunnel(target, { x: 20, y: 0, z: 90 }, probe, P, 3);
    expect(place.x).toBeCloseTo(20);
    expect(place.z).toBeCloseTo(50 + P.clearance - P.cameraMargin);
  });

  it('stops before the rock where the tunnel bends away', () => {
    const place = cameraInTunnel(target, { x: 50, y: 30, z: 90 }, probe, P, 3);
    expect(place.y).toBeLessThanOrEqual(4);
    expect(place.x).toBe(50);
  });

  it('follows the vehicle out of the mouth, low enough to see into the tunnel', () => {
    const place = cameraInTunnel({ x: 5, y: 0, floor: 50 }, { x: -40, y: 0, z: 90 }, probe, P, 3);
    expect(place.x).toBeCloseTo(-40);
    expect(place.z).toBeCloseTo(50 + P.clearance - P.cameraMargin);
  });
});

describe('tunnel light', () => {
  it('fades towards dark inside and back to daylight outside', () => {
    const half = tunnelShade(0, true, P.fadeTime * Math.LN2, P);
    expect(half).toBeCloseTo(0.5);
    expect(tunnelShade(1, false, 100, P)).toBeCloseTo(0);
    expect(daylightShare(0, P)).toBe(1);
    expect(daylightShare(1, P)).toBeCloseTo(P.insideLight);
  });
});

describe('mitredSides', () => {
  it('shares the wall corners of two segments at a bend, square to a straight floor', () => {
    const bend = { halfWidth: 4, x: [0, 10, 10], y: [0, 0, 10], z: [0, 0, 0], box: [] };
    const [start, corner, end] = mitredSides(bend);
    expect(start[0]).toBeCloseTo(0);
    expect(start[1]).toBeCloseTo(-1);
    // at the corner the right side goes out diagonally by sqrt(2): 1 m from both segments
    expect(corner[0]).toBeCloseTo(1);
    expect(corner[1]).toBeCloseTo(-1);
    expect(end[0]).toBeCloseTo(1);
    expect(end[1]).toBeCloseTo(0);
  });
});
