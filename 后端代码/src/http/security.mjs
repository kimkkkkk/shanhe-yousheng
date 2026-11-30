import { randomUUID } from 'node:crypto';
import { SECURITY_HEADERS } from '../../../config/security.mjs';
import { ApiError } from './errors.mjs';

export function requestId(req, res, next) {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

export function securityHeaders(req, res, next) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  next();
}

export function noStoreForApi(req, res, next) {
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}

/**
 * 浏览器写请求的同源校验：
 * - 有 Origin 时必须与当前 host 或白名单一致；
 * - 有 Sec-Fetch-Site 时必须是 same-origin / none；
 * - 非浏览器客户端（curl）不带这些头时放行，由认证与限流兜底。
 */
export function originGuard(config) {
  const allowed = new Set(config.allowedOrigins || []);
  return (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();

    const origin = req.get('origin');
    if (origin) {
      const expected = `${req.protocol}://${req.get('host')}`;
      if (origin !== expected && !allowed.has(origin)) {
        return next(new ApiError(403, 'FORBIDDEN', '请求来源不被允许'));
      }
    }

    const site = req.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') {
      return next(new ApiError(403, 'FORBIDDEN', '跨站请求被拒绝'));
    }

    next();
  };
}

export function requestLogger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    if (process.env.LOG_REQUESTS === '1') {
      console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });
  next();
}
