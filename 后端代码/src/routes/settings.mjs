/**
 * 设置同步：只同步默认方言、语速、自动定位、修图题字。
 * 主题/减少动效保留在表中，暂不开放前端。
 */
import { Router } from 'express';
import { DIALECTS } from '../../../前端代码/src/data/dialects.js';
import { nowIso } from '../db/database.mjs';
import { ApiError } from '../http/errors.mjs';
import { getSessionFromRequest } from '../services/auth.mjs';

const DIALECT_IDS = new Set(['mandarin', ...DIALECTS.map((dialect) => dialect.id)]);
const THEMES = new Set(['auto', 'light', 'dark']);

function requireUser(req, db, config) {
  const session = getSessionFromRequest(req, db, config);
  if (!session) throw new ApiError(401, 'UNAUTHENTICATED', '请先登录');
  return session.user;
}

function readSettings(db, userId) {
  let row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  if (!row) {
    db.prepare(
      'INSERT INTO user_settings (user_id, default_dialect, speech_rate, auto_locate, watermark, theme, reduced_motion, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, 'wu', 1.0, 1, 1, 'auto', 0, nowIso());
    row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  }
  return row;
}

function serialize(row) {
  return {
    defaultDialect: row.default_dialect,
    speechRate: Number(row.speech_rate),
    autoLocate: Boolean(row.auto_locate),
    watermark: Boolean(row.watermark),
    theme: row.theme,
    reducedMotion: Boolean(row.reduced_motion),
    updatedAt: row.updated_at
  };
}

function validatePartial(body) {
  const patch = {};
  if (body.defaultDialect !== undefined) {
    if (!DIALECT_IDS.has(String(body.defaultDialect))) {
      throw new ApiError(400, 'INVALID_REQUEST', '方言不在白名单内');
    }
    patch.defaultDialect = String(body.defaultDialect);
  }
  if (body.speechRate !== undefined) {
    const rate = Number(body.speechRate);
    if (!Number.isFinite(rate) || rate < 0.5 || rate > 2) {
      throw new ApiError(400, 'INVALID_REQUEST', '语速需在 0.5–2.0 之间');
    }
    patch.speechRate = rate;
  }
  for (const key of ['autoLocate', 'watermark', 'reducedMotion']) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'boolean') {
        throw new ApiError(400, 'INVALID_REQUEST', `${key} 必须是布尔值`);
      }
      patch[key] = body[key];
    }
  }
  if (body.theme !== undefined) {
    if (!THEMES.has(String(body.theme))) {
      throw new ApiError(400, 'INVALID_REQUEST', '主题不在白名单内');
    }
    patch.theme = String(body.theme);
  }
  return patch;
}

export function createSettingsRouter({ db, config }) {
  const router = Router();

  router.get('/', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      res.json(serialize(readSettings(db, user.id)));
    } catch (error) {
      next(error);
    }
  });

  router.put('/', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      const patch = validatePartial(req.body || {});
      const current = readSettings(db, user.id);

      const merged = {
        defaultDialect: patch.defaultDialect ?? current.default_dialect,
        speechRate: patch.speechRate ?? Number(current.speech_rate),
        autoLocate: patch.autoLocate ?? Boolean(current.auto_locate),
        watermark: patch.watermark ?? Boolean(current.watermark),
        theme: patch.theme ?? current.theme,
        reducedMotion: patch.reducedMotion ?? Boolean(current.reduced_motion),
        updatedAt: nowIso()
      };

      db.prepare(
        `UPDATE user_settings
         SET default_dialect = ?, speech_rate = ?, auto_locate = ?, watermark = ?,
             theme = ?, reduced_motion = ?, updated_at = ?
         WHERE user_id = ?`
      ).run(
        merged.defaultDialect,
        merged.speechRate,
        merged.autoLocate ? 1 : 0,
        merged.watermark ? 1 : 0,
        merged.theme,
        merged.reducedMotion ? 1 : 0,
        merged.updatedAt,
        user.id
      );

      res.json(serialize(readSettings(db, user.id)));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
