/**
 * Phase 5 analysis-series tests. The plot controller itself needs a browser,
 * but the data preparation is pure and is verified here under Node.js.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisSeries, isBracketingMethod } from '../src/ui/analysisData.js';

/**
 * A small bisection-like record set with a zero step and zero width.
 * @returns {object[]} records
 */
function records() {
  return [
    { n: 1, x: 1.5, fx: 0.25, absStepErr: null, extra: { width: 1 } },
    { n: 2, x: 1.4, fx: -0.04, absStepErr: 0.1, extra: { width: 0.5 } },
    { n: 3, x: 1.414, fx: 1e-6, absStepErr: 0, extra: { width: 0 } }
  ];
}

test('linear series keep zero values and skip unavailable ones', () => {
  const prepared = buildAnalysisSeries(records(), { method: 'bisection', logScale: false });

  assert.equal(prepared.hasRecords, true);
  assert.equal(prepared.hasWidth, true);
  assert.deepEqual(prepared.series.approx.points.map((point) => point.y), [1.5, 1.4, 1.414]);
  assert.deepEqual(prepared.series.error.points.map((point) => point.y), [0.1, 0]);
  assert.equal(prepared.series.error.missing, 1);
  assert.deepEqual(prepared.series.residual.points.map((point) => point.y), [0.25, 0.04, 1e-6]);
  assert.deepEqual(prepared.series.width.points.map((point) => point.y), [1, 0.5, 0]);
  assert.equal(prepared.skippedTotal, 0);
  assert.match(prepared.note, /Linear scale/);
});

test('log series omit non-positive values and report how many were skipped', () => {
  const prepared = buildAnalysisSeries(records(), { method: 'bisection', logScale: true });

  assert.deepEqual(prepared.series.error.points.map((point) => point.y), [0.1]);
  assert.deepEqual(prepared.series.width.points.map((point) => point.y), [1, 0.5]);
  assert.deepEqual(prepared.series.residual.points.map((point) => point.y), [0.25, 0.04, 1e-6]);
  assert.equal(prepared.series.error.skipped, 1);
  assert.equal(prepared.series.width.skipped, 1);
  assert.equal(prepared.skippedTotal, 2);
  assert.match(prepared.note, /omits 2/);
});

test('open methods have no interval-width series', () => {
  assert.equal(isBracketingMethod('newton'), false);
  assert.equal(isBracketingMethod('bisection'), true);
  assert.equal(isBracketingMethod('false-position'), true);

  const prepared = buildAnalysisSeries(records(), { method: 'newton', logScale: false });
  assert.equal(prepared.hasWidth, false);
  assert.equal(prepared.series.width.points.length, 0);
  assert.match(prepared.note, /no interval width/);
});

test('interval width falls back to the stored bracket endpoints', () => {
  const prepared = buildAnalysisSeries(
    [{ n: 1, x: 2, fx: 0, absStepErr: null, extra: { a: 1, b: 3 } }],
    { method: 'false-position', logScale: false }
  );
  assert.deepEqual(prepared.series.width.points, [{ n: 1, y: 2 }]);
});

test('an empty run returns an explanatory note instead of a broken series', () => {
  const prepared = buildAnalysisSeries([], { method: 'bisection', logScale: false });
  assert.equal(prepared.hasRecords, false);
  assert.equal(prepared.series.approx.points.length, 0);
  assert.match(prepared.note, /Run a method/);
});
