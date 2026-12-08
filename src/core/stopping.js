/**
 * Shared stopping-criterion logic for every root-finding method.
 *
 * A convergence reason is never declared from step size or bracket width alone.
 * The residual at the candidate point must also be finite and within the
 * residual tolerance. This prevents a tiny bracket around a pole, or a tiny
 * step at a discontinuity, from being reported as a root.
 */

import { validateStopping } from '../parser/validate.js';
import { cycleTolerance, isFiniteNumber } from './util.js';

/** Default stopping settings used by the UI and the core. */
export const DEFAULT_STOPPING = Object.freeze({
  absTol: 1e-8,
  relTol: 1e-8,
  residualTol: 1e-8,
  bracketTol: 1e-8,
  maxIterations: 100,
  precision: null,
  minStep: 1e-15,
  stagnationWindow: 3,
  divergenceFactor: 1e12
});

/** Convergence reasons, duplicated here to avoid a circular import. */
const CONVERGED = Object.freeze([
  'converged-residual',
  'converged-bracket',
  'converged-step'
]);

/**
 * Build a validation issue understandable by the parser/UI layer.
 * @param {string} code machine-readable code
 * @param {'error'|'warning'} severity severity
 * @param {string} message user-facing message
 * @returns {object} issue
 */
function issue(code, severity, message) {
  return { code, severity, message };
}

/**
 * Merge user settings with defaults and validate the result.
 *
 * `precision` is a convenience field: when supplied and a specific tolerance is
 * absent, it becomes the value of `absTol`, `relTol`, and `residualTol`.
 * @param {object} [settings] user stopping settings
 * @returns {{ok: boolean, stopping: object, issues: object[]}} resolved settings
 */
export function resolveStopping(settings = {}) {
  const source = settings && typeof settings === 'object' ? settings : {};
  const issues = [...validateStopping(source).issues];

  const positive = (value) => isFiniteNumber(value) && value > 0;
  const precision = positive(source.precision) ? source.precision : 1e-8;

  const absTol = positive(source.absTol) ? source.absTol : precision;
  const relTol = positive(source.relTol) ? source.relTol : precision;
  const residualTol = positive(source.residualTol) ? source.residualTol : precision;

  let bracketTol = absTol;
  if (source.bracketTol !== undefined && source.bracketTol !== null) {
    if (!positive(source.bracketTol)) {
      issues.push(issue('invalid-tolerance', 'error', 'Bracket tolerance must be a positive finite number.'));
    } else {
      bracketTol = source.bracketTol;
    }
  }

  let minStep = DEFAULT_STOPPING.minStep;
  if (source.minStep !== undefined && source.minStep !== null) {
    if (!positive(source.minStep)) {
      issues.push(issue('invalid-min-step', 'error', 'Minimum step must be a positive finite number.'));
    } else {
      minStep = source.minStep;
    }
  }

  let stagnationWindow = DEFAULT_STOPPING.stagnationWindow;
  if (source.stagnationWindow !== undefined && source.stagnationWindow !== null) {
    if (!Number.isInteger(source.stagnationWindow) || source.stagnationWindow < 1) {
      issues.push(issue('invalid-stagnation-window', 'error', 'Stagnation window must be an integer >= 1.'));
    } else {
      stagnationWindow = source.stagnationWindow;
    }
  }

  let divergenceFactor = DEFAULT_STOPPING.divergenceFactor;
  if (source.divergenceFactor !== undefined && source.divergenceFactor !== null) {
    if (!positive(source.divergenceFactor) || source.divergenceFactor < 1) {
      issues.push(issue('invalid-divergence-factor', 'error', 'Divergence factor must be a finite number >= 1.'));
    } else {
      divergenceFactor = source.divergenceFactor;
    }
  }

  const maxIterations = Number.isInteger(source.maxIterations) && source.maxIterations >= 1
    ? source.maxIterations
    : DEFAULT_STOPPING.maxIterations;

  const stopping = {
    absTol,
    relTol,
    residualTol,
    bracketTol,
    maxIterations,
    precision: positive(source.precision) ? source.precision : null,
    minStep,
    stagnationWindow,
    divergenceFactor
  };

  return {
    ok: !issues.some((entry) => entry.severity === 'error'),
    stopping,
    issues
  };
}

/**
 * Decide whether a candidate has met the residual criterion.
 * @param {number} fx residual at the candidate
 * @param {object} stopping resolved stopping settings
 * @returns {boolean} true when finite and within tolerance
 */
