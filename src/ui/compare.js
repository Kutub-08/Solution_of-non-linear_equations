/**
 * Comparison bench view.
 *
 * This controller only gathers the shared setup and renders the DOM-free
 * results from src/core/compare.js. It calls the same `runMethod` path as the
 * main animation, so the comparison cannot drift away from the algorithms.
 */

import {
  repeatedRootAssessment,
  repeatedRootPreset,
  runComparison,
  sensitivitySweep
} from '../core/compare.js';
import { getMethod } from './methods.js';
import { formatInteger, formatNumber, statusLabel } from './format.js';

const METHOD_ORDER = ['bisection', 'false-position', 'fixed-point', 'newton', 'secant'];
const METHOD_COLORS = {
  bisection: 'var(--signal)',
  'false-position': 'var(--blueprint)',
  'fixed-point': 'var(--ok)',
  newton: 'var(--warn)',
  secant: '#7a5ea8'
};

/**
 * Read a numeric input as a number, or NaN when blank.
 * @param {string} id element id
 * @returns {number} numeric value
 */
function numberValue(id) {
  const element = document.getElementById(id);
  return element && element.value.trim() !== '' ? Number(element.value) : NaN;
}

/**
 * Read a text input.
 * @param {string} id element id
 * @returns {string} trimmed value
 */
function textValue(id) {
  const element = document.getElementById(id);
  return element ? element.value.trim() : '';
}

/**
 * Read a CSS custom property from the document root.
 * @param {string} name property name
 * @param {string} fallback fallback value
 * @returns {string} colour value
 */
function cssColor(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/**
 * Plot colours for the current theme.
 * @returns {object} colour set
 */
function themeColors() {
  return {
    ink: cssColor('--ink', '#17231f'),
    soft: cssColor('--ink-soft', '#45544d'),
    grid: cssColor('--plot-grid', '#dde3d6'),
    paper: cssColor('--plot-surface', '#f1f4eb'),
    ok: cssColor('--ok', '#2c7355'),
    bad: cssColor('--bad', '#a12e29'),
    signal: cssColor('--signal', '#c94322')
  };
}

/**
 * Resolve a per-method colour for the current theme.
 * @param {string} method method id
 * @param {object} colors theme colours
 * @returns {string} CSS colour
 */
function methodColor(method, colors) {
  const token = METHOD_COLORS[method];
  if (token?.startsWith('var(')) {
    const name = token.slice(4, -1);
    return cssColor(name, colors.signal);
  }
  return token ?? colors.soft;
}

/**
 * Resolve the plotly font stack used by the main stage.
 * @returns {string} font family
 */
function plotFont() {
  return "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";
}

/**
 * Shared Plotly layout defaults.
 * @param {object} colors theme colours
 * @param {string} title chart title
 * @returns {object} layout fragment
 */
function baseLayout(colors, title) {
  return {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: plotFont(), size: 10, color: colors.soft },
    margin: { l: 54, r: 16, t: 32, b: 42 },
    title: { text: title, font: { size: 12, color: colors.ink }, x: 0.01, xanchor: 'left' },
    xaxis: { gridcolor: colors.grid, zerolinecolor: colors.grid, linecolor: colors.grid },
    yaxis: { gridcolor: colors.grid, zerolinecolor: colors.grid, linecolor: colors.grid },
    showlegend: false
  };
}

/**
 * Create the comparison controller.
 * @param {{state: object, onUpdate?: () => void}} options shared application state and change callback
 * @returns {object} comparison API
 */
