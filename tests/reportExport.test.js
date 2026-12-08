/**
 * Phase 7 report and export tests.
 *
 * These modules are deliberately DOM-free until a download or chart is
 * requested, so the CSV text and report model can be checked under Node.js.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildComparisonCsv, buildCsv, exportSummary } from '../src/ui/export.js';
import { methodColumns, methodColumnValue } from '../src/ui/methodColumns.js';
import {
  buildReportModel,
  describeInitialConditions,
  reportMetricRows,
  stoppingRows
} from '../src/ui/reportData.js';
import { runComparison } from '../src/core/compare.js';

/**
 * Build one representative record per method.
 * @param {string} method canonical method id
 * @returns {object} record
 */
function recordFor(method) {
  const extra = {
    bisection: { a: 1, b: 2, width: 1 },
    'false-position': { a: 1, b: 2, width: 1 },
    'fixed-point': { gx: 1.414 },
    newton: { fprime: 0.7071 },
    secant: { x1: 1 }
  }[method];

  return {
    n: 1,
    x: method === 'bisection' || method === 'false-position' ? 1.5 : 1.5,
    fx: 0.25,
    absStepErr: null,
    relStepErr: null,
    pctErr: null,
    extra,
    evals: { f: 3, fprime: method === 'newton' ? 1 : 0 },
    status: 'iterating'
  };
}

test('method columns expose the expected values and mark unavailable ones N/A', () => {
  assert.deepEqual(
    methodColumns('bisection').map((column) => column.key),
    ['a', 'b', 'c', 'width']
  );
  assert.equal(methodColumnValue(recordFor('bisection'), 'c'), 1.5);
  assert.equal(methodColumnValue(recordFor('fixed-point'), 'gx'), 1.414);
  assert.equal(methodColumnValue(recordFor('newton'), 'fprime'), 0.7071);
  assert.equal(methodColumnValue(recordFor('secant'), 'xprev'), 1);
  assert.equal(methodColumnValue(recordFor('newton'), 'gx'), null);
  assert.deepEqual(methodColumns('unknown'), []);
});

test('iteration CSV includes method columns, setup, and resolved tolerances', () => {
  const record = recordFor('bisection');
  record.status = 'converged-bracket';
  const csv = buildCsv({
    method: 'bisection',
    fText: 'x^2 - 2',
    params: { a: 1, b: 2 },
    stopping: { precision: 1e-8, absTol: 1e-3, maxIterations: 50 },
    records: [record],
    result: {
      terminationReason: 'converged-bracket',
      stopping: {
        precision: 1e-8,
        absTol: 1e-3,
        relTol: null,
        residualTol: 1e-6,
        bracketTol: 1e-9,
        maxIterations: 50
      }
    }
  });
  const lines = csv.trim().split(/\r?\n/);

  assert.match(lines[0], /^iteration,x,f_x,abs_step_error/);
  assert.match(lines[0], /,a,b,c,width,status,/);
  assert.match(lines[0], /initial_conditions,precision,abs_step_tolerance/);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /converged-bracket/);
  assert.match(lines[1], /x\^2 - 2/);
  assert.match(lines[1], /0\.001/);
  assert.match(lines[1], /0\.000001/);
  assert.equal(
    lines[1].includes('a = 1 · b = 2'),
    true,
    'the initial condition should be recorded in the CSV'
  );
});

test('fixed-point CSV labels the residual as g_x_minus_x', () => {
  const csv = buildCsv({
    method: 'fixed-point',
    fText: 'cos(x) - x',
    params: { x0: 1, gText: 'cos(x)' },
    records: [recordFor('fixed-point')],
    result: null
  });
  const header = csv.split(/\r?\n/)[0];

  assert.match(header, /g_x_minus_x/);
  assert.match(header, /,g_x,/);
  assert.doesNotMatch(header, /,f_x,/);
});

test('missing values become empty CSV fields instead of zero', () => {
  const record = recordFor('newton');
  const csv = buildCsv({
    method: 'newton',
    fText: 'x^2 - 2',
    params: { x0: 1.5 },
    records: [record],
    result: null
  });
  const fields = csv.trim().split(/\r?\n/)[1].split(',');

  assert.equal(fields[3], '');
  assert.equal(fields[4], '');
  assert.equal(fields[5], '');
});

test('comparison CSV has one row per method plus shared setup and weights', () => {
  const comparison = runComparison({
    fText: 'x^2 - 2',
    a: 1,
    b: 2,
    x0: 1.5,
    trueRoot: Math.SQRT2,
    stopping: { precision: 1e-8, maxIterations: 60 }
  });
  assert.equal(comparison.ok, true, comparison.error?.message);

  const csv = buildComparisonCsv({ comparison });
  const lines = csv.trim().split(/\r?\n/);
  assert.match(lines[0], /^function,reference_root,precision/);
  assert.match(lines[0], /cost_weight_f,cost_weight_fprime,elapsed_ms,message/);
  assert.equal(lines.length, 6, 'header plus all five methods');

  const bisection = lines.find((line) => line.includes(',bisection,'));
  assert.ok(bisection, 'bisection row is present');
  assert.match(bisection, /a = 1 · b = 2/);
  assert.match(bisection, /,1e-8,/, 'shared precision is repeated per row');
  assert.match(bisection, /,1,2,/, 'cost weights are recorded');
});

