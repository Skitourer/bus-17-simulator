/**
 * Tunnel interiors (#175): the geometry of the walls, vault and lights along a tunnel floor, the chase
 * camera kept inside the tunnel, and how dark the daylight gets inside. Pure functions, no Three.js.
 */

/** @typedef {import('./ground.js').Deck} Deck */

/**
 * @typedef {object} TunnelSettings
 * @property {number} clearance height of the vault above the floor (m)
 * @property {number} haunch height of the vertical walls before the vault slants in (m)
 * @property {number} vaultInset how far the slanted haunches reach in towards the middle (m)
 * @property {number} wallMargin space between the carriageway edge and the wall (m)
 * @property {number} skirt height of the darker band at the foot of the walls (m)
 * @property {number} lampSpacing distance between two ceiling lights (m)
 * @property {number} lampLength length of a ceiling light (m)
 * @property {number} lampWidth width of a ceiling light (m)
 * @property {number} slab thickness of the roof slab seen from above at the mouths (m)
 * @property {number} roofGap the roof slab stays this far under the ground that covers it (m)
 * @property {number} cameraStep distance between two probes of the chase camera path (m)
 * @property {number} cameraMargin the chase camera stays this far under the vault (m)
 * @property {number} insideLight share of the daylight left deep inside a tunnel (ratio)
 * @property {number} fadeTime time for the light to settle when entering or leaving (s)
 * @property {number} coverTolerance the vault counts as under the ground this far above it (m)
 * @property {number} mouthRamp length behind a mouth where the ground may still climb over the vault (m)
 */

/** @typedef {'floor' | 'skirt' | 'wall' | 'vault' | 'lamp' | 'top'} TunnelPart */

/**
 * Which segments of a tunnel floor get their walls, vault and lights (#219): those under the ground, where
 * the ground over the floor reaches the vault at one end at least. Where the ground is lower, a floor at
 * grade between two mouths for instance, only the road is drawn: a box there would stand in the open.
 * The first mouthRamp metres behind a mouth keep theirs: the 5 m ground grid climbs over the headwall
 * within a cell or two, so no mouth is under the full cover at once.
 * @param {Deck} floor @param {number[]} ground ground height over each point of the floor (m)
 * @param {TunnelSettings} p @returns {boolean[]} one per segment
 */
export function coveredSegments(floor, ground, p) {
  const n = floor.x.length;
  const under = ground.map((g, k) => g >= floor.z[k] + p.clearance - p.coverTolerance);
  if (!under.some(Boolean)) return Array(Math.max(0, n - 1)).fill(false);
  const kept = under.slice(0, -1).map((u, i) => u || under[i + 1]);
  /** @param {number} i @returns {number} length of segment i in plan (m) */
  const length = (i) => Math.hypot(floor.x[i + 1] - floor.x[i], floor.y[i + 1] - floor.y[i]);
  for (const step of [1, -1]) {
    // the open segments running in from this end, while they stay within the ramp of a mouth
    let i = step > 0 ? 0 : n - 2,
      reach = 0;
    const run = [];
    for (; i >= 0 && i < n - 1 && !kept[i]; i += step) {
      reach += length(i);
      run.push(i);
    }
    if (reach <= p.mouthRamp) for (const k of run) kept[k] = true;
  }
  return kept;
}

/**
 * Height of the top of the roof slab above each point of a tunnel floor (#219): the full slab, or less where
 * the ground over the vault is thinner, a tram track for instance, that the slab would cover. A point in the
 * open, behind a mouth, takes the height of the nearest covered one.
 * @param {Deck} floor @param {number[]} ground ground height over each point of the floor (m)
 * @param {TunnelSettings} p @returns {number[]}
 */
export function roofHeights(floor, ground, p) {
  const full = p.clearance + p.slab;
  const covered = floor.x.flatMap((_, k) =>
    ground[k] >= floor.z[k] + p.clearance - p.coverTolerance ? [k] : [],
  );
  return floor.x.map((_, k) => {
    if (!covered.length) return full;
    const near = covered.reduce((best, c) => (Math.abs(c - k) < Math.abs(best - k) ? c : best));
    return Math.min(full, Math.max(p.clearance, ground[near] - floor.z[near] - p.roofGap));
  });
}

