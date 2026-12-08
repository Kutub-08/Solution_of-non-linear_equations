/**
 * Application orchestration.
 *
 * This module owns the shared state, connects the controls to the numerical
 * core, drives the playback loop, and tells the view modules what to draw. The
 * algorithms themselves live in src/core and never touch the DOM.
 */

import { compileExpression } from '../parser/expression.js';
import { analyzeFunction, validateRange } from '../parser/validate.js';
import {
  createDerivative,
  numericDerivative,
  suggestFixedPointRearrangements
} from '../parser/derivative.js';
import { createRun } from '../core/index.js';
import { createControls } from './controls.js';
import { createStage } from './stage.js';
import { createTable } from './table.js';
import { createPlot } from './plot.js';
import { createAnalysis } from './analysis.js';
import { createTabs } from './tabs.js';
import { createHistory } from './history.js';
import { createCompare } from './compare.js';
import { renderLearn } from './learn.js';
import { createReport } from './report.js';
import { downloadComparisonCsv, downloadCsv, exportSummary } from './export.js';
import { getMethod } from './methods.js';
import { formatNumber } from './format.js';

/** Maximum number of recent runs kept in the sidebar. */
const MAX_HISTORY = 8;

/** Initial form values. */
const INITIAL_STATE = {
  method: 'bisection',
  fText: 'x^2 - 2',
  xmin: -1,
  xmax: 3,
  speed: 220,
  stopping: {
    precision: 1e-8,
    absTol: null,
    relTol: null,
    residualTol: null,
    bracketTol: null,
    maxIterations: 100
  },
  params: {
    bisection: { a: 1, b: 2 },
    'false-position': { a: 1, b: 2 },
    'fixed-point': { x0: 1.5, gText: '', gAuto: true },
    newton: { x0: 1.5, derivativeMode: 'symbolic', derivativeText: '' },
    secant: { x0: 1, x1: 2 }
  }
};

/**
 * Deep-copy plain state fragments so history snapshots do not share references
 * with the live controls.
 * @template T
 * @param {T} value value to copy
 * @returns {T} copy
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

const state = {
  ...clone(INITIAL_STATE),
  run: null,
  ready: false,
  analysis: null,
  compiledF: null,
  gCompiled: null,
  suggestions: [],
  gNote: '',
  derivativeNote: '',
  setupError: null,
  history: [],
  restoring: false
};

const controls = createControls({
  state,
  onChange: handleChange,
  onAction: handleAction,
  onTheme: toggleTheme,
  onClearHistory: clearHistory
});
const stage = createStage();
const table = createTable();
const plot = createPlot();
const analysis = createAnalysis();
const historyList = createHistory({ onSelect: restoreHistory });
const report = createReport();
const compare = createCompare({ state, onUpdate: refreshReport });
const tabs = createTabs((tabId) => {
  if (tabId === 'tab-compare') compare.activate();
  if (tabId === 'tab-learn') renderLearn(state.method);
  if (tabId === 'tab-export') report.activate();
});

const exportCsvButton = document.getElementById('export-csv');
const exportComparisonCsvButton = document.getElementById('export-comparison-csv');
const exportPngButton = document.getElementById('export-png');
const printReportButton = document.getElementById('print-report');
const exportNote = document.getElementById('export-note');

/**
 * React to a setup change: discard the old run, re-analyze, and redraw.
 * @param {string} reason change source
 */
function handleChange(reason) {
  if (reason === 'speed') return;

  stopTimer();
  if (state.run) state.run = null;

  analyze();
  renderAll();
  const error = setupErrorMessage();
  if (error) controls.setMessage(error, 'error');
  else controls.setMessage('Ready. Choose a method, then start.', '');
}

/**
 * React to a playback button.
 * @param {'start'|'step'|'pause'|'stop'|'reset'} action button action
 */
