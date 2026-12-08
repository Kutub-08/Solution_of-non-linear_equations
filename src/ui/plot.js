/**
 * Plotly view of the current run.
 *
 * The plot is deliberately an instrument drawing: graph-paper grid, a thin ink
 * curve, signal-coloured iterates, and method-specific guides (brackets, chords,
 * tangents, or a fixed-point cobweb). Plotly is used only for rendering.
 */

import { formatNumber } from './format.js';

const SAMPLE_COUNT = 801;
const PLOTLY_FONT = "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";

/**
 * Create the plot controller.
 * @returns {object} plot API
 */
export function createPlot() {
  const root = document.getElementById('plot');
  let initialized = false;
  let pending = Promise.resolve();
  let resizeObserver = null;

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      const Plotly = globalThis.Plotly;
      if (initialized && Plotly && root) {
        try {
          Plotly.Plots.resize(root);
        } catch {
          // Resize is best-effort; a later render will recover.
        }
      }
    });
    resizeObserver.observe(root);
  }

  /**
   * Render the plot for the supplied run state.
   * @param {object} view view data
   * @param {object} view.state shared state
   * @param {object[]} view.records iteration records
   * @param {object|null} view.result final result
   * @param {object|null} view.compiled compiled f or g evaluator
   * @param {boolean} view.fixedPoint whether the plotted function is g
   */
  function render(view) {
    const Plotly = globalThis.Plotly;
    if (!Plotly) {
      showFallback('Plotly could not be loaded. Check vendor/plotly/plotly.min.js.');
      return;
    }

    const colors = readColors();
    const { state, records, compiled, fixedPoint } = view;
    if (!Number.isFinite(state.xmin) || !Number.isFinite(state.xmax) || !(state.xmin < state.xmax)) {
      showFallback('Choose a finite plot range with x min < x max.');
      return;
    }

    let data;
    let layout;
    try {
      const curve = compiled && typeof compiled.fn === 'function'
        ? sampleCurve(compiled.fn, state.xmin, state.xmax)
        : { x: [], y: [] };
      const yRange = computeYRange(curve.y);
      data = buildTraces({ state, records, curve, fixedPoint, colors });
      layout = buildLayout({ state, records, yRange, fixedPoint, colors });
    } catch (error) {
      showFallback(`Plot data could not be prepared: ${error.message}`);
      return;
    }

    const config = {
      responsive: true,
      displaylogo: false,
      scrollZoom: true,
      displayModeBar: true,
      modeBarButtonsToRemove: ['lasso2d', 'select2d', 'sendDataToCloud'],
      toImageButtonOptions: {
        format: 'png',
        filename: 'rootwork-plot',
        scale: 2
      }
    };

    const draw = initialized
      ? Plotly.react(root, data, layout, config)
      : Plotly.newPlot(root, data, layout, config);

    initialized = true;
    pending = Promise.resolve(draw).catch((error) => {
      initialized = false;
      showFallback(`Plotly could not draw the plot: ${error.message}`);
    });
  }

  /**
   * Download the current plot as a PNG.
   * @param {string} filename suggested file name without extension
   * @returns {Promise<void>} resolves after the download is triggered
   */
  async function exportPng(filename) {
    const Plotly = globalThis.Plotly;
    if (!Plotly || !initialized) {
      throw new Error('The plot has not been drawn yet.');
    }
    await pending;
    const width = Math.max(900, Math.round(root.clientWidth * 2));
    const height = Math.max(560, Math.round(root.clientHeight * 2));
    const dataUrl = await Plotly.toImage(root, { format: 'png', width, height, scale: 1 });
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = `${filename || 'rootwork-plot'}.png`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  }

  /**
   * Show a readable error if Plotly cannot render.
   * @param {string} message error text
   */
  function showFallback(message) {
    initialized = false;
    root.replaceChildren();
    const fallback = document.createElement('div');
    fallback.className = 'plot-fallback';
    fallback.textContent = message;
    root.append(fallback);
  }

  return { render, exportPng };
}

/**
 * Read the live theme colours from CSS custom properties.
 * @returns {object} colour palette
 */
