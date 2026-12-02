/** 足迹/设置同步客户端。只发文字与元数据，不发图片或坐标。 */
export class SyncApiError extends Error {
  constructor(code, message, { status, details } = {}) {
    super(message);
    this.name = 'SyncApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw new SyncApiError('SYNC_TIMEOUT', '同步超时，请稍后重试');
    throw new SyncApiError('SYNC_NETWORK', '网络连接失败，稍后会自动重试');
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) return null;
  let data = null;
  try {
    data = await response.json();
  } catch {
    // 非 JSON 响应
  }
  if (!response.ok) {
    const error = data?.error || {};
    throw new SyncApiError(error.code || 'SYNC_ERROR', error.message || '同步失败', {
      status: response.status,
      details: error.details
    });
  }
  return data;
}

export function listMemories({ page = 1, pageSize = 50, fetchImpl, timeoutMs } = {}) {
  return request(`/memories?page=${page}&pageSize=${pageSize}`, { fetchImpl, timeoutMs });
}

export function putMemory(memory, { fetchImpl, timeoutMs } = {}) {
  return request(`/memories/${encodeURIComponent(memory.id)}`, {
    method: 'PUT',
    body: memory,
    fetchImpl,
    timeoutMs
  });
}

export function deleteMemory(id, { fetchImpl, timeoutMs } = {}) {
  return request(`/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    fetchImpl,
    timeoutMs
  });
}

export function getSettings({ fetchImpl, timeoutMs } = {}) {
  return request('/settings', { fetchImpl, timeoutMs });
}

export function putSettings(settings, { fetchImpl, timeoutMs } = {}) {
  return request('/settings', {
    method: 'PUT',
    body: settings,
    fetchImpl,
    timeoutMs
  });
}
