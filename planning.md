# ROLE
You are a senior numerical-methods engineer and scientific-software developer. Build a complete, production-quality project called **"Interactive Root-Finding Algorithms Visualizer"** (course CSE 4746, Project 01, topic: Solution of Non-Linear Equations) in the current empty folder.

# WORKING RULES (follow strictly)
1. Work in PHASES (listed below). After each phase: run the tests, fix failures, then print a short status ("Phase N done: what works, what's next") before starting the next phase.
2. Never use a library as a substitute for the five required algorithms. Libraries are allowed ONLY for: expression parsing, differentiation, plotting, and reference validation.
3. NEVER use eval(), new Function() or any unrestricted execution of user input. Parse expressions only with math.js.
4. Keep algorithm code (core) completely separate from UI and plotting code. Core modules must have no DOM access and must run under Node.js.
5. Every function gets a short doc comment. Code must be readable and modular.
6. Do not claim something works unless you ran it. Show the real test output.
7. If a requirement is ambiguous, choose the mathematically safest interpretation and document the decision in docs/DESIGN.md.

# TECH STACK (fixed)
- Browser app: plain HTML + CSS + JavaScript (ES modules). No build step required; it must open via a simple static server (`npx serve` or `python -m http.server`) AND a single `npm start` command must work.
- math.js (parsing, symbolic derivative), Plotly.js (plots, zoom, pan, PNG export). Load from a CDN, or vendor them into /vendor so it works offline.
- Tests: Node.js with the built-in `node:test` + `assert` (no heavy framework).

# FOLDER STRUCTURE
```
/index.html
/package.json
/src
  /core        bisection.js falsePosition.js fixedPoint.js newton.js secant.js
               stopping.js metrics.js records.js index.js
  /parser      expression.js validate.js derivative.js
  /ui          app.js plots.js controls.js tables.js compare.js export.js education.js
  /styles      main.css
/tests         core.test.js parser.test.js testcases.json run-report.js
/docs          REPORT.md DESIGN.md USER_GUIDE.md TEST_RESULTS.md
/README.md
```

# ARCHITECTURE (important)
Every algorithm is a **generator function** that yields ONE iteration record per step, so the UI can implement start / pause / resume / stop / reset / manual step / speed control by just consuming the generator. Also provide a `runToEnd()` helper that consumes the generator for batch runs and benchmarking.

Uniform iteration record:
```
{ n, x, fx, absStepErr, relStepErr /*null if unavailable*/, pctErr,
  extra: { a, b, c, width, errBound }   // bisection / false position
       | { fprime, tangent: {x0,y0,slope} }   // newton
       | { x0, x1, secantLine }               // secant
       | { gx, cobweb: [...] },               // fixed point
  evals: { f, fprime }, status }
```
Unavailable quantities are `null` internally and displayed as "N/A" in the UI and CSV. Wrap f and f' in counters to count evaluations.

Final result object: `{ method, params, root, converged, terminationReason, iterations, history[], metrics{ evalsF, evalsFprime, timeMs, orderEstimate, orderMethodNote, trueError|null } }`

# PHASE 1: Parser and validation (Spec 2.1)
- Accept polynomial, rational, exponential, logarithmic, trigonometric and combined functions with a configurable plotting range.
- Safe parse and compile with math.js. Report syntax errors with a clear message.
- Sample f over the range to detect and report: NaN, Infinity, division by zero, undefined regions (e.g. ln(x) for x<=0), overflow, and likely discontinuities (huge jumps, sign flip with |f| blowing up).
- Derivative support: (1) symbolic via math.js, (2) numerical central difference with a sensible h, (3) user-supplied derivative text. Let the user choose the mode.
- Fixed-point: user supplies g(x). Also include a helper that suggests a few rearrangements x=g(x) for simple cases (optional).
- Tests: valid and invalid expressions (`2x+`, `1/0`, `log(-1)`, `sqrt(-1)`, empty string, malicious strings like `process.exit()`).

