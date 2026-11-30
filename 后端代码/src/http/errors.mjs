export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFound(message = '资源不存在') {
  return new ApiError(404, 'NOT_FOUND', message);
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let status = Number(error.status) || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || '服务器开小差了';

  if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_REQUEST';
    message = '请求体不是合法 JSON';
  } else if (error.type === 'entity.too.large') {
    status = 413;
    code = 'INVALID_REQUEST';
    message = '请求体过大';
  } else if (error.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    code = 'IMAGE_TOO_LARGE';
    message = '图片超过 8MB，请压缩后再试';
  } else if (String(error.code || '').startsWith('LIMIT_')) {
    status = 400;
    code = 'INVALID_REQUEST';
    message = '上传内容不合法';
  }

  if (status >= 500) {
    // 预期内的上游错误（AI 超时等）不打印堆栈；只记录真正的内部异常。
    if (error.name !== 'ApiError') {
      console.error(`[${req.id || '-'}] ${req.method} ${req.path}`, error.stack || error);
    }
    message = '服务器开小差了，请稍后再试';
  }

  const payload = {
    error: {
      code,
      message,
      requestId: req.id
    }
  };
  if (error.details) payload.error.details = error.details;

  res.status(status).json(payload);
}
