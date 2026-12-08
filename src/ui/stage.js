/**
 * Stage readouts: plot heading, current-iteration strip, and the convergence
 * gauge. Numerical data comes from core records; this module only formats it.
 */

import { getMethod } from './methods.js';
import {
  clamp,
  formatInteger,
  formatNumber,
  formatTolerance,
  statusLabel,
  statusTone
} from './format.js';

/**
 * Create the stage readout controller.
 * @returns {object} stage API
 */
export function createStage() {
  const plotTitle = document.getElementById('plot-title');
  const plotSub = document.getElementById('plot-sub');
  const outN = document.getElementById('out-n');
  const outX = document.getElementById('out-x');
  const outFx = document.getElementById('out-fx');
  const outStep = document.getElementById('out-step');
  const outStatus = document.getElementById('out-status');
  const outRel = document.getElementById('out-rel');
  const outPct = document.getElementById('out-pct');
  const outEvalsF = document.getElementById('out-evals-f');
  const outEvalsPrime = document.getElementById('out-evals-prime');
  const outTime = document.getElementById('out-time');
  const outReason = document.getElementById('out-reason');
  const outFxLabel = document.getElementById('out-fx-label');
  const thFx = document.getElementById('th-fx');
  const gauge = document.querySelector('.gauge');
  const gaugeMarker = document.getElementById('gauge-marker');
  const gaugeValue = document.getElementById('gauge-value');
  const gaugeTarget = document.getElementById('gauge-target');

  /**
   * Render the stage for the current state and records.
   * @param {object} view view data
   * @param {object} view.state shared state
   * @param {object[]} view.records iteration records
   * @param {object|null} view.result final result
   */
  function render(view) {
    const { state, records, result } = view;
    const method = getMethod(state.method);
    const latest = records.length > 0 ? records[records.length - 1] : null;
    const runStatus = state.run?.status ?? 'idle';

    const fixedPoint = state.method === 'fixed-point';
    const titleText = fixedPoint
      ? `g(x) = ${state.params['fixed-point'].gText?.trim() || '…'}`
      : `f(x) = ${state.fText}`;
    plotTitle.textContent = titleText;

    const detail = describeMethod(state, method);
    const countText = records.length
      ? `${records.length} iteration${records.length === 1 ? '' : 's'}`
      : 'no iterations yet';
    const terminalStatus = result
      ? statusLabel(result.error?.code ?? result.terminationReason)
      : null;
    const statusText = latest
      ? statusLabel(latest.status)
      : runStatus === 'ended'
        ? terminalStatus ?? 'not started'
        : statusLabel(runStatus);
    plotSub.textContent = `${detail} · ${countText} · ${statusText}`;

    const residualLabel = fixedPoint
      ? 'g(x<sub>n</sub>) − x<sub>n</sub>'
      : 'f(x<sub>n</sub>)';
    outFxLabel.innerHTML = residualLabel;
    thFx.innerHTML = residualLabel;

    outN.textContent = latest ? String(latest.n) : '—';
    outX.textContent = latest ? formatNumber(latest.x) : '—';
    outFx.textContent = latest ? formatNumber(latest.fx) : '—';
    outStep.textContent = latest ? formatNumber(latest.absStepErr) : '—';

    const displayStatus = latest
      ? latest.status === 'iterating'
        ? runStatus === 'paused'
          ? 'paused'
          : runStatus === 'running'
            ? 'iterating'
            : statusLabel(latest.status)
        : statusLabel(latest.status)
      : result
        ? statusLabel(result.error?.code ?? result.terminationReason)
        : runStatus === 'idle'
          ? 'idle'
          : statusLabel(runStatus);
    outStatus.textContent = displayStatus;
    let tone = statusTone(
      latest && latest.status !== 'iterating'
        ? latest.status
        : runStatus === 'running'
          ? 'iterating'
          : runStatus
    );
    if (runStatus === 'paused') tone = 'paused';
    if (runStatus === 'stopped') tone = 'warn';
    outStatus.className = `readout-value${tone ? ` is-${tone}` : ''}`;

    outRel.textContent = latest ? formatNumber(latest.relStepErr, { digits: 5 }) : '—';
    outPct.textContent = latest ? formatNumber(latest.pctErr, { digits: 5 }) : '—';
    outEvalsF.textContent = latest ? formatInteger(latest.evals?.f) : '—';
    outEvalsPrime.textContent = latest ? formatInteger(latest.evals?.fprime) : '—';
    outTime.textContent = result
      ? `${formatNumber(result.elapsedMs, { digits: 5 })} ms`
      : runStatus === 'running' || runStatus === 'paused'
        ? 'in progress'
        : '—';
    const reason = result
      ? statusLabel(result.error?.code ?? result.terminationReason)
      : latest && latest.status !== 'iterating'
        ? statusLabel(latest.status)
        : '—';
    outReason.textContent = reason;
    outReason.title = result?.error?.message ?? result?.message ?? '';
    outReason.className = `metric-value${result ? (result.converged ? ' is-ok' : ' is-bad') : ''}`;

    updateGauge({
      latest,
      records,
      stopping: state.stopping,
      result,
      fixedPoint,
      gauge,
      marker: gaugeMarker,
      valueEl: gaugeValue,
      targetEl: gaugeTarget
    });
  }

  return { render };
}

