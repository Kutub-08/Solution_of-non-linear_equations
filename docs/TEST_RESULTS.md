# Test Results

This document records real, executed results. It is updated at the end of each
phase; a phase is only marked complete when the commands below were actually run
on the current tree.

Environment: Windows, Node.js **v24.11.0**, mathjs **15.3.0**, Plotly
**4.3.1**, Chromium driven by Playwright **1.65.2** (system Chrome build).

---

## Phase 1 — Parser and validation

`npm test` runs `node --test "tests/**/*.test.js"`. Phase 1 contributes 34
`node:test` cases covering:

- allowed and rejected AST nodes, assignments, function definitions, property
  access, arrays, objects, units, and unknown functions/symbols;
- `ln` → `log` rewriting, unicode normalization (`− × ÷ π`), length/depth limits;
- real/complex/NaN/Infinity evaluation reporting;
- parse failures and `analyzeFunction` sampling, sign-change classification,
  poles, jumps, and range validation;
- symbolic, numeric, and user derivatives, plus fixed-point suggestions.

Result: **34/34 passing.**

## Phase 2 — Core algorithms

Phase 2 adds 30 `node:test` cases covering all five methods:

- bisection on `x^2 - 2`, endpoint roots, and no-sign-change rejection;
- false position on `x^3 - x - 2`, including clamping behavior;
- fixed point on `g(x) = cos(x)`, a 2-cycle, and divergence;
- Newton with symbolic and user derivatives, zero derivative, and the required
  `f(x) = x^3 - 2x + 2`, `x0 = 0` → `0 ↔ 1` **oscillation**;
- secant convergence and identical-point rejection;
- `max-iterations`, `1/x` and `tan(x)` residual verification, stagnation,
  repeated roots, null step metrics, invalid stopping, and empirical order;
- direct plain-function calls and step-by-step generator consumption.

Result: **64/64 cumulative passing** (34 parser + 30 core).

## Phase 3 — Static shell, server, and browser wiring

### Node tests

Command:

```text
npm test
```

Result (current tree):

```text
ℹ tests 72
ℹ suites 0
ℹ pass 72
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 5635.2
```

The 8 additional tests are the server suite: one parent test with seven
subtests proving `/` serves `index.html`, ES modules use a JavaScript MIME type,
vendored mathjs and Plotly are served, missing files are `404`, encoded path
traversal is `403`, unsupported methods are `405` with `Allow: GET, HEAD`, and
`HEAD` returns no body.

### Browser checks

The real page was served by `startServer()` on an ephemeral port and driven in
Chromium. **16/16 checks passed:**

1. five methods are rendered;
2. the initial function parses and the Plotly plot draws;
3. Step advances exactly one iteration at a time;
4. Start, Pause, Resume, and Step behave correctly;
5. bisection runs to a converged result (ledger and gauge agree);
6. CSV export downloads a full ledger with the expected header;
7. PNG export downloads a real image larger than 5 KB;
8. Reset clears the run and returns the engine to `ready`;
9. Newton reproduces the `0 ↔ 1` oscillation and reports it in the last row;
10. fixed point auto-suggests a stable `g`, switches the plot title to `g(x)`,
    and converges;
11. a completed run lands in recent history and can be restored;
12. the theme toggle switches light/dark and survives a plot redraw;
13. Learn and Compare tabs activate, and arrow-key tab navigation works;
14. Stop ends a running run and keeps the iterations already shown;
15. the 390 px mobile layout has no horizontal overflow;
16. no uncaught page errors and no application console errors.

Final line:

```text
ALL BROWSER CHECKS PASSED
```

Environment caveat: the office Chrome install force-loads an ad-blocking
extension that requests `filtering.adblock360.com`. Its three certificate
failures (`ERR_CERT_DATE_INVALID`) appear in the browser console even with
`--disable-extensions`. They are not made by the page: every request the app
makes is same-origin, and the check reports no application request failures, no
page errors, and no other console errors. The browser harness was a temporary
external script; the repository ships the Node test suite.

