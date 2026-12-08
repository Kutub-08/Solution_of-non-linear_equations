# Rootwork — User Guide

Installation, operation, and six worked walkthroughs for the Interactive
Root-Finding Algorithms Visualizer (CSE 4746, Project 01).

## 1. Requirements and installation

- **Node.js 18 or newer** (the server and tests use native ES modules and
  `node:test`).
- A modern browser: Chrome, Edge, Firefox, or Safari.

```bash
npm install
```

This installs `mathjs`, which the tests and the report runner import in Node.
The running app does not need it from `node_modules`: it loads the pinned,
committed builds from `vendor/mathjs/math.js` and `vendor/plotly/plotly.min.js`.

## 2. Launching

```bash
npm start
```

prints:

```text
Rootwork is running at http://127.0.0.1:4746
```

Open that URL. If the port is busy the server exits with
`Port is already in use. Set PORT to a different value.` — run
`PORT=8080 npm start` instead. There is no build step and no configuration
file; editing `index.html` or the sources takes effect on reload.

## 3. Interface tour

**Top bar** — app title, run-state chip (`ready`, `running`, `paused`,
`done`, …), and the **Dark/Light** theme toggle.

**Left: setup panel**

1. **Method** — radio group: Bisection, False position, Fixed point,
   Newton–Raphson, Secant. The fields below change to match the method.
2. **Function** — `f(x) =` (or `g(x) =` for fixed point). The parse chip next
   to the label shows `unparsed`, a green valid state, or the exact error
   (syntax, empty, too long/deep, unsafe, complex result). `x min`/`x max`
   set the plot window.
3. **Method parameters** — bracket methods show `a`/`b`; open methods show
   `x0` (secant shows `x0` and `x1`); fixed point shows `g(x)` with an
   automatic suggestion when the function is a valid rearrangement; Newton
   shows the **Derivative** mode: `symbolic (mathjs)`, `numeric difference`,
   or `enter f' myself`.
4. **Stopping** — `Precision` (`1e-3` … `1e-12`) and `Max iterations`, plus
   optional overrides for absolute step, relative step, residual, and bracket
   tolerances. Blank means "use precision". Convergence is declared only when
   the candidate is residual-verified against the residual tolerance.
5. **Playback** — speed slider, **Start/Resume**, **Step** (one iteration),
   **Pause**, **Stop**, **Reset**.

**Center: plot** — the function curve, the current iterate, the bracket or
tangent/cobweb overlays, and annotations. Scroll to zoom, drag to box-zoom,
and use the floating modebar for pan/reset/download. Below it: the convergence
gauge and the **live metrics** row — iteration, `x`, `f(x)`, step error,
relative error, percentage error, evaluation counts, elapsed time, and the
termination reason.

**Below: notices and history** — validation warnings (discontinuity in view,
no sign change, domain restrictions) and the recent-runs list. Selecting a
history entry restores that setup; **Clear** empties it. History is in memory
only and does not survive a reload.

**Right/bottom: tabs**

| Tab | Contents |
| --- | --- |
| **Iteration table** | One row per step with method-specific columns (bracket width, `g(x)−x`, slope, …) |
| **Compare** | All five methods on one problem, cost table, residual/cost plots, sensitivity sweep |
| **Learn** | Five reference sections (nine subsections each) plus the discontinuity and non-convergence warnings |
| **Export** | Iteration CSV, comparison CSV, plot PNG, print report, and the rendered report view |

## 4. Walkthroughs

### 4.1 Bisection on `x² − 2`

1. Leave the defaults: method **Bisection**, `f(x) = x^2 - 2`,
   `a = 1`, `b = 2`, precision `1e-8`.
2. Press **Start**. The bracket halves each step; the iterate converges to
   `√2 ≈ 1.41421356`.
3. Watch **live metrics**: `|err|` falls linearly (about one digit per three
   iterations), `f` evaluations equal the iteration count, and the reason ends
   as `converged-bracket` or `converged-residual`.
4. The **Iteration table** shows the bracket columns; the analysis *width*
   plot shows the halving on a log scale.

### 4.2 Newton's `0 ↔ 1` oscillation

1. Method **Newton–Raphson**, `f(x) = x^3 - 2x + 2`, `x0 = 0`.
2. **Start**. Newton jumps between 0 and 1 forever; after a short cycle
   detection the run stops with reason **`oscillation`** and the message
   names the cycle. No root is claimed — this is the specification's required
   failure case.

### 4.3 Fixed point and the cobweb diagram

1. Method **Fixed point**, `g(x) = cos(x)`, `x0 = 1`.
2. **Start**. The plot draws the cobweb: vertical step to the curve, then
   horizontal step back to `y = x`. The residual column is `g(x) − x`.
3. It converges to the Dottie number `0.7390851332` with **linear** order ≈ 1.
   Try `g(x) = x^3 + 1` instead to see **`divergence`**, and `g(x) = 1 - x`
   to see a 2-cycle reported as **`oscillation`**.

