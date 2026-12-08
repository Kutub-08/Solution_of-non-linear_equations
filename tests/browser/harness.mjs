/**
 * Shared setup for the browser end-to-end checks.
 *
 * The checks drive the real page in Chrome. Playwright is a dev-only
 * dependency (`playwright-core`, which does not download browsers); the
 * launcher uses an installed Chrome/Chromium, or the binary named by the
 * `PLAYWRIGHT_EXECUTABLE` environment variable.
 */

import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

/** Repository root, two levels above this file. */
export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Start the app's own static server on an ephemeral port.
 * @returns {Promise<{server: import('node:http').Server, port: number, host: string}>} running server
 */
export async function startTestServer() {
  const { startServer } = await import(pathToFileURL(path.join(projectRoot, 'server.js')).href);
  return startServer({ port: 0, host: '127.0.0.1' });
}

/** Common Chrome paths tried when the Playwright channel lookup fails. */
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
];

/**
 * Launch headless Chrome from whichever installation is available.
 * @returns {Promise<import('playwright-core').Browser>} launched browser
 */
export async function launchTestBrowser() {
  const args = ['--disable-extensions', '--disable-component-extensions-with-background-pages'];
  const explicit = process.env.PLAYWRIGHT_EXECUTABLE;
  if (explicit && existsSync(explicit)) {
    return chromium.launch({ headless: true, executablePath: explicit, args });
  }

  try {
    return await chromium.launch({ headless: true, channel: 'chrome', args });
  } catch {
    // Fall through to a hard-coded path.
  }

  for (const executablePath of CHROME_CANDIDATES) {
    if (!existsSync(executablePath)) continue;
    try {
      return await chromium.launch({ headless: true, executablePath, args });
    } catch {
      // Try the next candidate.
    }
  }

  try {
    return await chromium.launch({ headless: true, args });
  } catch (error) {
    throw new Error(
      'No Chrome or Chromium binary was found. Install Chrome, or set ' +
        'PLAYWRIGHT_EXECUTABLE to a browser binary.\n' +
        (error instanceof Error ? error.message : String(error))
    );
  }
}
