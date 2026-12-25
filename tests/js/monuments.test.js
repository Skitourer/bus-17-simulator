// @ts-check
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COVERS, WALLS, buildMonuments, insideMonument } from '../../src/hd2d/monuments.js';
import { parseSettings } from '../../src/settings/settings.js';
import game from '../../src/settings/game.json';
import landmarks from '../../data/grenoble/landmarks.json';

describe('insideMonument', () => {
  const blocks = [
    {
      style: 'stone',
      ring: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      height: 8,
      roof: /** @type {const} */ ('flat'),
      rise: 0,
      cover: 'slate',
      spire: 0,
    },
  ];

  it('finds the buildings of the data standing in a hand-drawn building', () => {
    expect(insideMonument(blocks, 5, 5)).toBe(true);
    expect(insideMonument(blocks, 15, 5)).toBe(false);
    expect(insideMonument([], 5, 5)).toBe(false);
  });
});

describe('buildMonuments (#127)', () => {
  const settings = parseSettings(game).monuments;
  const ground = /** @type {import('../../src/hd2d/ground.js').Ground} */ (
    /** @type {unknown} */ ({ h: () => 0 })
  );

  afterEach(() => vi.unstubAllGlobals());

  it('knows every material named in the data', () => {
    for (const b of landmarks.monuments) {
      if (b.style !== 'shelter') expect(WALLS).toHaveProperty(b.style);
      if (b.foot) expect(WALLS).toHaveProperty(b.foot.style);
      expect(COVERS).toHaveProperty(b.cover);
    }
  });

  it('draws the foot, the walls and the roof of a tower each in its own colour', () => {
    const context = { fillRect: () => {}, fillStyle: '' };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const ring = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    const foot = { style: 'stone', height: 14 };
    const tower = { style: 'brick', ring, height: 27, roof: /** @type {const} */ ('flat'), rise: 0 };
    const group = buildMonuments(ground, [{ ...tower, cover: 'tile', spire: 4, foot }], settings);
    const drawn = group.children.map((child) => {
      const mesh = /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>} */ (child);
      mesh.geometry.computeBoundingBox();
      const box = /** @type {THREE.Box3} */ (mesh.geometry.boundingBox);
      return ['#' + mesh.material.color.getHexString(), box.min.y, box.max.y];
    });
    expect(drawn).toEqual([
      [settings.stone, -0.5, 14],
      [settings.brick, 14, 27],
      [settings.tile, 27, 31],
    ]);
  });
});
