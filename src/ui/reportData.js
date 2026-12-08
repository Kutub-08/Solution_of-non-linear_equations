/**
 * Pure report model construction.
 *
 * The report view, the comparison summary CSV, and the tests all need the same
 * description of a run: its setup, resolved tolerances, final status, and
 * performance counters. Building that model without the DOM keeps the wording
 * testable under Node.js and keeps the renderer free of numerical logic.
 */

import { getMethod } from './methods.js';
import {
  NOT_AVAILABLE,
  formatInteger,
  formatNumber,
  formatTolerance,
  statusLabel
} from './format.js';

/**
 * Format one initial-condition value.
 * @param {number|null|undefined} value numeric value
 * @returns {string} display text
 */
function valueOrNa(value) {
  return Number.isFinite(value) ? formatNumber(value, { digits: 10 }) : NOT_AVAILABLE;
}

/**
 * Describe the starting data a method actually uses.
 *
 * The comparison bench passes `initial` objects from the core; the main form
 * passes the live parameter object. Both use the same field names (`a`, `b`,
 * `x0`, `x1`, `g`/`gText`, `derivativeMode`).
 * @param {string} method canonical method id
 * @param {object} [params] method parameters
 * @returns {string} one-line description
 */
export function describeInitialConditions(method, params = {}) {
  const source = params && typeof params === 'object' ? params : {};

  if (method === 'bisection' || method === 'false-position') {
    return `a = ${valueOrNa(source.a)} · b = ${valueOrNa(source.b)}`;
  }

  if (method === 'fixed-point') {
    const g = typeof source.g === 'string' ? source.g : source.gText;
    const gText = typeof g === 'string' && g.trim() ? g.trim() : NOT_AVAILABLE;
    return `x0 = ${valueOrNa(source.x0)} · g(x) = ${gText}`;
  }

  if (method === 'newton') {
    const mode = source.derivativeMode ?? 'symbolic';
    return `x0 = ${valueOrNa(source.x0)} · derivative: ${mode}`;
  }

  if (method === 'secant') {
    return `x0 = ${valueOrNa(source.x0)} · x1 = ${valueOrNa(source.x1)}`;
  }

  return NOT_AVAILABLE;
}

/**
 * Turn resolved stopping settings into display rows.
 * @param {object|null} stopping resolved stopping settings
 * @returns {{label: string, value: string}[]} rows
 */
export function stoppingRows(stopping) {
  const source = stopping && typeof stopping === 'object' ? stopping : {};
  const tolerance = (value) => (Number.isFinite(value) ? formatTolerance(value) : NOT_AVAILABLE);

  return [
    { label: 'Shared precision', value: tolerance(source.precision) },
    { label: 'Absolute step tol', value: tolerance(source.absTol) },
    { label: 'Relative step tol', value: tolerance(source.relTol) },
    { label: 'Residual tol', value: tolerance(source.residualTol) },
    { label: 'Bracket tol', value: tolerance(source.bracketTol) },
    {
      label: 'Max iterations',
      value: Number.isInteger(source.maxIterations) ? String(source.maxIterations) : NOT_AVAILABLE
    }
  ];
}

/**
 * Build the final-result summary used by the report header.
 * @param {object[]} records iteration records
 * @param {object|null} result final result
 * @returns {object} final summary
 */
function finalSummary(records, result) {
  const last = records.length > 0 ? records[records.length - 1] : null;
  const status = result ? result.error?.code ?? result.terminationReason : last?.status ?? null;
  const evals = result?.evals ?? last?.evals ?? { f: 0, fprime: 0 };
  const root = Number.isFinite(result?.root) ? result.root : last?.x ?? null;
  const residual = Number.isFinite(result?.fx) ? result.fx : last?.fx ?? null;

  return {
    approximation: Number.isFinite(root) ? root : null,
    residual: Number.isFinite(residual) ? residual : null,
    status,
    statusLabel: statusLabel(status),
    message: result?.error?.message ?? result?.message ?? '',
    converged: Boolean(result?.converged),
    iterations: records.length,
    evals: {
      f: Number.isFinite(evals?.f) ? evals.f : 0,
      fprime: Number.isFinite(evals?.fprime) ? evals.fprime : 0
    },
    elapsedMs: Number.isFinite(result?.elapsedMs) ? result.elapsedMs : null,
    trueError: Number.isFinite(result?.trueError) ? result.trueError : null,
    order: Number.isFinite(result?.convergenceOrder) ? result.convergenceOrder : null
  };
}