function handleAction(action) {
  const run = state.run;

  if (action === 'start') {
    if (run?.status === 'running') return;
    if (run?.status === 'paused') {
      run.status = 'running';
      controls.setMessage('Running. Pause or stop at any time.', 'running');
      updateEngine();
      controls.updateRunState();
      scheduleTick();
      return;
    }
    launch(true);
    return;
  }

  if (action === 'step') {
    if (run?.status === 'running') return;
    if (run?.status === 'paused') {
      const outcome = advanceOnce();
      if (outcome.ended) {
        finishRun();
        return;
      }
      renderAll();
      controls.setMessage(`Stepped to iteration ${run.records.length}.`, '');
      return;
    }
    launch(false);
    return;
  }

  if (action === 'pause') {
    if (run?.status !== 'running') return;
    stopTimer();
    run.status = 'paused';
    renderAll();
    controls.setMessage(
      `Paused at iteration ${run.records.length}. Step once or resume.`,
      'warning'
    );
    return;
  }

  if (action === 'stop') {
    if (!run || (run.status !== 'running' && run.status !== 'paused')) return;
    stopTimer();
    run.status = 'stopped';
    run.generator = null;
    addHistory();
    renderAll();
    controls.setMessage(
      `Stopped after ${run.records.length} iteration${run.records.length === 1 ? '' : 's'}.`,
      'warning'
    );
    return;
  }

  if (action === 'reset') {
    stopTimer();
    state.run = null;
    renderAll();
    controls.setMessage('Reset. Adjust the setup or start again.', '');
  }
}

/**
 * Create a run and take its first step.
 * @param {boolean} autoplay true to keep stepping, false to stay paused
 */
function launch(autoplay) {
  stopTimer();
  analyze();

  const setupIssue = setupErrorMessage();
  if (!state.ready || setupIssue) {
    state.run = null;
    renderAll();
    controls.setMessage(setupIssue ?? 'The setup is not ready.', 'error');
    return;
  }

  const created = createRun(state.method, buildMethodParams());
  if (!created.ok) {
    state.run = null;
    renderAll();
    controls.setMessage(created.error?.message ?? 'The run could not start.', 'error');
    controls.setEngine('invalid', 'bad');
    return;
  }

  state.run = {
    status: autoplay ? 'running' : 'paused',
    method: state.method,
    generator: created.generator,
    records: [],
    result: null,
    timer: null,
    startedAt: performance.now()
  };

  const outcome = advanceOnce();
  if (outcome.ended) {
    finishRun();
    return;
  }

  renderAll();
  if (autoplay) {
    controls.setMessage('Running. Pause or stop at any time.', 'running');
    scheduleTick();
  } else {
    controls.setMessage('Paused. Use Step for one iteration, or Start to run.', 'warning');
  }
}

/**
 * Advance the active generator by one iteration.
 *
 * Generators yield their last record and only return the final result on the
 * following `next()` call, so a terminal record is followed immediately to
 * collect the result without an extra timer tick.
 * @returns {{advanced: boolean, ended: boolean}} step outcome
 */
function advanceOnce() {
  const run = state.run;
  if (!run || !run.generator) return { advanced: false, ended: true };

  const step = run.generator.next();
  if (step.done) return collectResult(step.value);

  run.records.push(step.value);
  if (step.value.status !== 'iterating') {
    const final = run.generator.next();
    if (final.done) return collectResult(final.value);
    // Defensive: a non-conforming generator yielded again. Keep both records.
    run.records.push(final.value);
  }
  return { advanced: true, ended: false };
}

/**
 * Store the generator's final result and mark the run complete.
 * @param {object} result final result
 * @returns {{advanced: boolean, ended: boolean}} step outcome
 */
function collectResult(result) {
  const run = state.run;
  run.status = 'ended';
  run.result = result;
  run.generator = null;
  if (Array.isArray(result?.records) && result.records.length >= run.records.length) {
    run.records = result.records;
  }
  return { advanced: false, ended: true };
}

/** One autoplay tick. */
function playTick() {
  const run = state.run;
  if (!run || run.status !== 'running') return;

  const outcome = advanceOnce();
  if (outcome.ended) {
    finishRun();
    return;
  }

  renderAll();
  scheduleTick();
}

/** Schedule the next tick using the current speed. */
function scheduleTick() {
  const run = state.run;
  if (!run || run.status !== 'running') return;
  stopTimer();
  run.timer = window.setTimeout(playTick, state.speed);
}

/** Cancel the pending tick without changing the run status. */
function stopTimer() {
  if (state.run?.timer) {
    window.clearTimeout(state.run.timer);
    state.run.timer = null;
  }
}