### 4.4 Comparing all five methods

1. Open **Compare** and press **Copy main setup** to pull the current function,
   interval/guesses, and tolerances into the bench (or type your own). The
   true-root field is intentionally left blank — fill it in if you want true
   error and empirical order in the results.
2. Press **Run comparison**. The table reports, per method: initial
   conditions, termination status, root, residual, true error, empirical
   order, raw evaluation counts, weighted cost (default `1·f + 2·f′`, editable
   in the two cost-weight fields), elapsed time, and an assessment headline. Three charts draw
   below the table: residual vs iteration, true error vs iteration (only when
   a reference root is given — otherwise that quantity is unknown and no line
   is drawn), and the weighted-cost bars.
3. Adjust **sweep start/end/steps** and press **Run sweep** to draw the
   sensitivity heatmap — how the iteration count moves with tolerance.
4. **Preset** loads the repeated-root problem `(x − 2)²` on `[1, 3]`, whose
   assessment explains why bracketing methods see no sign change and why
   Newton is only linear there.

### 4.5 Exporting results

Open **Export** after a run:

- **Download iteration CSV** — one row per step plus setup and resolved
  tolerances as header rows; unavailable values are empty fields.
- **Download comparison CSV** — one row per method with the shared setup and
  cost weights.
- **Download plot PNG** — the current figure as an image.
- **Print report** — renders the report (setup, tolerances, final result,
  history, comparison table, charts) and opens the browser print dialog;
  choose *Save as PDF* to get a PDF file.

Buttons stay disabled until their data exists, so nothing exports a stub.

### 4.6 Learning a method

Open **Learn**. The sticky nav jumps to any of the five sections; the active
method (whatever is selected on the bench) is highlighted and its heading
mirrored at the top. Each section has nine subsections: mathematical
foundation, iterative formula, geometric interpretation, assumptions,
advantages, limitations, common failure cases, convergence order, and
applications (e.g. Colebrook friction factor, Kepler's equation, IRR,
chemical equilibrium). The two warnings at the bottom are worth reading: a
sign change across a discontinuity does **not** guarantee a root, and failure
to converge is not proof that no real root exists.

## 5. Stopping settings reference

| Setting | Meaning |
| --- | --- |
| Precision | Base tolerance `1e-3` … `1e-12` used by any override left blank |
| Max iterations | Hard cap; reported as `max-iterations` with the best so far |
| Absolute step | Stop when `|xₙ − xₙ₋₁|` is below the tolerance (residual-verified) |
| Relative step | Same, scaled by `|xₙ|`, with a `1e-12` floor below which it is not reported |
| Residual | Stop when `|f(x)|` is below the tolerance (the primary, verified criterion) |
| Bracket | Bracketing methods only: stop when `b − a` is below the tolerance |

Termination reasons you can see: `converged-residual`, `converged-bracket`,
`converged-step`, `max-iterations`, `divergence`, `oscillation`,
`stagnation`, `numerical-failure`, `invalid-input`. Validation problems
(`no-sign-change`, `syntax-error`, `empty-expression`, `unsafe-function`,
`identical-points`, `zero-derivative`, …) arrive as `invalid-input` or
`numerical-failure` with the specific code in the message.

## 6. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Parse chip shows an error | The expression is invalid (e.g. `x^2 -`). Fix the syntax; nothing runs until it parses |
| `unsafe-function` | The expression used something outside the allowlist (e.g. `process.exit(1)`); only safe math is accepted |
| `no-sign-change` | The bracket ends have the same sign — pick an interval where `f` crosses zero |
| `complex-result` | The expression leaves the reals (e.g. `sqrt(x)` on negatives); the value is reported as `NaN` |
| Run stops at `max-iterations` | Raise the limit or loosen precision; the table keeps the partial trajectory |
| Run stops at `divergence`/`oscillation` | The iteration is not contracting from that start — change `x0`, `g`, or the method |
| Nothing happens on **Start** | The function has not parsed, or a field is invalid; read the notices panel |
| Port already in use | `PORT=8080 npm start` |
| Blank plots | Vendored files missing — confirm `vendor/mathjs/math.js` and `vendor/plotly/plotly.min.js` exist |
| Print shows the whole app | Printing uses a dedicated print stylesheet that isolates the report; if the report is empty, press **Print report** from the Export tab after a run |

## 7. Accessibility notes

- Tabs are real buttons with roving `tabindex`; arrow keys move between them
  and the selected panel is announced via `aria-selected`.
- Method selection is a labelled radio group; every input has a visible or
  screen-reader label.
- Run state and validation messages are live regions (`role="status"`).
- The layout is responsive down to ~390 px with no horizontal scrolling, and
  the theme choice is stored in the browser (`localStorage`) and restored on
  the next visit.
