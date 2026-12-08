/**
 * CSV construction and download helpers. PNG export is delegated to the plot
 * controller because Plotly owns that representation.
 *
 * Every CSV is built as a pure string first. The download functions only touch
 * the DOM after the text is ready, so the file contents can be tested under
 * Node.js without a browser.
 */

import { formatNumber } from './format.js';
import { methodColumns, methodColumnValue } from './methodColumns.js';
import { describeInitialConditions } from './reportData.js';

/** Default cost weights used when a comparison row does not carry them. */
const DEFAULT_WEIGHTS = Object.freeze({ f: 1, fprime: 2 });

/**
 * Build a CSV of the full iteration ledger.
 * @param {object} view export view
 * @param {string} view.method canonical method id
 * @param {string} view.fText function expression
 * @param {object} [view.params] method parameters used for the run
 * @param {object|null} [view.stopping] live or resolved stopping settings
 * @param {object[]} view.records iteration records
 * @param {object|null} view.result final result
 * @returns {string} CSV text
 */
export function buildCsv({
  method = 'bisection',
  fText = '',
  params = {},
  stopping = null,
  records = [],
  result = null
}) {
  // Fixed-point records store the residual g(x) - x, not an f(x) value. The
  // header says so explicitly so the file cannot be misread.
  const residualColumn = method === 'fixed-point' ? 'g_x_minus_x' : 'f_x';
  const columns = methodColumns(method);
  const resolvedStopping = result?.stopping ?? stopping ?? {};
  const initialConditions = describeInitialConditions(method, params);
  const header = [
    'iteration',
    'x',
    residualColumn,
    'abs_step_error',
    'rel_step_error',
    'pct_step_error',
    'f_evaluations',
    'fprime_evaluations',
    ...columns.map((column) => column.csv),
    'status',
    'method',
    'function',
    'termination_reason',
    'initial_conditions',
    'precision',
    'abs_step_tolerance',
    'rel_step_tolerance',
    'residual_tolerance',
    'bracket_tolerance',
    'max_iterations'
  ];
  const termination = result?.terminationReason ?? '';
  const lines = [header.join(',')];

  for (const record of records) {
    lines.push([
      record.n,
      csvValue(record.x, true),
      csvValue(record.fx, true),
      csvValue(record.absStepErr, true),
      csvValue(record.relStepErr, true),
      csvValue(record.pctErr, true),
      record.evals?.f ?? '',
      record.evals?.fprime ?? '',
      ...columns.map((column) => csvValue(methodColumnValue(record, column.key), true)),
      record.status,
      method,
      fText,
      termination,
      initialConditions,
      csvValue(resolvedStopping.precision, true),
      csvValue(resolvedStopping.absTol, true),
      csvValue(resolvedStopping.relTol, true),
      csvValue(resolvedStopping.residualTol, true),
      csvValue(resolvedStopping.bracketTol, true),
      csvValue(resolvedStopping.maxIterations, true)
    ].map((value) => escapeCsv(value)).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Build a one-row-per-method comparison summary CSV.
 * @param {object} view export view
 * @param {object|null} view.comparison comparison result from `runComparison`
 * @returns {string} CSV text
 */
export function buildComparisonCsv({ comparison }) {
  const header = [
    'function',
    'reference_root',
    'precision',
    'abs_step_tolerance',
    'rel_step_tolerance',
    'residual_tolerance',
    'bracket_tolerance',
    'max_iterations',
    'method',
    'initial_conditions',
    'a',
    'b',
    'x0',
    'x1',
    'g_x',
    'derivative_mode',
    'status',
    'termination_reason',
    'iterations',
    'root',
    'residual',
    'true_error',
    'convergence_order',
    'f_evaluations',
    'fprime_evaluations',
    'weighted_cost',
    'cost_weight_f',
    'cost_weight_fprime',
    'elapsed_ms',
    'message'
  ];
  const lines = [header.join(',')];

  if (!comparison?.ok || !Array.isArray(comparison.runs)) {
    return `${lines.join('\r\n')}\r\n`;
  }

  const stopping = comparison.stopping ?? {};
  const setup = comparison.setup ?? {};
  const weights = comparison.weights ?? DEFAULT_WEIGHTS;

  for (const run of comparison.runs) {
    const initial = run.initial ?? {};
    lines.push([
      setup.fText ?? '',
      comparison.trueRoot ?? '',
      stopping.precision,
      stopping.absTol,
      stopping.relTol,
      stopping.residualTol,
      stopping.bracketTol,
      stopping.maxIterations,
      run.method,
      describeInitialConditions(run.method, initial),
      initial.a,
      initial.b,
      initial.x0,
      initial.x1,
      initial.g ?? initial.gText,
      initial.derivativeMode,
      run.status,
      run.terminationReason ?? run.status,
      run.iterations,
      run.root,
      run.residual,
      run.trueError,
      run.order,
      run.evals?.f ?? 0,
      run.evals?.fprime ?? 0,
      run.cost,
      weights.f,
      weights.fprime,
      run.elapsedMs,
      run.statusMessage ?? ''
    ].map((value) => escapeCsv(csvValue(value, true))).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Trigger a CSV download.
 * @param {object} view export view, same shape as buildCsv
 * @returns {void}
 */
export function downloadCsv(view) {
  downloadText(buildCsv(view), `${safeFilename(view.method, view.fText)}.csv`);
}

/**
 * Trigger a comparison-summary CSV download.
 * @param {object} view export view, same shape as buildComparisonCsv
 * @returns {void}
 */
export function downloadComparisonCsv(view) {
  const comparison = view?.comparison;
  const expression = comparison?.setup?.fText ?? 'comparison';
  downloadText(
    buildComparisonCsv(view),
    `rootwork-comparison${filenamePart(expression)}-${stamp()}.csv`
  );
}

/**
 * Offer text as a browser download.
 * @param {string} text file contents
 * @param {string} filename suggested file name
 * @returns {void}
 */
function downloadText(text, filename) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Convert a numeric value for CSV, leaving unavailable values empty.
 * @param {unknown} value field value
 * @param {boolean} numeric whether to keep full precision
 * @returns {string} CSV value
 */
function csvValue(value, numeric = false) {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  if (numeric && typeof value === 'number') {
    if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
    return String(value);
  }
  return String(value);
}

/**
 * Escape one CSV field.
 * @param {unknown} value field value
 * @returns {string} escaped CSV field
 */
function escapeCsv(value) {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * Make a short, filesystem-friendly name from method and function text.
 * @param {string} method method id
 * @param {string} fText function expression
 * @returns {string} safe filename base
 */
function safeFilename(method, fText) {
  return `rootwork-${method}${filenamePart(fText)}-${stamp()}`;
}

/**
 * Convert arbitrary text into a short filename fragment.
 * @param {string} text source text
 * @returns {string} fragment beginning with a dash when non-empty
 */
function filenamePart(text) {
  const expression = String(text ?? '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return expression ? `-${expression}` : '';
}

/**
 * Current timestamp formatted for a filename.
 * @returns {string} timestamp
 */
function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

/**
 * Human-readable summary line used by the export panel.
 * @param {object[]} records records
 * @param {object|null} result final result
 * @returns {string} summary
 */
export function exportSummary(records, result) {
  if (!records.length) return 'Run at least one iteration to unlock export.';
  const root = result?.root ?? records[records.length - 1]?.x;
  const value = Number.isFinite(root) ? formatNumber(root, { digits: 7 }) : 'N/A';
  return `${records.length} iteration${records.length === 1 ? '' : 's'} ready · last x = ${value}`;
}
