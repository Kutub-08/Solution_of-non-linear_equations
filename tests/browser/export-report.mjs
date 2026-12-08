/**
 * Browser end-to-end checks for the app (run with `npm run test:browser`).
 *
 * Starts the static server on an ephemeral port, drives the real page in
 * headless Chrome, and prints one line per check. Exits non-zero on failure.
 */

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { startTestServer, launchTestBrowser } from './harness.mjs';

const { server, port } = await startTestServer();
const browser = await launchTestBrowser();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(8000);

const pageErrors = [];
const consoleErrors = [];
const failedRequests = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => {
  failedRequests.push(`${request.url()} :: ${request.failure()?.errorText}`);
});
page.on('response', (response) => {
  if (response.status() >= 400) failedRequests.push(`${response.url()} :: HTTP ${response.status()}`);
});

/** Wait for the engine pill. */
async function waitEngine(label, timeout = 15000) {
  await page.waitForFunction(
    (expected) => document.getElementById('engine-status')?.textContent.trim() === expected,
    label,
    { timeout }
  );
}

/** Fill a field and commit it. */
async function setNumber(selector, value) {
  await page.locator(selector).fill(String(value));
  await page.locator(selector).press('Tab');
}

/** Set playback speed. */
async function setSpeed(value) {
  await page.locator('#speed-input').evaluate((element, next) => {
    element.value = String(next);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const headerLabels = () =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#panel-iterations .iteration-table thead th')).map((th) =>
      th.textContent.trim()
    )
  );

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}\n     ${error.message}`);
  }
}

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
await page.waitForFunction(() => document.getElementById('parse-chip')?.textContent !== 'unparsed', null, {
  timeout: 10000
});

await check('export starts locked and the old "next" chip is gone', async () => {
  assert.equal(await page.locator('#export-csv').isDisabled(), true);
  assert.equal(await page.locator('#export-comparison-csv').isDisabled(), true);
  assert.equal(await page.locator('#export-png').isDisabled(), true);
  assert.equal(await page.locator('#print-report').isDisabled(), true);
  assert.equal(await page.locator('#print-report .chip').count(), 0);
  assert.equal((await page.locator('#print-report').innerText()).trim(), 'Print report');
});

await check('each method exposes its own iteration-table columns', async () => {
  await page.locator('.method', { hasText: 'Bisection' }).click();
  await page.click('#step-button');
  await waitEngine('paused');
  assert.deepEqual(await headerLabels(), [
    'n',
    'xn',
    'f(xn)',
    '|Δx|',
    'rel. err',
    '% err',
    'f evals',
    "f′ evals",
    'a',
    'b',
    'c',
    'width',
    'status'
  ]);

  await page.locator('.method', { hasText: 'Newton' }).click();
  await page.click('#step-button');
  await waitEngine('paused');
  assert.ok((await headerLabels()).includes("f′(x)"));

  await page.locator('.method', { hasText: 'Fixed point' }).click();
  await page.click('#step-button');
  await waitEngine('paused');
  assert.ok((await headerLabels()).includes('g(x)'));

  await page.locator('.method', { hasText: 'Secant' }).click();
  await page.click('#step-button');
  await waitEngine('paused');
  assert.ok((await headerLabels()).includes('xₙ₋₁'));
});

await check('bisection reports its bracket data in the CSV', async () => {
  await page.locator('.method', { hasText: 'Bisection' }).click();
  const numbers = page.locator('#params input[type="number"]');
  await numbers.nth(0).fill('1');
  await numbers.nth(0).press('Tab');
  await numbers.nth(1).fill('2');
  await numbers.nth(1).press('Tab');
  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);

  await page.click('#tab-export');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.click('#export-csv')
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/i);
  const csv = await fs.readFile(await download.path(), 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  assert.match(lines[0], /^iteration,x,f_x,abs_step_error/);
  assert.match(lines[0], /,a,b,c,width,status,/);
  assert.match(lines[0], /initial_conditions,precision,abs_step_tolerance/);
  assert.ok(lines.length > 3, `expected data rows, found ${lines.length}`);
  assert.match(csv, /a = 1 · b = 2/);
  assert.match(csv, /converged-/);
});

await check('report view shows setup, tolerance, final result, history, and chart', async () => {
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#report-view .report-section').length >= 1 &&
      Boolean(document.querySelector('#report-run-chart .main-svg')),
    null,
    { timeout: 15000 }
  );

  const text = await page.locator('#report-view').innerText();
  assert.match(text, /Bisection/i);
  assert.match(text, /f\(x\)/i);
  assert.match(text, /Initial conditions/i);
  assert.match(text, /a = 1 · b = 2/);
  assert.match(text, /Stopping settings/i);
  assert.match(text, /Shared precision/i);
  assert.match(text, /Final approximation/i);
  assert.match(text, /Termination/i);
  assert.match(text, /f evaluations/i);
  assert.match(text, /Iteration history/i);

  const reportHeaders = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#report-view .report-table thead th')).map((th) =>
      th.textContent.trim()
    )
  );
  for (const label of ['a', 'b', 'c', 'width']) assert.ok(reportHeaders.includes(label));
  assert.ok((await page.locator('#report-view .report-table tbody tr').count()) > 3);
  assert.equal(await page.locator('#print-report').isDisabled(), false);
});

await check('comparison summary CSV downloads one row per method', async () => {
  await page.click('#tab-compare');
  await page.waitForFunction(
    () => document.querySelectorAll('#cmp-table .compare-table tbody tr').length === 5,
    null,
    { timeout: 15000 }
  );
  assert.equal(await page.locator('#export-comparison-csv').isDisabled(), false);
  await page.click('#tab-export');

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.click('#export-comparison-csv')
  ]);
  assert.match(download.suggestedFilename(), /^rootwork-comparison.*\.csv$/i);
  const csv = await fs.readFile(await download.path(), 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  assert.match(lines[0], /^function,reference_root,precision/);
  assert.equal(lines.length, 6, 'header plus five method rows');
  assert.match(csv, /a = 1 · b = 2/);
  assert.match(csv, /cost_weight_f,cost_weight_fprime/);
  for (const method of ['bisection', 'false-position', 'fixed-point', 'newton', 'secant']) {
    assert.ok(lines.some((line) => line.includes(`,${method},`)), `${method} row missing`);
  }
});

await check('report includes the comparison table and both comparative charts', async () => {
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('#report-comparison-residual .main-svg')) &&
      Boolean(document.querySelector('#report-comparison-cost .main-svg')),
    null,
    { timeout: 15000 }
  );
  const text = await page.locator('#report-view').innerText();
  assert.match(text, /Comparison report/i);
  assert.match(text, /Five methods on one problem/i);
  assert.match(text, /Reference root/i);
  assert.equal(await page.locator('#report-view .report-compare-table tbody tr').count(), 5);
  assert.equal(await page.locator('#report-comparison-cost').evaluate((el) => el.data[0].type), 'bar');
  assert.equal(
    await page.locator('#report-comparison-residual').evaluate((el) => el.data[0].type),
    'scatter'
  );
});

await check('print media shows only the report', async () => {
  await page.emulateMedia({ media: 'print' });
  const state = await page.evaluate(() => {
    const display = (selector) => getComputedStyle(document.querySelector(selector)).display;
    return {
      topbar: display('.topbar'),
      exportGrid: display('.export-grid'),
      panel: display('#panel-export'),
      report: display('#report-view'),
      reportTableMaxHeight: getComputedStyle(
        document.querySelector('#report-view .report-table-wrap')
      ).maxHeight
    };
  });
  assert.equal(state.topbar, 'none');
  assert.equal(state.exportGrid, 'none');
  assert.notEqual(state.panel, 'none');
  assert.notEqual(state.report, 'none');
  assert.equal(state.reportTableMaxHeight, 'none');
  await page.emulateMedia({ media: 'screen' });
});

await check('print button returns to the report and calls window.print', async () => {
  await page.click('#tab-iterations');
  await page.evaluate(() => {
    window.__rootworkPrinted = 0;
    window.print = () => {
      window.__rootworkPrinted += 1;
    };
  });
  await page.evaluate(() => document.getElementById('print-report').click());
  await page.waitForFunction(
    () => window.__rootworkPrinted === 1 && document.getElementById('tab-export').getAttribute('aria-selected') === 'true',
    null,
    { timeout: 15000 }
  );
  assert.equal(await page.locator('#panel-export').isVisible(), true);
  assert.equal(await page.locator('#report-view').isVisible(), true);
});

await check('no uncaught page errors or app console errors', async () => {
  const appFailures = failedRequests.filter(
    (entry) => entry.includes('127.0.0.1') || entry.includes('localhost')
  );
  const extensionNoise = consoleErrors.filter((text) => text.includes('ERR_CERT_DATE_INVALID'));
  const appConsoleErrors = consoleErrors.filter((text) => !text.includes('ERR_CERT_DATE_INVALID'));
  assert.deepEqual(appFailures, [], `app request failures: ${appFailures.join(' | ')}`);
  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(appConsoleErrors, [], `console errors: ${appConsoleErrors.join(' | ')}`);
  if (extensionNoise.length > 0) {
    console.log(`note: ignored ${extensionNoise.length} browser-extension certificate error(s)`);
  }
});

console.log(`\n${failures === 0 ? 'ALL PHASE 7 BROWSER CHECKS PASSED' : `${failures} PHASE 7 CHECK(S) FAILED`}`);

await browser.close();
await new Promise((resolve) => server.close(resolve));
process.exitCode = failures === 0 ? 0 : 1;
