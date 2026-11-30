/**
 * DeepSeek 客户端（无第三方依赖，Node 内置 fetch）。
 * 只负责 HTTP 与错误映射；提示词与 JSON 校验在 narration.mjs。
 */

export class AiError extends Error {
  constructor(code, message, { status, requestId } = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

const STATUS_TO_CODE = {
  400: 'AI_BAD_REQUEST',
  401: 'AI_AUTH',
  402: 'AI_QUOTA',
  403: 'AI_AUTH',
  429: 'AI_RATE_LIMIT',
  500: 'AI_UPSTREAM',
  502: 'AI_UPSTREAM',
  503: 'AI_UPSTREAM',
  504: 'AI_TIMEOUT'
};

/** baseUrl 可以是 https://api.deepseek.com 或带 /v1，均拼到 /chat/completions。 */
export function chatCompletionsUrl(baseUrl) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return `${base}/chat/completions`;
}

/**
 * @param {{ apiKey: string, baseUrl: string, model: string, timeoutMs?: number }} config
 * @param {{ fetchImpl?: typeof fetch }} deps
 */
export function createDeepSeekClient(config, { fetchImpl = globalThis.fetch } = {}) {
  if (!config?.apiKey) throw new Error('缺少 DeepSeek API Key');
  if (typeof fetchImpl !== 'function') throw new Error('fetch 不可用');

  const url = chatCompletionsUrl(config.baseUrl);
  const timeoutMs = Number(config.timeoutMs) || 25000;

  async function chat({
    messages,
    maxTokens = 1200,
    temperature = 0.6,
    responseFormat,
    thinking = 'disabled',
    timeoutMs: perCallTimeout
  } = {}) {
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new AiError('AI_BAD_REQUEST', 'messages 不能为空');
    }

    const controller = new AbortController();
    const effectiveTimeout = Number(perCallTimeout) || timeoutMs;
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);

    const body = {
      model: config.model,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: false,
      thinking: { type: thinking === 'enabled' ? 'enabled' : 'disabled' }
    };
    if (responseFormat) body.response_format = responseFormat;

    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new AiError('AI_TIMEOUT', 'AI 请求超时');
      }
      throw new AiError('AI_NETWORK', 'AI 网络请求失败');
    } finally {
      clearTimeout(timer);
    }

    const requestId = response.headers?.get?.('x-request-id') || undefined;

    if (!response.ok) {
      const code = STATUS_TO_CODE[response.status] || 'AI_UPSTREAM';
      throw new AiError(code, `AI 服务返回 ${response.status}`, {
        status: response.status,
        requestId
      });
    }

    const data = await response.json().catch(() => null);
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) {
      throw new AiError('AI_EMPTY', 'AI 未返回内容', { requestId });
    }

    return {
      text,
      usage: data.usage ?? null,
      requestId: requestId || data.id,
      model: data.model || config.model
    };
  }

  return {
    chat,
    info: () => ({ baseUrl: config.baseUrl, model: config.model, timeoutMs })
  };
}
