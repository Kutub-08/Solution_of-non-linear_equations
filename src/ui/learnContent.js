/**
 * Educational content for the Learn tab: one section per method with the
 * mathematical foundation, iterative formula, geometric interpretation,
 * assumptions, advantages, limitations, common failure cases, convergence
 * order, and named science/engineering applications.
 *
 * This module is presentation prose only. It is DOM-free and runs under
 * Node.js so the wording and completeness can be unit tested.
 */

import { getMethod, METHODS } from './methods.js';

/**
 * The subsections every method section must contain, in the order required by
 * the specification. The renderer reads its labels from here so the DOM and
 * this contract cannot drift apart.
 * @type {{key: string, label: string}[]}
 */
export const LEARN_SUBSECTIONS = [
  { key: 'foundation', label: 'Mathematical foundation' },
  { key: 'formula', label: 'Iterative formula' },
  { key: 'geometry', label: 'Geometric interpretation' },
  { key: 'assumptions', label: 'Assumptions' },
  { key: 'advantages', label: 'Advantages' },
  { key: 'limitations', label: 'Limitations' },
  { key: 'failures', label: 'Common failure cases' },
  { key: 'order', label: 'Convergence order' },
  { key: 'applications', label: 'Applications in science and engineering' }
];

/**
 * Warnings that apply to every method and are stated once, under the sections.
 * The specification requires both points to be made explicitly.
 * @type {{key: string, title: string, text: string}[]}
 */
export const LEARN_WARNINGS = [
  {
    key: 'continuity',
    title: 'Continuity warning',
    text:
      'A sign change across a discontinuity does NOT guarantee a root. On 1/x over [-1, 1] the ' +
      'endpoints have opposite signs yet the function never equals zero; every method here can walk ' +
      'toward the pole and report a false root. The core re-checks a candidate’s local structure ' +
      'before declaring convergence, but you still have to check that the function is continuous — ' +
      'and defined — on the interval you gave it.'
  },
  {
    key: 'non-convergence',
    title: 'Failure is not proof',
    text:
      'Failure to converge is not proof that no real root exists. Hitting the iteration limit, ' +
      'diverging, or cycling only says that this method, from these starting values, with these ' +
      'tolerances did not find a root. The same run can fail while a perfectly good root sits one ' +
      'bracket away, and x^2 + 1 fails for a different reason: it has no real root at all. Before ' +
      'concluding that, try another method, another starting point, or a wider interval.'
  }
];

/**
 * Full Learn-tab content keyed by canonical method id. `formula` and `needs`
 * are composed in from the method catalogue so there is one source for each
 * string.
 */
