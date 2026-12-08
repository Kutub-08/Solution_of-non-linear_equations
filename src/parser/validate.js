/**
 * Validation utilities for functions, plotting ranges, stopping settings, and
 * method-specific inputs.
 *
 * The function analyzer samples f over the requested range and reports:
 *  - syntax / safety errors from the parser,
 *  - non-real (complex) values and non-finite values (NaN / Infinity),
 *  - likely poles / discontinuities, including sign changes across a gap,
 *  - genuine sign-change intervals that are plausible root brackets.
 *
 * The analysis is heuristic by nature. A "root candidate" is not a proof that a
 * root exists, and a missed discontinuity is always possible on a finite grid.
 */

import { compileExpression, DEFAULT_VARIABLE } from './expression.js';

/** Default number of uniform samples for function analysis. */
export const DEFAULT_SAMPLES = 1001;

/** Smallest and largest accepted sample counts. */
const MIN_SAMPLES = 3;
const MAX_SAMPLES = 200001;

/** At most this many discontinuities get individual warning messages. */
const MAX_DISCONTINUITY_WARNINGS = 5;

/** At most this many sign-change records are returned. */
const MAX_SIGN_CHANGE_REPORTS = 100;

/** A bracket whose |f| grows beyond this multiple of the robust scale is a likely pole. */
const POLE_SCALE_RATIO = 1e4;

/** If |f| never falls below this fraction of its initial minimum, treat the jump as discontinuous. */
const JUMP_MIN_RATIO = 0.25;

/** Refine sign-change intervals to this fraction of the full range width. */
const REFINE_TARGET_RATIO = 1e-9;

/** Never refine below this absolute width (near double-precision resolution). */
const REFINE_MIN_WIDTH = 1e-15;

/** Maximum bisection refinements while classifying a sign change. */
const MAX_REFINE_STEPS = 80;

/** Canonical method identifiers. */
export const METHOD_IDS = Object.freeze([
  'bisection',
  'false-position',
  'fixed-point',
  'newton',
  'secant'
]);

const METHOD_ALIASES = new Map([
  ['bisection', 'bisection'],
  ['false-position', 'false-position'],
  ['falseposition', 'false-position'],
  ['false_position', 'false-position'],
  ['regula-falsi', 'false-position'],
  ['regulafalsi', 'false-position'],
  ['fixed-point', 'fixed-point'],
  ['fixedpoint', 'fixed-point'],
  ['fixed_point', 'fixed-point'],
  ['newton', 'newton'],
  ['newton-raphson', 'newton'],
  ['secant', 'secant']
]);

/** Error codes that may be raised while analyzing a function. */
const UNSUPPORTED_ERROR_MESSAGE = 'analyzeFunction expects expression text or a compiled expression.';

/**
 * Build a validation issue object.
 * @param {string} code machine-readable code
 * @param {'error'|'warning'|'info'} severity issue severity
 * @param {string} message user-facing message
 * @param {object} [extra] optional extra fields (x, detail, ...)
 * @returns {object} issue
 */
function issue(code, severity, message, extra = {}) {
  return { code, severity, message, ...extra };
}

/** @param {unknown} value value to test @returns {boolean} true if a finite number */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/** @param {number} value value to format @returns {string} compact decimal string */
function fmt(value) {
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e5 || abs < 1e-4) return value.toExponential(3);
  return Number(value.toPrecision(6)).toString();
}

/**
 * Normalize a method name to its canonical identifier.
 * @param {unknown} method user-provided method name
 * @returns {string|null} canonical id or null
 */
export function normalizeMethodId(method) {
  if (typeof method !== 'string') return null;
  const key = method.trim().toLowerCase().replace(/\s+/g, '-');
  return METHOD_ALIASES.get(key) ?? null;
}

/**
 * Validate a plotting / analysis range.
 * @param {unknown} xmin lower bound
 * @param {unknown} xmax upper bound
 * @returns {{ok: boolean, issues: object[]}} validation result
 */
