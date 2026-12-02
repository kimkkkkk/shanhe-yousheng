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
const tempDir = mkdtempSync(join(tmpdir(), 'shanhe-sync-'));
const db = openDatabase(join(tempDir, 'test.db'));
migrate(db);

const config = getServerConfig({
  databasePath: join(tempDir, 'test.db'),
  frontendRoot: resolve(ROOT, '前端代码'),
  sessionSecret: 'test-secret-0123456789abcdef',
  bcryptRounds: 4,
  nodeEnv: 'test',
  cookieSecure: false,
  allowedOrigins: [],
  registerLimitMax: 1000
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

async function request(path, { method = 'GET', body, cookie } = {}) {
  const headers = { origin: base };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 204 无响应体
  }
  return { status: response.status, json };
}

async function register(username) {
  const response = await fetch(`${base}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ username, password: 'shanhe2026' })
  });
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith('shanhe_session='));
  return cookie ? cookie.split(';')[0] : '';
}

const memory = {
  placeId: 'westlake',
  sceneId: 'lake-mirror',
  title: '西湖：一湖烟水半城诗',
  narrationText: '【画面】湖面很安静。\n【此地】西湖在杭州。',
  dialectId: 'wu',
  params: {
    summary: '湖光山色',
    placeName: '西湖',
    sceneName: '湖光山色',
    imageName: '西湖.jpg',
    lat: 30.2,
    image: 'data:image/jpeg;base64,AAAA'
  },
  createdAt: '2026-11-28T09:30:00.000Z'
};

test('sync endpoints require login', async () => {
  assert.equal((await request('/api/v1/memories')).status, 401);
  assert.equal((await request('/api/v1/settings')).status, 401);
});

test('settings default, partial update and validation', async () => {
  const cookie = await register('settings_user');
  const initial = await request('/api/v1/settings', { cookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.json.defaultDialect, 'wu');
  assert.equal(initial.json.watermark, true);

  const updated = await request('/api/v1/settings', {
    method: 'PUT',
    cookie,
    body: { defaultDialect: 'sichuan', speechRate: 1.1, autoLocate: true, watermark: false }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.defaultDialect, 'sichuan');
  assert.equal(updated.json.speechRate, 1.1);
  assert.equal(updated.json.autoLocate, true);
  assert.equal(updated.json.watermark, false);
  assert.ok(updated.json.updatedAt);

  assert.equal(
    (await request('/api/v1/settings', { method: 'PUT', cookie, body: { speechRate: 9 } })).status,
    400
  );
  assert.equal(
    (await request('/api/v1/settings', { method: 'PUT', cookie, body: { defaultDialect: 'klingon' } }))
      .status,
    400
  );
});

test('memory create, list, update and delete', async () => {
  const cookie = await register('memory_user');
  const created = await request('/api/v1/memories', {
    method: 'POST',
    cookie,
    body: memory
  });
  assert.equal(created.status, 201);
  assert.ok(created.json.id);
  assert.equal(created.json.title, memory.title);
  assert.equal(created.json.params.imageName, '西湖.jpg');
  assert.equal(created.json.params.lat, undefined, 'raw coordinates must be dropped');
  assert.equal(created.json.params.image, undefined, 'image data must never be stored');
  assert.equal(created.json.createdAt, memory.createdAt);

  const listed = await request('/api/v1/memories?page=1&pageSize=10', { cookie });
  assert.equal(listed.status, 200);
  assert.equal(listed.json.total, 1);
  assert.equal(listed.json.items[0].id, created.json.id);

  const updated = await request(`/api/v1/memories/${created.json.id}`, {
    method: 'PUT',
    cookie,
    body: { ...memory, title: '西湖：雨后初晴' }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.title, '西湖：雨后初晴');
  assert.equal(updated.json.createdAt, memory.createdAt);

  const deleted = await request(`/api/v1/memories/${created.json.id}`, {
    method: 'DELETE',
    cookie
  });
  assert.equal(deleted.status, 204);
  const afterDelete = await request('/api/v1/memories', { cookie });
  assert.equal(afterDelete.json.total, 0);
});

test('memories are isolated per account', async () => {
  const owner = await register('memory_owner');
  const other = await register('memory_other');
  const created = await request('/api/v1/memories', {
    method: 'POST',
    cookie: owner,
    body: memory
  });
  const id = created.json.id;

  const otherList = await request('/api/v1/memories', { cookie: other });
  assert.equal(otherList.json.total, 0);

  const steal = await request(`/api/v1/memories/${id}`, {
    method: 'PUT',
    cookie: other,
    body: memory
  });
  assert.equal(steal.status, 404);
  assert.equal(
    (await request(`/api/v1/memories/${id}`, { method: 'DELETE', cookie: other })).status,
    404
  );
});

test('memory pagination respects pageSize cap', async () => {
  const cookie = await register('memory_page');
  for (let i = 0; i < 3; i += 1) {
    await request('/api/v1/memories', {
      method: 'POST',
      cookie,
      body: { ...memory, title: `第 ${i + 1} 段` }
    });
  }
  const page = await request('/api/v1/memories?page=2&pageSize=2', { cookie });
  assert.equal(page.status, 200);
  assert.equal(page.json.items.length, 1);
  assert.equal(page.json.page, 2);
  assert.equal(page.json.pageSize, 2);
  assert.equal(page.json.total, 3);
});

