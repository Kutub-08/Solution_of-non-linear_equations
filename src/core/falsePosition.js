/**
 * False-position (regula falsi) method.
 *
 * The next iterate is the x-intercept of the line through (a, f(a)) and
 * (b, f(b)). The sign-changing bracket is then updated. This is the pure
 * false-position method; it is not silently switched to Illinois or Pegasus.
 */

import { isConvergedReason, makeRecord } from './records.js';
import { assessTermination, resolveStopping, verifyRootCandidate } from './stopping.js';
import { createEvaluator, now, resolveFunction } from './util.js';
import { finalizeRun, firstError, makeFailureResult } from './result.js';

/**
 * Run false position as a generator.
 * @param {object} options method options
 * @param {Function|object} options.f residual function
 * @param {number} options.a lower bracket endpoint
 * @param {number} options.b upper bracket endpoint
 * @param {object} [options.stopping] stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @returns {Generator<object, object, void>} iteration generator
 */
export function* falsePosition(options = {}) {
  const method = 'false-position';
  let elapsed = 0;

  const resolved = resolveStopping(options.stopping);
  if (!resolved.ok) {
    const error = firstError(resolved.issues, 'invalid-stopping');
    return makeFailureResult({
      method,
      code: error.code,
      message: error.message,
      stopping: resolved.stopping,
      trueRoot: options.trueRoot
    });
  }
  const stopping = resolved.stopping;

  const fInfo = resolveFunction(options.f, 'f');
  if (!fInfo.ok) {
    return makeFailureResult({
      method,
      code: fInfo.error.code,
      message: fInfo.error.message,
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const a0 = options.a;
  const b0 = options.b;
  if (!Number.isFinite(a0) || !Number.isFinite(b0) || !(a0 < b0)) {
    return makeFailureResult({
      method,
      code: 'invalid-bracket',
      message: 'False position requires finite endpoints with a < b.',
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const ev = createEvaluator(options.f);
  const records = [];
  let a = a0;
  let b = b0;

  const precheckStart = now();
  let fa = ev.f(a);
  let fb = ev.f(b);
  elapsed += now() - precheckStart;

  if (!Number.isFinite(fa) || !Number.isFinite(fb)) {
    return makeFailureResult({
      method,
      code: 'non-finite-endpoint',
      message: 'f(a) and f(b) must both be finite before false position can start.',
      stopping,
      evals: ev.counts(),
      elapsedMs: elapsed,
      trueRoot: options.trueRoot
    });
  }

  if (fa === 0 || fb === 0) {
    const x = fa === 0 ? a : b;
    const record = makeRecord({
      n: 1,
      x,
      fx: 0,
      previousX: null,
      extra: { a, b, fa, fb, width: b - a, endpointRoot: true, clamped: false },
      evals: ev.counts(),
      status: 'converged-residual'
    });
    records.push(record);
    yield record;
    return finalizeRun({
      method,
      reason: 'converged-residual',
      records,
      evals: ev.counts(),
      elapsedMs: elapsed,
      stopping,
      trueRoot: options.trueRoot,
      metadata: { detail: 'endpoint-root' }
    });
  }

  if (Math.sign(fa) === Math.sign(fb)) {
    return makeFailureResult({
      method,
      code: 'no-sign-change',
      message:
        'False position requires f(a) and f(b) to have opposite signs. ' +
        'The supplied interval does not bracket a sign change.',
      stopping,
      evals: ev.counts(),
      elapsedMs: elapsed,
      trueRoot: options.trueRoot
    });
  }

  const scale = Math.max(1, Math.abs(a0), Math.abs(b0));
  let previousX = null;
  let previousFx = null;
  let stagnationCount = 0;

  // Stuck-endpoint detection: false position can hold one bracket endpoint
  // while only the other side moves, which makes convergence crawl. The note
  // fires only when all three hold: the same endpoint has been retained for
  // STUCK_MIN_ITERATIONS consecutive updates, its |f| still dwarfs the moving
  // side's residual, and the run has already used more iterations than
  // STUCK_BISECTION_FACTOR x the halving budget for this bracket and
  // tolerance — i.e. the interpolation is genuinely slower than bisection.
  const STUCK_MIN_ITERATIONS = 5;
  const STUCK_RESIDUAL_RATIO = 1e3;
  const STUCK_BISECTION_FACTOR = 2;
  const width0 = Math.abs(b0 - a0);
  const bisectionBudget =
    Number.isFinite(width0) && width0 > stopping.precision && stopping.precision > 0
      ? STUCK_BISECTION_FACTOR * Math.log2(width0 / stopping.precision)
      : Number.POSITIVE_INFINITY;
  let stuckSide = null;
  let stuckCount = 0;
  let stuckNote = null;

  /** Build the final result for a completed run. @param {string} reason termination reason @param {string|null} detail assessment detail @returns {object} final result */
  function finish(reason, detail) {
    const error = reason === 'numerical-failure'
      ? { code: detail ?? reason, message: 'A numerical evaluation failed before a verified root was found.' }
      : null;
    const result = finalizeRun({
      method,
      reason,
      records,
      evals: ev.counts(),
      elapsedMs: elapsed,
      stopping,
      trueRoot: options.trueRoot,
      error,
      metadata: { detail, stuck: stuckNote }
    });
    if (stuckNote && !error) result.message = `${result.message} ${stuckNote}`;
    return result;
  }

  for (let n = 1; n <= stopping.maxIterations; n += 1) {
    const stepStart = now();
    const denominator = fb - fa;
    let x;
    let clamped = false;

    if (!Number.isFinite(denominator) || denominator === 0) {
      const record = makeRecord({
        n,
        x: previousX ?? (a + (b - a) / 2),
        fx: NaN,
        previousX,
        extra: { a, b, fa, fb, width: Math.abs(b - a), denominator, clamped: false },
        evals: ev.counts(),
        status: 'numerical-failure'
      });
      records.push(record);
      elapsed += now() - stepStart;
      yield record;
      return finish('numerical-failure', 'zero-or-non-finite-denominator');
    }

    x = b - (fb * (b - a)) / denominator;
    if (!Number.isFinite(x)) {
      const record = makeRecord({
        n,
        x,
        fx: NaN,
        previousX,
        extra: { a, b, fa, fb, width: Math.abs(b - a), denominator, clamped: false },
        evals: ev.counts(),
        status: 'numerical-failure'
      });
      records.push(record);
      elapsed += now() - stepStart;
      yield record;
      return finish('numerical-failure', 'non-finite-false-position-iterate');
    }

    // Round-off can place the intercept on or outside an endpoint. Fall back to
    // the midpoint for that iteration and record the clamp honestly.
    if (!(x > a && x < b)) {
      x = a + (b - a) / 2;
      clamped = true;
    }

    const fx = ev.f(x);
    const step = previousX === null ? null : Math.abs(x - previousX);
    const minStep = Math.max(stopping.minStep, Number.EPSILON * 8 * Math.max(1, Math.abs(x)));
    stagnationCount = step !== null && step <= minStep ? stagnationCount + 1 : 0;

    let assessment = assessTermination({
      x,
      fx,
      previousX,
      previousFx,
      bracket: { a, b, fa, fb, width: Math.abs(b - a) },
      history: [],
      stopping,
      iteration: n,
      stagnationCount,
      useStep: true,
      useBracket: true,
      scale
    });

    let verification = null;
    if (assessment.reason && isConvergedReason(assessment.reason)) {
      verification = verifyRootCandidate({
        x,
        fx,
        evaluate: ev.f,
        stopping,
        windowHint: Math.max(Math.abs(b - a), step ?? 0)
      });
      if (!verification.ok) {
        assessment = assessTermination({
          x,
          fx,
          previousX,
          previousFx,
          bracket: { a, b, fa, fb, width: Math.abs(b - a) },
          history: [],
          stopping,
          iteration: n,
          stagnationCount,
          useStep: true,
          useBracket: true,
          allowResidual: false,
          scale
        });
        if (!assessment.reason) {
          assessment = { reason: null, detail: `verification-failed:${verification.reason}` };
        }
      } else {
        assessment = {
          reason: assessment.reason,
          detail: `${assessment.detail}; verified-by-${verification.method}`
        };
      }
    }

    if ((x === a || x === b) && !assessment.reason) {
      assessment = { reason: 'numerical-failure', detail: 'iterate-collapsed-onto-bracket-endpoint' };
    }
    if (!assessment.reason && n >= stopping.maxIterations) {
      assessment = { reason: 'max-iterations', detail: 'iteration-limit' };
    }

    const reason = assessment.reason;
    const record = makeRecord({
      n,
      x,
      fx,
      previousX,
      extra: { a, b, fa, fb, width: Math.abs(b - a), denominator, clamped, verification, stuck: stuckNote !== null },
      evals: ev.counts(),
      status: reason ?? 'iterating'
    });
    records.push(record);
    elapsed += now() - stepStart;
    yield record;

    if (reason) return finish(reason, assessment.detail);

    let retained;
    if (Math.sign(fx) === Math.sign(fa)) {
      a = x;
      fa = fx;
      retained = 'b';
    } else {
      b = x;
      fb = fx;
      retained = 'a';
    }

    // The retained endpoint's f value never changes, so a long unbroken run
    // of retentions where the held side dwarfs the moving side's residual is
    // the classic slow-convergence (stuck endpoint) case.
    if (retained === stuckSide) stuckCount += 1;
    else {
      stuckSide = retained;
      stuckCount = 1;
    }
    if (
      !stuckNote &&
      stuckCount >= STUCK_MIN_ITERATIONS &&
      records.length > bisectionBudget
    ) {
      const held = retained === 'a' ? fa : fb;
      if (
        Number.isFinite(held) &&
        Math.abs(held) >= STUCK_RESIDUAL_RATIO * Math.max(Math.abs(fx), Number.MIN_VALUE)
      ) {
        const side = retained === 'a' ? 'left' : 'right';
        stuckNote =
          `Stuck endpoint: the ${side} endpoint has not moved for ${stuckCount} iterations` +
          ` and |f| there stays ${Math.abs(held).toExponential(2)},` +
          ' so the bracket only closes from one side and convergence is slow.';
      }
    }

    previousX = x;
    previousFx = fx;
  }

  return finish('max-iterations', 'iteration-limit');
}
