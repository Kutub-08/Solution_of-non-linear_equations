# Design Decisions

This is a living design document. It records every non-obvious decision so the
implementation can be audited. Sections are added as the project phases are
completed.

Project: **Interactive Root-Finding Algorithms Visualizer** (CSE 4746, Project 01).

---

## 0. Overall architecture (fixed from the start)

- **Browser app, no build step.** Plain HTML, CSS, and native ES modules. It must
  run from any static server and from `npm start`.
- **Core/UI separation.** Files under `src/core` and `src/parser` contain no DOM
  access and run under Node.js. Plotting and controls live under `src/ui`.
- **Generators for algorithms.** Every method yields one iteration record per
  step. Animation, pause/resume, manual stepping, and batch runs all consume the
  same generator; the UI cannot change numerical behavior.
- **Libraries are not used as algorithm substitutes.** mathjs is used only for
  expression parsing, symbolic differentiation, and safe evaluation. Plotly is
  used only for plotting. All five required root-finding algorithms are written
  by hand.

---

## 1. Phase 1 — Expression parsing and validation

### 1.1 Why mathjs, and why an isolated instance

User expressions must never pass through `eval` or `new Function`. mathjs
provides a real parser and evaluator with no unrestricted JavaScript execution.
The application calls `create(all, { ... })` once and uses that isolated
instance, so the global mathjs configuration is never mutated.

Pinned version: **mathjs 15.3.0** (also recorded in `package.json`).

### 1.2 Allowlist, not blocklist

After parsing, the AST is checked recursively. Only these constructs are
accepted:

| Kind | Allowed |
|---|---|
| Nodes | `ConstantNode`, `SymbolNode`, `OperatorNode`, `ParenthesisNode`, `FunctionNode` |
| Operators | binary `+ - * / ^ %`, unary `+ -` |
| Symbols | the independent variable `x`; constants `pi`, `e`, `tau`, `phi` |
| Constants | numeric literals only |
| Functions | `sin cos tan sec csc cot asin acos atan atan2 sinh cosh tanh asinh acosh atanh exp log ln log10 log2 sqrt cbrt nthRoot pow hypot abs sign min max floor ceil round fix mod gamma erf` |

Everything else is rejected before compilation: assignments, function
definitions, property/accessor calls, arrays, objects, units, ranges, blocks,
relational operators, factorial, and unknown functions or symbols.

This is why `process.exit()`, `globalThis.process.exit()`, `import("fs")`,
`eval("1+1")`, `x = 2`, `f(x) = x`, `x < 2`, `x!`, `[1,2]`, `{a:1}`, `2 cm`,
and `x(2)` all fail safely.

Strings, booleans, and complex literals are rejected as `unsafe-constant`
because the whole application works in real arithmetic on scalar numbers.

### 1.3 Real-valued evaluation

The application analyzes real functions only. This is the mathematically safest
interpretation for real root-finding.

- `sqrt(-1)` and `log(-1)` produce mathjs `Complex` values; they are reported as
  `real: false` and converted to `NaN` for the numerical core.
- A real but infinite result such as `1/0` or `exp(1000)` is kept as
  `Infinity`, reported as `finite: false`, and treated as a numerical failure by
  algorithms.
- `predictable: true` was deliberately **not** enabled. It would turn complex
  domain errors into plain `NaN` and lose the distinction between "not real" and
  "not finite", which the validator reports separately.

### 1.4 `ln` alias

mathjs parses `ln(x)` but does not evaluate it (its natural log is `log`). To
keep standard mathematical notation working, the AST rewrites `ln(...)` to
`log(...)`. No text substitution or evaluation is involved.

### 1.5 Conservative input limits

- Maximum expression length: 2000 characters.
- Maximum AST depth: 200.
- Unicode normalization is limited to `−`→`-`, `×`→`*`, `÷`→`/`, `π`→`pi`.
  Nothing else is silently rewritten.

Syntax errors come from mathjs and include a position when available. Error
codes are stable and machine-readable: `empty-expression`, `syntax-error`,
`expression-too-long`, `expression-too-deep`, `unsafe-symbol`,
`unsafe-operator`, `unsafe-function`, `unsafe-assignment`, `unsafe-syntax`,
`unsafe-constant`, `compile-error`.

### 1.6 Function analysis

`analyzeFunction` samples the function uniformly (default **1001** points) over
the requested range. It reports structured issues with severities:

- `error` — the run should be blocked (syntax, unsafe input, bad range, no real
  values anywhere, no finite values anywhere);
- `warning` — the run may proceed but the user must see it (partial domain gaps,
  non-finite regions, likely discontinuities, extreme ranges);
- `info` — explanatory information (identically zero, many sign changes).

Specific decisions:

1. **`1/0` is syntactically valid but semantically invalid.** It is reported as
   `non-finite-everywhere`, not as a syntax error.
2. **Partial domain gaps are warnings, not errors.** For example
   `ln(x) + x - 2` on `[-1, 3]` still has a usable positive branch. The report
   states how many samples failed and where.
3. **NaN and infinity are reported separately.** Regions record counts of NaN
   and Infinity, and the message distinguishes undefined points from poles or
   overflow.
4. **A sign change across a gap is not a root.** If non-real or non-finite
   samples lie between two finite samples of opposite sign, the interval is
   reported as a discontinuity (`1/x` is the canonical case).
5. **Sign-change classification.** For adjacent finite samples of opposite sign,
   the interval is bisected up to 80 times to a width of
   `max(1e-15, 1e-9 × rangeWidth)`. The interval is classified as a
   discontinuity if:
   - a midpoint is non-real or non-finite, or
   - `|f|` exceeds `1e4 × median(|f|)` (pole / vertical asymptote), or
   - `|f|` never falls below 25% of its initial minimum (jump discontinuity).
     Otherwise it is a **root candidate**. A candidate is not a proof of a root.
6. **Finite sampling can miss features.** Very narrow roots, several roots
   inside one grid interval, or a pole that never produces a finite sign change
   can be missed. This limitation is stated in the UI and report.
7. **Exact sampled zeros** are recorded as `exact-root`. An identically zero
   function is reported once as `identically-zero` instead of producing hundreds
   of "roots".
8. **Report caps.** At most 100 sign-change records and 5 individual
   discontinuity warnings are emitted; the report says when it truncated.
9. **Range validation.** Bounds must be finite with `xmin < xmax`. A width of
   zero, a reversed range, or a non-representable width is an error; an extremely
   narrow but valid width is a warning.

