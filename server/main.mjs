import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './db.mjs';
import { bootstrap, createRoutes, currentUser, openApi } from './routes.mjs';
import { fail } from './domain.mjs';
import { createGoogleAuth } from './google.mjs';

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/views.mjs': ['views.mjs', 'text/javascript; charset=utf-8'],
  '/ui.mjs': ['ui.mjs', 'text/javascript; charset=utf-8'],
  '/uploads.mjs': ['uploads.mjs', 'text/javascript; charset=utf-8'],
  '/workbook.mjs': ['workbook.mjs', 'text/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml']
};
function write(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) fail('Use an application/json request body.', 415);
  if (Number(req.headers['content-length']) > 750000) fail('Request is too large.', 413);
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 750000) { req.resume(); fail('Request is too large.', 413); }
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { fail('Request body must be valid JSON.'); }
  if (!body || Array.isArray(body) || typeof body !== 'object') fail('Request body must be a JSON object.');
  return body;
}

export async function createApp(env = process.env, { googleFetch } = {}) {
  const db = await openDatabase({ url: env.DATABASE_URL, file: env.SQLITE_PATH });
  try { await bootstrap(db, env); }
  catch (error) { await db.close(); throw error; }
  let google;
  try { google = createGoogleAuth(db, env, googleFetch); }
  catch (error) { await db.close(); throw error; }
  const routes = createRoutes(db, env, google);
  const docs = openApi(routes);
  const matchers = routes.map(route => [route, new RegExp('^' + route[1].replace('{id}', '([^/]+)') + '$')]);
  const appOrigin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : null;
  const rate = new Map();
  const limiter = setInterval(() => {
    for (const [key, record] of rate) if (record.until <= Date.now()) rate.delete(key);
  }, 60000).unref();
  const server = createServer({ requestTimeout: 20000, headersTimeout: 12000, maxHeaderSize: 16384 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    if (env.SECURE_COOKIES === '1') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const parsed = new URL(req.url, 'http://localhost');
      if (parsed.pathname === '/api/openapi.json' && req.method === 'GET') return write(res, 200, docs);
      if (!parsed.pathname.startsWith('/api/')) {
        const file = files[parsed.pathname];
        if (!file || req.method !== 'GET') fail('Page not found.', 404);
        return write(res, 200, await readFile(new URL('../web/' + file[0], import.meta.url)), file[1]);
      }
      const loginRequest = (parsed.pathname === '/api/session' && req.method === 'POST') || parsed.pathname === '/api/auth/google/start';
      const limitKey = req.socket.remoteAddress + (loginRequest ? ':login' : ':api');
      const limit = loginRequest ? 12 : 360;
      const record = rate.get(limitKey);
      const current = record?.until > Date.now() ? record : { count: 0, until: Date.now() + 60000 };
      if (++current.count > limit) fail('Too many requests. Try again shortly.', 429);
      rate.set(limitKey, current);
      const matched = matchers.find(([route, pattern]) => route[0] === req.method && pattern.test(parsed.pathname));
      if (!matched) fail('Endpoint not found.', 404);
      const [[method, , , permission, bodySchema, handler], pattern] = matched;
      if (method !== 'GET') {
        const origin = req.headers.origin;
        const expected = appOrigin ?? 'http://' + req.headers.host;
        if ((origin && origin !== expected) || req.headers['sec-fetch-site'] === 'cross-site') fail('Cross-site requests are blocked.', 403);
      }
      const user = permission || parsed.pathname === '/api/session' ? await currentUser(db, req) : null;
      if (permission && !user) fail('Sign in to continue.', 401);
      if (permission?.length && !permission.includes(user.role)) fail('Your role does not have access to this action.', 403);
      const mode = parsed.searchParams.get('mode') ?? (env.DEMO_DATA === '1' ? 'demo' : 'live');
      if (mode !== 'demo' && mode !== 'live') fail('Unknown data mode.');
      if (mode === 'demo' && env.DEMO_DATA !== '1') fail('Demo mode is disabled.', 403);
      let id;
      try { id = decodeURIComponent(parsed.pathname.match(pattern)[1] ?? ''); }
      catch { fail('Invalid record ID.'); }
      const body = bodySchema ? await readBody(req) : null;
      const data = await handler({ user, demo: Number(mode === 'demo'), body, id, req, res, query: parsed.searchParams });
      if (data?.redirect) { res.writeHead(303, { Location: data.redirect }); return res.end(); }
      if (data?.csvText !== undefined) return write(res, 200, '\uFEFF' + data.csvText, 'text/csv; charset=utf-8');
      write(res, 200, data);
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error(error);
      if (!res.headersSent) write(res, status, { error: status >= 500 ? 'The server could not complete the request.' : error.message });
      else res.end();
    }
  });
  server.on('close', () => clearInterval(limiter));
  return { server, db };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { server, db } = await createApp();
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log('ValueFindr is ready on port ' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { await db.close(); }));
}
