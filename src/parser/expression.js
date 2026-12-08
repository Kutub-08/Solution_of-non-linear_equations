/**
 * Safe expression parsing and compilation for the root-finding visualizer.
 *
 * Security model:
 *  - User text is parsed by mathjs only. `eval` / `new Function` are never used.
 *  - The resulting AST is checked against a strict node/function/symbol allowlist.
 *  - Assignment, function-definition, property access, arrays, objects, units,
 *    and any unknown function or symbol are rejected before compilation.
 *
 * Numeric model:
 *  - All evaluation is real-valued. Complex results (e.g. sqrt(-1)) are reported
 *    as non-real and converted to NaN for the numerical core.
 *  - The mathjs instance is isolated (`create(all, ...)`) so global config is
 *    never mutated.
 */

import { create, all } from 'mathjs';

/** Isolated mathjs instance used by the whole application. */
export const math = create(all, {
  number: 'number',
  precision: 64,
  epsilon: 1e-12
});

/** Default independent variable. */
export const DEFAULT_VARIABLE = 'x';

/** Maximum accepted expression length, a simple denial-of-service guard. */
export const MAX_EXPRESSION_LENGTH = 2000;

/** Maximum accepted AST depth, a guard against pathological nesting. */
const MAX_AST_DEPTH = 200;

/** Functions users may call. Everything else is rejected. */
export const ALLOWED_FUNCTIONS = Object.freeze([
  // trigonometric
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot',
  'asin', 'acos', 'atan', 'atan2',
  // hyperbolic
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  // exponential / logarithmic (`ln` is rewritten to mathjs `log`)
  'exp', 'log', 'ln', 'log10', 'log2',
  // powers and roots
  'sqrt', 'cbrt', 'nthRoot', 'pow', 'hypot',
  // misc elementary functions
  'abs', 'sign', 'min', 'max', 'floor', 'ceil', 'round', 'fix', 'mod',
  'gamma', 'erf'
]);

/** Named constants users may reference. */
export const ALLOWED_CONSTANTS = Object.freeze(['pi', 'e', 'tau', 'phi']);

/** Binary/unary operators allowed in expressions. */
const ALLOWED_OPERATORS = new Set(['+', '-', '*', '/', '^', '%']);

const FUNCTION_SET = new Set(ALLOWED_FUNCTIONS);
const CONSTANT_SET = new Set(ALLOWED_CONSTANTS);

/** Error thrown internally when an expression violates the allowlist. */
class SafetyError extends Error {
  /**
   * @param {string} code machine-readable error code
   * @param {string} message user-facing message
   */
  constructor(code, message) {
    super(message);
    this.name = 'SafetyError';
    this.code = code;
  }
}

/**
 * Build a uniform failure result.
 * @param {string} code machine-readable error code
 * @param {string} message user-facing message
 * @param {object} [extra] additional error fields
 * @returns {object} failure result
 */
function failure(code, message, extra = {}) {
  return {
    ok: false,
    text: '',
    node: null,
    fn: null,
    evalDetailed: null,
    error: { code, message, ...extra }
  };
}

/**
 * Normalize a small set of typographic characters before parsing.
 * This is deliberately limited so syntax errors are not hidden.
 * @param {unknown} input raw user input
 * @returns {string} normalized text
 */
export function normalizeSource(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/\u2212/g, '-') // Unicode minus
    .replace(/\u00d7/g, '*') // multiplication sign
    .replace(/\u00f7/g, '/') // division sign
    .replace(/\u03c0/g, 'pi') // Greek pi
    .trim();
}

/**
 * Rewrite mathjs' unsupported `ln` function to the natural-log `log`.
 * mathjs parses `ln` but does not evaluate it; the alias keeps student-friendly
 * notation working while still using mathjs only.
 * @param {object} node mathjs AST node
 * @returns {object} rewritten AST node
 */
function rewriteLnAlias(node) {
  return node.transform((current) => {
    if (
      current.type === 'FunctionNode' &&
      current.fn.type === 'SymbolNode' &&
      current.fn.name === 'ln'
    ) {
      return new math.FunctionNode(new math.SymbolNode('log'), current.args);
    }
    return current;
  });
}

/**
 * Recursively verify that an AST only contains allowed constructs.
 * @param {object} node mathjs AST node
 * @param {string} variable permitted independent-variable name
 * @param {number} depth current recursion depth
 */