/** Present a completed run and add it to history. */
function finishRun() {
  const run = state.run;
  if (!run) return;
  stopTimer();
  addHistory();
  renderAll();

  const result = run.result;
  if (!result) {
    controls.setMessage('The run ended without a result.', 'error');
    return;
  }

  const converged = Boolean(result.converged);
  const reason = result.terminationReason;
  let tone = 'error';
  if (converged) tone = 'success';
  else if (reason === 'max-iterations' || reason === 'stagnation') tone = 'warning';

  const text = converged
    ? result.message
    : result.error?.message ?? result.message;
  controls.setMessage(text, tone);
}

/**
 * Run setup validation and refresh every analysis-dependent readout.
 *
 * The function analyzer is heuristic: it can flag likely poles and jumps, but
 * it cannot prove that a sampled sign change is a root. The core's residual
 * verification remains the authority at run time.
 */
function analyze() {
  const fCompiled = compileExpression(state.fText);
  state.compiledF = fCompiled.ok ? fCompiled : null;

  const rangeCheck = validateRange(state.xmin, state.xmax);
  state.rangeOk = rangeCheck.ok;

  const analysis = fCompiled.ok
    ? analyzeFunction(fCompiled, { xmin: state.xmin, xmax: state.xmax })
    : analyzeFunction(state.fText, { xmin: state.xmin, xmax: state.xmax });
  state.analysis = analysis;

  const fixedPoint = state.method === 'fixed-point';
  if (fixedPoint) {
    refreshFixedPoint();
  } else {
    state.gCompiled = null;
  }

  const functionReady = Boolean(fCompiled.ok && analysis.ok && rangeCheck.ok);
  state.ready = fixedPoint ? functionReady && Boolean(state.gCompiled) : functionReady;

  state.setupError = findSetupError(analysis, rangeCheck, fCompiled, fixedPoint);

  updateParseChip(fCompiled, analysis, rangeCheck);
  controls.renderNotices(analysis.issues);
  controls.renderFormula();

  if (state.method === 'newton') refreshDerivativePreview();
}

/**
 * Return the current setup error.
 * @returns {string|null} message, or null when ready
 */
function setupErrorMessage() {
  return state.setupError ?? null;
}

/**
 * Build a readable setup error, or null when the setup can run.
 * @param {object} analysis function analysis
 * @param {{ok: boolean, issues: object[]}} rangeCheck range validation
 * @param {object} fCompiled compiled function result
 * @param {boolean} fixedPoint whether the active method uses g
 * @returns {string|null} error text
 */
function findSetupError(analysis, rangeCheck, fCompiled, fixedPoint) {
  if (!fCompiled.ok) return `Function: ${fCompiled.error.message}`;
  if (!rangeCheck.ok) {
    return rangeCheck.issues.find((entry) => entry.severity === 'error')?.message ?? null;
  }
  if (!analysis.ok) {
    return analysis.issues.find((entry) => entry.severity === 'error')?.message ?? null;
  }
  if (fixedPoint && !state.gCompiled) {
    return 'Fixed-point iteration needs a valid rearrangement g(x).';
  }
  return null;
}

/**
 * Update the small function-status chip and its explanatory note.
 * @param {object} fCompiled compiled function result
 * @param {object} analysis function analysis
 * @param {{ok: boolean}} rangeCheck range validation
 */
