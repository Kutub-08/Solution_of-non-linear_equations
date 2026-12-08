/**
 * Secant method.
 *
 * Uses the two most recent iterates to approximate the derivative:
 * x_{n+1} = x_n - f(x_n) * (x_n - x_{n-1}) / (f(x_n) - f(x_{n-1})).
 * A zero denominator is a numerical failure; it is not replaced by Newton.
 */

import { isConvergedReason, makeRecord } from './records.js';
import { assessTermination, resolveStopping, verifyRootCandidate } from './stopping.js';
import { createEvaluator, now, resolveFunction } from './util.js';
import { finalizeRun, firstError, makeFailureResult } from './result.js';

/**
 * Run the secant method as a generator.
 * @param {object} options method options
 * @param {Function|object} options.f residual function
 * @param {number} options.x0 first initial point
 * @param {number} options.x1 second initial point
 * @param {object} [options.stopping] stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @returns {Generator<object, object, void>} iteration generator
 */
export function* secant(options = {}) {
  const method = 'secant';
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

  const x0Initial = options.x0;
  const x1Initial = options.x1;
  if (!Number.isFinite(x0Initial) || !Number.isFinite(x1Initial)) {
    return makeFailureResult({
      method,
      code: 'invalid-guess',
      message: 'The secant method requires two finite initial points.',
      stopping,
      trueRoot: options.trueRoot
    });
  }
  if (x0Initial === x1Initial) {
    return makeFailureResult({
      method,
      code: 'identical-points',
      message: 'The secant method requires two distinct initial points.',
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const ev = createEvaluator(options.f);
  const records = [];

  const precheckStart = now();
  let x0 = x0Initial;
  let x1 = x1Initial;
  let f0 = ev.f(x0);
  let f1 = ev.f(x1);
  elapsed += now() - precheckStart;

  if (!Number.isFinite(f0) || !Number.isFinite(f1)) {
    const failedX = !Number.isFinite(f1) ? x1 : x0;
    const failedFx = !Number.isFinite(f1) ? f1 : f0;
    const record = makeRecord({
      n: 1,
      x: failedX,
      fx: failedFx,
      previousX: failedX === x1 ? x0 : null,
      extra: { x0, x1, f0, f1, slope: null, denominator: null, initial: true },
      evals: ev.counts(),
      status: 'numerical-failure'
    });
    records.push(record);
    yield record;
    return finalizeRun({
      method,
      reason: 'numerical-failure',
      records,
      evals: ev.counts(),
      elapsedMs: elapsed,
      stopping,
      trueRoot: options.trueRoot,
      error: {
        code: 'non-finite-initial-f',
        message: 'Both initial function values must be finite before the secant method can start.'
      },
      metadata: { detail: 'non-finite-initial-f' }
    });
  }

  if (f0 === 0 || f1 === 0) {
    const rootAtX0 = f0 === 0;
    const x = rootAtX0 ? x0 : x1;
    const record = makeRecord({
      n: 1,
      x,
      fx: 0,
      previousX: rootAtX0 ? null : x0,
      extra: { x0, x1, f0, f1, slope: null, denominator: null, initialRoot: true },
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
      metadata: { detail: 'initial-root' }
    });
  }

  const scale = Math.max(1, Math.abs(x0Initial), Math.abs(x1Initial));
  let previousFx = f1;
  let stagnationCount = 0;
  const history = [x0, x1];

  /** Build the final result for a completed run. @param {string} reason termination reason @param {string|null} detail assessment detail @returns {object} final result */
  function finish(reason, detail) {
    const error = reason === 'numerical-failure'
      ? { code: detail ?? reason, message: 'A numerical evaluation failed before a verified root was found.' }
      : null;
    return finalizeRun({
      method,
      reason,
      records,
      evals: ev.counts(),
      elapsedMs: elapsed,
      stopping,
      trueRoot: options.trueRoot,
      error,
      metadata: { detail }
    });
  }

  for (let n = 1; n <= stopping.maxIterations; n += 1) {
    const stepStart = now();
    const denominator = f1 - f0;

    if (!Number.isFinite(denominator) || denominator === 0) {
      const record = makeRecord({
        n,
        x: x1,
        fx: f1,
        previousX: x0,
        extra: { x0, x1, f0, f1, slope: null, denominator },
        evals: ev.counts(),
        status: 'numerical-failure'
      });
      records.push(record);
      elapsed += now() - stepStart;
      yield record;
      return finish('numerical-failure', 'zero-or-non-finite-secant-denominator');
    }

    const slope = denominator / (x1 - x0);
    const x2 = x1 - f1 * (x1 - x0) / denominator;

    if (!Number.isFinite(x2)) {
      const record = makeRecord({
        n,
        x: x2,
        fx: NaN,
        previousX: x1,
        extra: { x0, x1, f0, f1, slope, denominator },
        evals: ev.counts(),
        status: 'numerical-failure'
      });
      records.push(record);
      elapsed += now() - stepStart;
      yield record;
      return finish('numerical-failure', 'non-finite-secant-iterate');
    }

    const f2 = ev.f(x2);
    const step = Math.abs(x2 - x1);
    const minStep = Math.max(stopping.minStep, Number.EPSILON * 8 * Math.max(1, Math.abs(x2)));
    stagnationCount = step <= minStep ? stagnationCount + 1 : 0;

    let assessment = assessTermination({
      x: x2,
      fx: f2,
      previousX: x1,
      previousFx: f1,
      history,
      stopping,
      iteration: n,
      stagnationCount,
      useStep: true,
      useBracket: false,
      scale
    });

    let verification = null;
    if (assessment.reason && isConvergedReason(assessment.reason)) {
      verification = verifyRootCandidate({
        x: x2,
        fx: f2,
        evaluate: ev.f,
        stopping,
        windowHint: step
      });
      if (!verification.ok) {
        assessment = assessTermination({
          x: x2,
          fx: f2,
          previousX: x1,
          previousFx: f1,
          history,
          stopping,
          iteration: n,
          stagnationCount,
          useStep: true,
          useBracket: false,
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
    if (!assessment.reason && n >= stopping.maxIterations) {
      assessment = { reason: 'max-iterations', detail: 'iteration-limit' };
    }

    const reason = assessment.reason;
    const record = makeRecord({
      n,
      x: x2,
      fx: f2,
      previousX: x1,
      extra: { x0, x1, f0, f1, slope, denominator, verification },
      evals: ev.counts(),
      status: reason ?? 'iterating'
    });
    records.push(record);
    history.push(x2);
    elapsed += now() - stepStart;
    yield record;

    if (reason) return finish(reason, assessment.detail);

    x0 = x1;
    f0 = f1;
    x1 = x2;
    f1 = f2;
    previousFx = f2;
  }

  return finish('max-iterations', 'iteration-limit');
}