### 1.7 Derivative modes

| Mode | Implementation |
|---|---|
| `symbolic` | `math.derivative`, optional `math.simplify`, then the same AST allowlist is applied to the result |
| `numeric` | Central difference `h = ε^(1/3) · max(1, |x|)` (≈ `6.06e-6·max(1,|x|)`), optimal for central differences; one-sided `ε^(1/2)` fallback if the symmetric stencil leaves the domain |
| `user` | User text compiled through the same safe parser |

If no finite estimate is possible, the numeric derivative returns `NaN` rather
than a misleading finite value. Evaluation counters for `f` and `f'` are added
by the core layer (Phase 2), not by the parser.

### 1.8 Fixed-point rearrangement helper

For `f(x) = 0`, the helper suggests `g(x) = x + w·f(x)` for
`w ∈ {1, −1, 0.5, −0.5, 2, −2}`. Each suggestion is ranked by the numerically
estimated `|g'(x0)|`, and `|g'| < 1` is marked "locally stable".

This is deliberately a **heuristic**: `|g'(x0)| < 1` guarantees local
convergence only near `x0`, not on the whole interval, and the suggested list is
not exhaustive. The UI labels it accordingly.

### 1.9 Stopping-input validation

Phase 1 validates the *shape* of stopping settings (positive finite tolerances,
integer iteration limits) but does not define the defaults or the convergence
logic. Those belong to Phase 2. Method input validation is also structural only;
endpoint evaluation (`f(a)`, `f(b)`, sign-change checks) is an algorithm
pre-check in Phase 2.

Canonical method ids: `bisection`, `false-position`, `fixed-point`, `newton`,
`secant`. Common aliases (`falsePosition`, `Regula Falsi`, `fixed_point`,
`Newton-Raphson`) are normalized, but the core and records always use the
canonical ids.

### 1.10 Known limitations from Phase 1

- mathjs evaluates fractional powers of negative numbers on the principal
  complex branch, so `x^(1/3)` is not real for `x < 0`; use `cbrt(x)` for the
  real cube root. This is documented rather than silently rewritten.
- Discontinuity detection is a sampling heuristic, not symbolic analysis.
- The numeric derivative is unsuitable for extremely large `|x|` (the step grows
  with `|x|`) and at cusps where no finite derivative exists.
- Function evaluation may still be expensive for pathological expressions; the
  length/depth limits reduce but do not eliminate that risk.

### 1.11 Phase 1 verification

`npm test` runs 34 `node:test` cases covering valid/invalid/malicious
expressions, domain and overflow reporting, discontinuity detection, all three
derivative modes, range/stopping/method validation, and fixed-point
suggestions. The suite passes with 34/34 tests. Formal cross-method results for
the ten required functions are produced in Phase 9 and written to
`docs/TEST_RESULTS.md`.

---

## 2. Phase 2 — Core algorithms

### 2.1 Generator contract

Every method is a generator function. It yields exactly one iteration record per
step and **returns** a final result object. `runToEnd(generator)` drains the
generator and returns that final result. The final result's `records` array is
authoritative and includes records already consumed interactively, so the same
run can be animated and exported without re-running it.

The core imports nothing from the DOM and runs unchanged under Node.js.

### 2.2 Record schema

```js
{
  n,                    // one-based step number
  x,                    // current approximation
  fx,                   // residual at x (f(x) or g(x) - x)
  absStepErr,           // |x_n - x_{n-1}|, null on the first record
  relStepErr,           // absStepErr / |x_n|, null when undefined
  pctErr,               // 100 * relStepErr, null when undefined
  extra,                // method-specific fields (bracket, derivative, ...)
  evals: { f, fprime }, // cumulative evaluation counts
  status                // 'iterating' or an exact termination reason
}
```

Relative and percentage step errors are `null` when `|x| < 1e-12` (a division
by a near-zero approximation would be meaningless) and on the first record.
`extra` always exists, so consumers can rely on the field. Method-specific
fields use `null` when a value (for example a denominator or derivative) is
unavailable.

### 2.3 Final-result schema

```js
{
  ok,                  // true only when the run converged
  completed,           // the generator returned a result
  method,              // canonical method id
  terminationReason,   // one of TERMINATION_REASONS
  converged,           // alias of isConvergedReason(reason)
  iterations,          // records.length
  root,                // last finite iterate, or null
  rootVerified,        // true only for a converged result
  fx,                  // residual at root, or null
  trueRoot,            // supplied reference root, or null
  trueError,           // |root - trueRoot|, or null
  convergenceOrder,    // empirical estimate, or null
  convergenceOrderSamples,
  convergenceOrderNote,
  evals: { f, fprime },
  elapsedMs,           // active computation time, excludes pauses between yields
  stopping,            // resolved stopping settings
  records,
  error,               // { code, message } for failures, else null
  message,             // human-readable termination message
  metadata             // method-specific detail
}
```

`root` is the last finite iterate even when the run failed, but
`rootVerified` is false unless a convergence reason was reached. The UI must
label an unverified root as the last iterate, not as a root. `iterations` counts
records, including a record produced by an initial-guess check (for example an
endpoint root or an exact initial root), so it can be 1 for a zero-iteration
run.

`ok` deliberately means "converged", not "the function returned". A run that
stopped for divergence, oscillation, stagnation, numerical failure, invalid
input, or the iteration limit has `ok: false` and a populated `error` when a
machine-readable code is useful.

### 2.4 Stopping settings

Defaults, also used when a field is omitted:

| Setting | Default | Meaning |
|---|---|---|
| `absTol` | `1e-8` | absolute step tolerance |
| `relTol` | `1e-8` | relative step tolerance, scaled by `max(1, |x|)` |
| `residualTol` | `1e-8` | required `|f(x)|` for a verified root |
| `bracketTol` | `absTol` | bracket width tolerance for bracketing methods |
| `maxIterations` | `100` | hard iteration cap |
| `precision` | `null` | shorthand: fills any of `absTol`, `relTol`, `residualTol` that are omitted |
| `minStep` | `1e-15` | floor for recognizing an exactly repeated iterate |
| `stagnationWindow` | `3` | consecutive no-progress steps before `stagnation` |
| `divergenceFactor` | `1e12` | stop when `|x| > factor * max(1, initial scale)` |

`precision` is a convenience field only. An explicit tolerance always wins over
`precision`. Invalid values produce `invalid-input` before the first iteration.

