/**
 * Accessible tab strip. Clicking or using arrow/Home/End keys changes the
 * visible panel and moves focus, following the WAI-ARIA tabs pattern.
 */

/**
 * Initialize the analysis tabs.
 * @param {(tabId: string) => void} [onActivate] optional activation callback
 * @returns {object} tabs API
 */
export function createTabs(onActivate) {
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const panels = new Map(
    tabs.map((tab) => [tab.id, document.getElementById(tab.getAttribute('aria-controls'))])
  );

  /**
   * Activate one tab.
   * @param {string} tabId tab element id
   * @param {boolean} [focus] whether to move keyboard focus
   */
  function activate(tabId, focus = false) {
    for (const tab of tabs) {
      const selected = tab.id === tabId;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = panels.get(tab.id);
      if (panel) panel.hidden = !selected;
      if (selected && focus) tab.focus();
    }
    onActivate?.(tabId);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab.id));
    tab.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      activate(tabs[nextIndex].id, true);
    });
  });

  return { activate };
}
