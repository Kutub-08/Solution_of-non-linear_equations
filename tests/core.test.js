import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRun,
  runMethod,
  runToEnd,
  estimateConvergenceOrder,
  bisection,
  falsePosition,
  fixedPoint,
  newton,
  secant
} from '../src/core/index.js';

const SQRT2 = Math.SQRT2;

/**
 * Assert that a run succeeded numerically.
 * @param {object} result final result
 */
function assertConverged(result) {
  assert.equal(result.ok, true, result.message);
  assert.equal(result.converged, true);
  assert.ok(
    ['converged-residual', 'converged-bracket', 'converged-step'].includes(result.terminationReason),
    `unexpected reason: ${result.terminationReason}`
  );
  assert.equal(result.rootVerified, true);
  assert.ok(Number.isFinite(result.root));
  assert.ok(Math.abs(result.fx) <= result.stopping.residualTol);
}

test('bisection converges on x^2 - 2 and keeps a shrinking bracket', () => {
  const result = runMethod('bisection', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-8, maxIterations: 100 },
    trueRoot: SQRT2
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - SQRT2) < 1e-7);
  assert.ok(result.records.length > 10);
  assert.ok(result.evals.f >= result.records.length);

  const first = result.records[0];
  assert.equal(first.absStepErr, null);
  assert.ok(first.extra.a <= first.x && first.x <= first.extra.b);
  for (let index = 1; index < result.records.length; index += 1) {
    assert.ok(result.records[index].extra.width <= result.records[index - 1].extra.width);
  }
});

test('false position converges on x^3 - x - 2', () => {
  const result = runMethod('false-position', {
    f: 'x^3 - x - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-9, maxIterations: 100 },
    trueRoot: 1.5213797068045676
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - 1.5213797068045676) < 1e-7);
  assert.ok(result.records.every((record) => record.extra.denominator !== null));
});

test('false position reports a stuck endpoint only when it is slower than halving', () => {
  const slow = runMethod('false-position', {
    f: 'x^5 - x - 1',
    a: 1,
    b: 2,
    stopping: { precision: 1e-10, maxIterations: 200 }
  });
  assertConverged(slow);
  assert.ok(slow.metadata?.stuck, 'one-sided creep past the bisection budget should be flagged');
  assert.match(slow.message, /Stuck endpoint: the \w+ endpoint has not moved/);
  assert.equal(slow.records.at(-1).extra.stuck, true);

  const healthy = runMethod('false-position', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-8, maxIterations: 100 }
  });
  assertConverged(healthy);
  assert.equal(healthy.metadata?.stuck, null, 'a fast run must not be flagged');
  assert.equal(healthy.records.at(-1).extra.stuck, false);
  assert.doesNotMatch(healthy.message, /Stuck endpoint/);
});

test('fixed point converges on g(x) = cos(x)', () => {
  const result = runMethod('fixed-point', {
    g: 'cos(x)',
    x0: 1,
    stopping: { precision: 1e-8, maxIterations: 200 },
    trueRoot: 0.7390851332151607
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - 0.7390851332151607) < 1e-6);
  assert.ok(result.records[0].extra.gx !== undefined);
});

test('Newton converges on x^2 - 2 with a symbolic derivative', () => {
  const result = runMethod('newton', {
    f: 'x^2 - 2',
    x0: 1,
    derivativeMode: 'symbolic',
    stopping: { precision: 1e-12, maxIterations: 30 },
    trueRoot: SQRT2
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - SQRT2) < 1e-11);
  assert.ok(result.evals.fprime >= result.records.length);
});

test('Newton converges with a user-supplied derivative', () => {
  const result = runMethod('newton', {
    f: 'x^2 - 2',
    fprime: '2*x',
    x0: 1,
    stopping: { precision: 1e-10, maxIterations: 30 },
    trueRoot: SQRT2
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - SQRT2) < 1e-9);
});

