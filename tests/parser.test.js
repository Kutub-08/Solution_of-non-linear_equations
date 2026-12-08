/**
 * Phase 1 tests: safe parsing, validation, discontinuity detection, and
 * derivative support.
 *
 * Run with: npm test
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compileExpression,
  parseExpression,
  normalizeSource
} from '../src/parser/expression.js';
import {
  analyzeFunction,
  validateRange,
  validateStopping,
  validateMethodInputs,
  normalizeMethodId
} from '../src/parser/validate.js';
import {
  symbolicDerivative,
  numericDerivative,
  createDerivative,
  suggestFixedPointRearrangements
} from '../src/parser/derivative.js';

/** Assert that two numbers are within an absolute tolerance. */
function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    message ?? `expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

/** Return true when any issue has the given code. */
function hasIssue(report, code) {
  return report.issues.some((entry) => entry.code === code);
}

// ---------------------------------------------------------------------------
// Expression parsing and safety
// ---------------------------------------------------------------------------

test('normalizes Unicode minus, times, divide, and pi', () => {
  assert.equal(normalizeSource('  x \u2212 1 '), 'x - 1');
  assert.equal(normalizeSource('2 \u00d7 x \u00f7 4'), '2 * x / 4');
  assert.equal(normalizeSource('\u03c0 * x'), 'pi * x');
});

test('compiles polynomial, rational, exponential, log, trig, and combined functions', () => {
  const cases = [
    ['x^3 - x - 2', 1.5, -0.125],
    ['(x^2 - 1)/(x + 2)', 1, 0],
    ['exp(-x) - x', 0, 1],
    ['ln(x) + x - 2', Math.E, Math.E - 1],
    ['sin(x)*cos(2x) + 0.3', 0, 0.3],
    ['2x + 1', 3, 7],
    ['sqrt(x) + cbrt(x)', 8, Math.sqrt(8) + 2]
  ];

  for (const [text, x, expected] of cases) {
    const compiled = compileExpression(text);
    assert.equal(compiled.ok, true, `failed to compile ${text}: ${compiled.error?.message}`);
    assertClose(compiled.fn(x), expected, 1e-12, `${text} at x=${x}`);
  }
});

test('ln is accepted as an alias for natural log', () => {
  const compiled = compileExpression('ln(x)');
  assert.equal(compiled.ok, true);
  assertClose(compiled.fn(Math.E), 1, 1e-12);
  assert.match(compiled.node.toString(), /log/);
});

test('implicit multiplication is accepted', () => {
  const compiled = compileExpression('2x + 3(x + 1)');
  assert.equal(compiled.ok, true);
  assertClose(compiled.fn(2), 13, 1e-12);
});

test('evaluation distinguishes real finite, infinite, and complex results', () => {
  const finite = compileExpression('x^2');
  assert.deepEqual(finite.evalDetailed(3), { value: 9, real: true, finite: true, error: null });

  const infinite = compileExpression('1/x');
  const atZero = infinite.evalDetailed(0);
  assert.equal(atZero.real, true);
  assert.equal(atZero.finite, false);
  assert.equal(atZero.value, Infinity);

  const complex = compileExpression('sqrt(-1)');
  const complexDetail = complex.evalDetailed(0);
  assert.equal(complexDetail.real, false);
  assert.equal(complexDetail.finite, false);
  assert.ok(Number.isNaN(complexDetail.value));
  assert.equal(complexDetail.error, 'complex-result');
});

test('rejects empty, malformed, and over-long expressions', () => {
  assert.equal(compileExpression('').error.code, 'empty-expression');
  assert.equal(compileExpression('   ').error.code, 'empty-expression');
  assert.equal(compileExpression(42).error.code, 'empty-expression');
  assert.equal(compileExpression('2x+').error.code, 'syntax-error');
  assert.equal(compileExpression('sin(').error.code, 'syntax-error');
  assert.equal(compileExpression('x^^2').error.code, 'syntax-error');
  assert.equal(compileExpression(`${'x+'.repeat(1100)}x`).error.code, 'expression-too-long');
});

test('rejects malicious, assignment, and unsupported syntax', () => {
  const cases = [
    ['process.exit()', 'unsafe-function'],
    ['globalThis.process.exit()', 'unsafe-function'],
    ['import("fs")', 'unsafe-function'],
    ['eval("1+1")', 'unsafe-function'],
    ['x = 2', 'unsafe-assignment'],
    ['f(x) = x', 'unsafe-assignment'],
    ['x < 2', 'unsafe-operator'],
    ['x!', 'unsafe-operator'],
    ['[1, 2]', 'unsafe-syntax'],
    ['{a: 1}', 'unsafe-syntax'],
    ['2 cm', 'unsafe-symbol'],
    ['x(2)', 'unsafe-function'],
    ['"abc"', 'unsafe-constant']
  ];

  for (const [text, code] of cases) {
    const result = compileExpression(text);
    assert.equal(result.ok, false, `${text} should be rejected`);
    assert.equal(result.error.code, code, `${text} should fail with ${code}`);
  }
});

test('rejects extremely deeply nested expressions', () => {
  const text = `${'('.repeat(220)}x${')'.repeat(220)}`;
  const result = compileExpression(text);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'expression-too-deep');
});

test('parseExpression returns an AST without compiling', () => {
  const parsed = parseExpression('x^2 - 1');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.node.type, 'OperatorNode');
  assert.equal(parsed.fn, null);
});

// ---------------------------------------------------------------------------
// Numeric input validation
// ---------------------------------------------------------------------------

test('validateRange accepts valid ranges and rejects invalid ones', () => {
  assert.equal(validateRange(-5, 5).ok, true);
  assert.equal(validateRange(2, 1).ok, false);
  assert.equal(validateRange(1, 1).ok, false);
  assert.equal(validateRange(Number.NaN, 1).ok, false);
  assert.equal(validateRange(0, Infinity).ok, false);
  assert.equal(validateRange(0, 1e-13).ok, true);
  assert.equal(validateRange(0, 1e-13).issues[0].severity, 'warning');
  assert.equal(validateRange(-1e308, 1e308).ok, false);
});

test('validateStopping checks tolerances and iteration limits', () => {
  const good = validateStopping({
    absTol: 1e-6,
    relTol: 1e-6,
    residualTol: 1e-6,
    maxIterations: 100,
    precision: 1e-15
  });
  assert.equal(good.ok, true);
  assert.equal(good.issues.length, 0);

  assert.equal(validateStopping({ absTol: 0 }).ok, false);
  assert.equal(validateStopping({ relTol: -1 }).ok, false);
  assert.equal(validateStopping({ residualTol: Number.NaN }).ok, false);
  assert.equal(validateStopping({ maxIterations: 0 }).ok, false);
  assert.equal(validateStopping({ maxIterations: 2.5 }).ok, false);
  assert.equal(validateStopping({ precision: -1 }).ok, false);

  const loose = validateStopping({ absTol: 2 });
  assert.equal(loose.ok, true);
  assert.equal(loose.issues[0].code, 'loose-tolerance');
});

test('validateMethodInputs enforces each method contract', () => {
  assert.equal(validateMethodInputs('bisection', { a: 0, b: 1 }).ok, true);
  assert.equal(validateMethodInputs('Bisection', { a: 0, b: 1 }).ok, true);
  assert.equal(validateMethodInputs('falsePosition', { a: 0, b: 1 }).method, 'false-position');
  assert.equal(validateMethodInputs('Regula Falsi', { a: 0, b: 1 }).method, 'false-position');
  assert.equal(validateMethodInputs('bisection', { a: 1, b: 0 }).ok, false);
  assert.equal(validateMethodInputs('bisection', { a: 1, b: 1 }).ok, false);

  assert.equal(validateMethodInputs('newton', { x0: 1, derivativeMode: 'symbolic' }).ok, true);
  assert.equal(validateMethodInputs('newton', { x0: 1, derivativeMode: 'user' }).ok, false);
  assert.equal(
    validateMethodInputs('newton', { x0: 1, derivativeMode: 'user', derivativeText: '2x' }).ok,
    true
  );
  assert.equal(validateMethodInputs('newton', { x0: 1, derivativeMode: 'bogus' }).ok, false);

  assert.equal(validateMethodInputs('secant', { x0: 1, x1: 2 }).ok, true);
  assert.equal(validateMethodInputs('secant', { x0: 1, x1: 1 }).ok, false);

  assert.equal(validateMethodInputs('fixed-point', { x0: 1, gText: 'cos(x)' }).ok, true);
  assert.equal(validateMethodInputs('fixed-point', { x0: 1, gText: '' }).ok, false);

  assert.equal(validateMethodInputs('unknown', {}).ok, false);
  assert.equal(normalizeMethodId('fixed_point'), 'fixed-point');
  assert.equal(normalizeMethodId('nope'), null);
});

// ---------------------------------------------------------------------------
// Function analysis: domains, overflow, discontinuities, sign changes
// ---------------------------------------------------------------------------

test('analyzes a standard cubic and finds a root candidate', () => {
  const report = analyzeFunction('x^3 - x - 2', { xmin: -5, xmax: 5 });
  assert.equal(report.ok, true);
  assert.equal(report.features.fullyDefined, true);
  assert.equal(report.features.hasDiscontinuity, false);
  assert.equal(report.signChanges.length, 1);
  assert.equal(report.signChanges[0].kind, 'root-candidate');
  assertClose(report.signChanges[0].approxRoot, 1.5213797, 1e-6);
});

test('finds both roots of x^2 - 2 on a symmetric range', () => {
  const report = analyzeFunction('x^2 - 2', { xmin: -5, xmax: 5 });
  assert.equal(report.ok, true);
  assert.equal(report.signChanges.length, 2);
  const roots = report.signChanges.map((entry) => entry.approxRoot).sort((a, b) => a - b);
  assertClose(roots[0], -Math.SQRT2, 1e-6);
  assertClose(roots[1], Math.SQRT2, 1e-6);
});

test('warns about a partial domain instead of hiding it', () => {
  const report = analyzeFunction('ln(x) + x - 2', { xmin: -1, xmax: 3 });
  assert.equal(report.ok, true);
  assert.equal(report.features.fullyDefined, false);
  assert.equal(hasIssue(report, 'undefined-region'), true);
  assert.equal(hasIssue(report, 'non-finite-region'), true);
  const root = report.signChanges.find((entry) => entry.kind === 'root-candidate');
  assert.ok(root, 'expected a root candidate on the positive part of the domain');
  assertClose(root.approxRoot, 1.5571456, 1e-6);
});

test('detects the false bracket in 1/x as a discontinuity, not a root', () => {
  const report = analyzeFunction('1/x', { xmin: -1, xmax: 1 });
  assert.equal(report.ok, true);
  assert.equal(report.features.hasDiscontinuity, true);
  assert.equal(hasIssue(report, 'non-finite-region'), true);
  assert.equal(hasIssue(report, 'discontinuity'), true);
  assert.equal(report.signChanges.length, 1);
  assert.equal(report.signChanges[0].kind, 'discontinuity');
  assert.equal(report.features.hasSignChange, false);
  assert.equal(report.samples.nonFinite, 1);
  assert.equal(report.samples.infinite, 1);
  assert.equal(report.samples.nan, 0);
});

test('detects the pole of tan(x) as a discontinuity', () => {
  const report = analyzeFunction('tan(x)', { xmin: 1, xmax: 4 });
  assert.equal(report.ok, true);
  assert.equal(report.features.hasDiscontinuity, true);
  assert.equal(report.signChanges.some((entry) => entry.kind === 'discontinuity'), true);

  const realRoot = report.signChanges.find((entry) => entry.kind === 'root-candidate');
  assert.ok(realRoot, 'tan(x) has a genuine root at pi inside [1, 4]');
  assertClose(realRoot.approxRoot, Math.PI, 1e-6);
});

test('reports non-real and non-finite functions as errors', () => {
  const complexReport = analyzeFunction('log(-1)', { xmin: -1, xmax: 1 });
  assert.equal(complexReport.ok, false);
  assert.equal(hasIssue(complexReport, 'no-real-values'), true);

  const sqrtReport = analyzeFunction('sqrt(-1)', { xmin: -1, xmax: 1 });
  assert.equal(sqrtReport.ok, false);
  assert.equal(hasIssue(sqrtReport, 'no-real-values'), true);

  const divideReport = analyzeFunction('1/0', { xmin: -1, xmax: 1 });
  assert.equal(divideReport.ok, false);
  assert.equal(hasIssue(divideReport, 'non-finite-everywhere'), true);
  assert.equal(divideReport.samples.infinite, 1001);
  assert.equal(divideReport.samples.nan, 0);
});

test('reports overflow at the edge of an overly wide exponential range', () => {
  const report = analyzeFunction('exp(x)', { xmin: 0, xmax: 1000 });
  assert.equal(report.ok, true);
  assert.equal(report.features.fullyDefined, false);
  assert.equal(hasIssue(report, 'non-finite-region'), true);
  assert.match(
    report.issues.find((entry) => entry.code === 'non-finite-region').message,
    /overflow|non-finite/i
  );
});

test('recognizes an exact sampled root and a repeated root without sign change', () => {
  const linear = analyzeFunction('x', { xmin: -1, xmax: 1 });
  assert.equal(linear.signChanges.some((entry) => entry.kind === 'exact-root'), true);
  assertClose(linear.signChanges.find((entry) => entry.kind === 'exact-root').approxRoot, 0, 1e-12);

  const repeated = analyzeFunction('(x-2)^2', { xmin: -5, xmax: 5 });
  assert.equal(repeated.ok, true);
  assert.equal(repeated.signChanges.every((entry) => entry.kind !== 'root-candidate'), true);
  assert.equal(repeated.features.hasDiscontinuity, false);
});

test('detects an identically zero function without producing a thousand roots', () => {
  const report = analyzeFunction('0', { xmin: -5, xmax: 5 });
  assert.equal(report.ok, true);
  assert.equal(report.features.identicallyZero, true);
  assert.equal(report.signChanges.length, 1);
  assert.equal(report.signChanges[0].kind, 'identically-zero');
});

test('a function with no sign change is valid but has no root candidate', () => {
  const report = analyzeFunction('x^2 + 1', { xmin: -5, xmax: 5 });
  assert.equal(report.ok, true);
  assert.equal(report.features.hasSignChange, false);
  assert.equal(report.signChanges.length, 0);
});

test('analysis accepts a precompiled expression and rejects invalid input', () => {
  const compiled = compileExpression('cos(x) - x');
  const report = analyzeFunction(compiled, { xmin: 0, xmax: 2 });
  assert.equal(report.ok, true);
  assertClose(report.signChanges[0].approxRoot, 0.7390851, 1e-6);

  const syntax = analyzeFunction('2x+', { xmin: -1, xmax: 1 });
  assert.equal(syntax.ok, false);
  assert.equal(hasIssue(syntax, 'syntax-error'), true);

  const unsafe = analyzeFunction('process.exit()', { xmin: -1, xmax: 1 });
  assert.equal(unsafe.ok, false);
  assert.equal(hasIssue(unsafe, 'unsafe-function'), true);

  const badRange = analyzeFunction('x', { xmin: 1, xmax: -1 });
  assert.equal(badRange.ok, false);
  assert.equal(hasIssue(badRange, 'invalid-range'), true);
});

// ---------------------------------------------------------------------------
// Derivatives
// ---------------------------------------------------------------------------

test('symbolic derivative matches the analytic derivative', () => {
  const derivative = symbolicDerivative('x^3 - x - 2');
  assert.equal(derivative.ok, true);
  assertClose(derivative.fn(1.5), 5.75, 1e-12);
  assert.match(derivative.text, /3/);
});

test('symbolic derivative supports natural log via the ln alias', () => {
  const derivative = symbolicDerivative('ln(x)');
  assert.equal(derivative.ok, true);
  assertClose(derivative.fn(2), 0.5, 1e-12);
});

test('symbolic derivative fails clearly for unsupported or invalid input', () => {
  const unsupported = symbolicDerivative('min(x, 2)');
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.error.code, 'derivative-unsupported');

  const invalid = symbolicDerivative('2x+');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'syntax-error');
});

test('numeric central difference is accurate for a smooth function', () => {
  const compiled = compileExpression('x^3 - x - 2');
  const estimate = numericDerivative(compiled.fn, 1.5);
  assertClose(estimate, 5.75, 1e-6);

  const sine = compileExpression('sin(x)');
  assertClose(numericDerivative(sine.fn, 0, { h: 1e-5 }), 1, 1e-8);
});

test('numeric derivative falls back to one side at a domain boundary', () => {
  const compiled = compileExpression('sqrt(x)');
  const estimate = numericDerivative(compiled.fn, 0);
  assert.equal(Number.isFinite(estimate), true);
  assert.ok(estimate > 0);
});

test('numeric derivative returns NaN for invalid points and steps', () => {
  const compiled = compileExpression('x^2');
  assert.ok(Number.isNaN(numericDerivative(compiled.fn, Number.NaN)));
  assert.ok(Number.isNaN(numericDerivative(compiled.fn, 1, { h: 0 })));
  assert.ok(Number.isNaN(numericDerivative(null, 1)));
});

test('createDerivative supports symbolic, numeric, and user modes', () => {
  const symbolic = createDerivative({ mode: 'symbolic', fText: 'x^3 - x - 2' });
  assert.equal(symbolic.ok, true);
  assertClose(symbolic.fprime(1.5), 5.75, 1e-12);

  const numeric = createDerivative({ mode: 'numeric', fText: 'x^3 - x - 2' });
  assert.equal(numeric.ok, true);
  assertClose(numeric.fprime(1.5), 5.75, 1e-6);

  const user = createDerivative({
    mode: 'user',
    fText: 'x^3 - x - 2',
    derivativeText: '3x^2 - 1'
  });
  assert.equal(user.ok, true);
  assertClose(user.fprime(1.5), 5.75, 1e-12);

  const compiled = compileExpression('x^3 - x - 2');
  const fromCompiled = createDerivative({ mode: 'symbolic', f: compiled });
  assert.equal(fromCompiled.ok, true);
  assertClose(fromCompiled.fprime(1.5), 5.75, 1e-12);
});

test('createDerivative rejects invalid modes and missing user input', () => {
  assert.equal(createDerivative({ mode: 'bogus', fText: 'x' }).error.code, 'invalid-derivative-mode');
  assert.equal(createDerivative({ mode: 'user', fText: 'x' }).error.code, 'empty-derivative');
  assert.equal(createDerivative({ mode: 'user', fText: 'x', derivativeText: '2x+' }).error.code, 'syntax-error');
  assert.equal(createDerivative({ mode: 'symbolic' }).error.code, 'missing-function');
  assert.equal(createDerivative({ mode: 'symbolic', fText: 'min(x, 2)' }).error.code, 'derivative-unsupported');
});

// ---------------------------------------------------------------------------
// Fixed-point rearrangement suggestions
// ---------------------------------------------------------------------------

test('suggests stable fixed-point rearrangements for cos(x) - x', () => {
  const result = suggestFixedPointRearrangements('cos(x) - x', 0.7);
  assert.equal(result.ok, true);
  assert.ok(result.suggestions.length >= 2);
  assert.equal(result.suggestions[0].stable, true);
  assert.ok(Math.abs(result.suggestions[0].gprimeAtX0) < 1);

  for (let index = 1; index < result.suggestions.length; index += 1) {
    const previous = result.suggestions[index - 1];
    const current = result.suggestions[index];
    if (previous.stable === current.stable && previous.gprimeAtX0 !== null && current.gprimeAtX0 !== null) {
      assert.ok(Math.abs(previous.gprimeAtX0) <= Math.abs(current.gprimeAtX0));
    }
  }

  const suggestion = result.suggestions[0];
  const f0 = Math.cos(0.7) - 0.7;
  assertClose(suggestion.gAtX0, 0.7 + suggestion.weight * f0, 1e-12);
});

test('reports when no simple rearrangement is locally stable', () => {
  const result = suggestFixedPointRearrangements('x^3 - x - 2', 1.5);
  assert.equal(result.ok, true);
  assert.equal(result.suggestions.every((entry) => entry.stable === false), true);
  assertClose(result.suggestions[0].gprimeAtX0, -1.875, 1e-5);
});

test('rejects invalid fixed-point suggestion input', () => {
  assert.equal(suggestFixedPointRearrangements('2x+', 1).ok, false);
  assert.equal(suggestFixedPointRearrangements('x^2 - 2', Number.NaN).ok, false);
  assert.equal(suggestFixedPointRearrangements('1/x', 0).ok, false);
});
