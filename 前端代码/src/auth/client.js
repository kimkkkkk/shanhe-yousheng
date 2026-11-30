/**
 * 认证 API 客户端。同域 Cookie 会话，不接触 API Key。
 */
export class AuthApiError extends Error {
  constructor(code, message, { status, requestId, details } = {}) {
    super(message);
    this.name = 'AuthApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.details = details;
  }
}

export function createAuthApi({ fetchImpl = globalThis.fetch, baseUrl = '/api/v1', timeoutMs = 15000 } = {}) {
  async function request(path, { method = 'GET', body } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal
      });
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new AuthApiError('NETWORK_TIMEOUT', '网络超时，请稍后再试');
      }
      throw new AuthApiError('NETWORK_ERROR', '无法连接服务器，请检查网络');
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 204) return null;

    let data = null;
    try {
      data = await response.json();
    } catch {
      // 非 JSON 响应，下面按错误处理
    }

    if (!response.ok) {
      const error = data?.error || {};
      throw new AuthApiError(
        error.code || 'UNKNOWN_ERROR',
        error.message || '请求失败，请稍后再试',
        {
          status: response.status,
          requestId: error.requestId,
          details: error.details
        }
      );
    }

    return data;
  }

  return {
    me: () => request('/auth/me'),
    login: (username, password, remember = false) =>
      request('/auth/login', { method: 'POST', body: { username, password, remember } }),
    register: (username, password) =>
      request('/auth/register', { method: 'POST', body: { username, password } }),
    logout: () => request('/auth/logout', { method: 'POST' })
  };
}
