const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const HOST = process.env.FRONTEND_HOST || '0.0.0.0';
const PORT = Number(process.env.FRONTEND_PORT || 8080);
const API_HOST = process.env.API_HOST || '127.0.0.1';
const API_PORT = Number(process.env.API_PORT || 3000);
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

function sameOriginMutation(request) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return true;
  if (!request.headers.origin) return true;
  try {
    return new URL(request.headers.origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function proxyApi(request, response) {
  if (!sameOriginMutation(request)) {
    response.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Origen no permitido.' } }));
    return;
  }

  const forward = body => {
    const headers = {
      ...request.headers,
      host: `${API_HOST}:${API_PORT}`,
      origin: `http://127.0.0.1:${PORT}`
    };
    delete headers['access-control-request-headers'];
    delete headers['access-control-request-method'];
    delete headers['transfer-encoding'];
    if (body) headers['content-length'] = String(body.length);

    const upstream = http.request({
      hostname: API_HOST,
      port: API_PORT,
      path: request.url,
      method: request.method,
      headers
    }, upstreamResponse => {
      const responseHeaders = { ...upstreamResponse.headers, 'cache-control': 'no-store' };
      delete responseHeaders['access-control-allow-origin'];
      delete responseHeaders['access-control-allow-credentials'];
      response.writeHead(upstreamResponse.statusCode || 502, responseHeaders);
      upstreamResponse.pipe(response);
    });
    upstream.on('error', () => {
      response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({
        error: { code: 'API_UNAVAILABLE', message: 'La API local no está encendida en el puerto 3000.' }
      }));
    });
    upstream.end(body);
  };

  if (['GET', 'HEAD'].includes(request.method)) {
    forward(null);
    return;
  }

  const chunks = [];
  let size = 0;
  request.on('data', chunk => {
    size += chunk.length;
    if (size > 65536) request.destroy();
    else chunks.push(chunk);
  });
  request.on('end', () => forward(Buffer.concat(chunks)));
  request.on('error', () => {
    if (!response.headersSent) response.writeHead(400).end();
  });
}

function serveStatic(request, response) {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(ROOT, requested);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) && filePath !== path.join(ROOT, 'index.html')) {
    response.writeHead(403).end();
    return;
  }
  if (!path.extname(filePath)) filePath = path.join(ROOT, 'index.html');

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('No encontrado');
      return;
    }
    const extension = path.extname(filePath).toLowerCase();
    const cacheControl = ['.html', '.js', '.css'].includes(extension) || path.basename(filePath) === 'sw.js'
      ? 'no-cache'
      : 'public, max-age=86400';
    response.writeHead(200, {
      'Content-Type': MIME[extension] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(response);
  });
}

const server = http.createServer((request, response) => {
  if (request.url.startsWith('/api/')) proxyApi(request, response);
  else if (request.method === 'GET' || request.method === 'HEAD') serveStatic(request, response);
  else response.writeHead(405, { Allow: 'GET, HEAD' }).end();
});

server.listen(PORT, HOST, () => {
  console.log(`Calisteniapp: http://127.0.0.1:${PORT} (API → http://${API_HOST}:${API_PORT})`);
});
