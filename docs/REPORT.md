# Project Report — Interactive Root-Finding Algorithms Visualizer

CSE 4746, Project 01 · Rootwork · December 2026

## Abstract

Five classical root-finding algorithms — bisection, false position, fixed-point
iteration, Newton–Raphson, and secant — were implemented from scratch as
generators in a dependency-light browser application that visualises every
iteration, measures convergence honestly, and fails loudly instead of
inventing answers. Expressions are parsed with mathjs through a strict AST
allowlist; there is no `eval()` and no `new Function()` anywhere in the tree.
The system is verified by 106 unit tests, a 44-case specification validation
suite that writes a function/method/initial-conditions/expected/actual/
pass-fail table into `docs/TEST_RESULTS.md`, and 47 browser end-to-end checks.
All of them pass: **106/106, 44/44, 47/47**.

## 1. Introduction and objectives

Root finding underpins scientific computing: anywhere a model reduces to
`f(x) = 0` — equilibrium constants, orbital anomalies, internal rates of
return — an iterative method is how the answer is produced. The project
objectives were to:

1. implement five algorithms **by hand**, with libraries used only for
   parsing, differentiation, plotting, and reference values in tests;
2. make each iteration **observable**: one step at a time, with the geometry
   (bracket, tangent, secant line, cobweb) drawn on the function;
3. report **why** a run stopped from a complete reason set, never claiming
   convergence without a residual check;
4. compare methods on cost and sensitivity, not just iteration counts;
5. teach: an educational tab with the mathematics, failure modes, and real
   applications of each method;
6. stay safe: no dynamic code execution, no build step, plain ES modules
   served statically.

## 2. Theory

For a continuous `f` on `[a, b]` with `f(a)·f(b) < 0`, the intermediate value
theorem guarantees at least one root. The five methods trade different
guarantees against different speeds:

| Method | Iteration | Needs | Convergence |
| --- | --- | --- | --- |
| Bisection | `m = (a+b)/2`, keep the half with a sign change | bracket with sign change | linear, one bit per step |
| False position | chord intercept `x = b − f(b)(b−a)/(f(b)−f(a))` | bracket with sign change, `f(a) ≠ f(b)` | superlinear in practice, no universal guarantee |
| Fixed point | `x_{n+1} = g(x_n)` for a rearrangement `g` | `g` with `|g′(r)| < 1` near the root | linear, rate `|g′(r)|` |
| Newton–Raphson | `x_{n+1} = x_n − f(x_n)/f′(x_n)` | differentiable `f`, `f′ ≠ 0` | quadratic for simple roots, linear for repeated ones |
| Secant | replace `f′` by the divided difference of the last two iterates | two distinct starting points | superlinear, order `≈ 1.618` |

**Stopping.** A run stops when the step (absolute or relative), the bracket
width, or the residual `|f(x)|` falls below tolerance, when the iteration cap
is reached, or when pathology is detected: divergence (iterate magnitude
growth), oscillation (exact cycle), stagnation (repeated iterate), or
numerical failure (non-finite values, zero derivative). A candidate is declared
a root only after residual verification — a small step alone is not evidence.
At a root of multiplicity `m`, Newton's error contracts by a constant factor
`(m−1)/m`, so convergence degrades from quadratic to linear; and because
`|f(x)| = |x−r|^m`, a residual tolerance `τ` bounds the error only by `τ^{1/m}`
— a fact the validation suite measures directly (§6.3).

**Known pathologies.** A sign change across a discontinuity (`1/x` on
`[−1,1]`) is not a root; `x² + 1` has no real root and no method may claim
one; Newton on `x³ − 2x + 2` from `x₀ = 0` cycles `0 ↔ 1` forever. Each is a
required test case, and each is detected and reported with a specific reason.

## 3. Design

### 3.1 Architecture

```text
src/parser/   mathjs compile → strict AST allowlist → derivative modes
              → discontinuity/domain scanning → safe evaluator
src/core/     five algorithm generators + stopping rules + metrics +
              result finalisation + comparison bench — zero DOM imports
src/ui/       shell, controls, plot, analysis, table, compare, learn,
              report/export — presentation only
```

The core is DOM-free and Node-runnable, so every algorithm is unit-tested
without a browser; the UI is a thin consumer of frozen per-step records.

### 3.2 Key decisions (full justification in `docs/DESIGN.md`)

