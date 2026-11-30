/** AI 解说 API 客户端：multipart 上传压缩图，不接触任何密钥。 */
export class AiApiError extends Error {
  constructor(code, message, { status, requestId, details } = {}) {
    super(message);
    this.name = 'AiApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.details = details;
  }
}

export async function requestAiNarration({
  blob,
  placeId,
  sceneId,
  dialectId = 'mandarin',
  detail = 'low',
  fetchImpl = globalThis.fetch,
  timeoutMs = 40000
} = {}) {
  if (!blob) throw new AiApiError('INVALID_IMAGE', '没有可用的图片');

  const form = new FormData();
  form.append('image', blob, 'photo.jpg');
  form.append('placeId', placeId);
  form.append('sceneId', sceneId);
  form.append('dialectId', dialectId);
  form.append('detail', detail);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl('/api/v1/ai/narrate', {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new AiApiError('AI_TIMEOUT', '生成超时，请稍后再试');
    }
    throw new AiApiError('NETWORK_ERROR', '网络连接失败，请稍后再试');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // 非 JSON 响应
  }

  if (!response.ok) {
    const error = data?.error || {};
    throw new AiApiError(error.code || 'AI_ERROR', error.message || '生成失败，请稍后再试', {
      status: response.status,
      requestId: error.requestId,
      details: error.details
    });
  }

  return data;
}
