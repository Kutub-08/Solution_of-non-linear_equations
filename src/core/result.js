/**
 * Uniform final-result construction.
 *
 * Every algorithm returns the same shape so the UI, export layer, and
 * comparison view do not need method-specific branches. Unavailable values are
 * `null`; the UI renders them as "N/A".
 */

import { isConvergedReason } from './records.js';
import { estimateConvergenceOrder, trueError as computeTrueError } from './metrics.js';
import { terminationMessage } from './stopping.js';

/**
 * Build a final run result.
 * @param {object} options result fields
 * @param {string} options.method canonical method id
 * @param {string} options.reason termination reason
 * @param {object[]} options.records all yielded iteration records
 * @param {{f: number, fprime: number}} options.evals evaluation counts
 * @param {number} options.elapsedMs active computation time in milliseconds
 * @param {object|null} options.stopping resolved stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @param {object|null} [options.error] structured error for failed runs
 * @param {object} [options.metadata] method-specific details
 * @returns {object} final result
 */
export function finalizeRun(options) {
  const {
    method,
    reason,
    records = [],
    evals = { f: 0, fprime: 0 },
    elapsedMs = 0,
    stopping = null,
    trueRoot = null,
    error = null,
    metadata = {}
  } = options;

  const last = records.length > 0 ? records[records.length - 1] : null;
  const root = last && Number.isFinite(last.x) ? last.x : null;
  const fx = last && Number.isFinite(last.fx) ? last.fx : null;
  const converged = isConvergedReason(reason);
  const absoluteError = computeTrueError(root, trueRoot);
  const order = estimateConvergenceOrder(records, trueRoot);

  return {
    ok: converged,
    completed: true,
    method,
    terminationReason: reason,
    converged,
    iterations: records.length,
    root,
    rootVerified: converged,
    fx,
    trueRoot: Number.isFinite(trueRoot) ? trueRoot : null,
    trueError: absoluteError,
    convergenceOrder: order.order,
    convergenceOrderSamples: order.samples,
    convergenceOrderNote: order.note,
    evals: {
      f: Number.isFinite(evals?.f) ? evals.f : 0,
      fprime: Number.isFinite(evals?.fprime) ? evals.fprime : 0
    },
    elapsedMs: Number.isFinite(elapsedMs) ? elapsedMs : 0,
    stopping,
    records,
    error,
    message: terminationMessage(reason),
    metadata
  };
}

/**
 * Build a failed run result.
 * @param {object} options failure fields
 * @param {string} options.method canonical method id or input label
 * @param {string} [options.reason] termination reason, default invalid-input
 * @param {string} [options.code] machine-readable error code
 * @param {string} options.message user-facing message
 * @param {object} [options.stopping] resolved stopping settings
 * @param {object[]} [options.records] any records produced before failure
 * @param {{f: number, fprime: number}} [options.evals] evaluation counts
 * @param {number} [options.elapsedMs] active computation time
 * @param {number|null} [options.trueRoot] known reference root
 * @param {object} [options.metadata] method-specific details
 * @returns {object} final result with `ok: false`
 */
export function makeFailureResult(options) {
  const {
    method,
    reason = 'invalid-input',
    code = reason,
    message,
    stopping = null,
    records = [],
    evals = { f: 0, fprime: 0 },
    elapsedMs = 0,
    trueRoot = null,
    metadata = {}
  } = options;

  return finalizeRun({
    method,
    reason,
    records,
    evals,
    elapsedMs,
    stopping,
    trueRoot,
    error: { code, message },
    metadata
  });
}

/**
 * Pick the most useful error from a validation issue list.
 * @param {object[]} issues validation issues
 * @param {string} fallbackCode code used when no error issue exists
 * @returns {{code: string, message: string}} error
 */
export function firstError(issues, fallbackCode = 'invalid-input') {
  const errorIssue = issues.find((entry) => entry.severity === 'error') ?? issues[0];
  if (!errorIssue) {
    return { code: fallbackCode, message: 'The inputs are invalid.' };
  }
  return { code: errorIssue.code, message: errorIssue.message };
}
