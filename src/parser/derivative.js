/**
 * Derivative support for the root-finding visualizer.
 *
 * Three modes are supported:
 *  - "symbolic": mathjs symbolic differentiation, then safe compilation;
 *  - "numeric":  our own central finite difference with one-sided fallback;
 *  - "user":     a derivative expression supplied by the user.
 *
 * This module contains no DOM access and runs unchanged under Node.js.
 */

import {
  math,
  compileNode,
  compileExpression,
  parseExpression,
  DEFAULT_VARIABLE
} from './expression.js';

/** Optimal relative step for a central difference, eps^(1/3). */
export const CENTRAL_DIFFERENCE_STEP = Math.cbrt(Number.EPSILON);

/** Optimal relative step for a one-sided difference, eps^(1/2). */
export const FORWARD_DIFFERENCE_STEP = Math.sqrt(Number.EPSILON);

/** Supported derivative modes. */
export const DERIVATIVE_MODES = Object.freeze(['symbolic', 'numeric', 'user']);

/** Weights used by the fixed-point rearrangement helper. */
const REARRANGEMENT_WEIGHTS = Object.freeze([1, -1, 0.5, -0.5, 2, -2]);

/**
 * Build a uniform derivative failure result.
 * @param {string} code machine-readable error code
 * @param {string} message user-facing message
 * @returns {object} failure result
 */
function failure(code, message) {
  return {
    ok: false,
    text: '',
    mode: null,
    fprime: null,
    derivativeText: null,
    source: null,
    description: '',
    error: { code, message }
  };
}

/**
 * Compute a symbolic derivative and compile it safely.
 * @param {string} input expression in the chosen variable
 * @param {{variable?: string}} [options] derivative options
 * @returns {object} compiled derivative result with `text`
 */
export function symbolicDerivative(input, options = {}) {
  const variable = options.variable ?? DEFAULT_VARIABLE;
  const parsed = parseExpression(input, { variable });
  if (!parsed.ok) return parsed;

  let derivativeNode;
  try {
    derivativeNode = math.derivative(parsed.node, variable);
  } catch (error) {
    return failure(
      'derivative-unsupported',
      `Symbolic differentiation is not available for this expression: ${error.message}. ` +
        'Choose numerical differentiation or provide a derivative manually.'
    );
  }

  try {
    derivativeNode = math.simplify(derivativeNode);
  } catch {
    // Simplification is optional; keep the unsimplified derivative.
  }

  const text = derivativeNode.toString();
  return compileNode(derivativeNode, { variable, text, source: text });
}

/**
 * Resolve either a compiled expression or a plain function to a callable.
 * @param {Function|object} fn callable or compiled expression
 * @returns {Function|null} callable or null
 */
function asFunction(fn) {
  if (typeof fn === 'function') return fn;
  if (fn && typeof fn.fn === 'function') return fn.fn;
  return null;
}

/**
 * Numerically differentiate f at x using a central difference, with one-sided
 * fallback when the symmetric stencil leaves the domain.
 * @param {Function|object} fn function or compiled expression
 * @param {number} x evaluation point
 * @param {{h?: number}} [options] optional absolute step
 * @returns {number} f'(x), or NaN if no finite estimate is possible
 */
export function numericDerivative(fn, x, options = {}) {
  const f = asFunction(fn);
  if (!f || !Number.isFinite(x)) return NaN;

  if (options.h !== undefined && (!Number.isFinite(options.h) || options.h <= 0)) {
    return NaN;
  }

  const scale = Math.max(1, Math.abs(x));
  const step = options.h ?? CENTRAL_DIFFERENCE_STEP * scale;
  const fPlus = f(x + step);
  const fMinus = f(x - step);

  if (Number.isFinite(fPlus) && Number.isFinite(fMinus)) {
    return (fPlus - fMinus) / (2 * step);
  }

  const f0 = f(x);
  if (!Number.isFinite(f0)) return NaN;

  const oneSidedStep = options.h ?? FORWARD_DIFFERENCE_STEP * scale;
  const forward = f(x + oneSidedStep);
  if (Number.isFinite(forward)) {
    return (forward - f0) / oneSidedStep;
  }

  const backward = f(x - oneSidedStep);
  if (Number.isFinite(backward)) {
    return (f0 - backward) / oneSidedStep;
  }

  return NaN;
}

/**
 * Create a derivative function according to the selected mode.
 * @param {object} options derivative configuration
 * @param {'symbolic'|'numeric'|'user'} [options.mode] derivative mode
 * @param {string} [options.fText] function expression
 * @param {string} [options.derivativeText] user-supplied derivative expression
 * @param {object} [options.f] already-compiled function
 * @param {string} [options.variable] independent variable
 * @returns {object} `{ ok, mode, fprime, derivativeText, description, error }`
 */