test('Newton detects the 0 <-> 1 cycle for x^3 - 2x + 2', () => {
  const result = runMethod('newton', {
    f: 'x^3 - 2*x + 2',
    x0: 0,
    derivativeMode: 'symbolic',
    stopping: { precision: 1e-12, maxIterations: 20 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'oscillation');
  assert.equal(result.converged, false);
  assert.ok(result.records.length >= 2);
  assert.ok(Math.abs(result.records[0].x - 1) < 1e-12);
  assert.ok(Math.abs(result.records[1].x - 0) < 1e-12);
  assert.match(result.records[result.records.length - 1].status, /oscillation/);
});

test('Newton reports a zero derivative instead of dividing by zero', () => {
  const result = runMethod('newton', {
    f: 'x^2 + 1',
    fprime: '2*x',
    x0: 0,
    stopping: { precision: 1e-8, maxIterations: 10 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'numerical-failure');
  assert.equal(result.error.code, 'zero-derivative');
});

test('secant converges on x^2 - 2', () => {
  const result = runMethod('secant', {
    f: 'x^2 - 2',
    x0: 1,
    x1: 2,
    stopping: { precision: 1e-10, maxIterations: 30 },
    trueRoot: SQRT2
  });

  assertConverged(result);
  assert.ok(Math.abs(result.root - SQRT2) < 1e-9);
  assert.ok(result.records[0].extra.x0 === 1);
  assert.ok(result.records[0].extra.x1 === 2);
});

test('secant rejects identical initial points', () => {
  const result = runMethod('secant', {
    f: 'x^2 - 2',
    x0: 1,
    x1: 1
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'invalid-input');
  assert.equal(result.error.code, 'identical-points');
});

test('bisection rejects a bracket without a sign change', () => {
  const result = runMethod('bisection', {
    f: 'x^2 + 1',
    a: 0,
    b: 2
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'invalid-input');
  assert.equal(result.error.code, 'no-sign-change');
});

test('bisection accepts an exact endpoint root', () => {
  const result = runMethod('bisection', {
    f: 'x - 1',
    a: 1,
    b: 2,
    trueRoot: 1
  });

  assertConverged(result);
  assert.equal(result.terminationReason, 'converged-residual');
  assert.equal(result.root, 1);
  assert.equal(result.trueError, 0);
});

test('max-iterations is reported on the final record', () => {
  const result = runMethod('bisection', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-12, maxIterations: 2 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'max-iterations');
  assert.equal(result.records.length, 2);
  assert.equal(result.records[1].status, 'max-iterations');
});

test('a tiny bracket around tan(x) is not declared a root', () => {
  const result = runMethod('bisection', {
    f: 'tan(x)',
    a: 1,
    b: 2,
    stopping: { precision: 1e-6, maxIterations: 100 }
  });

  assert.equal(result.ok, false);
  assert.notEqual(result.terminationReason, 'converged-bracket');
  assert.notEqual(result.terminationReason, 'converged-residual');
  assert.ok(
    result.terminationReason === 'numerical-failure' || result.terminationReason === 'stagnation',
    `unexpected reason: ${result.terminationReason}`
  );
});

test('fixed point detects a 2-cycle', () => {
  const result = runMethod('fixed-point', {
    g: '1 - x',
    x0: 0,
    stopping: { precision: 1e-12, maxIterations: 20 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'oscillation');
  assert.ok(result.records.length >= 2);
});

test('fixed point reports divergence', () => {
  const result = runMethod('fixed-point', {
    g: '2*x + 1',
    x0: 0,
    stopping: { precision: 1e-12, maxIterations: 100 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'divergence');
});

test('runMethod rejects an unknown method', () => {
  const result = runMethod('not-a-method', { f: 'x' });
  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'invalid-input');
  assert.equal(result.error.code, 'unknown-method');
});

test('createRun exposes a generator that can be stepped and finished', () => {
  const created = createRun('bisection', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-8, maxIterations: 100 },
    trueRoot: SQRT2
  });

  assert.equal(created.ok, true);
  const first = created.generator.next();
  assert.equal(first.done, false);
  assert.equal(first.value.n, 1);

  const result = runToEnd(created.generator);
  assertConverged(result);
  assert.equal(result.records[0], first.value);
  assert.ok(result.records.length > 1);
});

test('algorithms can be called directly with plain functions', () => {
  const result = runToEnd(
    bisection({
      f: (x) => x * x - 2,
      a: 1,
      b: 2,
      stopping: { precision: 1e-8, maxIterations: 100 },
      trueRoot: SQRT2
    })
  );

  assertConverged(result);
  assert.ok(Math.abs(result.root - SQRT2) < 1e-7);
});

test('direct Newton run uses the supplied derivative', () => {
  const result = runToEnd(
    newton({
      f: (x) => x * x - 2,
      fprime: (x) => 2 * x,
      x0: 1,
      stopping: { precision: 1e-12, maxIterations: 30 },
      trueRoot: SQRT2
    })
  );

  assertConverged(result);
  assert.ok(result.evals.fprime > 0);
});

test('direct false position and secant runs match the wrappers', () => {
  const fp = runToEnd(
    falsePosition({
      f: (x) => x ** 3 - x - 2,
      a: 1,
      b: 2,
      stopping: { precision: 1e-9, maxIterations: 100 }
    })
  );
  assertConverged(fp);

  const sc = runToEnd(
    secant({
      f: (x) => x * x - 2,
      x0: 1,
      x1: 2,
      stopping: { precision: 1e-10, maxIterations: 30 }
    })
  );
  assertConverged(sc);
});

test('direct fixed point run works with a plain function', () => {
  const result = runToEnd(
    fixedPoint({
      g: (x) => Math.cos(x),
      x0: 1,
      stopping: { precision: 1e-8, maxIterations: 200 }
    })
  );
  assertConverged(result);
});

test('empirical convergence order is close to 2 for Newton on x^2 - 2', () => {
  const result = runMethod('newton', {
    f: 'x^2 - 2',
    fprime: '2*x',
    x0: 1,
    stopping: { precision: 1e-14, maxIterations: 20 },
    trueRoot: SQRT2
  });

  assertConverged(result);
  assert.ok(result.convergenceOrder !== null);
  assert.ok(result.convergenceOrder > 1.5 && result.convergenceOrder < 2.5, String(result.convergenceOrder));
  assert.ok(result.convergenceOrderSamples > 0);
});

test('estimateConvergenceOrder rejects data without a reference root', () => {
  const estimate = estimateConvergenceOrder([{ x: 1 }, { x: 0.5 }], null);
  assert.equal(estimate.order, null);
  assert.equal(estimate.samples, 0);
});

test('invalid stopping settings fail before any iteration', () => {
  const result = runMethod('bisection', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { absTol: 0 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'invalid-input');
  assert.equal(result.error.code, 'invalid-tolerance');
  assert.equal(result.records.length, 0);
});

test('Newton on 1/x reports divergence instead of a tiny-residual root', () => {
  const result = runMethod('newton', {
    f: '1/x',
    x0: 1,
    derivativeMode: 'symbolic',
    stopping: { precision: 1e-12, maxIterations: 200 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'divergence');
  assert.equal(result.rootVerified, false);
  assert.ok(result.records.length < result.stopping.maxIterations);
});

test('secant on 1/x also refuses to claim a root', () => {
  const result = runMethod('secant', {
    f: '1/x',
    x0: 1,
    x1: 2,
    stopping: { precision: 1e-12, maxIterations: 200 }
  });

  assert.equal(result.ok, false);
  assert.notEqual(result.terminationReason, 'converged-residual');
  assert.equal(result.rootVerified, false);
});

test('Newton on a repeated root converges linearly, not quadratically', () => {
  const result = runMethod('newton', {
    f: '(x-2)^2',
    x0: 1,
    derivativeMode: 'symbolic',
    stopping: { precision: 1e-8, maxIterations: 100 },
    trueRoot: 2
  });

  assertConverged(result);
  assert.ok(result.iterations > 10, `iterations: ${result.iterations}`);
  assert.ok(result.trueError !== null && result.trueError > 1e-6);
  assert.ok(result.trueError < 1e-3);
});

test('bisection refuses an even-multiplicity bracket with no sign change', () => {
  const result = runMethod('bisection', {
    f: '(x-2)^2',
    a: 1,
    b: 3,
    trueRoot: 2
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'invalid-input');
  assert.equal(result.error.code, 'no-sign-change');
  assert.equal(result.records.length, 0);
});

test('first record has null step metrics and nulls stay null', () => {
  const result = runMethod('bisection', {
    f: 'x^2 - 2',
    a: 1,
    b: 2,
    stopping: { precision: 1e-6, maxIterations: 5 }
  });

  const first = result.records[0];
  assert.equal(first.absStepErr, null);
  assert.equal(first.relStepErr, null);
  assert.equal(first.pctErr, null);
  assert.ok(result.records.every((record) => record.extra !== undefined));
});

test('divergence is detected for a divergent fixed-point iteration', () => {
  const result = runMethod('fixed-point', {
    g: '3*x + 1',
    x0: 1,
    stopping: { precision: 1e-12, maxIterations: 200 }
  });

  assert.equal(result.ok, false);
  assert.equal(result.terminationReason, 'divergence');
  assert.ok(result.records.length < result.stopping.maxIterations);
});
