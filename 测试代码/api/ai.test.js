import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, migrate } from '../../后端代码/src/db/database.mjs';
import { createApp } from '../../后端代码/src/app.mjs';
import { getServerConfig } from '../../后端代码/src/config.mjs';
import { AiError } from '../../后端代码/src/services/deepseek.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const tempDir = mkdtempSync(join(tmpdir(), 'shanhe-ai-'));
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
  registerLimitMax: 1000,
  guestAiLimit: 2,
  userAiLimit: 3
});

const HEADINGS = ['画面', '此地', '旧事', '风物', '诗里', '收束'];
const paragraph = '湖面很安静，远处的山把轮廓压得很低，风从水面上慢慢吹过来。';
const narration = {
  title: '一湖山影，日色淡妆',
  paragraphs: HEADINGS.map((heading) => ({ heading, text: paragraph }))
};

let mode = 'ok';
const aiClient = {
  async chat() {
    if (mode === 'timeout') throw new AiError('AI_TIMEOUT', 'timeout');
    if (mode === 'invalid') throw new AiError('AI_INVALID_OUTPUT', 'bad json');
    return {
      text: JSON.stringify(narration),
      usage: { total_tokens: 100 },
      requestId: 'fake',
      model: 'deepseek-flash'
    };
  }
};

const app = createApp({ db, config, aiClient });
const server = app.listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const base = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((done) => server.close(done));
  db.close();
  rmSync(tempDir, { recursive: true, force: true });
});

beforeEach(() => {
  mode = 'ok';
  db.exec('DELETE FROM ai_usage');
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

function imageForm({ mime = 'image/jpeg', bytes = JPEG, placeId = 'westlake', sceneId = 'lake-mirror', dialectId = 'mandarin' } = {}) {
  const form = new FormData();
  form.append('image', new Blob([bytes], { type: mime }), 'photo.jpg');
  form.append('placeId', placeId);
  form.append('sceneId', sceneId);
  form.append('dialectId', dialectId);
  form.append('detail', 'low');
  return form;
}

async function requestAi({ form = imageForm(), cookie, origin = base } = {}) {
  const headers = { origin };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${base}/api/v1/ai/narrate`, {
    method: 'POST',
    headers,
    body: form
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // ignore
  }
  return { status: response.status, json, cookies: response.headers.getSetCookie() };
}

async function register(username) {
  const response = await fetch(`${base}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ username, password: 'shanhe2026' })
  });
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith('shanhe_session='));
  return { status: response.status, cookie: cookie ? cookie.split(';')[0] : '' };
}

test('guest AI narration returns six paragraphs and quota usage', async () => {
  const result = await requestAi();
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.source, 'ai');
  assert.equal(result.json.narration.paragraphs.length, 6);
  assert.equal(result.json.usage.limit, 2);
  assert.equal(result.json.usage.used, 1);
  assert.equal(result.json.usage.remaining, 1);
  assert.equal(result.json.dialect.name, '普通话');
  assert.ok(result.json.requestId);

  const row = db
    .prepare("SELECT count FROM ai_usage WHERE feature = 'narration'")
    .get();
  assert.equal(Number(row.count), 1);
});

test('guest quota is enforced after two calls', async () => {
  assert.equal((await requestAi()).status, 200);
  assert.equal((await requestAi()).status, 200);

  const third = await requestAi();
  assert.equal(third.status, 429);
  assert.equal(third.json.error.code, 'AI_QUOTA_EXCEEDED');
  assert.equal(third.json.error.details.remaining, 0);
  assert.ok(third.json.error.details.resetAt);
});

test('invalid image magic is rejected without consuming quota', async () => {
  const result = await requestAi({
    form: imageForm({ bytes: Buffer.from('not-an-image') })
  });
  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, 'INVALID_IMAGE');
  const row = db.prepare('SELECT COUNT(*) AS total FROM ai_usage').get();
  assert.equal(Number(row.total), 0);
});

test('unknown place is rejected', async () => {
  const result = await requestAi({ form: imageForm({ placeId: 'not-a-place' }) });
  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, 'INVALID_REQUEST');
});

test('unknown dialect is rejected', async () => {
  const result = await requestAi({ form: imageForm({ dialectId: 'klingon' }) });
  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, 'INVALID_REQUEST');
});

test('AI timeout returns 504 and refunds quota', async () => {
  mode = 'timeout';
  const failed = await requestAi();
  assert.equal(failed.status, 504);
  assert.equal(failed.json.error.code, 'AI_TIMEOUT');

  const row = db.prepare('SELECT COUNT(*) AS total FROM ai_usage').get();
  assert.equal(Number(row.total), 0, 'failed generation must refund quota');

  mode = 'ok';
  const recovered = await requestAi();
  assert.equal(recovered.status, 200);
  assert.equal(recovered.json.usage.used, 1);
});

test('city-level place is accepted', async () => {
  const city = await requestAi({ form: imageForm({ placeId: 'city-luoyang' }) });
  assert.equal(city.status, 200);
  assert.equal(city.json.narration.paragraphs.length, 6);

  const region = await requestAi({ form: imageForm({ placeId: 'region-zhejiang' }) });
  assert.equal(region.status, 200);
  assert.equal(region.json.narration.paragraphs.length, 6);
});

test('logged-in user uses the higher quota', async () => {
  const account = await register('aiuser');
  assert.equal(account.status, 201);

  const result = await requestAi({ cookie: account.cookie });
  assert.equal(result.status, 200);
  assert.equal(result.json.usage.limit, 3);
  assert.equal(result.json.usage.remaining, 2);
});

test('invalid model output maps to 502 and refunds quota', async () => {
  mode = 'invalid';
  const result = await requestAi();
  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, 'AI_INVALID_OUTPUT');
  const row = db.prepare('SELECT COUNT(*) AS total FROM ai_usage').get();
  assert.equal(Number(row.total), 0);
});
