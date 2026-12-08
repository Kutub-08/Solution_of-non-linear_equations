/**
 * Iteration ledger. One row per core record; unavailable metrics are shown as
 * N/A rather than omitted so the column meaning stays stable.
 */

import { formatInteger, formatNumber, statusLabel, statusTone } from './format.js';
import { getMethod } from './methods.js';
import { methodColumns, methodColumnValue } from './methodColumns.js';

/**
 * Create the iteration-table controller.
 * @returns {object} table API
 */
export function createTable() {
  const body = document.getElementById('iteration-body');
  const table = document.querySelector('.iteration-table');
  const empty = document.getElementById('table-empty');
  const caption = table?.querySelector('caption');
  const headRow = table?.tHead?.rows?.[0] ?? null;

  /**
   * Rebuild the method-specific header cells, keeping the shared core columns
   * and the `#th-fx` node that the stage updates.
   * @param {string} method canonical method id
   */
  function renderHeader(method) {
    if (!headRow) return;
    for (const cell of Array.from(headRow.querySelectorAll('th[data-method-column]'))) {
      cell.remove();
    }

    const statusCellNode = headRow.lastElementChild;
    for (const column of methodColumns(method)) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = column.label;
      th.dataset.methodColumn = '';
      if (statusCellNode) headRow.insertBefore(th, statusCellNode);
      else headRow.append(th);
    }

    if (caption) {
      const name = getMethod(method).name;
      caption.textContent =
        `${name} iteration history: step number, approximation, residual, step size, ` +
        'relative and percentage step error, evaluation counts, method-specific values, and status.';
    }
  }

  /**
   * Render the full record list. Rebuilding the table on each step keeps the
   * controller simple; the core caps runs at a user-selected iteration count.
   * @param {object[]} records iteration records
   * @param {string} method canonical method id
   */
  function render(records, method) {
    body.replaceChildren();
    const hasRows = records.length > 0;
    table.hidden = !hasRows;
    empty.hidden = hasRows;
    renderHeader(method);
    if (!hasRows) return;

    const fragment = document.createDocumentFragment();
    const lastIndex = records.length - 1;
    const columns = methodColumns(method);

    records.forEach((record, index) => {
      const row = document.createElement('tr');
      if (index === lastIndex && record.status !== 'iterating') {
        row.className = 'is-final';
        const tone = statusTone(record.status);
        if (tone === 'ok') row.classList.add('is-ok');
        if (tone === 'bad') row.classList.add('is-bad');
      }

      row.append(
        cell(String(record.n), 'n'),
        cell(formatNumber(record.x)),
        cell(formatNumber(record.fx)),
        cell(formatNumber(record.absStepErr)),
        cell(formatNumber(record.relStepErr)),
        cell(formatNumber(record.pctErr)),
        cell(formatInteger(record.evals?.f)),
        cell(formatInteger(record.evals?.fprime)),
        ...columns.map((column) => cell(formatNumber(methodColumnValue(record, column.key)))),
        statusCell(record.status)
      );

      // Show the full stored value in the tooltip where floating-point display
      // has been compacted.
      row.children[1].title = String(record.x);
      row.children[2].title = String(record.fx);
      row.children[3].title = String(record.absStepErr);

      fragment.append(row);
    });

    body.append(fragment);
  }

  return { render };
}

/**
 * Build a normal numeric cell.
 * @param {string} text display text
 * @returns {HTMLTableCellElement} cell
 */
function cell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

/**
 * Build the status cell with a colour-coded dot.
 * @param {string} status record status
 * @returns {HTMLTableCellElement} cell
 */
function statusCell(status) {
  const td = document.createElement('td');
  td.className = 'status-cell';
  const dot = document.createElement('span');
  const tone = statusTone(status);
  dot.className = `status-dot${tone ? ` is-${tone}` : ''}`;
  td.append(dot, document.createTextNode(statusLabel(status)));
  return td;
}