### 2.5 Termination reasons and order

The exact set is `converged-residual`, `converged-bracket`, `converged-step`,
`max-iterations`, `divergence`, `oscillation`, `stagnation`,
`numerical-failure`, and `invalid-input`. The first three are the only successful
reasons (`CONVERGED_REASONS`).

`assessTermination` evaluates criteria in this order:

1. non-finite iterate or residual → `numerical-failure`
2. bracket narrow **and** residual verified → `converged-bracket`
3. step small **and** residual verified → `converged-step`
4. residual verified → `converged-residual`
5. exact cycle → `oscillation` (or `stagnation` for a one-point repeat)
6. repeated lack of progress → `stagnation`
7. magnitude growth → `divergence`
8. iteration limit → `max-iterations`

Step and bracket convergence are never accepted on their own: the residual at
the candidate must also be finite and within `residualTol`. This prevents a tiny
bracket around a pole, or a tiny step at a jump, from being reported as a root.

### 2.6 Local root-structure verification

A small residual alone is not proof of a root. `tan(x)` has huge values near a
pole but `1/x` has a small value at large `x` without any root. Before a
convergence reason is accepted, `verifyRootCandidate` samples a small
geometrically expanding window around the candidate and requires either:

- opposite signs of `f` on the two sides (simple or odd-multiplicity root), or
- a slope sign change across the candidate (even-multiplicity root).

Functions with neither structure (canonical case: `1/x`) are rejected, the
convergence claim is suppressed, and the non-convergence tests (cycle,
stagnation, divergence, iteration limit) are re-evaluated. This is a numerical
heuristic, not symbolic proof; a sufficiently pathological function can still
fool any finite sampling. In particular, a local minimum whose value is already
inside `residualTol` is numerically indistinguishable from an even-multiplicity
root, so it is accepted — the residual tolerance defines what "numerically zero"
means.

### 2.7 Cycles, stagnation, and divergence

- Cycle detection compares the current iterate with all earlier iterates using
  a tolerance of `max(minStep, 16·ε·max(1, |x|))`. This is far tighter than the
  convergence tolerances, so slow convergence is not misread as a cycle.
- A two-or-more-point repeat is `oscillation`. The required Newton example
  `f(x) = x^3 - 2x + 2`, `x0 = 0` produces `1, 0, 1, 0, ...` and is reported as
  `oscillation` after two records.
- A one-point repeat without a verified residual is `stagnation`.
- `stagnation` also fires after `stagnationWindow` consecutive steps at or below
  `minStep`.
- `divergence` fires when the iterate magnitude exceeds
  `divergenceFactor * max(1, initial scale)`. This catches `1/x` for Newton and
  secant before the iteration cap.

### 2.8 Method-specific choices

- **Bisection**: maintains `a < b` with `sign(f(a)) ≠ sign(f(b))`. The midpoint
  is the candidate. Step convergence is disabled; bracket convergence is used.
  If finite precision can no longer shrink the bracket and the residual is not
  verified, the reason is `numerical-failure`. A bracket with no sign change is
  rejected as `invalid-input` — this is also why bisection cannot find an
  even-multiplicity root such as `(x - 2)^2` from a sign bracket.
- **False position**: pure regula falsi, not silently switched to Illinois or
  Pegasus. If round-off places the intercept on or outside the bracket, that
  iteration falls back to the midpoint and records `clamped: true`. A zero or
  non-finite denominator is `numerical-failure`.
- **Fixed point**: solves `x = g(x)`; the residual is `g(x) - x`. The caller
  supplies `g`; the core does not silently derive it from `f`.
- **Newton**: the derivative is supplied by the caller (symbolic, numeric, or
  user text), so all three modes share one iteration path. A zero or non-finite
  derivative is `numerical-failure`, never a division by zero.
- **Secant**: uses the two most recent points; a zero denominator is
  `numerical-failure`, not a silent fallback to Newton. Identical initial points
  are rejected as `invalid-input`.

All methods reject non-finite endpoints/guesses and non-finite initial function
values before iterating. An exact endpoint root or exact initial root yields one
record with `converged-residual`.

### 2.9 Evaluation counting

`evals.f` counts direct residual or iteration-function calls.
`evals.fprime` counts derivative calls. For a numeric derivative, the internal
finite-difference evaluations belong to the derivative call and are attributed
to `fprime`, not to `f`. This makes the weighted-cost comparison in Phase 6
meaningful: a numeric derivative is charged as one derivative evaluation, but
the UI states that it internally costs two residual evaluations.

### 2.10 True error and empirical convergence order

True error requires a user-supplied reference root; otherwise it is `null`.
Percentage error is also `null` when the reference root is zero.

The empirical order uses three consecutive strictly decreasing true errors:

```text
p ≈ log(e_{n+1} / e_n) / log(e_n / e_{n-1})
```

The reported value is the median of the last five valid estimates. It is a
diagnostic, not a proof: early transients, repeated roots, rounding noise, and
non-monotone errors distort it. When no valid triple exists the order is `null`
and the result carries an explanatory note. This is why the repeated-root Newton
run reports a much lower order than 2.

### 2.11 Phase 2 verification

`npm test` now runs **64** `node:test` cases: the 34 Phase 1 tests plus 30 core
tests covering all five methods, direct plain-function calls, interactive
generator stepping, endpoint roots, no-sign-change rejection, identical secant
points, zero derivatives, the required `0 ↔ 1` Newton oscillation, a fixed-point
2-cycle, divergence, stagnation, residual verification (`1/x`, `tan(x)`),
repeated roots, null step metrics, invalid stopping, and empirical order. The
suite passes with 64/64 tests.

---

## 3. Phase 3 — Static shell, controls, and server

### 3.1 No build step, and no network at run time

`index.html` is served as written. It uses an import map so browser modules can
say `import { create } from 'mathjs'`, and the map points at the vendored UMD
build. mathjs 15.3.0 and Plotly 4.3.1 are copied under `vendor/`; the page makes
no CDN request. The mathjs UMD global exposes `create` but not `all`, so
`src/ui/mathjs-shim.js` exports `create` and an explicit `all = undefined`. This
keeps the browser path identical to Node's `create(all, config)` call shape
without pretending the UMD bundle has an `all` export.

The CSS loads no remote fonts and no remote images. The visual identity uses
locally available type stacks plus the SVG favicon, so the bench works offline.