export function readColors() {
  const style = getComputedStyle(document.documentElement);
  const read = (name) => style.getPropertyValue(name).trim();
  return {
    ink: read('--ink'),
    inkSoft: read('--ink-soft'),
    inkMuted: read('--ink-muted'),
    rule: read('--rule'),
    ruleStrong: read('--rule-strong'),
    grid: read('--plot-grid'),
    surface: read('--plot-surface'),
    signal: read('--signal'),
    blueprint: read('--blueprint'),
    blueprintWash: read('--blueprint-wash'),
    ok: read('--ok'),
    warn: read('--warn'),
    bad: read('--bad')
  };
}

/**
 * Sample a function on the visible range, preserving gaps at non-finite points.
 * @param {(x: number) => number} fn evaluator
 * @param {number} xmin lower bound
 * @param {number} xmax upper bound
 * @returns {{x: number[], y: (number|null)[]}} curve data
 */
function sampleCurve(fn, xmin, xmax) {
  const x = [];
  const y = [];
  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const point = xmin + ((xmax - xmin) * index) / (SAMPLE_COUNT - 1);
    x.push(point);
    let value;
    try {
      value = fn(point);
    } catch {
      value = NaN;
    }
    y.push(Number.isFinite(value) ? value : null);
  }
  return { x, y };
}

/**
 * Choose a readable y-range. Extreme outliers are trimmed with low/high
 * quantiles so a pole does not flatten the whole drawing; zero is always kept.
 * @param {(number|null)[]} values sampled y values
 * @returns {[number, number]} axis range
 */
function computeYRange(values) {
  const finite = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (finite.length === 0) return [-10, 10];

  const quantile = (fraction) => {
    const position = (finite.length - 1) * fraction;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const weight = position - lower;
    return finite[lower] * (1 - weight) + finite[upper] * weight;
  };

  let low = quantile(0.02);
  let high = quantile(0.98);
  low = Math.min(low, 0);
  high = Math.max(high, 0);

  let span = high - low;
  if (!(span > 0) || !Number.isFinite(span)) {
    low -= 1;
    high += 1;
    span = high - low;
  }
  const padding = span * 0.12;
  return [low - padding, high + padding];
}

/**
 * Build all Plotly traces.
 * @param {object} options trace inputs
 * @returns {object[]} traces
 */
function buildTraces({ state, records, curve, fixedPoint, colors }) {
  const traces = [];

  traces.push({
    type: 'scatter',
    mode: 'lines',
    name: 'function',
    x: curve.x,
    y: curve.y,
    connectgaps: false,
    line: { color: colors.ink, width: 2.1, shape: 'spline', smoothing: 0.35 },
    hovertemplate: 'x = %{x:.6g}<br>y = %{y:.6g}<extra></extra>',
    hoverlabel: { bgcolor: colors.surface, bordercolor: colors.rule, font: { color: colors.ink } }
  });

  if (fixedPoint) {
    traces.push({
      type: 'scatter',
      mode: 'lines',
      name: 'y = x',
      x: [state.xmin, state.xmax],
      y: [state.xmin, state.xmax],
      line: { color: colors.blueprint, width: 1.2, dash: 'dot' },
      hoverinfo: 'skip'
    });
    traces.push(...cobwebTraces(records, state, colors));
  } else {
    traces.push(...stemTraces(records, colors));
  }

  traces.push(...iterateTraces(records, fixedPoint, colors));
  traces.push(...guideTraces(state, records, fixedPoint, colors));

  return traces;
}

/**
 * Build vertical residual stems for open/bracketing methods.
 * @param {object[]} records records
 * @param {object} colors palette
 * @returns {object[]} traces
 */
function stemTraces(records, colors) {
  if (records.length === 0) return [];
  const x = [];
  const y = [];
  for (const record of records) {
    if (!Number.isFinite(record.x) || !Number.isFinite(record.fx)) continue;
    x.push(record.x, record.x, null);
    y.push(0, record.fx, null);
  }
  return [{
    type: 'scatter',
    mode: 'lines',
    name: 'residual stems',
    x,
    y,
    line: { color: colors.signal, width: 1 },
    opacity: 0.32,
    hoverinfo: 'skip'
  }];
}

/**
 * Build fixed-point iterate markers and the cobweb path.
 * @param {object[]} records records
 * @param {object} state shared state
 * @param {object} colors palette
 * @returns {object[]} traces
 */
