/**
 * Small numeric helpers shared by the core algorithms.
 *
 * This module has no DOM dependency and runs under Node.js. It centralizes
 * function resolution, evaluation counting, cycle tolerances, and timing so
 * every algorithm reports metrics the same way.
 */

/**
 * Current monotonic time in milliseconds.
 * @returns {number} timestamp
 */
export function now() {
  if (globalThis.performance && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

/**
 * Create an accumulator for active computation time.
 * Time spent while a generator is paused between yields is not counted.
 * @returns {{start: Function, stop: Function, elapsed: number}} timer helper
 */
export function createTimer() {
  let elapsed = 0;
  let startedAt = null;

  return {
    /** Start a measured section. @returns {number} start timestamp */
    start() {
      startedAt = now();
      return startedAt;
    },
    /**
     * Finish a measured section.
     * @param {number} [start] timestamp from `start()`
     * @returns {number} elapsed milliseconds for the section
     */
    stop(start = startedAt) {
      if (start === null || start === undefined) return 0;
      const delta = now() - start;
      if (Number.isFinite(delta) && delta > 0) elapsed += delta;
      startedAt = null;
      return delta;
    },
    /** Total accumulated active time. @returns {number} milliseconds */
    get elapsed() {
      return elapsed;
    }
  };
}

/**
 * Test whether a value is a finite number.
 * @param {unknown} value value to test
 * @returns {boolean} true for finite numbers
 */
export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Build a uniform error object.
 * @param {string} code machine-readable code
 * @param {string} message user-facing message
 * @returns {{code: string, message: string}} error
 */
export function makeError(code, message) {
  return { code, message };
}

/**
 * Resolve a function-like value to a callable plus an optional detailed
 * evaluator.
 *
 * Accepted forms:
 *  - a plain function,
 *  - a compiled parser result with `.fn` and optional `.evalDetailed`.
 * @param {Function|object|undefined} value function or compiled expression
 * @param {string} [label] label used in error messages
 * @returns {object} `{ ok, fn, detail, source, error }`
 */
export function resolveFunction(value, label = 'f') {
  if (typeof value === 'function') {
    return { ok: true, fn: value, detail: null, source: null, error: null };
  }
  if (value && typeof value.fn === 'function') {
    return {
      ok: true,
      fn: value.fn,
      detail: typeof value.evalDetailed === 'function' ? value.evalDetailed : null,
      source: value,
      error: null
    };
  }
  return {
    ok: false,
    fn: null,
    detail: null,
    source: null,
    error: makeError('missing-function', `A ${label} function is required.`)
  };
}

/**
 * Wrap a function and an optional derivative in evaluation counters.
 *
 * The counter records every direct residual/iteration-function evaluation. For
 * numeric derivatives, the internal finite-difference evaluations are part of
 * the derivative call and are attributed to `fprime`, not `f`; this is
 * documented in docs/DESIGN.md.
 * @param {Function|object} fValue residual or iteration function
 * @param {Function|object|null} [fprimeValue] derivative function
 * @returns {object} evaluator with `f`, `fprime`, and `counts()`
 */
export function createEvaluator(fValue, fprimeValue = null) {
  const fInfo = resolveFunction(fValue, 'f');
  if (!fInfo.ok) {
    return { ok: false, f: null, fprime: null, counts: () => ({ f: 0, fprime: 0 }), error: fInfo.error };
  }

  const fprimeInfo = fprimeValue === null || fprimeValue === undefined
    ? null
    : resolveFunction(fprimeValue, "f'");
  if (fprimeInfo && !fprimeInfo.ok) {
    return {
      ok: false,
      f: null,
      fprime: null,
      counts: () => ({ f: 0, fprime: 0 }),
      error: fprimeInfo.error
    };
  }

  let fCount = 0;
  let fprimeCount = 0;

  /**
   * Evaluate the residual or iteration function once.
   * @param {number} x evaluation point
   * @returns {number} f(x), NaN for non-real or failed evaluations
   */
  function f(x) {
    fCount += 1;
    try {
      if (fInfo.detail) return fInfo.detail(x).value;
      return fInfo.fn(x);
    } catch {
      return NaN;
    }
  }

  /**
   * Evaluate the derivative once.
   * @param {number} x evaluation point
   * @returns {number} f'(x), or NaN when unavailable
   */
  function fprime(x) {
    if (!fprimeInfo) return NaN;
    fprimeCount += 1;
    try {
      if (fprimeInfo.detail) return fprimeInfo.detail(x).value;
      return fprimeInfo.fn(x);
    } catch {
      return NaN;
    }
  }

  return {
    ok: true,
    f,
    fprime,
    counts: () => ({ f: fCount, fprime: fprimeCount }),
    error: null
  };
}

/**
 * A tight tolerance used to recognize an exactly repeating iterate.
 * This is deliberately much smaller than a convergence tolerance so slow
 * convergence is not mistaken for an oscillation.
 * @param {number} x current iterate
 * @param {number} [floor] absolute floor
 * @returns {number} cycle tolerance
 */
export function cycleTolerance(x, floor = 0) {
  return Math.max(floor, Number.EPSILON * 16 * Math.max(1, Math.abs(x)));
}

/**
 * Compare two numbers with a mixed absolute/relative tolerance.
 * @param {number} left first value
 * @param {number} right second value
 * @param {number} absTol absolute tolerance
 * @param {number} relTol relative tolerance
 * @returns {boolean} true when the values are close
 */
export function nearlyEqual(left, right, absTol = 1e-12, relTol = 1e-12) {
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  return Math.abs(left - right) <= Math.max(absTol, relTol * Math.max(1, Math.abs(left)));
}