## Phase 4 — Core unit-test baseline

Phase 4 is the verification pass for the parser and the five algorithms. Its
baseline is the 64 parser/core cases described under Phases 1 and 2; they run
under the same `npm test` command and stayed green while the UI was added. No
algorithm behavior was changed in this phase.

## Phase 5 — Convergence analysis and live metrics

### Node tests

Command:

```text
npm test
```

Result (current tree):

```text
ℹ tests 85
ℹ suites 0
ℹ pass 85
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2277.321
```

The 5 new tests cover the pure analysis-series preparation:

- linear series keep zero values and skip unavailable ones;
- log series omit non-positive values and report how many were omitted;
- open methods (Newton/secant/fixed point) expose no interval-width series;
- interval width falls back to stored bracket endpoints;
- an empty run returns an explanatory note instead of a broken series.

### Browser checks

The same served page was re-driven in Chromium. **25/25 checks passed.** All
earlier checks still pass, and Phase 5 adds four checks:

- the analysis row draws approximation, step-error, residual, and interval width
  charts for bisection;
- the log toggle switches error/residual/width to log axes while the
  approximation axis stays linear;
- live metrics show relative and percentage step error, `f`/`f′` evaluation
  counts, compute time, and the termination reason;
- specific tolerance inputs are accepted, a looser tolerance stops the run
  earlier, and clearing the fields restores the shared precision.

Final line:

```text
ALL BROWSER CHECKS PASSED
```

## Phase 6 — Comparison bench

This bench was implemented early, after the Phase 3 shell and before Phase 5.
The standalone verification below records that checkpoint; the current suite
also includes the Phase 5 tests above.

### Node tests

Command:

```text
npm test
```

Result at the standalone comparison checkpoint:

```text
ℹ tests 80
ℹ suites 0
ℹ pass 80
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2865.7345
```

The 8 comparison tests cover:

- all five methods run on one shared function, tolerance, and reference root,
  with finite weighted cost and records;
- automatic `g(x)` resolution when no fixed-point function is supplied;
- weighted cost `1·f + 2·f′` and custom weights;
- the starting-point sweep translating the bracket with `x0` without mutating
  the setup, plus rejection of empty/non-finite values;
- the `(x - 2)^2` preset: bracket methods report `no-sign-change`, Newton
  converges below quadratic order, and the generated explanation mentions the
  missing sign change and the residual/true-error gap;
- an invalid function failing before any method runs;
- a missing rearrangement failing only fixed point while the other methods stay
  comparable.

### Browser checks

At the standalone checkpoint the same served page was re-driven in Chromium.
**21/21 checks passed**; the 16 Phase 3 checks still passed, and five comparison
checks were added:

17. the comparison bench renders a five-row table plus residual and cost plots;
18. the sensitivity sweep draws a convergence heatmap;
19. the repeated-root preset shows the `no-sign-change` rows and the generated
    explanation;
20. a parse error is reported without breaking the panel, and a corrected
    function re-runs;
21. comparison charts redraw when the theme changes.

The mobile check also visits the Compare tab at 390 px and confirms there is no
horizontal overflow and the Run button stays visible. Final line:

```text
ALL BROWSER CHECKS PASSED
```

## Phase 7 — Results, report, and export

### Node tests

Command:

```text
npm test
```

Result (current tree):

```text
ℹ tests 96
ℹ suites 0
ℹ pass 96
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2724.801
```

The 11 new tests cover:

- method-specific column mapping for all five methods, including `null` for an
  unavailable value;
- iteration CSV columns for `a`, `b`, `c`, `width`, the method label, initial
  conditions, and resolved tolerances;
- fixed-point CSV labels `g_x_minus_x` instead of `f_x`;
- unavailable step errors becoming empty CSV fields rather than zero;
- a real comparison summary CSV with five method rows, shared precision, initial
  conditions, fields, and cost weights;
