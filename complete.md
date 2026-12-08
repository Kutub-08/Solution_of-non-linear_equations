# Complete Work Log — Rootwork (Interactive Root-Finding Algorithms Visualizer)

**Course:** CSE 4746 — Numerical Methods, Project 01 (Solution of Non-Linear Equations)
**Project name:** Rootwork — Interactive Root-Finding Algorithms Visualizer
**Location:** `E:\IIUC\7th sem\Final\NM\NM_project`
**Snapshot date:** 8 December 2026
**Current state:** All required phases complete; optional advanced features deferred as allowed.
**Live verification at the time of writing (re-run, not copied):**

```text
npm test              -> 106 tests / 106 pass / 0 fail / duration 9022.6 ms
npm run report        -> 44/44 passed; "report written to docs\TEST_RESULTS.md"
npm run test:browser  -> 3/3 suites passed; 47 checks; ALL ... PASSED
Node.js               -> v24.11.0
npm                   -> 11.6.1
```

This document is the full record of what was built, why each decision was made,
what was tested, what failed and was fixed, and what remains out of scope.

---

## 1. Mission and constraints

The project specification (`planning.md`) asked for a production-quality browser
application that visualises five classical root-finding methods, one iteration at
a time, with honest numerical reporting, comparison tools, exports, and an
educational reference.

Hard constraints that shaped every later decision:

1. **Five algorithms written by hand** — bisection, false position (regula
   falsi), fixed-point iteration, Newton–Raphson, and secant. Libraries may not
   substitute for them.
2. **No `eval()` / `new Function()`** — user expressions are parsed and evaluated
   only through mathjs with a strict AST allowlist.
3. **No build step** — plain HTML, CSS, and native ES modules, served from a
   static server; `npm start` must work.
4. **Core/UI separation** — algorithm code must have zero DOM access and run
   under plain Node.js.
5. **Generators** — each algorithm yields exactly one iteration record per step,
   so animation, pause/resume, manual stepping, and batch runs consume the same
   code path.
6. **Honesty** — a convergence claim requires residual verification; unavailable
   quantities are `null`/`N/A`, never zero; failures are first-class results with
   specific reasons.
7. **Real test output only** — no invented results; this log records what actually
   ran.

---

## 2. Deliverables at a glance

### 2.1 Root files

| File | Size | Purpose |
|---|---:|---|
| `index.html` | 23.1 KB | App shell: header, controls, plot stage, tabs, boot script. No templates, no framework. |
| `server.js` | 4.9 KB | Dependency-free static server using `node:http` only. |
| `package.json` | 0.5 KB | Scripts and dependencies; ESM (`"type": "module"`). |
| `package-lock.json` | 4.9 KB | Locked dependency tree. |
| `README.md` | 6.5 KB | Feature overview, quick start, structure, document index. |
| `planning.md` | 13.2 KB | The phase plan, requirements, and acceptance checklist. |
| `complete.md` | this file | Complete work log. |

### 2.2 Core numerics — `src/core/` (DOM-free, Node-runnable)

| File | Size | Contents |
|---|---:|---|
| `bisection.js` | 7.1 KB | Hand-written bisection generator. |
| `falsePosition.js` | 10.1 KB | Hand-written regula falsi generator, with clamping and stuck-endpoint detection. |
| `fixedPoint.js` | 6.7 KB | Hand-written `x = g(x)` iteration generator. |
| `newton.js` | 7.2 KB | Hand-written Newton–Raphson generator. |
| `secant.js` | 7.8 KB | Hand-written secant generator. |
| `stopping.js` | 12.8 KB | Shared stopping rules, convergence ordering, cycle/stagnation/divergence checks, root-candidate verification. |
| `metrics.js` | 3.6 KB | True/percentage error and empirical convergence-order estimate. |
| `records.js` | 3.8 KB | Record schema helpers, step metrics, `runToEnd`, termination-reason sets. |
| `result.js` | 4.1 KB | Final-result finalisation and failure results. |
| `compare.js` | 13.6 KB | Shared-setup comparison bench, weighted cost, sensitivity sweep, repeated-root preset. |
| `index.js` | 7.5 KB | Public API: `createRun`, `runMethod`, re-exports. |
| `util.js` | 5.8 KB | Timers, finite checks, evaluator wrappers with call counters, cycle tolerance. |

### 2.3 Parser and validation — `src/parser/`

| File | Size | Contents |
|---|---:|---|
| `expression.js` | 10.6 KB | Isolated mathjs instance, Unicode normalization, parser, AST allowlist, safe compile/evaluate. |
| `validate.js` | 23.3 KB | Range/stopping/method validation, function sampling, domain/overflow/discontinuity analysis. |
| `derivative.js` | 8.9 KB | Symbolic, numeric central-difference, and user-supplied derivative modes; fixed-point rearrangement suggester. |

### 2.4 UI — `src/ui/` (presentation only)

| File | Size | Contents |
|---|---:|---|
| `app.js` | 25.5 KB | Single owner of application state; playback loop over the real generator. |
| `controls.js` | 20.4 KB | Left panel, method cards, inputs, tolerances, playback buttons, history UI. |
| `plot.js` | 16.2 KB | Main Plotly figure and per-method overlays (bracket, chord, tangent, secant line, cobweb). |
| `stage.js` | 8.3 KB | Plot stage, live metrics, gauge, status display. |
| `table.js` | 4.2 KB | Iteration table. |
| `analysisData.js` | 3.8 KB | Pure analysis-series preparation (testable in Node). |
| `analysis.js` | 6.8 KB | Four convergence-analysis charts. |
| `compare.js` | 23.1 KB | Comparison panel: setup, table, cost/residual/error charts, sensitivity heatmap. |
| `learnContent.js` | 20.2 KB | Long-form lesson catalogue, subsection contract, required warnings. |
| `learn.js` | 6.3 KB | Learn tab renderer; builds once, marks cheaply. |
| `reportData.js` | 7.6 KB | Pure report model construction. |
| `report.js` | 19.2 KB | Report DOM and comparison charts. |
| `export.js` | 8.3 KB | Iteration CSV, comparison CSV, download helpers. |
| `methodColumns.js` | 2.5 KB | Single column schema shared by table, report, and CSV. |
| `methods.js` | 1.8 KB | Method catalogue (id, name, code, tag, family, formula). |
| `format.js` | 4.3 KB | Number/status/tolerance formatting; `N/A` handling. |
| `history.js` | 2.2 KB | In-memory recent-run list and restore. |
| `tabs.js` | 1.6 KB | Keyboard-friendly tab shell. |
| `mathjs-shim.js` | 0.9 KB | Bridges the vendored mathjs UMD global to the ESM import shape. |
| `styles/main.css` | 43.0 KB | Light/dark themes, responsive layout, print styles. |
| `styles/favicon.svg` | 0.4 KB | Local SVG favicon. |

### 2.5 Tests — `tests/`