/**
 * Whether the mouth at (x, y) gets its headwall (#219): not when the floor ending there runs in the open
 * from it (coveredSegments), the headwall would stand alone over the road. A mouth and the end of its floor
 * are the same road node: the mouth lies on the end of the carriageway.
 * @param {{floor: Deck, covered: boolean[]}[]} tunnels @param {number} x @param {number} y
 */
export function headwallShown(tunnels, x, y) {
  for (const { floor, covered } of tunnels) {
    const last = floor.x.length - 1;
    for (const [k, segment] of [
      [0, 0],
      [last, last - 1],
    ])
      if (Math.hypot(floor.x[k] - x, floor.y[k] - y) < floor.halfWidth && !covered[segment]) return false;
  }
  return true;
}

/**
 * Triangles of the inside of a tunnel along its floor, in the Three.js frame (x, up, -y), grouped by part.
 * @param {Deck} floor @param {TunnelSettings} p
 * @param {boolean[]} [covered] the segments that get walls, vault and lights (coveredSegments), all by default
 * @param {number[]} [roof] height of the roof slab above each point (roofHeights), the full slab by default
 * @returns {Record<TunnelPart, number[]>} flat xyz triangle positions of each part
 */
export function tunnelTriangles(floor, p, covered, roof) {
  /** @type {Record<TunnelPart, number[]>} */
  const out = { floor: [], skirt: [], wall: [], vault: [], lamp: [], top: [] };
  const w = floor.halfWidth + p.wallMargin;
  const inner = Math.max(0.5, w - p.vaultInset);
  const sides = mitredSides(floor);
  for (let i = 0; i + 1 < floor.x.length; i++) {
    /** @param {number} k @param {number} across @param {number} up */
    const at = (k, across, up) => [
      floor.x[k] + sides[k][0] * across,
      floor.z[k] + up,
      -(floor.y[k] + sides[k][1] * across),
    ];
    /** @param {number[]} target @param {number} a0 @param {number} u0 @param {number} a1 @param {number} u1 */
    const band = (target, a0, u0, a1, u1) =>
      quad(target, at(i, a0, u0), at(i + 1, a0, u0), at(i + 1, a1, u1), at(i, a1, u1));
    band(out.floor, -w, 0.05, w, 0.05);
    if (covered && !covered[i]) continue;
    for (const side of [-1, 1]) {
      band(out.skirt, side * w, 0, side * w, p.skirt);
      band(out.wall, side * w, p.skirt, side * w, p.haunch);
      band(out.vault, side * w, p.haunch, side * inner, p.clearance);
    }
    band(out.vault, -inner, p.clearance, inner, p.clearance);
    const [r0, r1] = roof ? [roof[i], roof[i + 1]] : [p.clearance + p.slab, p.clearance + p.slab];
    quad(out.top, at(i, -w, r0), at(i + 1, -w, r1), at(i + 1, w, r1), at(i, w, r0));
  }
  lamps(floor, p, out.lamp, covered);
  return out;
}

/**
 * Unit offset to the right of the floor at each of its points, mitred at the bends: the segments on both
 * sides of a point share its wall corners, so no slit opens on the outside of a bend.
 * @param {Deck} floor @returns {number[][]} [x, y] per point, 1 m across the segment directions
 */
export function mitredSides(floor) {
  const n = floor.x.length;
  /** @param {number} i first point of a segment @returns {number[]} its unit direction */
  const direction = (i) => {
    const dx = floor.x[i + 1] - floor.x[i],
      dy = floor.y[i + 1] - floor.y[i];
    const L = Math.hypot(dx, dy) || 1;
    return [dx / L, dy / L];
  };
  return floor.x.map((_, k) => {
    const [ax, ay] = direction(Math.max(0, k - 1));
    const [bx, by] = direction(Math.min(n - 2, k));
    const mx = ax + bx,
      my = ay + by;
    const m = Math.hypot(mx, my) || 1;
    // 1 / cos of half the turn keeps the walls parallel to both segments; capped at sharp bends
    const scale = 1 / Math.max(0.5, (mx * bx + my * by) / m);
    return [(my / m) * scale, (-mx / m) * scale];
  });
}

/**
 * Ceiling lights every lampSpacing m along the floor, just under the vault, where there is one.
 * @param {Deck} floor @param {TunnelSettings} p @param {number[]} target @param {boolean[]} [covered]
 */