- a failed comparison still producing a valid header-only CSV;
- initial-condition wording for every method, including `N/A` for an unknown
  method;
- stopping rows preserving `N/A` for unspecified tolerances;
- a complete report model with the run, comparison, status, metrics, and
  iteration records;
- an empty report model that does not invent a result or comparison;
- the export-panel summary for both an empty and a populated ledger.

### Browser checks

The served page was re-driven in Chromium. The existing end-to-end suite still
passes **25/25** checks. A separate Phase 7 suite passes **9/9**:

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
```

These checks exercise the actual DOM and downloads, not just the pure builders.
The report showed the current bisection setup (`a = 1 · b = 2`), the resolved
tolerances, `converged · residual`, 27 iterations, `f`/`f′` evaluation counts and
time, the method-specific ledger, and the current-run error/residual chart. After
a comparison run it showed the five-method table and both comparative charts.
Both CSV downloads were read back from disk and their headers and rows were
checked. The print-media check confirmed that the bench, export controls, and
other panels are hidden while the report remains visible, and the print-button
check confirmed that it returns to the Export tab and calls `window.print()`.

Final lines:

```text
ALL BROWSER CHECKS PASSED
ALL PHASE 7 BROWSER CHECKS PASSED
```

## Phase 8 — Educational support

### Node tests

Command:

```text
npm test
```

Result (current tree):

```text
ℹ tests 104
ℹ suites 0
ℹ pass 104
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4557.774
```

The 8 new tests in `tests/learnContent.test.js` cover:

- the subsection contract: exactly the nine required keys, in specification
  order, each with a label;
- one complete lesson per catalogue method, in catalogue order, with the text
  keys (`formula`, `foundation`, `geometry`, `order`, `needs`) non-trivial and
  the list keys (`assumptions`, `advantages`, `limitations`, `failures`) holding
  at least three substantive items;
- 1–2 applications per method, each with a title and text longer than 40
  characters;
- the specification's named domains appearing somewhere in the catalogue:
  `colebrook`, `kepler`, `internal rate of return`, `chemical equilibrium`;
- both required warnings, with their exact claims: a sign change across a
  discontinuity does **NOT** guarantee a root (using `1/x`), and failure to
  converge is not proof that no real root exists (using `x^2 + 1`);
- an unknown method id falling back to the complete default lesson;
- lesson labels composing from the shared method catalogue, so a renamed method
  cannot desynchronise the two;
- advantages and failure cases being distinct content, not a restatement of
  the limitations list.

### Browser checks

The served page was re-driven in Chromium. The existing end-to-end suite still
passes **25/25** checks (including the original Learn-tab activation check), and
the Phase 7 suite still passes **9/9**. A separate Phase 8 suite passes
**12/12**:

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
ok  no uncaught page errors or app console errors
```

These checks read the live DOM, not the data module: all five method cards are
present with the nine subsection headings in order, no subsection is a
placeholder (each is checked for at least 40 characters of body text), the ten
application titles are named problems, both warnings carry their required
claims, exactly one card and one nav link are active, and the highlight follows
the method chosen on the bench. The build-once check confirms that stepping a
run does not rebuild the five cards.

One real defect was found and fixed here: the method cards are grid items, and
the default `auto` track sized itself to the `nowrap` iteration formula's
min-content width, so at 390 px the page overflowed by 615 px. The track is now
`minmax(0, 1fr)` with `min-width: 0` on the card, so wide formulas scroll
inside their own box. The overflow measurement also has to wait for Plotly's
`ResizeObserver` to reflow after a viewport change; measured immediately it
reports a transient 615 px that settles to 0 within 400 ms.

Final lines:

```text
ALL BROWSER CHECKS PASSED
ALL PHASE 7 BROWSER CHECKS PASSED
ALL PHASE 8 BROWSER CHECKS PASSED
```