export function residualConverged(fx, stopping) {
  return Number.isFinite(fx) && Math.abs(fx) <= stopping.residualTol;
}

/**
 * Mixed absolute/relative step tolerance.
 * @param {number} x current iterate
 * @param {object} stopping resolved stopping settings
 * @returns {number} effective tolerance
 */
export function stepTolerance(x, stopping) {
  return Math.max(stopping.absTol, stopping.relTol * Math.max(1, Math.abs(x)));
}

/**
 * Find an earlier iterate that the current point repeats.
 * @param {number[]} history earlier iterates, oldest first
 * @param {number} x current iterate
 * @param {number} tolerance cycle tolerance
 * @returns {{index: number, distance: number}|null} match information
 */
export function findCycle(history, x, tolerance) {
  for (let index = 0; index < history.length; index += 1) {
    if (Math.abs(x - history[index]) <= tolerance) {
      return { index, distance: history.length - index };
    }
  }
  return null;
}

/**
 * Verify that a small residual really looks like a root, not merely a point
 * where a function has decayed toward zero.
 *
 * A candidate is accepted when a local window shows either:
 *  - opposite signs of f on the two sides (simple/odd-multiplicity root), or
 *  - a slope sign change across the candidate (even-multiplicity root).
 *
 * The window starts at the supplied hint and expands geometrically. Functions
 * such as 1/x have a small residual at large x but neither structure, so they
 * are rejected.
 * @param {object} options verification inputs
 * @param {number} options.x candidate point
 * @param {number} options.fx residual at the candidate
 * @param {Function} options.evaluate residual evaluator
 * @param {object} options.stopping resolved stopping settings
 * @param {number} [options.windowHint] suggested initial half-window
 * @returns {{ok: boolean, method?: string, reason?: string, window?: number}} verification
 */
export function verifyRootCandidate(options) {
  const { x, fx, evaluate, stopping, windowHint = 0 } = options;

  if (!Number.isFinite(x) || !Number.isFinite(fx)) {
    return { ok: false, reason: 'non-finite-candidate' };
  }
  if (Math.abs(fx) > stopping.residualTol) {
    return { ok: false, reason: 'residual-above-tolerance' };
  }
  if (fx === 0) {
    return { ok: true, method: 'exact-zero', window: 0 };
  }

  const base = Math.max(1, Math.abs(x));
  const maxWindow = Math.max(1e-12, 0.1 * base);
  const minWindow = Math.max(stopping.minStep * 16, 1e-9 * base);
  const hint = Number.isFinite(windowHint) ? Math.abs(windowHint) : 0;
  let window = Math.min(maxWindow, Math.max(minWindow, hint));
  if (!(window > 0)) window = minWindow;

  for (let attempt = 0; attempt < 9; attempt += 1) {
    const leftX = x - window;
    const rightX = x + window;
    if (!Number.isFinite(leftX) || !Number.isFinite(rightX)) {
      return { ok: false, reason: 'window-not-finite' };
    }

    const left = evaluate(leftX);
    const right = evaluate(rightX);
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      return { ok: false, reason: 'window-non-finite' };
    }
    if (left === 0 || right === 0) {
      return { ok: true, method: 'sampled-zero', window };
    }

    const signChange = Math.sign(left) !== Math.sign(right);
    const leftSlope = fx - left;
    const rightSlope = right - fx;
    const slopeSignChange =
      leftSlope !== 0 &&
      rightSlope !== 0 &&
      Math.sign(leftSlope) !== Math.sign(rightSlope);

    if (signChange || slopeSignChange) {
      return {
        ok: true,
        method: signChange ? 'sign-change' : 'slope-sign-change',
        window
      };
    }

    if (window >= maxWindow) break;
    window = Math.min(window * 10, maxWindow);
  }

  return { ok: false, reason: 'no-local-root-structure', window };
}

