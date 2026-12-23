/**
 * Place of the messages on the compact HUD of a phone: in the left column, under the panel of the next stop,
 * so that they never cover the road ahead nor the touch buttons.
 */

/** @typedef {{left: number, right: number, top: number, bottom: number}} Box */

/**
 * Top left corner of the messages (px): under every `panel` of the left column that shows, and in a cab view
 * on the right of the left `mirror`, which stays readable.
 * @param {readonly Box[]} panels shown panels, the first gives the left edge unless it touches the screen edge @param {Box | null} mirror
 * @param {number} gap px, between the messages and what they sit next to
 * @returns {{x: number, y: number}}
 */
export function messagesCorner(panels, mirror, gap) {
  const x = Math.max(panels[0]?.left || gap, mirror ? mirror.right + gap : 0);
  const y = Math.max(0, ...panels.map((panel) => panel.bottom)) + gap;
  return { x, y };
}