/**
 * Build the comparison section of the report.
 * @param {object} comparison comparison result from `runComparison`
 * @returns {object|null} comparison report, or null when unusable
 */
export function buildComparisonReport(comparison) {
  if (!comparison?.ok || !Array.isArray(comparison.runs) || comparison.runs.length === 0) {
    return null;
  }

  const setup = comparison.setup ?? {};
  return {
    functionText: setup.fText ?? NOT_AVAILABLE,
    trueRoot: Number.isFinite(comparison.trueRoot) ? comparison.trueRoot : null,
    gText: comparison.gText ?? '',
    gSource: comparison.gSource ?? 'none',
    tolerances: stoppingRows(comparison.stopping),
    rows: comparison.runs.map((run) => ({
      method: run.method,
      name: getMethod(run.method).name,
      initial: describeInitialConditions(run.method, run.initial ?? {}),
      converged: Boolean(run.converged),
      status: run.status,
      statusLabel: statusLabel(run.status),
      iterations: run.iterations,
      root: run.root,
      residual: run.residual,
      trueError: run.trueError,
      order: run.order,
      evals: run.evals,
      cost: run.cost,
      elapsedMs: run.elapsedMs
    }))
  };
}

/**
 * Build the complete report model for the current run and comparison.
 * @param {object} view report inputs
 * @param {string} view.method canonical method id
 * @param {string} view.fText function expression f(x)
 * @param {object} [view.params] method parameters
 * @param {object|null} [view.stopping] live or resolved stopping settings
 * @param {object[]} [view.records] iteration records
 * @param {object|null} [view.result] final result
 * @param {object|null} [view.comparison] latest comparison result
 * @returns {object} report model
 */
export function buildReportModel(view = {}) {
  const {
    method = 'bisection',
    fText = '',
    params = {},
    stopping = null,
    records = [],
    result = null,
    comparison = null
  } = view;

  const list = Array.isArray(records) ? records : [];
  const methodMeta = getMethod(method);
  const resolvedStopping = result?.stopping ?? comparison?.stopping ?? stopping;
  const comparisonReport = buildComparisonReport(comparison);

  return {
    method: {
      id: method,
      name: methodMeta.name,
      family: methodMeta.family
    },
    functionText: String(fText ?? ''),
    initialConditions: describeInitialConditions(method, params),
    tolerances: stoppingRows(resolvedStopping),
    final: finalSummary(list, result),
    iterations: list,
    comparison: comparisonReport,
    hasRun: list.length > 0,
    hasComparison: Boolean(comparisonReport)
  };
}

/**
 * Human-readable metric values for the report facts grid.
 * @param {object} model report model
 * @returns {{label: string, value: string}[]} metric rows
 */
export function reportMetricRows(model) {
  const final = model?.final ?? {};
  return [
    { label: 'Final approximation', value: valueOrNa(final.approximation) },
    { label: 'Residual', value: valueOrNa(final.residual) },
    { label: 'Termination', value: final.statusLabel ?? NOT_AVAILABLE },
    { label: 'Iterations', value: formatInteger(final.iterations) },
    { label: 'f evaluations', value: formatInteger(final.evals?.f) },
    { label: 'f′ evaluations', value: formatInteger(final.evals?.fprime) },
    {
      label: 'Compute time',
      value: Number.isFinite(final.elapsedMs) ? `${formatNumber(final.elapsedMs, { digits: 4 })} ms` : NOT_AVAILABLE
    },
    { label: 'True error', value: valueOrNa(final.trueError) },
    { label: 'Empirical order', value: valueOrNa(final.order) }
  ];
}
