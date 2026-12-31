// @ts-check
/**
 * Building of the HD-2D world from the real data:
 *  - IGN relief (fine grid textured with the OSM map painted in pixel art + wide grid for the mountains);
 *  - OSM streets as ribbons (roadway, sidewalks, markings) laid on the relief;
 *  - extruded OSM buildings (pixel-art facades with windows), OSM trees as sprites, shelters at the stops;
 *  - route of the line highlighted on the ground (guidance).
 * Frame conversion: local (x east, y north, z altitude) -> Three (X = x, Y = z, Z = -y).
 */
import * as THREE from 'three';
import { ContactWire } from './contactWire.js';
import { tramway, worldPoints } from './tramway.js';
import { railway } from './railway.js';
import { parkedCars, roadSigns } from './roadside.js';
import { hideParkedCar, parkedCarMeshes, signMesh } from './roadside3d.js';
import { nearLines, nearestTrackHeight, samplesOf } from './railwayGeometry.js';
import { shelterProbes } from './kerb.js';
import { platformShelters } from './platformShelters.js';
import { gabledRoof, hippedRoof, isGable } from './roofs.js';
import { buildingLevels, plinthColour, wallColour } from './facades.js';
import { tree, shelter, stopPole } from './sprites.js';
import { sunkTriangle } from './sunkGround.js';
import { linesOutside } from './shore.js';
import { quayWalls, waterSurface } from './water.js';
import {
  DECK_DEPTH,
  TRACK_TERRACE_WIDTH,
  deckFromRecord,
  parapetOnOtherDeck,
  pierOnRoad,
  wallBesideTracks,
} from './ground.js';
import { coveredSegments, headwallShown, roofHeights, tunnelTriangles } from './tunnel.js';
import { dashPattern, dashSegments, shortPieces } from './markings.js';
import { BillboardPool } from './instances.js';
import { chevronStrip, STRIP } from './chevrons.js';
import { TileSet } from './tileset.js';
import { PlaceGrid, placesAlong } from './lamps.js';
import { mountainColour } from './season.js';
import { snowOnTrees, weathered } from './surfaces.js';
import { coarseHeight, verticesNearTile } from './coarse.js';
import { buildLandmarks, skips } from './landmarks.js';
import { inOpening, landmarkWalls } from './landmarkWalls.js';

/** @typedef {ReturnType<typeof import('./season.js').seasonLook>} SeasonLook */

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./ground.js').TileData} TileData */

/** @typedef {{ring: number[][], x0: number, y0: number, x1: number, y1: number, tile?: string, openings?: import('./landmarkWalls.js').Opening[]}} Footprint
 * outline of a building; `openings` are the ways left open through a landmark (#324) */

/** @param {THREE.Texture} t */
const NEAREST = (t) => {
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** @type {Map<string, THREE.Texture>} */
const sharedTextures = new Map();
/**
 * One texture per kind for all the tiles (built once, never freed with a tile).
 * @param {string} name @param {() => THREE.Texture} make
 */
function shared(name, make) {
  let texture = sharedTextures.get(name);
  if (!texture) sharedTextures.set(name, (texture = make()));
  return texture;
}

/** @param {number} w @param {number} h */
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.imageSmoothingEnabled = false;
  return { c, g };
}

/** @param {number} seed */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ relief
const GROUND = {
  water: '#5d8fb5',
  tram: '#8b8377',
};

/** Opacity of the ground texture on the water areas: a mark for the far tiles, the near ground ignores it */
const WATER_OPACITY = 0.5;

/**
 * The ground material of the far tiles: the water areas marked in its texture take the colour of the water.
 * @param {THREE.MeshLambertMaterial} material after `weathered` @returns {THREE.MeshLambertMaterial}
 */