| File | Size | Contents |
|---|---:|---|
| `parser.test.js` | 18.7 KB | 34 parser/validation tests. |
| `core.test.js` | 13.2 KB | 31 algorithm/stopping/metrics tests. |
| `compare.test.js` | 5.8 KB | 9 comparison-bench tests. |
| `analysisData.test.js` | 3.1 KB | 5 analysis-series tests. |
| `reportExport.test.js` | 8.9 KB | 11 report/CSV tests. |
| `learnContent.test.js` | 6.6 KB | 8 educational-content tests. |
| `server.test.js` | 3.1 KB | 1 parent + 7 subtests = 8 server tests. |
| `testcases.json` | 12.6 KB | 44 specification validation cases. |
| `run-report.js` | 8.4 KB | Executes the 44 cases and rewrites the marked table. |
| `browser/harness.mjs` | 2.6 KB | Starts the server and launches installed Chrome via `playwright-core`. |
| `browser/main.mjs` | 18.4 KB | 26 end-to-end UI checks. |
| `browser/export-report.mjs` | 10.6 KB | 9 export/report/print checks. |
| `browser/learn.mjs` | 11.2 KB | 12 Learn-tab checks. |
| `browser/run.mjs` | 1.3 KB | Runs all three browser suites in sequence. |

### 2.6 Documentation — `docs/`

| File | Size | Contents |
|---|---:|---|
| `DESIGN.md` | 55 KB | Per-phase justification of every non-obvious decision. |
| `REPORT.md` | 17.4 KB | Project report: theory, design, implementation, experiments, results, discussion, limitations, conclusion. |
| `TEST_RESULTS.md` | 31.8 KB | Executed test output, browser check logs, and the 44-case validation table. |
| `USER_GUIDE.md` | 9.8 KB | Installation and six step-by-step walkthroughs. |

### 2.7 Vendored dependencies

| Path | Size | Version |
|---|---:|---|
| `vendor/mathjs/math.js` | 638.7 KB | mathjs 15.3.0 (UMD build) |
| `vendor/plotly/plotly.min.js` | 4.7 MB | Plotly 4.3.1 |

Both are committed locally; the app makes no CDN request and works offline.

---

## 3. Work history, phase by phase

### Phase 1 — Parser and validation

Built the entire safe-expression layer before any algorithm:

- `src/parser/expression.js`
  - One isolated mathjs instance via `create(all, { number: 'number', precision: 64, epsilon: 1e-12 })`.
  - Pinned mathjs 15.3.0.
  - Unicode normalization limited to `− -> -`, `× -> *`, `÷ -> /`, `π -> pi`.
  - `ln(...)` rewritten in the AST to `log(...)` (mathjs parses but does not evaluate `ln`).
  - Recursive AST allowlist:
    - Nodes: `ConstantNode`, `SymbolNode`, `OperatorNode`, `ParenthesisNode`, `FunctionNode`.
    - Binary operators `+ - * / ^ %`; unary `+ -`.
    - Symbols: `x`, `pi`, `e`, `tau`, `phi`.
    - A fixed function list including trig, inverse trig, hyperbolic, `exp`, `log`, `ln`, `log10`, `log2`, `sqrt`, `cbrt`, `nthRoot`, `pow`, `hypot`, `abs`, `sign`, `min`, `max`, `floor`, `ceil`, `round`, `fix`, `mod`, `gamma`, `erf`.
  - Everything else is rejected before compilation: assignments, function definitions, property access, arrays, objects, units, ranges, relations, factorial, unknown symbols/functions.
  - Hard limits: 2000 characters, AST depth 200.
  - Stable error codes: `empty-expression`, `syntax-error`, `expression-too-long`, `expression-too-deep`, `unsafe-symbol`, `unsafe-operator`, `unsafe-function`, `unsafe-assignment`, `unsafe-syntax`, `unsafe-constant`, `compile-error`.
  - Real-only evaluation: complex results become `NaN` with `complex-result`; infinities stay `Infinity` and are reported as non-finite.
- `src/parser/validate.js`
  - `validateRange`, `validateStopping`, `validateMethodInputs`, `normalizeMethodId`.
  - Canonical ids: `bisection`, `false-position`, `fixed-point`, `newton`, `secant`; aliases normalized.
  - `analyzeFunction`: 1001 uniform samples (default), structured `error`/`warning`/`info` issues.
  - Reports NaN vs. Infinity separately, partial domain gaps, overflow, extreme ranges.
  - Discontinuity classifier: adjacent finite opposite-sign samples are bisected up to 80 times; classified as a discontinuity if a midpoint is non-real/non-finite, `|f|` exceeds `1e4 x median(|f|)`, or `|f|` never falls below 25% of its initial minimum. Otherwise it is a root candidate (not a proof).
  - Caps: 100 sign-change records, 5 discontinuity warnings.
  - Exact sampled zeros recorded as `exact-root`; identically zero functions reported once.
- `src/parser/derivative.js`
  - `symbolic`: `math.derivative`, optional `math.simplify`, then the same AST allowlist.
  - `numeric`: central difference with `h = cbrt(eps) * max(1, |x|)`; one-sided `sqrt(eps)` fallback if the symmetric stencil leaves the domain.
  - `user`: text compiled through the same safe parser.
  - `suggestFixedPointRearrangements`: proposes `g(x) = x + w f(x)` for `w` in `{1, -1, 0.5, -0.5, 2, -2}`, ranks by estimated `|g'(x0)|`, marks `|g'| < 1` as locally stable.

Verification: **34/34** parser tests at this checkpoint.

### Phase 2 — Core algorithms by hand

Built all five methods as generators plus the shared stopping layer.

Design contracts established here:

- A generator yields one record per iteration and **returns** the final result.
- `runToEnd(generator)` drains it for batch use.
- `finalizeRun` attaches records, metrics, timing, and a verdict.
- The core imports no DOM; it runs identically in Node and the browser.

Per-method pre-checks and guards:

- **Bisection**: requires `a < b`, finite endpoints, and a sign change. Handles exact endpoint roots. Disables step convergence; uses bracket convergence. `f(a)*f(b) < 0` is required, so even-multiplicity roots are rejected (`no-sign-change`). If finite precision can no longer shrink the bracket without a verified residual, the reason is `numerical-failure`.
- **False position**: chord intercept `c = (a f(b) - b f(a)) / (f(b) - f(a))`. Guards a zero/non-finite denominator. If round-off puts the intercept on/outside the bracket, that step falls back to the midpoint and records `clamped: true`. Does **not** silently switch to Illinois/Pegasus. Detects a genuinely stuck endpoint and reports it (see Phase 11 polish).
- **Fixed point**: `x_{n+1} = g(x_n)`; residual is `g(x) - x`. The caller supplies `g`. Warns (does not block) when a numerically estimated `|g'(x0)| >= 1`. Detects growing magnitude/step and 2-cycles.
- **Newton**: `x_{n+1} = x_n - f/f'`. The derivative can be symbolic, numeric, or user text; all share one iteration path. A zero or non-finite derivative is `numerical-failure`, never division by zero. Cycle detection catches the required `x^3 - 2x + 2`, `x0 = 0` case (`0 -> 1 -> 0 ...`).
- **Secant**: two distinct initial points; zero denominator is `numerical-failure`, identical points are `invalid-input`.

