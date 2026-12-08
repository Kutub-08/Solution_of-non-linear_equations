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

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => {
  failedRequests.push(`${request.url()} :: ${request.failure()?.errorText}`);
});
page.on('response', (response) => {
  if (response.status() >= 400) {
    failedRequests.push(`${response.url()} :: HTTP ${response.status()}`);
  }
});

/** Wait for the engine pill to show an exact label. */
async function waitEngine(label, timeout = 15000) {
  await page.waitForFunction(
    (expected) => document.getElementById('engine-status')?.textContent.trim() === expected,
    label,
    { timeout }
  );
}

/** Fill a field and commit it with Tab so change handlers fire. */
async function setNumber(selector, value) {
  await page.locator(selector).fill(String(value));
  await page.locator(selector).press('Tab');
}

/** Set the playback speed slider. */
async function setSpeed(value) {
  await page.locator('#speed-input').evaluate((element, next) => {
    element.value = String(next);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const rowCount = () => page.locator('#iteration-body tr').count();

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

await check('five methods are rendered', async () => {
  assert.equal(await page.locator('#method-list input[name="method"]').count(), 5);
});

await check('initial function parses and the plot draws', async () => {
  assert.equal((await page.locator('#parse-chip').textContent()).trim().toLowerCase(), 'parsed');
  assert.equal((await page.locator('#plot-title').innerText()).trim(), 'f(x) = x^2 - 2');
  await page.waitForFunction(
    () => {
      const plot = document.getElementById('plot');
      return Boolean(plot?.data && plot.data.length > 0 && plot.querySelector('.main-svg'));
    },
    null,
    { timeout: 15000 }
  );
});

await check('step advances one iteration at a time', async () => {
  await page.click('#step-button');
  assert.equal(await rowCount(), 1);
  await waitEngine('paused');
  await page.click('#step-button');
  assert.equal(await rowCount(), 2);
});

await check('start, pause, resume, and step work', async () => {
  await page.click('#start-button');
  await waitEngine('running');
  await page.waitForTimeout(250);
  await page.click('#pause-button');
  await waitEngine('paused');
  const pausedAt = await rowCount();
  assert.ok(pausedAt >= 2, `expected at least 2 rows, found ${pausedAt}`);
  await page.waitForTimeout(350);
  assert.equal(await rowCount(), pausedAt, 'paused run must not advance');
  await page.click('#step-button');
  assert.equal(await rowCount(), pausedAt + 1, 'step while paused advances once');
});

await check('bisection runs to a converged result', async () => {
  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);
  const message = await page.locator('#run-message').innerText();
  assert.match(message, /Converged/i);
  const rows = await rowCount();
  assert.ok(rows > 5, `expected a real iteration ledger, found ${rows}`);
  const lastStatus = await page.locator('#iteration-body tr:last-child .status-cell').innerText();
  assert.match(lastStatus, /converged/i);
  const gauge = await page.locator('#gauge-marker').getAttribute('class');
  assert.match(gauge, /is-settled/);
});

await check('analysis plots draw approximation, error, residual, and width', async () => {
  await page.waitForFunction(
    () =>
      ['approx', 'error', 'residual', 'width'].every((name) => {
        const element = document.getElementById(`analysis-${name}`);
        return element && !element.hidden && Boolean(element.querySelector('.main-svg'));
      }),
    null,
    { timeout: 15000 }
  );
  const shapes = await page.evaluate(() =>
    ['approx', 'error', 'residual', 'width'].map((name) => {
      const plot = document.getElementById(`analysis-${name}`);
      return { points: plot.data[0].x.length, type: plot.data[0].type };
    })
  );
  assert.ok(shapes.every((shape) => shape.type === 'scatter' && shape.points > 1));
  assert.match(await page.locator('#analysis-note').innerText(), /Interval width/);
});

await check('log toggle uses log axes and explains the scale', async () => {
  await page.locator('#analysis-log').check();
  await page.waitForFunction(
    () => document.getElementById('analysis-error')?.layout?.yaxis?.type === 'log'
  );
  const axisTypes = await page.evaluate(() =>
    ['approx', 'error', 'residual', 'width'].map((name) => ({
      name,
      type: document.getElementById(`analysis-${name}`).layout.yaxis.type
    }))
  );
  assert.deepEqual(axisTypes, [
    { name: 'approx', type: 'linear' },
    { name: 'error', type: 'log' },
    { name: 'residual', type: 'log' },
    { name: 'width', type: 'log' }
  ]);
  assert.match(await page.locator('#analysis-note').innerText(), /Log scale/);
  await page.locator('#analysis-log').uncheck();
  await page.waitForFunction(
    () => document.getElementById('analysis-error')?.layout?.yaxis?.type === 'linear'
  );
});

await check('live metrics show errors, evaluation counts, time, and reason', async () => {
  await page.click('#reset-button');
  await waitEngine('ready');
  await page.click('#step-button');
  await page.click('#step-button');
  await waitEngine('paused');

  const rel = (await page.locator('#out-rel').innerText()).trim();
  const pct = (await page.locator('#out-pct').innerText()).trim();
  const fEvals = (await page.locator('#out-evals-f').innerText()).trim();
  const primeEvals = (await page.locator('#out-evals-prime').innerText()).trim();
  assert.notEqual(rel, '—');
  assert.notEqual(pct, '—');
  assert.match(fEvals, /^\d+$/);
  assert.match(primeEvals, /^\d+$/);

  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);
  const time = (await page.locator('#out-time').innerText()).trim();
  const reason = (await page.locator('#out-reason').innerText()).trim();
  assert.match(time, /ms$/);
  assert.match(reason, /converg/i);
});

await check('specific tolerance inputs feed stopping settings', async () => {
  await page.waitForFunction(
    () => !document.getElementById('reset-button').disabled,
    null,
    { timeout: 3000 }
  );
  await page.click('#reset-button');
  await waitEngine('ready');
  await page.locator('.tolerance-details summary').click();
  await setNumber('#abs-tol-input', '0.001');
  await setNumber('#residual-tol-input', '0.001');
  assert.equal(await page.locator('#start-button').isDisabled(), false);
  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);
  const rows = await rowCount();
  assert.ok(rows > 0 && rows < 30, `looser tolerance should stop early, ran ${rows} rows`);
  await setNumber('#abs-tol-input', '');
  await setNumber('#residual-tol-input', '');
  await waitEngine('ready');
  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);
});

