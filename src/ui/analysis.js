/**
 * Convergence-analysis plots shown below the main plot.
 *
 * Four small charts track approximation, step error, residual, and bracket
 * width against iteration number. The data preparation lives in
 * `analysisData.js`; this module only owns Plotly rendering and the log toggle.
 */

import { buildAnalysisSeries } from './analysisData.js';
import { readColors } from './plot.js';

const PLOTLY_FONT = "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";

/**
 * Create the analysis-plot controller.
 * @returns {object} analysis API
 */
export function createAnalysis() {
  const root = document.getElementById('analysis-plots');
  const note = document.getElementById('analysis-note');
  const logInput = document.getElementById('analysis-log');
  const widthCell = document.getElementById('analysis-width-cell');
  const widthEmpty = document.getElementById('analysis-width-empty');
  const elements = {
    approx: document.getElementById('analysis-approx'),
    error: document.getElementById('analysis-error'),
    residual: document.getElementById('analysis-residual'),
    width: document.getElementById('analysis-width')
  };

  let lastView = null;
  let lastSignature = '';
  let resizeObserver = null;

  if (root && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(root);
  }

  /**
   * Render all four charts for the current run.
   * @param {object} view view data
   * @param {object} view.state shared application state
   * @param {object[]} view.records iteration records
   * @param {boolean} [force] bypass the unchanged-data shortcut
   */
  function render(view, force = false) {
    if (!root || !note) return;
    lastView = view;

    const { state, records = [] } = view;
    const logScale = Boolean(logInput?.checked);
    const theme = document.documentElement.dataset.theme ?? 'light';
    const last = records.length > 0 ? records[records.length - 1] : null;
    const signature = [
      state.method,
      records.length,
      last?.n ?? '',
      last?.x ?? '',
      last?.fx ?? '',
      logScale ? 'log' : 'linear',
      theme
    ].join('|');

    if (!force && signature === lastSignature) return;
    lastSignature = signature;

    const prepared = buildAnalysisSeries(records, { method: state.method, logScale });
    note.textContent = prepared.note;
    note.className = prepared.skippedTotal > 0 && logScale ? 'field-note is-warn' : 'field-note';

    if (widthCell) widthCell.classList.toggle('is-empty', !prepared.hasWidth);
    if (widthEmpty) widthEmpty.hidden = prepared.hasWidth;
    if (elements.width) elements.width.hidden = !prepared.hasWidth;

    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      note.textContent = 'Plotly could not be loaded, so the analysis plots are unavailable.';
      return;
    }

    const colors = readColors();
    drawChart(elements.approx, prepared.series.approx.points, {
      color: colors.ink,
      logScale: false,
      emptyText: 'no iterations'
    });
    drawChart(elements.error, prepared.series.error.points, {
      color: colors.signal,
      logScale,
      emptyText: prepared.logScale ? 'no positive step error' : 'no step error'
    });
    drawChart(elements.residual, prepared.series.residual.points, {
      color: colors.blueprint,
      logScale,
      emptyText: prepared.logScale ? 'no positive residual' : 'no residual'
    });
    if (prepared.hasWidth) {
      drawChart(elements.width, prepared.series.width.points, {
        color: colors.ok,
        logScale,
        emptyText: prepared.logScale ? 'no positive width' : 'no width'
      });
    }
  }

  /**
   * Draw one compact analysis chart.
   * @param {HTMLElement|null} element chart container
   * @param {{n: number, y: number}[]} points series points
   * @param {object} options chart options
   * @param {string} options.color line colour
   * @param {boolean} options.logScale whether the value axis is logarithmic
   * @param {string} options.emptyText annotation when there are no points
   */
  function drawChart(element, points, { color, logScale, emptyText }) {
    if (!element) return;
    const Plotly = globalThis.Plotly;
    if (!Plotly) return;

    const colors = readColors();
    const layout = {
      margin: { l: 42, r: 8, t: 8, b: 24 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: PLOTLY_FONT, size: 9, color: colors.inkMuted },
      showlegend: false,
      hovermode: 'closest',
      dragmode: 'zoom',
      xaxis: {
        gridcolor: colors.grid,
        gridwidth: 1,
        griddash: 'dot',
        zeroline: false,
        showline: true,
        linecolor: colors.ruleStrong,
        linewidth: 1,
        tickfont: { family: PLOTLY_FONT, size: 8, color: colors.inkMuted },
        tickformat: 'd',
        hoverformat: 'd'
      },
      yaxis: {
        type: logScale && points.length > 0 ? 'log' : 'linear',
        gridcolor: colors.grid,
        gridwidth: 1,
        griddash: 'dot',
        zeroline: false,
        showline: true,
        linecolor: colors.ruleStrong,
        linewidth: 1,
        tickfont: { family: PLOTLY_FONT, size: 8, color: colors.inkMuted },
        exponentformat: 'power',
        hoverformat: '.4g'
      },
      annotations: points.length === 0
        ? [{
            xref: 'paper',
            yref: 'paper',
            x: 0.5,
            y: 0.5,
            xanchor: 'center',
            yanchor: 'middle',
            text: emptyText,
            showarrow: false,
            font: { family: PLOTLY_FONT, size: 9, color: colors.inkMuted }
          }]
        : []
    };

    const trace = {
      type: 'scatter',
      mode: 'lines+markers',
      x: points.map((point) => point.n),
      y: points.map((point) => point.y),
      connectgaps: false,
      line: { color, width: 1.4 },
      marker: { size: 3.5, color },
      hovertemplate: `n = %{x}<br>value = %{y:${logScale ? '.3e' : '.5g'}}<extra></extra>`
    };

    try {
      Plotly.react(element, [trace], layout, {
        displayModeBar: false,
        responsive: true,
        staticPlot: false
      });
    } catch (error) {
      element.textContent = `Analysis plot unavailable: ${error.message}`;
    }
  }

  /** Resize the visible charts after a layout change. */
  function resize() {
    const Plotly = globalThis.Plotly;
    if (!Plotly) return;
    for (const element of Object.values(elements)) {
      if (!element || element.hidden || !element.querySelector?.('.main-svg')) continue;
      try {
        Plotly.Plots.resize(element);
      } catch {
        // A later render recovers.
      }
    }
  }

  /** Redraw with fresh theme colours. */
  function redraw() {
    if (lastView) render(lastView, true);
  }

  logInput?.addEventListener('change', () => {
    lastSignature = '';
    if (lastView) render(lastView, true);
  });

  return { render, redraw, resize };
}