## Required scenario spot-checks

| Scenario | Expected | Observed |
| --- | --- | --- |
| Bisection, `x^2 - 2`, `[1, 2]` | converges to `√2` | converged, residual-verified |
| False position, `x^3 - x - 2`, `[1, 2]` | converges | converged |
| Fixed point, `g = cos(x)`, `x0 = 1` | converges | converged |
| Newton, `x^2 - 2`, `x0 = 1.5` | converges quadratically | converged |
| Secant, `x^2 - 2`, `x0 = 1, x1 = 2` | converges | converged |
| Newton, `x^3 - 2x + 2`, `x0 = 0` | `oscillation` | `oscillation` (`0 ↔ 1`) |
| Newton, `1/x` | not declared a root | `divergence` |
| Bisection, `1/x`, `[-1, 1]` | not declared a root | `numerical-failure` |
| Bisection, `(x - 2)^2`, `[1, 3]` | no sign change | `no-sign-change` |
| Newton, repeated root | linear, not quadratic | lower empirical order reported |

These are covered by the automated suite and were also independently audited in
Phase 2 (43 runs across all five methods and the ten required functions, zero
invariant problems).

---

## Known limitations at the current checkpoint

- The analysis plots show step error, residual, and bracket width. True error is
  still only available through the comparison bench, where a reference root can
  be supplied.
- On a log axis, zero and negative values are omitted and counted in the note;
  the linear view keeps zeros so a converged step can still be inspected.
- The four analysis charts are independent of the main plot's zoom and pan.
- The comparison bench compares the five core methods only; the optional Brent
  method is not part of the comparison set.
- The sensitivity sweep reports a binary converged/failed outcome and caps at 21
  positions; it is a diagnostic, not a performance benchmark.
- The report prints through the browser's print dialog. It does not generate a
  PDF file directly, so the user chooses "Save as PDF" in that dialog.
- The report's comparison section appears only after the Compare tab has run a
  comparison. Without a reference root, true error and empirical order stay
  `N/A`.
- The report shows the current run and the latest cached comparison, not every
  entry in recent history.
- CSV cells use raw numbers and empty fields for unavailable values; the UI uses
  `N/A` for the same missing values.
- Run history is in memory only; reloading the page clears it.
- The browser harness is not part of `npm test`, so `npm test` stays dependency
  free and fast.

## Required validation suite (Phase 9)

The suite below is generated: `npm run report` executes every case in
`tests/testcases.json` through the same `runMethod` API the UI calls, evaluates
each expectation, and rewrites only the block between the
`phase9-suite` markers. Earlier phase notes in this file are untouched by
regeneration.

Expectations come in three kinds: `root` (must converge within `absTol` of the
supplied true root, optionally with an upper bound on empirical order), `fails`
(must not converge, optionally with a specific termination reason or error
code), and `safe` (must never converge to a wrong root — it may converge
correctly or fail honestly). The 44 cases cover the specification's required
scenarios plus tolerance, iteration-limit, derivative, invalid-input, and
interval/guess variations.

<!-- phase9-suite:begin -->
Generated by `tests/run-report.js` from `tests/testcases.json`.

**Result: 44/44 passed.**

