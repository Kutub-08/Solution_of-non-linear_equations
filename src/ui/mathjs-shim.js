/**
 * Browser shim for the `mathjs` bare import used by the parser.
 *
 * index.html loads the official UMD build from /vendor/mathjs/math.js, which
 * exposes its factory on `globalThis.math`. The import map points `mathjs` at
 * this module so `src/parser/expression.js` can keep using
 * `import { create, all } from 'mathjs'` in both Node and the browser.
 *
 * The UMD build does not expose an `all` collection. Passing `undefined` as the
 * factory list to `create` is supported by mathjs and produces the full build,
 * which is exactly what the UMD global already contains.
 */

const mathGlobal = globalThis.math;

if (!mathGlobal || typeof mathGlobal.create !== 'function') {
  throw new Error(
    'mathjs failed to load. Confirm that vendor/mathjs/math.js is present and loaded before the UI modules.'
  );
}

export const create = mathGlobal.create;
export const all = undefined;
export default mathGlobal;
