/**
 * Public core API.
 *
 * `createRun` normalizes a method name, validates inputs, compiles expression
 * text when necessary, and returns a generator for interactive stepping.
 * `runMethod` is the batch convenience wrapper used by tests and reports.
 *
 * The core has no DOM dependency; it can run in Node.js and in the browser.
 */

import { compileExpression } from '../parser/expression.js';
import { createDerivative } from '../parser/derivative.js';
import { normalizeMethodId, validateMethodInputs } from '../parser/validate.js';
import { runToEnd } from './records.js';
import { resolveStopping } from './stopping.js';
import { firstError, makeFailureResult } from './result.js';
import { bisection } from './bisection.js';
import { falsePosition } from './falsePosition.js';
import { fixedPoint } from './fixedPoint.js';
import { newton } from './newton.js';
import { secant } from './secant.js';

export * from './records.js';
export * from './stopping.js';
export * from './metrics.js';
export * from './result.js';
export { bisection, falsePosition, fixedPoint, newton, secant };

/**
 * Resolve an expression string, a plain function, or a compiled expression.
 * @param {string|Function|object|undefined} value function-like input
 * @param {string} label label used in error messages
 * @returns {{ok: boolean, value?: object, error?: object}} prepared value
 */
function prepareCompiled(value, label) {
  if (typeof value === 'string') {
    const compiled = compileExpression(value);
    if (!compiled.ok) {
      return {
        ok: false,
        error: {
          code: compiled.error.code,
          message: `${label}: ${compiled.error.message}`
        }
      };
    }
    return { ok: true, value: compiled };
  }

  if (typeof value === 'function') {
    return { ok: true, value: { fn: value, evalDetailed: null, text: null } };
  }

  if (value && typeof value.fn === 'function') {
    return { ok: true, value };
  }

  return {
    ok: false,
    error: { code: 'missing-function', message: `A ${label} function is required.` }
  };
}

/**
 * Create a runnable generator for a method.
 *
 * Accepted method names include all aliases recognized by `normalizeMethodId`.
 * Method parameters may use expression text (`f`, `g`, `fprime`,
 * `derivativeText`) or already compiled expressions.
 * @param {string} method method name or alias
 * @param {object} [params] method parameters
 * @returns {object} `{ ok, method, generator, stopping, error }`
 */
export function createRun(method, params = {}) {
  const id = normalizeMethodId(method);
  if (!id) {
    return {
      ok: false,
      method: null,
      generator: null,
      stopping: null,
      error: {
        code: 'unknown-method',
        message: `Unknown method "${String(method)}". Choose bisection, false-position, fixed-point, newton, or secant.`
      }
    };
  }

  const resolved = resolveStopping(params.stopping);
  if (!resolved.ok) {
    const error = firstError(resolved.issues, 'invalid-stopping');
    return { ok: false, method: id, generator: null, stopping: resolved.stopping, error };
  }
  const stopping = resolved.stopping;

  // validateMethodInputs checks text fields. When a compiled function is
  // supplied instead of text, mark the corresponding text field as provided.
  const validationParams = { ...params };
  if (id === 'fixed-point' && !validationParams.gText) {
    validationParams.gText = 'provided';
  }
  if (id === 'newton' && params.fprime !== undefined && params.fprime !== null) {
    validationParams.derivativeMode = 'user';
    validationParams.derivativeText = 'provided';
  }

  const validation = validateMethodInputs(id, validationParams);
  if (!validation.ok) {
    return {
      ok: false,
      method: id,
      generator: null,
      stopping,
      error: firstError(validation.issues)
    };
  }

  if (id === 'bisection' || id === 'false-position') {
    const prepared = prepareCompiled(params.f ?? params.fText, 'f');
    if (!prepared.ok) {
      return { ok: false, method: id, generator: null, stopping, error: prepared.error };
    }
    const generator = id === 'bisection'
      ? bisection({
          f: prepared.value,
          a: params.a,
          b: params.b,
          stopping,
          trueRoot: params.trueRoot ?? null
        })
      : falsePosition({
          f: prepared.value,
          a: params.a,
          b: params.b,
          stopping,
          trueRoot: params.trueRoot ?? null
        });
    return { ok: true, method: id, generator, stopping, error: null };
  }

  if (id === 'fixed-point') {
    const prepared = prepareCompiled(params.g ?? params.gText, 'g');
    if (!prepared.ok) {
      return { ok: false, method: id, generator: null, stopping, error: prepared.error };
    }
    return {
      ok: true,
      method: id,
      generator: fixedPoint({
        g: prepared.value,
        x0: params.x0,
        stopping,
        trueRoot: params.trueRoot ?? null
      }),
      stopping,
      error: null
    };
  }

  if (id === 'newton') {
    const prepared = prepareCompiled(params.f ?? params.fText, 'f');
    if (!prepared.ok) {
      return { ok: false, method: id, generator: null, stopping, error: prepared.error };
    }

    let fprimeValue;
    if (params.fprime !== undefined && params.fprime !== null) {
      const preparedPrime = prepareCompiled(params.fprime, "f'");
      if (!preparedPrime.ok) {
        return { ok: false, method: id, generator: null, stopping, error: preparedPrime.error };
      }
      fprimeValue = preparedPrime.value;
    } else {
      const derivative = createDerivative({
        mode: params.derivativeMode ?? 'symbolic',
        f: prepared.value,
        fText: params.fText ?? (typeof params.f === 'string' ? params.f : undefined),
        derivativeText: params.derivativeText
      });
      if (!derivative.ok) {
        return { ok: false, method: id, generator: null, stopping, error: derivative.error };
      }
      fprimeValue = derivative.fprime;
    }

    return {
      ok: true,
      method: id,
      generator: newton({
        f: prepared.value,
        fprime: fprimeValue,
        x0: params.x0,
        stopping,
        trueRoot: params.trueRoot ?? null
      }),
      stopping,
      error: null
    };
  }

  const prepared = prepareCompiled(params.f ?? params.fText, 'f');
  if (!prepared.ok) {
    return { ok: false, method: id, generator: null, stopping, error: prepared.error };
  }
  return {
    ok: true,
    method: id,
    generator: secant({
      f: prepared.value,
      x0: params.x0,
      x1: params.x1,
      stopping,
      trueRoot: params.trueRoot ?? null
    }),
    stopping,
    error: null
  };
}

/**
 * Run a method to completion.
 * @param {string} method method name or alias
 * @param {object} [params] method parameters
 * @returns {object} final result with all records
 */
export function runMethod(method, params = {}) {
  const created = createRun(method, params);
  if (!created.ok) {
    return makeFailureResult({
      method: created.method ?? String(method),
      code: created.error?.code ?? 'invalid-input',
      message: created.error?.message ?? 'The run could not start.',
      stopping: created.stopping ?? null,
      trueRoot: params.trueRoot ?? null
    });
  }

  try {
    return runToEnd(created.generator);
  } catch (error) {
    return makeFailureResult({
      method: created.method,
      reason: 'numerical-failure',
      code: 'internal-error',
      message: `The run stopped with an internal error: ${error.message}`,
      stopping: created.stopping,
      trueRoot: params.trueRoot ?? null
    });
  }
}