function cobwebTraces(records, state, colors) {
  const traces = [];
  const visible = records.slice(-50);
  const x = [];
  const y = [];

  let current = state.params['fixed-point'].x0;
  if (!Number.isFinite(current) || visible.length === 0) return traces;

  x.push(current);
  y.push(current);
  for (const record of visible) {
    const previous = Number.isFinite(record.previousX) ? record.previousX : current;
    const next = record.x;
    if (!Number.isFinite(previous) || !Number.isFinite(next)) continue;
    x.push(previous, previous, next);
    y.push(previous, next, next);
    current = next;
  }

  traces.push({
    type: 'scatter',
    mode: 'lines',
    name: 'cobweb',
    x,
    y,
    line: { color: colors.blueprint, width: 1.1 },
    opacity: 0.75,
    hoverinfo: 'skip'
  });
  return traces;
}

/**
 * Build iteration markers, with the latest iterate emphasized.
 * @param {object[]} records records
 * @param {boolean} fixedPoint fixed-point mode
 * @param {object} colors palette
 * @returns {object[]} traces
 */
function iterateTraces(records, fixedPoint, colors) {
  if (records.length === 0) return [];
  const x = [];
  const y = [];
  for (const record of records) {
    if (!Number.isFinite(record.x)) continue;
    x.push(record.x);
    y.push(fixedPoint ? record.x : record.fx);
  }
  if (x.length === 0) return [];

  const markerTrace = {
    type: 'scatter',
    mode: 'markers',
    name: 'iterates',
    x,
    y,
    marker: {
      size: 5,
      color: colors.signal,
      opacity: 0.6,
      line: { color: colors.surface, width: 0.5 }
    },
    hovertemplate: fixedPoint
      ? 'x = %{x:.6g}<br>on y = x<extra></extra>'
      : 'x = %{x:.6g}<br>f(x) = %{y:.6g}<extra></extra>',
    hoverlabel: { bgcolor: colors.surface, bordercolor: colors.rule, font: { color: colors.ink } }
  };

  const last = records[records.length - 1];
  const lastY = fixedPoint ? last.x : last.fx;
  const lastTrace = Number.isFinite(last.x) && Number.isFinite(lastY)
    ? [{
        type: 'scatter',
        mode: 'markers',
        name: 'current iterate',
        x: [last.x],
        y: [lastY],
        marker: {
          size: 10,
          color: colors.signal,
          line: { color: colors.surface, width: 2 }
        },
        hoverinfo: 'skip'
      }]
    : [];

  return [markerTrace, ...lastTrace];
}

/**
 * Build method-specific guide geometry.
 * @param {object} state shared state
 * @param {object[]} records records
 * @param {boolean} fixedPoint fixed-point mode
 * @param {object} colors palette
 * @returns {object[]} traces
 */
function guideTraces(state, records, fixedPoint, colors) {
  if (fixedPoint || records.length === 0) return [];
  const latest = records[records.length - 1];
  const extra = latest.extra ?? {};

  if (state.method === 'newton') {
    // The tangent is drawn at the point where the step started: (x_n, f(x_n)).
    // `extra.fprime` is f'(x_n); the record itself stores the new iterate.
    const pointX = latest.x - (Number.isFinite(extra.delta) ? extra.delta : 0);
    const pointY = extra.previousFx;
    const slope = extra.fprime;
    if (Number.isFinite(pointX) && Number.isFinite(pointY) && Number.isFinite(slope) && slope !== 0) {
      return [guideLine(
        state.xmin,
        pointY + slope * (state.xmin - pointX),
        state.xmax,
        pointY + slope * (state.xmax - pointX),
        colors
      )];
    }
    return [];
  }

  if (state.method === 'secant') {
    const x0 = extra.x0;
    const x1 = extra.x1;
    const f0 = extra.f0;
    const f1 = extra.f1;
    if (
      Number.isFinite(x0) && Number.isFinite(x1) &&
      Number.isFinite(f0) && Number.isFinite(f1) &&
      x1 !== x0
    ) {
      const slope = (f1 - f0) / (x1 - x0);
      return [guideLine(
        state.xmin,
        f0 + slope * (state.xmin - x0),
        state.xmax,
        f0 + slope * (state.xmax - x0),
        colors
      )];
    }
    return [];
  }

  if (state.method === 'false-position') {
    if (
      Number.isFinite(extra.a) && Number.isFinite(extra.b) &&
      Number.isFinite(extra.fa) && Number.isFinite(extra.fb)
    ) {
      return [{
        type: 'scatter',
        mode: 'lines+markers',
        name: 'chord',
        x: [extra.a, extra.b],
        y: [extra.fa, extra.fb],
        line: { color: colors.blueprint, width: 1.1, dash: 'dot' },
        marker: { size: 4, color: colors.blueprint },
        hovertemplate: 'x = %{x:.6g}<br>chord y = %{y:.6g}<extra></extra>'
      }];
    }
  }

  return [];
}