### Required scenarios (specification 4)

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| R01 | f(x) = x^3 - x - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-bracket, x = 1.52137970552, \|err\| = 1.28608346195e-9, order ~ 1.158, 28 it | PASS |
| R02 | f(x) = x^3 - x - 2 | false-position | a = 1, b = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-step, x = 1.52137970631, \|err\| = 4.92202723024e-10, order ~ 1.000, 17 it | PASS |
| R03 | f(x) = x^3 - x - 2 | newton | x0 = 1 | converged, \|x - trueRoot\| <= 0.000001 | converged-step, x = 1.5213797068, \|err\| = 0, order ~ 1.957, 6 it | PASS |
| R04 | f(x) = x^3 - x - 2 | secant | x0 = 1; x1 = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 1.52137970798, \|err\| = 1.1803040767e-9, order ~ 1.627, 6 it | PASS |
| R05 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 1.41421356052, \|err\| = 1.85149251486e-9, order ~ 1.209, 27 it | PASS |
| R06 | f(x) = x^2 - 2 | bisection | a = -2, b = -1 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = -1.41421356052, \|err\| = 1.85149251486e-9, order ~ 1.209, 27 it | PASS |
| R07 | f(x) = x^2 - 2 | newton | x0 = 1 | converged, \|x - trueRoot\| <= 1e-8 | converged-residual, x = 1.41421356237, \|err\| = 1.59472435257e-12, order ~ 2.000, 4 it | PASS |
| R08 | g(x) = cos(x) | fixed-point | x0 = 1 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 0.739085128121, \|err\| = 5.09404685101e-9, order ~ 1.000, 45 it | PASS |
| R09 | f(x) = cos(x) - x | bisection | a = 0, b = 1 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 0.739085137844, \|err\| = 4.62892502107e-9, order ~ 1.337, 24 it | PASS |
| R10 | f(x) = exp(-x) - x | secant | x0 = 0; x1 = 1 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 0.56714329041, \|err\| = 3.19068238497e-9, order ~ 1.590, 5 it | PASS |
| R11 | f(x) = exp(-x) - x | bisection | a = 0, b = 1 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 0.567143291235, \|err\| = 2.36541686238e-9, order ~ 1.062, 25 it | PASS |
| R12 | f(x) = ln(x) + x - 2 | bisection | a = 1, b = 3 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 1.55714559555, \|err\| = 3.53799856079e-9, order ~ 1.346, 22 it | PASS |
| R13 | f(x) = ln(x) + x - 2 | newton | x0 = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 1.55714559872, \|err\| = 3.68881813984e-10, order ~ 1.955, 3 it | PASS |
| R14 | f(x) = (x - 2)^2 | bisection | a = 1, b = 3 | fails (no-sign-change) | invalid-input, x = n/a, 0 it, code no-sign-change | PASS |
| R15 | f(x) = (x - 2)^2 | newton | x0 = 1 | converged, \|x - trueRoot\| <= 0.000005, empirical order <= 1.6 | converged-residual, x = 1.99999904633, \|err\| = 9.53674316406e-7, order ~ 1.000, 20 it | PASS |
| R16 | f(x) = (x - 2)^2 | secant | x0 = 1; x1 = 2.5 | converged, \|x - trueRoot\| <= 0.000005, empirical order <= 1.9 | converged-residual, x = 2.00000086968, \|err\| = 8.69677897253e-7, order ~ 1.000, 29 it | PASS |
| R17 | f(x) = x^3 - 6x^2 + 11x - 6 | newton | x0 = 0.5 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 0.999999999985, \|err\| = 1.50633949758e-11, order ~ 1.978, 5 it | PASS |
| R18 | f(x) = x^3 - 6x^2 + 11x - 6 | newton | x0 = 1.8 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 2, \|err\| = 1.33226762955e-15, order ~ 3.131, 3 it | PASS |
| R19 | f(x) = x^3 - 6x^2 + 11x - 6 | newton | x0 = 4 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 3, \|err\| = 2.28972396599e-12, order ~ 1.983, 6 it | PASS |
| R20 | f(x) = x^2 + 1 | bisection | a = -1, b = 1 | fails without claiming a root | invalid-input, x = n/a, 0 it, code no-sign-change | PASS |
| R21 | f(x) = x^2 + 1 | newton | x0 = 1 | fails without claiming a root | numerical-failure, x = 0, 2 it, code zero-derivative | PASS |
| R22 | f(x) = 1/x | bisection | a = -1, b = 1 | fails without claiming a root | numerical-failure, x = 0, 1 it, code non-finite-residual | PASS |
| R23 | f(x) = 1/x | newton | x0 = 1 | fails (divergence) | divergence, x = 1099511627780, 40 it | PASS |
| R24 | f(x) = x^3 - 2x + 2 | newton | x0 = 0 | fails (oscillation) | oscillation, x = 0, 2 it | PASS |