export function validateRange(xmin, xmax) {
  const issues = [];
  if (!isFiniteNumber(xmin)) {
    issues.push(issue('invalid-range', 'error', 'The lower bound of the range must be a finite number.'));
  }
  if (!isFiniteNumber(xmax)) {
    issues.push(issue('invalid-range', 'error', 'The upper bound of the range must be a finite number.'));
  }
  if (isFiniteNumber(xmin) && isFiniteNumber(xmax)) {
    if (!(xmin < xmax)) {
      issues.push(issue('invalid-range', 'error', 'The range must satisfy xmin < xmax.'));
    } else {
      const width = xmax - xmin;
      if (!Number.isFinite(width)) {
        issues.push(
          issue(
            'invalid-range',
            'error',
            'The range width is not finite; choose bounds whose difference is representable.'
          )
        );
      } else if (width < 1e-12) {
        issues.push(
          issue('narrow-range', 'warning', `The range width ${fmt(width)} is extremely small.`)
        );
      }
    }
  }
  return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
}

/**
 * Validate stopping-criterion settings. Undefined fields are left for later
 * defaults; provided fields must be positive and finite.
 * @param {object} settings stopping settings
 * @returns {{ok: boolean, issues: object[]}} validation result
 */
export function validateStopping(settings = {}) {
  const issues = [];
  const tolerances = [
    ['absTol', 'Absolute step tolerance'],
    ['relTol', 'Relative step tolerance'],
    ['residualTol', 'Residual tolerance']
  ];

  for (const [key, label] of tolerances) {
    if (settings[key] === undefined || settings[key] === null) continue;
    const value = settings[key];
    if (!isFiniteNumber(value) || value <= 0) {
      issues.push(issue('invalid-tolerance', 'error', `${label} must be a positive finite number.`));
    } else if (value > 1) {
      issues.push(
        issue(
          'loose-tolerance',
          'warning',
          `${label} is greater than 1 (${fmt(value)}); convergence may be declared immediately.`
        )
      );
    }
  }

  if (settings.maxIterations !== undefined && settings.maxIterations !== null) {
    const value = settings.maxIterations;
    if (!Number.isInteger(value) || value < 1) {
      issues.push(issue('invalid-max-iterations', 'error', 'Maximum iterations must be an integer >= 1.'));
    } else if (value > 1_000_000) {
      issues.push(
        issue('large-max-iterations', 'warning', 'Maximum iterations is very large; the run may be slow.')
      );
    }
  }

  if (settings.precision !== undefined && settings.precision !== null) {
    const value = settings.precision;
    if (!isFiniteNumber(value) || value <= 0) {
      issues.push(issue('invalid-precision', 'error', 'Numerical precision must be a positive number.'));
    } else if (value < 1e-15) {
      issues.push(
        issue('precision-too-small', 'warning', 'Precision below 1e-15 is below double-precision resolution.')
      );
    }
  }

  return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
}

/**
 * Structurally validate method-specific inputs. Function evaluation (for
 * example f(a), f(b)) is deliberately left to the algorithm pre-checks.
 * @param {unknown} method method name or alias
 * @param {object} params method parameters
 * @returns {{ok: boolean, method: string|null, issues: object[]}} validation result
 */
