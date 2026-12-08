/**
 * Minimal static file server for the visualizer.
 *
 * The app has no build step, so `npm start` only has to serve the repository
 * with correct MIME types. Path resolution is confined to the project root, and
 * only GET/HEAD requests are answered.
 */

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8']
]);

/**
 * Create the static server.
 * @param {string} [root] directory to serve
 * @returns {http.Server} server
 */
export function createStaticServer(root = ROOT) {
  const rootPath = path.resolve(root);

  return http.createServer(async (request, response) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Method not allowed');
        return;
      }

      const requestUrl = new URL(request.url ?? '/', 'http://localhost');
      let pathname;
      try {
        pathname = decodeURIComponent(requestUrl.pathname);
      } catch {
        sendText(response, 400, 'Malformed URL');
        return;
      }

      const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidate = path.resolve(rootPath, relative);
      const inside = path.relative(rootPath, candidate);
      if (inside.startsWith('..') || path.isAbsolute(inside)) {
        sendText(response, 403, 'Forbidden');
        return;
      }

      let filePath = candidate;
      let stat;
      try {
        stat = await fs.stat(filePath);
        if (stat.isDirectory()) {
          filePath = path.join(filePath, 'index.html');
          stat = await fs.stat(filePath);
        }
      } catch {
        sendText(response, 404, 'Not found');
        return;
      }

      if (!stat.isFile()) {
        sendText(response, 404, 'Not found');
        return;
      }

      const extension = path.extname(filePath).toLowerCase();
      const type = MIME_TYPES.get(extension) ?? 'application/octet-stream';
      const headers = {
        'Content-Type': type,
        'Content-Length': stat.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      };

      response.writeHead(200, headers);
      if (request.method === 'HEAD') {
        response.end();
        return;
      }

      const body = await fs.readFile(filePath);
      response.end(body);
    } catch (error) {
      if (!response.headersSent) sendText(response, 500, 'Internal server error');
      else response.destroy();
      console.error('Static server error:', error);
    }
  });
}

/**
 * Send a plain-text response.
 * @param {http.ServerResponse} response response object
 * @param {number} status HTTP status
 * @param {string} message body text
 */
function sendText(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(message);
}

/**
 * Start the server on a port.
 * @param {{port?: number, host?: string}} [options] listen options
 * @returns {Promise<{server: http.Server, port: number, host: string}>} running server
 */
export function startServer(options = {}) {
  const port = Number.isInteger(options.port) ? options.port : Number(process.env.PORT ?? 4746);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const server = createStaticServer();

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      const address = server.address();
      resolve({ server, port: address.port, host });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer()
    .then(({ port, host }) => {
      console.log(`Rootwork is running at http://${host}:${port}`);
      console.log('Press Ctrl+C to stop the static server.');
    })
    .catch((error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`Port is already in use. Set PORT to a different value.`);
      } else {
        console.error('Could not start the static server:', error);
      }
      process.exitCode = 1;
    });
}