### Tolerance variations

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| T01 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 0.002 | converged-residual, x = 1.4140625, \|err\| = 0.000151062373095, order ~ 2.059, 7 it | PASS |
| T02 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 0.000002 | converged-bracket, x = 1.41421365738, \|err\| = 9.50060552452e-8, order ~ 1.209, 21 it | PASS |
| T03 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 2e-9 | converged-residual, x = 1.41421356238, \|err\| = 1.11526343716e-11, order ~ 1.209, 29 it | PASS |
| T04 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | converged, \|x - trueRoot\| <= 2e-12 | converged-residual, x = 1.41421356237, \|err\| = 2.38697950294e-13, order ~ 1.081, 38 it | PASS |
| T05 | f(x) = x^2 - 2 | newton | x0 = 1.5 | converged, \|x - trueRoot\| <= 1e-10 | converged-residual, x = 1.41421356237, \|err\| = 0, order ~ 2.000, 4 it | PASS |

### Iteration-limit variations

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| L01 | f(x) = x^2 - 2 | bisection | a = 1, b = 2 | fails (max-iterations) | max-iterations, x = 1.375, 3 it | PASS |
| L02 | f(x) = x^3 - x - 2 | secant | x0 = 1; x1 = 2 | fails (max-iterations) | max-iterations, x = 1.46268656716, 2 it | PASS |

### Derivative behavior

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| D01 | f(x) = x^3 - 1 | newton | x0 = 0 | fails without claiming a root | numerical-failure, x = 0, 1 it, code zero-derivative | PASS |
| D02 | f(x) = x^3 - 1 | newton | x0 = 0.000001 | no wrong root (converged within 0.000001, or failed safely) | converged-residual, x = 1.00000000079, \|err\| = 7.85527642932e-10, order ~ 1.812, 70 it | PASS |
| D03 | g(x) = x^3 + 1 | fixed-point | x0 = 1 | fails without claiming a root | divergence, x = 5.88715871623e+25, 5 it | PASS |

### Invalid and rejected inputs

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| I01 | f(x) = x^2 - | bisection | a = 1, b = 2 | fails (invalid-input) | invalid-input, x = n/a, 0 it, code syntax-error | PASS |
| I02 | f(x) = | newton | x0 = 1 | fails (invalid-input) | invalid-input, x = n/a, 0 it, code empty-expression | PASS |
| I03 | f(x) = process.exit(1) | bisection | a = 1, b = 2 | fails (invalid-input) | invalid-input, x = n/a, 0 it, code unsafe-function | PASS |
| I04 | f(x) = x^2 + 4 | bisection | a = -1, b = 2 | fails (no-sign-change) | invalid-input, x = n/a, 0 it, code no-sign-change | PASS |
| I05 | f(x) = x^2 - 2 | secant | x0 = 1; x1 = 1 | fails without claiming a root | invalid-input, x = n/a, 0 it, code identical-points | PASS |

### Different roots by interval or guess

| ID | Function | Method | Initial conditions | Expected | Actual | Pass |
| --- | --- | --- | --- | --- | --- | --- |
| G01 | f(x) = x^2 - 2 | bisection | a = 0, b = 2 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = 1.41421356052, \|err\| = 1.85149251486e-9, order ~ 1.209, 28 it | PASS |
| G02 | f(x) = x^2 - 2 | bisection | a = -2, b = 0 | converged, \|x - trueRoot\| <= 0.000001 | converged-residual, x = -1.41421356052, \|err\| = 1.85149251486e-9, order ~ 1.209, 28 it | PASS |
| G03 | f(x) = x^2 - 2 | newton | x0 = 0.5 | converged, \|x - trueRoot\| <= 1e-8 | converged-residual, x = 1.41421356237, \|err\| = 0, order ~ 1.967, 6 it | PASS |
| G04 | f(x) = x^2 - 2 | newton | x0 = -0.5 | converged, \|x - trueRoot\| <= 1e-8 | converged-residual, x = -1.41421356237, \|err\| = 0, order ~ 1.967, 6 it | PASS |
| G05 | f(x) = x^2 - 2 | secant | x0 = 2; x1 = 3 | converged, \|x - trueRoot\| <= 1e-8 | converged-residual, x = 1.41421356238, \|err\| = 3.52540219239e-12, order ~ 1.731, 6 it | PASS |

