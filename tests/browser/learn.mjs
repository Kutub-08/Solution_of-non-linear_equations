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
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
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
  if (response.status() >= 400) failedRequests.push(`${response.url()} :: HTTP ${response.status()}`);
});

/** Required subsection headings, in specification order. */
const SUBSECTIONS = [
  'Mathematical foundation',
  'Iterative formula',
  'Geometric interpretation',
  'Assumptions',
  'Advantages',
  'Limitations',
  'Common failure cases',
  'Convergence order',
  'Applications in science and engineering'
];

const METHOD_NAMES = ['Bisection', 'False position', 'Fixed point', 'Newton–Raphson', 'Secant'];

/** Headings of one method card, in DOM order. */
const cardTitles = (id) =>
  page.evaluate(
    (cardId) =>
      Array.from(document.querySelectorAll(`#learn-${cardId} .learn-sub-title`)).map((node) =>
        node.textContent.trim()
      ),
    id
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

await page.click('#tab-learn');
await page.waitForFunction(() => document.querySelectorAll('.learn-card').length === 5, null, {
  timeout: 10000
});

await check('the Learn tab shows one section per method', async () => {
  assert.equal(await page.locator('#panel-learn').isVisible(), true);
  const titles = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.learn-card-title')).map((node) => node.textContent.trim())
  );
  assert.deepEqual(titles, METHOD_NAMES);

  const cards = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.learn-card')).map((node) => node.id)
  );
  assert.deepEqual(cards, METHOD_NAMES.map((_, index) => `learn-${cardIdAt(index)}`));
});

await check('every method section carries all nine subsections in order', async () => {
  for (const id of ['bisection', 'false-position', 'fixed-point', 'newton', 'secant']) {
    assert.deepEqual(await cardTitles(id), SUBSECTIONS, `${id} subsection order`);
  }
});

await check('each subsection has real content, not placeholders', async () => {
  const empties = await page.evaluate(() => {
    const bad = [];
    for (const card of document.querySelectorAll('.learn-card')) {
      for (const sub of card.querySelectorAll('.learn-sub')) {
        const label = sub.dataset.subsection;
        const length = sub.textContent.replace(sub.querySelector('.learn-sub-title').textContent, '').trim().length;
        if (length < 40) bad.push(`${card.dataset.method}.${label}=${length}`);
      }
    }
    return bad;
  });
  assert.deepEqual(empties, [], `thin subsections: ${empties.join(', ')}`);
});

await check('method-specific failures and advantages differ from each other', async () => {
  const sample = await page.evaluate(() => {
    const read = (method, sub) =>
      Array.from(document.querySelectorAll(`#learn-${method} [data-subsection="${sub}"] li`)).map((node) =>
        node.textContent.trim()
      );
    return {
      newtonFailures: read('newton', 'failures'),
      bisectionFailures: read('bisection', 'failures'),
      newtonAdvantages: read('newton', 'advantages'),
      bisectionAdvantages: read('bisection', 'advantages')
    };
  });

  assert.ok(sample.newtonFailures.join(' ').includes('0 ↔ 1'), 'Newton oscillation case is named');
  assert.ok(sample.bisectionFailures.join(' ').includes('(x − 2)²'), 'even-multiplicity case is named');
  assert.ok(sample.newtonAdvantages.join(' ').includes('Quadratic'), 'Newton advantage is quadratic');
  assert.ok(sample.bisectionAdvantages.join(' ').includes('Guaranteed'), 'bisection advantage is the guarantee');
  assert.notDeepEqual(sample.newtonFailures, sample.bisectionFailures, 'failure cases are per method');
});

await check('applications name real science and engineering problems', async () => {
  const applications = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.learn-app-title')).map((node) => node.textContent.trim())
  );
  const corpus = applications.join(' | ').toLowerCase();

  assert.equal(applications.length, 10, 'two applications per method');
  assert.match(corpus, /colebrook/);
  assert.match(corpus, /kepler/);
  assert.match(corpus, /internal rate of return/);
  assert.match(corpus, /chemical equilibrium/);
  assert.match(corpus, /van der waals|compressibility/);
});

await check('both required warnings are rendered with their key claims', async () => {
  const warnings = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.learn-warning')).map((node) => ({
      key: node.dataset.warning,
      text: node.textContent.trim()
    }))
  );

  assert.equal(warnings.length, 2);
  const continuity = warnings.find((warning) => warning.key === 'continuity');
  const nonConvergence = warnings.find((warning) => warning.key === 'non-convergence');
  assert.ok(continuity, 'continuity warning present');
  assert.ok(nonConvergence, 'non-convergence warning present');
  assert.match(continuity.text, /does NOT guarantee a root/i);
  assert.match(nonConvergence.text, /not proof that no real root exists/i);
  assert.match(nonConvergence.text, /x\^2 \+ 1/);
});