- **Plain HTML/CSS/ES modules, no build step** — the deliverable runs from a
  static server; nothing to compile, nothing to break.
- **Generators, one record per step** — a generator *is* the animation clock:
  `.next()` yields `{ n, x, fx, absStepErr, relStepErr, pctErr, extra, evals,
  status }`, and `runToEnd()` completes the same run for batch use. The UI and
  the tests consume identical records.
- **mathjs for parsing, never evaluation of strings** — expressions are
  compiled once and walked as an AST against an allowlist of numeric
  operators and safe functions; call-like nodes, assignments, and identifiers
  outside the whitelist are rejected (`unsafe-function`, `unsafe-assignment`).
  `eval("1+1")` as an *expression* is itself a rejected test case.
- **Isolated mathjs instance** — `create(all, { number: 'number', precision:
  64, epsilon: 1e-12 })` so engine behaviour is pinned and testable; complex
  results become `NaN` with `error: 'complex-result'` instead of throwing.
- **Cost counters, not wall-clock, for comparison** — weighted cost
  `1·f + 2·f′` is deterministic and machine-independent; elapsed time is
  reported alongside but never used to rank methods.
- **`null` for unavailable values** — true error without a reference root is
  `null` (shown as `N/A`), never `0`; CSV writes empty fields for the same
  reason, so no export can invent data.
- **Plotly only renders** — every number plotted is computed by `src/core`
  or the pure `analysisData`/`reportData` modules.

### 3.3 Safety and validation

Parsing enforces length (2000 chars) and depth (200 nodes) caps, syntax and
domain checks, and a discontinuity classifier that distinguishes poles, jumps,
and root candidates by refining intervals and watching `|f|`. Invalid input
never reaches an algorithm: `createRun` fails closed with a structured error
(`invalid-input` + specific code).

## 4. Implementation

- **Algorithms** (`bisection.js`, `falsePosition.js`, `fixedPoint.js`,
  `newton.js`, `secant.js`) are hand-written loops over the record schema.
  Bracketing methods verify sign structure and local continuity before
  accepting a midpoint; fixed point exposes a residual `g(x) − x` and a
  local-stability check on `|g′|`; Newton supports symbolic (mathjs),
  central-difference numeric, and user-supplied derivatives, with one-sided
  fallback; secant guards identical starting points and zero denominators.
- **Stopping** (`stopping.js`) is a single assessed-step function returning
  the reason set of §2, with a divergence factor of `1e12` relative to the
  initial scale and cycle detection over a recent-iterate window.
- **Metrics** (`metrics.js`) provide true/percentage error (only when a
  reference root exists) and an empirical convergence order from successive
  error ratios, with sample counts and an explanatory note.
- **UI** renders the five methods as a radio group, method-specific parameter
  fields, four optional tolerance overrides, playback (start/pause/resume/
  stop/reset/step/speed), a Plotly figure with scroll-zoom and modebar,
  bracket/tangent/cobweb overlays, live metrics, an iteration table with
  method-specific columns, run history, light/dark themes, and keyboard-
  accessible tabs.
- **Comparison bench** runs all five methods on one shared setup, reports per
  method initial conditions, status, root, residual, true error, empirical
  order, raw evaluation counts, weighted cost, and time. The two cost weights
  are editable (default `1·f + 2·f′`), a residual plot and a true-error-vs-
  iteration plot overlay the methods, a sensitivity sweep over starting points
  draws a convergence heatmap, and a repeated-root preset demonstrates both
  the no-sign-change limitation of bracketing methods and Newton's linear (not
  quadratic) order on `(x − 2)²`.
- **Learn tab** carries nine subsections per method and the two required
  warnings, built once and marked cheaply because `renderLearn` runs on every
  animation tick.
- **Export** offers iteration CSV (with setup and resolved-tolerance header
  rows), comparison CSV, plot PNG, and a print-friendly report isolated by a
  dedicated print stylesheet.

## 5. Testing strategy

Three layers, all run for this report:

1. **`npm test`** — 106 `node:test` cases over parser, validation, the five
   algorithms, stopping reasons, metrics, comparison, CSV/report builders,
   learn content, and the static server. No browser, no network.