# PHASE 2: Core algorithms, written by hand (Spec 2.2, 2.3)
Implement as generators:
- **Bisection:** c=(a+b)/2. Pre-checks: f(a)*f(b)<0, endpoint roots (f(a)=0 or f(b)=0), continuity warning. Error bound (b-a)/2 for the current valid bracket. Report interval-width guarantee separately from the residual.
- **Regula Falsi:** c=(a*f(b)-b*f(a))/(f(b)-f(a)). Same pre-checks. Guard f(b)==f(a). Detect the "stuck endpoint" slow-convergence case and mention it in the status.
- **Fixed-Point:** x_{n+1}=g(x_n). Check |g'(x0)| numerically and WARN (do not silently block) if >= 1. Detect divergence (growing |x| or |step|), oscillation/2-cycles and non-finite values.
- **Newton-Raphson:** x_{n+1}=x_n - f/f'. Stop on |f'|<eps (near-zero derivative), non-finite update, or cycle detection (iterate repeats). Must correctly oscillate for x^3-2x+2 with x0=0 (0 -> 1 -> 0 ...) and report "oscillation/cycle detected".
- **Secant:** needs two initial points. Stop if denominator is near zero or the two points are equal.
All must guard against invalid updates and non-finite values and give a termination reason.

# PHASE 3: Stopping criteria and metrics (Spec 2.5, 2.6)
`stopping.js` is shared. Configurable: absolute step tol (1e-6), relative step tol (1e-6), residual tol (1e-6), max iterations (100), numerical precision (double).
- Formulas: abs err |xn-xn-1|; rel err |xn-xn-1|/|xn| (null if |xn| is too small); percentage = 100*rel; residual |f(xn)|; bisection bound (b-a)/2.
- RULE: after a small step, VERIFY the residual before declaring convergence. If the step is tiny but the residual is large, report "stagnation / false convergence" not success.
- Termination reasons (exact set): `converged-residual`, `converged-bracket`, `converged-step`, `max-iterations`, `divergence`, `oscillation`, `stagnation`, `numerical-failure`, `invalid-input`.
- `metrics.js`: f and f' evaluation counts, compute time via performance.now() around the algorithm only (exclude animation), true error when a reference root exists (analytic root or a high-precision reference), and an empirical convergence-order estimate p ~ ln(e_{n+1}/e_n)/ln(e_n/e_{n-1}) with a documented method and limitations (noisy near machine precision, unreliable for repeated roots, needs a reference root).

# PHASE 4: Unit tests for the core (before any UI)
Using `node:test`, test every algorithm on the 10 required functions (below), verifying converged roots against known values, termination reasons, and edge cases (zero derivative, no sign change, 1/x false bracket, repeated root). Run them and fix all failures before the UI.

# PHASE 5: Interactive UI and visualization (Spec 2.4)
Layout: left control panel, center main plot, below it a row of analysis plots, then a tabbed area (Iteration Table | Compare | Learn | Export). Clean, responsive, readable design, with light and dark mode support.
- Inputs: f(x) text, plot range, method selector, method-specific inputs (a,b | x0 + derivative mode | x0,x1 | x0 + g(x)), tolerances and max iterations. Show friendly validation errors inline.
- Main plot (Plotly): labeled axes, f(x) curve, y=0 line, initial guesses, interval boundaries, successive approximations with numbering, and per-method overlays:
  - Bisection: shaded interval + midpoint line, interval shrinking each step.
  - False Position: chord + its x-intercept, bracket update.
  - Newton: tangent line at each iterate.
  - Secant: secant line through the last two points.
  - Fixed-Point: cobweb diagram (y=g(x), y=x, staircase path).
- Controls: Start, Pause, Resume, Stop, Reset, manual Step (and Step Back if easy), animation speed slider, zoom and pan (Plotly). "New Run" keeps previous results in a Run History list; the user can select past runs to view or compare.
- Analysis plots vs iteration number: approximation, error, residual, and interval width (bracketing methods). Log-scale toggle with safe handling of zero values (clip to a tiny epsilon or skip, and show a note).
- Show live metrics panel: iteration count, current errors, residual, eval counts, time, termination status and reason.

# PHASE 6: Comparison mode (Spec 2.7)
- Run all five methods side by side on the SAME function, SAME target root, SAME precision and comparable stopping criteria; record each method's initial conditions.
- Results table: method, initial conditions, final root, iterations, residual, true error (if available), f evals, f' evals, time, order estimate, termination reason.
- Overlay plot: error vs iteration for all methods (log scale).
- Cost comparison must NOT rely on iteration count alone: show a weighted-cost view (total function and derivative evaluations, with a configurable derivative cost weight).
- Sensitivity experiment: sweep initial guesses over a range and show which methods converge to which root (e.g. a heatmap or colored strip).
- Behavior near repeated roots section using (x-2)^2.

