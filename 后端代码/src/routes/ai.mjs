/**
 * POST /api/v1/ai/narrate
 * 图片只进内存 → DeepSeek → 返回 6 段解说；不落盘、不入库、不写日志。
 */
import { Router } from 'express';
import multer from 'multer';
import { placeById } from '../../../前端代码/src/data/places.js';
import { sceneById } from '../../../前端代码/src/data/scenes.js';
import { DIALECTS } from '../../../前端代码/src/data/dialects.js';
import { getAiConfig } from '../config.mjs';
import { withTransaction } from '../db/database.mjs';
import { ApiError } from '../http/errors.mjs';
import { getSessionFromRequest, hashIp } from '../services/auth.mjs';
import { AiError, createDeepSeekClient } from '../services/deepseek.mjs';
import { generateNarration } from '../services/narration.mjs';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const DIALECT_MAP = new Map([
  ['mandarin', { id: 'mandarin', name: '普通话', note: '标准普通话' }],
  ...DIALECTS.map((dialect) => [dialect.id, dialect])
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 6 },
  fileFilter(req, file, done) {
    done(null, ALLOWED_MIME.has(file.mimetype));
  }
});

function sniffImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function usageDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function resetAtIso() {
  const now = new Date();
  const shanghai = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  shanghai.setUTCHours(24, 0, 0, 0);
  return new Date(shanghai.getTime() - 8 * 60 * 60 * 1000).toISOString();
}

function reserveUsage(db, scope, limit) {
  return withTransaction(db, () => {
    const date = usageDate();
    const row = db
      .prepare(
        "SELECT count FROM ai_usage WHERE scope = ? AND usage_date = ? AND feature = 'narration'"
      )
      .get(scope, date);
    const used = row ? Number(row.count) : 0;

    if (used >= limit) {
      throw new ApiError(429, 'AI_QUOTA_EXCEEDED', '今天的生成次数已用完', {
        limit,
        used,
        remaining: 0,
        resetAt: resetAtIso()
      });
    }

    db.prepare(
      `INSERT INTO ai_usage (scope, usage_date, feature, count, updated_at)
       VALUES (?, ?, 'narration', 1, ?)
       ON CONFLICT (scope, usage_date, feature)
       DO UPDATE SET count = count + 1, updated_at = excluded.updated_at`
    ).run(scope, date, new Date().toISOString());

    return {
      limit,
      used: used + 1,
      remaining: Math.max(0, limit - used - 1),
      resetAt: resetAtIso()
    };
  });
}

function refundUsage(db, scope) {
  withTransaction(db, () => {
    const date = usageDate();
    db.prepare(
      "UPDATE ai_usage SET count = count - 1 WHERE scope = ? AND usage_date = ? AND feature = 'narration'"
    ).run(scope, date);
    db.prepare(
      "DELETE FROM ai_usage WHERE scope = ? AND usage_date = ? AND feature = 'narration' AND count <= 0"
    ).run(scope, date);
  });
}

function mapAiError(error) {
  if (error instanceof ApiError) return error;
  if (!(error instanceof AiError)) return error;

  switch (error.code) {
    case 'AI_TIMEOUT':
      return new ApiError(504, 'AI_TIMEOUT', '生成超时，请稍后再试');
    case 'AI_INVALID_OUTPUT':
    case 'AI_EMPTY':
      return new ApiError(502, 'AI_INVALID_OUTPUT', '生成内容不完整，请重试');
    case 'AI_NETWORK':
      return new ApiError(503, 'AI_UNAVAILABLE', '生成服务暂时不可用，请稍后再试');
    case 'AI_AUTH':
    case 'AI_UPSTREAM':
    case 'AI_RATE_LIMIT':
      return new ApiError(502, 'AI_UPSTREAM', '生成服务暂时不可用，请稍后再试');
    default:
      return new ApiError(502, 'AI_UPSTREAM', '生成服务暂时不可用，请稍后再试');
  }
}

export function createAiRouter({ db, config, aiClient }) {
  const router = Router();

  function resolveClient() {
    if (aiClient) return aiClient;
    try {
      return createDeepSeekClient(getAiConfig());
    } catch {
      throw new ApiError(503, 'AI_NOT_CONFIGURED', '生成服务暂未配置，请稍后再试');
    }
  }

  async function handleNarrate(req, res, next) {
    const started = Date.now();
    let reserved = null;
    let scope = '';
    let limit = config.guestAiLimit;

    try {
      const session = getSessionFromRequest(req, db, config);
      scope = session ? `u:${session.user.id}` : `ip:${hashIp(req.ip, config.sessionSecret)}`;
      limit = session ? config.userAiLimit : config.guestAiLimit;

      const file = req.file;
      if (!file || !file.buffer?.length) {
        throw new ApiError(400, 'INVALID_IMAGE', '请上传一张 JPEG / PNG / WebP 图片');
      }
      const sniffed = sniffImage(file.buffer);
      if (!sniffed || sniffed !== file.mimetype) {
        throw new ApiError(400, 'INVALID_IMAGE', '图片格式不受支持或与声明不一致');
      }

      const body = req.body || {};
      const place = placeById(String(body.placeId || '').trim());
      if (!place) throw new ApiError(400, 'INVALID_REQUEST', '地点不存在，请重新选点');
      const scene = sceneById(String(body.sceneId || '').trim());
      if (!scene) throw new ApiError(400, 'INVALID_REQUEST', '场景不存在，请重新识别');
      const dialect = DIALECT_MAP.get(String(body.dialectId || 'mandarin').trim());
      if (!dialect) throw new ApiError(400, 'INVALID_REQUEST', '方言不存在，请重新选择');

      reserved = reserveUsage(db, scope, limit);
      const result = await generateNarration({
        client: resolveClient(),
        imageBuffer: file.buffer,
        mime: file.mimetype,
        place,
        scene,
        dialect,
        detail: body.detail === 'high' ? 'high' : 'low'
      });

      res.json({
        ok: true,
        source: 'ai',
        requestId: req.id,
        narration: result.narration,
        dialect: { id: dialect.id, name: dialect.name },
        usage: reserved,
        meta: {
          model: result.model,
          durationMs: Date.now() - started
        }
      });
    } catch (error) {
      if (reserved) {
        try {
          refundUsage(db, scope);
        } catch {
          // 退款失败不应覆盖原始错误
        }
      }
      const mapped = mapAiError(error);
      if (!(mapped instanceof ApiError)) return next(mapped);
      if (process.env.LOG_REQUESTS === '1') {
        console.error(`[ai] ${req.id} ${mapped.code} ${Date.now() - started}ms`);
      }
      next(mapped);
    }
  }

  router.post('/narrate', (req, res, next) => {
    upload.single('image')(req, res, (error) => {
      if (error) return next(error);
      handleNarrate(req, res, next).catch(next);
    });
  });

  return router;
}
