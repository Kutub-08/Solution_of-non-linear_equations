/**
 * DOM controls for the run setup and playback bar.
 *
 * This module owns the left-hand controls and the small status readouts around
 * them. It mutates the shared state object for form fields and calls the app's
 * change/action callbacks; it never starts algorithms itself.
 */

import { METHODS, getMethod } from './methods.js';
import { formatNumber } from './format.js';

/**
 * Create a small element.
 * @param {string} tag HTML tag
 * @param {string} [className] class names
 * @param {string} [text] text content
 * @returns {HTMLElement} element
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Parse a form number; blank and malformed values become NaN so validation can
 * report them instead of silently turning them into zero.
 * @param {string} raw input text
 * @returns {number} numeric value or NaN
 */
function readNumber(raw) {
  const text = String(raw).trim();
  if (!text) return NaN;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

/**
 * Read an optional tolerance. A blank field means "use the shared default",
 * while malformed text stays NaN so validation can report it.
 * @param {string} raw input text
 * @returns {number|null} tolerance, NaN for invalid text, or null when blank
 */
function readOptionalNumber(raw) {
  const text = String(raw).trim();
  return text ? readNumber(text) : null;
}

/**
 * Create the controls controller.
 * @param {object} options options
 * @param {object} options.state shared application state
 * @param {(reason: string) => void} options.onChange setup-change callback
 * @param {(action: string) => void} options.onAction playback-action callback
 * @param {() => void} options.onTheme theme-toggle callback
 * @param {() => void} options.onClearHistory history-clear callback
 * @returns {object} controls API
 */
export function createControls({ state, onChange, onAction, onTheme, onClearHistory }) {
  const methodList = document.getElementById('method-list');
  const fInput = document.getElementById('f-input');
  const fNote = document.getElementById('f-note');
  const parseChip = document.getElementById('parse-chip');
  const xminInput = document.getElementById('xmin-input');
  const xmaxInput = document.getElementById('xmax-input');
  const paramsRoot = document.getElementById('params');
  const formulaLine = document.getElementById('formula');
  const precisionInput = document.getElementById('precision-input');
  const absTolInput = document.getElementById('abs-tol-input');
  const relTolInput = document.getElementById('rel-tol-input');
  const residualTolInput = document.getElementById('residual-tol-input');
  const bracketTolInput = document.getElementById('bracket-tol-input');
  const maxIterInput = document.getElementById('max-iter-input');
  const speedInput = document.getElementById('speed-input');
  const speedValue = document.getElementById('speed-value');
  const startButton = document.getElementById('start-button');
  const startLabel = document.getElementById('start-label');
  const stepButton = document.getElementById('step-button');
  const pauseButton = document.getElementById('pause-button');
  const pauseLabel = document.getElementById('pause-label');
  const stopButton = document.getElementById('stop-button');
  const resetButton = document.getElementById('reset-button');
  const runMessage = document.getElementById('run-message');
  const notices = document.getElementById('notices');
  const noticesSummary = document.getElementById('notices-summary');
  const noticesList = document.getElementById('notices-list');
  const engineStatus = document.getElementById('engine-status');
  const themeButton = document.getElementById('theme-toggle');
  const themeLabel = document.getElementById('theme-label');
  const clearHistoryButton = document.getElementById('clear-history');

  /** Bind one number field to a state path. */
  function bindNumber(input, read, write) {
    input.addEventListener('change', () => {
      write(read(input.value));
      onChange('setup');
    });
    input.addEventListener('input', () => {
      // Keep the shared state in sync while typing, but only trigger a re-parse
      // on change. This avoids clearing a run on every intermediate keystroke.
      write(read(input.value));
    });
  }

  function buildMethodList() {
    methodList.replaceChildren();
    for (const method of METHODS) {
      const label = el('label', 'method');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'method';
      input.value = method.id;
      input.checked = method.id === state.method;
      input.setAttribute('aria-label', method.name);
      input.addEventListener('change', () => {
        if (!input.checked) return;
        state.method = method.id;
        renderParams();
        renderFormula();
        onChange('method');
      });

      const body = el('span', 'method-body');
      body.append(
        el('span', 'method-name', method.name),
        el('span', 'method-tag', method.tag)
      );
      label.append(input, body);
      methodList.append(label);
    }
  }

  /**
   * Build one labelled field wrapper.
   * @param {string} labelText visible label
   * @param {HTMLElement} control input/select
   * @param {string} [hint] optional hint
   * @returns {HTMLElement} field
   */
  function field(labelText, control, hint) {
    const wrapper = el('label', 'field');
    wrapper.append(el('span', 'label-small', labelText), control);
    if (hint) wrapper.append(el('p', 'field-note', hint));
    return wrapper;
  }

  /**
   * Build a numeric input with a state binding.
   * @param {number} value current value
   * @param {(value: number) => void} write state writer
   * @param {{step?: string, min?: string, max?: string}} [options] input attributes
   * @returns {HTMLInputElement} input
   */
  function numberInput(value, write, options = {}) {
    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'input mono';
    input.inputMode = 'decimal';
    input.step = options.step ?? 'any';
    if (options.min !== undefined) input.min = options.min;
    if (options.max !== undefined) input.max = options.max;
    input.value = Number.isFinite(value) ? String(value) : '';
    bindNumber(input, readNumber, write);
    return input;
  }

  /**
   * Build a text input with a state binding.
   * @param {string} value current value
   * @param {(value: string) => void} write state writer
   * @param {() => void} [after] callback after input
   * @returns {HTMLInputElement} input
   */
  function textInput(value, write, after) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'input mono';
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.autocapitalize = 'off';
    input.value = value ?? '';
    input.addEventListener('input', () => {
      write(input.value);
      after?.();
      onChange('setup');
    });
    return input;
  }

  function buildBracketParams(methodId) {
    const params = state.params[methodId];
    const row = el('div', 'field-row');
    const aInput = numberInput(params.a, (value) => {
      params.a = value;
    });
    const bInput = numberInput(params.b, (value) => {
      params.b = value;
    });
    row.append(field('a · left', aInput), field('b · right', bInput));

    const note = el(
      'p',
      'field-note',
      'The bracket must satisfy a < b and f(a)·f(b) < 0.'
    );
    return [row, note];
  }

  function buildNewtonParams() {
    const params = state.params.newton;
    const x0Input = numberInput(params.x0, (value) => {
      params.x0 = value;
    });

    const modeWrap = el('div', 'field');
    modeWrap.append(el('span', 'label-small', 'Derivative'));
    const select = document.createElement('select');
    select.className = 'input mono';
    for (const [value, label] of [
      ['symbolic', 'symbolic (mathjs)'],
      ['numeric', 'numeric difference'],
      ['user', 'enter f′ myself']
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = params.derivativeMode === value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      params.derivativeMode = select.value;
      renderParams();
      onChange('params');
    });
    modeWrap.append(select);

    const nodes = [field('x0 · initial guess', x0Input), modeWrap];

    if (params.derivativeMode === 'user') {
      const derivativeInput = textInput(params.derivativeText, (value) => {
        params.derivativeText = value;
      });
      derivativeInput.id = 'derivative-input';
      derivativeInput.placeholder = '2*x + 1';
      nodes.push(field("f′(x)", derivativeInput));
    }

    const note = el('p', 'field-note derivative-note', state.derivativeNote ?? '');
    note.id = 'derivative-note';
    nodes.push(note);
    return nodes;
  }

  function buildSecantParams() {
    const params = state.params.secant;
    const row = el('div', 'field-row');
    row.append(
      field('x0 · first guess', numberInput(params.x0, (value) => {
        params.x0 = value;
      })),
      field('x1 · second guess', numberInput(params.x1, (value) => {
        params.x1 = value;
      }))
    );
    const note = el('p', 'field-note', 'The two guesses must be distinct.');
    return [row, note];
  }

  function buildFixedPointParams() {
    const params = state.params['fixed-point'];
    const x0Input = numberInput(params.x0, (value) => {
      params.x0 = value;
    });
    const gInput = textInput(
      params.gText,
      (value) => {
        params.gText = value;
        params.gAuto = false;
      },
      () => {
        const note = document.getElementById('g-note');
        if (note) note.textContent = 'Custom rearrangement. Convergence depends on |g′(r)|.';
      }
    );
    gInput.id = 'g-text-input';
    gInput.placeholder = 'x + 0.5*(x^2 - 2)';

    const gField = field('g(x) · iteration function', gInput);

    const select = document.createElement('select');
    select.className = 'input mono';
    select.id = 'g-suggestion';
    select.setAttribute('aria-label', 'Suggested fixed-point rearrangements');
    select.addEventListener('change', () => {
      const chosen = state.suggestions.find(
        (suggestion) => String(suggestion.weight) === select.value
      );
      if (!chosen) return;
      params.gText = chosen.gText;
      params.gAuto = false;
      gInput.value = chosen.gText;
      onChange('params');
    });

    const selectField = field('Suggested g', select);
    selectField.id = 'g-suggestion-field';

    const note = el('p', 'field-note', state.gNote ?? '');
    note.id = 'g-note';

    const nodes = [field('x0 · initial guess', x0Input), gField, selectField, note];
    return nodes;
  }

  function renderParams() {
    paramsRoot.replaceChildren();
    if (state.method === 'bisection' || state.method === 'false-position') {
      paramsRoot.append(...buildBracketParams(state.method));
    } else if (state.method === 'newton') {
      paramsRoot.append(...buildNewtonParams());
    } else if (state.method === 'secant') {
      paramsRoot.append(...buildSecantParams());
    } else if (state.method === 'fixed-point') {
      paramsRoot.append(...buildFixedPointParams());
      updateSuggestions();
    }
  }

  /**
   * Refresh the fixed-point suggestion list and note without rebuilding the
   * whole parameter panel (and therefore without losing keyboard focus).
   */
  function updateSuggestions() {
    if (state.method !== 'fixed-point') return;
    const select = document.getElementById('g-suggestion');
    const note = document.getElementById('g-note');
    const gInput = document.getElementById('g-text-input');
    const params = state.params['fixed-point'];

    if (select) {
      select.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = state.suggestions.length
        ? 'Choose a rearrangement…'
        : 'No stable suggestion found';
      select.append(placeholder);

      for (const suggestion of state.suggestions) {
        const option = document.createElement('option');
        const slope = suggestion.gprimeAtX0 === null
          ? 'g′ = N/A'
          : `|g′| = ${formatNumber(Math.abs(suggestion.gprimeAtX0), { digits: 4 })}`;
        option.value = String(suggestion.weight);
        option.textContent = `${suggestion.gText}  ·  ${slope}${suggestion.stable ? ' · stable' : ''}`;
        select.append(option);
      }
    }

    if (gInput && params.gAuto) gInput.value = params.gText ?? '';

    if (note) {
      note.textContent =
        state.gNote ??
        'A rearrangement is only locally stable when |g′(r)| < 1; the suggestion is a starting point, not a guarantee.';
      note.className = 'field-note';
    }
  }

  function renderFormula() {
    const method = getMethod(state.method);
    let text = method.formula;
    if (state.method === 'newton') {
      const mode = state.params.newton.derivativeMode;
      text += ` · derivative: ${mode}`;
    }
    if (state.method === 'fixed-point') {
      const g = state.params['fixed-point'].gText?.trim();
      if (g) text += ` · current g: ${g}`;
    }
    formulaLine.textContent = text;
  }

  /**
   * Replace the analysis chip and function note.
   * @param {{chipText: string, chipTone: string, note: string, noteTone: string}} update status content
   */
  function setParseState(update) {
    parseChip.textContent = update.chipText;
    parseChip.className = `chip${update.chipTone ? ` is-${update.chipTone}` : ''}`;
    fNote.textContent = update.note ?? '';
    fNote.className = `field-note${update.noteTone ? ` is-${update.noteTone}` : ''}`;
  }

  /**
   * Render analysis issues in the collapsible checks block.
   * @param {object[]} issues analysis issues
   */
  function renderNotices(issues) {
    noticesList.replaceChildren();
    if (!issues || issues.length === 0) {
      notices.hidden = true;
      notices.open = false;
      return;
    }

    const important = issues.filter((entry) => entry.severity !== 'info');
    noticesSummary.textContent = `Checks · ${issues.length}${important.length ? ` · ${important.length} to review` : ''}`;
    for (const entry of issues) {
      const item = el('li', `is-${entry.severity}`, entry.message);
      noticesList.append(item);
    }
    notices.hidden = false;
  }

  /**
   * Update the derivative preview note under Newton's controls.
   * @param {string} text note text
   * @param {'ok'|'warn'|'bad'|''} [tone] tone suffix
   */
  function updateDerivativeNote(text, tone = '') {
    state.derivativeNote = text;
    const note = document.getElementById('derivative-note');
    if (!note) return;
    note.textContent = text;
    note.className = `field-note derivative-note${tone ? ` is-${tone}` : ''}`;
  }

  /**
   * Update the fixed-point explanatory note.
   * @param {string} text note text
   * @param {'ok'|'warn'|'bad'|''} [tone] tone suffix
   */
  function updateGNote(text, tone = '') {
    state.gNote = text;
    updateSuggestions();
    const note = document.getElementById('g-note');
    if (note) note.className = `field-note${tone ? ` is-${tone}` : ''}`;
  }

  /**
   * Update button labels and disabled states from the current run.
   */
  function updateRunState() {
    const run = state.run;
    const status = run?.status ?? 'idle';
    const running = status === 'running';
    const paused = status === 'paused';
    const finished = status === 'ended' || status === 'stopped';
    const hasRun = Boolean(run && (run.records?.length > 0 || status !== 'idle'));

    startButton.disabled = running || !state.ready;
    startLabel.textContent = paused ? 'Resume' : hasRun ? 'Restart' : 'Start';
    stepButton.disabled = running || !state.ready || finished;
    pauseButton.disabled = !running;
    pauseLabel.textContent = 'Pause';
    stopButton.disabled = !(running || paused);
    resetButton.disabled = !hasRun;
  }

  /**
   * Set the run message and its tone.
   * @param {string} text message
   * @param {'error'|'success'|'warning'|'running'|''} [tone] tone suffix
   */
  function setMessage(text, tone = '') {
    runMessage.textContent = text;
    runMessage.className = `run-message${tone ? ` is-${tone}` : ''}`;
  }

  /**
   * Set the small header engine-state pill.
   * @param {string} text label
   * @param {'running'|'paused'|'ok'|'bad'|''} [tone] tone suffix
   */
  function setEngine(text, tone = '') {
    engineStatus.textContent = text;
    engineStatus.className = `engine-status${tone ? ` is-${tone}` : ''}`;
  }

  /**
   * Apply the theme label and accessible state.
   * @param {'light'|'dark'} theme active theme
   */
  function setTheme(theme) {
    const dark = theme === 'dark';
    themeLabel.textContent = dark ? 'Light' : 'Dark';
    themeButton.setAttribute(
      'aria-label',
      dark ? 'Switch to light theme' : 'Switch to dark theme'
    );
    themeButton.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
  }

  /**
   * Update the playback speed readout.
   */
  function updateSpeed() {
    speedValue.textContent = `${state.speed} ms / step`;
    speedInput.value = String(state.speed);
  }

  /**
   * Synchronize every form control with the shared state. Used on boot and
   * when a history entry is restored.
   */
  function syncAll() {
    for (const input of methodList.querySelectorAll('input[name="method"]')) {
      input.checked = input.value === state.method;
    }
    fInput.value = state.fText;
    xminInput.value = Number.isFinite(state.xmin) ? String(state.xmin) : '';
    xmaxInput.value = Number.isFinite(state.xmax) ? String(state.xmax) : '';
    precisionInput.value = String(state.stopping.precision);
    maxIterInput.value = String(state.stopping.maxIterations);
    const optionalText = (value) => (value === null || value === undefined ? '' : String(value));
    if (absTolInput) absTolInput.value = optionalText(state.stopping.absTol);
    if (relTolInput) relTolInput.value = optionalText(state.stopping.relTol);
    if (residualTolInput) residualTolInput.value = optionalText(state.stopping.residualTol);
    if (bracketTolInput) bracketTolInput.value = optionalText(state.stopping.bracketTol);
    updateSpeed();
    renderParams();
    renderFormula();
  }

  // Bind static controls.
  fInput.addEventListener('input', () => {
    state.fText = fInput.value;
    onChange('function');
  });

  xminInput.addEventListener('change', () => {
    state.xmin = readNumber(xminInput.value);
    onChange('range');
  });

  xmaxInput.addEventListener('change', () => {
    state.xmax = readNumber(xmaxInput.value);
    onChange('range');
  });

  precisionInput.addEventListener('change', () => {
    state.stopping.precision = Number(precisionInput.value);
    onChange('stopping');
  });

  /**
   * Bind one optional tolerance field.
   * @param {HTMLInputElement|null} input input element
   * @param {string} key stopping-settings key
   */
  function bindOptionalTolerance(input, key) {
    input?.addEventListener('change', () => {
      state.stopping[key] = readOptionalNumber(input.value);
      onChange('stopping');
    });
  }

  bindOptionalTolerance(absTolInput, 'absTol');
  bindOptionalTolerance(relTolInput, 'relTol');
  bindOptionalTolerance(residualTolInput, 'residualTol');
  bindOptionalTolerance(bracketTolInput, 'bracketTol');

  maxIterInput.addEventListener('change', () => {
    const value = Number(maxIterInput.value);
    state.stopping.maxIterations = Number.isInteger(value) ? value : NaN;
    onChange('stopping');
  });

  speedInput.addEventListener('input', () => {
    state.speed = Number(speedInput.value);
    updateSpeed();
    onChange('speed');
  });

  startButton.addEventListener('click', () => onAction('start'));
  stepButton.addEventListener('click', () => onAction('step'));
  pauseButton.addEventListener('click', () => onAction('pause'));
  stopButton.addEventListener('click', () => onAction('stop'));
  resetButton.addEventListener('click', () => onAction('reset'));
  themeButton.addEventListener('click', onTheme);
  clearHistoryButton.addEventListener('click', onClearHistory);

  buildMethodList();
  renderParams();
  updateSpeed();

  return {
    syncAll,
    renderParams,
    renderFormula,
    updateSuggestions,
    setParseState,
    renderNotices,
    updateDerivativeNote,
    updateGNote,
    updateRunState,
    setMessage,
    setEngine,
    setTheme,
    updateSpeed
  };
}
