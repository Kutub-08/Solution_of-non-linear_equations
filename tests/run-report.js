#!/usr/bin/env node
/**
 * Phase 9: run every case in `tests/testcases.json` and write the results
 * table into `docs/TEST_RESULTS.md`.
 *
 * The suite is data, not code: cases declare a method, parameters, stopping
 * settings, and an expectation (`root`, `fails`, or `safe`). This runner only
 * executes them through the same public API the UI uses (`runMethod`) and
 * reports function / method / initial conditions / expected / actual /
 * pass-fail. The table replaces the block between the markers below, so earlier
 * phase notes in the same file are preserved.
 *
 * Usage: `npm run report` (or `node tests/run-report.js`).
 * Exit code is 0 only when every case passes.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMethod } from '../src/core/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CASE_FILE = path.join(HERE, 'testcases.json');
const REPORT_FILE = path.join(ROOT, 'docs', 'TEST_RESULTS.md');
const BEGIN = '<!-- phase9-suite:begin -->';
const END = '<!-- phase9-suite:end -->';

/** Group headings, in report order. */
const GROUP_TITLES = {
  required: 'Required scenarios (specification 4)',
  tolerance: 'Tolerance variations',
  limits: 'Iteration-limit variations',
  derivative: 'Derivative behavior',
  input: 'Invalid and rejected inputs',
  interval: 'Different roots by interval or guess'
};

/**
 * Describe a case's function expression.
 * @param {object} params case parameters
 * @returns {string} readable function
 */
function functionOf(params) {
  return params.g !== undefined ? `g(x) = ${params.g}` : `f(x) = ${params.f}`;
}

/**
 * Describe a case's initial conditions from its parameters.
 * @param {object} params case parameters
 * @returns {string} readable initial conditions
 */
function initialOf(params) {
  const parts = [];
  if (params.a !== undefined) parts.push(`a = ${params.a}, b = ${params.b}`);
  if (params.x0 !== undefined) parts.push(`x0 = ${params.x0}`);
  if (params.x1 !== undefined) parts.push(`x1 = ${params.x1}`);
  return parts.join('; ');
}

/**
 * Human-readable expectation for a case.
 * @param {object} test test case
 * @returns {string} expected behavior
 */
function expectedOf(test) {
  const expect = test.expect;
  if (expect.kind === 'root') {
    let text =
      expect.absTol !== undefined
        ? `converged, |x - trueRoot| <= ${expect.absTol}`
        : 'converged';
    if (expect.maxOrder !== undefined) text += `, empirical order <= ${expect.maxOrder}`;
    return text;
  }
  if (expect.kind === 'safe') {
    return `no wrong root (converged within ${expect.absTol}, or failed safely)`;
  }
  return expect.reason ? `fails (${expect.reason})` : 'fails without claiming a root';
}

/**
 * Format a number for the table without exponent noise.
 * @param {number|null|undefined} value number or null
 * @returns {string} formatted value
 */
function fmt(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'n/a';
  return String(Number(value.toPrecision(12)));
}

/**
 * Describe the observed behavior of a finished run.
 * @param {object} result finished run result
 * @returns {string} actual behavior
 */
function actualOf(result) {
  const bits = [result.terminationReason];
  bits.push(`x = ${fmt(result.root)}`);
  if (result.trueError !== null) bits.push(`|err| = ${fmt(result.trueError)}`);
  if (result.convergenceOrder !== null) {
    bits.push(`order ~ ${result.convergenceOrder.toFixed(3)}`);
  }
  bits.push(`${result.iterations} it`);
  if (result.error) bits.push(`code ${result.error.code}`);
  return bits.join(', ');
}

/**
 * Decide whether a finished run meets a case's expectation.
 * @param {object} test test case
 * @param {object} result finished run result
 * @returns {boolean} true when the case passes
 */
