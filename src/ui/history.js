/**
 * Recent-run list. Entries are in-memory snapshots created by the app after a
 * run ends; clicking one restores its configuration and iteration ledger.
 */

import { formatInteger, formatNumber, statusLabel, statusTone } from './format.js';

/**
 * Create the history list controller.
 * @param {{onSelect: (entry: object) => void}} options callbacks
 * @returns {object} history API
 */
export function createHistory({ onSelect }) {
  const list = document.getElementById('history-list');
  const empty = document.getElementById('history-empty');

  /**
   * Render the recent run list, newest first.
   * @param {object[]} entries history entries
   */
  function render(entries) {
    list.replaceChildren();
    empty.hidden = entries.length > 0;

    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const item = document.createElement('li');
      item.className = 'history-item';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'history-button';
      button.title = `${entry.methodName} · ${entry.fText}`;
      button.addEventListener('click', () => onSelect(entry));

      const method = document.createElement('span');
      method.className = 'history-method';
      method.textContent = entry.methodName;

      const root = document.createElement('span');
      root.className = 'history-root';
      root.textContent = Number.isFinite(entry.root)
        ? `x ≈ ${formatNumber(entry.root, { digits: 6 })}`
        : statusLabel(entry.status);

      const meta = document.createElement('span');
      meta.className = 'history-meta';
      const tone = statusTone(entry.status);
      const stateText = document.createElement('span');
      stateText.className = tone === 'ok' ? 'is-ok' : tone === 'bad' ? 'is-bad' : '';
      stateText.textContent = entry.ok ? 'converged' : statusLabel(entry.status);
      const detailText = document.createTextNode(
        ` · ${formatInteger(entry.iterations)} it · ${entry.fText} · ${entry.timeLabel}`
      );
      meta.append(stateText, detailText);

      button.append(method, root, meta);
      item.append(button);
      fragment.append(item);
    }
    list.append(fragment);
  }

  return { render };
}