export function createDerivative(options = {}) {
  const mode = options.mode ?? 'symbolic';
  const variable = options.variable ?? DEFAULT_VARIABLE;

  if (!DERIVATIVE_MODES.includes(mode)) {
    return failure(
      'invalid-derivative-mode',
      'Derivative mode must be "symbolic", "numeric", or "user".'
    );
  }

  let compiledF = options.f;
  if (!compiledF || typeof compiledF.fn !== 'function') {
    if (typeof options.fText !== 'string' || !options.fText.trim()) {
      return failure('missing-function', 'A function expression is required to build a derivative.');
    }
    compiledF = compileExpression(options.fText, { variable });
    if (!compiledF.ok) {
      return failure(compiledF.error.code, compiledF.error.message);
    }
  }

  if (mode === 'numeric') {
    return {
      ok: true,
      mode,
      fprime: (x) => numericDerivative(compiledF.fn, x),
      derivativeText: null,
      source: 'numeric',
      description:
        'Central difference with h = eps^(1/3) * max(1, |x|), ' +
        'with one-sided fallback at domain boundaries.',
      error: null
    };
  }

  if (mode === 'symbolic') {
    const sourceText = options.fText ?? compiledF.text;
    const derived = symbolicDerivative(sourceText, { variable });
    if (!derived.ok) {
      return {
        ...failure(derived.error.code, derived.error.message),
        mode
      };
    }
    return {
      ok: true,
      mode,
      fprime: derived.fn,
      derivativeText: derived.text,
      source: 'symbolic',
      description: 'Symbolic derivative computed with mathjs.',
      error: null
    };
  }

  if (typeof options.derivativeText !== 'string' || !options.derivativeText.trim()) {
    return failure('empty-derivative', 'Enter a derivative expression for derivative mode "user".');
  }

  const derived = compileExpression(options.derivativeText, { variable });
  if (!derived.ok) {
    return failure(
      derived.error.code,
      `Derivative expression: ${derived.error.message}`
    );
  }

  return {
    ok: true,
    mode,
    fprime: derived.fn,
    derivativeText: derived.text,
    source: 'user',
    description: 'User-supplied derivative expression.',
    error: null
  };
}

/**
 * Format a rearrangement weight as readable text.
 * @param {number} weight numerical weight
 * @returns {string} formatted weight
 */
function formatWeight(weight) {
  if (weight === 1) return '+';
  if (weight === -1) return '-';
  return weight > 0 ? `+ ${weight}*` : `- ${Math.abs(weight)}*`;
}

/**
 * Suggest simple fixed-point rearrangements x = g(x) for f(x) = 0.
 *
 * The candidates are g(x) = x + w*f(x) for a small set of weights. They are
 * ranked by the numerically estimated |g'(x0)|; |g'| < 1 only indicates local
 * convergence near x0, not global convergence.
 * @param {string} fText function expression
 * @param {number} x0 evaluation point for the stability estimate
 * @param {{variable?: string}} [options] options
 * @returns {object} `{ ok, suggestions, error }`
 */
export function suggestFixedPointRearrangements(fText, x0, options = {}) {
  const variable = options.variable ?? DEFAULT_VARIABLE;
  const compiled = compileExpression(fText, { variable });
  if (!compiled.ok) {
    return { ok: false, suggestions: [], error: compiled.error };
  }
  if (!Number.isFinite(x0)) {
    return {
      ok: false,
      suggestions: [],
      error: { code: 'invalid-x0', message: 'A finite x0 is required to evaluate g\'(x0).' }
    };
  }

  const f0 = compiled.fn(x0);
  if (!Number.isFinite(f0)) {
    return {
      ok: false,
      suggestions: [],
      error: {
        code: 'invalid-x0',
        message: `f(x0) is not finite at x0 = ${x0}, so no rearrangement can be evaluated there.`
      }
    };
  }

  const suggestions = REARRANGEMENT_WEIGHTS.map((weight) => {
    const g = (x) => x + weight * compiled.fn(x);
    const gprime = numericDerivative(g, x0);
    return {
      weight,
      gText: `${variable} ${formatWeight(weight)}(${compiled.text})`,
      g,
      gAtX0: g(x0),
      gprimeAtX0: Number.isFinite(gprime) ? gprime : null,
      stable: Number.isFinite(gprime) && Math.abs(gprime) < 1
    };
  });

  suggestions.sort((left, right) => {
    if (left.stable !== right.stable) return left.stable ? -1 : 1;
    const leftAbs = left.gprimeAtX0 === null ? Infinity : Math.abs(left.gprimeAtX0);
    const rightAbs = right.gprimeAtX0 === null ? Infinity : Math.abs(right.gprimeAtX0);
    return leftAbs - rightAbs;
  });

  return { ok: true, suggestions, error: null };
}