await check('the active method is marked in the section and the jump nav', async () => {
  const active = await page.evaluate(() => ({
    card: document.querySelector('.learn-card.is-active')?.dataset.method,
    current: document.querySelector('.learn-card[aria-current]')?.dataset.method,
    nav: document.querySelector('.learn-nav-link.is-active')?.textContent.trim(),
    navCurrent: document.querySelector('.learn-nav-link[aria-current]')?.textContent.trim(),
    heading: document.getElementById('learn-name').textContent.trim()
  }));

  assert.equal(active.card, 'bisection', 'bisection is the default method');
  assert.equal(active.current, 'bisection');
  assert.equal(active.nav, 'Bisection');
  assert.equal(active.navCurrent, 'Bisection');
  assert.equal(active.heading, 'Bisection');
});

await check('the jump nav scrolls to the chosen method section', async () => {
  await page.click('.learn-nav-link[data-method="secant"]');
  await page.waitForFunction(
    () => document.querySelector('.learn-card.is-active')?.dataset.method === 'secant',
    null,
    { timeout: 5000 }
  ).catch(() => {});

  const reached = await page.evaluate(() => {
    const card = document.getElementById('learn-secant');
    const box = card.getBoundingClientRect();
    return box.top >= -5 && box.top < window.innerHeight;
  });
  assert.equal(reached, true, 'secant section scrolled into view');
});

await check('changing the method on the bench moves the Learn highlight', async () => {
  await page.click('#tab-iterations');
  await page.locator('.method', { hasText: 'Newton' }).click();

  await page.click('#tab-learn');
  await page.waitForFunction(
    () => document.querySelector('.learn-card.is-active')?.dataset.method === 'newton',
    null,
    { timeout: 5000 }
  );

  const state = await page.evaluate(() => ({
    card: document.querySelector('.learn-card.is-active')?.dataset.method,
    current: document.querySelector('.learn-card[aria-current]')?.dataset.method,
    nav: document.querySelector('.learn-nav-link.is-active')?.textContent.trim(),
    heading: document.getElementById('learn-name').textContent.trim(),
    activeCount: document.querySelectorAll('.learn-card.is-active').length
  }));

  assert.deepEqual(state, {
    card: 'newton',
    current: 'newton',
    nav: 'Newton–Raphson',
    heading: 'Newton–Raphson',
    activeCount: 1
  });
});

await check('the tab renders only once and stays cheap across ticks', async () => {
  const first = await page.evaluate(() => document.querySelectorAll('.learn-card').length);
  await page.click('#tab-iterations');
  await page.click('#step-button');
  await page.click('#tab-learn');
  const second = await page.evaluate(() => document.querySelectorAll('.learn-card').length);
  assert.equal(second, first, 'sections are built once, not rebuilt per tick');
  assert.equal(await page.locator('.learn-card').count(), 5, 'still exactly five sections');
});

await check('the mobile layout keeps the Learn tab readable without overflow', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#tab-learn');
  await page.waitForFunction(() => document.querySelectorAll('.learn-card').length === 5, null, {
    timeout: 5000
  });
  // Plotly reflows its SVGs through a ResizeObserver; measure once settled.
  await page.waitForFunction(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1,
    null,
    { timeout: 5000 }
  );

  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    nav: document.querySelector('.learn-nav').scrollWidth - document.querySelector('.learn-nav').clientWidth
  }));
  assert.ok(overflow.doc <= 1, `page overflows by ${overflow.doc}px`);
  assert.ok(overflow.nav <= 1, `jump nav overflows by ${overflow.nav}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });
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
  if (extensionNoise.length > 0) console.log(`note: ignored ${extensionNoise.length} extension error(s)`);
});

/** Card id for a catalogue position, used only for the id-order assertion. */
function cardIdAt(index) {
  return ['bisection', 'false-position', 'fixed-point', 'newton', 'secant'][index];
}

console.log(`\n${failures === 0 ? 'ALL PHASE 8 BROWSER CHECKS PASSED' : `${failures} PHASE 8 CHECK(S) FAILED`}`);

await browser.close();
await new Promise((resolve) => server.close(resolve));
process.exitCode = failures === 0 ? 0 : 1;