### 3.2 One owner for application state

`src/ui/app.js` owns the single state object: method, function text, plot range,
stopping settings, per-method parameters, playback speed, compiled function,
analysis, suggestions, the active run, and recent history. Controls and views
never keep a second copy of numerical state:

- `controls.js` edits state through callbacks and renders the left panel.
- `stage.js`, `table.js`, `plot.js`, `learn.js`, and `export.js` only read a
  view object and format it.
- The core receives plain parameters from `buildMethodParams()`.

Selecting a method, editing a parameter, or changing the range discards the
active run so an old plot can never be paired with a new setup. A speed change is
the exception: it never invalidates a run and applies on the next tick.

### 3.3 Playback over the real generator

The UI does not reimplement the algorithms. `launch()` calls `createRun()`, then
`advanceOnce()` calls `generator.next()` once per tick. A record with status
`iterating` is appended and drawn. When a record reports any terminal status, the
generator is advanced one more time to collect its return value (the final result
object); the run is then marked `ended`. The same path serves autoplay, manual
step, pause/resume, and stop.

- **Start** after a completed run creates a fresh generator, so no state leaks
  between runs.
- **Pause** cancels the pending timer and keeps the generator.
- **Step** while paused advances exactly one iteration. Step from idle launches
  a paused run and advances it once.
- **Stop** cancels the timer, keeps the records already shown, discards the
  generator, and records the partial run in history.
- **Reset** clears the run and its plots without changing the setup.
- **History** stores a deep copy of the parameters, stopping settings, records,
  and result. Restoring a run re-parses the setup with auto-suggestion suppressed
  so the saved `g(x)` is not silently replaced.

### 3.4 Fixed point is a different problem, and the UI says so

The main function field always means `f(x)`, because the fixed-point controller
uses it to propose rearrangements `g = x + w·f(x)`. The method panel adds a
separate editable `g(x)` field, a suggestion list, and a note showing the local
contraction factor `|g′(x0)|`. Selecting a suggestion marks the arrangement as
custom; the automatic choice is only a starting point.

When fixed point is active:

- the plot title is `g(x) = ...` and the plot draws `g`, the line `y = x`, and a
  cobweb path;
- the residual readout and table header are `g(x_n) - x_n`, not `f(x_n)`;
- the CSV column is named `g_x_minus_x`, not `f_x`.

This avoids the common mistake of presenting a fixed-point residual as if it were
the original function value.

### 3.5 Honest UI states

The parse chip is a heuristic, not a proof. `analyzeFunction` can flag sampled
sign changes, poles, jumps, NaNs, and infinities, but it cannot certify a root.
The UI therefore shows warnings and keeps the core's residual verification as
the authority. Unavailable values are rendered as `N/A` (table/CSV) or `—`
(readouts), never as zero.

Terminal reasons that are not convergence (no bracket, zero derivative, cycle,
divergence) get their own engine labels and tones instead of a generic failure.
A stopped run is labelled `stopped`, not `converged`.

### 3.6 Visual system

The design direction is an instrument lab / precision plotting bench: cool paper
background, ink and blueprint blue, a signal orange for the active iteration,
condensed display type, and monospaced data. The signature element is the
vertical convergence gauge that maps the residual logarithmically from its first
finite value to the tolerance.

Layout is a two-column bench on wide screens and a single column below 1080 px.
The controls are a real `<fieldset>` with a radio group; the method cards are
labels, so the whole card is clickable while the hidden radio remains keyboard
reachable. Focus styles are explicit, the plot stage has a fallback message if
Plotly fails, and `prefers-reduced-motion` removes transitions and smooth
scrolling.

Light and dark themes are CSS-variable sets selected by `data-theme` on `<html>`.
A tiny boot script applies the stored theme before the stylesheet loads to avoid
a flash; the toggle updates `localStorage` and the `theme-color` meta tag.

The one deliberate aesthetic risk is the plotter-paper frame and the gauge:
they make the numerical process feel like a physical instrument rather than a
generic dashboard card. The plot itself stays quiet and readable.

### 3.7 Static server

`server.js` uses only Node built-ins. It serves `GET` and `HEAD`, answers other
methods with `405` and an `Allow` header, decodes the path once, resolves it
against the project root, and rejects anything outside that root with `403`.
Missing files are `404`; there is no directory listing. Responses carry a MIME
type, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-cache`. `PORT`
and `HOST` are configurable; the default is `http://127.0.0.1:4746`.

### 3.8 Tangent geometry fix

A Newton record stores the *new* iterate `x_{n+1}` and the step `delta = x_{n+1} -
x_n`. The tangent must touch the curve at the point where the step started, so
the plot reconstructs it as `(x_{n+1} - delta, f(x_n))` and uses `f'(x_n)` as the
slope. Drawing it at the new iterate would show a tangent that does not pass
through the point the algorithm actually used.

### 3.9 Phase 3 verification

`npm test` passes **72/72** Node tests (64 parser/core + 8 server tests). The
browser suite ran **16/16** checks against a real Chromium and the static server,
covering: five rendered methods, parse/plot boot, one-iteration stepping,
start/pause/resume/step/stop/reset, bisection convergence, CSV and PNG downloads,
history restore, the required Newton `0 ↔ 1` oscillation, fixed-point
auto-suggestion and convergence, theme toggle, tab keyboard navigation, mobile
overflow, and uncaught page errors. Exact output and the one browser-extension
environment caveat are recorded in `docs/TEST_RESULTS.md`.

---

## 4. Phase 4 — Core test baseline

The core algorithms and parser are covered by the 64 `node:test` cases recorded
under Phases 1 and 2. Phase 4 adds no new algorithm behavior: it treats those
cases as the regression contract that every later UI change must keep green.
The required scenarios (the five methods, the Newton `0 ↔ 1` oscillation, the
`1/x` and `tan(x)` residual traps, repeated roots, and invalid stopping input)
all remain in that suite.

## 5. Phase 5 — Convergence analysis and live metrics

### 5.1 Pure analysis-series preparation

`src/ui/analysisData.js` builds every analysis series without touching the DOM or
Plotly, so it can be tested under Node.js. It returns four series:

- approximation `x_n`;
- step error `|Δx|`;
- residual `|f(x_n)|`;
- interval width, only for `bisection` and `false-position`.

The record schema already carries these values, so the UI does not recompute an
algorithm or invent a second source of truth. Width falls back to `extra.a` and
`extra.b` when an older record has endpoints but no explicit `width`.