<!-- phase9-suite:end -->

## Phase 10 - Documentation (README, user guide)

Documentation-only phase: `README.md` and `docs/USER_GUIDE.md` were written,
and every behavioural claim was checked against the source before being
written down - tab arrow-key handling, history restore, `localStorage` theme
persistence, `copyMainSetup` clearing (not copying) the true-root field, and
`src/parser/` as the home of parsing and discontinuity classification.

Verification after the changes (all rerun, not carried over):

```text
npm test        -> tests 104 / pass 104 / fail 0
npm run report  -> 44/44 passed, exit 0, one marker pair (idempotent)
syntax sweep    -> failures=0 across src, tests, server.js
docs sanity     -> docs non-empty, no placeholders
browser suites  -> ALL BROWSER CHECKS PASSED
                  ALL PHASE 7 BROWSER CHECKS PASSED
                  ALL PHASE 8 BROWSER CHECKS PASSED
```

## Phase 11 - Documentation (project report) and final acceptance

`docs/REPORT.md` was written using only numbers from this file and live runs:
theory, design, implementation, testing strategy, experiments, results,
discussion, limitations, conclusion. Two probes fed it real data - the
comparison bench on `x^2 - 2` (bisection 27 it / cost 31.0, false position
11 it / 15.0, fixed point 3 it / 6.0, newton 3 it / 12.0, secant 5 it / 9.0)
and an `eval`/`new Function` scan whose only hit is the test asserting
`eval("1+1")` is rejected as `unsafe-function`.

Final verification (rerun after the report landed):

```text
npm test        -> tests 104 / pass 104 / fail 0
npm run report  -> 44/44 passed, exit 0
syntax sweep    -> failures=0 across src, tests, server.js
npm start       -> HTTP 200, title "Rootwork", vendor plotly 200, app module 200
docs            -> README, USER_GUIDE, DESIGN, REPORT, TEST_RESULTS all present
```

Final acceptance checklist (from `planning.md`) is printed in the Phase 11
summary of `docs/DESIGN.md` §11.

## Post-acceptance conformance polish (weighted-cost inputs, error overlay, stuck endpoint)

Three spec-letter gaps were closed, each with new unit tests (104 -> 106):

1. **Configurable weighted cost.** `runComparison` now accepts
   `weights: { f, fprime }` (resolved by `resolveCostWeights`, which falls
   back to 1/2 for blank or negative inputs); the Compare tab gained two
   number inputs and the cost-bar title echoes the active weights.
2. **True-error overlay.** A third comparison chart plots `|x - root|` vs
   iteration on a log axis whenever a reference root is supplied, and stays
   hidden when none is (unknown error is never plotted).
3. **Stuck-endpoint note.** False position flags a retained endpoint when the
   hold lasts >= 5 consecutive updates, the held |f| dwarfs the moving side's
   residual by >= 1e3, and the run has already used 2x the bisection budget
   `2*log2(width/precision)` - i.e. genuinely slower than halving. The note
   rides on `result.message`, `metadata.stuck`, and `record.extra.stuck`.

