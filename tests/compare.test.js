/**
 * Phase 4 (comparison bench) tests. These exercise the DOM-free comparison
 * helpers with the same numerical core the UI uses.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPARISON_METHODS,
  DEFAULT_COST_WEIGHTS,
  repeatedRootAssessment,
  repeatedRootPreset,
  resolveCostWeights,
  runComparison,
  sensitivitySweep,
  weightedCost
} from '../src/core/compare.js';

/**
 * A fair setup with a valid bracket, point guess, and known root.
 * @returns {object} comparison setup
 */
function setup() {
  return {
    fText: 'x^2 - 2',
    a: 1,
    b: 2,
    x0: 1.5,
    gText: 'x - 0.5*(x^2 - 2)',
    derivativeMode: 'symbolic',
    trueRoot: Math.SQRT2,
    stopping: { precision: 1e-8, maxIterations: 100 }
  };
}

test('comparison runs all five methods with one shared tolerance', () => {
  const comparison = runComparison(setup());
  assert.equal(comparison.ok, true, comparison.error?.message);
  assert.deepEqual(comparison.runs.map((run) => run.method), [...COMPARISON_METHODS]);
  assert.equal(comparison.runs.length, 5);

  for (const run of comparison.runs) {
    assert.equal(run.stopping ?? comparison.stopping.residualTol, 1e-8);
    assert.equal(comparison.stopping.residualTol, 1e-8);
    assert.equal(comparison.stopping.absTol, 1e-8);
    assert.equal(comparison.trueRoot, Math.SQRT2);
    assert.ok(Number.isFinite(run.cost));
    assert.ok(Array.isArray(run.records));
  }

  assert.ok(comparison.runs.every((run) => run.converged), 'all methods should converge here');
  assert.ok(comparison.runs.every((run) => Number.isFinite(run.root)));
});

test('comparison derives an iteration function when none is supplied', () => {
  const input = setup();
  input.gText = '';
  const comparison = runComparison(input);
  assert.equal(comparison.ok, true);
  assert.equal(comparison.gSource, 'auto');
  assert.match(comparison.gText, /x/);
  assert.equal(comparison.runs.find((run) => run.method === 'fixed-point').converged, true);
});

test('weighted cost charges derivatives at the documented rate', () => {
  assert.deepEqual({ ...DEFAULT_COST_WEIGHTS }, { f: 1, fprime: 2 });
  assert.equal(weightedCost({ evals: { f: 7, fprime: 3 } }), 13);
  assert.equal(weightedCost({ evals: { f: 7, fprime: 3 } }, { f: 2, fprime: 5 }), 29);
  assert.equal(weightedCost({}), 0);
});

test('cost weights are configurable and blank inputs fall back to defaults', () => {
  assert.deepEqual(resolveCostWeights(), { f: 1, fprime: 2 });
  assert.deepEqual(resolveCostWeights({ f: NaN, fprime: -1 }), { f: 1, fprime: 2 });
  assert.deepEqual(resolveCostWeights({ f: 3, fprime: 0.5 }), { f: 3, fprime: 0.5 });

  const custom = runComparison({ ...setup(), weights: { f: 2, fprime: 5 } });
  assert.equal(custom.ok, true, custom.error?.message);
  assert.deepEqual(custom.weights, { f: 2, fprime: 5 });
  const newton = custom.runs.find((run) => run.method === 'newton');
  const baseline = runComparison(setup()).runs.find((run) => run.method === 'newton');
  assert.equal(newton.evals.f, baseline.evals.f);
  assert.equal(newton.cost, newton.evals.f * 2 + newton.evals.fprime * 5);
  assert.notEqual(newton.cost, baseline.cost);
});

test('sensitivity sweep translates the whole starting geometry', () => {
  const values = [1.2, 1.5, 1.8];
  const before = JSON.stringify(setup());
  const sweep = sensitivitySweep(setup(), { values });
  assert.equal(sweep.ok, true);
  assert.deepEqual(sweep.values, values);
  assert.equal(sweep.field, 'start');
  assert.equal(sweep.rows.length, values.length);
  assert.equal(JSON.stringify(setup()), before, 'the sweep must not mutate its setup');

  sweep.rows.forEach((row, index) => {
    assert.equal(row.start, values[index]);
    assert.equal(row.runs.length, COMPARISON_METHODS.length);
    for (const run of row.runs) {
      assert.ok(Number.isFinite(run.cost));
      assert.equal(typeof run.converged, 'boolean');
    }
  });
});

test('sensitivity sweep rejects empty and non-finite values', () => {
  const empty = sensitivitySweep(setup(), { values: [] });
  assert.equal(empty.ok, false);
  assert.equal(empty.error.code, 'invalid-sweep');

  const invalid = sensitivitySweep(setup(), { values: [NaN] });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'invalid-sweep');
});

test('repeated-root preset exposes the sign-change and residual gap', () => {
  const preset = repeatedRootPreset();
  assert.equal(preset.fText, '(x - 2)^2');
  const comparison = runComparison(preset);
  assert.equal(comparison.ok, true);

  const byMethod = new Map(comparison.runs.map((run) => [run.method, run]));
  assert.equal(byMethod.get('bisection').status, 'no-sign-change');
  assert.equal(byMethod.get('false-position').status, 'no-sign-change');

  const newton = byMethod.get('newton');
  assert.equal(newton.converged, true);
  assert.ok(newton.order === null || newton.order < 2, 'a repeated root cannot show quadratic order');

  const assessment = repeatedRootAssessment(comparison);
  assert.match(assessment.headline, /methods converged/);
  assert.ok(assessment.points.some((point) => point.includes('sign of f(x)')));
  assert.ok(assessment.points.some((point) => point.includes('residual')));
});

test('an invalid function fails the comparison before any method runs', () => {
  const comparison = runComparison({ ...setup(), fText: 'x +' });
  assert.equal(comparison.ok, false);
  assert.equal(comparison.runs.length, 0);
  assert.ok(comparison.error?.message);
});

test('a missing fixed-point rearrangement fails only that method', () => {
  const comparison = runComparison({ ...setup(), x0: NaN, gText: '' });
  assert.equal(comparison.ok, true);
  const byMethod = new Map(comparison.runs.map((run) => [run.method, run]));
  assert.equal(byMethod.get('fixed-point').converged, false);
  assert.ok(byMethod.get('fixed-point').status);
  assert.equal(byMethod.get('bisection').converged, true, 'other methods remain comparable');
});