function farWater(material) {
  const weather = material.onBeforeCompile,
    weatherKey = material.customProgramCacheKey();
  const { r, g, b } = new THREE.Color(GROUND.water);
  const water = [r, g, b].map((v) => v.toFixed(4)).join(', ');
  material.onBeforeCompile = (shader, renderer) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${water}), clamp((1.0 - diffuseColor.a) / ${(1 - WATER_OPACITY).toFixed(4)}, 0.0, 1.0));`,
    );
    weather.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `far-water ${weatherKey}`;
  return material;
}

/** CSS colour of an sRGB [r, g, b] in 0..1. @param {number[]} c */
const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

/** OSM map painted as the ground texture (1 pixel ~ 1.7 m) */
/**
 * @param {import('../common/types.js').MapData | null} map @param {{x0: number, y0: number, x1: number, y1: number}} b
 * @param {SeasonLook} season colours of the ground for the date of the game
 */
function groundTexture(map, b, season) {
  // the longer side at 4096 px, the texture size every WebGL device supports well (a mountain line is long)
  const scale = 4096 / Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const W = Math.round((b.x1 - b.x0) * scale),
    H = Math.round((b.y1 - b.y0) * scale);
  const { c, g } = canvas(W, H);
  const sx = W / (b.x1 - b.x0),
    sy = H / (b.y1 - b.y0);
  g.setTransform(sx, 0, 0, -sy, -b.x0 * sx, b.y1 * sy);
  g.fillStyle = css(season.land);
  g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  /** @param {number[][]} list @param {string} col */
  const poly = (list, col) => {
    g.fillStyle = col;
    g.beginPath();
    for (const p of list) {
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.closePath();
    }
    g.fill('evenodd');
  };
  /** @param {number[][]} list @param {string} col @param {number} w */
  const lines = (list, col, w) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    for (const p of list) {
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    }
    g.stroke();
  };
  if (map) {
    poly(map.polys.forest, css(season.forest));
    poly(map.polys.park, css(season.park));
    // the water areas have their own surface (water.js): painted here, a texture pixel being several metres
    // wide, they turned the banks blue. Only the streams mapped as a mere line are painted.
    lines(linesOutside(map.lines.river, map.polys.water, 1 / scale), GROUND.water, 30);
    // the light ground of the far tiles hides the water surface: the areas are marked by a lower opacity,
    // which only that ground reads (farWater)
    g.globalCompositeOperation = 'destination-out';
    poly(map.polys.water, `rgba(0, 0, 0, ${1 - WATER_OPACITY})`);
    g.globalCompositeOperation = 'source-over';
    lines(map.lines.rail, GROUND.tram, 5);
  }
  // pixel-art grain: slight random variations per pixel
  g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, W, H),
    d = img.data,
    r = rng(7);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = NEAREST(new THREE.CanvasTexture(c));
  t.anisotropy = 4;
  return t;
}

/**
 * Fine ground of a tile (5 m grid shaped by the roads), triangles split like Ground.h(); those that would
 * come out through a terrace are cut finer and sunk under it (#150).
 * @param {Ground} ground @param {string} key @param {TileData} tile @param {THREE.Material} material
 * @param {WorldSettings} street
 */
function terrainTile(ground, key, tile, material, street) {
  const b = ground.bounds,
    ix = ground.index,
    n = ground.n;
  const [ox, oy] = tileOrigin(ground, key);
  const grid = /** @type {Float32Array} */ (ground.grids.get(key));
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const U = [];
  /** @type {number[]} the triangles drawn */
  const I = [];
  /** @type {number[]} every triangle of the grid, for the slopes: a piece of one is lit like the ground around */
  const whole = [];
  /** @param {number} x @param {number} y @param {number} z */
  const vertex = (x, y, z) => {
    P.push(x, z, -y);
    U.push((x - b.x0) / (b.x1 - b.x0), (y - b.y0) / (b.y1 - b.y0));
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) vertex(ox + i * ix.step, oy + j * ix.step, grid[j * n + i]);
  // triangles under water are replaced by their dry parts (tools/water.py), those over the tunnel mouths by
  // their parts outside the tunnels (#86, #219; ground_around in tools/overpasses.py)
  const wet = new Set([...tile.wet, ...(tile.holes ?? [])]),
    cells = (n - 1) * (n - 1),
    terraces = ground.terracesByCell(key, street.terraceGroundMargin);
  for (let j = 0; j + 1 < n; j++)
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i,
        c = a + n,
        cell = j * (n - 1) + i;
      // (a, b, d) and (a, d, c): counter-clockwise seen from above (y is mapped to -z)
      const near = terraces.get(cell);
      for (const [k, corners] of /** @type {[number, number[]][]} */ ([
        [cell, [a, a + 1, c + 1]],
        [cell + cells, [a, c + 1, c]],
      ])) {
        if (wet.has(k)) continue;
        const sunk = near && sunkTriangle(ground, key, cell, k === cell, near, street);
        if (!sunk) {
          I.push(...corners);
          continue;
        }
        const base = P.length / 3;
        for (const p of sunk.points) vertex(p[0], p[1], p[2]);
        I.push(...sunk.triangles.map((v) => base + v));
      }
      whole.push(a, a + 1, c + 1, a, c + 1, c);
    }
  for (const rings of [...tile.dry, ...(tile.mouth_ground ?? [])]) {
    const vec = rings.map((ring) => {
      const out = [];
      for (let k = 0; k + 1 < ring.length; k += 2)
        out.push(new THREE.Vector2(ox + ring[k] / 10, oy + ring[k + 1] / 10));
      return out;
    });
    const base = P.length / 3;
    for (const v of vec.flat()) vertex(v.x, v.y, ground.gridHeight(v.x, v.y));
    const [contour, ...holes] = vec;
    // earcut gives counter-clockwise triangles whatever the way the ring turns: seen from above, like the grid
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, holes)) I.push(...tri.map((v) => base + v));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(whole);
  geo.computeVertexNormals();
  smoothPieces(geo, n, ox, oy, ix.step);
  geo.setIndex(I);
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

/**
 * Lights the ground pieces of a tile like the grid they are cut from: the vertices after the n x n first ones
 * take the slope of the grid at their place.
 * @param {THREE.BufferGeometry} geo with the normals of the grid @param {number} n @param {number} ox
 * @param {number} oy @param {number} step
 */
function smoothPieces(geo, n, ox, oy, step) {
  const { position, normal } = geo.attributes;
  const at = new THREE.Vector3(),
    corner = new THREE.Vector3();
  for (let k = n * n; k < position.count; k++) {
    const u = (position.getX(k) - ox) / step,
      v = (-position.getZ(k) - oy) / step;
    const i = Math.max(0, Math.min(n - 2, Math.floor(u))),
      j = Math.max(0, Math.min(n - 2, Math.floor(v)));
    at.set(0, 0, 0);
    for (const [di, dj] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const weight = (di ? u - i : 1 - u + i) * (dj ? v - j : 1 - v + j);
      at.addScaledVector(corner.fromBufferAttribute(normal, (j + dj) * n + i + di), weight);
    }
    at.normalize();
    normal.setXYZ(k, at.x, at.y, at.z);
  }
}

/**
 * Light ground of a far tile: one vertex out of `every` of the fine grid, the same texture. The water
 * surface hides the cells under water, so they are not cut out.
 * @param {Ground} ground @param {string} key @param {THREE.Material} material @param {number} every
 */
function terrainTileLight(ground, key, material, every) {
  const b = ground.bounds,
    ix = ground.index,
    n = ground.n;
  const [ox, oy] = tileOrigin(ground, key);
  const grid = /** @type {Float32Array} */ (ground.grids.get(key));
  const m = Math.floor((n - 1) / every) + 1;
  const P = new Float32Array(m * m * 3),
    U = new Float32Array(m * m * 2);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * m + i,
        x = ox + i * every * ix.step,
        y = oy + j * every * ix.step;
      P.set([x, grid[j * every * n + i * every], -y], k * 3);
      U.set([(x - b.x0) / (b.x1 - b.x0), (y - b.y0) / (b.y1 - b.y0)], k * 2);
    }
  /** @type {number[]} */
  const I = [];
  for (let j = 0; j + 1 < m; j++)
    for (let i = 0; i + 1 < m; i++) {
      const a = j * m + i,
        c = a + m;
      I.push(a, a + 1, c + 1, a, c + 1, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/**
 * The coarse far terrain, lowered under the loaded tiles (#167); `update` lowers or raises it again where a
 * tile is loaded or forgotten on the way (#149).
 * @param {Ground} ground @param {SeasonLook} season
 * @param {import('../settings/settings.js').Settings['seasons']} seasons
 * @param {import('./coarse.js').SinkParams} sink
 */
function terrainCoarse(ground, season, seasons, sink) {
  const g = ground.natural.coarse;
  const geo = new THREE.PlaneGeometry(1, 1, g.nx - 1, g.ny - 1);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  /** the plane is built from the north row down; the grid from the south row up @param {number} k */
  const vertexOf = (k) => (g.ny - 1 - Math.floor(k / g.nx)) * g.nx + (k % g.nx);
  /** @param {number} k @param {string} [skip] */
  const place = (k, skip) => {
    const x = g.x0 + (k % g.nx) * g.step,
      y = g.y0 + Math.floor(k / g.nx) * g.step;
    pos.setXYZ(vertexOf(k), x, coarseHeight(g, ground.index, ground.grids, k, sink, skip), -y);
  };
  for (let k = 0; k < g.nx * g.ny; k++) {
    place(k);
    const x = g.x0 + (k % g.nx) * g.step,
      y = g.y0 + Math.floor(k / g.nx) * g.step;
    // an irregular snow line: smooth waves over a few hundred metres, the same at every visit; the colour of
    // the natural height, so a lowered vertex keeps the colour of the slope around it
    const edge = 0.6 * Math.sin(x / 700) + 0.4 * Math.sin(y / 530 + x / 1300);
    tmp.setRGB(...mountainColour(g.dm[k] / 10, edge, season, seasons), THREE.SRGBColorSpace);
    col.set([tmp.r, tmp.g, tmp.b], vertexOf(k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  return {
    mesh,
    /** @param {string} key a tile just loaded, or being forgotten (`gone`) @param {boolean} [gone] */
    update(key, gone = false) {
      for (const k of verticesNearTile(g, ground.index, key)) place(k, gone ? key : '');
      pos.needsUpdate = true;
      geo.computeBoundingSphere();
    },
  };
}

// ------------------------------------------------------------------ streets
/** @typedef {import('../settings/settings.js').Settings['world']} WorldSettings */

/** asphalt texture, mapped in world metres (4 m per repeat) */
function asphaltTexture() {
  const { c, g } = canvas(32, 32);
  const r = rng(11);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const v = 88 + (r() - 0.5) * 10;
      g.fillStyle = `rgb(${v},${v},${v + 3})`;
      g.fillRect(x, y, 1, 1);
    }
  const t = NEAREST(new THREE.CanvasTexture(c));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Carriageway of every tile, laid on the shaped ground. Junctions and roundabouts come from the union
 * made by tools/build_streets.py, so there are no overlapping ribbons.
 * @param {Ground} ground @param {Map<string, TileData>} tiles @param {WorldSettings} street
 */
function roadSurface(ground, tiles, street) {
  return piecesMesh(
    ground,
    tiles,
    (tile) => tile.road,
    street.roadLift,
    shared('asphalt', asphaltTexture),
    1,
    street.wallSlopeJump,
  );
}

/**
 * Raised sidewalks beside the carriageway of the streets that have them.
 * @param {Ground} ground @param {Map<string, TileData>} tiles @param {WorldSettings} street
 */
function sidewalks(ground, tiles, street) {
  return piecesMesh(
    ground,
    tiles,
    (tile) => tile.sidewalks,
    street.kerbHeight,
    shared('paving', pavingTexture),
    2,
    street.wallSlopeJump,
  );
}

/**
 * Normals of pieces cut along the ground triangles, smoothed like those of the ground grid: each piece has
 * its own vertices, so computed normals followed the plane of its triangle and the asphalt changed shade
 * from one 5 m triangle to the next.
 * @param {THREE.BufferGeometry} geo positions (x, height, -y) @param {Ground} ground
 * @param {number} slopeJump m/m: a sharper change of slope between the two sides is the edge of a terrace
 */
function smoothNormals(geo, ground, slopeJump) {
  const pos = geo.getAttribute('position'),
    span = ground.index.step;
  const normals = new Float32Array(pos.count * 3);
  const n = new THREE.Vector3();
  /** central difference over one grid step on each side, like the averaged normals of the grid vertices;
   * across the edge of a terrace (#108) the side that stays on the same surface
   * @param {number} back @param {number} here @param {number} ahead */
  const slope = (back, here, ahead) => {
    const before = (here - back) / span,
      after = (ahead - here) / span;
    if (Math.abs(after - before) <= slopeJump) return (before + after) / 2;
    return Math.abs(before) < Math.abs(after) ? before : after;
  };
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k),
      y = -pos.getZ(k),
      z = ground.h(x, y);
    const gx = slope(ground.h(x - span, y), z, ground.h(x + span, y)),
      gy = slope(ground.h(x, y - span), z, ground.h(x, y + span));
    n.set(-gx, 1, gy).normalize();
    normals.set([n.x, n.y, n.z], k * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

/**
 * One mesh from polygon pieces (cut along the ground triangles, so coplanar with the ground), lifted by `lift`.
 * @param {Ground} ground @param {Map<string, TileData>} tiles
 * @param {(tile: TileData) => number[][][]} select @param {number} lift @param {THREE.Texture} map
 * @param {number} order render order and polygon offset strength
 * @param {number} slopeJump see smoothNormals
 */
function piecesMesh(ground, tiles, select, lift, map, order, slopeJump) {
  /** @type {number[]} */
  const P = [],
    U = [],
    I = [];
  for (const [key, tile] of tiles) {
    const [ox, oy] = tileOrigin(ground, key);
    for (const rings of select(tile)) {
      const vec = rings.map((ring) => {
        const out = [];
        for (let k = 0; k + 1 < ring.length; k += 2)
          out.push(new THREE.Vector2(ox + ring[k] / 10, oy + ring[k + 1] / 10));
        return out;
      });
      const [contour, ...holes] = vec;
      const base = P.length / 3;
      for (const v of vec.flat()) {
        P.push(v.x, ground.h(v.x, v.y) + lift, -v.y);
        U.push(v.x / 4, v.y / 4);
      }
      const all = vec.flat();
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
        // facing up whatever the ring orientation, so the smoothed normals are not flipped as back faces
        const up = THREE.ShapeUtils.area([all[a], all[b], all[c]]) > 0;
        I.push(base + a, base + (up ? b : c), base + (up ? c : b));
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  smoothNormals(geo, ground, slopeJump);
  const mat = weathered(
    new THREE.MeshLambertMaterial({
      map,
      side: THREE.DoubleSide, // ring orientation from shapely is not guaranteed
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4 * order,
    }),
    'road',
  );
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.renderOrder = order;
  return m;
}

/** @param {Ground} ground @param {string} key "i_j" @returns {[number, number]} tile origin (m) */
function tileOrigin(ground, key) {
  const [ti, tj] = key.split('_').map(Number);
  return [ground.index.x0 + ti * ground.index.size, ground.index.y0 + tj * ground.index.size];
}

/** grey paving slabs, mapped in world metres (4 m per repeat) */
function pavingTexture() {
  const { c, g } = canvas(32, 32);
  const r = rng(13);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      let v = 172 + (r() - 0.5) * 10;
      if (x % 8 === 0 || y % 8 === 0) v -= 16; // 1 m slabs
      g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
      g.fillRect(x, y, 1, 1);
    }
  const t = NEAREST(new THREE.CanvasTexture(c));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Height of the road at (x, y) on a level of the tiles: the ground (0), the highest bridge deck (1) or a
 * tunnel floor (2); the ground where the deck or the floor is not loaded.
 * @param {Ground} ground @param {number} x @param {number} y @param {number} level
 */
function levelHeight(ground, x, y, level) {
  const z = level === 1 ? ground.deckAt(x, y) : level === 2 ? ground.tunnelAt(x, y) : null;
  return z ?? ground.h(x, y);
}

/** Whether the deck or tunnel floor of a level is loaded at (x, y); always on the ground. */
function onLevel(
  /** @type {Ground} */ ground,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {number} */ level,
) {
  if (level === 1) return ground.deckAt(x, y) !== null;
  if (level === 2) return ground.tunnelAt(x, y) !== null;
  return true;
}

/**
 * Kerb faces (from the road up to the sidewalk) and white markings: dashed centre lines and zebra crossings.
 * @param {Ground} ground @param {Map<string, TileData>} tiles @param {WorldSettings} street
 */
function streetDetails(ground, tiles, street) {
  const { roadLift, kerbHeight, markingWidth, dashLength, dashGap } = street;
  const markingLift = roadLift + street.markingLift;
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const C = [];
  /** @type {number[]} lines on the tunnel floors, lit by the tunnel lights like the walls (#175) */
  const T = [];
  const kerb = new THREE.Color('#c9c5bb'),
    paint = new THREE.Color('#f1efe6');
  /** @param {number[][]} q four corners [x, z, -y] @param {THREE.Color} col */
  const quad = (q, col) => {
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    for (let k = 0; k < 6; k++) C.push(col.r, col.g, col.b);
  };
  /** @param {number} x @param {number} y @param {number} lift @param {number} [level] 1 on a deck, 2 in a tunnel */
  const at = (x, y, lift, level = 0) => [x, levelHeight(ground, x, y, level) + lift, -y];
  /** flat strip of half-width w from (x0, y0) to (x1, y1) @param {number[]} seg */
  const strip = ([x0, y0, x1, y1], w = markingWidth / 2, level = 0) => {
    const inTunnel = level === 2;
    // a deck or a tunnel floor not loaded yet: no line on the ground below or the hill above it
    if (level && (!onLevel(ground, x0, y0, level) || !onLevel(ground, x1, y1, level))) return;
    // under the edge of a higher deck, the line would climb from one deck to the other (#221)
    if (
      level === 1 &&
      Math.abs(levelHeight(ground, x1, y1, level) - levelHeight(ground, x0, y0, level)) > DECK_DEPTH
    )
      return;
    const L = Math.hypot(x1 - x0, y1 - y0) || 1,
      nx = ((y1 - y0) / L) * w,
      ny = (-(x1 - x0) / L) * w;
    const corners = [
      at(x0 - nx, y0 - ny, markingLift, level),
      at(x0 + nx, y0 + ny, markingLift, level),
      at(x1 + nx, y1 + ny, markingLift, level),
      at(x1 - nx, y1 - ny, markingLift, level),
    ];
    if (inTunnel)
      T.push(...corners[0], ...corners[1], ...corners[2], ...corners[0], ...corners[2], ...corners[3]);
    else quad(corners, paint);
  };
  for (const [key, tile] of tiles) {
    const [ox, oy] = tileOrigin(ground, key);
    /** @param {number[]} flat @returns {number[][]} */
    const pts = (flat) => {
      const out = [];
      for (let k = 0; k + 1 < flat.length; k += 2) out.push([ox + flat[k] / 10, oy + flat[k + 1] / 10]);
      return out;
    };
    for (const line of tile.kerbs) {
      const p = pts(line);
      for (let k = 0; k + 1 < p.length; k++) {
        const [x0, y0] = p[k],
          [x1, y1] = p[k + 1];
        quad(
          [at(x0, y0, roadLift), at(x1, y1, roadLift), at(x1, y1, kerbHeight), at(x0, y0, kerbHeight)],
          kerb,
        );
      }
    }
    for (const line of tile.centre_lines)
      for (const piece of dashSegments(pts(line), dashLength, dashGap)) strip(piece);
    // lane and edge lines (ADR 0019): [kind, level, x, y, ...], level 1 on a deck, 2 on a tunnel floor; each
    // starts its dashes where it lies along its chain of edges (#225, dm)
    for (const [family, lines, starts] of /** @type {const} */ ([
      ['lane', tile.lane_lines ?? [], tile.lane_starts ?? []],
      ['edge', tile.edge_lines ?? [], tile.edge_starts ?? []],
    ]))
      lines.forEach(([kind, level, ...line], k) => {
        const [dash, gap] = dashPattern(family, kind, street);
        for (const piece of dashSegments(pts(line), dash, gap, (starts[k] ?? 0) / 10))
          for (const part of shortPieces(piece, street.markingStep)) strip(part, markingWidth / 2, level);
      });
    for (const stripe of tile.crossings) {
      const p = pts(stripe);
      quad(
        p.map(([x, y]) => at(x, y, markingLift)),
        paint,
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    weathered(
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -12,
      }),
      'road',
    ),
  );
  m.receiveShadow = true;
  m.renderOrder = 3;
  if (!T.length) return m;
  const inside = new THREE.BufferGeometry();
  inside.setAttribute('position', new THREE.Float32BufferAttribute(T, 3));
  const lines = new THREE.Mesh(
    inside,
    new THREE.MeshBasicMaterial({
      color: '#d8d4c6',
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -12,
    }),
  );
  lines.renderOrder = 3;
  const group = new THREE.Group();
  group.add(m, lines);
  return group;
}

/**
 * Bridge decks (flat across, straight between their ends) with parapets and piers; no pier on a road, no
 * parapet on another deck.
 * @param {Ground} ground @param {import('./ground.js').Deck[]} decks
 * @param {WorldSettings} street pier clearance, parapet height and step
 */
function bridges(ground, decks, street) {
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const C = [];
  const deckCol = new THREE.Color('#5f6168'),
    sideCol = new THREE.Color('#b7b2a6'),
    pierCol = new THREE.Color('#9d988c');
  /** @param {number[][]} q quad corners @param {THREE.Color} col */
  const quad = (q, col) => {
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    for (let k = 0; k < 6; k++) C.push(col.r, col.g, col.b);
  };
  for (const deck of decks) {
    const w = deck.halfWidth;
    let sinceLastPier = 15;
    for (let i = 0; i + 1 < deck.x.length; i++) {
      const dx = deck.x[i + 1] - deck.x[i],
        dy = deck.y[i + 1] - deck.y[i];
      const L = Math.hypot(dx, dy) || 1;
      const nx = dy / L,
        ny = -dx / L; // right of the direction of travel
      /** @param {number} k @param {number} side @param {number} dz */
      const p = (k, side, dz) => [deck.x[k] + nx * w * side, deck.z[k] + dz, -(deck.y[k] + ny * w * side)];
      quad([p(i, -1, 0.05), p(i, 1, 0.05), p(i + 1, 1, 0.05), p(i + 1, -1, 0.05)], deckCol);
      const pieces = Math.max(1, Math.round(L / street.parapetStep));
      for (const side of [-1, 1])
        for (let k = 0; k < pieces; k++) {
          const t0 = k / pieces,
            t1 = (k + 1) / pieces,
            tm = (t0 + t1) / 2;
          const x = deck.x[i] + dx * tm + nx * w * side,
            y = deck.y[i] + dy * tm + ny * w * side,
            z = deck.z[i] + (deck.z[i + 1] - deck.z[i]) * tm;
          if (parapetOnOtherDeck(ground.decks, deck, x, y, z, ground.deckCatch)) continue;
          /** @param {number} t @param {number} dz */
          const at = (t, dz) => [
            deck.x[i] + dx * t + nx * w * side,
            deck.z[i] + (deck.z[i + 1] - deck.z[i]) * t + dz,
            -(deck.y[i] + dy * t + ny * w * side),
          ];
          // parapet (above the deck) and deck edge (0.8 m deep); double-sided material
          quad(
            [
              at(t0, -DECK_DEPTH),
              at(t1, -DECK_DEPTH),
              at(t1, street.bridgeParapet),
              at(t0, street.bridgeParapet),
            ],
            sideCol,
          );
        }
      sinceLastPier += L;
      const groundZ = ground.h(deck.x[i], deck.y[i]);
      // in a river the pier stands on the bed, below the water surface
      const below = Math.min(groundZ, (ground.waterLevel(deck.x[i], deck.y[i]) ?? groundZ) - 1);
      const s = 0.6,
        cx = deck.x[i],
        cy = deck.y[i];
      if (
        sinceLastPier >= 25 &&
        deck.z[i] - below > 2.5 &&
        !pierOnRoad(ground, cx, cy, s, street.pierClearance)
      ) {
        // pier: a square column from the river bed or the ground up to the deck
        sinceLastPier = 0;
        const top = deck.z[i] - DECK_DEPTH,
          bot = below - 1;
        const corners = [
          [cx - s, cy - s],
          [cx + s, cy - s],
          [cx + s, cy + s],
          [cx - s, cy + s],
        ];
        for (let k = 0; k < 4; k++) {
          const [ax, ay] = corners[k],
            [bx, by] = corners[(k + 1) % 4];
          quad(
            [
              [ax, bot, -ay],
              [bx, bot, -by],
              [bx, top, -by],
              [ax, top, -ay],
            ],
            pierCol,
          );
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    weathered(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'road'),
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Retaining walls (#108) along the sides of the terraces of a tile where the ground lies lower: stone faces
 * from below the ground up to a low wall above the road, open where a tram track crosses. Over a tunnel they
 * stop at its vault (#219).
 * @param {Ground} ground @param {string} key "i_j" @param {number[][]} records
 * @param {number[][]} tracks the "rails" of the tile @param {WorldSettings} street
 * @param {import('./tunnel.js').TunnelSettings} tunnels
 */
function retainingWalls(ground, key, records, tracks, street, tunnels) {
  const [ox, oy] = tileOrigin(ground, key);
  const rails = tracks.map((flat) => worldPoints(flat, ox, oy));
  /** @type {number[]} */
  const P = [];
  for (const rec of records) {
    const t = deckFromRecord(rec, ox, oy),
      m = t.x.length;
    // a side point of every sample, along the mean direction of its two segments so the faces join
    const side = (/** @type {number} */ k, /** @type {number} */ s) => {
      const a = Math.max(0, k - 1),
        b = Math.min(m - 1, k + 1);
      const dx = t.x[b] - t.x[a],
        dy = t.y[b] - t.y[a],
        L = Math.hypot(dx, dy) || 1;
      const x = t.x[k] + (dy / L) * t.halfWidth * s,
        y = t.y[k] - (dx / L) * t.halfWidth * s;
      // the ground 0.3 m outside the terrace; the face goes 0.5 m into it, so no gap shows on uneven ground
      const below = ground.gridHeight(x + (dy / L) * 0.3 * s, y - (dx / L) * 0.3 * s);
      return { x, y, top: t.z[k] + street.retainingWallParapet, drop: t.z[k] - below, bottom: below - 0.5 };
    };
    for (const s of [-1, 1])
      for (let k = 0; k + 1 < m; k++) {
        const p = side(k, s),
          q = side(k + 1, s);
        if (Math.max(p.drop, q.drop) < street.retainingWallMinDrop) continue;
        const at = (/** @type {number} */ f) => {
          const x = p.x + (q.x - p.x) * f,
            y = p.y + (q.y - p.y) * f;
          const top = p.top + (q.top - p.top) * f,
            bottom = p.bottom + (q.bottom - p.bottom) * f;
          const floor = ground.tunnelBelow(x, y, tunnels.wallMargin);
          const vault = floor === null ? -Infinity : floor + tunnels.clearance;
          return { x, y, top, bottom: Math.min(top, Math.max(bottom, vault)), over: floor !== null };
        };
        for (const [from, to] of wallBesideTracks([p.x, p.y], [q.x, q.y], rails, TRACK_TERRACE_WIDTH / 2)) {
          // short faces beside a tunnel, so that the bottom rises right at its walls
          const parts = [from, (from + to) / 2, to].some((f) => at(f).over) ? 10 : 1;
          for (let part = 0; part < parts; part++) {
            const a = at(from + ((to - from) * part) / parts),
              b = at(from + ((to - from) * (part + 1)) / parts);
            if (a.over !== b.over) a.bottom = b.bottom = Math.max(a.bottom, b.bottom);
            P.push(a.x, a.bottom, -a.y, b.x, b.bottom, -b.y, b.x, b.top, -b.y);
            P.push(a.x, a.bottom, -a.y, b.x, b.top, -b.y, a.x, a.top, -a.y);
          }
        }
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({
      color: street.retainingWallColor,
      side: THREE.DoubleSide,
      flatShading: true,
    }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Guidance strip (key G): green chevrons along the guidance line, on the drivable surface (the bridge deck
 * where the route goes over it, the road below where it goes under).
 * @param {Ground} hf @param {import('../world/track.js').Track} track
 * @param {import('./guidance.js').GuidanceLine} guide one point per route point
 */
function routeStrip(hf, track, guide) {
  const P = [],
    U = [],
    I = [];
  const last = track.n - 1;
  for (let i = 0; i < track.n; i += 2) {
    const a = Math.max(0, i - 1),
      b = Math.min(last, i + 1);
    const h = Math.atan2(guide.y[b] - guide.y[a], guide.x[b] - guide.x[a]);
    const nx = Math.sin(h),
      ny = -Math.cos(h);
    const cx = guide.x[i],
      cy = guide.y[i];
    const lx = cx - nx * STRIP.half,
      ly = cy - ny * STRIP.half,
      rx = cx + nx * STRIP.half,
      ry = cy + ny * STRIP.half;
    const z = hf.routeHeight(track, i * track.step);
    P.push(lx, hf.surface(lx, ly, z) + STRIP.lift, -ly, rx, hf.surface(rx, ry, z) + STRIP.lift, -ry);
    U.push(0, (i * track.step) / STRIP.chevron, 1, (i * track.step) / STRIP.chevron);
    if (i > 0) {
      const q = (i / 2 - 1) * 2;
      I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  return chevronStrip(geo);
}

/**
 * Crash barriers of the expressways (ADR 0019): a concrete wall along the central reserve (kind 0) and a
 * steel rail on posts beyond the hard shoulder (kind 1), standing on the ground or on a bridge deck (level 1),
 * in front of its parapet.
 * @param {Ground} ground @param {string} key "i_j" @param {number[][]} records [kind, level, x, y, ...] (dm,
 * relative)
 * @param {WorldSettings} street
 */
function crashBarriers(ground, key, records, street) {
  const [ox, oy] = tileOrigin(ground, key);
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const C = [];
  // a pale concrete, far lighter than the asphalt (#5f6168), with a lit top: the plain wall read as part of the road
  const concrete = new THREE.Color('#e4e0d6'),
    steel = new THREE.Color('#a3abb0');
  /** @param {number[][]} q @param {THREE.Color} col */
  const quad = (q, col) => {
    P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    for (let k = 0; k < 6; k++) C.push(col.r, col.g, col.b);
  };
  for (const [kind, level, ...flat] of records) {
    const points = [];
    for (let k = 0; k + 1 < flat.length; k += 2) points.push([ox + flat[k] / 10, oy + flat[k + 1] / 10]);
    /** @param {number} x @param {number} y */
    const z = (x, y) => levelHeight(ground, x, y, level) + (level === 1 ? street.roadLift : 0);
    for (let k = 0; k + 1 < points.length; k++) {
      const [x0, y0] = points[k],
        [x1, y1] = points[k + 1];
      // a deck not loaded yet: no barrier on the ground below it
      if (!onLevel(ground, x0, y0, level) || !onLevel(ground, x1, y1, level)) continue;
      const z0 = z(x0, y0),
        z1 = z(x1, y1);
      if (kind === 0) concreteWall(quad, x0, y0, z0, x1, y1, z1, street, concrete);
      else
        quad(
          [
            [x0, z0 + street.railBottom, -y0],
            [x1, z1 + street.railBottom, -y1],
            [x1, z1 + street.railTop, -y1],
            [x0, z0 + street.railTop, -y0],
          ],
          steel,
        );
    }
    if (kind === 1)
      for (const [x0, y0, x1, y1] of dashSegments(points, 0.15, street.railPostSpacing - 0.15)) {
        if (!onLevel(ground, x0, y0, level)) continue;
        const foot = z(x0, y0);
        quad(
          [
            [x0, foot, -y0],
            [x1, foot, -y1],
            [x1, foot + street.railTop, -y1],
            [x0, foot + street.railTop, -y0],
          ],
          steel,
        );
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * One piece of a concrete wall (French GBA profile): sloping sides from a wide foot to a narrow top, and the top
 * itself, so that the wall has a lit face whatever the sun.
 * @param {(q: number[][], col: THREE.Color) => void} quad
 * @param {number} x0 @param {number} y0 @param {number} z0 @param {number} x1 @param {number} y1 @param {number} z1
 * @param {WorldSettings} street @param {THREE.Color} colour
 */
function concreteWall(quad, x0, y0, z0, x1, y1, z1, street, colour) {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / length,
    ny = (x1 - x0) / length;
  const foot = street.concreteBarrierFoot / 2,
    top = street.concreteBarrierTop / 2,
    h = street.concreteBarrierHeight;
  /** @param {number} x @param {number} y @param {number} z @param {number} side @param {number} up */
  const at = (x, y, z, side, up) => [x + nx * side, z + up, -(y + ny * side)];
  for (const side of [-1, 1])
    quad(
      [
        at(x0, y0, z0, side * foot, 0),
        at(x1, y1, z1, side * foot, 0),
        at(x1, y1, z1, side * top, h),
        at(x0, y0, z0, side * top, h),
      ],
      colour,
    );
  quad(
    [at(x0, y0, z0, -top, h), at(x1, y1, z1, -top, h), at(x1, y1, z1, top, h), at(x0, y0, z0, top, h)],
    colour,
  );
}

/**
 * Tunnel mouths (#14): a concrete box over the first metres of each tunnel, open towards the road, dark
 * inside, except at the underpasses (#86), whose floor goes on inside.
 * A mouth whose floor runs in the open from it (#219) gets none.
 * @param {Ground} hf @param {string} key tile @param {number[][]} portals [x, y, heading (mrad), width] (dm)
 * @param {import('./tunnel.js').TunnelSettings} p
 */
function tunnelMouths(hf, key, portals, p) {
  const clearance = p.clearance;
  const [ox, oy] = tileOrigin(hf, key);
  const size = hf.index.size;
  // the floors that may end on this tile
  const tunnels = hf.tunnels
    .filter(({ box }) => box[0] <= ox + size && box[2] >= ox && box[1] <= oy + size && box[3] >= oy)
    .map((floor) => ({ floor, covered: coveredSegments(floor, groundOver(hf, floor), p) }));
  /** @type {number[]} */
  const P = [];
  /** @type {number[]} */
  const C = [];
  const concrete = new THREE.Color('#9d998f'),
    dark = new THREE.Color('#0b0b0c');
  const m = new THREE.Matrix4();
  // a cut-and-cover mouth: 1 m walls and roof, 10 m deep
  const wall = 1,
    depth = 10;
  /** @param {THREE.BufferGeometry} g @param {THREE.Color} col */
  const add = (g, col) => {
    const flat = g.toNonIndexed().applyMatrix4(m);
    P.push(...flat.attributes.position.array);
    for (let k = 0; k < flat.attributes.position.count; k++) C.push(col.r, col.g, col.b);
  };
  for (const [xd, yd, mrad, widthDm] of portals) {
    const x = ox + xd / 10,
      y = oy + yd / 10,
      w = widthDm / 10 + 1;
    if (!headwallShown(tunnels, x, y)) continue;
    m.makeRotationY(mrad / 1000).setPosition(x, hf.h(x, y), -y);
    // an underpass (#86) goes on under the ground: only its headwall shows, the ground covers the rest
    const inside = hf.tunnelAt(x + Math.cos(mrad / 1000) * 2, y + Math.sin(mrad / 1000) * 2);
    const length = inside === null ? depth : wall;
    // local frame: +x into the tunnel, +y up, +z across the road
    for (const side of [-1, 1])
      add(
        new THREE.BoxGeometry(length, clearance, wall).translate(
          length / 2,
          clearance / 2,
          (side * (w + wall)) / 2,
        ),
        concrete,
      );
    add(
      new THREE.BoxGeometry(length, wall, w + 2 * wall).translate(length / 2, clearance + wall / 2, 0),
      concrete,
    );
    // the dark inside, a little behind the mouth, where no underpass floor goes on
    if (inside === null)
      add(new THREE.PlaneGeometry(w, clearance).rotateY(-Math.PI / 2).translate(0.3, clearance / 2, 0), dark);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Tunnel interiors (#86, #175): the road floor, the walls with their darker skirt, the vault and the ceiling
 * lights of every tunnel, under the ground of the hill or of the streets above. The inside is lit by its
 * own lights, the same by day and by night: its colours ignore the sun. The top of the roof slab, seen
 * where the ground is open over the mouths, takes the daylight.
 * @param {string} key tile @param {number[][]} records [edge, width, x, y, z, ...] (dm)
 * @param {Ground} hf @param {import('./tunnel.js').TunnelSettings} p
 */
function tunnelInteriors(hf, key, records, p) {
  const [ox, oy] = tileOrigin(hf, key);
  /** @type {Record<import('./tunnel.js').TunnelPart, string>} */
  const colours = {
    floor: '#3a3b3f',
    skirt: '#5d5a54',
    wall: '#a7a395',
    vault: '#7d796f',
    lamp: '#fff4d2',
    top: '#8d897f',
  };
  /** @type {number[]} */
  const inside = [];
  /** @type {number[]} */
  const insideColours = [];
  /** @type {number[]} */
  const top = [];
  for (const [, ...rec] of records) {
    const floor = deckFromRecord(rec, ox, oy);
    const ground = groundOver(hf, floor);
    const parts = tunnelTriangles(floor, p, coveredSegments(floor, ground, p), roofHeights(floor, ground, p));
    top.push(...parts.top);
    for (const part of /** @type {const} */ (['floor', 'skirt', 'wall', 'vault', 'lamp'])) {
      const colour = new THREE.Color(colours[part]);
      inside.push(...parts[part]);
      for (let k = 0; k < parts[part].length / 3; k++) insideColours.push(colour.r, colour.g, colour.b);
    }
  }
  const group = new THREE.Group();
  const lit = new THREE.BufferGeometry();
  lit.setAttribute('position', new THREE.Float32BufferAttribute(inside, 3));
  lit.setAttribute('color', new THREE.Float32BufferAttribute(insideColours, 3));
  group.add(new THREE.Mesh(lit, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const slab = new THREE.BufferGeometry();
  slab.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
  slab.computeVertexNormals();
  const roof = new THREE.Mesh(
    slab,
    new THREE.MeshLambertMaterial({ color: colours.top, side: THREE.DoubleSide }),
  );
  roof.receiveShadow = true;
  group.add(roof);
  return group;
}

/**
 * Height of the ground drawn over each point of a tunnel floor (#219).
 * @param {Ground} hf @param {import('./ground.js').Deck} floor
 */
function groundOver(hf, floor) {
  return floor.x.map((x, k) => hf.h(x, floor.y[k]));
}

// ------------------------------------------------------------------ buildings
/**
 * Facade families (#56), in the order of tools/buildings.py: old-town and faubourg blocks, post-war
 * slabs, modern offices and shops, houses, sheds, public buildings. Each has its wall colours (tinting
 * the white of the texture), the windows of one 3 m x 3 m bay (16 px) and how to draw the rest of it.
 * @type {{walls: string[], windows: number[][], draw: (g: CanvasRenderingContext2D, x: number, y: number) => void}[]}
 */
const FACADES = [
  {
    // ochre, sand, cream, salmon and pink renders of the old town and the faubourgs
    walls: [
      '#e8d6b0',
      '#dcc29b',
      '#efe6d4',
      '#cdb894',
      '#e6d0aa',
      '#d9b48c',
      '#f0e2c4',
      '#e2c7a6',
      '#e3b98f',
      '#d9a47c',
      '#ecc9a8',
      '#e8bfa8',
      '#dba99a',
      '#f1d9a0',
      '#e6c77d',
      '#d8c9a8',
      '#c9b8a0',
      '#e9dcc0',
      '#cfd1bf',
      '#d4c4b8',
    ],
    windows: [[5, 4, 6, 8]],
    draw(g, x, y) {
      // window, sill and shutters
      g.fillStyle = '#d0d0d0';
      g.fillRect(x + 4, y + 12, 8, 1);
      g.fillStyle = '#9a8a74';
      g.fillRect(x + 3, y + 4, 2, 8);
      g.fillRect(x + 11, y + 4, 2, 8);
    },
  },
  {
    // white, beige and grey concrete, with the pastel panels of the 1960s-1970s estates
    walls: [
      '#e9e6df',
      '#d8d6d0',
      '#cfc9bd',
      '#e3ddd0',
      '#bfc3c6',
      '#d6cfc4',
      '#e8e0c8',
      '#efe4c2',
      '#e6d4c8',
      '#d9dde0',
      '#cdd6d2',
      '#e4cfae',
      '#c8c2b8',
      '#dedad0',
    ],
    windows: [[2, 5, 12, 6]],
    draw(g, x, y) {
      // balcony rail under a wide window
      g.fillStyle = '#b4b4b4';
      g.fillRect(x, y + 12, 16, 2);
    },
  },
  {
    walls: [
      '#c9ccd0',
      '#b9c0c7',
      '#d6d3cc',
      '#aeb6bd',
      '#c2c9c4',
      '#d0cbc2',
      '#a9b3b8',
      '#bcc4cc',
      '#cfc6b6',
    ],
    windows: [[1, 2, 14, 11]],
    draw(g, x, y) {
      // glazing bars
      g.fillStyle = '#8c9298';
      g.fillRect(x + 8, y + 2, 1, 11);
      g.fillRect(x, y + 14, 16, 2);
    },
  },
  {
    // rendered houses: cream, white, ochre, pink, pale yellow and pale green
    walls: [
      '#efe3cc',
      '#e8d2b4',
      '#f2e6d8',
      '#e0c9a8',
      '#ead9c6',
      '#f3ecdf',
      '#e9c99b',
      '#eac0a6',
      '#efdca0',
      '#d9dcc0',
      '#e2cdb9',
      '#d6b892',
    ],
    windows: [[6, 6, 4, 5]],
    draw(g, x, y) {
      g.fillStyle = '#7f9a6a';
      g.fillRect(x + 4, y + 6, 2, 5);
      g.fillRect(x + 10, y + 6, 2, 5);
    },
  },
  {
    walls: ['#b8bcc0', '#9fa7ad', '#c4c0b6', '#8f9aa3', '#a7a9a0', '#b9b2a4', '#9ea89c', '#aab5bf'],
    windows: [[2, 2, 12, 2]],
    draw(g, x, y) {
      // corrugated cladding
      g.fillStyle = '#dedede';
      for (let k = 0; k < 16; k += 2) g.fillRect(x + k, y + 5, 1, 11);
    },
  },
  {
    walls: ['#d8cbb0', '#cfc2a6', '#e0d6c2', '#cdbfa8', '#e2d2b2', '#d2c8b8'],
    windows: [[6, 3, 4, 10]],
    draw(g, x, y) {
      // stone courses and a round-headed window
      g.fillStyle = '#e4e4e4';
      for (let k = 3; k < 16; k += 4) g.fillRect(x, y + k, 16, 1);
      g.fillStyle = '#ffffff';
      g.fillRect(x + 6, y + 3, 1, 1);
      g.fillRect(x + 9, y + 3, 1, 1);
    },
  },
];
/** a texel of the facade texture without window (plain wall), for the plinths */
const PLAIN_U = 0.02,
  PLAIN_V = 0.5;

/** Tile roofs of the pitched roofs (red, brown and orange clay), slate and zinc on public buildings and on
 * some old-town blocks. */
const TILES = [
    '#a0543c',
    '#8f4a35',
    '#9c5a44',
    '#a86a4c',
    '#b5643f',
    '#8a5a48',
    '#9e4b3a',
    '#7d4a3a',
    '#b87a55',
  ],
  SLATES = ['#5f656d', '#6b7078', '#56606a', '#7a7f86'];
/** roof shape codes of the data (tools/buildings.py) */
const GABLED_ROOF = 2;

/** @type {Record<number, string>} flat roof colour by building kind (see geo.building_kind) */
const ROOFS = { 0: '#8a8d93', 1: '#a0543c', 2: '#7c8086', 3: '#6e8a95' };

/** Bays and floors of the facade texture: the lit windows repeat every FACADE_BAYS bays and floors. */
const FACADE_BAYS = 8;

/**
 * One bay by one floor (3 m x 3 m) of a facade family, 16 px, at (x, y) of the canvas.
 * @param {CanvasRenderingContext2D} g @param {number} style @param {number} x @param {number} y
 */
function facadeBay(g, style, x, y) {
  // white wall (tinted by the vertex colour), windows, then the details of the family
  g.fillStyle = '#ffffff';
  g.fillRect(x, y, 16, 16);
  g.fillStyle = '#eeeeee';
  g.fillRect(x, y + 15, 16, 1);
  for (const [wx, wy, ww, wh] of FACADES[style].windows) {
    g.fillStyle = '#2d3a4e';
    g.fillRect(x + wx, y + wy, ww, wh);
    g.fillStyle = '#5d7896';
    g.fillRect(x + wx + 1, y + wy + 1, 2, 2);
  }
  FACADES[style].draw(g, x, y);
}

/** @param {THREE.Texture} t */
function facadeRepeat(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // the building UVs count bays and floors; each family of the atlas holds FACADE_BAYS of each
  t.repeat.set(1 / FACADE_BAYS, 1 / FACADE_BAYS);
  return t;
}

/** Atlas of the facade families side by side, FACADE_BAYS bays by FACADE_BAYS floors each. */
function facadeTexture() {
  const size = 16 * FACADE_BAYS;
  const { c, g } = canvas(size * FACADES.length, size);
  FACADES.forEach((_, style) => {
    for (let i = 0; i < FACADE_BAYS; i++)
      for (let j = 0; j < FACADE_BAYS; j++) facadeBay(g, style, style * size + i * 16, j * 16);
  });
  return facadeRepeat(NEAREST(new THREE.CanvasTexture(c)));
}

/**
 * Windows lit at night (#55), in the same atlas: grey to white where a window glows, black elsewhere.
 * @param {number} share lit share of the windows
 */
function windowGlowTexture(share) {
  const size = 16 * FACADE_BAYS;
  const { c, g } = canvas(size * FACADES.length, size);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, size * FACADES.length, size);
  const r = rng(55);
  FACADES.forEach(({ windows }, style) => {
    for (let i = 0; i < FACADE_BAYS; i++)
      for (let j = 0; j < FACADE_BAYS; j++) {
        if (r() >= share) continue;
        // curtains: not every lit window is as bright
        const level = Math.round(170 + r() * 85);
        g.fillStyle = 'rgb(' + [level, level, level].join(',') + ')';
        for (const [wx, wy, ww, wh] of windows) g.fillRect(style * size + i * 16 + wx, j * 16 + wy, ww, wh);
      }
  });
  return facadeRepeat(NEAREST(new THREE.CanvasTexture(c)));
}

/**
 * Sampling of the facade atlas: the family of each vertex (`facade` attribute) picks its column, the bays
 * repeat inside it. The gradients of the unwrapped UVs keep the mipmap level steady across the repeats.
 * @param {THREE.MeshLambertMaterial} material
 */
function facadeAtlas(material) {
  const n = FACADES.length.toFixed(1);
  /** @param {string} map @param {string} uv */
  const sample = (map, uv) =>
    `textureGrad(${map}, vec2((vFacade + fract(${uv}.x)) / ${n}, fract(${uv}.y)), ` +
    `dFdx(${uv}) * vec2(1.0 / ${n}, 1.0), dFdy(${uv}) * vec2(1.0 / ${n}, 1.0))`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float facade;\nvarying float vFacade;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vFacade = facade;');
    shader.fragmentShader = ('varying float vFacade;\n' + shader.fragmentShader)
      .replace('texture2D( map, vMapUv )', sample('map', 'vMapUv'))
      .replace('texture2D( emissiveMap, vEmissiveMapUv )', sample('emissiveMap', 'vEmissiveMapUv'));
  };
  material.customProgramCacheKey = () => 'facade-atlas';
  return material;
}

/** @type {THREE.MeshLambertMaterial | null} */
let wallMaterial = null;
/**
 * Material of the walls of every tile, with the lit windows (off by day).
 * @param {import('../settings/settings.js').Settings['lights']} lights
 */
function walls(lights) {
  wallMaterial ??= facadeAtlas(
    new THREE.MeshLambertMaterial({
      map: shared('facade', facadeTexture),
      emissiveMap: shared('windows', () => windowGlowTexture(lights.windowShare)),
      emissive: new THREE.Color(lights.windowColor),
      emissiveIntensity: 0,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );
  return wallMaterial;
}

/**
 * Buildings of a tile, extruded and merged into two meshes (walls, roofs): facade family and colour from
 * the data, flat or hipped roofs (#56). With `lifts`, each building starts that high above the ground (parts
 * over a passage, #14): no plinth, and an underside.
 * @param {Ground} hf @param {import('../common/types.js').BuildingsData} data @param {number} seed colour stream
 * @param {THREE.Material} wallMaterial @param {WorldSettings} street roof shape, plinth and colours
 * @param {number[]} [lifts] m, one per building
 */
function buildings(hf, data, seed, wallMaterial, street, lifts) {
  /** @type {number[][]} positions, uvs, colours and families of the walls; positions and colours of the roofs */
  const [WP, WU, WC, WF, RP, RC] = [[], [], [], [], [], []];
  const r = rng(seed);
  const col = new THREE.Color(),
    plinth = new THREE.Color();
  data.b.forEach((b, index) => {
    const [height, kind, style, riseDm, roofShape] = b;
    const h = height / 10;
    const ring = [];
    for (let i = 5; i < b.length; i += 2) ring.push([b[i] / 10, b[i + 1] / 10]);
    const family = FACADES[style] ?? FACADES[0];
    // window rhythm of the building: bays of 3 to 4 m
    const bay = 3 + Math.floor(r() * 3) * 0.5;
    let zmin = 1e9,
      zmax = -1e9;
    for (const [x, y] of ring) {
      const z = hf.h(x, y);
      zmin = Math.min(zmin, z);
      zmax = Math.max(zmax, z);
    }
    const lift = lifts?.[index] ?? 0;
    const { base, floor, top } = buildingLevels(zmin, zmax, h, lift, street);
    const wall = wallColour(family.walls, r, {
      hue: street.facadeHueSpread,
      saturation: street.facadeSaturationSpread,
      lightness: street.facadeLightnessSpread,
    });
    col.setRGB(...wall, THREE.SRGBColorSpace);
    plinth.setRGB(...plinthColour(wall, street.plinthDarken), THREE.SRGBColorSpace);
    let u = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i],
        [x1, y1] = ring[(i + 1) % ring.length];
      const L = Math.hypot(x1 - x0, y1 - y0);
      const u0 = u / bay,
        u1 = (u + L) / bay;
      // two triangles per quad (counter-clockwise seen from outside: the ring is counter-clockwise)
      // plinth below the lowest corner: it hides the ground dipping between the corners
      if (!lift) {
        WP.push(x0, base, -y0, x1, base, -y1, x1, floor, -y1, x0, base, -y0, x1, floor, -y1, x0, floor, -y0);
        for (let k = 0; k < 6; k++) WU.push(PLAIN_U, PLAIN_V);
        for (let k = 0; k < 6; k++) WC.push(plinth.r, plinth.g, plinth.b);
        for (let k = 0; k < 6; k++) WF.push(0);
      }
      // facade from the ground floor to the roof
      WP.push(x0, floor, -y0, x1, floor, -y1, x1, top, -y1, x0, floor, -y0, x1, top, -y1, x0, top, -y0);
      const vf = (floor - top) / 3;
      WU.push(u0, vf, u1, vf, u1, 0, u0, vf, u1, 0, u0, 0);
      for (let k = 0; k < 6; k++) WC.push(col.r, col.g, col.b);
      for (let k = 0; k < 6; k++) WF.push(style);
      u += L;
    }
    const spread = {
      hue: street.facadeHueSpread,
      saturation: street.facadeSaturationSpread,
      lightness: street.facadeLightnessSpread,
    };
    const pitched = roofShape === GABLED_ROOF ? gabledRoof : hippedRoof;
    const faces = riseDm > 0 ? pitched(ring, riseDm / 10, street) : null;
    if (faces) {
      const slate = kind === 3 || (style === 0 && r() < street.slateRoofShare);
      const rc = new THREE.Color().setRGB(
        ...wallColour(slate ? SLATES : TILES, r, spread),
        THREE.SRGBColorSpace,
      );
      for (const face of faces) {
        // gable ends are walls: the wall colour, a plain texel of the facade
        const gable = isGable(face);
        for (let k = 1; k + 1 < face.length; k++)
          for (const [x, y, z] of [face[0], face[k], face[k + 1]]) {
            if (gable) {
              WP.push(x, top + z, -y);
              WU.push(PLAIN_U, PLAIN_V);
              WC.push(col.r, col.g, col.b);
              WF.push(style);
              continue;
            }
            RP.push(x, top + z, -y);
            RC.push(rc.r, rc.g, rc.b);
          }
      }
      return;
    }
    // flat roof, triangulated
    const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const rc = new THREE.Color().setRGB(
      ...wallColour([ROOFS[kind] || ROOFS[0]], r, { ...spread, hue: 0 }),
      THREE.SRGBColorSpace,
    );
    for (const t of tris) {
      for (const k of [t[0], t[2], t[1]]) {
        // normal pointing up after the Z = -y conversion
        RP.push(ring[k][0], top, -ring[k][1]);
        RC.push(rc.r, rc.g, rc.b);
      }
      // underside of a building over a passage, in the plinth colour
      if (lift)
        for (const k of t) {
          RP.push(ring[k][0], base, -ring[k][1]);
          RC.push(plinth.r, plinth.g, plinth.b);
        }
    }
  });
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(WP, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(WU, 2));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(WC, 3));
  wg.setAttribute('facade', new THREE.Float32BufferAttribute(WF, 1));
  wg.computeVertexNormals();
  const walls = new THREE.Mesh(wg, wallMaterial);
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(RP, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(RC, 3));
  rg.computeVertexNormals();
  const roofs = new THREE.Mesh(
    rg,
    weathered(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'ground'),
  );
  for (const m of [walls, roofs]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.renderOrder = 10;
  }
  return { walls, roofs };
}

/**
 * Outlines of the buildings (world metres) with their bounding boxes, for the collisions.
 * @param {import('../common/types.js').BuildingsData} data @returns {Footprint[]}
 */
function footprintsOf(data) {
  return data.b.map((b) => {
    const ring = [];
    for (let i = 5; i < b.length; i += 2) ring.push([b[i] / 10, b[i + 1] / 10]);
    return footprintOf(ring);
  });
}

/** An outline with its bounding box, for the collisions. @param {number[][]} ring @returns {Footprint} */
export function footprintOf(ring) {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  return { ring, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** distance from a point to the outline of a ring */
/** @param {number[][]} p @param {number} x @param {number} y */
function edgeDist(p, x, y) {
  let best = 1e18;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ax = p[j][0],
      ay = p[j][1],
      dx = p[i][0] - ax,
      dy = p[i][1] - ay;
    const L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    best = Math.min(best, (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2);
  }
  return Math.sqrt(best);
}
/** @param {number[][]} p @param {number} x @param {number} y */
function inside(p, x, y) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (
      p[i][1] > y !== p[j][1] > y &&
      x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
    )
      r = !r;
  }
  return r;
}

/**
 * Spatial grid of the footprints for the bus / building collisions.
 * OSM footprints sometimes spill over the roadway (covered passages, imprecise outlines):
 *  - buildings less than 3 m from the route of the line are ignored;
 *  - a building blocks the bus only if the bus goes more than 1 m into it.
 */
export class FootprintIndex {
  /** @param {Footprint[]} fps @param {import('../world/track.js').Track[]} tracks the routes of the players (#51) */
  constructor(fps, tracks) {
    this.C = 50;
    /** @type {Map<number, Footprint[]>} */
    this.cells = new Map();
    /** @type {Map<number, {x: number, y: number}[]>} points of the routes in each cell */
    const tp = new Map();
    for (const track of tracks)
      for (let i = 0; i < track.n; i++) {
        const point = { x: track.x[i], y: track.y[i] };
        const k = Math.floor(point.x / this.C) * 100000 + Math.floor(point.y / this.C);
        const cell = tp.get(k);
        if (cell) cell.push(point);
        else tp.set(k, [point]);
      }
    let skipped = 0;
    /** @type {Footprint[]} */
    const kept = [];
    for (const f of fps) {
      let near = false;
      for (let cx = Math.floor((f.x0 - 3) / this.C); cx <= Math.floor((f.x1 + 3) / this.C) && !near; cx++)
        for (let cy = Math.floor((f.y0 - 3) / this.C); cy <= Math.floor((f.y1 + 3) / this.C) && !near; cy++)
          for (const { x, y } of tp.get(cx * 100000 + cy) || []) {
            if (x < f.x0 - 3 || x > f.x1 + 3 || y < f.y0 - 3 || y > f.y1 + 3) continue;
            if (inside(f.ring, x, y) || edgeDist(f.ring, x, y) < 3) {
              near = true;
              break;
            }
          }
      if (near) skipped++;
      else kept.push(f);
    }
    this.add(kept);
    this.skipped = skipped;
  }

  /**
   * Footprints that stop the bus, with the tile they came with when it was loaded on the way (#149).
   * @param {Footprint[]} fps @param {string} [tile]
   */
  add(fps, tile) {
    for (const f of fps) {
      if (tile) f.tile = tile;
      for (let cx = Math.floor(f.x0 / this.C); cx <= Math.floor(f.x1 / this.C); cx++)
        for (let cy = Math.floor(f.y0 / this.C); cy <= Math.floor(f.y1 / this.C); cy++) {
          const k = cx * 100000 + cy;
          const cell = this.cells.get(k);
          if (cell) cell.push(f);
          else this.cells.set(k, [f]);
        }
    }
  }

  /** Forget the footprints of a tile loaded on the way (#149). @param {string} tile */
  remove(tile) {
    for (const [k, cell] of this.cells) {
      const kept = cell.filter((f) => f.tile !== tile);
      if (kept.length) this.cells.set(k, kept);
      else this.cells.delete(k);
    }
  }

  /** @param {number} x @param {number} y */
  hit(x, y) {
    const list = this.cells.get(Math.floor(x / this.C) * 100000 + Math.floor(y / this.C));
    if (!list) return false;
    for (const f of list) {
      if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) continue;
      if (f.openings && inOpening(f.openings, x, y, 0)) continue;
      if (inside(f.ring, x, y) && edgeDist(f.ring, x, y) > 1) return true;
    }
    return false;
  }

  /**
   * Whether a disc of radius `margin` centred at (x, y) touches a footprint: the pedestrian test (#205). It has
   * none of the 1 m tolerance of `hit`, which lets a bus graze imprecise outlines but would let a walker
   * through a wall.
   * @param {number} x @param {number} y @param {number} margin
   */
  hitWithin(x, y, margin) {
    const C = this.C;
    for (let cx = Math.floor((x - margin) / C); cx <= Math.floor((x + margin) / C); cx++)
      for (let cy = Math.floor((y - margin) / C); cy <= Math.floor((y + margin) / C); cy++)
        for (const f of this.cells.get(cx * 100000 + cy) || []) {
          if (x < f.x0 - margin || x > f.x1 + margin || y < f.y0 - margin || y > f.y1 + margin) continue;
          if (f.openings && inOpening(f.openings, x, y, margin)) continue;
          if (inside(f.ring, x, y) || edgeDist(f.ring, x, y) < margin) return true;
        }
    return false;
  }
}

// ------------------------------------------------------------------ trees (billboard sprites, a single draw call)
/** @param {Ground} hf @param {number[]} positions flat [x, y, ...] @param {SeasonLook} season */
function treeBillboards(hf, positions, season) {
  const VAR = 4,
    TW = 40,
    TH = 64;
  const atlas = shared('trees', () => {
    const { c, g } = canvas(TW * VAR, TH);
    const foliage = {
      dark: css(season.leafDark),
      middle: css(season.leafMiddle),
      light: css(season.leafLight),
      leaves: season.leaves,
      snow: snowOnTrees(),
    };
    for (let i = 0; i < VAR; i++) g.drawImage(tree(i + 1, foliage), i * TW, 0);
    return new THREE.CanvasTexture(c);
  });
  const n = positions.length / 2;
  const pool = new BillboardPool(atlas, VAR, Math.max(1, n));
  const r = rng(11 + Math.round(positions[0] ?? 0));
  for (let i = 0; i < n; i++) {
    const x = positions[i * 2],
      y = positions[i * 2 + 1];
    const s = 7 + r() * 5;
    pool.set(i, x, y, hf.h(x, y) - 0.3, s * 0.66, s, Math.floor(r() * VAR));
  }
  pool.show(n);
  pool.mesh.renderOrder = 12;
  return pool.mesh;
}

// ------------------------------------------------------------------ street lamps
/**
 * Kerb lines of tiles in world metres, flat [x0, y0, x1, y1, ...].
 * @param {Ground} ground @param {Map<string, TileData>} tiles
 */
function kerbLines(ground, tiles) {
  const out = [];
  for (const [key, tile] of tiles) {
    const [ox, oy] = tileOrigin(ground, key);
    for (const line of tile.kerbs) out.push(line.map((v, k) => (k % 2 ? oy : ox) + v / 10));
  }
  return out;
}

/** Pool of light on the ground under a street light: bright in the middle, fading to the edge. */
function poolTexture() {
  const { c, g } = canvas(32, 32);
  const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.5)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/**
 * Materials of the street lights at night (#89): the lit lamp head, the cone of light below it and the
 * pool of light on the ground, shared by every tile.
 * @type {{head: THREE.MeshLambertMaterial, cone: THREE.MeshBasicMaterial, pool: THREE.MeshBasicMaterial} | null}
 */
let lampMaterials = null;
/** @param {import('../settings/settings.js').Settings['lights']} lights */
function lampLook(lights) {
  lampMaterials ??= {
    head: new THREE.MeshLambertMaterial({
      color: '#4a4f57',
      emissive: lights.lampColor,
      emissiveIntensity: 0,
    }),
    cone: new THREE.MeshBasicMaterial({
      color: lights.lampColor,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
    pool: new THREE.MeshBasicMaterial({
      color: lights.lampColor,
      map: shared('lampPool', poolTexture),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  };
  return lampMaterials;
}

/** @type {THREE.BufferGeometry | null} */
let coneGeometry = null;
/**
 * Cone of light under a lamp head, open at both ends, its top at the origin, widening down to the ground;
 * bright at the top, fading to nothing on the ground.
 * @param {import('../settings/settings.js').Settings['lights']} lights
 */
function lightCone(lights) {
  if (coneGeometry) return coneGeometry;
  const height = lights.lampHeight - 0.3;
  const cone = new THREE.CylinderGeometry(0.25, lights.lampPoolRadius, height, 12, 1, true).translate(
    0,
    -height / 2,
    0,
  );
  const position = cone.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let k = 0; k < position.count; k++) {
    const bright = 1 + position.getY(k) / height;
    colors.set([bright, bright, bright], k * 3);
  }
  cone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  coneGeometry = cone;
  return cone;
}

/**
 * Street lights of a tile (#55, #89): a pole with its lamp head, the cone of light under it and the pool
 * of light on the ground, both shown at night.
 * @param {Ground} ground @param {number[]} places flat [x, y, ...] world metres
 * @param {import('../settings/settings.js').Settings['lights']} lights
 */
function streetLamps(ground, places, lights) {
  const group = new THREE.Group();
  const n = places.length / 2;
  if (!n) return group;
  const look = lampLook(lights);
  const pole = new THREE.BoxGeometry(0.18, lights.lampHeight, 0.18).translate(0, lights.lampHeight / 2, 0);
  const head = new THREE.BoxGeometry(0.7, 0.22, 0.4).translate(0, lights.lampHeight, 0);
  const pool = new THREE.CircleGeometry(lights.lampPoolRadius, 16).rotateX(-Math.PI / 2);
  const poles = new THREE.InstancedMesh(pole, new THREE.MeshLambertMaterial({ color: '#4a4f57' }), n);
  const heads = new THREE.InstancedMesh(head, look.head, n);
  const cones = new THREE.InstancedMesh(lightCone(lights), look.cone, n);
  const pools = new THREE.InstancedMesh(pool, look.pool, n);
  cones.renderOrder = 20;
  pools.renderOrder = 13;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const x = places[i * 2],
      y = places[i * 2 + 1],
      z = ground.h(x, y);
    matrix.makeTranslation(x, z, -y);
    poles.setMatrixAt(i, matrix);
    heads.setMatrixAt(i, matrix);
    matrix.makeTranslation(x, z + lights.lampHeight - 0.15, -y);
    cones.setMatrixAt(i, matrix);
    matrix.makeTranslation(x, z + 0.06, -y);
    pools.setMatrixAt(i, matrix);
  }
  group.add(poles, heads, cones, pools);
  return group;
}

// ------------------------------------------------------------------ stops
/**
 * True when a building stands where the shelter would go: some streets of the route have a sidewalk too
 * narrow for it (or none in OSM), and the stop then only gets its pole.
 * @param {Footprint[]} footprints @param {import('./kerb.js').StopPlace} place
 */
function shelterBlocked(footprints, place) {
  const probes = shelterProbes(place);
  return footprints.some(
    (f) =>
      place.shelterX > f.x0 - 4 &&
      place.shelterX < f.x1 + 4 &&
      place.shelterY > f.y0 - 4 &&
      place.shelterY < f.y1 + 4 &&
      probes.some(([x, y]) => inside(f.ring, x, y)),
  );
}

/**
 * @param {Ground} hf @param {import('./kerb.js').StopPlace[]} places @param {boolean[]} blocked
 * @param {{id: string, color: string, text_color: string}} line
 */
function stops(hf, places, blocked, line) {
  const grp = new THREE.Group();
  const sh = NEAREST(new THREE.CanvasTexture(shelter()));
  const po = NEAREST(new THREE.CanvasTexture(stopPole(line)));
  const shMat = new THREE.MeshLambertMaterial({
    map: sh,
    transparent: true,
    alphaTest: 0.1,
    side: THREE.DoubleSide,
  });
  const poMat = new THREE.MeshLambertMaterial({
    map: po,
    transparent: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  const roofMat = new THREE.MeshLambertMaterial({ color: '#2c3038' });
  places.forEach((place, i) => {
    const h = place.h;
    const x = place.shelterX,
      y = place.shelterY,
      z = hf.h(x, y);
    const g = new THREE.Group();
    g.position.set(x, z, -y);
    g.rotation.y = h; // local frame: +X = direction of travel, +Z = right (away from the kerb), origin mid-shelter
    const back = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.1), shMat); // back wall, outer side
    back.position.set(0, 1.55, 0.9);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.15, 2.0), roofMat);
    roof.position.set(0, 3.05, 0);
    roof.castShadow = true;
    const pole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.4), poMat); // pole, facing the incoming bus
    pole.position.set(3.2, 1.7, -0.7); // near the kerb
    pole.rotation.y = Math.PI / 2;
    if (blocked[i]) g.add(pole);
    else g.add(back, roof, pole);
    grp.add(g);
  });
  return grp;
}

/** Look of the tram shelters, shared by every tile: the back wall of the bus shelters and their roof. */
let tramShelterLook = /** @type {{wall: THREE.Material, roof: THREE.Material} | null} */ (null);

/**
 * The shelters of the tram platforms of one tile (#187), in two draw calls: back walls and roofs.
 * @param {Ground} hf @param {{platforms?: number[][], rails?: number[][], bridge_rails?: number[][], poles?: number[][]}} tile
 * @param {number[]} origin tile origin (m) @param {import('../settings/settings.js').Settings['trams']} p
 * @returns {THREE.Group | null} null when the tile has no shelter
 */
function tramShelters(hf, tile, origin, p) {
  const [ox, oy] = origin;
  const rails = [...(tile.rails ?? []), ...(tile.bridge_rails ?? [])].map((r) => worldPoints(r, ox, oy));
  const poles = (tile.poles ?? []).map(([x, y]) => [ox + x / 10, oy + y / 10]);
  const places = (tile.platforms ?? []).flatMap((ring) =>
    platformShelters(worldPoints(ring, ox, oy), rails, poles, p),
  );
  if (!places.length) return null;
  tramShelterLook ??= {
    wall: new THREE.MeshLambertMaterial({
      map: NEAREST(new THREE.CanvasTexture(shelter())),
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    }),
    roof: new THREE.MeshLambertMaterial({ color: '#2c3038' }),
  };
  const wallGeometry = new THREE.PlaneGeometry(p.shelterLength - 0.2, p.shelterHeight);
  wallGeometry.translate(0, p.shelterHeight / 2, p.shelterDepth / 2);
  const roofGeometry = new THREE.BoxGeometry(p.shelterLength, 0.15, p.shelterDepth);
  roofGeometry.translate(0, p.shelterHeight, 0);
  const walls = new THREE.InstancedMesh(wallGeometry, tramShelterLook.wall, places.length);
  const roofs = new THREE.InstancedMesh(roofGeometry, tramShelterLook.roof, places.length);
  roofs.castShadow = true;
  const matrix = new THREE.Matrix4();
  places.forEach(({ x, y, heading }, k) => {
    // local frame of the bus shelters: +X along, +Z right (back wall), on top of the platform
    matrix.makeRotationY(heading).setPosition(x, hf.h(x, y) + p.platformHeight, -y);
    walls.setMatrixAt(k, matrix);
    roofs.setMatrixAt(k, matrix);
  });
  // culled as a whole: the sphere around every instance, not around the model at the origin
  walls.computeBoundingSphere();
  roofs.computeBoundingSphere();
  const group = new THREE.Group();
  group.add(walls, roofs);
  return group;
}

/**
 * Mean of the corners of a building ring of a tile (dm, relative to the tile origin `ox`, `oy` in dm), in m.
 * @param {number[]} ring @param {number} ox @param {number} oy @returns {[number, number]}
 */
function ringCentre(ring, ox, oy) {
  let x = 0,
    y = 0;
  for (let k = 0; k + 1 < ring.length; k += 2) {
    x += ring[k];
    y += ring[k + 1];
  }
  const n = ring.length / 2;
  return [(ox + x / n) / 10, (oy + y / n) / 10];
}

/**
 * Buildings (clipped off the carriageway) and trees (off roads and buildings) of all tiles, in the world
 * frame: buildings as BuildingsData records in decimetres, trees as flat [x, y, ...] in metres.
 * @param {Ground} ground @param {Map<string, TileData>} tiles
 * @param {import('./landmarks.js').LandmarksData | null} [landmarks] drawn by hand: their buildings are left out
 */
function tileObjects(ground, tiles, landmarks = null) {
  /** @type {import('../common/types.js').BuildingsData} */
  const out = { attribution: '', b: [], trees: [] };
  /** @type {import('../common/types.js').BuildingsData} parts of buildings over the passages */
  const over = { attribution: '', b: [], trees: [] };
  /** @type {number[]} height of each part of `over` above the ground (m) */
  const lifts = [];
  /** @type {number[]} */
  const trees = [];
  const ix = ground.index;
  for (const [key, tile] of tiles) {
    const [ti, tj] = key.split('_').map(Number);
    const ox = (ix.x0 + ti * ix.size) * 10,
      oy = (ix.y0 + tj * ix.size) * 10;
    for (const [h, kind, style, rise, roof, ...ring] of tile.buildings) {
      // a landmark drawn by hand replaces the building of the data (#16)
      if (landmarks && skips(landmarks, ...ringCentre(ring, ox, oy))) continue;
      out.b.push([h, kind, style, rise, roof, ...ring.map((v, k) => v + (k % 2 ? oy : ox))]);
    }
    for (const [h, kind, style, rise, roof, base, ...ring] of tile.lintels ?? []) {
      over.b.push([h, kind, style, rise, roof, ...ring.map((v, k) => v + (k % 2 ? oy : ox))]);
      lifts.push(base / 10);
    }
    for (let k = 0; k + 1 < tile.trees.length; k += 2)
      trees.push((tile.trees[k] + ox) / 10, (tile.trees[k + 1] + oy) / 10);
  }
  return { buildings: out, trees, over, lifts };
}

// ------------------------------------------------------------------ assembly
/**
 * @param {THREE.Scene} scene @param {Ground} hf
 * @param {{map: import('../common/types.js').MapData | null, tiles: Map<string, TileData>, stops: import('./kerb.js').StopPlace[], guides: import('./guidance.js').GuidanceLine[], line: import('../common/types.js').LineData, streets: import('./lamps.js').BuiltUpStreets, landmarks: import('./landmarks.js').LandmarksData | null, railways: import('./railway.js').RailwaysData | null, roadside: import('./roadside.js').RoadsideData | null, roads: import('../common/types.js').RoadsData}} data
 * @param {import('../world/track.js').Track[]} tracks the route of each player, with its guidance line in `data.guides` (#51)
 * @param {import('../settings/settings.js').Settings} settings
 * @param {SeasonLook} season landscape of the date of the game (#70)
 */
export function buildWorld(scene, hf, data, tracks, settings, season) {
  const street = settings.world;
  const { lights } = settings;
  const coarse = terrainCoarse(hf, season, settings.seasons, settings.tiles);
  scene.add(coarse.mesh);
  const textured = hf.bounds;
  const groundMap = groundTexture(data.map, textured, season);
  const groundMaterial = weathered(new THREE.MeshLambertMaterial({ map: groundMap }), 'ground');
  const farMaterial = farWater(weathered(new THREE.MeshLambertMaterial({ map: groundMap }), 'ground'));
  // tiles loaded on the way beyond the map texture (#149): the land colour of the season, like the far terrain
  const plainMaterial = weathered(new THREE.MeshLambertMaterial({ color: css(season.land) }), 'ground');
  /** @param {string} key @param {THREE.Material} [mapped] the material where the texture reaches */
  const materialOf = (key, mapped = groundMaterial) => {
    const [x0, y0] = tileOrigin(hf, key);
    const inside =
      x0 >= textured.x0 && y0 >= textured.y0 && x0 + ix.size <= textured.x1 && y0 + ix.size <= textured.y1;
    return inside ? mapped : plainMaterial;
  };
  const ix = hf.index;
  /** seed of the facades of a tile, from its place: the same look whatever the order the tiles load in */
  const seedOf = (/** @type {string} */ key) => {
    const [i, j] = key.split('_').map(Number);
    return 3 + i * 1009 + j * 7;
  };
  const tiles = [...data.tiles.keys()].map((key) => {
    const [x0, y0] = tileOrigin(hf, key);
    return { key, rect: { x0, y0, x1: x0 + ix.size, y1: y0 + ix.size } };
  });
  /**
   * What the train tracks of a tile are drawn on: the ground, its roads and the tram tracks around.
   * @param {string} key @returns {import('./railwayGeometry.js').RailwayGround}
   */
  const railwayGround = (key) => {
    const [i, j] = key.split('_').map(Number);
    /** @type {number[][][]} */
    const trams = [];
    for (const di of [-1, 0, 1])
      for (const dj of [-1, 0, 1]) {
        const near = `${i + di}_${j + dj}`;
        const [ox, oy] = tileOrigin(hf, near);
        for (const rail of data.tiles.get(near)?.rails ?? []) trams.push(worldPoints(rail, ox, oy));
      }
    const tramHalf = settings.trams.trackBedWidth / 2,
      pierHalf = settings.railway.bedWidth / 2;
    return {
      h: (x, y) => hf.h(x, y),
      onRoad: (x, y) => hf.onRoad(x, y),
      keepClear: (x, y) => hf.onRoad(x, y) || nearLines(trams, x, y, tramHalf + street.pierClearance),
      waterLevel: (x, y) => hf.waterLevel(x, y),
      pierBlocked: (x, y) =>
        pierOnRoad(hf, x, y, pierHalf, street.pierClearance) ||
        hf.tunnelBelow(x, y, pierHalf + street.pierClearance) !== null ||
        nearLines(trams, x, y, tramHalf + pierHalf + street.pierClearance),
    };
  };
  /** The train tracks of a tile and its neighbours. @param {string} key @returns {number[][][]} [x, y, z] (m) */
  const trainTracksAround = (key) => {
    const [i, j] = key.split('_').map(Number);
    return [-1, 0, 1].flatMap((di) =>
      [-1, 0, 1].flatMap((dj) => {
        const near = `${i + di}_${j + dj}`;
        const origin = tileOrigin(hf, near);
        return (data.railways?.tiles[near] ?? []).map((record) =>
          samplesOf(record, origin, Infinity).map(({ x, y, z }) => [x, y, z]),
        );
      }),
    );
  };
  /** the parked cars drawn, by tile @type {Map<string, THREE.Object3D>} */
  const parkedMeshes = new Map();
  /** the signs and the parked cars drawn, by tile @type {Map<string, THREE.Group>} */
  const roadsides = new Map();
  /** The parked cars of a tile, added to its group. @param {string} key @param {THREE.Group} group */
  const drawParkedCars = (key, group) => {
    parkedMeshes.delete(key);
    if (!data.roadside) return;
    const cars = parkedCarMeshes(hf, parkedCars(data.roadside, ix, key), settings.traffic, street.kerbHeight);
    if (!cars) return;
    group.add(cars);
    parkedMeshes.set(key, cars);
  };
  /** The road signs and the parked cars of a tile (#80). @param {string} key */
  const roadsideOf = (key) => {
    const group = new THREE.Group();
    if (!data.roadside) return group;
    const signs = signMesh(hf, roadSigns(data.roadside, ix, key), data.roadside.names, settings.roadside);
    if (signs) group.add(signs);
    drawParkedCars(key, group);
    roadsides.set(key, group);
    return group;
  };
  const wire = new ContactWire(hf, data.tiles, settings.trams);
  const tileSet = new TileSet(
    scene,
    tiles,
    (key) => terrainTileLight(hf, key, materialOf(key, farMaterial), settings.tiles.lightGroundStep),
    (key) => {
      const tile = /** @type {TileData} */ (data.tiles.get(key));
      const one = new Map([[key, tile]]);
      const objects = tileObjects(hf, one, data.landmarks);
      const streets = new THREE.Group();
      const trainTracks = trainTracksAround(key);
      streets.add(
        roadSurface(hf, one, street),
        sidewalks(hf, one, street),
        streetDetails(hf, one, street),
        tramway(
          hf,
          [
            {
              origin: tileOrigin(hf, key),
              rails: tile.rails ?? [],
              bridgeRails: tile.bridge_rails ?? [],
              platforms: tile.platforms ?? [],
              poles: tile.poles ?? [],
            },
          ],
          settings.trams,
          street.roadLift + street.markingLift,
          wire,
          (x, y) => nearestTrackHeight(trainTracks, x, y, settings.trams.platformTrackReach),
        ),
        streetLamps(hf, data.streets.keep(placesAlong(kerbLines(hf, one), lights.lampSpacing)), lights),
      );
      const trains = railway(
        railwayGround(key),
        data.railways?.tiles[key],
        tileOrigin(hf, key),
        settings.railway,
        settings.trams.gauge,
        { road: street.roadLift + street.markingLift, sidewalk: street.kerbHeight + street.markingLift },
        season.land,
      );
      if (trains) streets.add(trains);
      const shelters = tramShelters(hf, tile, tileOrigin(hf, key), settings.trams);
      if (shelters) streets.add(shelters);
      const houses = buildings(hf, objects.buildings, seedOf(key), walls(lights), street);
      const block = new THREE.Group();
      block.add(houses.walls, houses.roofs);
      if (objects.over.b.length) {
        const above = buildings(hf, objects.over, seedOf(key), walls(lights), street, objects.lifts);
        block.add(above.walls, above.roofs);
      }
      if (tile.portals?.length) streets.add(tunnelMouths(hf, key, tile.portals, settings.tunnels));
      if (tile.tunnels?.length) streets.add(tunnelInteriors(hf, key, tile.tunnels, settings.tunnels));
      if (tile.terraces?.length)
        streets.add(retainingWalls(hf, key, tile.terraces, tile.rails ?? [], street, settings.tunnels));
      if (tile.barriers?.length) streets.add(crashBarriers(hf, key, tile.barriers, street));
      return {
        fineGround: terrainTile(hf, key, tile, materialOf(key), street),
        streets,
        trees: treeBillboards(hf, objects.trees, season),
        buildings: block,
        roadside: roadsideOf(key),
      };
    },
    settings.tiles,
  );
  scene.add(bridges(hf, hf.decks, street));
  const water = waterSurface(hf, data.tiles, settings.water);
  scene.add(water, quayWalls(hf, data.tiles, settings.water));
  const routes = tracks.map((track, k) => routeStrip(hf, track, data.guides[k]));
  for (const route of routes) scene.add(route);
  // collisions need every building from the start, drawn or not: their outlines are light
  const footprints = footprintsOf(tileObjects(hf, data.tiles, data.landmarks).buildings);
  // the landmarks are drawn whole from the start and stand for buildings left out of the tiles (#324)
  if (data.landmarks)
    for (const { ring, openings } of landmarkWalls(data.landmarks, data.roads, settings.landmarks))
      footprints.push({ ...footprintOf(ring), openings });
  const index = new FootprintIndex(footprints, tracks);
  /** @type {Map<string, THREE.Group>} bridges and water of the tiles loaded on the way */
  const extras = new Map();
  const landmarks = data.landmarks
    ? buildLandmarks(
        scene,
        hf,
        data.landmarks,
        settings.landmarks,
        settings.monuments,
        settings.stadium,
        settings.gates,
        settings.halls,
        settings.shells,
        settings.composites,
        settings.castles,
        settings.churches,
        settings.mansions,
      )
    : null;
  const blocked = data.stops.map((place) => shelterBlocked(footprints, place));
  scene.add(stops(hf, data.stops, blocked, data.line));
  // every street light, for the few real lights that follow the bus at night
  const lampPlaces = data.streets.keep(placesAlong(kerbLines(hf, data.tiles), lights.lampSpacing));
  const lamps = new PlaceGrid(lampPlaces, 100);
  return {
    /** the guidance strip of each player's route */
    routes,
    lamps,
    landmarks,
    /**
     * Night level of the street lights and the windows, 0 (day) to 1 (night).
     * @param {number} level
     */
    setNight(level) {
      walls(lights).emissiveIntensity = level * lights.windowGlow;
      const look = lampLook(lights);
      look.head.emissiveIntensity = level;
      look.cone.opacity = level * lights.lampConeGlow;
      look.pool.opacity = level * lights.lampPoolGlow;
      look.cone.visible = look.pool.visible = level > 0.01;
    },
    index,
    water: water.material,
    shelters: blocked.map((b) => !b),
    tiles: tileSet,
    /** Stop drawing a parked car driven away (arcade mode). @param {{x: number, y: number}} car */
    hideParkedCar: (car) => [...parkedMeshes.values()].some((group) => hideParkedCar(group, car)),
    /** Draw the parked cars of a tile again, once those taken are back; a tile not drawn yet will show them. @param {string} key */
    redrawParkedCars(key) {
      const group = roadsides.get(key);
      if (!group) return;
      const old = parkedMeshes.get(key);
      if (old) {
        group.remove(old);
        for (const mesh of /** @type {THREE.InstancedMesh[]} */ (old.children)) {
          mesh.geometry.dispose();
          mesh.dispose();
        }
      }
      drawParkedCars(key, group);
    },
    /** height of the contact wire of the trams above the rails @param {number} x @param {number} y */
    wireAt: (x, y) => wire.height(x, y),
    /**
     * A tile loaded on the way (#149), already added to the ground: its ground, streets and buildings by
     * distance, its bridges, water and collisions at once.
     * @param {string} key @param {TileData} tile
     */
    addTile(key, tile) {
      if (data.tiles.has(key)) return;
      data.tiles.set(key, tile);
      const [x0, y0] = tileOrigin(hf, key);
      tileSet.add(key, { x0, y0, x1: x0 + ix.size, y1: y0 + ix.size });
      const one = new Map([[key, tile]]);
      const group = new THREE.Group();
      const decks = hf.parts.get(key)?.decks ?? [];
      if (decks.length) group.add(bridges(hf, decks, street));
      if (tile.water.length) {
        const surface = waterSurface(hf, one, settings.water);
        surface.material.dispose();
        surface.material = water.material;
        group.add(surface, quayWalls(hf, one, settings.water));
      }
      scene.add(group);
      extras.set(key, group);
      index.add(footprintsOf(tileObjects(hf, one, data.landmarks).buildings), key);
      coarse.update(key);
    },
    /** Forget a tile loaded on the way, once far (#149). @param {string} key */
    removeTile(key) {
      const group = extras.get(key);
      if (!group) return;
      scene.remove(group);
      group.traverse((child) => {
        const mesh = /** @type {THREE.Mesh} */ (child);
        if (mesh.geometry) mesh.geometry.dispose();
      });
      extras.delete(key);
      // the ground still holds the tile here: it forgets it just after
      coarse.update(key, true);
      tileSet.remove(key);
      index.remove(key);
      data.tiles.delete(key);
      parkedMeshes.delete(key);
      roadsides.delete(key);
    },
  };
}
