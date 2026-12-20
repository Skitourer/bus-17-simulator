// @ts-check
/**
 * Wet and snowy city surfaces (#78): the ground, street and roof materials get a few shader lines that
 * whiten the faces turned to the sky in snow, and darken the surfaces with a sheen of the sky in rain. The
 * weather is set once before the world is built, so its amounts are compiled in as constants.
 */
import * as THREE from 'three';

/** @typedef {import('./weather.js').SurfaceLook} SurfaceLook */
/** @typedef {'ground' | 'road'} SurfaceKind */

/** @type {SurfaceLook | null} */
let look = null;

/** The weather of the surfaces of the world about to be built; null keeps them dry. @param {SurfaceLook | null} value */
export function setSurfaceLook(value) {
  look = value;
}

/** Snow on the trees of the day: its colour and the share of the upper edges it covers, null when none. */
export function snowOnTrees() {
  return look && look.snow > 0 && look.treeSnow > 0
    ? { colour: look.snowColor, share: look.snow * look.treeSnow }
    : null;
}

/** @param {number} x a GLSL float literal */
const float = (x) => x.toFixed(4);

/**
 * The material, dry or made wet or snowy by the weather of the game: the ground and the roofs take the full
 * snow cover, the streets less (the traffic clears them). Only for a material without its own shader patch.
 * @template {THREE.MeshLambertMaterial} M @param {M} material @param {SurfaceKind} kind @returns {M}
 */
export function weathered(material, kind) {
  if (!look || (look.snow === 0 && look.wet === 0)) return material;
  const { snow, wet } = look;
  const cover = snow * (kind === 'road' ? look.roadSnow : 1);
  const colour = new THREE.Color(look.snowColor);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSkyward;\nvarying vec2 vGroundPlace;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vSkyward = abs(normalize(mat3(modelMatrix) * objectNormal).y);\n' +
          '  vGroundPlace = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSkyward;\nvarying vec2 vGroundPlace;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + coverChunk(cover, colour, wet))
      .replace(
        '#include <opaque_fragment>',
        sheenChunk(kind === 'road' ? wet : 0) + '\n#include <opaque_fragment>',
      );
  };
  material.customProgramCacheKey = () => `weather-${kind}`;
  return material;
}

/**
 * Snow on the faces turned to the sky, in pixel patches of uneven depth, and the darker wet surfaces.
 * @param {number} cover 0..1 @param {THREE.Color} colour @param {number} wet 0..1
 */
function coverChunk(cover, colour, wet) {
  if (!look) return '';
  const lines = [];
  if (cover > 0)
    lines.push(
      `{ vec2 cell = floor(vGroundPlace / ${float(look.patchSize)});`,
      '  float thin = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);',
      `  float depth = ${float(cover)} * (1.0 - ${float(look.patchShare)} * thin);`,
      `  float up = smoothstep(${float(look.skywardFrom)}, ${float(look.skywardFull)}, vSkyward);`,
      `  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${float(colour.r)}, ${float(colour.g)}, ${float(colour.b)}), up * depth); }`,
    );
  if (wet > 0) lines.push(`diffuseColor.rgb *= ${float(1 - wet * (1 - look.wetDarken))};`);
  return lines.join('\n');
}

/**
 * The sky mirrored in the wet streets at grazing angles (grass and soil do not shine): the colour of the fog, which follows the
 * horizon of the sky by day and goes dark at night, so the lamp pools stand out on the wet asphalt.
 * @param {number} wet 0..1
 */
function sheenChunk(wet) {
  if (!look || wet === 0) return '';
  return [
    '#ifdef USE_FOG',
    '{ float facing = abs(dot(normalize(vViewPosition), normal));',
    `  float sheen = ${float(wet * look.wetGloss)} * pow(1.0 - facing, ${float(look.glossPower)}) * vSkyward;`,
    '  outgoingLight = mix(outgoingLight, fogColor, sheen); }',
    '#endif',
  ].join('\n');
}