function updateParseChip(fCompiled, analysis, rangeCheck) {
  if (!fCompiled.ok) {
    controls.setParseState({
      chipText: 'error',
      chipTone: 'bad',
      note: fCompiled.error.message,
      noteTone: 'bad'
    });
    return;
  }

  if (!rangeCheck.ok) {
    controls.setParseState({
      chipText: 'range',
      chipTone: 'bad',
      note: rangeCheck.issues[0]?.message ?? 'The plotting range is invalid.',
      noteTone: 'bad'
    });
    return;
  }

  if (!analysis.ok) {
    controls.setParseState({
      chipText: 'no data',
      chipTone: 'bad',
      note: analysis.issues.find((entry) => entry.severity === 'error')?.message ?? 'No usable data.',
      noteTone: 'bad'
    });
    return;
  }

  const warnings = analysis.issues.filter((entry) => entry.severity === 'warning');
  const roots = analysis.signChanges.filter((entry) =>
    ['root-candidate', 'exact-root', 'identically-zero'].includes(entry.kind)
  );

  if (analysis.features?.identicallyZero) {
    controls.setParseState({
      chipText: 'zero everywhere',
      chipTone: 'warn',
      note: 'f(x) is zero at every sampled point, so every point in the range is a root.',
      noteTone: 'warn'
    });
    return;
  }

  if (warnings.length > 0) {
    controls.setParseState({
      chipText: 'check range',
      chipTone: 'warn',
      note: `${warnings.length} warning${warnings.length === 1 ? '' : 's'} · inspect the checks below before trusting a root.`,
      noteTone: 'warn'
    });
    return;
  }

  if (roots.length > 0) {
    const nearest = roots[0];
    const where = Number.isFinite(nearest.approxRoot)
      ? `near x = ${formatNumber(nearest.approxRoot, { digits: 6 })}`
      : 'in this range';
    controls.setParseState({
      chipText: 'parsed',
      chipTone: 'ok',
      note: `Parsed · ${roots.length} root candidate${roots.length === 1 ? '' : 's'} ${where}.`,
      noteTone: ''
    });
    return;
  }

  controls.setParseState({
    chipText: 'parsed',
    chipTone: 'ok',
    note: 'Parsed · no sampled sign change in this range.',
    noteTone: ''
  });
}

/**
 * Refresh fixed-point suggestions, auto-select the best stable one, compile g,
 * and describe its local contraction factor at x0.
 */
function refreshFixedPoint() {
  const params = state.params['fixed-point'];
  state.suggestions = [];

  if (state.compiledF && Number.isFinite(params.x0)) {
    const suggested = suggestFixedPointRearrangements(state.fText, params.x0);
    if (suggested.ok) state.suggestions = suggested.suggestions;
  }

  if (params.gAuto && !state.restoring && state.suggestions.length > 0) {
    const best = state.suggestions.find((entry) => entry.stable) ?? state.suggestions[0];
    params.gText = best.gText;
  }

  const gText = typeof params.gText === 'string' ? params.gText.trim() : '';
  state.gCompiled = null;
  if (gText) {
    const compiled = compileExpression(gText);
    if (compiled.ok) state.gCompiled = compiled;
  }

  if (!gText) {
    controls.updateGNote('Enter an iteration function g(x).', 'bad');
    return;
  }
  if (!state.gCompiled) {
    const compiled = compileExpression(gText);
    controls.updateGNote(
      `g(x) could not be parsed: ${compiled.error?.message ?? 'invalid expression'}`,
      'bad'
    );
    return;
  }
  if (!Number.isFinite(params.x0)) {
    controls.updateGNote('Enter a finite x0 to estimate |g′(x0)|.', 'warn');
    return;
  }

  const slope = numericDerivative(state.gCompiled, params.x0);
  if (!Number.isFinite(slope)) {
    controls.updateGNote(
      'g′(x0) could not be estimated; convergence is not guaranteed.',
      'warn'
    );
    return;
  }

  const magnitude = Math.abs(slope);
  const stable = magnitude < 1;
  controls.updateGNote(
    `${params.gAuto ? 'auto' : 'custom'} · |g′(x0)| = ${formatNumber(magnitude, { digits: 5 })} · ` +
      (stable ? 'locally contracting' : 'not contracting near x0'),
    stable ? 'ok' : 'warn'
  );
}

/** Preview the derivative that Newton-Raphson will use. */
function refreshDerivativePreview() {
  const params = state.params.newton;

  if (params.derivativeMode === 'numeric') {
    controls.updateDerivativeNote(
      'Central difference: h = eps^(1/3) · max(1, |x|), with one-sided fallback.',
      ''
    );
    return;
  }

  if (params.derivativeMode === 'user') {
    if (!params.derivativeText?.trim()) {
      controls.updateDerivativeNote('Enter f′(x) for manual derivative mode.', 'bad');
      return;
    }
    const compiled = compileExpression(params.derivativeText);
    controls.updateDerivativeNote(
      compiled.ok ? `f′(x) = ${compiled.text}` : `f′(x): ${compiled.error.message}`,
      compiled.ok ? 'ok' : 'bad'
    );
    return;
  }

  if (!state.compiledF) {
    controls.updateDerivativeNote('A valid f(x) is needed for symbolic differentiation.', 'bad');
    return;
  }

  const derived = createDerivative({
    mode: 'symbolic',
    f: state.compiledF,
    fText: state.fText
  });
  if (!derived.ok) {
    controls.updateDerivativeNote(
      `${derived.error.message} Choose numeric differentiation instead.`,
      'warn'
    );
    return;
  }
  controls.updateDerivativeNote(`f′(x) = ${derived.derivativeText}`, 'ok');
}