### 5.2 Log scale and zero handling

Zero and negative values cannot appear on a logarithmic value axis. The log
toggle therefore omits non-positive points from the error, residual, and width
series and counts them; the note beneath the charts names the total. The
approximation chart stays linear because `x_n` can legitimately be zero.

Unavailable values are handled separately from non-positive values. The first
iteration has a `null` step error, so it is simply absent rather than counted as
a zero. In linear mode zeros are kept, which makes a converged step visible as a
point on the baseline instead of silently dropping the final iteration.

### 5.3 Rendering and responsiveness

`src/ui/analysis.js` draws the four charts with `Plotly.react` and the same
instrument palette as the main plot. The row has four columns on desktop, two on
medium screens, and one on a phone. The interval-width cell is hidden for open
methods with a short explanation instead of drawing an empty chart. Charts are
redrawn on a theme change and resized with `ResizeObserver`; no analysis data is
recomputed just to change colours.

### 5.4 Live metrics

The metrics strip reads from the same latest record the table and gauge use:

- relative step error (`null` below the documented `1e-12` floor);
- percentage step error;
- cumulative `f` and `f′` evaluation counts;
- compute time, available only after a result exists;
- termination reason, or the latest terminal status while a run is paused.

Compute time is the algorithm's accumulated active time, not wall-clock time
spent paused. A missing value is rendered as `—`, never as zero. The reason uses
the same labels and success/failure tones as the run message.

### 5.5 Separate tolerances

The stopping panel keeps the shared precision selector and adds optional
absolute-step, relative-step, residual, and bracket tolerances. Blank fields are
stored as `null`; `resolveStopping` then falls back to the shared precision, and
the bracket tolerance falls back to the absolute step tolerance. Supplying a
specific value overrides only that criterion.

Changing a tolerance discards the current run, because a history entry recorded
under a different stopping rule would be misleading. The inputs are still
validated by the core: non-positive or non-finite values are rejected before any
iteration runs, and values above 1 produce the existing loose-tolerance warning.

### 5.6 Verification

`npm test` passes **85/85**: 64 parser/core, 8 server, 8 comparison, and 5 new
pure analysis-series tests. The browser suite passes **25/25**, including four
Phase 5 checks for the four charts, the log axes, live metrics, and the separate
tolerance fields. Exact output is recorded in `docs/TEST_RESULTS.md`.

## 6. Phase 6 — Comparison bench

This bench was implemented early, after the Phase 3 shell and before the Phase 5
analysis row. The iteration table, main plot, and playback were delivered with
the shell, so the first unimplemented part of the specification was the
side-by-side comparison.

### 6.1 One shared problem, method-appropriate starting data

`runComparison` holds three things constant for all five methods: the function
`f(x)`, the resolved stopping settings, and the optional reference root. It then
calls `runMethod` — the same batch entry point used everywhere else — so the
comparison cannot contain a second implementation of an algorithm.

Methods do not all start from the same kind of information, so the setup carries
both a bracket `[a, b]` and a point guess `x0`:

- bisection and false position use `[a, b]`;
- Newton and fixed point use `x0`;
- secant uses `x0` and the bracket endpoint farther from `x0` (or the
  explicitly supplied `x1`).

The UI states this in the panel instead of pretending the starting conditions are
identical. Copying the main setup chooses the point guess appropriate to the
active method: the current Newton/fixed-point/secant guess, or the bracket
midpoint for a bracket method.

If no `g(x)` is supplied, the comparison asks the same rearrangement suggester
used by the fixed-point panel. The chosen suggestion and its local
`|g′(x0)|` are reported, including an explicit "not contracting at x0" warning.
A fixed-point failure does not abort the other four methods.

### 6.2 Weighted evaluation cost

Cost is `1·f + 2·f′` per call. This is a comparison unit, not a claim about
wall-clock time: a numeric derivative really costs two residual evaluations, and
the symbolic path is charged the same flat rate so the derivative modes remain
comparable. The raw `f` and `f′` counts are shown next to the weighted cost so a
reader can apply different weights. Failed runs still show their cost; the
"best cost" highlight is restricted to converged runs.

### 6.3 Starting-point sensitivity

The sweep translates the whole starting geometry by the same offset as `x0` and
keeps the bracket width constant. At each sampled start, all five methods run
again with the same function and tolerance. The result is a converged/failed
heatmap, not a smooth performance curve: a binary outcome is the honest quantity
when a method either verifies a root or does not. The sweep is capped at 21
positions to keep the panel responsive.

This also exposes the main fairness caveat: a method can fail because the shifted
bracket lost its sign change, not because its iteration formula is worse. The
hover text reports the actual termination status for that reason.

### 6.4 Repeated-root demonstration

The preset `(x - 2)^2` on `[1, 3]` with reference root `2` shows the required
contrast:

- the root does not change sign, so bisection and false position reject the
  bracket (`no-sign-change`);
- Newton and secant can still converge, but the empirical order falls below 2;
- a residual near `ε` can hide a root error near `sqrt(ε)`, so the true-error
  column is essential.

The explanation is generated from the actual rows (`repeatedRootAssessment`), not
from a static caption. If a bracket method unexpectedly converges, the text says
so and tells the reader to inspect which root it found.

### 6.5 Views and limitations

The bench renders a summary table, a log-scale residual history, weighted-cost
bars, and the sweep heatmap. True error and empirical order require a reference
root; without one they stay `N/A` and the panel says why. The charts are redrawn
on theme changes. They are comparison aids, not proofs of convergence order.

### 6.6 Verification

At the standalone comparison checkpoint, `npm test` passed **80/80** tests: 64
parser/core, 8 server, and 8 comparison tests (all five methods on one shared
problem, auto/`g` resolution, weighted cost, sweep structure and rejection,
repeated-root behavior, invalid function, and per-method failure isolation). The
browser suite added five checks: five-row comparison table and plots, sweep
heatmap, repeated-root explanation, parse-error recovery, and a theme-change
redraw; the mobile check also visits the Compare tab. At the Phase 6 checkpoint,
after Phase 5, the tree passed 85/85 Node tests and 25/25 browser checks. Exact
output is in `docs/TEST_RESULTS.md`.

## 7. Phase 7 — Results, report, and export

### 7.1 One column schema for three views

The live ledger, the report table, and the iteration CSV all read their
method-specific columns from `src/ui/methodColumns.js`. This module owns both the
column order and the record-field mapping:

| Method | Columns |
|---|---|
| bisection, false position | `a`, `b`, `c`, `width` |
| fixed point | `g(x)` |
| Newton | `f′(x)` |
| secant | `xₙ₋₁` |

`c` is the current iterate: the midpoint for bisection and the chord intercept
for false position. The secant previous point comes from `extra.x1`. A missing
value returns `null`, which the table renders as `N/A` and the CSV writes as an
empty field. The CSV uses an empty field rather than the display token `N/A` so
numeric consumers do not have to special-case a string.

### 7.2 Report model without rendering

`src/ui/reportData.js` builds the report model from the frozen records, final
result, live parameters, and cached comparison. It does no numerical work and
does not touch the DOM. That keeps the wording and the metric selection testable
under Node.js. The renderer in `src/ui/report.js` only turns the model into
elements and gives Plotly the comparison series.

The report deliberately uses the result's resolved stopping settings when a run
has completed, falling back to the comparison's settings, then the live form.
This means a looser tolerance or a changed field cannot rewrite the history of a
finished run. The same model supplies the section labels, the final summary, the
whole iteration ledger, and the performance counters (`f` calls, `f′` calls,
compute time, true error, empirical order).

### 7.3 Iteration CSV and comparison CSV

The iteration CSV keeps the required ledger columns, appends the method-specific
columns, then repeats the setup and resolved tolerances on every row:
`initial_conditions`, `precision`, the four tolerance fields, and
`max_iterations`. Repetition is intentional: a single CSV row is self-contained
and can be pasted into a spreadsheet without a separate metadata sheet.

The comparison CSV has one row per method. It records the shared function,
reference root, tolerances, per-method initial conditions, termination status
and reason, root, residual, true error, empirical order, raw evaluation counts,
weighted cost with its weights, elapsed time, and message. `runComparison` now
carries the resolved `setup`, `weights`, and per-method `initial` data so this
file cannot be reconstructed from assumptions.

All CSV values are raw numeric values, not display-formatted strings. A missing
value is empty, and fields containing commas, quotes, or line breaks are quoted.
The CSV builders return strings; only the download helper touches `Blob`,
`URL`, and the DOM.

### 7.4 Report view and print

The Export tab contains both the controls and the report. If the report is
rendered while the tab is hidden, the controller remembers the inputs and builds
the DOM when the tab is activated, avoiding zero-sized Plotly charts. The report
shows the current run first and the latest comparison second. Without a
comparison it says so instead of inventing a comparison section.

`Print report` activates the Export tab, waits for the report charts to settle,
and then calls `window.print()`. The print stylesheet hides the bench, controls,
tabs, export buttons, and every panel except the report. Tables lose their scroll
limits, sticky headers become static, and charts keep a fixed page-friendly
height. Printing to PDF is therefore supported through the browser's print
dialog; the application does not generate a PDF file itself.

### 7.5 Verification

At the Phase 7 checkpoint, the tree passes **96/96 Node tests**: the previous
85 plus 11 report/export tests (column mapping, method-specific CSV columns,
metadata and tolerance rows, empty CSV fields, comparison summary, failed
comparison header, initial-condition wording, stopping rows, a full report model,
an empty model, and export summary). The browser suite still passes 25/25, and a
separate nine-check Phase 7 suite passes 9/9. Exact output is in
`docs/TEST_RESULTS.md`.

## 8. Phase 8 — Educational support

### 8.1 One content module, one catalogue

Educational prose moved out of `src/ui/methods.js` into `src/ui/learnContent.js`.
`methods.js` now holds only the labels the bench itself needs — id, name, short
code, tag, family, and formula — while `learnContent.js` owns the description,
foundation, geometry, assumptions, advantages, limitations, failure cases,
convergence order, needs, and applications.

The split matters because the two audiences differ. A plot subtitle wants one
short line; the Learn tab wants several hundred words per method. Keeping them
together made `methods.js` a prose file that the plotting code had to import.
`learnContent.js` composes its lessons *from* the catalogue, so a renamed method
cannot desynchronise the two: `getLearnContent()` reads `name`, `formula`,
`family`, and `tag` from `getMethod()` and adds only the long-form text. A test
asserts that composition.

`LEARN_SUBSECTIONS` is the contract between the specification and the DOM. It
lists the nine required subsections in order, and the renderer reads its
headings from it rather than hard-coding strings. A test asserts the key list
matches the specification order exactly, so the tab cannot quietly drop a
section while still looking complete.

### 8.2 Build once, mark cheaply

`renderLearn()` is called from `renderAll()`, which runs on every animation
tick. Rebuilding five cards of prose each step would be wasted work, so the tab
builds its DOM on the first call and every later call only moves the active
marker: one `classList.toggle` per card, one per nav link, and two text
assignments for the header. The browser suite asserts this directly — it steps a
run and checks that the card count is still exactly five.

The active state is expressed twice, for different readers: `aria-current` on the
card (so a screen reader announces which method the section describes) and
`aria-current="location"` on the nav link (the jump destination). Both are
removed from the previous target, so exactly one of each is set at a time.

### 8.3 Warnings are data, not markup

The specification requires two specific warnings — a sign change across a
discontinuity does not guarantee a root, and failure to converge is not proof
that no real root exists. Both live in `LEARN_WARNINGS` as structured entries
with a key, a title, and text, and are rendered once beneath the five sections
rather than repeated per method.

Keeping them in the module rather than in `index.html` means the tests can
assert the exact claims: the continuity warning must contain the phrase
"sign change across a discontinuity does NOT guarantee a root" and the `1/x`
counterexample, and the non-convergence warning must contain "Failure to
converge is not proof that no real root exists" and the `x^2 + 1` example. A
markup-only warning would have been invisible to `node:test`.

### 8.4 Applications are named problems

Each method names one or two real science/engineering applications with a title
and a sentence explaining how the method is used there, rather than a vague list
of domains. The catalogue covers every example the specification names: the
Colebrook friction factor (false position, Newton), Kepler's equation (fixed
point, Newton), IRR in finance (bisection, secant), and chemical equilibrium
(bisection, secant), plus the Van der Waals specific volume and the compressibility
factor.

Repeating a problem across methods is deliberate — it lets a reader compare how
two different methods attack the same equation, which is the point of the
comparison bench later.

### 8.5 Grid tracks and min-content