export function validateMethodInputs(method, params = {}) {
  const issues = [];
  const id = normalizeMethodId(method);

  if (!id) {
    issues.push(
      issue(
        'unknown-method',
        'error',
        `Unknown method "${String(method)}". Choose one of: ${METHOD_IDS.join(', ')}.`
      )
    );
    return { ok: false, method: null, issues };
  }

  if (id === 'bisection' || id === 'false-position') {
    const { a, b } = params;
    if (!isFiniteNumber(a)) {
      issues.push(issue('invalid-guess', 'error', `${id} requires a finite lower bound a.`));
    }
    if (!isFiniteNumber(b)) {
      issues.push(issue('invalid-guess', 'error', `${id} requires a finite upper bound b.`));
    }
    if (isFiniteNumber(a) && isFiniteNumber(b) && !(a < b)) {
      issues.push(issue('invalid-bracket', 'error', 'The bracket must satisfy a < b.'));
    }
  }

  if (id === 'newton') {
    if (!isFiniteNumber(params.x0)) {
      issues.push(issue('invalid-guess', 'error', 'Newton-Raphson requires a finite initial guess x0.'));
    }
    const mode = params.derivativeMode ?? 'symbolic';
    if (!['symbolic', 'numeric', 'user'].includes(mode)) {
      issues.push(
        issue('invalid-derivative-mode', 'error', 'Derivative mode must be symbolic, numeric, or user.')
      );
    }
    if (mode === 'user' && (typeof params.derivativeText !== 'string' || !params.derivativeText.trim())) {
      issues.push(
        issue('empty-derivative', 'error', 'Enter a derivative expression when derivative mode is "user".')
      );
    }
  }

  if (id === 'secant') {
    if (!isFiniteNumber(params.x0)) {
      issues.push(issue('invalid-guess', 'error', 'The secant method requires a finite x0.'));
    }
    if (!isFiniteNumber(params.x1)) {
      issues.push(issue('invalid-guess', 'error', 'The secant method requires a finite x1.'));
    }
    if (isFiniteNumber(params.x0) && isFiniteNumber(params.x1)) {
      if (params.x0 === params.x1) {
        issues.push(
          issue('identical-points', 'error', 'The secant method requires two distinct initial points.')
        );
      } else if (Math.abs(params.x1 - params.x0) < 1e-12 * Math.max(1, Math.abs(params.x0))) {
        issues.push(
          issue('close-points', 'warning', 'The two secant points are extremely close; the slope may be unreliable.')
        );
      }
    }
  }

  if (id === 'fixed-point') {
    if (!isFiniteNumber(params.x0)) {
      issues.push(issue('invalid-guess', 'error', 'Fixed-point iteration requires a finite initial guess x0.'));
    }
    if (typeof params.gText !== 'string' || !params.gText.trim()) {
      issues.push(issue('empty-g', 'error', 'Enter an iteration function g(x) for fixed-point iteration.'));
    }
  }

  return { ok: !issues.some((entry) => entry.severity === 'error'), method: id, issues };
}

/**
 * Sample f uniformly on [xmin, xmax] and return the raw samples plus stats.
 * @param {Function} evalDetailed compiled detailed evaluator
 * @param {number} xmin lower bound
 * @param {number} xmax upper bound
 * @param {number} count sample count
 * @returns {object} sampling result
 */
function sampleFunction(evalDetailed, xmin, xmax, count) {
  const finiteSamples = [];
  const regions = [];
  const absValues = [];
  let nonReal = 0;
  let nonFinite = 0;
  let nanValues = 0;
  let infiniteValues = 0;
  let finite = 0;
  let min = Infinity;
  let max = -Infinity;
  let maxAbs = 0;
  let firstNonReal = null;
  let firstNonFinite = null;

  /** Record one sampled point. @param {number} x sample @param {object} detail evaluation detail @param {number} index sample index */
  function record(x, detail, index) {
    let kind = null;
    if (!detail.real) {
      kind = 'non-real';
      nonReal += 1;
      if (firstNonReal === null) firstNonReal = x;
    } else if (!detail.finite) {
      kind = 'non-finite';
      nonFinite += 1;
      if (Number.isNaN(detail.value)) nanValues += 1;
      else infiniteValues += 1;
      if (firstNonFinite === null) firstNonFinite = x;
    } else {
      finite += 1;
      finiteSamples.push({ x, value: detail.value, index });
      min = Math.min(min, detail.value);
      max = Math.max(max, detail.value);
      const abs = Math.abs(detail.value);
      maxAbs = Math.max(maxAbs, abs);
      absValues.push(abs);
    }

    if (kind) {
      const last = regions[regions.length - 1];
      let region;
      if (last && last.kind === kind && last.endIndex === index - 1) {
        region = last;
        region.endIndex = index;
        region.x1 = x;
        region.count += 1;
      } else {
        region = {
          kind,
          startIndex: index,
          endIndex: index,
          x0: x,
          x1: x,
          count: 1,
          nan: 0,
          infinite: 0
        };
        regions.push(region);
      }
      if (kind === 'non-finite') {
        if (Number.isNaN(detail.value)) region.nan += 1;
        else region.infinite += 1;
      }
    }
  }

  for (let index = 0; index < count; index += 1) {
    const x = index === count - 1 ? xmax : xmin + ((xmax - xmin) * index) / (count - 1);
    record(x, evalDetailed(x), index);
  }

  absValues.sort((a, b) => a - b);
  const medianAbs = absValues.length
    ? absValues[Math.floor((absValues.length - 1) / 2)]
    : 0;

  return {
    count,
    xmin,
    xmax,
    finiteSamples,
    regions,
    nonReal,
    nonFinite,
    nanValues,
    infiniteValues,
    finite,
    real: count - nonReal,
    min: finite ? min : null,
    max: finite ? max : null,
    maxAbs: finite ? maxAbs : null,
    medianAbs: finite ? medianAbs : null,
    firstNonReal,
    firstNonFinite
  };
}