test('comparison CSV remains a valid header when the comparison failed', () => {
  const csv = buildComparisonCsv({
    comparison: { ok: false, runs: [], error: { code: 'invalid-input' } }
  });
  const lines = csv.trim().split(/\r?\n/);

  assert.equal(lines.length, 1);
  assert.match(lines[0], /^function,reference_root/);
});

test('initial conditions are described for every method', () => {
  assert.match(describeInitialConditions('bisection', { a: 1, b: 2 }), /a = 1 · b = 2/);
  assert.match(
    describeInitialConditions('fixed-point', { x0: 1, gText: 'cos(x)' }),
    /x0 = 1 · g\(x\) = cos\(x\)/
  );
  assert.match(
    describeInitialConditions('newton', { x0: 1.5, derivativeMode: 'numeric' }),
    /derivative: numeric/
  );
  assert.match(describeInitialConditions('secant', { x0: 1, x1: 2 }), /x0 = 1 · x1 = 2/);
  assert.equal(describeInitialConditions('unknown'), 'N/A');
});

test('stopping rows render N/A for settings that were not supplied', () => {
  const rows = stoppingRows({ precision: 1e-8, maxIterations: 100 });

  assert.deepEqual(rows[0], { label: 'Shared precision', value: '1e-8' });
  assert.deepEqual(rows[2], { label: 'Relative step tol', value: 'N/A' });
  assert.deepEqual(rows[5], { label: 'Max iterations', value: '100' });
});

test('report model combines the run, tolerances, metrics, and comparison', () => {
  const comparison = runComparison({
    fText: 'x^2 - 2',
    a: 1,
    b: 2,
    x0: 1.5,
    trueRoot: Math.SQRT2,
    stopping: { precision: 1e-8, maxIterations: 60 }
  });
  const records = [
    {
      n: 1,
      x: 1.5,
      fx: 0.25,
      absStepErr: null,
      relStepErr: null,
      pctErr: null,
      evals: { f: 2, fprime: 0 },
      extra: { a: 1, b: 2, width: 1 },
      status: 'iterating'
    },
    {
      n: 2,
      x: 1.4142135623730951,
      fx: -4.440892098500626e-16,
      absStepErr: 0.08578643762690485,
      relStepErr: 0.057190958417936644,
      pctErr: 5.719095841793664,
      evals: { f: 4, fprime: 0 },
      extra: { a: 1, b: 2, width: 0.5 },
      status: 'converged-residual'
    }
  ];
  const result = {
    converged: true,
    terminationReason: 'converged-residual',
    root: records[1].x,
    fx: records[1].fx,
    evals: records[1].evals,
    elapsedMs: 1.25,
    stopping: {
      precision: 1e-8,
      absTol: null,
      relTol: null,
      residualTol: null,
      bracketTol: null,
      maxIterations: 100
    },
    message: 'Converged: the residual passed local verification.',
    records
  };

  const model = buildReportModel({
    method: 'bisection',
    fText: 'x^2 - 2',
    params: { a: 1, b: 2 },
    stopping: result.stopping,
    records,
    result,
    comparison
  });

  assert.equal(model.hasRun, true);
  assert.equal(model.hasComparison, true);
  assert.equal(model.method.name, 'Bisection');
  assert.equal(model.final.status, 'converged-residual');
  assert.equal(model.final.statusLabel, 'converged · residual');
  assert.equal(model.final.approximation, records[1].x);
  assert.equal(model.comparison.rows.length, 5);
  assert.match(model.functionText, /x\^2 - 2/);

  const metrics = reportMetricRows(model);
  assert.ok(metrics.some((row) => row.label === 'Final approximation'));
  assert.ok(metrics.some((row) => row.label === 'f evaluations' && row.value === '4'));
  assert.ok(metrics.some((row) => row.label === 'Compute time' && /1\.25 ms/.test(row.value)));
});

test('report model has an honest empty state and no invented comparison', () => {
  const model = buildReportModel({
    method: 'secant',
    fText: 'x^2 - 2',
    params: { x0: 1, x1: 2 },
    records: [],
    result: null,
    comparison: null
  });

  assert.equal(model.hasRun, false);
  assert.equal(model.hasComparison, false);
  assert.equal(model.final.approximation, null);
  assert.equal(model.final.statusLabel, 'idle');
  assert.match(describeInitialConditions('secant', { x0: 1, x1: 2 }), /x0 = 1 · x1 = 2/);
});

test('export summary describes the ledger and handles an empty run', () => {
  assert.match(exportSummary([], null), /Run at least one iteration/);
  const summary = exportSummary(
    [{ n: 1, x: 1.4142135623730951 }],
    { root: 1.4142135623730951 }
  );
  assert.match(summary, /1 iteration ready/);
  assert.match(summary, /1\.414214/);
});
