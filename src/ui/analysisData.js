/**
 * Pure data preparation for the analysis plots.
 *
 * This module has no DOM or Plotly dependency, so the series construction and
 * the log-scale zero handling can be tested under Node.js. The rendering
 * controller in `analysis.js` only turns these series into Plotly traces.
 */

/** Methods that maintain a shrinking interval. */
const BRACKETING_METHODS = new Set(['bisection', 'false-position']);

/**
 * Decide whether a method exposes an interval width.
 * @param {string} method canonical method id
 * @returns {boolean} true for bisection and false position
 */
export function isBracketingMethod(method) {
  return BRACKETING_METHODS.has(method);
}

/**
 * Read the current bracket width from one record.
 * @param {object} record iteration record
 * @returns {number|null} width, or null when unavailable
 */
function recordWidth(record) {
  const extra = record?.extra ?? {};
  if (Number.isFinite(extra.width)) return Math.abs(extra.width);
  if (Number.isFinite(extra.a) && Number.isFinite(extra.b)) {
    return Math.abs(extra.b - extra.a);
  }
  return null;
}

/**
 * Map records to plot points, optionally dropping non-positive values for a
 * logarithmic axis. Zero and negative values cannot be drawn on a log axis, so
 * they are counted and reported rather than silently replaced.
 * @param {object[]} records iteration records
 * @param {(record: object) => number} read value reader
 * @param {boolean} logScale whether the axis is logarithmic
 * @returns {{points: {n: number, y: number}[], skipped: number, missing: number}} series
 */
function makeSeries(records, read, logScale) {
  const points = [];
  let skipped = 0;
  let missing = 0;

  for (const record of records) {
    const n = record?.n;
    if (!Number.isFinite(n)) continue;

    const raw = read(record);
    if (!Number.isFinite(raw)) {
      missing += 1;
      continue;
    }
    if (logScale && raw <= 0) {
      skipped += 1;
      continue;
    }
    points.push({ n, y: raw });
  }

  return { points, skipped, missing };
}

/**
 * Build every analysis series for one run.
 * @param {object[]} [records] iteration records
 * @param {object} [options] options
 * @param {string} [options.method] canonical method id
 * @param {boolean} [options.logScale] whether error/residual/width use a log axis
 * @returns {object} `{ hasRecords, hasWidth, logScale, series, skippedTotal, note }`
 */
export function buildAnalysisSeries(records = [], options = {}) {
  const list = Array.isArray(records) ? records : [];
  const method = options.method;
  const logScale = Boolean(options.logScale);

  const approx = makeSeries(list, (record) => record.x, false);
  const error = makeSeries(list, (record) => record.absStepErr, logScale);
  const residual = makeSeries(list, (record) => Math.abs(record.fx), logScale);
  const hasWidth = isBracketingMethod(method);
  const width = hasWidth
    ? makeSeries(list, recordWidth, logScale)
    : { points: [], skipped: 0, missing: 0 };

  const skippedTotal = error.skipped + residual.skipped + width.skipped;
  let note;

  if (list.length === 0) {
    note = 'Run a method to plot approximation, error, residual, and interval width against iteration.';
  } else if (logScale && skippedTotal > 0) {
    note = `Log scale omits ${skippedTotal} zero or negative value${skippedTotal === 1 ? '' : 's'} so the axis stays finite.`;
  } else if (logScale) {
    note = hasWidth
      ? 'Log scale on error, residual, and interval width.'
      : 'Log scale on error and residual; this open method has no interval width.';
  } else {
    note = hasWidth
      ? 'Linear scale. Interval width is shown for this bracketing method.'
      : 'Linear scale. This open method has no interval width.';
  }

  return {
    hasRecords: list.length > 0,
    hasWidth,
    logScale,
    series: { approx, error, residual, width },
    skippedTotal,
    note
  };
}