/**
 * Decide whether a sign-change interval is a root candidate or a likely
 * discontinuity by refining the interval and watching |f|.
 * @param {Function} evalDetailed compiled detailed evaluator
 * @param {number} a left endpoint
 * @param {number} b right endpoint
 * @param {number} scale robust function scale (median |f|)
 * @param {number} rangeWidth full plotting range width
 * @returns {object} classification record
 */
function classifySignChange(evalDetailed, a, b, scale, rangeWidth) {
  const leftDetail = evalDetailed(a);
  const rightDetail = evalDetailed(b);
  let left = a;
  let right = b;
  let fLeft = leftDetail.value;
  let fRight = rightDetail.value;
  const initialMin = Math.min(Math.abs(fLeft), Math.abs(fRight));
  let minAbs = initialMin;
  let maxAbs = Math.max(Math.abs(fLeft), Math.abs(fRight));
  let width = right - left;

  const target = Math.max(REFINE_MIN_WIDTH, rangeWidth * REFINE_TARGET_RATIO);

  for (let step = 0; step < MAX_REFINE_STEPS && width > target; step += 1) {
    const mid = (left + right) / 2;
    const midDetail = evalDetailed(mid);

    if (!midDetail.real || !midDetail.finite) {
      return {
        a,
        b,
        kind: 'discontinuity',
        approxRoot: mid,
        width,
        reason: 'undefined-or-non-finite inside the interval'
      };
    }

    const midAbs = Math.abs(midDetail.value);
    minAbs = Math.min(minAbs, midAbs);
    maxAbs = Math.max(maxAbs, midAbs);

    if (midDetail.value === 0) {
      return { a, b, kind: 'root-candidate', approxRoot: mid, width: 0, reason: 'exact sampled midpoint' };
    }

    if (fLeft * midDetail.value < 0) {
      right = mid;
      fRight = midDetail.value;
    } else {
      left = mid;
      fLeft = midDetail.value;
    }
    width = right - left;
  }

  const approxRoot = (left + right) / 2;

  if (maxAbs > POLE_SCALE_RATIO * scale) {
    return {
      a,
      b,
      kind: 'discontinuity',
      approxRoot,
      width,
      reason: 'function magnitude grows without bound (pole or vertical asymptote)'
    };
  }

  if (initialMin > 0 && minAbs > JUMP_MIN_RATIO * initialMin) {
    return {
      a,
      b,
      kind: 'discontinuity',
      approxRoot,
      width,
      reason: 'sign flip without the function approaching zero (jump discontinuity)'
    };
  }

  return {
    a,
    b,
    kind: 'root-candidate',
    approxRoot,
    width,
    reason: 'function approaches zero with opposite signs'
  };
}

/**
 * Append a sign-change record, enforcing the report cap.
 * @param {object[]} signChanges output array
 * @param {object} record sign-change record
 * @param {{truncated: boolean}} state mutable truncation flag
 */
