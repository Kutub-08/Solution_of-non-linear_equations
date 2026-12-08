/**
 * Post-run metrics shared by the table, comparison view, and report.
 *
 * True error requires a known reference root. Convergence order is estimated
 * from three consecutive true errors; it is an empirical diagnostic, not a
 * proof of the method's asymptotic order.
 */

import { isFiniteNumber } from './util.js';

/**
 * Absolute error against a reference root.
 * @param {number|null} approximation computed root
 * @param {number|null} trueRoot reference root
 * @returns {number|null} absolute error, or null when unavailable
 */
export function trueError(approximation, trueRoot) {
  if (!isFiniteNumber(approximation) || !isFiniteNumber(trueRoot)) return null;
  const error = Math.abs(approximation - trueRoot);
  return Number.isFinite(error) ? error : null;
}

/**
 * Compute percentage error against a reference root.
 * @param {number|null} approximation computed root
 * @param {number|null} trueRoot reference root
 * @returns {number|null} percentage error, or null when unavailable or undefined
 */
export function percentageError(approximation, trueRoot) {
  const absolute = trueError(approximation, trueRoot);
  if (absolute === null || trueRoot === 0) return null;
  const value = (absolute / Math.abs(trueRoot)) * 100;
  return Number.isFinite(value) ? value : null;
}

/**
 * Estimate the empirical convergence order from true errors.
 *
 * For three consecutive errors e0, e1, e2 the estimate is
 *
 *   p = log(e2 / e1) / log(e1 / e0)
 *
 * The result is the median of the valid tail estimates. Estimates are rejected
 * when errors are not strictly decreasing, when a ratio is at machine-noise
 * level, or when the computed order is outside a plausible range. This is a
 * diagnostic only: early iterations, repeated roots, and residual noise can
 * distort the estimate.
 * @param {object[]} records iteration records
 * @param {number|null} referenceRoot known root, or null
 * @param {{tail?: number}} [options] estimation options
 * @returns {{order: number|null, samples: number, note: string}} estimate
 */
export function estimateConvergenceOrder(records, referenceRoot, options = {}) {
  if (!isFiniteNumber(referenceRoot)) {
    return {
      order: null,
      samples: 0,
      note: 'A reference root is required for an empirical order estimate.'
    };
  }

  const errors = [];
  for (const record of records) {
    if (!record || !isFiniteNumber(record.x)) continue;
    const error = Math.abs(record.x - referenceRoot);
    if (Number.isFinite(error) && error > 0) errors.push(error);
  }

  const estimates = [];
  for (let index = 2; index < errors.length; index += 1) {
    const e0 = errors[index - 2];
    const e1 = errors[index - 1];
    const e2 = errors[index];
    if (!(e0 > e1 && e1 > e2)) continue;

    const denominator = Math.log(e1 / e0);
    if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-12) continue;

    const order = Math.log(e2 / e1) / denominator;
    if (Number.isFinite(order) && order > 0.05 && order < 10) {
      estimates.push(order);
    }
  }

  if (estimates.length === 0) {
    return {
      order: null,
      samples: 0,
      note: 'Not enough strictly decreasing true errors for an order estimate.'
    };
  }

  const tailSize = Math.max(1, Math.min(options.tail ?? 5, estimates.length));
  const tail = estimates.slice(-tailSize).sort((left, right) => left - right);
  const order = tail[Math.floor(tail.length / 2)];

  return {
    order,
    samples: estimates.length,
    note:
      'Median of the last ' +
      tailSize +
      ' valid error-triple estimates; empirical values can be distorted by early transients and round-off.'
  };
}