The method cards are grid items inside a single-column grid. A grid item's
automatic minimum size is its min-content size, and the iteration formula is
`white-space: nowrap`, so the track sized itself to the formula's full width —
481 px inside a 390 px viewport, a 615 px horizontal overflow.

The fix is the standard one: `grid-template-columns: minmax(0, 1fr)` on the
container and `min-width: 0` on the card. The track can then shrink below
content width, and the formula scrolls inside its own box instead of pushing the
page wide. Without this, the tab reads correctly at desktop width and breaks
every phone.

The mobile assertion also has to wait for Plotly to reflow. Plotly resizes its
SVGs through a `ResizeObserver`, which fires asynchronously after a viewport
change; measured immediately after `setViewportSize`, the page reports a
transient overflow that settles to zero within 400 ms. The check waits for the
settled state rather than asserting on the intermediate one.

### 8.6 Verification

At the Phase 8 checkpoint the tree passes **104/104 Node tests**: the previous
96 plus 8 educational-content tests. The browser suites pass **25/25** (main
end-to-end), **9/9** (Phase 7), and **12/12** (Phase 8). Exact output is in
`docs/TEST_RESULTS.md`.

## 9. Phase 9 - Required validation suite

### 9.1 Cases are data, the runner is thin

`tests/testcases.json` holds 44 cases; `tests/run-report.js` executes them.
A case declares only what a tester would write by hand: an id, a group, the
method, the parameters, the stopping settings, an optional true root, and an
expectation. The runner spreads those into the same `runMethod()` call the UI
makes, so the suite exercises the real public API rather than a test-only
harness — a regression in validation, generation, or stopping shows up here
exactly as a user would see it.

The runner contains no scenario knowledge. Adding a case is a JSON edit, and
`npm run report` picks it up. That keeps the specification's scenarios readable
as a list and keeps the code to evaluation and formatting only.

Three expectation kinds cover the specification's outcomes:

- `root` — must converge within `absTol` of the supplied true root, with an
  optional upper bound on empirical convergence order (`maxOrder`).
- `fails` — must not converge, optionally matching a specific termination
  reason or error code on either `terminationReason` or `error.code`.
- `safe` — must never converge to a wrong root: converging correctly or
  failing honestly both pass. This is the right shape for the near-zero
  derivative case, where the iteration may need many steps or may stop, and
  the only unacceptable outcome is a confident wrong answer.

### 9.2 The report updates in place

`docs/TEST_RESULTS.md` already carries the notes from phases 1-8, so
`run-report.js` cannot rewrite the file. It replaces only the block between the
`phase9-suite` markers and appends the section the first time it runs. The
prose outside the markers is hand-written and survives regeneration; the tables
inside are machine output. The script also prints the same rows to stdout and
exits non-zero when any case fails, so it works as a gate as well as a report
writer.

The suite is deliberately not wired into `npm test`: the glob is
`tests/**/*.test.js`, and `run-report.js` is neither that pattern nor a test
file. `npm test` stays the fast unit suite; `npm run report` is the slower
specification sweep that rewrites a document.

### 9.3 A real finding: residual tolerance at a double root

The first run passed 42 of 44 cases. The two failures, R15 and R16 (Newton and
secant on `(x - 2)^2`), were expectation errors, not code defects — and worth
recording because they are the kind of mistake the suite exists to surface.

At a root of multiplicity two, `|f(x)| = |x - r|^2`. The stopping rule is
residual-based, so `precision = 1e-10` stops as soon as `|x - r|` is about
`1e-5`, not `1e-10`. The runs were behaving exactly as specified: they stopped
on a verified residual with a true error near `7.6e-6`. The fix was to state
the bound honestly — `precision = 1e-12` with `absTol = 5e-6`, a comfortable
margin over `sqrt(precision)` — and to record the reasoning in the case's
`note`. The measured empirical order stayed 1.000 for both methods, which is
the actual requirement: a repeated root converges linearly, not quadratically.

The other adjustment was D02: with 60 iterations the near-zero-derivative
Newton run had not yet converged (it passes under `safe`, but only by failing),
so the limit was raised to 150. It now converges to the correct root in 70
iterations with `|err| = 7.9e-10` — the stronger result.

### 9.4 Coverage

The 44 cases are grouped as: 24 required scenarios from the specification
(standard cubic across four methods, both signs of `sqrt(2)`, `cos(x) = x`,
`exp(-x) = x`, `ln(x) + x - 2` with domain restrictions, the repeated root
with no sign change and its linear convergence, three guesses selecting three
different roots, no-real-root functions, the `1/x` discontinuity, and the
`0 <-> 1` oscillation), 5 tolerance variations from `1e-3` to `1e-12`, 2
iteration-limit cases, 3 derivative cases, 5 invalid inputs including a code
injection attempt, and 5 interval/guess variations that must select opposite
roots.

### 9.5 Verification

At the Phase 9 checkpoint the tree passes **104/104 Node tests** (unchanged —
the suite is not a test file) and **44/44 validation cases**, with
`node tests/run-report.js` exiting 0. Exact table output is in
`docs/TEST_RESULTS.md`.

## 10. Phase 10 - Documentation: README and user guide

### 10.1 Numbering choice

