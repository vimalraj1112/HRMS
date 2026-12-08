// Serves the Flutter web build and passes /api/* through to the HRMS API, so the
// app and the API share one origin (no CORS, and the refresh cookie just works).
//
//   flutter build web --dart-define=API_URL=/api/v1
//   node tool/serve_web.mjs            # http://localhost:8090
//
// Options (environment): PORT (default 8090), API_TARGET (default http://localhost:4000).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'build', 'web');
const port = Number(process.env.PORT ?? 8090);
const api = new URL(process.env.API_TARGET ?? 'http://localhost:4000');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
  '.frag': 'application/octet-stream',
};

if (!existsSync(join(root, 'index.html'))) {
  console.error(`No web build at ${root}. Run: flutter build web --dart-define=API_URL=/api/v1`);
  process.exit(1);
}

function proxy(req, res) {
  const upstream = request(
    { hostname: api.hostname, port: api.port, path: req.url, method: req.method, headers: { ...req.headers, host: api.host } },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: false, message: `The HRMS API is not reachable at ${api.origin}. Is it running?`, errors: [], meta: null }));
  });
  req.pipe(upstream);
}

function serveFile(req, res) {
  const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  let file = normalize(join(root, path));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  // Unknown paths are app routes (e.g. /leave): hand them to the Flutter router.
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
  res.writeHead(200, {
    'content-type': types[extname(file)] ?? 'application/octet-stream',
    // Always revalidate, so a rebuilt app shows up on the next reload.
    'cache-control': 'no-cache',
  });
  createReadStream(file).pipe(res);
}

createServer((req, res) => (req.url?.startsWith('/api/') ? proxy(req, res) : serveFile(req, res))).listen(port, () => {
  console.log(`SuperLink HRMS web app: http://localhost:${port}  (API → ${api.origin})`);
});
