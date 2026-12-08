/**
 * Run every browser end-to-end suite in sequence.
 *
 * Each suite starts its own static server on an ephemeral port and prints
 * `ok`/`FAIL` lines. The runner exits non-zero if any suite fails.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const suites = [
  ['Main app checks', 'main.mjs'],
  ['Export and report checks', 'export-report.mjs'],
  ['Learn tab checks', 'learn.mjs']
];

/**
 * Run one suite in a child process and resolve its exit code.
 * @param {string} file suite filename inside this directory
 * @returns {Promise<number>} exit code (1 when killed by a signal)
 */
function runSuite(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, file)], { stdio: 'inherit' });
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 1)));
    child.on('error', () => resolve(1));
  });
}

let failed = 0;
for (const [label, file] of suites) {
  console.log(`\n=== ${label} (tests/browser/${file}) ===`);
  const code = await runSuite(file);
  if (code !== 0) failed += 1;
}

console.log(`\nBrowser suites: ${suites.length - failed}/${suites.length} passed`);
process.exitCode = failed === 0 ? 0 : 1;