`planning.md` lists "Optional advanced features" as Phase 10 and documentation
as Phase 11. The executed sequence delivered `README.md` and
`docs/USER_GUIDE.md` as Phase 10, because the earlier phase reports promised
the documentation pair next and it was approved on that basis. The optional
features (Brent's method, modified Newton, root isolation, fractal view) are
explicitly marked optional in the plan and remain deferred; they can run as a
later phase without disturbing anything here. This is the ambiguous choice,
recorded as required.

### 10.2 Content rules

Both documents describe only behaviour that exists. Every claim was checked
against the source before it was written: the tab strip really does handle
arrow/Home/End keys, history entries really do restore their run through
`restoreHistory`, the theme is persisted with `localStorage` (not just the
session), and `copyMainSetup` deliberately *clears* the true-root field - the
guide says so instead of claiming it copies one. The structure block names
`src/parser/`, where the mathjs compile, AST allowlist, and discontinuity
classification actually live.

README carries the quick start (`npm install`, `npm start`, `PORT` override),
the test commands with their real counts (106 unit tests, 44 validation
cases), a 60-second example, the project structure, and the document index.
USER_GUIDE carries requirements, launch, an interface tour, six walkthroughs
(bisection, Newton oscillation, fixed-point cobweb, comparison bench, export,
Learn tab), a stopping-settings and termination-reason reference, a
troubleshooting table, and accessibility notes.

### 10.3 Verification

Documentation-only changes: `npm test` still passes 104/104, `npm run report`
still reports 44/44 with a single marker pair (idempotent), and the syntax
sweep across `src`, `tests`, and `server.js` is clean. Exact output is in
`docs/TEST_RESULTS.md`.

## 11. Phase 11 - Project report and acceptance

### 11.1 Report rules

`docs/REPORT.md` uses only measured numbers. Every figure traces to a run in
`docs/TEST_RESULTS.md` or to a probe executed while writing it (the comparison
table of section 6.5 and the `eval` scan). Nothing is labelled illustrative
because nothing illustrative was included. The report re-states design
justifications briefly and points at sections 1-10 for the full argument,
rather than duplicating them.

### 11.2 Final acceptance checklist

Verified at this checkpoint:

- [x] All five algorithms implemented by hand, no library substitutes
      (`src/core/{bisection,falsePosition,fixedPoint,newton,secant}.js`;
      libraries only parse, differentiate, plot, and supply test references)
- [x] Safe parsing, no eval, with syntax/domain/discontinuity/overflow
      reporting (`eval`/`new Function` scan: only hit is the test rejecting
      `eval("1+1")`; 104 tests include the parser/validation suites)
- [x] Animated visualization for each method with the correct overlays
      incl. cobweb (browser check: analysis plots, cobweb traces in `plot.js`)
- [x] Start/pause/resume/stop/reset/step/speed/zoom/pan + run history
      (browser checks `start, pause, resume, and step`, `stop ends a running
      run`, `a completed run lands in history and can be restored`)
- [x] Configurable tolerances and max iterations; the full list of
      termination reasons (unit tests over `stopping.js` reason set;
      validation cases L01/L02/T01-T05)
- [x] Residual verified before declaring convergence (unit tests +
      `converged-residual`/`converged-bracket`/`converged-step` in the table)
- [x] Metrics: errors, residual, eval counts, time, true error, order
      estimate (browser check `live metrics show errors, evaluation counts,
      time, and reason`)
- [x] Comparison mode with weighted cost and sensitivity analysis
      (browser checks `comparison bench runs all five methods`,
      `comparison sensitivity sweep draws a convergence heatmap`)
- [x] CSV + PNG export (browser checks `CSV export downloads a full ledger`,
      `PNG export downloads an image`)
- [x] Educational tab (Phase 8 suite: 12/12)
- [x] All 10 test cases run with a TEST_RESULTS.md table
      (`npm run report`: 44/44 in the marked table)
- [x] Docs: README, USER_GUIDE, DESIGN, REPORT (all present; REPORT written
      this phase)
- [x] `npm test` passes and `npm start` opens the app (106/106; `npm start`
      served HTTP 200 with the correct title, vendor and module assets 200)

Deferred by plan, not by omission: the explicitly optional advanced features
(Brent, modified Newton, root isolation, fractal basins).

### 11.3 Verification

Final numbers: **106/106 unit tests, 44/44 validation cases, 25+9+12 = 46
browser checks, 0 syntax failures, `npm start` HTTP 200.** Exact output is in
`docs/TEST_RESULTS.md`.

### 11.4 Post-acceptance conformance polish

Three literal-spec gaps were closed without changing any earlier decision:

- **Cost weights are user data, not a constant.** `DEFAULT_COST_WEIGHTS`
  stays 1/2, but `runComparison` now resolves `setup.weights` through
  `resolveCostWeights` (finite, non-negative, else default) and echoes them
  in `comparison.weights`, so CSV export and the cost-bar title follow the
  inputs. Blank form fields become `NaN` and are treated as "use default"
  rather than as zero, which would have made every run free.
- **True-error overlay plots only what is knowable.** The chart renders
  `|x - trueRoot|` per iteration on a log axis and hides itself entirely when
  no reference root is supplied - consistent with the project-wide rule that
  unknown quantities are `null`/hidden, never zero-filled.
- **Stuck endpoint is a rate claim, not a shape claim.** An earlier draft
  keyed on consecutive endpoint retentions alone and flagged every
  regula-falsi run, because the final phase of any such run is one-sided.
  The shipped rule adds two guards: the held side's `|f|` must dwarf the
  moving side's residual by 1e3, and the run must already exceed
  `2 * log2(width / precision)` iterations - twice the bisection budget for
  the same bracket and tolerance. A probe over 19 combinations gave 0 flags
  on 14 healthy runs and 3 flags among the 5 deliberately slow candidates
  (the other two turned out fast and correctly stayed unflagged). The note is
  appended to `result.message` (so the run status shows it) and mirrored into
  `metadata.stuck` and `record.extra.stuck` for tests and the comparison
  table.

The `planning.md` final acceptance checklist is ticked; all 13 items were
verified in person during Phases 1-11 and re-verified after this polish
(106/106 unit tests, 44/44 validation cases, 47 browser checks, feature probe
clean).

### 11.5 Second polish - table completeness and reproducible browser checks

- **The comparison table now carries the two Phase 6 columns it was missing:**
  initial conditions (compact per method: `[a, b]`, `x0 = …`,
  `x0 = …, x1 = …`) and elapsed time in milliseconds. Both were already in the
  row objects and in the comparison CSV; only the DOM table omitted them, so
  the docs' claim that time was shown became true rather than being removed.
  A browser check asserts the headers and the per-method initial text.
- **The browser checks are now part of the repository.** `tests/browser/`
  contains the three suites (`main.mjs`, `export-report.mjs`, `learn.mjs`),
  a shared `harness.mjs`, and `run.mjs`; `npm run test:browser` runs them in
  sequence. Playwright is a dev-only `playwright-core` dependency (no browser
  download); the launcher prefers an installed Chrome via the Playwright
  `chrome` channel, then common absolute paths, and honours
  `PLAYWRIGHT_EXECUTABLE`. `npm test` stays browser-free and dependency-light.
- **Documentation corrections.** "Copy setup" became the real button label
  "Copy main setup" in README and USER_GUIDE; a mojibake `§` was fixed in
  TEST_RESULTS; the stuck-endpoint probe summary now reports the actual counts
  (14 healthy / 5 candidates / 3 flags) instead of rounded ones.

This phase leaves `npm test` untouched at 106 tests; the browser total rises
from 46 to 47 because of the new column check.
