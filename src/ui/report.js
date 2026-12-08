/**
 * Report view inside the Export tab.
 *
 * The report is assembled from the same frozen records, final result, and
 * comparison rows as the other views. It adds no numerical work: the model is
 * built by `reportData.js`, and this module only renders that model and draws
 * the report's comparison charts with Plotly.
 */

import { buildAnalysisSeries } from './analysisData.js';
import { buildReportModel, reportMetricRows } from './reportData.js';
import { methodColumns, methodColumnValue } from './methodColumns.js';
import { readColors } from './plot.js';
import { formatInteger, formatNumber, statusLabel, statusTone } from './format.js';

const PLOTLY_FONT = "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";
const METHOD_COLORS = {
  bisection: 'signal',
  'false-position': 'blueprint',
  'fixed-point': 'ok',
  newton: 'warn',
  secant: null
};
const SECANT_COLOR = '#7a5ea8';

/**
 * Create one element.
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
 * Create the report controller.
 * @returns {object} report API
 */
export function createReport() {
  const panel = document.getElementById('panel-export');
  const root = document.getElementById('report-view');
  let lastView = null;
  let lastModel = null;
  let chartPromises = [];

  /**
   * Render the report, deferring chart work while the Export tab is hidden.
   * @param {object} view report inputs
   */
  function render(view) {
    lastView = view;
    if (!root) return;
    if (panel?.hidden) return;
    lastModel = buildReportModel(view);
    build(lastModel, view);
    chartPromises = draw(lastModel, view);
  }

  /**
   * Re-render when the Export tab becomes visible, then draw the charts.
   * @returns {Promise<void>} resolves after chart draws settle
   */
  async function activate() {
    if (!lastView || !root) return;
    lastModel = buildReportModel(lastView);
    build(lastModel, lastView);
    chartPromises = draw(lastModel, lastView);
    await Promise.allSettled(chartPromises);
    requestAnimationFrame(resize);
  }

  /**
   * Build the report DOM from the pure model.
   * @param {object} model report model
   * @param {object} view raw report inputs
   */
  function build(model, view) {
    root.replaceChildren();

    if (!model.hasRun && !model.hasComparison) {
      root.append(
        el(
          'p',
          'empty-state',
          'Run a method or a comparison to build the report. The report records the setup, tolerances, final status, metrics, history, and graphs.'
        )
      );
      return;
    }

    if (model.hasRun) root.append(buildRunSection(model));
    if (model.hasComparison) {
      root.append(buildComparisonSection(model.comparison, view.comparison));
    } else {
      root.append(
        el(
          'p',
          'field-note',
          'No comparison has been run yet. Open the Compare tab to add the five-method summary and comparative graphs to this report.'
        )
      );
    }
  }

  /**
   * Build the current-run section.
   * @param {object} model report model
   * @returns {HTMLElement} section
   */
  function buildRunSection(model) {
    const section = el('section', 'report-section');
    section.append(
      el('p', 'eyebrow', 'Run report'),
      el('h3', '', `${model.method.name} · ${model.method.family}`)
    );

    const functionLine = el('p', 'report-function');
    functionLine.append(el('span', 'label-small', 'f(x)'), el('code', '', model.functionText || 'N/A'));
    section.append(functionLine);

    const facts = el('dl', 'report-facts');
    addFact(facts, 'Method', model.method.name);
    addFact(facts, 'Initial conditions', model.initialConditions);
    for (const row of reportMetricRows(model)) addFact(facts, row.label, row.value);
    if (model.final.message) addFact(facts, 'Message', model.final.message);
    section.append(facts);

    section.append(buildStoppingBlock(model.tolerances, 'Stopping settings'));

    const figure = el('figure', 'report-figure');
    figure.append(el('figcaption', '', 'Current run · step error and residual (log scale)'));
    const chart = el('div', 'report-chart');
    chart.id = 'report-run-chart';
    figure.append(chart);
    section.append(figure);

    section.append(el('h4', 'report-subhead', 'Iteration history'));
    section.append(buildIterationTable(model.iterations, model.method.id, model.method.name));
    return section;
  }

  /**
   * Build the comparison section.
   * @param {object} comparison comparison report model
   * @param {object} rawComparison raw comparison result with records
   * @returns {HTMLElement} section
   */
  function buildComparisonSection(comparison, rawComparison) {
    const section = el('section', 'report-section');
    section.append(
      el('p', 'eyebrow', 'Comparison report'),
      el('h3', '', 'Five methods on one problem')
    );

    const functionLine = el('p', 'report-function');
    functionLine.append(
      el('span', 'label-small', 'f(x)'),
      el('code', '', comparison.functionText || 'N/A')
    );
    section.append(functionLine);

    const facts = el('dl', 'report-facts');
    addFact(facts, 'Reference root', formatNumber(comparison.trueRoot, { digits: 9 }));
    addFact(facts, 'Iteration function', comparison.gText || 'N/A');
    addFact(facts, 'g source', comparison.gSource);
    for (const row of comparison.rows) {
      addFact(facts, row.name, `${row.statusLabel} · ${row.iterations} iterations · cost ${formatInteger(row.cost)}`);
    }
    section.append(facts);

    section.append(buildStoppingBlock(comparison.tolerances, 'Shared stopping settings'));
    section.append(buildComparisonTable(comparison.rows));

    const chartRow = el('div', 'report-chart-row');
    chartRow.append(
      buildChartFigure('report-comparison-residual', 'Residual history · lower is closer (log)'),
      buildChartFigure('report-comparison-cost', 'Weighted cost · f = 1, f′ = 2')
    );
    section.append(chartRow);

    if (rawComparison?.gNote) {
      section.append(el('p', 'field-note', rawComparison.gNote));
    }
    return section;
  }

  /**
   * Build a stopping-settings block.
   * @param {{label: string, value: string}[]} rows tolerance rows
   * @param {string} title block title
   * @returns {HTMLElement} block
   */
  function buildStoppingBlock(rows, title) {
    const block = el('div', 'report-stopping');
    block.append(el('h4', 'report-subhead', title));
    const list = el('dl', 'report-facts');
    for (const row of rows) addFact(list, row.label, row.value);
    block.append(list);
    return block;
  }

  /**
   * Add one definition pair to a facts grid.
   * @param {HTMLElement} list definition list
   * @param {string} label term
   * @param {string} value description
   */
  function addFact(list, label, value) {
    const item = el('div', 'report-fact');
    item.append(el('dt', '', label), el('dd', '', value));
    list.append(item);
  }

  /**
   * Build a chart figure wrapper.
   * @param {string} id chart element id
   * @param {string} caption figure caption
   * @returns {HTMLElement} figure
   */
  function buildChartFigure(id, caption) {
    const figure = el('figure', 'report-figure');
    figure.append(el('figcaption', '', caption));
    const chart = el('div', 'report-chart');
    chart.id = id;
    figure.append(chart);
    return figure;
  }

  /**
   * Build the report iteration table.
   * @param {object[]} records iteration records
   * @param {string} method canonical method id
   * @param {string} methodName display name
   * @returns {HTMLElement} table wrapper
   */
  function buildIterationTable(records, method, methodName) {
    const wrap = el('div', 'table-wrap report-table-wrap');
    const table = el('table', 'iteration-table report-table');
    const caption = el(
      'caption',
      'sr-only',
      `${methodName} report iteration history with method-specific values.`
    );
    table.append(caption);

    const columns = methodColumns(method);
    const head = el('thead');
    const headRow = el('tr');
    const labels = [
      'n',
      'xₙ',
      method === 'fixed-point' ? 'g(xₙ) − xₙ' : 'f(xₙ)',
      '|Δx|',
      'rel. err',
      '% err',
      'f evals',
      'f′ evals',
      ...columns.map((column) => column.label),
      'status'
    ];
    for (const label of labels) {
      const th = el('th', '', label);
      th.scope = 'col';
      headRow.append(th);
    }
    head.append(headRow);
    table.append(head);

    const body = el('tbody');
    const lastIndex = records.length - 1;
    records.forEach((record, index) => {
      const row = el('tr');
      if (index === lastIndex && record.status !== 'iterating') {
        row.className = 'is-final';
        const tone = statusTone(record.status);
        if (tone === 'ok') row.classList.add('is-ok');
        if (tone === 'bad') row.classList.add('is-bad');
      }
      const values = [
        String(record.n),
        formatNumber(record.x),
        formatNumber(record.fx),
        formatNumber(record.absStepErr),
        formatNumber(record.relStepErr),
        formatNumber(record.pctErr),
        formatInteger(record.evals?.f),
        formatInteger(record.evals?.fprime),
        ...columns.map((column) => formatNumber(methodColumnValue(record, column.key))),
        statusLabel(record.status)
      ];
      for (const value of values) row.append(el('td', '', value));
      body.append(row);
    });
    table.append(body);
    wrap.append(table);
    return wrap;
  }

  /**
   * Build the comparison summary table.
   * @param {object[]} rows comparison report rows
   * @returns {HTMLElement} table wrapper
   */
  function buildComparisonTable(rows) {
    const wrap = el('div', 'table-wrap report-table-wrap');
    const table = el('table', 'compare-table report-compare-table');
    const caption = el(
      'caption',
      'sr-only',
      'Comparison report: one row per method with initial conditions, final root, errors, evaluations, cost, and time.'
    );
    table.append(caption);

    const labels = [
      'method',
      'initial conditions',
      'status',
      'n',
      'root',
      'residual',
      'true err',
      'order',
      'f evals',
      'f′ evals',
      'cost',
      'time'
    ];
    const head = el('thead');
    const headRow = el('tr');
    for (const label of labels) {
      const th = el('th', '', label);
      th.scope = 'col';
      headRow.append(th);
    }
    head.append(headRow);
    table.append(head);

    const convergedCosts = rows.filter((row) => row.converged).map((row) => row.cost);
    const bestCost = convergedCosts.length > 0 ? Math.min(...convergedCosts) : null;
    const body = el('tbody');
    for (const row of rows) {
      const tr = el('tr');
      if (row.converged && row.cost === bestCost) tr.className = 'is-best';
      const values = [
        row.name,
        row.initial,
        row.statusLabel,
        formatInteger(row.iterations),
        formatNumber(row.root, { digits: 8 }),
        formatNumber(row.residual, { digits: 5 }),
        formatNumber(row.trueError, { digits: 5 }),
        formatNumber(row.order, { digits: 3 }),
        formatInteger(row.evals?.f),
        formatInteger(row.evals?.fprime),
        formatInteger(row.cost),
        Number.isFinite(row.elapsedMs) ? `${formatNumber(row.elapsedMs, { digits: 3 })} ms` : 'N/A'
      ];
      for (const value of values) tr.append(el('td', '', value));
      body.append(tr);
    }
    table.append(body);
    wrap.append(table);
    return wrap;
  }

  /**
   * Draw the report charts.
   * @param {object} model report model
   * @param {object} view raw report inputs
   * @returns {Promise[]} Plotly draw promises
   */
  function draw(model, view) {
    const promises = [];
    if (model.hasRun) promises.push(drawRunChart(model));
    if (model.hasComparison) promises.push(...drawComparisonCharts(view.comparison));
    return promises.filter(Boolean);
  }

  /**
   * Draw the current-run error/residual chart.
   * @param {object} model report model
   * @returns {Promise|null} draw promise
   */
  function drawRunChart(model) {
    const element = document.getElementById('report-run-chart');
    if (!element) return null;

    const prepared = buildAnalysisSeries(model.iterations, {
      method: model.method.id,
      logScale: true
    });
    const colors = readColors();
    const traces = [];

    if (prepared.series.error.points.length > 0) {
      traces.push(seriesTrace('step error |Δx|', prepared.series.error.points, colors.signal));
    }
    if (prepared.series.residual.points.length > 0) {
      traces.push(seriesTrace('residual |f(x)|', prepared.series.residual.points, colors.blueprint));
    }

    const layout = chartLayout(colors, 'Current run · log scale', 'iteration n', 'value');
    layout.yaxis.type = traces.length > 0 ? 'log' : 'linear';
    layout.showlegend = true;
    layout.legend = { orientation: 'h', x: 0, y: 1.16, font: { size: 9 } };
    layout.margin.t = 42;
    layout.annotations = traces.length === 0
      ? [emptyAnnotation(colors, 'no positive error or residual')]
      : [];
    return react(element, traces, layout);
  }

  /**
   * Draw the comparison residual and cost charts.
   * @param {object} comparison raw comparison result
   * @returns {Promise[]} draw promises
   */
  function drawComparisonCharts(comparison) {
    const promises = [];
    const residualElement = document.getElementById('report-comparison-residual');
    const costElement = document.getElementById('report-comparison-cost');
    const colors = readColors();

    if (residualElement) {
      const traces = [];
      for (const run of comparison.runs) {
        const points = run.records
          .map((record) => ({ n: record.n, value: Math.abs(record.fx) }))
          .filter((point) => Number.isFinite(point.value) && point.value > 0);
        if (points.length === 0) continue;
        traces.push(
          seriesTrace(
            run.method,
            points.map((point) => ({ n: point.n, y: point.value })),
            methodColor(run.method, colors)
          )
        );
      }
      const layout = chartLayout(colors, 'Residual history · log scale', 'iteration n', '|residual|');
      layout.yaxis.type = traces.length > 0 ? 'log' : 'linear';
      layout.showlegend = true;
      layout.legend = { orientation: 'h', x: 0, y: 1.2, font: { size: 8 } };
      layout.margin.t = 44;
      layout.annotations = traces.length === 0
        ? [emptyAnnotation(colors, 'no positive residuals')]
        : [];
      promises.push(react(residualElement, traces, layout));
    }

    if (costElement) {
      const names = comparison.runs.map((run) => run.method);
      const costs = comparison.runs.map((run) => run.cost);
      const barColors = comparison.runs.map((run) => (run.converged ? colors.ok : colors.bad));
      const layout = chartLayout(colors, 'Weighted cost · f = 1, f′ = 2', '', 'weighted evaluations');
      layout.xaxis.tickangle = -24;
      promises.push(
        react(
          costElement,
          [{
            type: 'bar',
            x: names,
            y: costs,
            marker: { color: barColors },
            text: costs.map(String),
            textposition: 'outside',
            hovertemplate: '%{x}<br>cost = %{y}<extra></extra>'
          }],
          layout
        )
      );
    }

    return promises;
  }

  /**
   * Build one line/marker trace.
   * @param {string} name trace name
   * @param {{n: number, y: number}[]} points series points
   * @param {string} color line colour
   * @returns {object} Plotly trace
   */
  function seriesTrace(name, points, color) {
    return {
      type: 'scatter',
      mode: 'lines+markers',
      name,
      x: points.map((point) => point.n),
      y: points.map((point) => point.y),
      line: { color, width: 1.6 },
      marker: { size: 4, color },
      hovertemplate: `${name}<br>n = %{x}<br>value = %{y:.3e}<extra></extra>`
    };
  }

  /**
   * Shared chart layout.
   * @param {object} colors theme colours
   * @param {string} title chart title
   * @param {string} xTitle x-axis title
   * @param {string} yTitle y-axis title
   * @returns {object} Plotly layout
   */
  function chartLayout(colors, title, xTitle, yTitle) {
    return {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: PLOTLY_FONT, size: 9, color: colors.inkMuted },
      margin: { l: 48, r: 12, t: 34, b: 38 },
      title: { text: title, font: { size: 11, color: colors.ink }, x: 0.01, xanchor: 'left' },
      xaxis: {
        title: { text: xTitle, font: { size: 9 } },
        gridcolor: colors.grid,
        griddash: 'dot',
        zeroline: false,
        linecolor: colors.ruleStrong,
        tickfont: { size: 8 }
      },
      yaxis: {
        title: { text: yTitle, font: { size: 9 } },
        gridcolor: colors.grid,
        griddash: 'dot',
        zeroline: false,
        linecolor: colors.ruleStrong,
        exponentformat: 'power',
        tickfont: { size: 8 }
      },
      showlegend: false
    };
  }

  /**
   * Build an annotation for an empty chart.
   * @param {object} colors theme colours
   * @param {string} text annotation text
   * @returns {object} Plotly annotation
   */
  function emptyAnnotation(colors, text) {
    return {
      xref: 'paper',
      yref: 'paper',
      x: 0.5,
      y: 0.5,
      xanchor: 'center',
      yanchor: 'middle',
      text,
      showarrow: false,
      font: { family: PLOTLY_FONT, size: 9, color: colors.inkMuted }
    };
  }

  /**
   * Resolve a method colour from the current palette.
   * @param {string} method canonical method id
   * @param {object} colors theme colours
   * @returns {string} CSS colour
   */
  function methodColor(method, colors) {
    const token = METHOD_COLORS[method];
    return token ? colors[token] : SECANT_COLOR;
  }

  /**
   * Draw one Plotly chart.
   * @param {HTMLElement} element chart container
   * @param {object[]} traces Plotly traces
   * @param {object} layout Plotly layout
   * @returns {Promise|null} draw promise
   */
  function react(element, traces, layout) {
    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      element.textContent = 'Plotly could not be loaded.';
      return null;
    }
    try {
      return Promise.resolve(
        Plotly.react(element, traces, layout, { displayModeBar: false, responsive: true })
      ).catch((error) => {
        element.textContent = `Report chart unavailable: ${error.message}`;
      });
    } catch (error) {
      element.textContent = `Report chart unavailable: ${error.message}`;
      return null;
    }
  }

  /** Resize visible report charts. */
  function resize() {
    const Plotly = globalThis.Plotly;
    if (!Plotly) return;
    for (const element of root?.querySelectorAll('.report-chart') ?? []) {
      if (!element.querySelector?.('.main-svg')) continue;
      try {
        Plotly.Plots.resize(element);
      } catch {
        // A later render recovers.
      }
    }
  }

  /** Redraw the report after a theme change. */
  function redraw() {
    if (!lastView) return;
    if (panel?.hidden) return;
    lastModel = buildReportModel(lastView);
    build(lastModel, lastView);
    chartPromises = draw(lastModel, lastView);
  }

  return { render, activate, redraw, resize };
}