export function createCompare({ state, onUpdate }) {
  const fInput = document.getElementById('cmp-f-input');
  const aInput = document.getElementById('cmp-a');
  const bInput = document.getElementById('cmp-b');
  const x0Input = document.getElementById('cmp-x0');
  const gInput = document.getElementById('cmp-g-input');
  const derivativeInput = document.getElementById('cmp-derivative-mode');
  const trueRootInput = document.getElementById('cmp-true-root');
  const precisionInput = document.getElementById('cmp-precision');
  const maxIterInput = document.getElementById('cmp-max-iter');
  const runButton = document.getElementById('cmp-run');
  const copyButton = document.getElementById('cmp-copy');
  const presetButton = document.getElementById('cmp-preset');
  const sweepButton = document.getElementById('cmp-sweep-run');
  const sweepStartInput = document.getElementById('cmp-sweep-start');
  const sweepEndInput = document.getElementById('cmp-sweep-end');
  const sweepStepsInput = document.getElementById('cmp-sweep-steps');
  const tableWrap = document.getElementById('cmp-table');
  const residualPlot = document.getElementById('cmp-residual-plot');
  const costPlot = document.getElementById('cmp-cost-plot');
  const errorPlot = document.getElementById('cmp-error-plot');
  const sweepPlot = document.getElementById('cmp-sweep-plot');
  const explain = document.getElementById('cmp-explain');
  const resultNote = document.getElementById('cmp-result-note');

  let initialized = false;
  let lastComparison = null;
  let lastSweep = null;

  /**
   * Copy the main run setup into the comparison fields.
   */
  function copyMainSetup() {
    const bracket = state.params[state.method === 'false-position' ? 'false-position' : 'bisection'];
    const newton = state.params.newton;
    const fixedPoint = state.params['fixed-point'];

    const a = Number.isFinite(bracket?.a) ? bracket.a : state.xmin;
    const b = Number.isFinite(bracket?.b) ? bracket.b : state.xmax;
    const currentGuess =
      state.method === 'newton'
        ? newton?.x0
        : state.method === 'fixed-point'
          ? fixedPoint?.x0
          : state.method === 'secant'
            ? state.params.secant?.x0
            : (a + b) / 2;
    const guess = Number.isFinite(currentGuess)
      ? currentGuess
      : Number.isFinite(a) && Number.isFinite(b)
        ? (a + b) / 2
        : 1.5;

    fInput.value = state.fText;
    aInput.value = String(a);
    bInput.value = String(b);
    x0Input.value = String(guess);
    gInput.value =
      state.method === 'fixed-point' && !fixedPoint?.gAuto ? fixedPoint?.gText ?? '' : '';
    derivativeInput.value = newton?.derivativeMode === 'numeric' ? 'numeric' : 'symbolic';
    trueRootInput.value = '';
    precisionInput.value = String(state.stopping.precision);
    maxIterInput.value = String(state.stopping.maxIterations);
    resultNote.textContent = 'Setup copied. Run the comparison to refresh the table.';
  }

  /**
   * Read the comparison form into a core setup object.
   * @returns {object} comparison setup
   */
  function readSetup() {
    return {
      fText: textValue('cmp-f-input'),
      a: numberValue('cmp-a'),
      b: numberValue('cmp-b'),
      x0: numberValue('cmp-x0'),
      gText: textValue('cmp-g-input'),
      derivativeMode: derivativeInput?.value === 'numeric' ? 'numeric' : 'symbolic',
      trueRoot: numberValue('cmp-true-root'),
      weights: {
        f: numberValue('cmp-weight-f'),
        fprime: numberValue('cmp-weight-fprime')
      },
      stopping: {
        precision: numberValue('cmp-precision'),
        maxIterations: numberValue('cmp-max-iter')
      }
    };
  }

  /**
   * Show one setup error in the note line.
   * @param {string} message message text
   */
  function showError(message) {
    resultNote.textContent = message;
    resultNote.className = 'field-note is-bad';
  }

  /**
   * Run the comparison and render every result view.
   */
  function run() {
    const setup = readSetup();
    if (!setup.fText) {
      showError('Enter a function f(x) to compare.');
      return;
    }

    const comparison = runComparison(setup);
    lastComparison = comparison;
    lastSweep = null;
    sweepPlot.hidden = true;

    if (!comparison.ok) {
      tableWrap.hidden = true;
      residualPlot.hidden = true;
      costPlot.hidden = true;
      errorPlot.hidden = true;
      explain.hidden = true;
      showError(comparison.error?.message ?? 'The comparison could not start.');
      onUpdate?.();
      return;
    }

    resultNote.className = 'field-note';
    const converged = comparison.runs.filter((entry) => entry.converged).length;
    const gText = comparison.gSource === 'auto' ? ` · auto g: ${comparison.gText}` : '';
    resultNote.textContent =
      `${converged}/${comparison.runs.length} converged · tolerance ${formatNumber(comparison.stopping.residualTol, { digits: 3 })}` +
      (comparison.trueRoot === null ? ' · no reference root, so true error and order stay N/A' : '') +
      gText;

    renderTable(comparison);
    renderResidualPlot(comparison);
    renderCostPlot(comparison);
    renderErrorPlot(comparison);
    explain.hidden = true;
    onUpdate?.();
  }

  /**
   * Describe one method's starting conditions in the table's compact form.
   * @param {object} entry comparison row (carries `initial` and `method`)
   * @returns {string} short initial-conditions label
   */
  function describeInitial(entry) {
    const init = entry.initial ?? {};
    const value = (number) => formatNumber(number, { digits: 6 });
    if (entry.method === 'bisection' || entry.method === 'false-position') {
      return `[${value(init.a)}, ${value(init.b)}]`;
    }
    if (entry.method === 'secant') {
      return `x0 = ${value(init.x0)}, x1 = ${value(init.x1)}`;
    }
    return `x0 = ${value(init.x0)}`;
  }

  /**
   * Build the comparison summary table.
   * @param {object} comparison comparison result
   */
  function renderTable(comparison) {
    tableWrap.replaceChildren();
    tableWrap.hidden = false;

    const table = document.createElement('table');
    table.className = 'compare-table';
    const caption = document.createElement('caption');
    caption.className = 'sr-only';
    caption.textContent = 'Comparison of all five methods on the same function, tolerance, and reference root.';
    table.append(caption);

    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const label of [
      'method', 'initial', 'status', 'n', 'root', 'residual', 'true err', 'order', 'f evals', 'f′ evals', 'cost', 'time'
    ]) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      headRow.append(th);
    }
    head.append(headRow);
    table.append(head);

    const convergedCosts = comparison.runs
      .filter((entry) => entry.converged)
      .map((entry) => entry.cost);
    const bestCost = convergedCosts.length > 0 ? Math.min(...convergedCosts) : null;

    const body = document.createElement('tbody');
    for (const entry of comparison.runs) {
      const row = document.createElement('tr');
      if (entry.converged && entry.cost === bestCost) row.className = 'is-best';

      const methodCell = document.createElement('td');
      methodCell.textContent = getMethod(entry.method).name;
      row.append(methodCell);

      const initialCell = document.createElement('td');
      initialCell.textContent = describeInitial(entry);
      initialCell.title = describeInitial(entry);
      row.append(initialCell);

      const statusCell = document.createElement('td');
      statusCell.textContent = statusLabel(entry.status);
      statusCell.className = entry.converged ? 'is-converged' : 'is-failed';
      statusCell.title = entry.statusMessage ?? '';
      row.append(statusCell);

      const cells = [
        formatInteger(entry.iterations),
        formatNumber(entry.root, { digits: 8 }),
        formatNumber(entry.residual, { digits: 5 }),
        formatNumber(entry.trueError, { digits: 5 }),
        formatNumber(entry.order, { digits: 3 }),
        formatInteger(entry.evals.f),
        formatInteger(entry.evals.fprime),
        formatInteger(entry.cost),
        `${formatNumber(entry.elapsedMs, { digits: 3 })} ms`
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        row.append(td);
      }

      body.append(row);
    }
    table.append(body);
    tableWrap.append(table);
  }

  /**
   * Draw the residual history for every method.
   * @param {object} comparison comparison result
   */
  function renderResidualPlot(comparison) {
    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      residualPlot.hidden = false;
      residualPlot.textContent = 'Plotly could not be loaded.';
      return;
    }

    const colors = themeColors();
    const traces = [];
    for (const entry of comparison.runs) {
      const points = entry.records
        .map((record) => ({ n: record.n, value: Math.abs(record.fx) }))
        .filter((point) => Number.isFinite(point.value) && point.value > 0);
      if (points.length === 0) continue;
      traces.push({
        type: 'scatter',
        mode: 'lines+markers',
        name: getMethod(entry.method).name,
        x: points.map((point) => point.n),
        y: points.map((point) => point.value),
        line: { color: methodColor(entry.method, colors), width: 1.6 },
        marker: { size: 4 },
        hovertemplate: `${getMethod(entry.method).name}<br>n = %{x}<br>|residual| = %{y:.3e}<extra></extra>`
      });
    }

    if (traces.length === 0) {
      residualPlot.hidden = true;
      return;
    }

    residualPlot.hidden = false;
    const layout = baseLayout(colors, 'Residual history · lower is closer');
    layout.xaxis.title = { text: 'iteration n', font: { size: 10 } };
    layout.yaxis.title = { text: '|residual| (log)', font: { size: 10 } };
    layout.yaxis.type = 'log';
    layout.showlegend = true;
    layout.legend = { orientation: 'h', x: 0, y: 1.15, font: { size: 9 } };
    layout.margin.t = 54;
    Plotly.react(residualPlot, traces, layout, { displayModeBar: false, responsive: true });
  }

  /**
   * Draw true error against iteration on a log axis.
   *
   * Only shown when a reference root exists: without one, true error is
   * genuinely unknown and the chart would be a fabrication.
   * @param {object} comparison comparison result
   */
  function renderErrorPlot(comparison) {
    if (comparison.trueRoot === null) {
      errorPlot.hidden = true;
      errorPlot.textContent = '';
      return;
    }

    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      errorPlot.hidden = false;
      errorPlot.textContent = 'Plotly could not be loaded.';
      return;
    }

    const colors = themeColors();
    const traces = [];
    for (const entry of comparison.runs) {
      const points = entry.records
        .map((record) => ({ n: record.n, value: Math.abs(record.x - comparison.trueRoot) }))
        .filter((point) => Number.isFinite(point.value) && point.value > 0);
      if (points.length === 0) continue;
      traces.push({
        type: 'scatter',
        mode: 'lines+markers',
        name: getMethod(entry.method).name,
        x: points.map((point) => point.n),
        y: points.map((point) => point.value),
        line: { color: methodColor(entry.method, colors), width: 1.6 },
        marker: { size: 4 },
        hovertemplate: `${getMethod(entry.method).name}<br>n = %{x}<br>|error| = %{y:.3e}<extra></extra>`
      });
    }

    if (traces.length === 0) {
      errorPlot.hidden = true;
      return;
    }

    errorPlot.hidden = false;
    const layout = baseLayout(colors, 'True error vs iteration · reference root known');
    layout.xaxis.title = { text: 'iteration n', font: { size: 10 } };
    layout.yaxis.title = { text: '|x - root| (log)', font: { size: 10 } };
    layout.yaxis.type = 'log';
    layout.showlegend = true;
    layout.legend = { orientation: 'h', x: 0, y: 1.15, font: { size: 9 } };
    layout.margin.t = 54;
    Plotly.react(errorPlot, traces, layout, { displayModeBar: false, responsive: true });
  }

  /**
   * Draw the weighted-cost bars.
   * @param {object} comparison comparison result
   */
  function renderCostPlot(comparison) {
    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      costPlot.hidden = false;
      costPlot.textContent = 'Plotly could not be loaded.';
      return;
    }

    const colors = themeColors();
    const names = comparison.runs.map((entry) => getMethod(entry.method).name);
    const costs = comparison.runs.map((entry) => entry.cost);
    const barColors = comparison.runs.map((entry) =>
      entry.converged ? colors.ok : colors.bad
    );
    const hover = comparison.runs.map(
      (entry) =>
        `${getMethod(entry.method).name}<br>cost = ${entry.cost}<br>` +
        `f = ${entry.evals.f} · f′ = ${entry.evals.fprime}<br>${statusLabel(entry.status)}`
    );

    costPlot.hidden = false;
    const weightLabel = `f = ${comparison.weights.f}, f′ = ${comparison.weights.fprime}`;
    const layout = baseLayout(colors, `Weighted cost · ${weightLabel}`);
    layout.xaxis.tickangle = -24;
    layout.yaxis.title = { text: 'weighted evaluations', font: { size: 10 } };
    Plotly.react(
      costPlot,
      [{
        type: 'bar',
        x: names,
        y: costs,
        marker: { color: barColors },
        text: costs.map(String),
        textposition: 'outside',
        hovertext: hover,
        hoverinfo: 'text'
      }],
      layout,
      { displayModeBar: false, responsive: true }
    );
  }

  /**
   * Run the starting-point sweep and draw the convergence heatmap.
   */
  function runSweep() {
    const setup = readSetup();
    const start = numberValue('cmp-sweep-start');
    const end = numberValue('cmp-sweep-end');
    const steps = numberValue('cmp-sweep-steps');

    if (!setup.fText) {
      showError('Enter a function f(x) before sweeping.');
      return;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      showError('The sweep needs finite start and end values.');
      return;
    }
    if (!Number.isInteger(steps) || steps < 2 || steps > 21) {
      showError('The sweep needs an integer step count from 2 to 21.');
      return;
    }

    const values = [];
    const step = steps === 1 ? 0 : (end - start) / (steps - 1);
    for (let index = 0; index < steps; index += 1) {
      values.push(Number((start + step * index).toPrecision(10)));
    }

    const sweep = sensitivitySweep(setup, { values });
    lastSweep = sweep;
    if (!sweep.ok) {
      sweepPlot.hidden = true;
      showError(sweep.error?.message ?? 'The sweep could not run.');
      return;
    }

    renderSweepPlot(sweep);

    resultNote.className = 'field-note';
    resultNote.textContent = `Swept x0 from ${formatNumber(start, { digits: 5 })} to ${formatNumber(end, { digits: 5 })} in ${steps} positions. Bracket methods kept their original width and moved with x0.`;
  }

  /**
   * Draw a previously computed sweep.
   * @param {object} sweep sensitivity sweep result
   */
  function renderSweepPlot(sweep) {
    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      sweepPlot.hidden = false;
      sweepPlot.textContent = 'Plotly could not be loaded.';
      return;
    }

    const colors = themeColors();
    const rows = METHOD_ORDER.map((method) => ({
      method,
      cells: sweep.rows.map((row) => row.runs.find((entry) => entry.method === method) ?? null)
    }));
    const z = rows.map((row) => row.cells.map((cell) => (cell?.converged ? 1 : 0)));
    const text = rows.map((row) =>
      row.cells.map((cell) =>
        cell
          ? `${getMethod(row.method).name} · x0 = ${formatNumber(cell.root, { digits: 5 })}<br>${statusLabel(cell.status)} · ${cell.iterations} it`
          : `${getMethod(row.method).name} · no run`
      )
    );

    sweepPlot.hidden = false;
    const layout = baseLayout(colors, 'Starting-point sensitivity · green = converged');
    layout.xaxis.title = { text: 'shifted x0', font: { size: 10 } };
    layout.margin = { l: 96, r: 16, t: 32, b: 46 };
    layout.yaxis.tickfont = { size: 9 };
    Plotly.react(
      sweepPlot,
      [{
        type: 'heatmap',
        x: sweep.values,
        y: rows.map((row) => getMethod(row.method).name),
        z,
        zmin: 0,
        zmax: 1,
        colorscale: [[0, colors.bad], [1, colors.ok]],
        showscale: false,
        text,
        hovertemplate: '%{text}<extra></extra>'
      }],
      layout,
      { displayModeBar: false, responsive: true }
    );
  }

  /**
   * Fill the form with the repeated-root demonstration and run it.
   */
  function runRepeatedRoot() {
    const preset = repeatedRootPreset();
    fInput.value = preset.fText;
    aInput.value = String(preset.a);
    bInput.value = String(preset.b);
    x0Input.value = String(preset.x0);
    gInput.value = '';
    derivativeInput.value = preset.derivativeMode;
    trueRootInput.value = String(preset.trueRoot);
    precisionInput.value = String(preset.stopping.precision);
    maxIterInput.value = String(preset.stopping.maxIterations);

    const comparison = runComparison(preset);
    lastComparison = comparison;
    lastSweep = null;
    sweepPlot.hidden = true;

    if (!comparison.ok) {
      showError(comparison.error?.message ?? 'The repeated-root example could not run.');
      onUpdate?.();
      return;
    }

    resultNote.className = 'field-note';
    resultNote.textContent =
      'Repeated root at x = 2. Bisection and false position need a sign change; Newton and secant lose their quadratic order.';
    renderTable(comparison);
    renderResidualPlot(comparison);
    renderCostPlot(comparison);
    renderErrorPlot(comparison);

    const assessment = repeatedRootAssessment(comparison);
    explain.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = assessment.headline;
    const list = document.createElement('ul');
    for (const point of assessment.points) {
      const item = document.createElement('li');
      item.textContent = point;
      list.append(item);
    }
    explain.append(heading, list);
    explain.hidden = false;
    onUpdate?.();
  }

  /**
   * Redraw the cached charts with the current theme colours.
   *
   * Drawing into a hidden panel gives Plotly a zero-sized canvas, so the redraw
   * waits until the Compare tab is actually visible.
   */
  function redraw() {
    const panel = document.getElementById('panel-compare');
    if (panel?.hidden) return;
    if (lastComparison?.ok) {
      renderResidualPlot(lastComparison);
      renderCostPlot(lastComparison);
      renderErrorPlot(lastComparison);
    }
    if (lastSweep?.ok) renderSweepPlot(lastSweep);
  }

  /**
   * Resize the visible Plotly charts after the tab becomes visible.
   */
  function resize() {
    const Plotly = globalThis.Plotly;
    if (!Plotly) return;
    for (const element of [residualPlot, costPlot, sweepPlot]) {
      if (element && !element.hidden && element.querySelector?.('.main-svg')) {
        try {
          Plotly.Plots.resize(element);
        } catch {
          // A later render will recover.
        }
      }
    }
  }

  /**
   * Return the cached comparison and sweep results for other views.
   * @returns {{comparison: object|null, sweep: object|null}} latest results
   */
  function getSnapshot() {
    return { comparison: lastComparison, sweep: lastSweep };
  }

  /**
   * Called when the Compare tab is activated.
   */
  function activate() {
    if (!initialized) {
      initialized = true;
      copyMainSetup();
      run();
    } else {
      redraw();
    }
    requestAnimationFrame(resize);
  }

  runButton.addEventListener('click', run);
  copyButton.addEventListener('click', () => {
    copyMainSetup();
    run();
  });
  presetButton.addEventListener('click', runRepeatedRoot);
  sweepButton.addEventListener('click', runSweep);

  return { activate, resize, redraw, copyMainSetup, getSnapshot };
}