Shared stopping layer (`stopping.js`):

- `resolveStopping` merges defaults, validates, and lets `precision` fill omitted tolerances.
- `assessTermination` uses a precise order:
  1. non-finite iterate/residual -> `numerical-failure`
  2. bracket narrow **and** residual verified -> `converged-bracket`
  3. step small **and** residual verified -> `converged-step`
  4. residual verified -> `converged-residual`
  5. exact cycle -> `oscillation`
  6. repeated no-progress -> `stagnation`
  7. magnitude growth -> `divergence`
  8. iteration cap -> `max-iterations`
- Step/bracket convergence is never accepted alone; the residual must also pass.
- `verifyRootCandidate` samples a geometrically expanding local window and requires opposite signs or a slope sign change. This is why `1/x` and `tan(x)` cannot be claimed as roots merely because their residual became small.
- `metrics.js` computes true error only with a reference root and estimates order `p ≈ log(e_{n+1}/e_n) / log(e_n/e_{n-1})`, reporting the median of the last five valid estimates plus sample count and a note.

Verification: **64/64** cumulative tests at this checkpoint (34 parser + 30 core; the final core count grew to 31 with the stuck-endpoint test).

### Phase 3 — Static shell, controls, server, and browser wiring

Built:

- `index.html` shell with a two-column bench layout, method radio group, function/range inputs, stopping fields, plot stage, analysis row, tabs, and metric strip.
- `server.js`: Node built-ins only; `GET`/`HEAD`; other methods `405` + `Allow`; path traversal `403`; missing files `404`; MIME types; `X-Content-Type-Options: nosniff`; `Cache-Control: no-cache`; configurable `PORT`/`HOST`; default `http://127.0.0.1:4746`.
- `app.js` as the single state owner. Controls edit state through callbacks; views only read.
- Playback over the real generator: `launch()` -> `createRun()`, `advanceOnce()` -> `generator.next()`. A terminal record advances once more to collect the returned result. Start/Pause/Resume/Stop/Reset/Step all share that path.
- History stores deep copies of parameters, stopping settings, records, and result; restoring suppresses automatic `g(x)` replacement.
- Theme boot script applies the stored `localStorage` theme before CSS loads; toggle updates `localStorage` and the `theme-color` meta tag.
- Fixed-point UI distinction: the main field means `f(x)`; a separate `g(x)` field drives the iteration. Plot title becomes `g(x)`, residual is `g(x_n) - x_n`, CSV column becomes `g_x_minus_x`.

Key fix recorded here: **tangent geometry**. A Newton record stores the new iterate and the step `delta = x_{n+1} - x_n`. The tangent is drawn at `(x_{n+1} - delta, f(x_n))` with slope `f'(x_n)`, so it passes through the point the algorithm actually used.

Verification: **72/72** Node tests and **16/16** browser checks at this checkpoint.

### Phase 4 — Core test baseline

Treated the 64 parser/core tests as the regression contract. No numerical behavior
changed; the required scenarios remained green while UI work proceeded.

### Phase 5 — Convergence analysis and live metrics

- `src/ui/analysisData.js` (pure): approximation, step error, residual, and interval width series (width only for bisection/false position).
- Log-scale handling: non-positive values are omitted and counted; the note states how many. Approximation stays linear because `x_n` may legitimately be zero. `null` (first step error) is absent, not treated as zero.
- `src/ui/analysis.js`: four Plotly charts, `ResizeObserver`, redraw on theme change.
- Live metrics: relative/percentage step error, cumulative `f`/`f'` counts, compute time only after a result exists, termination reason. Missing values render as `—`.
- Separate tolerance overrides: absolute step, relative step, residual, bracket; blanks fall back to the shared precision; changing a tolerance discards the active run.

Verification: **85/85** Node tests and **25/25** browser checks at this checkpoint.

### Phase 6 — Comparison bench

`src/core/compare.js`:

- `runComparison` holds the function, resolved stopping settings, and optional reference root constant across all five methods. It calls the same `runMethod` API, so there is no second algorithm implementation.
- Starting data: bracket `[a, b]` for bracketing methods; `x0` for Newton/fixed point; `x0` plus the farther bracket endpoint (or explicit `x1`) for secant. The UI states this instead of pretending the starts are identical.
- If no `g(x)` is supplied, the comparer asks the same rearrangement suggester; a fixed-point failure does not abort the other four.
- Weighted cost `1*f + 2*f'`, with both weights editable; raw counts shown alongside; best-cost highlight restricted to converged runs.
- `sensitivitySweep`: shifts the whole starting geometry by an offset, caps at 21 positions, produces a binary converged/failed heatmap with the actual termination status in hover text.
- `repeatedRootPreset` + `repeatedRootAssessment`: `(x - 2)^2` on `[1, 3]`, reference root 2. Demonstrates bracket methods rejecting no-sign-change and Newton/secant converging with order below 2; the explanation is generated from the actual rows.

