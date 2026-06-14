/* ============================================================================
   apps/bff — Career Autopilot API Gateway / BFF (zero runtime dependencies)

   Design constraints (non-negotiable migration rules):
   - The frontend keeps calling the exact same public paths as today.
   - The proxy NEVER parses or re-serializes bodies → Razorpay and GitHub
     webhook HMACs (which need exact raw bytes) pass through untouched.
   - Cookies, status codes, headers and response bodies are forwarded
     byte-for-byte → session, CSRF double-submit and response shapes are
     preserved without the gateway knowing about them.
   - Adds: X-Request-Id correlation, structured JSON request logs, optional
     rate-limit hook, /health, /ready, /gateway/routes, central error handling.
   - Serves the built SPA (apps/web/dist) so the platform stays same-origin,
     exactly like the monolith's express.static did.
   ============================================================================ */
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveUpstream, ROUTE_RULES, SERVICE_ENV } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || process.env.BFF_PORT || 8080);
const UPSTREAM_TIMEOUT_MS = Number(process.env.BFF_UPSTREAM_TIMEOUT_MS || 120000);
const STATIC_DIR = process.env.WEB_DIST_DIR || path.resolve(__dirname, '../../web/dist');
const SERVE_STATIC = process.env.BFF_SERVE_STATIC !== '0';

/* ---------------- structured logging ---------------- */
function log(level, msg, extra = {}) {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), service: 'bff', ...extra });
  (level === 'error' ? console.error : console.log)(line);
}

/* ---------------- rate limiting hook ----------------
   Disabled unless BFF_RATE_LIMIT_RPM is set. Per-IP token bucket. Domain
   limiters (auth/AI/jobs/...) continue to live in the services/monolith,
   identical to today; this hook is the additional gateway-level ceiling. */
const buckets = new Map();
function rateLimited(req) {
  const rpm = Number(process.env.BFF_RATE_LIMIT_RPM || 0);
  if (!rpm) return false;
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.windowStart >= 60000) { b = { windowStart: now, count: 0 }; buckets.set(ip, b); }
  b.count += 1;
  return b.count > rpm;
}

/* ---------------- static SPA serving ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.map': 'application/json', '.txt': 'text/plain; charset=utf-8',
};
function tryServeStatic(req, res, pathname) {
  if (!SERVE_STATIC) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const clean = path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const filePath = path.join(STATIC_DIR, clean === '' ? 'index.html' : clean);
  if (!filePath.startsWith(STATIC_DIR)) return false; // path traversal guard
  let target = filePath;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    // SPA fallback: any non-API GET serves index.html (client-side routing)
    target = path.join(STATIC_DIR, 'index.html');
    if (!fs.existsSync(target)) return false;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  if (req.method === 'HEAD') return res.end(), true;
  fs.createReadStream(target).pipe(res);
  return true;
}

/* API prefixes — everything here is proxied; everything else may be static. */
const API_PREFIXES = [...new Set(ROUTE_RULES.map((r) => '/' + r.prefix.split('/')[1]))];

function isApiPath(pathname) {
  return API_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

/* ---------------- proxy ---------------- */
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

function proxy(req, res, upstreamBase, requestId, target) {
  const upstream = new URL(req.url, upstreamBase);
  const isHttps = upstream.protocol === 'https:';
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP.has(k.toLowerCase())) headers[k] = v;
  }
  headers['x-request-id'] = requestId;
  headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'http';
  headers['x-forwarded-host'] = req.headers['x-forwarded-host'] || req.headers.host || '';
  headers.host = upstream.host;

  const started = Date.now();
  const upstreamReq = (isHttps ? https : http).request(upstream, {
    method: req.method,
    headers,
    timeout: UPSTREAM_TIMEOUT_MS,
  }, (upstreamRes) => {
    const outHeaders = { ...upstreamRes.headers, 'x-request-id': requestId };
    res.writeHead(upstreamRes.statusCode, outHeaders);
    upstreamRes.pipe(res);
    upstreamRes.on('end', () => {
      log('info', 'proxied', {
        requestId, method: req.method, path: req.url.split('?')[0], target,
        status: upstreamRes.statusCode, durationMs: Date.now() - started,
      });
    });
  });

  upstreamReq.on('timeout', () => upstreamReq.destroy(new Error('upstream_timeout')));
  upstreamReq.on('error', (err) => {
    log('error', 'upstream error', { requestId, target, path: req.url, message: err.message });
    if (res.headersSent) return res.destroy();
    const code = err.message === 'upstream_timeout' ? 504 : 502;
    res.writeHead(code, { 'content-type': 'application/json', 'x-request-id': requestId });
    res.end(JSON.stringify({
      error: code === 504 ? 'upstream_timeout' : 'upstream_unreachable',
      message: 'The service handling this request is temporarily unavailable. Please retry.',
      requestId,
    }));
  });

  req.pipe(upstreamReq); // raw byte stream — webhook HMAC bodies stay intact
}

/* ---------------- gateway endpoints ---------------- */
function gatewayRoutes() {
  return ROUTE_RULES.map((r) => ({
    prefix: r.prefix,
    service: r.service || 'monolith',
    status: r.status,
    upstream: r.service ? (process.env[SERVICE_ENV[r.service]] || process.env.MONOLITH_URL || 'monolith(fallback)') : (process.env.MONOLITH_URL || 'monolith'),
  }));
}

export function createServer(env = process.env) {
  return http.createServer((req, res) => {
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();
    try {
      const pathname = req.url.split('?')[0];

      if (pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json', 'x-request-id': requestId });
        return res.end(JSON.stringify({ ok: true, service: 'bff', time: new Date().toISOString() }));
      }
      if (pathname === '/ready') {
        res.writeHead(200, { 'content-type': 'application/json', 'x-request-id': requestId });
        return res.end(JSON.stringify({ ok: true, service: 'bff', monolith: env.MONOLITH_URL || 'http://localhost:3000' }));
      }
      if (pathname === '/gateway/routes') {
        res.writeHead(200, { 'content-type': 'application/json', 'x-request-id': requestId });
        return res.end(JSON.stringify({ routes: gatewayRoutes() }, null, 2));
      }
      if (rateLimited(req)) {
        res.writeHead(429, { 'content-type': 'application/json', 'x-request-id': requestId });
        return res.end(JSON.stringify({ error: 'rate_limited', message: 'Too many requests. Please slow down.' }));
      }

      if (!isApiPath(pathname)) {
        if (tryServeStatic(req, res, pathname)) return;
        // No dist build yet → send root requests to the monolith (legacy static),
        // preserving today's behavior in dev.
      }

      const { upstream, target } = resolveUpstream(pathname, env);
      return proxy(req, res, upstream, requestId, target);
    } catch (err) {
      log('error', 'gateway failure', { requestId, message: err.message });
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json', 'x-request-id': requestId });
        res.end(JSON.stringify({ error: 'gateway_error', requestId }));
      }
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createServer();
  server.listen(PORT, () => log('info', 'bff listening', { port: PORT, monolith: process.env.MONOLITH_URL || 'http://localhost:3000' }));
}