/**
 * Build one dashed guide line.
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 * @param {object} colors palette
 * @returns {object} trace
 */
function guideLine(x0, y0, x1, y1, colors) {
  return {
    type: 'scatter',
    mode: 'lines',
    name: 'guide',
    x: [x0, x1],
    y: [y0, y1],
    line: { color: colors.blueprint, width: 1.1, dash: 'dot' },
    hoverinfo: 'skip'
  };
}

/**
 * Build Plotly layout including the graph-paper grid and bracket shading.
 * @param {object} options layout inputs
 * @returns {object} layout
 */
function buildLayout({ state, records, yRange, fixedPoint, colors }) {
  const shapes = [
    {
      type: 'line',
      xref: 'paper',
      x0: 0,
      x1: 1,
      y0: 0,
      y1: 0,
      line: { color: colors.inkMuted, width: 1, dash: 'dot' },
      layer: 'below'
    }
  ];

  if (state.method === 'bisection' || state.method === 'false-position') {
    const latest = records.length > 0 ? records[records.length - 1] : null;
    const extra = latest?.extra ?? {};
    const params = state.params[state.method];
    const a = Number.isFinite(extra.a) ? extra.a : params.a;
    const b = Number.isFinite(extra.b) ? extra.b : params.b;
    if (Number.isFinite(a) && Number.isFinite(b) && a < b) {
      shapes.push({
        type: 'rect',
        xref: 'x',
        yref: 'paper',
        x0: a,
        x1: b,
        y0: 0,
        y1: 1,
        fillcolor: colors.blueprintWash,
        opacity: 0.55,
        line: { width: 0 },
        layer: 'below'
      });
      for (const endpoint of [a, b]) {
        shapes.push({
          type: 'line',
          xref: 'x',
          x0: endpoint,
          x1: endpoint,
          yref: 'paper',
          y0: 0,
          y1: 1,
          line: { color: colors.blueprint, width: 1, dash: 'dot' },
          opacity: 0.7,
          layer: 'below'
        });
      }
    }
  }

  return {
    margin: { l: 58, r: 18, t: 14, b: 42 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: PLOTLY_FONT, size: 11, color: colors.inkSoft },
    hovermode: 'closest',
    showlegend: false,
    dragmode: 'zoom',
    shapes,
    xaxis: {
      range: [state.xmin, state.xmax],
      gridcolor: colors.grid,
      gridwidth: 1,
      griddash: 'dot',
      zeroline: false,
      showline: true,
      linecolor: colors.ruleStrong,
      linewidth: 1,
      ticks: 'outside',
      ticklen: 4,
      tickcolor: colors.ruleStrong,
      tickfont: { family: PLOTLY_FONT, size: 10, color: colors.inkMuted },
      hoverformat: '.6g'
    },
    yaxis: {
      range: yRange,
      gridcolor: colors.grid,
      gridwidth: 1,
      griddash: 'dot',
      zeroline: false,
      showline: true,
      linecolor: colors.ruleStrong,
      linewidth: 1,
      ticks: 'outside',
      ticklen: 4,
      tickcolor: colors.ruleStrong,
      tickfont: { family: PLOTLY_FONT, size: 10, color: colors.inkMuted },
      tickformat: '.2g',
      hoverformat: '.6g'
    },
    annotations: fixedPoint
      ? [{
          xref: 'paper',
          yref: 'paper',
          x: 0.01,
          y: 0.99,
          xanchor: 'left',
          yanchor: 'top',
          text: `g(x) · residual ${formatNumber(records.length ? records[records.length - 1].fx : null, { digits: 5 })}`,
          showarrow: false,
          font: { family: PLOTLY_FONT, size: 9, color: colors.inkMuted }
        }]
      : []
  };
}