function validateNode(node, variable, depth) {
  if (depth > MAX_AST_DEPTH) {
    throw new SafetyError(
      'expression-too-deep',
      'The expression is nested too deeply. Please simplify it.'
    );
  }

  switch (node.type) {
    case 'ConstantNode':
      if (typeof node.value !== 'number') {
        throw new SafetyError(
          'unsafe-constant',
          'Only numeric constants are allowed; strings, booleans, and complex literals are not supported.'
        );
      }
      return;

    case 'SymbolNode':
      if (node.name === variable || CONSTANT_SET.has(node.name)) return;
      throw new SafetyError(
        'unsafe-symbol',
        `Unknown symbol "${node.name}". Only the variable "${variable}" and ` +
          'the constants pi, e, tau, phi are allowed.'
      );

    case 'OperatorNode': {
      if (!ALLOWED_OPERATORS.has(node.op)) {
        throw new SafetyError(
          'unsafe-operator',
          `The operator "${node.op}" is not allowed. Use +, -, *, /, ^ or % only.`
        );
      }
      const validArity =
        node.args.length === 2 ||
        ((node.op === '+' || node.op === '-') && node.args.length === 1);
      if (!validArity) {
        throw new SafetyError(
          'unsafe-operator',
          `The operator "${node.op}" is used with an unsupported number of operands.`
        );
      }
      for (const arg of node.args) validateNode(arg, variable, depth + 1);
      return;
    }

    case 'ParenthesisNode':
      validateNode(node.content, variable, depth + 1);
      return;

    case 'FunctionNode': {
      if (node.fn.type !== 'SymbolNode') {
        throw new SafetyError(
          'unsafe-function',
          'Property access and accessor calls (for example process.exit()) are not allowed.'
        );
      }
      if (!FUNCTION_SET.has(node.fn.name)) {
        throw new SafetyError(
          'unsafe-function',
          `The function "${node.fn.name}" is not allowed. ` +
            'See the user guide for the supported mathematical functions.'
        );
      }
      for (const arg of node.args) validateNode(arg, variable, depth + 1);
      return;
    }

    case 'AssignmentNode':
    case 'FunctionAssignmentNode':
      throw new SafetyError(
        'unsafe-assignment',
        'Assignments and function definitions are not allowed. Enter a single expression in x.'
      );

    default:
      throw new SafetyError(
        'unsafe-syntax',
        `Unsupported syntax (${node.type}). Enter a single scalar expression in ${variable}.`
      );
  }
}

/**
 * Parse and validate an expression without compiling it.
 * @param {unknown} input user expression
 * @param {{variable?: string}} [options] parser options
 * @returns {object} `{ ok, text, node, error }`
 */
export function parseExpression(input, options = {}) {
  const variable = options.variable ?? DEFAULT_VARIABLE;
  const text = normalizeSource(input);

  if (!text) {
    return failure('empty-expression', 'Enter a function, for example "x^3 - x - 2".');
  }
  if (text.length > MAX_EXPRESSION_LENGTH) {
    return failure(
      'expression-too-long',
      `The expression is too long (${text.length} characters; limit ${MAX_EXPRESSION_LENGTH}).`
    );
  }

  let node;
  try {
    node = math.parse(text);
  } catch (error) {
    return failure('syntax-error', `Syntax error: ${error.message}`, {
      char: typeof error.char === 'number' ? error.char : null
    });
  }

  node = rewriteLnAlias(node);

  try {
    validateNode(node, variable, 0);
  } catch (error) {
    if (error instanceof SafetyError) {
      return failure(error.code, error.message);
    }
    throw error;
  }

  return { ok: true, text, node, fn: null, evalDetailed: null, error: null };
}

/**
 * Compile an already-validated AST into a real-valued evaluator.
 * @param {object} node validated mathjs AST node
 * @param {{variable?: string, text?: string, source?: string}} [options] compile options
 * @returns {object} compiled expression result
 */
export function compileNode(node, options = {}) {
  const variable = options.variable ?? DEFAULT_VARIABLE;
  const text = options.text ?? node.toString();
  const source = options.source ?? text;

  try {
    validateNode(node, variable, 0);
  } catch (error) {
    if (error instanceof SafetyError) return failure(error.code, error.message);
    throw error;
  }

  let compiled;
  try {
    compiled = node.compile();
  } catch (error) {
    return failure('compile-error', `Could not compile the expression: ${error.message}`);
  }

  /**
   * Evaluate f at x and describe whether the result is real and finite.
   * @param {number} x evaluation point
   * @returns {{value: number, real: boolean, finite: boolean, error: string|null}}
   */
  function evalDetailed(x) {
    if (typeof x !== 'number' || Number.isNaN(x)) {
      return { value: NaN, real: false, finite: false, error: 'non-numeric-input' };
    }

    let value;
    try {
      value = compiled.evaluate({ [variable]: x });
    } catch (error) {
      return { value: NaN, real: false, finite: false, error: error.message };
    }

    if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        return { value, real: true, finite: true, error: null };
      }
      return {
        value,
        real: true,
        finite: false,
        error: Number.isNaN(value) ? 'nan-result' : 'infinite-result'
      };
    }

    if (value && typeof value === 'object' && math.isComplex(value)) {
      return { value: NaN, real: false, finite: false, error: 'complex-result' };
    }

    return {
      value: NaN,
      real: false,
      finite: false,
      error: `non-real-result:${typeof value}`
    };
  }

  /**
   * Evaluate f at x, returning NaN for non-real or undefined results.
   * @param {number} x evaluation point
   * @returns {number} f(x), possibly +/-Infinity or NaN
   */
  function fn(x) {
    return evalDetailed(x).value;
  }

  return {
    ok: true,
    text,
    source,
    node,
    fn,
    evalDetailed,
    error: null
  };
}

/**
 * Parse, validate, and compile a user expression.
 * @param {unknown} input user expression
 * @param {{variable?: string}} [options] parser options
 * @returns {object} `{ ok, text, source, node, fn, evalDetailed, error }`
 */
export function compileExpression(input, options = {}) {
  const parsed = parseExpression(input, options);
  if (!parsed.ok) return parsed;

  const compiled = compileNode(parsed.node, {
    variable: options.variable ?? DEFAULT_VARIABLE,
    text: parsed.text,
    source: typeof input === 'string' ? input : parsed.text
  });

  return compiled;
}