2. **`npm run report`** — 44 specification cases in `tests/testcases.json`
   executed through the public `runMethod` API, producing the pass/fail table
   in `docs/TEST_RESULTS.md` (regenerated in place between HTML markers so
   earlier notes survive).
3. **Browser end-to-end checks** (`npm run test:browser`; the suites live in
   `tests/browser/` and use the dev-only `playwright-core` with an installed
   Chrome, kept out of `npm test` so the unit suite stays dependency-light) —
   26 main + 9 export/report + 12 learn checks driving
   the real page: parsing, playback, oscillation detection, fixed-point
   suggestion, comparison, history, theme, exports, print, responsive layout,
   and console-error freedom.

## 6. Experiments and results

All numbers below were produced by the runs recorded in
`docs/TEST_RESULTS.md`; none are illustrative.

### 6.1 Verification totals

| Suite | Result |
| --- | --- |
| Unit tests (`npm test`) | **106/106 pass, 0 fail** |
| Specification validation (`npm run report`) | **44/44 pass, exit 0** |
| Browser checks (main / export-report / learn) | **26/26, 9/9, 12/12** |
| Syntax sweep (`node --check`, src + tests + server) | 0 failures |

### 6.2 Convergence behaviour (validation actuals)

For `f(x) = x³ − x − 2` on `[1,2]`, precision `1e-8`:

| Method | Iterations | Empirical order | Reason |
| --- | --- | --- | --- |
| Bisection | 28 | ≈ 1.16 | `converged-bracket` |
| False position | 17 | ≈ 1.00 | `converged-step` |
| Newton | 6 | ≈ 1.96 | `converged-step` |
| Secant | 6 | ≈ 1.63 | `converged-residual` |

For `f(x) = x² − 2`: Newton from `x₀ = 1` converged in **4 iterations**
(order ≈ 2.000, `|err| = 1.6e-12`); bisection needed 27. The tolerance sweep
on the same problem shows the expected cost curve: bisection needed 7, 21, 29,
and 38 iterations for `1e-3`, `1e-6`, `1e-9`, and `1e-12`. Fixed point on
`g(x) = cos(x)` converged in 45 iterations to the Dottie number with order
≈ 1.000 — linear, exactly as theory predicts.

False position reports its classic one-sided creep instead of hiding it: on
`f(x) = x⁵ − x − 1` over `[1,2]` at precision `1e-10` it needed 87 iterations —
more than twice the 34-iteration bisection budget for the same bracket — and
the run status says the right endpoint had not moved for 67 iterations while
`|f|` there stayed `2.90e+1`. The same function through Newton converges in 5
iterations, and the note never fires on fast runs (0 flags across the 14
healthy bracket/tolerance combinations probed).

### 6.3 Repeated roots: residual tolerance vs. true error

Newton and secant on `(x − 2)²` (case R15/R16) converge with **empirical order
1.000** — linear, not quadratic, confirming multiplicity theory. The first
suite run failed these two cases: residual stopping at `1e-12` stops when
`|x − r| ≈ √1e-12 = 1e-6`, so a `1e-6` absolute expectation was unachievable
by design. The corrected expectation (`absTol 5e-6`, documented as the
`√τ` bound) passes with measured errors of `9.5e-7` (Newton) and `8.7e-7`
(secant). This was an expectation bug, found because the suite prints actual
numbers rather than booleans.

### 6.4 Failure detection (all required cases pass)

| Case | Outcome |
| --- | --- |
| Newton `x³ − 2x + 2`, `x₀ = 0` | `oscillation` after the `0 ↔ 1` cycle (2 iterations) |
| Newton `1/x`, `x₀ = 1` | `divergence`; never claims the pole (40 iterations, `x ≈ 1.1e12`) |
| Bisection `1/x` on `[−1,1]` | `numerical-failure` (`non-finite-residual`) at the pole |
| Bisection `x² + 1` | `no-sign-change` — no real root, none invented |
| Newton `x³ − 1`, `x₀ = 0` | `zero-derivative` failure |
| Newton `x³ − 1`, `x₀ = 1e-6` | recovers and converges to the correct root in 70 iterations (`|err| = 7.9e-10`) — passes the `safe` expectation |
| Fixed point `g = x³ + 1` | `divergence` (never a false root) |
| Bisection, `maxIterations = 3` | honest `max-iterations` with the partial trajectory kept |
| `process.exit(1)` as an expression | rejected `unsafe-function` — no code execution |

