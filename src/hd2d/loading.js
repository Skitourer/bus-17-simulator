// @ts-check
/**
 * Loading percentage of a game (#201): each stage of the loading (data files, tiles, other lines, world)
 * weighs a share of the whole; the percentage grows with the stages done and never goes back.
 * Pure logic: the screen is passed in.
 */

/** Stages of the loading, in their order. */
export const LOADING_STAGES = /** @type {const} */ (['data', 'tiles', 'lines', 'world']);

/** @typedef {typeof LOADING_STAGES[number]} LoadingStage */

export class LoadProgress {
  /**
   * @param {Record<LoadingStage, number>} weights share of each stage (any unit: they are normalised)
   * @param {(percent: number) => void} show draws the whole percentage, 0 to 100
   */
  constructor(weights, show) {
    const total = LOADING_STAGES.reduce((sum, stage) => sum + weights[stage], 0);
    if (!(total > 0)) throw new Error('loading weights must add up to more than 0');
    this.weights = weights;
    this.total = total;
    this.show = show;
    this.percent = 0;
  }

  /**
   * Part of a stage done: the stages before it count as done.
   * @param {LoadingStage} stage @param {number} done @param {number} count items of the stage (0: done)
   */
  step(stage, done, count) {
    const before = LOADING_STAGES.slice(0, LOADING_STAGES.indexOf(stage));
    const reached = before.reduce((sum, s) => sum + this.weights[s], 0);
    const part = count > 0 ? Math.min(1, Math.max(0, done / count)) : 1;
    const percent = Math.floor((100 * (reached + this.weights[stage] * part)) / this.total);
    if (percent <= this.percent) return;
    this.percent = percent;
    this.show(percent);
  }

  /**
   * A promise that counts in its stage when it settles.
   * @template T @param {LoadingStage} stage @param {Promise<T>[]} promises @returns {Promise<T>[]}
   */
  track(stage, promises) {
    let done = 0;
    const count = () => this.step(stage, ++done, promises.length);
    return promises.map((promise) => promise.finally(count));
  }
}