UI: five-method table (12 columns: method, initial, status, n, root, residual, true err, order, f evals, f' evals, cost, time), residual history, cost bars, true-error overlay (hidden without a reference root), sensitivity heatmap.

Verification at the standalone checkpoint: **80/80** Node and **21/21** browser checks.

### Phase 7 — Results, report, and export

- `src/ui/methodColumns.js` is the single column schema:
  - bisection/false position: `a`, `b`, `c`, `width`.
  - fixed point: `g(x)`.
  - Newton: `f'(x)`.
  - secant: `x_{n-1}`.
  - Missing values are `null`; table shows `N/A`; CSV writes an empty field.
- `src/ui/reportData.js` builds the report model without DOM or numerics: setup, stopping rows, final result, full ledger, performance counters, comparison section.
- Iteration CSV: required ledger columns + method-specific columns, then repeats setup and resolved tolerances on every row (`initial_conditions`, `precision`, four tolerances, `max_iterations`) so each row is self-contained.
- Comparison CSV: one row per method with shared function/reference root/tolerances, per-method initial conditions, status/reason, root, residual, true error, order, raw eval counts, weighted cost + weights, elapsed time, message.
- `buildCsv`/`buildComparisonCsv` are pure string builders; only the download helper touches `Blob`, `URL`, and the DOM. Values are raw numbers; missing is empty; commas/quotes/newlines are quoted.
- Report view shows the current run first and the latest cached comparison second; without a comparison it says so instead of inventing one.
- `Print report` activates the Export tab, waits for charts, calls `window.print()`. The print stylesheet hides everything except the report and removes scroll limits.
- A separate render pass is deferred while the tab is hidden to avoid zero-sized Plotly charts.

Verification: **96/96** Node, **25/25** main browser, **9/9** Phase 7 browser checks at this checkpoint.

### Phase 8 — Educational support

- Split short method metadata (`methods.js`) from long-form lessons (`learnContent.js`).
- `LEARN_SUBSECTIONS` is the contract: exactly nine subsections in specification order — mathematical foundation, iterative formula, geometric interpretation, assumptions, advantages, limitations, common failure cases, convergence order, applications.
- `LEARN_WARNINGS` holds the two required warnings as data:
  - a sign change across a discontinuity does **NOT** guarantee a root (with `1/x`);
  - failure to converge is not proof that no real root exists (with `x^2 + 1`).
- Applications are named problems: Colebrook friction factor, Kepler's equation, IRR in finance, chemical equilibrium, Van der Waals specific volume, compressibility factor.
- `renderLearn` builds the DOM once and only moves `aria-current` markers on later animation ticks.
- Mobile defect found and fixed: method cards are grid items and the `nowrap` formula sized the auto track to 481 px inside a 390 px viewport (615 px overflow). Fixed with `grid-template-columns: minmax(0, 1fr)` and `min-width: 0`; the formula scrolls inside its own box. The mobile test waits for Plotly's asynchronous `ResizeObserver` reflow before asserting.

Verification: **104/104** Node, **12/12** Phase 8 browser checks.

### Phase 9 — Required validation suite

- `tests/testcases.json` holds 44 cases; `tests/run-report.js` executes them through the public `runMethod` API.
- Expectation kinds:
  - `root`: converge within `absTol` of the supplied true root; optional `maxOrder`.
  - `fails`: must not converge; optional specific reason/code.
  - `safe`: may converge correctly or fail honestly, but must never converge to a wrong root.
- The runner rewrites only the block between `phase9-suite` markers in `docs/TEST_RESULTS.md`, preserving hand-written notes; it also prints every case and exits non-zero on failure.
- `npm test` remains fast: `run-report.js` is outside the `tests/**/*.test.js` glob.

Real findings from the first run (42/44):

1. **R15/R16 were expectation bugs, not code bugs.** On a double root, `|f| = |x-r|^2`, so a residual tolerance of `1e-10` stops when `|x-r| ~ 1e-5`, not `1e-10`. Fixed the expectation to `precision = 1e-12` with `absTol = 5e-6` (a comfortable margin over `sqrt(precision)`) and documented the `sqrt(tau)` bound. Measured true errors: `9.5367e-7` (Newton) and `8.6968e-7` (secant), empirical order `1.000` for both — linear, as repeated-root theory requires.
2. **D02 needed a larger iteration cap.** With 60 iterations, near-zero-derivative Newton had not converged; raised to 150. It now converges in 70 iterations to the correct root with `|err| = 7.8553e-10`.

Coverage: 24 required scenarios, 5 tolerance variations, 2 iteration-limit cases, 3 derivative cases, 5 invalid inputs (including `process.exit(1)`), and 5 interval/guess variations.

Verification: **44/44**, exit 0.

### Phase 10 — Documentation: README and user guide

Wrote `README.md` and `docs/USER_GUIDE.md` describing only behavior that exists.
Every claim was checked against source: tab arrow/Home/End handling, history restore,
`localStorage` theme persistence, `copyMainSetup` clearing (not copying) the
true-root field, and `src/parser/` as the home of parsing and discontinuity
classification.

README: overview, features, quick start (`npm install`, `npm start`, `PORT`),
real test counts, a 60-second example, structure, and document index.
USER_GUIDE: requirements, launch, interface tour, six walkthroughs (bisection,
Newton oscillation, fixed-point cobweb, comparison bench, export, Learn tab),
stopping/termination reference, troubleshooting, accessibility notes.

Note on numbering: `planning.md` lists optional features as Phase 10 and
documentation as Phase 11. The executed sequence delivered README/USER_GUIDE as
Phase 10 because that is what the earlier phase reports promised; this ambiguity
is documented in `docs/DESIGN.md` §10.1.

### Phase 11 — Project report and final acceptance

Wrote `docs/REPORT.md` using only measured numbers: abstract, introduction,
theory, design, implementation, three-layer testing strategy, experiments,
results, discussion, limitations, conclusion, references.

Final acceptance checklist (all 13 items from `planning.md`) was ticked after
re-verification: five hand-written algorithms; safe parsing with no eval; animated
overlays incl. cobweb; full playback/history controls; configurable tolerances
and the full termination set; residual-verified convergence; metrics; comparison
with weighted cost and sensitivity; CSV + PNG export; Learn tab; 44-case table;
all four docs; `npm test` passing and `npm start` serving HTTP 200.

### Post-acceptance polish 1 — conformance details

Three literal-spec gaps closed, raising unit tests 104 -> 106:

1. **Configurable cost weights.** `runComparison` accepts `weights: { f, fprime }`,
   resolved by `resolveCostWeights` (finite, non-negative, else default 1/2).
   Blank form fields become `NaN` and mean "use default", not zero. The Compare
   tab gained two inputs and the cost title echoes the active weights.
2. **True-error overlay.** A third comparison chart plots `|x - root|` vs.
   iteration on a log axis, and hides itself when no reference root is supplied.
3. **Stuck-endpoint note.** The first draft flagged every regula-falsi run because
   every such run ends one-sided. The shipped rule requires: the hold lasts at
   least 5 consecutive updates, the held side's `|f|` exceeds the moving side's
   residual by `1e3`, and the run already exceeds `2 * log2(width/precision)`
   iterations (twice the bisection budget). Probe over 19 combinations: 0 flags
   on 14 healthy runs, 3 flags among 5 deliberately slow candidates; the other 2
   were fast and correctly unflagged. The note rides on `result.message`,
   `metadata.stuck`, and `record.extra.stuck`.

### Post-acceptance polish 2 — table completeness and reproducible browser suite

1. **Comparison table gained initial conditions and time**, producing the final
   12-column table. Both fields already existed in the row objects and CSV; only
   the DOM table was missing them.
2. **Browser checks moved into the repository**: `tests/browser/harness.mjs`,
   `main.mjs`, `export-report.mjs`, `learn.mjs`, `run.mjs`, plus the
   `npm run test:browser` script. `playwright-core` is dev-only (no browser
   download); the launcher prefers installed Chrome and honors
   `PLAYWRIGHT_EXECUTABLE`.
3. **Documentation corrections**: "Copy setup" became "Copy main setup"; a
   mojibake character was fixed; the stuck-endpoint probe reports the true counts.

Final browser total: 26 + 9 + 12 = **47 checks**.

---

## 4. Core data contracts

### 4.1 Iteration record

```js
{
  n,                    // one-based step number
  x,                    // current approximation
  fx,                   // f(x), or g(x) - x for fixed point
  absStepErr,           // |x_n - x_{n-1}|, null on first record
  relStepErr,           // absStepErr / |x_n|, null when undefined
  pctErr,               // 100 * relStepErr, null when undefined
  extra,                // method-specific fields
  evals: { f, fprime }, // cumulative evaluation counts
  status                // 'iterating' or a terminal reason
}
```

Relative/percentage errors are `null` when `|x| < 1e-12` and on the first record.
`extra` always exists. Unavailable method fields use `null`.

Method-specific `extra`:

- bisection / false position: `{ a, b, c, width, errBound }` (plus `clamped`,
  `stuck` where relevant).
- Newton: `{ fprime, tangent: { x0, y0, slope } }`.
- Secant: `{ x0, x1, secantLine }`.
- Fixed point: `{ gx, cobweb: [...] }`.

### 4.2 Final result

```js
{
  ok, completed, method, terminationReason, converged, iterations,
  root, rootVerified, fx, trueRoot, trueError,
  convergenceOrder, convergenceOrderSamples, convergenceOrderNote,
  evals: { f, fprime }, elapsedMs, stopping, records,
  error, message, metadata
}
```

- `ok` means **converged**, not merely "the function returned".
- `root` is the last finite iterate even after failure; `rootVerified` is false
  unless a convergence reason was reached.
- `elapsedMs` is active computation time, excluding pauses between yields.

### 4.3 Termination reasons (exact set)

`converged-residual`, `converged-bracket`, `converged-step`, `max-iterations`,
`divergence`, `oscillation`, `stagnation`, `numerical-failure`, `invalid-input`.

Only the first three are success reasons.

### 4.4 Stopping defaults

| Setting | Default | Meaning |
|---|---:|---|
| `absTol` | `1e-8` | absolute step tolerance |
| `relTol` | `1e-8` | relative step tolerance, scaled by `max(1, |x|)` |
| `residualTol` | `1e-8` | required `|f(x)|` for a verified root |
| `bracketTol` | `= absTol` | bracket-width tolerance |
| `maxIterations` | `100` | hard cap |
| `precision` | `null` | shorthand filling omitted tolerances |
| `minStep` | `1e-15` | floor for recognizing an exact repeat |
| `stagnationWindow` | `3` | consecutive no-progress steps |
| `divergenceFactor` | `1e12` | magnitude growth limit relative to initial scale |

The UI exposes `1e-3` through `1e-12` precision plus individual overrides.

### 4.5 Evaluation counting

`evals.f` counts residual/iteration-function calls; `evals.fprime` counts
derivative calls. Numeric differentiation's internal evaluations are attributed
to `fprime`, not `f`, so weighted cost remains meaningful. The UI notes that a
numeric derivative internally costs two residual evaluations.

---

## 5. Algorithm reference

| Method | Iteration | Needs | Convergence |
|---|---|---|---|
| Bisection | `m = (a+b)/2`, keep the half with a sign change | bracket with sign change | linear, one bit per step |
| False position | `c = (a f(b) - b f(a)) / (f(b) - f(a))` | bracket with sign change, `f(a) != f(b)` | superlinear in practice, no universal guarantee |
| Fixed point | `x_{n+1} = g(x_n)` | rearrangement with `|g'(r)| < 1` | linear, rate `|g'(r)|` |
| Newton | `x_{n+1} = x_n - f(x_n)/f'(x_n)` | differentiable `f`, `f' != 0` | quadratic for simple roots, linear for repeated roots |
| Secant | divided difference replaces `f'` | two distinct starts | superlinear, order `~1.618` |

Notable measured behavior:

- `x^3 - x - 2`, precision `1e-8`: bisection 28 it (order ~1.16), false position
  17 it (~1.00), Newton 6 it (~1.96), secant 6 it (~1.63).
- `x^2 - 2`, Newton from 1: 4 iterations, order ~2.000, true error `1.6e-12`;
  bisection 27 iterations.
- Fixed point `g = cos(x)`: 45 iterations to the Dottie number, order ~1.000.
- False position `x^5 - x - 1` at `1e-10`: 87 iterations (vs. bisection budget 34),
  with a clear stuck-endpoint message — the classic one-sided creep is reported,
  not hidden.
- Repeated root `(x - 2)^2`: Newton and secant order `1.000`; a residual tolerance
  `tau` bounds the root error only by `sqrt(tau)`.

---

## 6. Parser, validation, and safety details

### 6.1 What is rejected

`process.exit()`, `globalThis.process.exit()`, `import("fs")`, `eval("1+1")`,
`x = 2`, `f(x) = x`, `x < 2`, `x!`, `[1,2]`, `{a:1}`, `2 cm`, and `x(2)` all fail
safely. Strings, booleans, and complex literals are rejected as `unsafe-constant`
because the application works in real scalar arithmetic.

### 6.2 Function analysis severities

- `error` — block the run: syntax, unsafe input, bad range, no real values
  anywhere, no finite values anywhere.
- `warning` — proceed but show: partial domain gaps, non-finite regions, likely
  discontinuities, extreme ranges.
- `info` — explanatory: identically zero, many sign changes.

`1/0` is syntactically valid but semantically invalid (`non-finite-everywhere`).
A sign change across a gap is not a root (`1/x`). Sampling is finite, so very
narrow roots or missed poles remain possible; this is documented in UI and docs.

### 6.3 Known parser limitations

- mathjs uses the principal complex branch for fractional powers, so `x^(1/3)` is
  not real for `x < 0`; use `cbrt(x)`. Documented, not silently rewritten.
- Discontinuity detection is a sampling heuristic.
- The numeric derivative step grows with `|x|` and is unsuitable at cusps.
- Length/depth caps reduce, but cannot eliminate, pathological evaluation cost.

---

## 7. UI and UX details

### 7.1 Layout and identity

- Instrument-lab / precision-plotting-bench aesthetic: cool paper background, ink
  and blueprint blue, signal orange for the active iteration, condensed display
  type, monospaced data.
- Signature element: a vertical convergence gauge mapping the residual
  logarithmically from its first finite value to the tolerance.
- Two columns on wide screens, one below 1080 px; responsive down to phone widths.
- Light and dark themes via CSS variables selected by `data-theme`; stored in
  `localStorage`; applied before CSS loads to avoid a flash.
- Accessibility: real `<fieldset>` and radio group, whole-card labels, visible
  focus, keyboard-friendly tabs (arrows/Home/End), skip link, `prefers-reduced-motion`
  handling.
- Offline: no remote fonts, images, or scripts; vendored mathjs and Plotly.

### 7.2 Playback semantics

- **Start** after completion creates a fresh generator.
- **Pause** cancels the pending timer and keeps the generator.
- **Resume** continues from the same generator.
- **Step** advances exactly one iteration; from idle it launches a paused run and
  advances once.
- **Stop** keeps already-shown records, discards the generator, records a partial
  run in history.
- **Reset** clears the run and plots without changing setup.
- **Speed** applies on the next tick and never invalidates a run.
- Changing method, parameter, range, or tolerance discards the active run so an
  old plot cannot be paired with a new setup.

### 7.3 Plot overlays

- Bisection: shaded interval and midpoint line, shrinking each step.
- False position: chord and its x-intercept, bracket update.
- Newton: tangent at the point used for the step.
- Secant: secant line through the last two points.
- Fixed point: `y = g(x)`, `y = x`, and the cobweb staircase.

### 7.4 Honest states

- Parse chip is a heuristic; the core's residual verification remains the
  authority.
- `N/A` in tables/CSV and `—` in readouts for unavailable values, never zero.
- A stopped run is labelled `stopped`, not `converged`.
- Terminal non-convergence reasons get their own labels/tones.

---

## 8. Comparison bench

- Same function, same stopping, same optional reference root for all five methods.
- Method-appropriate starting data is reported explicitly.
- Weighted cost `1*f + 2*f'` (editable) so iteration counts alone do not decide.
- Residual and true-error overlays; cost bars; sensitivity heatmap.
- `(x - 2)^2` preset demonstrates:
  - bracket methods reject the bracket (`no-sign-change`);
  - Newton/secant still converge but with order below 2;
  - true error can be much larger than a tiny residual implies.
- Fairness caveat stated: a shifted bracket can lose its sign change, so the sweep
  hover reports the actual termination status rather than implying method quality.
- Sweep capped at 21 positions; binary converged/failed outcome.

Measured example (`x^2 - 2`, `[1,2]`, precision `1e-8`, reference `sqrt(2)`):

| Method | Reason | Iterations | Evaluations | Weighted cost |
|---|---|---:|---|---:|
| Bisection | `converged-residual` | 27 | 31 f | 31.0 |
| False position | `converged-step` | 11 | 15 f | 15.0 |
| Fixed point | `converged-residual` | 3 | 6 f | 6.0 |
| Newton | `converged-residual` | 3 | 6 f + 3 f' | 12.0 |
| Secant | `converged-step` | 5 | 9 f | 9.0 |

With `f = 2, f' = 5`, evaluation counts stayed identical and Newton's cost moved
from 12 to 27 (`6*2 + 3*5`), proving the weights are user data, not a constant.

---

## 9. Report and export

- Method columns are defined once in `methodColumns.js` and shared by the live
  table, the report, and the CSV.
- Iteration CSV repeats setup and resolved tolerances on every row; a single row
  is self-contained.
- Comparison CSV carries shared setup, weights, per-method initial conditions,
  metrics, and messages.
- CSV values are raw numbers; unavailable values are empty fields, not `N/A`
  strings and not zero.
- Report model is pure and testable; report renderer only turns it into DOM and
  gives Plotly the comparison series.
- If the report is built while the Export tab is hidden, rendering is deferred to
  avoid zero-sized charts.
- Print uses the browser dialog -> Save as PDF; the app does not fabricate a PDF.
- Without a reference root, true error and order remain `N/A` and the panel says
  why.

---

## 10. Learn tab

- One section per method, in catalogue order.
- Nine required subsections per method, in specification order.
- Required warnings live as structured data and are rendered once beneath the
  sections.
- Named applications:
  - Colebrook friction factor — false position, Newton.
  - Kepler's equation — fixed point, Newton.
  - IRR in finance — bisection, secant.
  - Chemical equilibrium — bisection, secant.
  - Van der Waals specific volume, compressibility factor.
- Content composes labels from the shared catalogue, so a renamed method cannot
  desynchronize the two.
- DOM is built once; animation ticks only move `aria-current`.
- Mobile fix: `minmax(0, 1fr)` + `min-width: 0` so wide formulas do not overflow.

---

## 11. Testing — what exists and what it proved

### 11.1 Unit suite (`npm test`, 106 tests)

Command: `node --test "tests/**/*.test.js"`

| File | Tests | Coverage |
|---|---:|---|
| `parser.test.js` | 34 | Unicode normalization; polynomial/rational/exp/log/trig/combined compile; `ln` alias; implicit multiplication; real/complex/Inf/NaN evaluation; empty/malformed/overlong/deep/malicious inputs; range/stopping/method validation; analysis of cubics, both `sqrt(2)` roots, partial domains, `1/x` pole, `tan` pole, overflow, exact/repeated roots, identically zero; precompiled analysis; symbolic/numeric/user derivatives; fixed-point suggestions. |
| `core.test.js` | 31 | All five methods; bracket shrink; endpoint root; no-sign-change rejection; false-position clamping and stuck note; fixed-point convergence, 2-cycle, divergence; Newton symbolic/user derivative, zero derivative, required `0 <-> 1` cycle, repeated-root linear order; secant convergence/identical points; max-iterations; `tan` bracket trap; `1/x` traps; direct plain-function calls; generator stepping; null step metrics; invalid stopping; empirical order. |
| `compare.test.js` | 9 | Shared tolerance across five methods; automatic `g`; weighted cost; configurable/blank weights; sweep translation/rejection; repeated-root preset; invalid function; per-method failure isolation. |
| `analysisData.test.js` | 5 | Linear series keep zeros/skip nulls; log series omit and count non-positive; open methods have no width series; width fallback to endpoints; empty-run note. |
| `reportExport.test.js` | 11 | Column mapping; method-specific CSV columns; `g_x_minus_x` label; empty CSV fields; comparison CSV and failure header; initial-condition wording; `N/A` stopping rows; full/empty report models; export summary. |
| `learnContent.test.js` | 8 | Nine-subsection contract/order; complete lesson per method; 1–2 applications; named domains; both required warnings with exact claims; unknown-method fallback; label composition; distinct advantages/failures. |
| `server.test.js` | 1 parent + 7 subtests | `/` serves app; JS MIME; vendor assets; 404; encoded traversal 403; 405 with `Allow`; HEAD without body. |

Current output:

```text
ℹ tests 106
ℹ suites 0
ℹ pass 106
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9022.6004
```

### 11.2 Specification validation (`npm run report`, 44/44)

Run through the public `runMethod` API, not a test-only harness. Full rows are in
`docs/TEST_RESULTS.md`; the compact result is:

**Required scenarios (24/24):**

| ID | Case | Actual |
|---|---|---|
| R01 | bisection `x^3-x-2` [1,2] | `converged-bracket`, 28 it, err 1.29e-9, order 1.158 |
| R02 | false position same | `converged-step`, 17 it, err 4.92e-10, order 1.000 |
| R03 | Newton `x0=1` | `converged-step`, 6 it, err 0, order 1.957 |
| R04 | secant 1,2 | `converged-residual`, 6 it, err 1.18e-9, order 1.627 |
| R05 | bisection `x^2-2` [1,2] | `converged-residual`, 27 it, err 1.85e-9, order 1.209 |
| R06 | bisection `x^2-2` [-2,-1] | `converged-residual`, 27 it, err 1.85e-9, order 1.209 |
| R07 | Newton `x0=1` | `converged-residual`, 4 it, err 1.59e-12, order 2.000 |
| R08 | fixed point `g=cos(x)` | `converged-residual`, 45 it, err 5.09e-9, order 1.000 |
| R09 | bisection `cos(x)-x` [0,1] | `converged-residual`, 24 it, err 4.63e-9, order 1.337 |
| R10 | secant `exp(-x)-x` 0,1 | `converged-residual`, 5 it, err 3.19e-9, order 1.590 |
| R11 | bisection `exp(-x)-x` [0,1] | `converged-residual`, 25 it, err 2.37e-9, order 1.062 |
| R12 | bisection `ln(x)+x-2` [1,3] | `converged-residual`, 22 it, err 3.54e-9, order 1.346 |
| R13 | Newton `x0=2` | `converged-residual`, 3 it, err 3.69e-10, order 1.955 |
| R14 | bisection `(x-2)^2` [1,3] | `invalid-input` `no-sign-change`, 0 it |
| R15 | Newton repeated root | `converged-residual`, 20 it, err 9.5367e-7, order 1.000 |
| R16 | secant repeated root | `converged-residual`, 29 it, err 8.6968e-7, order 1.000 |
| R17 | Newton cubic roots `x0=0.5` | root 1, 5 it, err 1.51e-11, order 1.978 |
| R18 | Newton `x0=1.8` | root 2, 3 it, err 1.33e-15, order 3.131 |
| R19 | Newton `x0=4` | root 3, 6 it, err 2.29e-12, order 1.983 |
| R20 | bisection `x^2+1` [-1,1] | `invalid-input` `no-sign-change` |
| R21 | Newton `x^2+1` `x0=1` | `numerical-failure` `zero-derivative`, 2 it |
| R22 | bisection `1/x` [-1,1] | `numerical-failure` `non-finite-residual`, 1 it |
| R23 | Newton `1/x` `x0=1` | `divergence`, 40 it, x ~ 1.1e12 |
| R24 | Newton `x^3-2x+2` `x0=0` | `oscillation`, 2 it |

**Tolerance variations (5/5):** T01 `1e-3` -> 7 it, err 1.51e-4; T02 `1e-6` ->
21 it, err 9.50e-8 (`converged-bracket`); T03 `1e-9` -> 29 it, err 1.12e-11;
T04 `1e-12` -> 38 it, err 2.39e-13; T05 Newton `1e-10` -> 4 it, err 0,
order 2.000.

**Iteration limits (2/2):** L01 bisection cap 3 -> `max-iterations`, 3 it,
x = 1.375; L02 secant cap 2 -> `max-iterations`, 2 it.

**Derivative behavior (3/3):** D01 Newton `x^3-1`, `x0=0` -> `zero-derivative`,
1 it; D02 `x0=1e-6` -> converges in 70 it, err 7.8553e-10, order 1.812 (the
`safe` expectation); D03 fixed point `g=x^3+1` -> `divergence`, 5 it,
x ~ 5.89e25.

**Invalid inputs (5/5):** I01 `x^2-` -> syntax-error; I02 empty -> empty-expression;
I03 `process.exit(1)` -> unsafe-function (no code execution); I04 `x^2+4`
[-1,2] -> no-sign-change; I05 secant identical points -> identical-points.

**Intervals/guesses (5/5):** G01/G02 bisection [0,2]/[-2,0] -> +/-sqrt(2),
28 it; G03/G04 Newton +/-0.5 -> +/-sqrt(2), 6 it; G05 secant 2,3 -> sqrt(2),
6 it.

Current output ends with:

```text
44/44 passed
report written to docs\TEST_RESULTS.md
```

### 11.3 Browser end-to-end (`npm run test:browser`, 47/47)

The harness starts its own server on a free port and drives installed Chrome with
`playwright-core`. Current output:

**Main suite — 26/26:**

```text
ok  five methods are rendered
ok  the initial function parses and the plot draws
ok  step advances one iteration at a time
ok  start, pause, resume, and step work
ok  bisection runs to a converged result
ok  analysis plots draw approximation, error, residual, and width
ok  log toggle uses log axes and explains the scale
ok  live metrics show errors, evaluation counts, time, and reason
ok  specific tolerance inputs feed stopping settings
ok  CSV export downloads a full ledger
ok  PNG export downloads an image
ok  reset clears the run
ok  Newton reproduces the 0 <-> 1 oscillation
ok  fixed point auto-suggests g and converges
ok  comparison bench runs all five methods
ok  comparison sensitivity sweep draws a convergence heatmap
ok  comparison table carries initial conditions and time columns
ok  repeated-root preset explains the bracket and order limits
ok  comparison reports a parse error without breaking the panel
ok  a completed run lands in history and can be restored
ok  theme toggle switches light and dark
ok  comparison charts redraw when the theme changes
ok  Learn and Compare tabs activate with keyboard-friendly state
ok  stop ends a running run and keeps its ledger
ok  mobile layout does not overflow horizontally
ok  no uncaught page errors or console errors
ALL BROWSER CHECKS PASSED
```

**Export/report suite — 9/9:**

```text
ok  export starts locked and the old "next" chip is gone
ok  each method exposes its own iteration-table columns
ok  bisection reports its bracket data in the CSV
ok  report view shows setup, tolerance, final result, history, and chart
ok  comparison summary CSV downloads one row per method
ok  report includes the comparison table and both comparative charts
ok  print media shows only the report
ok  print button returns to the report and calls window.print
ok  no uncaught page errors or app console errors
ALL PHASE 7 BROWSER CHECKS PASSED
```

**Learn suite — 12/12:**

```text
ok  the Learn tab shows one section per method
ok  every method section carries all nine subsections in order
ok  each subsection has real content, not placeholders
ok  method-specific failures and advantages differ from each other
ok  applications name real science and engineering problems
ok  both required warnings are rendered with their key claims
ok  the active method is marked in the section and the jump nav
ok  the jump nav scrolls to the chosen method section
ok  changing the method on the bench moves the Learn highlight
ok  the tab renders only once and stays cheap across ticks
ok  the mobile layout keeps the Learn tab readable without overflow
ok  no uncaught page errors or console errors
ALL PHASE 8 BROWSER CHECKS PASSED
```

Final line: `Browser suites: 3/3 passed`.

The suite ignores three certificate errors caused by an ad-blocking Chrome
extension (`filtering.adblock360.com`); they are not made by the page, which issues
only same-origin requests. No application page/console errors are reported.

### 11.4 Testing layers

1. **Unit** — fast, browser-free, no network; 106 cases.
2. **Specification validation** — 44 cases through the public API; rewrites the
   marked table and acts as a gate (exit non-zero on failure).
3. **Browser end-to-end** — 47 checks on the real DOM, downloads, print media,
   responsive layout, and console cleanliness.

---

## 12. Real defects and findings fixed during the work

1. **Double-root expectation bug (R15/R16).** Residual stopping at `1e-10` can only
   bound the root error by `sqrt(1e-10) = 1e-5`. The original `1e-6` expectation
   was mathematically impossible. Fixed the case to `1e-12` precision plus
   `absTol = 5e-6`, and documented the `sqrt(tau)` bound. This was an expectation
   bug, not an algorithm bug; the measured order stayed 1.000.
2. **Near-zero derivative iteration cap (D02).** 60 iterations was too few; raised
   to 150. Now converges in 70 iterations with `|err| = 7.9e-10`.
3. **Mobile overflow (Phase 8).** Grid auto track sized to a `nowrap` formula:
   481 px content inside a 390 px viewport, 615 px page overflow. Fixed with
   `minmax(0, 1fr)` and `min-width: 0`. The test waits for Plotly's
   `ResizeObserver` to settle, because the intermediate measurement is transient.
4. **Newton tangent drawn at the wrong point.** Fixed by reconstructing the start
   point as `(x_{n+1} - delta, f(x_n))`.
5. **Stuck-endpoint detector false positives.** First draft fired on every
   regula-falsi run. Rewritten as a rate claim with an iteration-budget guard;
   probe: 0/14 healthy flagged, 3/5 deliberately slow flagged.
6. **Blank cost weights.** `Number('')`-style blank input produced `NaN`; treated
   as "use default" rather than zero, which would have made every run free.
7. **True-error overlay without a reference root.** Now hidden entirely instead of
   zero-filled.
8. **Comparison table omitted initial conditions/time.** Added, producing the
   final 12 columns; a browser check asserts the headers and per-method text.
9. **`ln` was parsed but not evaluated by mathjs.** Rewritten to `log` in the AST,
   with no text substitution.
10. **Complex domain results could crash or mislead.** Converted to `NaN` with
    `complex-result`; real infinities remain non-finite and are reported as such.
11. **CSV nulls could look like zeros.** Unavailable values are empty fields in
    CSV and `N/A` in the UI.
12. **`eval("1+1")` as an expression.** Rejected as `unsafe-function`; the only
    `eval` occurrence in the tree is the test asserting that rejection.

---

## 13. Decisions worth remembering

- **Generators, not callbacks or frame loops** — one record per step is the
  animation clock, the table row, the CSV row, and the test fixture.
- **`ok` means converged** — a returned generator is not success.
- **Residual verification before convergence** — a tiny step or bracket alone is
  not evidence of a root.
- **Real functions only** — complex roots are reported, not pursued.
- **`null` for unknown values** — never zero, never fabricated.
- **Weighted cost, not wall-clock**, ranks methods; timing is informational.
- **One column schema** for table/report/CSV.
- **Data-driven validation suite** — adding a case is a JSON edit.
- **Vendored dependencies, no build step** — the deliverable runs offline from a
  static server.
- **Deferred optional features** — Brent's method, modified Newton, automatic root
  isolation, and Newton fractals were explicitly optional and left out to keep the
  required scope fully verified.

---

## 14. Known limitations

- Real functions only; complex roots are not pursued.
- Discontinuity detection is a finite-grid heuristic.
- Empirical order is noisy near machine precision and needs a reference root; it
  is reported with sample counts and a note.
- Comparison timing is single-machine; weighted cost is the ranking metric.
- Run history is in memory only; reload clears it.
- The report shows the current run and latest comparison, not every history entry.
- The sensitivity sweep is binary and capped at 21 positions.
- Printing goes through the browser dialog; no PDF is generated directly.
- The browser harness is a separate `npm run test:browser` command; `npm test`
  remains browser-free and dependency-light.

---

## 15. How to run

Requirements: Node.js 18+ (verified on v24.11.0), npm. No build step.

```bash
npm install            # mathjs + dev-only playwright-core
npm start              # serves http://127.0.0.1:4746
PORT=8080 npm start    # alternate port
npm test               # 106 unit tests
npm run report         # 44-case validation suite, rewrites docs/TEST_RESULTS.md
npm run test:browser   # 47 end-to-end checks (needs installed Chrome)
```

Default problem: `f(x) = x^2 - 2`, bisection on `[1, 2]`.

Quick tour:

1. Press **Start** — watch the bracket halve toward `sqrt(2)` and the metrics fill.
2. Switch to **Newton**, **Reset**, **Start** — see quadratic convergence.
3. Open **Compare**, **Copy main setup**, **Run comparison** — compare all five.
4. Open **Export** — iteration CSV, comparison CSV, plot PNG, print report.
5. Open **Learn** — nine subsections per method and the two required warnings.

---

## 16. Final acceptance checklist

- [x] Five algorithms implemented by hand, no library substitutes.
- [x] Safe parsing, no `eval`/`new Function`, with syntax/domain/discontinuity/
      overflow reporting.
- [x] Animated visualisation for each method with correct overlays, including the
      fixed-point cobweb.
- [x] Start/pause/resume/stop/reset/step/speed/zoom/pan and run history.
- [x] Configurable tolerances and max iterations; full termination-reason set.
- [x] Residual verified before declaring convergence.
- [x] Metrics: errors, residual, eval counts, active time, true error, order.
- [x] Comparison mode with weighted cost and sensitivity analysis.
- [x] CSV + PNG export and print-friendly report.
- [x] Educational tab with the required warnings and applications.
- [x] All ten required test families run with a `TEST_RESULTS.md` table
      (44/44 cases).
- [x] Docs: README, USER_GUIDE, DESIGN, REPORT.
- [x] `npm test` passes and `npm start` serves the app (HTTP 200).

Deferred by plan, not by omission: Brent's method, modified Newton for repeated
roots, automatic root isolation, and the Newton fractal view.

---

## 17. Session log for this document

At the user's request, I reconstructed this complete work log from the repository
and re-verified the current tree rather than copying old claims:

1. Read `planning.md`, `README.md`, `package.json`, `docs/DESIGN.md`,
   `docs/REPORT.md`, and `docs/TEST_RESULTS.md`.
2. Inventoried every source, test, doc, and vendor file (paths and sizes).
3. Inspected the public exports and core contracts (`createRun`, `runMethod`,
   record/result schemas, stopping defaults, validation layers).
4. Ran `npm test`: **106/106 passing**, 0 failures, 9022.6 ms.
5. Ran `npm run report`: **44/44 passing**, exit 0, table rewritten in place.
6. Ran `npm run test:browser`: **3/3 suites**, **47/47 checks passing**
   (26 main + 9 export/report + 12 learn); only the known ad-blocker extension
   certificate errors were ignored.
7. Confirmed environment: Node.js v24.11.0, npm 11.6.1.
8. Wrote this document with the verified state, phase history, decisions,
   defects, test evidence, and limitations.

**Bottom line:** the project is complete and green — 106/106 unit tests, 44/44
specification cases, and 47/47 browser checks — with every required feature
implemented, documented, and verified.