let csvText = '';
await check('CSV export downloads a full ledger', async () => {
  await page.click('#tab-export');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.click('#export-csv')
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/i);
  const file = await download.path();
  csvText = await fs.readFile(file, 'utf8');
  const lines = csvText.trim().split(/\r?\n/);
  assert.match(lines[0], /^iteration,x,f_x,abs_step_error/);
  assert.ok(lines.length > 3, `expected data rows, found ${lines.length}`);
  assert.match(csvText, /converged-residual/);
});

await check('PNG export downloads an image', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.click('#export-png')
  ]);
  assert.match(download.suggestedFilename(), /\.png$/i);
  const file = await download.path();
  const stat = await fs.stat(file);
  assert.ok(stat.size > 5000, `expected a real PNG, got ${stat.size} bytes`);
});

await check('reset clears the run', async () => {
  await page.click('#tab-iterations');
  await page.click('#reset-button');
  assert.equal(await rowCount(), 0);
  assert.equal((await page.locator('#table-empty').isVisible()), true);
  await waitEngine('ready');
});

await check('Newton reproduces the 0 <-> 1 oscillation', async () => {
  await page.locator('.method', { hasText: 'Newton' }).click();
  await page.locator('#f-input').fill('x^3 - 2*x + 2');
  await setNumber('#params input[type="number"]', 0);
  await page.click('#step-button');
  await page.click('#step-button');
  await waitEngine('cycling');
  assert.equal(await rowCount(), 2);
  const lastStatus = await page.locator('#iteration-body tr:last-child .status-cell').innerText();
  assert.match(lastStatus, /oscillation/);
});