/**
 * Map the current form state to core method parameters.
 * @returns {object} parameters accepted by `createRun`
 */
function buildMethodParams() {
  const stopping = {
    precision: state.stopping.precision,
    absTol: state.stopping.absTol,
    relTol: state.stopping.relTol,
    residualTol: state.stopping.residualTol,
    bracketTol: state.stopping.bracketTol,
    maxIterations: state.stopping.maxIterations
  };

  if (state.method === 'bisection' || state.method === 'false-position') {
    const params = state.params[state.method];
    return { f: state.fText, a: params.a, b: params.b, stopping };
  }

  if (state.method === 'newton') {
    const params = state.params.newton;
    return {
      f: state.fText,
      x0: params.x0,
      derivativeMode: params.derivativeMode,
      derivativeText: params.derivativeText,
      stopping
    };
  }

  if (state.method === 'secant') {
    const params = state.params.secant;
    return { f: state.fText, x0: params.x0, x1: params.x1, stopping };
  }

  const params = state.params['fixed-point'];
  return { g: params.gText, x0: params.x0, stopping };
}

/** Redraw every view from the current state and run. */
function renderAll() {
  const records = state.run?.records ?? [];
  const result = state.run?.result ?? null;
  const fixedPoint = state.method === 'fixed-point';
  const compiled = fixedPoint ? state.gCompiled : state.compiledF;

  stage.render({ state, records, result });
  table.render(records, state.method);
  plot.render({ state, records, result, compiled, fixedPoint });
  analysis.render({ state, records });
  renderLearn(state.method);
  updateExport(records, result);
  report.render(reportView());
  controls.updateRunState();
  updateEngine();
}

/** Update the small header pill for the current run state. */
function updateEngine() {
  const run = state.run;
  if (!run) {
    controls.setEngine(state.ready ? 'ready' : 'invalid', state.ready ? '' : 'bad');
    return;
  }

  if (run.status === 'running') {
    controls.setEngine('running', 'running');
    return;
  }
  if (run.status === 'paused') {
    controls.setEngine('paused', 'paused');
    return;
  }
  if (run.status === 'stopped') {
    controls.setEngine('stopped', 'warn');
    return;
  }

  const result = run.result;
  if (!result) {
    controls.setEngine('ended', 'warn');
    return;
  }
  if (result.converged) {
    controls.setEngine('converged', 'ok');
    return;
  }

  const reason = result.error?.code ?? result.terminationReason;
  const label =
    reason === 'max-iterations'
      ? 'limit'
      : reason === 'stagnation'
        ? 'stalled'
        : reason === 'divergence'
          ? 'diverged'
          : reason === 'oscillation'
            ? 'cycling'
            : reason === 'no-sign-change'
              ? 'no bracket'
              : 'failed';
  controls.setEngine(label, reason === 'max-iterations' || reason === 'stagnation' ? 'warn' : 'bad');
}

/**
 * Build the raw report inputs from the live state and latest comparison.
 * @returns {object} report inputs
 */
function reportView() {
  return {
    method: state.method,
    fText: state.fText,
    params: state.params[state.method],
    stopping: state.stopping,
    records: state.run?.records ?? [],
    result: state.run?.result ?? null,
    comparison: compare.getSnapshot().comparison
  };
}

/** Refresh the export panel and report after a comparison changes. */
function refreshReport() {
  const records = state.run?.records ?? [];
  const result = state.run?.result ?? null;
  updateExport(records, result);
  report.render(reportView());
}

/**
 * Update the export panel availability and summary.
 * @param {object[]} records iteration records
 * @param {object|null} result final result
 */
function updateExport(records, result) {
  const comparison = compare.getSnapshot().comparison;
  const hasRun = records.length > 0;
  const hasComparison = Boolean(comparison?.ok && comparison.runs?.length);

  exportCsvButton.disabled = !hasRun;
  exportComparisonCsvButton.disabled = !hasComparison;
  exportPngButton.disabled = !hasRun;
  printReportButton.disabled = !(hasRun || hasComparison);

  let note = exportSummary(records, result);
  if (hasComparison) note = `${note} · comparison summary ready`;
  exportNote.textContent = note;
}

