# Rootwork — Interactive Root-Finding Algorithms Visualizer

CSE 4746, Project 01. A browser bench for watching five root-finding
algorithms iterate, one step at a time, with convergence analysis, a comparison
bench, exports, and an educational reference.

Everything numerical is hand-written. Libraries are used only for expression
parsing/differentiation (mathjs), plotting (Plotly), and reference values in
tests — never as algorithm substitutes. There is no `eval()` and no
`new Function()` anywhere; expressions are parsed with mathjs through a strict
AST allowlist.

## Features

- **Five algorithms, written by hand**: bisection, false position, fixed-point
  iteration, Newton–Raphson, secant — each a DOM-free generator that yields one
  record per step and can run to completion in Node.
- **Safe expression parsing**: syntax, domain, discontinuity (pole/jump vs.
  real root), and overflow reporting with a live parse chip; complex results
  become `NaN` with a `complex-result` error instead of crashing.
- **Interactive playback**: start, pause, resume, stop, reset, single-step,
  speed control, and zoom/pan on the plot. Fixed-point runs draw the cobweb
  diagram; bracketing runs draw the bracket; Newton draws the tangent.
- **Configurable stopping**: precision (`1e-3` … `1e-12`), max iterations, and
  per-tolerance overrides (absolute, relative, residual, bracket). Convergence
  is declared only after the candidate is residual-verified. The full reason
  set is reported: `converged-residual`, `converged-bracket`,
  `converged-step`, `max-iterations`, `divergence`, `oscillation`,
  `stagnation`, `numerical-failure`, `invalid-input`.
- **Live metrics**: step error, relative/percentage error, residual, function
  and derivative evaluation counts, elapsed time (excluding animation), true
  error and empirical convergence order when a reference root is known.
- **Convergence analysis**: approximation, error, residual, and bracket-width
  plots with a log-scale toggle that explains skipped non-positive values.
- **Comparison bench**: all five methods on one problem with one shared
  tolerance, configurable weighted cost (`1·f + 2·f′` by default), residual
  and true-error overlays, a sensitivity sweep heatmap, a repeated-root
  preset, and copy-to-bench.
- **Learn tab**: one section per method covering the mathematical foundation,
  iterative formula, geometric interpretation, assumptions, advantages,
  limitations, common failure cases, convergence order, and named science/
  engineering applications (Colebrook, Kepler, IRR, chemical equilibrium, …),
  plus the discontinuity and non-convergence warnings.
- **Results and export**: iteration table with method-specific columns,
  iteration CSV, comparison CSV, plot PNG, and a print-friendly report
  (browser print dialog → Save as PDF).
- **Run history**, light/dark theme, keyboard-friendly tabs, responsive
  layout down to phone widths.

## Quick start

Requirements: **Node.js 18+** and npm. No build step, no bundler, no framework.
The optional browser checks drive an installed **Chrome** or Chromium.

```bash
npm install     # mathjs for Node-side tests, playwright-core for browser checks
npm start       # serves http://127.0.0.1:4746
```

Then open <http://127.0.0.1:4746>. To use another port:

```bash
PORT=8080 npm start
```

If the port is taken the server says so and asks you to set `PORT`.

### Tests and validation report

```bash
npm test           # 106 unit tests (node:test + assert), no browser needed
npm run report     # 44-case validation suite → rewrites the table in docs/TEST_RESULTS.md
npm run test:browser  # 47 end-to-end checks in headless Chrome (optional)
```

`npm run report` prints every case (expected vs. actual, PASS/FAIL) and exits
non-zero if anything fails. The browser checks start their own server on a
free port and use an installed Chrome (set `PLAYWRIGHT_EXECUTABLE` to point at
a specific binary).

## 60-second example

1. `npm start`, open the app. The default problem is `f(x) = x^2 - 2` with
   bisection on `[1, 2]`.
2. Press **Start** — the iterate walks toward `√2` while the bracket halves
   each step. Watch the live metrics and the iteration table fill in.
3. Switch to **Newton**, press **Reset** then **Start**: quadratic convergence
   is visible in the error plot under *Convergence analysis*.
4. Open **Compare**, press **Copy main setup**, then **Run comparison** to see
   all five methods' iteration counts, initial conditions, costs, and empirical
   orders side by side.
5. Open **Export** and download the iteration CSV or the plot PNG, or press
   **Print report**.

## Project structure

```text
index.html            app shell (plain HTML, no templates)
server.js             dependency-free static server (node:http)
src/
  core/               DOM-free numerics: five algorithms, stopping rules,
                      metrics, records, result finalisation, comparison bench
  parser/             mathjs compile, strict AST allowlist, derivative modes,
                      discontinuity classification
  ui/                 tab shell, controls, plot, analysis, compare, learn,
                      report/export — presentation only
  styles/main.css     light/dark themes, responsive layout, print styles
vendor/               mathjs UMD build + plotly.js (pinned, committed)
tests/                node:test suites, testcases.json, run-report.js
tests/browser/        optional Playwright end-to-end checks (main, export, learn)
docs/                 DESIGN.md, USER_GUIDE.md, REPORT.md, TEST_RESULTS.md
```

The core never touches the DOM and runs under plain Node, which is why the
algorithms can be unit-tested exhaustively without a browser.

## Documentation

| Document | What it holds |
| --- | --- |
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | Installation and step-by-step walkthroughs |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Justification for every major decision, per phase |
| [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md) | Real test output, including the 44-case validation table |
| [`docs/REPORT.md`](docs/REPORT.md) | Project report: theory, design, implementation, experiments, results |
| [`planning.md`](planning.md) | Phase plan and acceptance checklist |

## Status

All required phases are complete and verified: 106/106 unit tests, 44/44
validation cases, and 47 browser checks (26 main + 9 export/report + 12 learn)
all passing, plus `npm start` serving the app with HTTP 200. Exact output
lives in `docs/TEST_RESULTS.md`. The optional advanced features listed in
`planning.md` (Brent's method, modified Newton, root isolation, fractal view)
were deferred as explicitly optional.
