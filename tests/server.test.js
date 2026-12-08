/**
 * Phase 3 static-server tests. These exercise the real HTTP server without a
 * build step and confirm that the app and vendored assets are reachable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from '../server.js';

/**
 * Make a raw HTTP request so path traversal encodings are not normalized by a
 * client-side URL parser before reaching the server.
 * @param {number} port server port
 * @param {string} path request path
 * @param {string} [method] HTTP method
 * @returns {Promise<{status: number, headers: object, body: string}>} response
 */
function request(port, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('static server serves the app, assets, and safe errors', async (t) => {
  const { server, port } = await startServer({ port: 0, host: '127.0.0.1' });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  await t.test('serves index.html at /', async () => {
    const response = await request(port, '/');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /^text\/html/);
    assert.match(response.body, /Rootwork/);
    assert.match(response.body, /type="importmap"/);
  });

  await t.test('serves ES modules with a JavaScript MIME type', async () => {
    const response = await request(port, '/src/ui/app.js');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /^text\/javascript/);
    assert.match(response.body, /createControls/);
  });

  await t.test('serves vendored mathjs and Plotly', async () => {
    const math = await request(port, '/vendor/mathjs/math.js');
    const plotly = await request(port, '/vendor/plotly/plotly.min.js');
    assert.equal(math.status, 200);
    assert.equal(plotly.status, 200);
    assert.ok(math.body.length > 100_000);
    assert.ok(plotly.body.length > 1_000_000);
  });

  await t.test('returns 404 for a missing file', async () => {
    const response = await request(port, '/missing-file.txt');
    assert.equal(response.status, 404);
  });

  await t.test('rejects encoded path traversal', async () => {
    const response = await request(port, '/%2e%2e%2fpackage.json');
    assert.equal(response.status, 403);
  });

  await t.test('rejects unsupported methods', async () => {
    const response = await request(port, '/', 'POST');
    assert.equal(response.status, 405);
    assert.equal(response.headers.allow, 'GET, HEAD');
  });

  await t.test('answers HEAD without a body', async () => {
    const response = await request(port, '/index.html', 'HEAD');
    assert.equal(response.status, 200);
    assert.equal(response.body, '');
  });
});
