/**
 * Newton-Raphson method.
 *
 * Uses x_{n+1} = x_n - f(x_n) / f'(x_n). The derivative is supplied by the
 * caller, so symbolic, numerical, and user-entered derivatives share exactly
 * the same iteration logic. A zero or non-finite derivative stops the run with
 * a numerical failure instead of producing a misleading iterate.
 */

import { isConvergedReason, makeRecord } from './records.js';
import { assessTermination, resolveStopping, verifyRootCandidate } from './stopping.js';
import { createEvaluator, now, resolveFunction } from './util.js';
import { finalizeRun, firstError, makeFailureResult } from './result.js';

/**
 * Run Newton-Raphson as a generator.
 * @param {object} options method options
 * @param {Function|object} options.f residual function
 * @param {Function|object} options.fprime derivative function
 * @param {number} options.x0 initial guess
 * @param {object} [options.stopping] stopping settings
 * @param {number|null} [options.trueRoot] known reference root
 * @returns {Generator<object, object, void>} iteration generator
 */
export function* newton(options = {}) {
  const method = 'newton';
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
  const fprimeInfo = resolveFunction(options.fprime, "f'");
  if (!fprimeInfo.ok) {
    return makeFailureResult({
      method,
      code: fprimeInfo.error.code,
      message: fprimeInfo.error.message,
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const x0 = options.x0;
  if (!Number.isFinite(x0)) {
    return makeFailureResult({
      method,
      code: 'invalid-guess',
      message: 'Newton-Raphson requires a finite initial guess x0.',
      stopping,
      trueRoot: options.trueRoot
    });
  }

  const ev = createEvaluator(options.f, options.fprime);
  const records = [];

  const precheckStart = now();
  let fx = ev.f(x0);
  elapsed += now() - precheckStart;

  if (!Number.isFinite(fx)) {
    const record = makeRecord({
      n: 1,
      x: x0,
      fx,
      previousX: null,
      extra: { fprime: null, initial: true },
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
      error: { code: 'non-finite-initial-f', message: 'f(x0) is not finite; Newton-Raphson cannot start.' },
      metadata: { detail: 'non-finite-initial-f' }
    });
  }

  if (Math.abs(fx) <= stopping.residualTol) {
    const verification = verifyRootCandidate({
      x: x0,
      fx,
      evaluate: ev.f,
      stopping,
      windowHint: 0
    });
    if (verification.ok) {
      const record = makeRecord({
        n: 1,
        x: x0,
        fx,
        previousX: null,
        extra: { fprime: null, initial: true, verification },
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
        metadata: { detail: `initial-root; verified-by-${verification.method}` }
      });
    }
  }

  const scale = Math.max(1, Math.abs(x0));
  let x = x0;
  let stagnationCount = 0;
  const history = [x0];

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
    const fprime = ev.fprime(x);

    if (!Number.isFinite(fprime) || fprime === 0) {
      const record = makeRecord({
        n,
        x,
        fx,
        previousX: null,
        extra: { fprime, previousFx: fx, step: null },
        evals: ev.counts(),
        status: 'numerical-failure'
      });
      records.push(record);
      elapsed += now() - stepStart;
      yield record;
      return finish(
        'numerical-failure',
        fprime === 0 ? 'zero-derivative' : 'non-finite-derivative'
      );
    }

    const nextX = x - fx / fprime;
    const nextFx = ev.f(nextX);
    const step = Math.abs(nextX - x);
    const minStep = Math.max(stopping.minStep, Number.EPSILON * 8 * Math.max(1, Math.abs(nextX)));
    stagnationCount = step <= minStep ? stagnationCount + 1 : 0;

    let assessment = assessTermination({
      x: nextX,
      fx: nextFx,
      previousX: x,
      previousFx: fx,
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
        fx: nextFx,
        evaluate: ev.f,
        stopping,
        windowHint: step
      });
      if (!verification.ok) {
        assessment = assessTermination({
          x: nextX,
          fx: nextFx,
          previousX: x,
          previousFx: fx,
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
      x: nextX,
      fx: nextFx,
      previousX: x,
      extra: { fprime, previousFx: fx, delta: nextX - x, verification },
      evals: ev.counts(),
      status: reason ?? 'iterating'
    });
    records.push(record);
    history.push(nextX);
    elapsed += now() - stepStart;
    yield record;

    if (reason) return finish(reason, assessment.detail);

    x = nextX;
    fx = nextFx;
  }

  return finish('max-iterations', 'iteration-limit');
}