function pushSignChange(signChanges, record, state) {
  if (signChanges.length < MAX_SIGN_CHANGE_REPORTS) {
    signChanges.push(record);
  } else {
    state.truncated = true;
  }
}

/**
 * Analyze a function on a range.
 * @param {string|object} input expression text or compiled expression
 * @param {{xmin?: number, xmax?: number, samples?: number, variable?: string}} [options] analysis options
 * @returns {object} structured analysis report
 */
export function analyzeFunction(input, options = {}) {
  const issues = [];
  const variable = options.variable ?? DEFAULT_VARIABLE;
  const rangeCheck = validateRange(options.xmin, options.xmax);
  issues.push(...rangeCheck.issues);

  const compiled = typeof input === 'string' ? compileExpression(input, { variable }) : input;
  const compiledOk = Boolean(compiled && compiled.ok && typeof compiled.evalDetailed === 'function');

  if (!compiledOk) {
    const error = compiled?.error ?? { code: 'invalid-expression', message: UNSUPPORTED_ERROR_MESSAGE };
    issues.push(issue(error.code ?? 'invalid-expression', 'error', error.message ?? UNSUPPORTED_ERROR_MESSAGE));
    return {
      ok: false,
      issues,
      signChanges: [],
      samples: null,
      features: {
        hasRealValues: false,
        fullyDefined: false,
        hasSignChange: false,
        hasDiscontinuity: false,
        identicallyZero: false
      },
      range: {
        xmin: isFiniteNumber(options.xmin) ? options.xmin : null,
        xmax: isFiniteNumber(options.xmax) ? options.xmax : null
      }
    };
  }

  const xmin = options.xmin;
  const xmax = options.xmax;
  if (!rangeCheck.ok) {
    return {
      ok: false,
      issues,
      signChanges: [],
      samples: null,
      features: {
        hasRealValues: false,
        fullyDefined: false,
        hasSignChange: false,
        hasDiscontinuity: false,
        identicallyZero: false
      },
      range: { xmin: xmin ?? null, xmax: xmax ?? null }
    };
  }

  let count = Number.isFinite(options.samples) ? Math.floor(options.samples) : DEFAULT_SAMPLES;
  count = Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, count));

  const sample = sampleFunction(compiled.evalDetailed, xmin, xmax, count);
  const signChanges = [];
  const truncation = { truncated: false };

  if (sample.finite === 0) {
    const allNonReal = sample.nonReal > 0;
    issues.push(
      issue(
        allNonReal ? 'no-real-values' : 'non-finite-everywhere',
        'error',
        allNonReal
          ? `f is not real-valued anywhere on [${fmt(xmin)}, ${fmt(xmax)}]. ` +
              'Check the domain (for example, log/sqrt of negative numbers).'
          : `f is never finite on [${fmt(xmin)}, ${fmt(xmax)}]. ` +
              'This suggests division by zero or overflow throughout the range.'
      )
    );
  } else {
    for (const region of sample.regions) {
      if (issues.filter((entry) => entry.code === 'undefined-region' || entry.code === 'non-finite-region').length >= 3) {
        issues.push(
          issue(
            'more-invalid-regions',
            'info',
            'Additional undefined or non-finite regions were found; only the first few are listed.'
          )
        );
        break;
      }
      const where =
        region.count === 1
          ? `at x = ${fmt(region.x0)}`
          : `on approximately [${fmt(region.x0)}, ${fmt(region.x1)}]`;
      if (region.kind === 'non-real') {
        issues.push(
          issue(
            'undefined-region',
            'warning',
            `f is not real-valued at ${region.count} of ${count} sampled points ${where}. ` +
              'Those points are treated as undefined in real mode.',
            { x: region.x0, detail: region }
          )
        );
      } else {
        const breakdown = [];
        if (region.nan > 0) breakdown.push(`${region.nan} NaN`);
        if (region.infinite > 0) breakdown.push(`${region.infinite} Infinity`);
        const detailText = breakdown.length ? ` (${breakdown.join(', ')})` : '';
        issues.push(
          issue(
            'non-finite-region',
            'warning',
            `f produced non-finite values${detailText} at ${region.count} of ${count} sampled points ${where}. ` +
              'This indicates division by zero, a pole, or overflow.',
            { x: region.x0, detail: region }
          )
        );
      }
    }
  }

  const robustScale =
    sample.medianAbs && sample.medianAbs > 0
      ? sample.medianAbs
      : sample.maxAbs && sample.maxAbs > 0
        ? sample.maxAbs
        : 1;

  const identicallyZero = sample.finite > 0 && sample.maxAbs === 0;

  if (identicallyZero) {
    issues.push(
      issue('identically-zero', 'info', 'f(x) = 0 at every sampled point; every point in the range is a root.')
    );
    signChanges.push({
      a: xmin,
      b: xmax,
      kind: 'identically-zero',
      approxRoot: null,
      width: xmax - xmin,
      reason: 'function is zero throughout the sampled range'
    });
  } else {
    for (const point of sample.finiteSamples) {
      if (point.value === 0) {
        pushSignChange(
          signChanges,
          {
            a: point.x,
            b: point.x,
            kind: 'exact-root',
            approxRoot: point.x,
            width: 0,
            reason: 'sampled value is exactly zero'
          },
          truncation
        );
      }
    }

    let discontinuityWarnings = 0;
    for (let index = 1; index < sample.finiteSamples.length; index += 1) {
      const previous = sample.finiteSamples[index - 1];
      const current = sample.finiteSamples[index];
      const product = previous.value * current.value;
      if (!(product < 0)) continue;

      const gap = current.index - previous.index > 1;
      let record;

      if (gap) {
        record = {
          a: previous.x,
          b: current.x,
          kind: 'discontinuity',
          approxRoot: (previous.x + current.x) / 2,
          width: current.x - previous.x,
          reason: 'sign change across undefined or non-finite samples'
        };
      } else {
        record = classifySignChange(
          compiled.evalDetailed,
          previous.x,
          current.x,
          robustScale,
          xmax - xmin
        );
      }

      pushSignChange(signChanges, record, truncation);

      if (record.kind === 'discontinuity' && discontinuityWarnings < MAX_DISCONTINUITY_WARNINGS) {
        discontinuityWarnings += 1;
        issues.push(
          issue(
            'discontinuity',
            'warning',
            `A sign change near x = ${fmt(record.approxRoot)} is across a likely discontinuity ` +
              `(${record.reason}). A bracket there may produce a false root.`,
            { x: record.approxRoot, detail: record }
          )
        );
      }
    }

    if (discontinuityWarnings > MAX_DISCONTINUITY_WARNINGS) {
      issues.push(
        issue(
          'more-discontinuities',
          'info',
          `More than ${MAX_DISCONTINUITY_WARNINGS} likely discontinuities were detected; only the first few are listed.`
        )
      );
    }
  }

  if (truncation.truncated) {
    issues.push(
      issue(
        'many-sign-changes',
        'info',
        `The range contains many sign changes; only the first ${MAX_SIGN_CHANGE_REPORTS} are reported.`
      )
    );
  }

  const hasDiscontinuity = signChanges.some((entry) => entry.kind === 'discontinuity');

  return {
    ok: !issues.some((entry) => entry.severity === 'error'),
    issues,
    signChanges,
    samples: {
      count: sample.count,
      xmin,
      xmax,
      real: sample.real,
      finite: sample.finite,
      nonReal: sample.nonReal,
      nonFinite: sample.nonFinite,
      nan: sample.nanValues,
      infinite: sample.infiniteValues,
      min: sample.min,
      max: sample.max,
      maxAbs: sample.maxAbs,
      medianAbs: sample.medianAbs
    },
    features: {
      hasRealValues: sample.finite > 0,
      fullyDefined: sample.nonReal === 0 && sample.nonFinite === 0,
      hasSignChange: signChanges.some((entry) =>
        ['root-candidate', 'exact-root', 'identically-zero'].includes(entry.kind)
      ),
      hasDiscontinuity,
      identicallyZero
    },
    range: { xmin, xmax }
  };
}
