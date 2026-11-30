import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthApiError, createAuthApi } from '../../前端代码/src/auth/client.js';

function response(payload, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

function captureFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test('me returns the current user and sends same-origin credentials', async () => {
  const fetchImpl = captureFetch(() => response({ user: { id: 1, username: 'shanhe' } }));
  const api = createAuthApi({ fetchImpl });
  const result = await api.me();

  assert.equal(result.user.username, 'shanhe');
  assert.equal(fetchImpl.calls[0].url, '/api/v1/auth/me');
  assert.equal(fetchImpl.calls[0].options.credentials, 'same-origin');
});

test('login posts JSON with remember flag', async () => {
  const fetchImpl = captureFetch(() => response({ user: { id: 1, username: 'shanhe' } }));
  const api = createAuthApi({ fetchImpl });
  await api.login('shanhe', 'shanhe2026', true);

  assert.equal(fetchImpl.calls[0].url, '/api/v1/auth/login');
  assert.equal(fetchImpl.calls[0].options.method, 'POST');
  assert.equal(fetchImpl.calls[0].options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(fetchImpl.calls[0].options.body), {
    username: 'shanhe',
    password: 'shanhe2026',
    remember: true
  });
});

test('server error maps to AuthApiError with code and request id', async () => {
  const fetchImpl = captureFetch(() =>
    response(
      { error: { code: 'INVALID_CREDENTIALS', message: '用户名或密码错误', requestId: 'req_1' } },
      { status: 401 }
    )
  );
  const api = createAuthApi({ fetchImpl });

  await assert.rejects(
    () => api.login('shanhe', 'wrong'),
    (error) => {
      assert.ok(error instanceof AuthApiError);
      assert.equal(error.code, 'INVALID_CREDENTIALS');
      assert.equal(error.status, 401);
      assert.equal(error.requestId, 'req_1');
      return true;
    }
  );
});

test('logout handles 204 without JSON', async () => {
  const fetchImpl = captureFetch(() => response(null, { status: 204 }));
  const api = createAuthApi({ fetchImpl });
  const result = await api.logout();
  assert.equal(result, null);
});

test('network failure maps to NETWORK_ERROR', async () => {
  const fetchImpl = async () => {
    throw new TypeError('fetch failed');
  };
  const api = createAuthApi({ fetchImpl });
  await assert.rejects(
    () => api.me(),
    (error) => error.code === 'NETWORK_ERROR'
  );
});

test('abort maps to NETWORK_TIMEOUT', async () => {
  const fetchImpl = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        },
        { once: true }
      );
    });

  const api = createAuthApi({ fetchImpl, timeoutMs: 20 });
  await assert.rejects(
    () => api.me(),
    (error) => error.code === 'NETWORK_TIMEOUT'
  );
});
