/**
 * Fixed-point iteration.
 *
 * Solves x = g(x) by repeatedly applying g. The residual is r(x) = g(x) - x.
 * The original f(x) = 0 problem is not assumed; the UI supplies a rearrangement
 * g explicitly, and the algorithm reports convergence to a fixed point of g.
 */

import { isConvergedReason, makeRecord } from './records.js';
import { assessTermination, resolveStopping, verifyRootCandidate } from './stopping.js';
import { createEvaluator, now, resolveFunction } from './util.js';
import { finalizeRun, firstError, makeFailureResult } from './result.js';

/**
 * Run fixed-point iteration as a generator.
 * @param {object} options method options
 * @param {Function|object} options.g iteration function g(x)
 * @param {number} options.x0 initial guess
 * @param {object} [options.stopping] stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @returns {Generator<object, object, void>} iteration generator
 */
export function* fixedPoint(options = {}) {
  const method = 'fixed-point';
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

  const gInfo = resolveFunction(options.g, 'g');
  if (!gInfo.ok) {
    return makeFailureResult({
      method,
      code: gInfo.error.code,
      message: gInfo.error.message,
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const x0 = options.x0;
  if (!Number.isFinite(x0)) {
    return makeFailureResult({
      method,
      code: 'invalid-guess',
      message: 'Fixed-point iteration requires a finite initial guess x0.',
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const ev = createEvaluator(options.g);
  const records = [];

  const precheckStart = now();
  const gx0 = ev.f(x0);
  elapsed += now() - precheckStart;

  if (!Number.isFinite(gx0)) {
    const record = makeRecord({
      n: 1,
      x: x0,
      fx: NaN,
      previousX: null,
      extra: { gx: gx0, initial: true },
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
      error: { code: 'non-finite-initial-g', message: 'g(x0) is not finite; fixed-point iteration cannot start.' },
      metadata: { detail: 'non-finite-initial-g' }
    });
  }

  const initialResidual = gx0 - x0;
  const residualAt = (point) => ev.f(point) - point;

  if (Math.abs(initialResidual) <= stopping.residualTol) {
    const verification = verifyRootCandidate({
      x: x0,
      fx: initialResidual,
      evaluate: residualAt,
      stopping,
      windowHint: 0
    });
    if (verification.ok) {
      const record = makeRecord({
        n: 1,
        x: x0,
        fx: initialResidual,
        previousX: null,
        extra: { gx: gx0, initial: true, verification },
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
        metadata: { detail: `initial-fixed-point; verified-by-${verification.method}` }
      });
    }
  }

  const scale = Math.max(1, Math.abs(x0));
  let lastX = x0;
  let lastResidual = initialResidual;
  let gCurrent = gx0;
  let stagnationCount = 0;
  const history = [x0];

  /** Build the final result for a completed run. @param {string} reason termination reason @param {string|null} detail assessment detail @returns {object} final result */
  function finish(reason, detail) {
    const error = reason === 'numerical-failure'
      ? { code: detail ?? reason, message: 'A numerical evaluation failed before a verified fixed point was found.' }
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
    const nextX = gCurrent;
    const gNext = ev.f(nextX);
    const residual = gNext - nextX;
    const step = Math.abs(nextX - lastX);
    const minStep = Math.max(stopping.minStep, Number.EPSILON * 8 * Math.max(1, Math.abs(nextX)));
    stagnationCount = step <= minStep ? stagnationCount + 1 : 0;

    let assessment = assessTermination({
      x: nextX,
      fx: residual,
      previousX: lastX,
      previousFx: lastResidual,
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
        x: nextX,
        fx: residual,
        evaluate: residualAt,
        stopping,
        windowHint: step
      });
      if (!verification.ok) {
        assessment = assessTermination({
          x: nextX,
          fx: residual,
          previousX: lastX,
          previousFx: lastResidual,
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

    const reason = assessment.reason ?? (n >= stopping.maxIterations ? 'max-iterations' : null);
    const detail = assessment.reason ? assessment.detail : reason === 'max-iterations' ? 'iteration-limit' : null;
    const record = makeRecord({
      n,
      x: nextX,
      fx: residual,
      previousX: lastX,
      extra: { gx: gNext, previousGx: gCurrent, residual, verification },
      evals: ev.counts(),
      status: reason ?? 'iterating'
    });
    records.push(record);
    history.push(nextX);
    elapsed += now() - stepStart;
    yield record;

    if (reason) return finish(reason, detail);

    lastX = nextX;
    lastResidual = residual;
    gCurrent = gNext;
  }

  return finish('max-iterations', 'iteration-limit');
}
