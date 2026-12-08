/**
 * Bisection method.
 *
 * The method maintains a sign-changing bracket [a, b] and halves it each
 * iteration. The midpoint is the candidate; the bracket is only declared
 * converged when the midpoint residual is also finite and within tolerance.
 */

import { isConvergedReason, makeRecord } from './records.js';
import { assessTermination, resolveStopping, verifyRootCandidate } from './stopping.js';
import { createEvaluator, now, resolveFunction } from './util.js';
import { finalizeRun, firstError, makeFailureResult } from './result.js';

/**
 * Run bisection as a generator.
 *
 * Yields one record per iteration and returns the final result object. The
 * final result's `records` array contains every yielded record, including the
 * one the caller may already have consumed.
 * @param {object} options method options
 * @param {Function|object} options.f residual function
 * @param {number} options.a lower bracket endpoint
 * @param {number} options.b upper bracket endpoint
 * @param {object} [options.stopping] stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @returns {Generator<object, object, void>} iteration generator
 */
export function* bisection(options = {}) {
  const method = 'bisection';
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
      message: 'Bisection requires finite endpoints with a < b.',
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
      message: 'f(a) and f(b) must both be finite before bisection can start.',
      stopping,
      records,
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
      extra: { a, b, fa, fb, width: b - a, endpointRoot: true },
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
        'Bisection requires f(a) and f(b) to have opposite signs. ' +
        'The supplied interval does not bracket a sign change.',
      stopping,
      evals: ev.counts(),
      elapsedMs: elapsed,
      trueRoot: options.trueRoot
    });
  }

  const scale = Math.max(1, Math.abs(a0), Math.abs(b0));
  let previousMid = null;
  let previousFx = null;
  let stagnationCount = 0;

  /** Build the final result for a completed run. @param {string} reason termination reason @param {string|null} detail assessment detail @returns {object} final result */
  function finish(reason, detail) {
    const error = reason === 'numerical-failure'
      ? { code: detail ?? reason, message: 'The bracket could not be verified as containing a finite root.' }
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
    const mid = a + (b - a) / 2;
    const fm = ev.f(mid);
    const width = Math.abs(b - a);
    const step = previousMid === null ? null : Math.abs(mid - previousMid);
    const minStep = Math.max(stopping.minStep, Number.EPSILON * 8 * Math.max(1, Math.abs(mid)));
    stagnationCount = step !== null && step <= minStep ? stagnationCount + 1 : 0;

    let assessment = assessTermination({
      x: mid,
      fx: fm,
      previousX: previousMid,
      previousFx,
      bracket: { a, b, fa, fb, width },
      history: [],
      stopping,
      iteration: n,
      stagnationCount,
      useStep: false,
      useBracket: true,
      scale
    });

    let verification = null;
    if (assessment.reason && isConvergedReason(assessment.reason)) {
      verification = verifyRootCandidate({
        x: mid,
        fx: fm,
        evaluate: ev.f,
        stopping,
        windowHint: Math.max(width, step ?? 0)
      });
      if (!verification.ok) {
        assessment = assessTermination({
          x: mid,
          fx: fm,
          previousX: previousMid,
          previousFx,
          bracket: { a, b, fa, fb, width },
          history: [],
          stopping,
          iteration: n,
          stagnationCount,
          useStep: false,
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

    // A finite-precision bracket that can no longer shrink and whose residual
    // is not small is a discontinuity or an unusable bracket, not a root.
    if ((mid === a || mid === b) && !assessment.reason) {
      assessment = {
        reason: 'numerical-failure',
        detail: 'bracket-cannot-shrink-without-verified-residual'
      };
    }
    if (!assessment.reason && n >= stopping.maxIterations) {
      assessment = { reason: 'max-iterations', detail: 'iteration-limit' };
    }

    const reason = assessment.reason;
    const record = makeRecord({
      n,
      x: mid,
      fx: fm,
      previousX: previousMid,
      extra: { a, b, fa, fb, width, verification },
      evals: ev.counts(),
      status: reason ?? 'iterating'
    });
    records.push(record);
    elapsed += now() - stepStart;
    yield record;

    if (reason) return finish(reason, assessment.detail);

    if (Math.sign(fm) === Math.sign(fa)) {
      a = mid;
      fa = fm;
    } else {
      b = mid;
      fb = fm;
    }
    previousMid = mid;
    previousFx = fm;
  }

  return finish('max-iterations', 'iteration-limit');
}
