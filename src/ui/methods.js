/**
 * Method catalogue: display names, short tags, family labels, and the short
 * formula string used by the plotting bench. Educational prose lives in
 * `learnContent.js`; numerical behavior lives in src/core. This file contains
 * presentation data only and runs under Node.js.
 */

export const METHODS = [
  {
    id: 'bisection',
    name: 'Bisection',
    short: 'BIS',
    tag: 'bracket · halving',
    family: 'Bracketing',
    formula: 'm = (a + b) / 2; keep the half where f changes sign'
  },
  {
    id: 'false-position',
    name: 'False position',
    short: 'REG',
    tag: 'bracket · interpolate',
    family: 'Bracketing',
    formula: 'x = b − f(b)(b − a) / (f(b) − f(a))'
  },
  {
    id: 'fixed-point',
    name: 'Fixed point',
    short: 'FIX',
    tag: 'rearrangement · g(x)',
    family: 'Fixed-point iteration',
    formula: 'x_{n+1} = g(x_n), with residual r(x) = g(x) − x'
  },
  {
    id: 'newton',
    name: 'Newton–Raphson',
    short: 'NEW',
    tag: 'tangent · derivative',
    family: 'Open method',
    formula: "x_{n+1} = x_n − f(x_n) / f′(x_n)"
  },
  {
    id: 'secant',
    name: 'Secant',
    short: 'SEC',
    tag: 'two guesses · slope',
    family: 'Open method',
    formula: 'x_{n+1} = x_n − f(x_n)(x_n − x_{n−1}) / (f(x_n) − f(x_{n−1}))'
  }
];

/** Lookup table keyed by canonical method id. */
export const METHOD_BY_ID = new Map(METHODS.map((method) => [method.id, method]));

/** Default method shown on first load. */
export const DEFAULT_METHOD = 'bisection';

/**
 * Get method metadata, falling back to bisection.
 * @param {string} methodId canonical id
 * @returns {object} method metadata
 */
export function getMethod(methodId) {
  return METHOD_BY_ID.get(methodId) ?? METHOD_BY_ID.get(DEFAULT_METHOD);
}