function lamps(floor, p, target, covered) {
  let along = p.lampSpacing / 2;
  let start = 0;
  for (let i = 0; i + 1 < floor.x.length; i++) {
    const dx = floor.x[i + 1] - floor.x[i],
      dy = floor.y[i + 1] - floor.y[i],
      dz = floor.z[i + 1] - floor.z[i];
    const L = Math.hypot(dx, dy);
    if (L <= 0) continue;
    const ux = dx / L,
      uy = dy / L,
      nx = uy * (p.lampWidth / 2),
      ny = -ux * (p.lampWidth / 2);
    for (; along <= start + L; along += p.lampSpacing) {
      if (covered && !covered[i]) continue;
      const t = (along - start) / L;
      const cx = floor.x[i] + dx * t,
        cy = floor.y[i] + dy * t,
        cz = floor.z[i] + dz * t + p.clearance - 0.05;
      const hx = (ux * p.lampLength) / 2,
        hy = (uy * p.lampLength) / 2;
      quad(
        target,
        [cx - hx - nx, cz, -(cy - hy - ny)],
        [cx - hx + nx, cz, -(cy - hy + ny)],
        [cx + hx + nx, cz, -(cy + hy + ny)],
        [cx + hx - nx, cz, -(cy + hy - ny)],
      );
    }
    start += L;
  }
}

/**
 * Two triangles of the quad a b c d.
 * @param {number[]} target @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d
 */
function quad(target, a, b, c, d) {
  target.push(...a, ...b, ...c, ...a, ...c, ...d);
}

/**
 * @typedef {object} CameraProbe what lies under a point of the camera path
 * @property {number | null} floor tunnel floor height there, null outside any tunnel
 * @property {number} ground height of the ground (the hill over a tunnel)
 */

/**
 * The chase camera of a vehicle in a tunnel, kept inside it: it slides from the target towards the place it
 * wants (x, y) and stops before the rock; it stays under the vault of every stretch it passes, and above
 * the ground once out of a mouth.
 * @param {{x: number, y: number, floor: number}} target the vehicle's point the camera looks at, and the
 * floor height under it
 * @param {{x: number, y: number, z: number}} wanted where the camera would be without the tunnel
 * @param {(x: number, y: number) => CameraProbe} probe @param {TunnelSettings} p
 * @param {number} groundClearance height kept above the ground in the open (m)
 * @returns {{x: number, y: number, z: number}}
 */
export function cameraInTunnel(target, wanted, probe, p, groundClearance) {
  const dx = wanted.x - target.x,
    dy = wanted.y - target.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / p.cameraStep));
  let x = target.x,
    y = target.y,
    ceiling = target.floor + p.clearance - p.cameraMargin,
    lowest = -Infinity;
  for (let k = 1; k <= steps; k++) {
    const px = target.x + (dx * k) / steps,
      py = target.y + (dy * k) / steps;
    const here = probe(px, py);
    if (here.floor !== null && Math.abs(here.floor - target.floor) < p.clearance) {
      ceiling = Math.min(ceiling, here.floor + p.clearance - p.cameraMargin);
    } else if (here.ground > target.floor + p.clearance - p.cameraMargin) {
      break; // the rock, or the cover over the mouth
    } else {
      lowest = Math.max(lowest, here.ground + Math.min(groundClearance, p.clearance / 2));
    }
    x = px;
    y = py;
  }
  return { x, y, z: Math.max(Math.min(wanted.z, ceiling), Math.min(lowest, ceiling)) };
}

/**
 * Darkness inside the tunnels, eased over time: 0 in the open, 1 deep inside.
 * @param {number} previous last value @param {boolean} inside @param {number} dt (s) @param {TunnelSettings} p
 */
export function tunnelShade(previous, inside, dt, p) {
  const goal = inside ? 1 : 0;
  return goal + (previous - goal) * Math.exp(-dt / Math.max(p.fadeTime, 1e-3));
}

/**
 * Daylight left at a given darkness (ratio applied to the sun and the sky light).
 * @param {number} shade from tunnelShade @param {TunnelSettings} p
 */
export function daylightShare(shade, p) {
  return 1 - shade * (1 - p.insideLight);
}