### 6.5 Comparison bench (shared setup, precision `1e-8`)

`f(x) = x² − 2` on `[1,2]`, Newton/secant `x₀ = 1.5`, fixed point
`g = x − f/f′`, reference root `√2`:

| Method | Reason | Iterations | Evaluations | Weighted cost |
| --- | --- | --- | --- | --- |
| Bisection | `converged-residual` | 27 | 31·f | 31.0 |
| False position | `converged-step` | 11 | 15·f | 15.0 |
| Fixed point | `converged-residual` | 3 | 6·f | 6.0 |
| Newton | `converged-residual` | 3 | 6·f + 3·f′ | 12.0 |
| Secant | `converged-step` | 5 | 9·f | 9.0 |

Weighted cost (`1·f + 2·f′`) reorders the raw iteration counts: Newton's
derivatives make it twice as expensive per step than its iteration count
suggests, and the derivative-free fixed point (with this rearrangement) is
cheapest overall — precisely the trade-off the cost model exists to expose.
Both weights are editable rather than fixed: re-running the same bench with
`f = 2, f′ = 5` left every evaluation count unchanged and moved Newton's cost
from 12 to 27 (`6·2 + 3·5`), so the ranking follows the user's cost model.

## 7. Discussion

- **Honesty over success.** The most important design property is that
  failures are first-class results with specific reasons. The required
  pathological cases all terminate with the documented reason rather than a
  confident wrong number, and the report/CSV layers display `N/A` for
  quantities that cannot be known (true error without a reference root).
- **Two real defects were found by verification, not inspection.** A grid
  track sized to a `nowrap` formula overflowed the page by 615 px at phone
  width (Phase 8; fixed with `minmax(0, 1fr)`), and the double-root
  expectations in §6.3 were mathematically wrong. Both were caught by tests
  that measure actual behaviour — including the transient-overflow case,
  which taught the suite to wait for Plotly's `ResizeObserver` to settle.
- **The validation suite is data, not code.** Because cases live in JSON and
  the runner only evaluates expectations, adding a specification scenario is
  a JSON edit; the report regenerates in place between markers, preserving
  hand-written notes.
- **Iteration counts alone mislead.** §6.5 shows the weighted cost model
  reversing the apparent ranking once derivative evaluations are priced —
  the pedagogical point of the comparison bench.

## 8. Limitations

- Real functions only; complex roots are reported as `complex-result` and
  not pursued. No Newton-fractal view (optional phase, deferred).
- Discontinuity detection is heuristic on a finite grid: a missed
  discontinuity is always possible, though every candidate is residual- and
  structure-verified before acceptance.
- Empirical convergence order is estimated from successive error ratios and
  needs a reference root; near machine precision it becomes noisy and is
  reported with sample counts and a note rather than as gospel.
- Comparison timing excludes animation but still runs on a single machine;
  weighted cost is the ranking metric, time is informational.
- Run history is in memory only; the optional advanced features in
  `planning.md` (Brent's method, modified Newton, automatic root isolation,
  fractal basins) were deferred as explicitly optional.
- The browser harness is a separate `npm run test:browser` command (the
  dependency-free `npm test` unit suite stays browser-free), so browser checks
  run explicitly rather than with every unit test.

## 9. Conclusion

The project delivers all six objectives: five hand-written algorithms as
steppable generators; a safe, build-free browser bench that draws the geometry
of each method; a complete, residual-verified stopping model with nine
termination reasons; a cost- and sensitivity-aware comparison bench; a
per-method educational reference with the required warnings; and a three-layer
verification story that passes in full - **106/106 unit tests, 44/44
specification cases, 47/47 browser checks** - with every number in this report
taken from those runs rather than asserted. The work also demonstrates the
methodology the course preaches: expectations written down honestly, failures
reported precisely, and tests that measure behaviour instead of confirming
intent.

## References

1. R. L. Burden and J. D. Faires, *Numerical Analysis*, 10th ed. — bracketing
   and open methods, convergence theory.
2. W. H. Press et al., *Numerical Recipes*, 3rd ed. — practical root finding
   and stopping criteria.
3. mathjs 15.3.0 documentation — expression parsing and differentiation.
4. Plotly.js documentation — figure rendering only; all data computed here.
5. Project specification: CSE 4746, Project 01 (`planning.md`).