/** Add the current (finished or stopped) run to recent history. */
function addHistory() {
  const run = state.run;
  if (!run) return;

  const result = run.result;
  const last = run.records.length > 0 ? run.records[run.records.length - 1] : null;
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    method: run.method,
    methodName: getMethod(run.method).name,
    fText: state.fText,
    xmin: state.xmin,
    xmax: state.xmax,
    params: clone(state.params),
    stopping: clone(state.stopping),
    records: run.records.slice(),
    result,
    status:
      result?.converged
        ? result.terminationReason
        : result?.error?.code ?? result?.terminationReason ?? 'stopped',
    root: result?.root ?? last?.x ?? null,
    ok: Boolean(result?.converged),
    iterations: run.records.length,
    timeLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };

  state.history.unshift(entry);
  if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
  historyList.render(state.history);
}

/**
 * Restore a saved run for inspection.
 * @param {object} entry history entry
 */
function restoreHistory(entry) {
  stopTimer();
  state.restoring = true;
  state.method = entry.method;
  state.fText = entry.fText;
  state.xmin = entry.xmin;
  state.xmax = entry.xmax;
  state.params = clone(entry.params);
  state.stopping = clone(entry.stopping);

  controls.syncAll();
  analyze();
  state.restoring = false;

  state.run = {
    status: 'ended',
    method: entry.method,
    generator: null,
    records: entry.records ?? [],
    result: entry.result ?? null,
    timer: null,
    startedAt: null
  };

  renderAll();
  controls.setMessage(
    `Restored ${entry.methodName} · ${entry.iterations} iteration${entry.iterations === 1 ? '' : 's'}. Start to run it again.`,
    ''
  );
}

/** Clear the in-memory history list. */
function clearHistory() {
  state.history = [];
  historyList.render(state.history);
}

/** Toggle between the light and dark instrument themes. */
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  renderAll();
  analysis.redraw();
  compare.redraw();
  report.redraw();
}

/**
 * Read the active theme.
 * @returns {'light'|'dark'} theme
 */
function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/**
 * Apply a theme and persist it.
 * @param {'light'|'dark'} theme theme name
 */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('rootwork-theme', theme);
  } catch {
    // Private browsing can reject storage; the theme still applies.
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0e1715' : '#e7eae1';
  controls.setTheme(theme);
}

// Export handlers.
exportCsvButton.addEventListener('click', () => {
  const records = state.run?.records ?? [];
  if (records.length === 0) return;
  downloadCsv({
    method: state.method,
    fText: activeExpressionText(),
    params: state.params[state.method],
    stopping: state.stopping,
    records,
    result: state.run?.result ?? null
  });
  exportNote.textContent = 'Iteration CSV downloaded with the full ledger and method-specific columns.';
});

exportComparisonCsvButton.addEventListener('click', () => {
  const comparison = compare.getSnapshot().comparison;
  if (!comparison?.ok) return;
  downloadComparisonCsv({ comparison });
  exportNote.textContent = 'Comparison summary CSV downloaded with one row per method.';
});

exportPngButton.addEventListener('click', async () => {
  const records = state.run?.records ?? [];
  if (records.length === 0) return;
  exportPngButton.disabled = true;
  try {
    await plot.exportPng(`rootwork-${state.method}`);
    exportNote.textContent = 'PNG downloaded at twice the screen resolution.';
  } catch (error) {
    exportNote.textContent = `PNG export failed: ${error.message}`;
  } finally {
    exportPngButton.disabled = false;
  }
});

printReportButton.addEventListener('click', async () => {
  const exportPanel = document.getElementById('panel-export');
  if (exportPanel?.hidden) tabs.activate('tab-export');
  await report.activate();
  window.print();
});

/**
 * Expression represented by the current plot and export.
 * @returns {string} active expression text
 */
function activeExpressionText() {
  return state.method === 'fixed-point'
    ? state.params['fixed-point'].gText
    : state.fText;
}

// Boot.
applyTheme(currentTheme());
analyze();
controls.syncAll();
renderAll();
historyList.render(state.history);
tabs.activate('tab-iterations');
controls.setMessage('Ready. Choose a method, then start.', '');