/**
 * Describe the method and its current parameters.
 * @param {object} state shared state
 * @param {object} method method metadata
 * @returns {string} short description
 */
function describeMethod(state, method) {
  if (state.method === 'bisection' || state.method === 'false-position') {
    const params = state.params[state.method];
    return `${method.name} · bracket [${formatNumber(params.a)}, ${formatNumber(params.b)}]`;
  }
  if (state.method === 'newton') {
    const params = state.params.newton;
    return `${method.name} · x0 = ${formatNumber(params.x0)} · ${params.derivativeMode} derivative`;
  }
  if (state.method === 'secant') {
    const params = state.params.secant;
    return `${method.name} · x0 = ${formatNumber(params.x0)}, x1 = ${formatNumber(params.x1)}`;
  }
  const params = state.params['fixed-point'];
  return `${method.name} · x0 = ${formatNumber(params.x0)}`;
}

/**
 * Update the vertical convergence gauge.
 * @param {object} options gauge inputs
 */
function updateGauge(options) {
  const {
    latest,
    records,
    stopping,
    result,
    fixedPoint,
    gauge,
    marker,
    valueEl,
    targetEl
  } = options;

  const target = stopping?.residualTol ?? stopping?.precision ?? 1e-8;
  targetEl.textContent = `tol ${formatTolerance(target)}`;

  const symbol = fixedPoint ? '|g−x|' : '|f|';
  if (!latest) {
    marker.hidden = true;
    marker.className = 'gauge-marker';
    valueEl.textContent = '—';
    gauge?.setAttribute('aria-label', 'Residual convergence gauge: no iterations yet');
    return;
  }

  const residual = latest.fx;
  valueEl.textContent = `${symbol} ${formatNumber(residual, { digits: 5 })}`;

  if (!Number.isFinite(residual)) {
    marker.hidden = false;
    marker.classList.remove('is-settled');
    marker.classList.add('is-lost');
    marker.style.top = '0%';
    gauge?.setAttribute(
      'aria-label',
      `Residual convergence gauge: residual is not finite (${formatNumber(residual)})`
    );
    return;
  }

  const magnitude = Math.abs(residual);
  const firstFinite = records.find(
    (record) => Number.isFinite(record.fx) && record.fx !== 0
  );
  const initial = firstFinite ? Math.abs(firstFinite.fx) : target;
  const safeInitial = Math.max(initial, target, Number.MIN_VALUE);
  const safeMagnitude = Math.max(magnitude, Number.MIN_VALUE);

  const logTarget = Math.log10(target);
  const logInitial = Math.log10(safeInitial);
  const span = logInitial - logTarget;
  let top;
  if (!(span > 0)) {
    top = magnitude <= target ? 100 : 0;
  } else {
    const progress = (Math.log10(safeMagnitude) - logTarget) / span;
    top = (1 - clamp(progress, 0, 1)) * 100;
  }

  const converged = result?.converged || String(latest.status).startsWith('converged-');
  const lost =
    latest.status === 'divergence' ||
    latest.status === 'numerical-failure' ||
    latest.status === 'oscillation';

  marker.hidden = false;
  marker.classList.toggle('is-settled', Boolean(converged));
  marker.classList.toggle('is-lost', Boolean(lost));
  marker.style.top = `${top.toFixed(2)}%`;
  gauge?.setAttribute(
    'aria-label',
    `Residual convergence gauge: ${symbol} is ${formatNumber(residual)}; target ${formatTolerance(target)}`
  );
}