function evaluate(test, result) {
  const expect = test.expect;

  if (expect.kind === 'root') {
    if (!result.converged) return false;
    if (
      test.trueRoot !== undefined &&
      !(Math.abs(result.root - test.trueRoot) <= expect.absTol)
    ) {
      return false;
    }
    if (
      expect.maxOrder !== undefined &&
      result.convergenceOrder !== null &&
      result.convergenceOrder > expect.maxOrder
    ) {
      return false;
    }
    return true;
  }

  if (expect.kind === 'safe') {
    // Either it fails without claiming a root, or it converges to the right one.
    if (!result.converged) return true;
    return Math.abs(result.root - test.trueRoot) <= expect.absTol;
  }

  // kind === 'fails'
  if (result.converged) return false;
  if (!expect.reason) return true;
  return result.terminationReason === expect.reason || result.error?.code === expect.reason;
}

/**
 * Escape a cell so the markdown table stays intact.
 * @param {string} text raw cell text
 * @returns {string} escaped cell text
 */
function cell(text) {
  return String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

/**
 * Run one case and return its row data.
 * @param {object} test test case
 * @returns {object} row with pass flag
 */
function runCase(test) {
  const params = { ...test.params, stopping: test.stopping };
  if (test.trueRoot !== undefined) params.trueRoot = test.trueRoot;

  const result = runMethod(test.method, params);
  return {
    test,
    result,
    pass: evaluate(test, result),
    actual: actualOf(result)
  };
}

/**
 * Build the markdown tables for the whole suite.
 * @param {object[]} rows rows from runCase
 * @returns {string} markdown block
 */
function buildMarkdown(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.test.group;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const lines = [];
  const total = rows.length;
  const passed = rows.filter((row) => row.pass).length;

  lines.push('Generated by `tests/run-report.js` from `tests/testcases.json`.');
  lines.push('');
  lines.push(`**Result: ${passed}/${total} passed.**`);
  lines.push('');

  for (const [key, title] of Object.entries(GROUP_TITLES)) {
    const groupRows = groups.get(key);
    if (!groupRows) continue;

    lines.push(`### ${title}`);
    lines.push('');
    lines.push('| ID | Function | Method | Initial conditions | Expected | Actual | Pass |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const row of groupRows) {
      const { test } = row;
      lines.push(
        `| ${cell(test.id)} | ${cell(functionOf(test.params))} | ${cell(test.method)} | ` +
          `${cell(initialOf(test.params))} | ${cell(expectedOf(test))} | ` +
          `${cell(row.actual)} | ${row.pass ? 'PASS' : 'FAIL'} |`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Replace (or append) the generated block inside docs/TEST_RESULTS.md.
 * @param {string} markdown generated tables
 */
function writeReport(markdown) {
  const existing = readFileSync(REPORT_FILE, 'utf8');
  const block = `${BEGIN}\n${markdown}\n${END}`;

  let next;
  const start = existing.indexOf(BEGIN);
  const end = existing.indexOf(END);
  if (start !== -1 && end !== -1 && end > start) {
    next = existing.slice(0, start) + block + existing.slice(end + END.length);
  } else {
    next = `${existing.trimEnd()}\n\n## Required validation suite (Phase 9)\n\n${block}\n`;
  }
  writeFileSync(REPORT_FILE, next, 'utf8');
}

/**
 * Print a plain-text copy of the tables to stdout.
 * @param {object[]} rows rows from runCase
 */
function printSummary(rows) {
  for (const row of rows) {
    const { test } = row;
    console.log(
      `${row.pass ? 'PASS' : 'FAIL'}  ${test.id}  [${test.group}] ${test.method} ` +
        `${functionOf(test.params)} @ ${initialOf(test.params)}\n` +
        `      expected: ${expectedOf(test)}\n` +
        `      actual:   ${row.actual}`
    );
  }
  const passed = rows.filter((row) => row.pass).length;
  console.log(`\n${passed}/${rows.length} passed`);
}

/** Load the case file, run everything, write the report, set the exit code. */
function main() {
  const { cases } = JSON.parse(readFileSync(CASE_FILE, 'utf8'));
  const rows = cases.map(runCase);

  printSummary(rows);
  writeReport(buildMarkdown(rows));
  console.log(`report written to ${path.relative(ROOT, REPORT_FILE)}`);

  const failed = rows.filter((row) => !row.pass);
  if (failed.length > 0) {
    console.error(`\n${failed.length} case(s) failed: ${failed.map((row) => row.test.id).join(', ')}`);
    process.exitCode = 1;
  }
}

main();
