/**
 * Fair, DOM-free comparison of all five root-finding methods.
 *
 * Every method receives the same function, stopping settings, and optional
 * reference root. Methods need different starting information, so the shared
 * setup carries both a bracketing interval and a point guess; the view states
 * which one each method uses.
 *
 * The comparison never re-implements an algorithm: it calls `runMethod`, the
 * same batch entry point used by tests and reports.
 */

import { compileExpression } from '../parser/expression.js';
import { suggestFixedPointRearrangements } from '../parser/derivative.js';
import { runMethod } from './index.js';
import { resolveStopping } from './stopping.js';
import { firstError } from './result.js';

/** Fixed method order used by tables, plots, and tests. */
export const COMPARISON_METHODS = Object.freeze([
  'bisection',
  'false-position',
  'fixed-point',
  'newton',
  'secant'
]);

/**
 * Cost weights charged per evaluation. A derivative call costs two residual
 * evaluations: a numeric derivative really uses two, and the symbolic path is
 * charged the same flat rate so the modes stay comparable.
 */
export const DEFAULT_COST_WEIGHTS = Object.freeze({ f: 1, fprime: 2 });

/**
 * Decide whether a number is usable as a starting value.
 * @param {unknown} value candidate value
 * @returns {boolean} true for a finite number
 */
function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Resolve a fixed-point iteration function for the comparison.
 * @param {object} setup comparison setup
 * @param {number} x0 shared point guess
 * @returns {{ok: boolean, gText: string, source: string, note: string|null}} resolution
 */
function resolveIterationFunction(setup, x0) {
  const explicit = typeof setup.gText === 'string' ? setup.gText.trim() : '';
  if (explicit) {
    return { ok: true, gText: explicit, source: 'custom', note: null };
  }

  const suggested = suggestFixedPointRearrangements(setup.fText, x0);
  if (!suggested.ok) {
    return {
      ok: false,
      gText: '',
      source: 'none',
      note: `No rearrangement could be suggested: ${suggested.error.message}`
    };
  }
  if (suggested.suggestions.length === 0) {
    return { ok: false, gText: '', source: 'none', note: 'No rearrangement is available for this function.' };
  }

  const chosen = suggested.suggestions.find((entry) => entry.stable) ?? suggested.suggestions[0];
  const slope = chosen.gprimeAtX0;
  const note = isNumber(slope)
    ? `auto · g = x ${chosen.weight >= 0 ? '+' : '-'} ${Math.abs(chosen.weight)}·f(x) · |g′(x0)| ≈ ${Math.abs(slope).toExponential(2)} · ${chosen.stable ? 'locally stable' : 'not contracting at x0'}`
    : 'auto · g could not be differentiated at x0, so stability is unknown';
  return { ok: true, gText: chosen.gText, source: 'auto', note };
}

/**
 * Choose a distinct second secant point from the shared setup.
 * @param {object} setup comparison setup
 * @param {number} x0 shared point guess
 * @returns {number} second point
 */
function resolveSecantX1(setup, x0) {
  if (isNumber(setup.x1) && setup.x1 !== x0) return setup.x1;
  if (isNumber(setup.b) && setup.b !== x0) return setup.b;
  if (isNumber(setup.a) && setup.a !== x0) return setup.a;
  return x0 + Math.max(1, Math.abs(x0) * 0.1);
}

/**
 * Build the parameters for one method from the shared setup.
 * @param {string} method canonical method id
 * @param {object} setup comparison setup
 * @param {string} gText resolved iteration function
 * @param {object} stopping resolved stopping settings
 * @param {number|null} trueRoot optional reference root
 * @returns {object} parameters for `runMethod`
 */
function methodParams(method, setup, gText, stopping, trueRoot) {
  const common = { stopping, trueRoot };
  if (method === 'bisection' || method === 'false-position') {
    return { ...common, f: setup.fText, a: setup.a, b: setup.b };
  }
  if (method === 'fixed-point') {
    return { ...common, g: gText, x0: setup.x0 };
  }
  if (method === 'newton') {
    return {
      ...common,
      f: setup.fText,
      x0: setup.x0,
      derivativeMode: setup.derivativeMode ?? 'symbolic',
      derivativeText: setup.derivativeText
    };
  }
  return { ...common, f: setup.fText, x0: setup.x0, x1: resolveSecantX1(setup, setup.x0) };
}

/**
 * Describe the starting data a method actually received.
 * @param {string} method canonical method id
 * @param {object} params parameters passed to `runMethod`
 * @returns {object} initial-condition fields
 */
