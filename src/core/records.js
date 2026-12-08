/**
 * Uniform iteration-record construction and shared record constants.
 *
 * Records are the only data the UI consumes from algorithms. Keeping their
 * shape in one place guarantees that the table, plots, CSV export, and
 * comparison view all agree on field names and null semantics.
 */

/** Exact set of termination reasons used by every algorithm. */
export const TERMINATION_REASONS = Object.freeze([
  'converged-residual',
  'converged-bracket',
  'converged-step',
  'max-iterations',
  'divergence',
  'oscillation',
  'stagnation',
  'numerical-failure',
  'invalid-input'
]);

/** Reasons that represent successful convergence. */
export const CONVERGED_REASONS = Object.freeze([
  'converged-residual',
  'converged-bracket',
  'converged-step'
]);

/** Default floor below which relative step error is reported as null. */
export const DEFAULT_RELATIVE_FLOOR = 1e-12;

/**
 * Decide whether a termination reason counts as success.
 * @param {string} reason termination reason
 * @returns {boolean} true for converged reasons
 */
export function isConvergedReason(reason) {
  return CONVERGED_REASONS.includes(reason);
}

/**
 * Compute absolute, relative, and percentage step errors.
 *
 * Relative error is null when the new approximation is too small in magnitude,
 * because dividing by a near-zero x produces a meaningless percentage.
 * @param {number} x new approximation
 * @param {number|null} previousX previous approximation
 * @param {number} [relativeFloor] magnitude below which relative error is null
 * @returns {{absStepErr: number|null, relStepErr: number|null, pctErr: number|null}}
 */
export function computeStepMetrics(x, previousX, relativeFloor = DEFAULT_RELATIVE_FLOOR) {
  const empty = { absStepErr: null, relStepErr: null, pctErr: null };
  if (!Number.isFinite(x) || previousX === null || previousX === undefined) return empty;
  if (!Number.isFinite(previousX)) return empty;

  const absStepErr = Math.abs(x - previousX);
  if (!Number.isFinite(absStepErr)) return empty;
  if (Math.abs(x) < relativeFloor) {
    return { absStepErr, relStepErr: null, pctErr: null };
  }

  const relStepErr = absStepErr / Math.abs(x);
  return {
    absStepErr,
    relStepErr,
    pctErr: Number.isFinite(relStepErr) ? 100 * relStepErr : null
  };
}

/**
 * Consume a generator to completion.
 *
 * The generator itself keeps the authoritative record list, so the returned
 * final result contains every record, including records already consumed by an
 * interactive caller.
 * @param {Generator<object, object, void>} generator iteration generator
 * @returns {object} final result
 */
export function runToEnd(generator) {
  let step = generator.next();
  while (!step.done) {
    step = generator.next();
  }
  return step.value;
}

/**
 * Build one uniform iteration record.
 * @param {object} options record fields
 * @param {number} options.n one-based iteration number
 * @param {number} options.x current approximation
 * @param {number} options.fx residual f(x)
 * @param {number|null} options.previousX previous approximation, or null
 * @param {object} [options.extra] method-specific data
 * @param {{f: number, fprime: number}} options.evals cumulative evaluation counts
 * @param {string} [options.status] 'iterating' or a termination reason
 * @param {number} [options.relativeFloor] relative-error floor
 * @returns {object} iteration record
 */
export function makeRecord(options) {
  const {
    n,
    x,
    fx,
    previousX = null,
    extra = {},
    evals,
    status = 'iterating',
    relativeFloor = DEFAULT_RELATIVE_FLOOR
  } = options;

  const step = computeStepMetrics(x, previousX, relativeFloor);

  return {
    n,
    x,
    fx,
    absStepErr: step.absStepErr,
    relStepErr: step.relStepErr,
    pctErr: step.pctErr,
    extra,
    evals: { f: evals.f, fprime: evals.fprime },
    status
  };
}