# PHASE 7: Results and export (Spec 2.8)
- Report view: input function, selected methods, initial conditions, tolerances, final approximation, termination status, iteration history, performance metrics, comparative graphs.
- Iteration table columns: n, x_n, f(x_n), absolute step error, relative step error, plus method-specific columns (a, b, c, width | f'(x) | x_{n-1} | g(x)). Mark unavailable as "N/A".
- Export CSV (iteration table + a summary CSV for comparisons) and PNG for graphs (Plotly.downloadImage). Optional: print-friendly report page for PDF.

# PHASE 8: Educational support (Spec 2.9)
An "Learn" tab with one section per method: mathematical foundation, iterative formula, geometric interpretation, assumptions, advantages, limitations, common failure cases, convergence order, and 1-2 applications in science and engineering (e.g. Colebrook friction factor, orbital Kepler equation, IRR in finance, chemical equilibrium). Include the continuity warning: a sign change across a discontinuity does NOT guarantee a root, and the point that failure to converge is not proof that no real root exists.

# PHASE 9: Required test suite and validation (Spec 4)
Create `tests/testcases.json` and `tests/run-report.js` that run ALL of these and write `docs/TEST_RESULTS.md` as a table: function | method | initial conditions | expected outcome | actual outcome | pass/fail.
1. x^3 - x - 2 (standard; root about 1.5213797)
2. x^2 - 2 (roots +-sqrt(2))
3. cos(x) - x (root about 0.7390851)
4. exp(-x) - x (root about 0.5671433)
5. ln(x) + x - 2 (domain restriction; root about 1.5571456)
6. (x-2)^2 (repeated root, no sign change: bracketing methods must reject; Newton/secant converge slowly, demonstrate linear order)
7. x^3 - 6x^2 + 11x - 6 (roots 1, 2, 3; show the initial guess selects the root)
8. x^2 + 1 (no real roots; methods must fail gracefully, and note that failure is not proof of no root)
9. 1/x (discontinuity; sign change at 0 but no root; must warn about false bracketing)
10. x^3 - 2x + 2 with Newton x0 = 0 (oscillation 0 <-> 1, must be detected)
Also test: different tolerances (1e-3 to 1e-12), small iteration limits, near-zero derivatives, invalid expressions, different intervals and initial guesses. Record expected vs actual honestly, including any failures and why.

# PHASE 10: Optional advanced features (do after everything above is stable; each in its own module)
- Brent's method, implemented by hand and included in the comparison.
- Modified Newton for repeated roots (x - m*f/f'), with an automatic multiplicity estimate.
- Automatic root isolation (scan for sign changes, filter out discontinuities) with a "find all roots in range" button.
- If time permits: Newton fractal / convergence basin view for complex polynomials.

# PHASE 11: Documentation (deliverables)
- `README.md`: overview, features, quick start.
- `docs/USER_GUIDE.md`: installation and step-by-step operating instructions with example walkthroughs.
- `docs/DESIGN.md`: justify every major decision (browser app, generators, math.js for safe parsing, Plotly, separation of core and UI, counters for cost, null for unavailable values, stopping rule choices).
- `docs/REPORT.md`: project report with theory, design, implementation, experiments, results, discussion, limitations, conclusion. Use the real test results, not invented ones.

# FINAL ACCEPTANCE CHECKLIST (verify and print at the end)
- [x] All five algorithms implemented by hand, no library substitutes
- [x] Safe parsing, no eval, with syntax/domain/discontinuity/overflow reporting
- [x] Animated visualization for each method with the correct overlays (incl. cobweb)
- [x] Start/pause/resume/stop/reset/step/speed/zoom/pan + run history
- [x] Configurable tolerances and max iterations; the full list of termination reasons
- [x] Residual verified before declaring convergence
- [x] Metrics: errors, residual, eval counts, time (excluding animation), true error, order estimate
- [x] Comparison mode with weighted cost and sensitivity analysis
- [x] CSV + PNG export
- [x] Educational tab
- [x] All 10 test cases run with a TEST_RESULTS.md table
- [x] Docs: README, USER_GUIDE, DESIGN, REPORT
- [x] `npm test` passes and `npm start` opens the app

Start with Phase 1 now. Before writing code, print a short plan of the files you will create for that phase.