await check('fixed point auto-suggests g and converges', async () => {
  await page.locator('.method', { hasText: 'Fixed point' }).click();
  await page.locator('#f-input').fill('x^2 - 2');
  await setNumber('#params input[type="number"]', 1.5);
  const gValue = await page.locator('#g-text-input').inputValue();
  assert.match(gValue, /x/);
  assert.match((await page.locator('#plot-title').innerText()).trim(), /^g\(x\) =/);
  await setSpeed(30);
  await page.click('#start-button');
  await waitEngine('converged', 20000);
  assert.match(await page.locator('#g-note').innerText(), /contracting|g′/);
});

await check('comparison bench runs all five methods', async () => {
  await page.click('#tab-compare');
  await page.waitForFunction(
    () => document.querySelectorAll('#cmp-table .compare-table tbody tr').length === 5,
    null,
    { timeout: 15000 }
  );
  assert.match(await page.locator('#cmp-result-note').innerText(), /5\/5 converged/);
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('#cmp-residual-plot .main-svg')) &&
      Boolean(document.querySelector('#cmp-cost-plot .main-svg')),
    null,
    { timeout: 15000 }
  );
  const firstRow = await page.locator('#cmp-table tbody tr').first().innerText();
  assert.match(firstRow, /Bisection/);
  assert.match(firstRow, /converged/i);
});

await check('comparison sensitivity sweep draws a convergence heatmap', async () => {
  await page.click('#cmp-sweep-run');
  await page.waitForFunction(
    () => Boolean(document.querySelector('#cmp-sweep-plot .main-svg')),
    null,
    { timeout: 15000 }
  );
  assert.match(await page.locator('#cmp-result-note').innerText(), /Swept x0/);
  const convergedCells = await page.evaluate(() => {
    const plot = document.getElementById('cmp-sweep-plot');
    return plot.data[0].z.flat().filter((value) => value === 1).length;
  });
  assert.ok(convergedCells > 0, 'the sweep should contain at least one converged cell');
});

await check('comparison table carries initial conditions and time columns', async () => {
  const headers = await page.evaluate(() =>
    [...document.querySelectorAll('#cmp-table thead th')].map((th) => th.textContent.trim())
  );
  assert.ok(headers.includes('initial'), `headers: ${headers.join(', ')}`);
  assert.ok(headers.includes('time'), `headers: ${headers.join(', ')}`);

  const bisection = page.locator('#cmp-table tbody tr').filter({ hasText: 'Bisection' });
  assert.match(await bisection.locator('td').nth(1).innerText(), /^\[1, 2\]$/);
  assert.match(await bisection.locator('td').last().innerText(), /ms$/);

  const newton = page.locator('#cmp-table tbody tr').filter({ hasText: 'Newton' });
  assert.match(await newton.locator('td').nth(1).innerText(), /x0 = 1\.5/);
});

await check('repeated-root preset explains the bracket and order limits', async () => {
  await page.click('#cmp-preset');
  await page.waitForFunction(
    () => document.getElementById('cmp-explain').hidden === false,
    null,
    { timeout: 15000 }
  );
  const row = page.locator('#cmp-table tbody tr').filter({ hasText: 'Bisection' });
  // Column 0 is method, 1 is initial conditions, so status is column 2.
  assert.match(await row.locator('td').nth(2).innerText(), /no sign change/i);
  const explanation = await page.locator('#cmp-explain').innerText();
  assert.match(explanation, /even-multiplicity|sign/i);
  assert.match(explanation, /residual/i);
  assert.match(await page.locator('#cmp-result-note').innerText(), /Repeated root/);
});

await check('comparison reports a parse error without breaking the panel', async () => {
  await page.locator('#cmp-f-input').fill('x +');
  await page.click('#cmp-run');
  assert.match(await page.locator('#cmp-result-note').innerText(), /Syntax error/i);
  await page.locator('#cmp-f-input').fill('x^2 - 2');
  await page.click('#cmp-run');
  await page.waitForFunction(
    () => document.querySelectorAll('#cmp-table .compare-table tbody tr').length === 5,
    null,
    { timeout: 15000 }
  );
});

