/**
 * Number and status formatting shared by the table, readout, history, and
 * export views. Missing values are rendered as N/A; they are never smoothed
 * over or replaced with zero.
 */

/** Display string for an unavailable value. */
export const NOT_AVAILABLE = 'N/A';

/**
 * Format a number for compact display without losing small scales.
 * @param {number|null|undefined} value numeric value
 * @param {{digits?: number, exponentialBelow?: number, exponentialAbove?: number}} [options] formatting options
 * @returns {string} display text
 */
export function formatNumber(value, options = {}) {
  if (value === null || value === undefined || Number.isNaN(value)) return NOT_AVAILABLE;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return value > 0 ? '∞' : '-∞';
  }
  if (value === 0) return '0';

  const digits = options.digits ?? 9;
  const below = options.exponentialBelow ?? 1e-4;
  const above = options.exponentialAbove ?? 1e6;
  const magnitude = Math.abs(value);

  if (magnitude < below || magnitude >= above) {
    return value.toExponential(Math.max(2, Math.min(9, digits - 1))).replace(/\.?0+e/, 'e');
  }

  return Number(value.toPrecision(digits)).toString();
}

/**
 * Format a number with a fixed number of significant digits.
 * @param {number|null|undefined} value numeric value
 * @param {number} digits significant digits
 * @returns {string} display text
 */
export function formatFixed(value, digits = 6) {
  return formatNumber(value, { digits });
}

/**
 * Format an integer count.
 * @param {number|null|undefined} value numeric value
 * @returns {string} display text
 */
export function formatInteger(value) {
  if (!Number.isFinite(value)) return NOT_AVAILABLE;
  return Math.trunc(value).toLocaleString('en-US');
}

/**
 * Short label for a termination or iteration status.
 * @param {string|null|undefined} status record status or termination reason
 * @returns {string} label
 */
export function statusLabel(status) {
  switch (status) {
    case undefined:
    case null:
    case '':
      return 'idle';
    case 'iterating':
      return 'iterating';
    case 'converged-residual':
      return 'converged · residual';
    case 'converged-bracket':
      return 'converged · bracket';
    case 'converged-step':
      return 'converged · step';
    case 'max-iterations':
      return 'max iterations';
    case 'divergence':
      return 'divergence';
    case 'oscillation':
      return 'oscillation';
    case 'stagnation':
      return 'stagnation';
    case 'numerical-failure':
      return 'numerical failure';
    case 'invalid-input':
      return 'invalid input';
    case 'paused':
      return 'paused';
    case 'stopped':
      return 'stopped';
    case 'converged':
      return 'converged';
    default:
      return String(status).replace(/-/g, ' ');
  }
}

/**
 * Visual severity class for a status.
 * @param {string|null|undefined} status record status or run status
 * @returns {'ok'|'bad'|'running'|'warn'|''} class suffix
 */
export function statusTone(status) {
  if (status === 'iterating' || status === 'running' || status === 'idle') return 'running';
  if (status === 'converged' || String(status ?? '').startsWith('converged-')) return 'ok';
  if (status === 'max-iterations' || status === 'stagnation') return 'warn';
  if (status === 'paused' || status === 'stopped') return 'warn';
  if (
    status === 'invalid-input' ||
    status === 'numerical-failure' ||
    status === 'divergence' ||
    status === 'oscillation' ||
    status === 'invalid-bracket' ||
    status === 'invalid-guess' ||
    status === 'no-sign-change' ||
    status === 'non-finite-endpoint' ||
    status === 'identical-points' ||
    status === 'zero-derivative'
  ) {
    return 'bad';
  }
  return '';
}

/**
 * Human-readable tolerance in scientific notation.
 * @param {number|null|undefined} value tolerance
 * @returns {string} display text
 */
export function formatTolerance(value) {
  if (!Number.isFinite(value)) return NOT_AVAILABLE;
  return value.toExponential(0).replace('e-', 'e-');
}

/**
 * Clamp a number to an inclusive interval.
 * @param {number} value input
 * @param {number} low lower bound
 * @param {number} high upper bound
 * @returns {number} clamped value
 */
export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