function initialConditions(method, params) {
  if (method === 'bisection' || method === 'false-position') {
    return { a: params.a, b: params.b };
  }
  if (method === 'fixed-point') {
    return { x0: params.x0, g: params.g };
  }
  if (method === 'newton') {
    return {
      x0: params.x0,
      derivativeMode: params.derivativeMode,
      derivativeText: params.derivativeText
    };
  }
  return { x0: params.x0, x1: params.x1 };
}

/**
 * Convert a final result into a compact comparison row.
 * @param {object} result final result from `runMethod`
 * @param {object} weights evaluation cost weights
 * @returns {object} comparison row
 */
function compactResult(result, weights) {
  const status = result.error?.code ?? result.terminationReason;
  return {
    method: result.method,
    converged: Boolean(result.converged),
    status,
    terminationReason: result.terminationReason,
    statusMessage: result.error?.message ?? result.message,
    iterations: result.iterations ?? 0,
    root: Number.isFinite(result.root) ? result.root : null,
    residual: Number.isFinite(result.fx) ? result.fx : null,
    trueError: Number.isFinite(result.trueError) ? result.trueError : null,
    order: Number.isFinite(result.convergenceOrder) ? result.convergenceOrder : null,
    orderNote: result.convergenceOrderNote ?? null,
    evals: {
      f: result.evals?.f ?? 0,
      fprime: result.evals?.fprime ?? 0
    },
    cost: weightedCost(result, weights),
    elapsedMs: result.elapsedMs ?? 0,
    records: result.records ?? []
  };
}

/**
 * Run all five methods with one shared setup.
 * @param {object} setup comparison setup
 * @param {string} setup.fText function expression f(x)
 * @param {number} setup.a lower bracket endpoint
 * @param {number} setup.b upper bracket endpoint
 * @param {number} setup.x0 shared point guess
 * @param {string} [setup.gText] optional fixed-point iteration function
 * @param {string} [setup.derivativeMode] symbolic, numeric, or user
 * @param {string} [setup.derivativeText] derivative expression for user mode
 * @param {number|null} [setup.trueRoot] optional reference root
 * @param {object} [setup.stopping] shared stopping settings
 * @param {{f?: number, fprime?: number}} [setup.weights] weighted-cost weights
 * @returns {object} `{ ok, runs, stopping, weights, trueRoot, gText, gSource, gNote, error }`
 */
export function runComparison(setup = {}) {
  const compiled = compileExpression(setup.fText);
  if (!compiled.ok) {
    return {
      ok: false,
      runs: [],
      stopping: null,
      trueRoot: null,
      gText: '',
      gSource: 'none',
      gNote: null,
      error: compiled.error
    };
  }

  const resolved = resolveStopping(setup.stopping ?? { precision: 1e-8, maxIterations: 100 });
  if (!resolved.ok) {
    return {
      ok: false,
      runs: [],
      stopping: resolved.stopping,
      trueRoot: null,
      gText: '',
      gSource: 'none',
      gNote: null,
      error: firstError(resolved.issues, 'invalid-stopping')
    };
  }

  const stopping = resolved.stopping;
  const x0 = isNumber(setup.x0) ? setup.x0 : NaN;
  const trueRoot = isNumber(setup.trueRoot) ? setup.trueRoot : null;
  const iteration = resolveIterationFunction({ ...setup, fText: compiled.text }, x0);
  const weights = resolveCostWeights(setup.weights);

  const runs = COMPARISON_METHODS.map((method) => {
    const params = methodParams(method, setup, iteration.gText, stopping, trueRoot);
    const result = runMethod(method, params);
    const row = compactResult(result, weights);
    row.initial = initialConditions(method, params);
    return row;
  });

  return {
    ok: true,
    runs,
    stopping,
    weights: { ...weights },
    setup: {
      fText: compiled.text,
      a: isNumber(setup.a) ? setup.a : null,
      b: isNumber(setup.b) ? setup.b : null,
      x0: isNumber(setup.x0) ? setup.x0 : null,
      x1: resolveSecantX1(setup, x0),
      gText: iteration.gText,
      derivativeMode: setup.derivativeMode ?? 'symbolic',
      trueRoot
    },
    trueRoot,
    gText: iteration.gText,
    gSource: iteration.source,
    gNote: iteration.note,
    error: null
  };
}

/**
 * Resolve user-supplied cost weights, falling back to the defaults for any
 * value that is not a finite, non-negative number (blank inputs become NaN).
 * @param {{f?: number, fprime?: number}} [source] candidate weights
 * @returns {{f: number, fprime: number}} resolved weights
 */
export function resolveCostWeights(source) {
  const pick = (value, fallback) =>
    Number.isFinite(value) && value >= 0 ? value : fallback;
  return {
    f: pick(source?.f, DEFAULT_COST_WEIGHTS.f),
    fprime: pick(source?.fprime, DEFAULT_COST_WEIGHTS.fprime)
  };
}

