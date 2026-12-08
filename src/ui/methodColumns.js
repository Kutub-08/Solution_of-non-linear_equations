/**
 * Method-specific iteration-table columns.
 *
 * The core records already carry every value needed by the table, the report,
 * and the CSV. This module gives those extra fields one shared schema so the
 * three views cannot disagree about a column name or a missing value.
 */

/**
 * @typedef {object} MethodColumn
 * @property {string} key record.extra key or a derived value name
 * @property {string} label display label
 * @property {string} csv machine-friendly CSV header
 */

/** Columns shown for each method, in display order. */
const COLUMNS_BY_METHOD = Object.freeze({
  bisection: Object.freeze([
    { key: 'a', label: 'a', csv: 'a' },
    { key: 'b', label: 'b', csv: 'b' },
    { key: 'c', label: 'c', csv: 'c' },
    { key: 'width', label: 'width', csv: 'width' }
  ]),
  'false-position': Object.freeze([
    { key: 'a', label: 'a', csv: 'a' },
    { key: 'b', label: 'b', csv: 'b' },
    { key: 'c', label: 'c', csv: 'c' },
    { key: 'width', label: 'width', csv: 'width' }
  ]),
  'fixed-point': Object.freeze([
    { key: 'gx', label: 'g(x)', csv: 'g_x' }
  ]),
  newton: Object.freeze([
    { key: 'fprime', label: "f′(x)", csv: 'fprime_x' }
  ]),
  secant: Object.freeze([
    { key: 'xprev', label: 'xₙ₋₁', csv: 'x_prev' }
  ])
});

/**
 * List the extra columns a method adds to the iteration table.
 * @param {string} method canonical method id
 * @returns {MethodColumn[]} column definitions
 */
export function methodColumns(method) {
  return COLUMNS_BY_METHOD[method] ?? [];
}

/**
 * Read one method-specific value from a record.
 *
 * `c` is the current iterate, which is the midpoint for bisection and the chord
 * intercept for false position. `xprev` is the previous secant point stored in
 * `extra.x1`. Unavailable values return null so callers render the shared N/A
 * text or an empty CSV field.
 * @param {object} record iteration record
 * @param {string} key column key
 * @returns {number|null} value, or null when unavailable
 */
export function methodColumnValue(record, key) {
  const extra = record?.extra ?? {};
  let value;

  switch (key) {
    case 'a':
      value = extra.a;
      break;
    case 'b':
      value = extra.b;
      break;
    case 'c':
      value = record?.x;
      break;
    case 'width':
      value = extra.width;
      break;
    case 'gx':
      value = extra.gx;
      break;
    case 'fprime':
      value = extra.fprime;
      break;
    case 'xprev':
      value = extra.x1;
      break;
    default:
      value = undefined;
  }

  return Number.isFinite(value) ? value : null;
}