const CONTENT = {
  bisection: {
    description:
      'The dependable baseline: trap a root inside a sign-changing interval and halve it until the ' +
      'interval is as narrow as the tolerance allows.',
    foundation:
      'The intermediate value theorem says a continuous function on [a, b] with f(a)·f(b) < 0 must ' +
      'vanish somewhere inside. Bisection evaluates the midpoint and keeps the half whose endpoints ' +
      'still have opposite signs, so the sign change — and with it the root — is preserved for ever. ' +
      'After n bisections the bracket is (b − a)/2ⁿ wide, which buys about one more binary digit ' +
      'of accuracy per iteration.',
    geometry:
      'On the graph the bracket is an interval on the x-axis with the curve crossing the axis at ' +
      'opposite ends. Each step marks the midpoint and keeps the half where the crossing still ' +
      'happens, so the interval closes in symmetrically and the iterate can never overshoot outside ' +
      'the bracket.',
    assumptions: [
      'f is continuous on the closed bracket [a, b].',
      'The endpoints have opposite signs, so at least one root lies inside.',
      'The bracket stays finite and keeps its sign change.'
    ],
    advantages: [
      'Guaranteed to converge whenever the bracketing conditions hold.',
      'Needs no derivative and no smoothness beyond continuity.',
      'The remaining error is bounded explicitly by half the current bracket width.',
      'Robust to a poor starting guess: any sign-changing interval works.'
    ],
    limitations: [
      'Cannot detect an even-multiplicity root such as (x − 2)² from a sign bracket.',
      'A sign change across a pole can look like a bracket but is not a root.',
      'Slower than derivative-based methods; many iterations are needed for high precision.'
    ],
    failures: [
      '(x − 2)² on [1, 3] never changes sign, so bracketing correctly reports no sign change rather ' +
        'than a wrong root.',
      '1/x on [−1, 1] has a sign change at the pole and no root; the local residual check rejects ' +
        'the candidate instead of accepting the pole.',
      'A bracket that spans several roots converges to one of them — usually not the one you meant.',
      'A bracket wider than the function’s safe domain can overflow or hit NaN before it ever ' +
        'narrows.'
    ],
    needs: 'Continuous f on [a, b] and f(a)·f(b) < 0.',
    order: 'Linear: the bracket width is halved each iteration (one bit per step).',
    applications: [
      {
        title: 'Internal rate of return (finance)',
        text:
          'Net present value is a monotone function of the discount rate for conventional cash flows ' +
          'and changes sign between 0% and a large rate, so bisection on NPV finds the IRR with a ' +
          'guaranteed bracket and no derivative of the cash-flow sum.'
      },
      {
        title: 'Chemical equilibrium (reaction engineering)',
        text:
          'Solving the equilibrium condition for the extent of reaction gives a residual that changes ' +
          'sign between 0 and the stoichiometric limit; bisection returns a guaranteed equilibrium ' +
          'conversion even when the expression is awkward to differentiate.'
      }
    ]
  },

  'false-position': {
    description:
      'Bisection’s faster sibling: keep the bracket, but replace the midpoint with the chord’s ' +
      'x-intercept so the function values steer the step.',
    foundation:
      'Regula falsi ("false rule") replaces the midpoint with the zero of the straight line through ' +
      '(a, f(a)) and (b, f(b)): x = b − f(b)(b − a)/(f(b) − f(a)). Because the chord inherits the ' +
      'opposite signs of the endpoints, its zero lies inside the bracket and the sign change is ' +
      'preserved — the same guarantee as bisection, but the step is usually larger because it uses ' +
      'the function values, not only their signs.',
    geometry:
      'Draw the chord joining the two bracket endpoints; where it crosses the x-axis is the next ' +
      'iterate. The chord is a local straight-line model of f, so the step jumps toward where the ' +
      'curve actually meets the axis instead of always to the middle — but when the curve bends ' +
      'away, one endpoint can stay pinned and the chord simply pivots around it.',
    assumptions: [
      'f is continuous on the bracket.',
      'The chord is a useful local model of f.',
      'The update keeps the sign-changing subinterval.'
    ],
    advantages: [
      'Always keeps a valid bracket, so it inherits bisection’s convergence guarantee.',
      'Usually needs far fewer evaluations than bisection on a smooth, gently curved f.',
      'Derivative-free, like bisection.',
      'The step uses the function values, not just their signs.'
    ],
    limitations: [
      'Can stagnate when one endpoint is never discarded.',
      'Can fail on a chord with a zero or non-finite denominator.',
      'Still fooled by a sign change across a discontinuity or even-multiplicity root.'
    ],
    failures: [
      'Strongly curved f keeps one endpoint fixed and the bracket stops shrinking: the run ends as ' +
        'stagnation instead of converging.',
      'Equal endpoint values f(a) = f(b) give a zero denominator, which is reported as a numerical ' +
        'failure rather than a silent division by zero.',
      '1/x over [−1, 1] brackets the pole exactly as it does for bisection, and the local check is ' +
        'what stops it being reported as a root.',
      'A very flat side makes the chord nearly parallel to the x-axis, so the intercept lands far ' +
        'outside the bracket and has to be clamped.'
    ],
    needs: 'Continuous f on [a, b], f(a)·f(b) < 0, and f(a) ≠ f(b).',
    order: 'Superlinear on well-behaved functions, but no universal quadratic guarantee; one-sided stagnation is possible.',
    applications: [
      {
        title: 'Colebrook friction factor (fluid mechanics)',
        text:
          'The Colebrook equation for the Darcy friction factor is implicit in f, but its residual ' +
          'changes sign between the smooth-pipe and fully-rough limits; the chord step converges ' +
          'quickly while the bracket keeps the answer physically bounded.'
      },
      {
        title: 'Van der Waals specific volume (thermodynamics)',
        text:
          'At a given pressure and temperature the cubic equation of state has a bracketed ' +
          'liquid/vapor root pair; false position interpolates between two trial specific volumes ' +
          'to pin down the phase root without a derivative of the EOS.'
      }
    ]
  },

  'fixed-point': {
    description:
      'Rewrite f(x) = 0 as x = g(x) and iterate. Whether it converges is decided by the slope of g ' +
      'near the fixed point, not by f itself.',
    foundation:
      'Rewrite f(x) = 0 as x = g(x) and apply g repeatedly. The Banach contraction mapping theorem ' +
      'gives the classical result: if g maps an interval into itself and |g′(r)| ≤ k < 1 near the ' +
      'fixed point r, the iteration converges to r and the error contracts by about k each step — ' +
      'linear convergence with rate |g′(r)|. When |g′(r)| ≥ 1 the theorem promises nothing and the ' +
      'iteration typically drifts away or cycles.',
    geometry:
      'The cobweb (staircase) diagram plots y = g(x) against the line y = x: from xₙ go vertical ' +
      'to the curve, then horizontal to the line, and read off xₙ₊₁. Where the curve is flatter ' +
      'than 45° (|g′| < 1) the staircase steps or spirals inward to the intersection; where it is ' +
      'steeper than 45° the staircase walks away from it.',
    assumptions: [
      'The working interval is mapped into itself by g.',
      '|g′(r)| < 1 near the fixed point r.',
      'The chosen rearrangement is algebraically equivalent to f(x) = 0.'
    ],
    advantages: [
      'Trivial to implement and needs no derivative.',
      'Natural for equations already written as x = g(x).',
      'The slope |g′(r)| predicts the rate before you run it.',
      'Works with any contraction, including one built from tabulated data.'
    ],
    limitations: [
      'A rearrangement that is valid algebraically can still diverge numerically.',
      'Two different rearrangements of the same equation can behave completely differently.',
      'Slow when |g′(r)| is close to one; cycles and stagnation are possible.'
    ],
    failures: [
      'Rearranging x² − 2 = 0 as x = x + (x² − 2) has |g′| > 1 at √2 and diverges to infinity ' +
        'from any nearby start, even though the algebra is valid.',
      'A rearrangement with |g′(r)| ≈ 1 creeps toward the root and hits the iteration limit long ' +
        'before it is accurate.',
      'Near |g′(r)| = 1 the iterates can lock into a two-cycle, which is detected and reported as ' +
        'oscillation rather than left to spin.',
      'If g leaves the domain — for example a logarithm whose input turns negative — the run ends ' +
        'as a numerical failure.'
    ],
    needs: 'A rearrangement g and an initial guess where the iteration stays finite.',
    order: 'Linear near a fixed point; the error contracts by about |g′(r)| per step.',
    applications: [
      {
        title: "Kepler's equation (orbital mechanics)",
        text:
          'M = E − e sin E rearranged as E = M + e sin E converges by successive substitution when ' +
          'the eccentricity e is small, because |e cos E| < 1; it is the cheapest way to turn mean ' +
          'anomaly into true anomaly for near-circular orbits.'
      },
      {
        title: 'Compressibility factor (petroleum engineering)',
        text:
          'Real-gas equations of state are commonly written as Z = 1 + … and iterated to ' +
          'self-consistency for the compressibility factor Z at a given pressure and temperature, ' +
          'which is how gas density enters pipeline and reservoir calculations.'
      }
    ]
  },

  newton: {
    description:
      'Follow the tangent to the x-axis. Near a simple root it doubles the correct digits each step, ' +
      'but it needs a derivative and a good starting point.',
    foundation:
      'Newton–Raphson linearizes f at the current point: the first-order Taylor expansion ' +
      'f(x) ≈ f(xₙ) + f′(xₙ)(x − xₙ) is set to zero and solved for the next iterate, giving ' +
      'xₙ₊₁ = xₙ − f(xₙ)/f′(xₙ). Taylor’s theorem then leaves an error of about ' +
      'f″(r)/(2f′(r)) · eₙ² at a simple root r, which is the quadratic rate. At a root of ' +
      'multiplicity m the factor becomes (m − 1)/m and convergence degrades to linear.',
    geometry:
      'At the point (xₙ, f(xₙ)) draw the tangent; Newton follows it down to where it meets the ' +
      'x-axis, and that intercept is xₙ₊₁. Near a simple root the tangent tilts closer to the true ' +
      'crossing every step, which is exactly why the remaining error squares each iteration.',
    assumptions: [
      'f is differentiable near the iterate.',
      'f′(x_n) is nonzero and finite.',
      'The starting guess lies in the basin of the intended root.'
    ],
    advantages: [
      'Quadratic convergence near a simple root — very few iterations.',
      'Each step costs one f and one f′ evaluation and needs no bracket.',
      'Generalizes directly to nonlinear systems in higher dimensions.',
      'The derivative can be symbolic, numeric, or supplied by the user.'
    ],
    limitations: [
      'A zero derivative stops the iteration.',
      'A poor guess can diverge, cycle, or jump to another root.',
      'Repeated roots reduce convergence from quadratic to linear.',
      'A small residual can still sit on a flat minimum, so the residual is verified locally.'
    ],
    failures: [
      'x³ − 2x + 2 from x₀ = 0 cycles 0 ↔ 1 for ever; the run is reported as oscillation ' +
        'with the cycle shown in the last record.',
      'Where f′ = 0 the tangent is horizontal and the update would divide by zero; the run stops ' +
        'as a numerical failure instead.',
      'A starting guess far from the root can diverge — on e^x − 1 a start at x₀ = −10 ' +
        'jumps to about 22 000 and then overflows.',
      '(x − 2)² converges, but only linearly with factor ½, so it needs far more iterations than ' +
        'the quadratic reputation suggests.'
    ],
    needs: "Differentiable f, a usable f′(x_n), and an initial guess near the root.",
    order: 'Quadratic near a simple root; linear when the root is repeated.',
    applications: [
      {
        title: "Kepler's equation (orbit determination)",
        text:
          'Newton–Raphson on E − e sin E − M is the standard way to propagate an orbit: it ' +
          'handles moderate-to-high eccentricity in three or four iterations where plain successive ' +
          'substitution would crawl.'
      },
      {
        title: 'Colebrook friction factor (pipe-flow design)',
        text:
          'With the analytic derivative of the Colebrook residual, Newton refines the Darcy friction ' +
          'factor in a handful of iterations from a Swamee–Jain starting guess, which is how ' +
          'head-loss calculations converge in hydraulic design software.'
      }
    ]
  },

  secant: {
    description:
      'Newton without the derivative: use the chord through the last two iterates and converge ' +
      'almost as fast.',
    foundation:
      'The secant method replaces the derivative in Newton’s update with the divided difference ' +
      'of the last two iterates, f′(xₙ) ≈ (f(xₙ) − f(xₙ₋₁))/(xₙ − xₙ₋₁), and solves the same ' +
      'linear model. Analysing the recursion eₙ₊₁ ≈ C · eₙ · eₙ₋₁ gives order ' +
      'φ = (1 + √5)/2 ≈ 1.618 — the golden ratio — so slightly under two correct digits per ' +
      'step, at the cost of one new function evaluation each.',
    geometry:
      'Draw the chord through the two most recent points and take its x-intercept. Each new point ' +
      'replaces the older one, so the chord pivots toward the true tangent as the run proceeds: ' +
      'geometrically it is Newton’s picture with the derivative estimated from data instead of ' +
      'computed.',
    assumptions: [
      'f is continuous near the iterates.',
      'The chord slope is a useful approximation to the derivative.',
      'The initial points are close enough to the intended root.'
    ],
    advantages: [
      'Derivative-free yet superlinear (order ≈ 1.618).',
      'Only two starting points and one function evaluation per step.',
      'Avoids symbolic or numeric differentiation entirely.',
      'Converges almost as fast as Newton on smooth functions.'
    ],
    limitations: [
      'A zero or near-zero denominator stops or destabilizes the run.',
      'The iterates can leave the domain or diverge.',
      'Two close starting points make the slope noisy.',
      'Like every method here, it can be fooled by discontinuities.'
    ],
    failures: [
      'Identical starting points give a zero denominator immediately and are rejected as invalid ' +
        'input before the first iteration.',
      'Two points with the same function value — for example symmetric points on an even function — ' +
        'make the chord horizontal and the update undefined.',
      'Very close starting points produce a noisy slope that can throw the next iterate far away.',
      'An iterate that leaves the domain (a negative input to ln, say) ends the run as a numerical ' +
        'failure rather than producing a silent NaN.'
    ],
    needs: 'Two distinct initial guesses and finite, distinct function values.',
    order: 'Superlinear, order approximately 1.618 for a simple root.',
    applications: [
      {
        title: 'Internal rate of return (capital budgeting)',
        text:
          'Secant on the NPV residual avoids differentiating a discounted cash-flow sum: two trial ' +
          'discount rates give a superlinear convergence to the IRR, which is how spreadsheet solvers ' +
          'usually close in on it.'
      },
      {
        title: 'Chemical equilibrium (reactor design)',
        text:
          'When the equilibrium constant comes from tabulated thermodynamic data there is no handy ' +
          'derivative, so the secant method solves the equilibrium residual from two trial extents of ' +
          'reaction.'
      }
    ]
  }
};

/** Canonical id used when an unknown method is requested. */
const DEFAULT_ID = 'bisection';

/**
 * Compose the Learn-tab content for one method with the catalogue metadata
 * (name, family, tag, formula).
 * @param {string} methodId canonical method id
 * @returns {object} complete lesson for one method
 */
export function getLearnContent(methodId) {
  const method = getMethod(methodId);
  const id = CONTENT[method.id] ? method.id : DEFAULT_ID;
  const content = CONTENT[id];

  return {
    id,
    name: method.name,
    short: method.short,
    tag: method.tag,
    family: method.family,
    formula: method.formula,
    description: content.description,
    foundation: content.foundation,
    geometry: content.geometry,
    assumptions: content.assumptions,
    advantages: content.advantages,
    limitations: content.limitations,
    failures: content.failures,
    needs: content.needs,
    order: content.order,
    applications: content.applications
  };
}

/**
 * Lessons for every method, in catalogue order.
 * @returns {object[]} one lesson per method
 */
export function getAllLearnContent() {
  return METHODS.map((method) => getLearnContent(method.id));
}