/**
 * Compute the weighted evaluation cost of a run.
 * @param {object} result final result or comparison row
 * @param {{f?: number, fprime?: number}} [weights] per-call weights
 * @returns {number} total cost, or 0 for missing evaluation counts
 */
export function weightedCost(result, weights = DEFAULT_COST_WEIGHTS) {
  const fWeight = isNumber(weights?.f) ? weights.f : DEFAULT_COST_WEIGHTS.f;
  const primeWeight = isNumber(weights?.fprime) ? weights.fprime : DEFAULT_COST_WEIGHTS.fprime;
  const f = result?.evals?.f ?? 0;
  const prime = result?.evals?.fprime ?? 0;
  return f * fWeight + prime * primeWeight;
}

/**
 * Sweep the shared starting point and re-run every method at each position.
 *
 * The bracket is translated by the same offset as the point guess and keeps its
 * width, so each method starts from an equivalent region of the x-axis.
 * @param {object} setup comparison setup
 * @param {{values?: number[]}} [options] sweep options
 * @returns {object} `{ ok, field, values, rows, error }`
 */
export function sensitivitySweep(setup = {}, options = {}) {
  const values = options.values ?? [];
  if (!Array.isArray(values) || values.length === 0) {
    return { ok: false, field: 'start', values: [], rows: [], error: {
      code: 'invalid-sweep',
      message: 'The sensitivity sweep needs at least one starting point.'
    } };
  }
  if (!values.every(isNumber)) {
    return { ok: false, field: 'start', values: [], rows: [], error: {
      code: 'invalid-sweep',
      message: 'Every sweep value must be a finite number.'
    } };
  }

  const baseX0 = isNumber(setup.x0) ? setup.x0 : 0;
  const rows = values.map((start) => {
    const shift = start - baseX0;
    const shifted = {
      ...setup,
      x0: start,
      a: isNumber(setup.a) ? setup.a + shift : setup.a,
      b: isNumber(setup.b) ? setup.b + shift : setup.b,
      x1: isNumber(setup.x1) ? setup.x1 + shift : setup.x1
    };
    const comparison = runComparison(shifted);
    return {
      start,
      ok: comparison.ok,
      runs: comparison.ok ? comparison.runs : [],
      error: comparison.error
    };
  });

  return { ok: true, field: 'start', values: values.slice(), rows, error: null };
}

/**
 * A preset that demonstrates repeated-root behavior.
 * @returns {object} comparison setup for (x - 2)^2
 */
export function repeatedRootPreset() {
  return {
    fText: '(x - 2)^2',
    a: 1,
    b: 3,
    x0: 1.5,
    gText: '',
    derivativeMode: 'symbolic',
    trueRoot: 2,
    stopping: { precision: 1e-9, maxIterations: 100 }
  };
}

/**
 * Explain a repeated-root comparison in words grounded in the actual rows.
 * @param {object} comparison result of `runComparison` on a repeated-root setup
 * @returns {{headline: string, points: string[]}} explanation
 */
export function repeatedRootAssessment(comparison) {
  const runs = comparison?.runs ?? [];
  const byMethod = new Map(runs.map((run) => [run.method, run]));
  const converged = runs.filter((run) => run.converged).map((run) => run.method);
  const tolerance = comparison?.stopping?.residualTol;
  const expectedError = isNumber(tolerance) ? Math.sqrt(tolerance) : null;
  const newton = byMethod.get('newton');
  const bracketMethods = ['bisection', 'false-position'].filter(
    (method) => byMethod.get(method)?.converged
  );

  const points = [
    'An even-multiplicity root does not change the sign of f(x). Bisection and false position need a sign-changing bracket, so they normally reject this bracket instead of inventing a root.'
  ];

  if (bracketMethods.length > 0) {
    points.push(
      `In this run, ${bracketMethods.join(' and ')} did converge, which means the sampled bracket contained a different sign change or an endpoint root. Inspect the root column before generalizing.`
    );
  }

  if (newton) {
    points.push(
      newton.converged
        ? `Newton converged in ${newton.iterations} iterations with empirical order ${newton.order ?? 'N/A'}. At a repeated root the theoretical order falls from 2 to 1.`
        : `Newton ended with ${newton.status}; a repeated root makes the derivative vanish at the solution and can stall the iteration.`
    );
  }

  if (expectedError !== null) {
    points.push(
      `A small residual is weaker evidence at a repeated root: near (x - r)^2, |f(x)| ≈ |x - r|^2, so a residual near ${tolerance.toExponential(0)} can hide an error of about ${expectedError.toExponential(1)}. Compare the residual and true-error columns.`
    );
  }

  return {
    headline: converged.length > 0
      ? `${converged.length} of ${runs.length} methods converged on the repeated root.`
      : 'No method converged on the repeated root.',
    points
  };
}
