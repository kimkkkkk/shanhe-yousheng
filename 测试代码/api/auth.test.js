import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, migrate } from '../../后端代码/src/db/database.mjs';
import { createApp } from '../../后端代码/src/app.mjs';
import { getServerConfig } from '../../后端代码/src/config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const tempDir = mkdtempSync(join(tmpdir(), 'shanhe-api-'));
const dbPath = join(tempDir, 'test.db');
const db = openDatabase(dbPath);
migrate(db);

const config = getServerConfig({
  databasePath: dbPath,
  frontendRoot: resolve(ROOT, '前端代码'),
  sessionSecret: 'test-secret-0123456789abcdef',
  bcryptRounds: 4,
  nodeEnv: 'test',
  cookieSecure: false,
  allowedOrigins: [],
  registerLimitMax: 1000,
  sessionDays: 7,
  rememberDays: 30
});

const app = createApp({ db, config });
const server = app.listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const base = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((done) => server.close(done));
  db.close();
  rmSync(tempDir, { recursive: true, force: true });
});

async function api(path, { method = 'GET', body, cookie, origin = base, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (body !== undefined) finalHeaders['content-type'] = 'application/json';
  if (origin) finalHeaders.origin = origin;
  if (cookie) finalHeaders.cookie = cookie;

  const response = await fetch(`${base}${path}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 非 JSON（例如首页 HTML）
  }
  return {
    status: response.status,
    json,
    text,
    headers: response.headers,
    cookies: response.headers.getSetCookie()
  };
}

function cookieFrom(result) {
  const raw = result.cookies.find((item) => item.startsWith(`${config.cookieName}=`));
  return raw ? raw.split(';')[0] : '';
}

test('health returns db up', async () => {
  const result = await api('/api/health');
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.db, 'up');
  assert.ok(result.json.version);
});

test('migration table records 001_init and 002_p1_sync', () => {
  const rows = db.prepare('SELECT version FROM schema_migrations').all();
  assert.deepEqual(rows.map((row) => row.version), ['001_init', '002_p1_sync']);
});

test('register creates user, cookie and default settings', async () => {
  const result = await api('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'shanhe', password: 'shanhe2026' }
  });

  assert.equal(result.status, 201);
  assert.equal(result.json.user.username, 'shanhe');
  assert.ok(!('password_hash' in result.json.user));

  const cookie = cookieFrom(result);
  assert.match(cookie, /^shanhe_session=/);
  const raw = result.cookies.find((item) => item.startsWith('shanhe_session='));
  assert.ok(raw.includes('HttpOnly'));
  assert.ok(raw.includes('SameSite=Lax'));
  assert.ok(raw.includes('Path=/'));

  const settings = db.prepare('SELECT default_dialect FROM user_settings').get();
  assert.equal(settings.default_dialect, 'wu');
});

test('duplicate username returns 409 and is case-insensitive', async () => {
  const result = await api('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'ShanHe', password: 'another2026' }
  });
  assert.equal(result.status, 409);
  assert.equal(result.json.error.code, 'USERNAME_TAKEN');
});

test('weak password and invalid username are rejected', async () => {
  const weak = await api('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'weakuser', password: '12345678' }
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error.code, 'WEAK_PASSWORD');

  const invalid = await api('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'a b', password: 'shanhe2026' }
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.error.code, 'INVALID_USERNAME');
});

test('missing body returns 400', async () => {
  const result = await api('/api/v1/auth/register', { method: 'POST' });
  assert.equal(result.status, 400);
});

test('cross-origin write is rejected', async () => {
  const result = await api('/api/v1/auth/register', {
    method: 'POST',
    origin: 'https://evil.example',
    body: { username: 'eviluser', password: 'shanhe2026' }
  });
  assert.equal(result.status, 403);
  assert.equal(result.json.error.code, 'FORBIDDEN');
});

test('login, me and logout flow', async () => {
  const login = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { username: 'shanhe', password: 'shanhe2026', remember: true }
  });
  assert.equal(login.status, 200);
  const cookie = cookieFrom(login);
  assert.ok(cookie);

  const me = await api('/api/v1/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.username, 'shanhe');

  const logout = await api('/api/v1/auth/logout', { method: 'POST', cookie });
  assert.equal(logout.status, 204);

  const afterLogout = await api('/api/v1/auth/me', { cookie });
  assert.equal(afterLogout.status, 401);
  assert.equal(afterLogout.json.error.code, 'UNAUTHENTICATED');
});

test('login with wrong password returns generic 401', async () => {
  const result = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { username: 'shanhe', password: 'wrong-pass1' }
  });
  assert.equal(result.status, 401);
  assert.equal(result.json.error.code, 'INVALID_CREDENTIALS');
});

test('five failed logins lock further attempts', async () => {
  await api('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'rater', password: 'rater2026' }
  });

  for (let index = 0; index < 5; index += 1) {
    const result = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { username: 'rater', password: `wrong${index}pass` }
    });
    assert.equal(result.status, 401);
  }

  const locked = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { username: 'rater', password: 'rater2026' }
  });
  assert.equal(locked.status, 429);
  assert.equal(locked.json.error.code, 'RATE_LIMITED');
  assert.ok(locked.json.error.details.retryAfter > 0);
});

test('me without cookie returns 401', async () => {
  const result = await api('/api/v1/auth/me');
  assert.equal(result.status, 401);
});

test('root serves the frontend shell', async () => {
  const result = await api('/');
  assert.equal(result.status, 200);
  assert.ok(result.text.includes('山河有声'));
});