The first detector draft fired on every run (all regula-falsi runs end
one-sided); a probe over 19 bracket/tolerance combinations showed only the
iteration-budget term separates slow from healthy, so the rule was rewritten
around it: 0 flags on the 14 healthy combinations, and 3 flags among the 5
deliberately slow candidates (`x^5 - x - 1` at 1e-8/1e-10/1e-12: 70/87/104
iterations vs bisection budgets of 27/34/41). The other two candidates
(`exp(x) - 6x` on [0,1], `x^4 - 100x^2 + 1` on [1,10]) converged in 7 and 5
iterations and correctly stayed unflagged.

`planning.md`'s 13-item final acceptance checklist is now ticked.

Verification (rerun after all changes):

```text
npm test        -> tests 106 / pass 106 / fail 0
npm run report  -> 44/44 passed, exit 0
syntax sweep    -> failures=0 across src, tests, server.js
browser suites  -> ALL BROWSER CHECKS PASSED (25)
                  ALL PHASE 7 BROWSER CHECKS PASSED (9)
                  ALL PHASE 8 BROWSER CHECKS PASSED (12)
feature probe   -> cost title "Weighted cost . f = 1, f' = 2" -> "f = 2, f' = 5",
                  Newton cost 12 -> 27 with identical eval counts (6f + 3f')
                  error plot: 5 traces with a reference root, hidden without one
                  stuck note in run message: "right endpoint has not moved for
                  67 iterations and |f| there stays 2.90e+1"
                  page/console errors: none
npm start       -> HTTP 200 (background banner: Rootwork at 127.0.0.1:4746)
```

## Second polish - comparison-table completeness and a reproducible browser suite

Three gaps from the post-acceptance audit were closed:

1. **The comparison table now shows initial conditions and time** (Phase 6
   requires both). Rows already carried `initial` and `elapsedMs` and the
   comparison CSV already exported them; only the DOM table omitted them. The
   table now has 12 columns: method, initial, status, n, root, residual,
   true err, order, f evals, f' evals, cost, time. A new browser check asserts
   the headers plus `[1, 2]` for bisection and `x0 = 1.5` for Newton.
2. **The browser checks live in the repository.** `tests/browser/` holds
   `harness.mjs` (server start + Chrome launcher), the three suites (renamed
   `main.mjs`, `export-report.mjs`, `learn.mjs`), and `run.mjs`; package.json
   gained `"test:browser"`. Playwright is a dev-only `playwright-core@1.65.2`
   dependency (no browser download); the launcher prefers the Playwright
   `chrome` channel, then common Chrome paths, and honours
   `PLAYWRIGHT_EXECUTABLE`. `npm test` still runs only `node:test`.
3. **Documentation corrections.** "Copy setup" -> "Copy main setup" in README
   and USER_GUIDE (matching the real button label); the mojibake `?` before
   "11" in this file replaced with `�`; the stuck-endpoint probe summary now
   states the true counts (0 flags on 14 healthy combinations, 3 flags among
   5 slow candidates, the other 2 fast and correctly unflagged). REPORT gained
   the initial-conditions/weights/overlay/stuck-endpoint details.

Verification (rerun after every change):

```text
npm test            -> tests 106 / pass 106 / fail 0
npm run report      -> 44/44 passed, exit 0
syntax sweep        -> failures=0 across src, tests (incl. tests/browser), server.js
npm run test:browser-> ALL BROWSER CHECKS PASSED (26)
                       ALL PHASE 7 BROWSER CHECKS PASSED (9)
                       ALL PHASE 8 BROWSER CHECKS PASSED (12)
                       Browser suites: 3/3 passed; 47 "ok" checks total
new table check     -> headers include "initial" and "time";
                       bisection initial "[1, 2]"; Newton "x0 = 1.5";
                       last column ends in " ms"
docs sanity         -> no U+FFFD, no placeholders, 13/13 ticks, markers intact
npm start           -> HTTP 200, title "Rootwork"
```

The unit total stays 106 because the change is presentation-level; the browser
total rises 46 -> 47 with the added column check.