/**
 * Assess one iteration and return a termination reason, if any.
 *
 * Decision order:
 *  1. non-finite iterate or residual -> numerical-failure
 *  2. bracket width + verified residual -> converged-bracket
 *  3. step size + verified residual -> converged-step
 *  4. verified residual -> converged-residual
 *  5. exact cycle -> oscillation
 *  6. repeated lack of progress -> stagnation
 *  7. iterate magnitude growth -> divergence
 *  8. iteration limit -> max-iterations
 *
 * @param {object} context assessment inputs
 * @param {number} context.x current candidate
 * @param {number} context.fx residual at the candidate
 * @param {number|null} [context.previousX] previous iterate
 * @param {number|null} [context.previousFx] residual at the previous iterate
 * @param {object|null} [context.bracket] `{ a, b, fa, fb, width }`
 * @param {number[]} [context.history] earlier iterates, excluding the candidate
 * @param {object} context.stopping resolved stopping settings
 * @param {number} context.iteration one-based iteration number
 * @param {number} [context.stagnationCount] consecutive no-progress count
 * @param {boolean} [context.useStep] whether step convergence applies
 * @param {boolean} [context.useBracket] whether bracket convergence applies
 * @param {boolean} [context.allowResidual] whether residual convergence applies
 * @param {number} [context.scale] initial magnitude scale for divergence
 * @returns {{reason: string|null, detail: string|null}} assessment
 */
export function assessTermination(context) {
  const {
    x,
    fx,
    previousX = null,
    previousFx = null,
    bracket = null,
    history = [],
    stopping,
    iteration,
    stagnationCount = 0,
    useStep = true,
    useBracket = false,
    allowResidual = true,
    scale = 1
  } = context;

  if (!Number.isFinite(x)) {
    return { reason: 'numerical-failure', detail: 'non-finite-iterate' };
  }
  if (!Number.isFinite(fx)) {
    return { reason: 'numerical-failure', detail: 'non-finite-residual' };
  }

  const residualOk = allowResidual && residualConverged(fx, stopping);

  if (useBracket && bracket && Number.isFinite(bracket.width) && bracket.width <= stopping.bracketTol) {
    if (residualOk) return { reason: 'converged-bracket', detail: 'bracket-tolerance-with-verified-residual' };
  }

  if (useStep && previousX !== null) {
    const step = Math.abs(x - previousX);
    if (Number.isFinite(step) && step <= stepTolerance(x, stopping)) {
      if (residualOk) return { reason: 'converged-step', detail: 'step-tolerance-with-verified-residual' };
    }
  }

  if (residualOk) {
    return { reason: 'converged-residual', detail: 'residual-tolerance' };
  }

  if (previousX !== null) {
    const tolerance = cycleTolerance(x, stopping.minStep);
    if (Math.abs(x - previousX) <= tolerance) {
      if (stagnationCount >= stopping.stagnationWindow) {
        return { reason: 'stagnation', detail: 'repeated-previous-iterate' };
      }
    }
  }

  const cycle = findCycle(history, x, cycleTolerance(x, stopping.minStep));
  if (cycle) {
    return { reason: 'oscillation', detail: `cycle-length-${cycle.distance}` };
  }

  if (stagnationCount >= stopping.stagnationWindow) {
    return { reason: 'stagnation', detail: 'no-progress' };
  }

  const limit = stopping.divergenceFactor * Math.max(1, Math.abs(scale));
  if (Math.abs(x) > limit) {
    return { reason: 'divergence', detail: 'iterate-magnitude' };
  }

  if (iteration >= stopping.maxIterations) {
    return { reason: 'max-iterations', detail: 'iteration-limit' };
  }

  return { reason: null, detail: null };
}

/**
 * Human-readable explanation for a termination reason.
 * @param {string} reason termination reason
 * @returns {string} explanation
 */
export function terminationMessage(reason) {
  switch (reason) {
    case 'converged-residual':
      return 'Converged: |f(x)| met the residual tolerance at the candidate.';
    case 'converged-bracket':
      return 'Converged: the bracket width met its tolerance and the residual was verified.';
    case 'converged-step':
      return 'Converged: the step size met its tolerance and the residual was verified.';
    case 'max-iterations':
      return 'Stopped at the maximum number of iterations without meeting a convergence test.';
    case 'divergence':
      return 'Stopped because the iterates grew beyond the divergence limit.';
    case 'oscillation':
      return 'Stopped because the iterates entered a repeating cycle.';
    case 'stagnation':
      return 'Stopped because the iterates stopped making progress before convergence.';
    case 'numerical-failure':
      return 'Stopped because a numerical evaluation failed (non-finite value, zero derivative, or zero denominator).';
    case 'invalid-input':
      return 'The run could not start because the inputs are invalid.';
    default:
      return 'The run stopped.';
  }
}

export { CONVERGED };