await check('a completed run lands in history and can be restored', async () => {
  await page.click('#tab-iterations');
  const entries = await page.locator('#history-list .history-item').count();
  assert.ok(entries >= 1, `expected a history entry, found ${entries}`);
  await page.locator('#history-list .history-button').first().click();
  assert.match(await page.locator('#run-message').innerText(), /Restored/);
  assert.ok((await rowCount()) > 0, 'restoring must bring back the iteration ledger');
});

await check('theme toggle switches light and dark', async () => {
  const before = await page.locator('html').getAttribute('data-theme');
  await page.click('#theme-toggle');
  const after = await page.locator('html').getAttribute('data-theme');
  assert.notEqual(before, after);
  await page.waitForFunction(() => Boolean(document.querySelector('#plot .main-svg')));
  await page.click('#theme-toggle');
  assert.equal(await page.locator('html').getAttribute('data-theme'), before);
});

await check('comparison charts redraw when the theme changes', async () => {
  await page.click('#tab-compare');
  await page.click('#theme-toggle');
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === 'dark' &&
      Boolean(document.querySelector('#cmp-residual-plot .main-svg')) &&
      Boolean(document.querySelector('#cmp-cost-plot .main-svg')),
    null,
    { timeout: 15000 }
  );
  await page.click('#theme-toggle');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
});

await check('Learn and Compare tabs activate with keyboard-friendly state', async () => {
  await page.click('#tab-learn');
  assert.equal(await page.locator('#panel-learn').isVisible(), true);
  assert.equal((await page.locator('#learn-name').innerText()).trim(), 'Fixed point');
  await page.locator('#tab-compare').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal((await page.locator('#tab-learn').getAttribute('aria-selected')), 'true');
});

await check('stop ends a running run and keeps its ledger', async () => {
  await page.click('#tab-iterations');
  await page.locator('.method', { hasText: 'Bisection' }).click();
  const numbers = page.locator('#params input[type="number"]');
  await numbers.nth(0).fill('1');
  await numbers.nth(0).press('Tab');
  await numbers.nth(1).fill('2');
  await numbers.nth(1).press('Tab');
  await setSpeed(200);
  await page.click('#start-button');
  await waitEngine('running');
  await page.waitForTimeout(400);
  await page.click('#stop-button');
  await waitEngine('stopped');
  assert.ok((await rowCount()) >= 1, 'a stopped run keeps the iterations already shown');
  await page.click('#reset-button');
  await waitEngine('ready');
});

await check('mobile layout does not overflow horizontally', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow: ${overflow}px`);
  assert.equal(await page.locator('.theme-toggle').isVisible(), true);

  await page.click('#tab-compare');
  await page.waitForTimeout(350);
  const compareOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  assert.ok(compareOverflow <= 1, `comparison horizontal overflow: ${compareOverflow}px`);
  assert.equal(await page.locator('#cmp-run').isVisible(), true);
  await page.setViewportSize({ width: 1440, height: 1000 });
});

await check('no uncaught page errors or console errors', async () => {
  // The office Chrome profile force-installs an ad-blocking extension that
  // phones home to filtering.adblock360.com. Its certificate failures are
  // browser-environment noise, not page errors. Everything the app itself
  // requests is same-origin.
  const appFailures = failedRequests.filter(
    (entry) => entry.includes('127.0.0.1') || entry.includes('localhost')
  );
  const extensionNoise = consoleErrors.filter((text) => text.includes('ERR_CERT_DATE_INVALID'));
  const appConsoleErrors = consoleErrors.filter(
    (text) => !text.includes('ERR_CERT_DATE_INVALID')
  );
  assert.deepEqual(appFailures, [], `app request failures: ${appFailures.join(' | ')}`);
  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(appConsoleErrors, [], `console errors: ${appConsoleErrors.join(' | ')}`);
  if (extensionNoise.length > 0) {
    console.log(`note: ignored ${extensionNoise.length} browser-extension certificate error(s)`);
  }
});

console.log(`\n${failures === 0 ? 'ALL BROWSER CHECKS PASSED' : `${failures} BROWSER CHECK(S) FAILED`}`);

await browser.close();
await new Promise((resolve) => server.close(resolve));
process.exitCode = failures === 0 ? 0 : 1;
