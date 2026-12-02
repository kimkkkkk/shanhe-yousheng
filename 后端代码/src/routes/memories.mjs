/**
 * 足迹文字同步：只收文字与元数据，不接收图片、base64、原始坐标。
 * 同一用户最多 500 条；单条参数 JSON 上限 8KB。
 */
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { DIALECTS } from '../../../前端代码/src/data/dialects.js';
import { nowIso, withTransaction } from '../db/database.mjs';
import { ApiError } from '../http/errors.mjs';
import { getSessionFromRequest } from '../services/auth.mjs';

const MAX_MEMORIES = 500;
const MAX_PARAMS_BYTES = 8 * 1024;
const MEMORY_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DIALECT_IDS = new Set(['mandarin', ...DIALECTS.map((dialect) => dialect.id)]);
const PARAM_KEYS = new Set([
  'summary',
  'sceneName',
  'placeName',
  'confidence',
  'palette',
  'momentDraft',
  'momentStyle',
  'momentSeed',
  'placeMeta',
  'imageName'
]);

function requireUser(req, db, config) {
  const session = getSessionFromRequest(req, db, config);
  if (!session) throw new ApiError(401, 'UNAUTHENTICATED', '请先登录');
  return session.user;
}

function text(value, field, max, { required = true } = {}) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw && required) throw new ApiError(400, 'INVALID_REQUEST', `${field} 不能为空`);
  if (raw.length > max) throw new ApiError(400, 'INVALID_REQUEST', `${field} 过长`);
  return raw;
}

function parseParams(value) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'INVALID_REQUEST', 'params 必须是对象');
  }
  const safe = {};
  for (const key of PARAM_KEYS) {
    if (value[key] !== undefined) safe[key] = value[key];
  }
  const json = JSON.stringify(safe);
  if (Buffer.byteLength(json, 'utf8') > MAX_PARAMS_BYTES) {
    throw new ApiError(400, 'INVALID_REQUEST', 'params 过大');
  }
  return safe;
}

function parseCreatedAt(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : nowIso();
}

function normalizeMemory(body, id) {
  const placeId = text(body.placeId, 'placeId', 64);
  const sceneId = text(body.sceneId, 'sceneId', 64);
  const title = text(body.title, 'title', 100);
  const narrationText = text(body.narrationText, 'narrationText', 8000, { required: false });
  const dialectId = String(body.dialectId || 'mandarin');
  if (!DIALECT_IDS.has(dialectId)) {
    throw new ApiError(400, 'INVALID_REQUEST', '方言不在白名单内');
  }
  return {
    id,
    placeId,
    sceneId,
    title,
    narrationText,
    dialectId,
    params: parseParams(body.params),
    createdAt: parseCreatedAt(body.createdAt)
  };
}

function serialize(row) {
  let params = {};
  try {
    params = JSON.parse(row.params_json || '{}');
  } catch {
    params = {};
  }
  return {
    id: row.id,
    placeId: row.place_id,
    sceneId: row.scene_id,
    title: row.title,
    narrationText: row.narration_text,
    dialectId: row.dialect_id,
    params,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function getOwned(db, id, userId) {
  return db
    .prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?')
    .get(id, userId);
}

export function createMemoriesRouter({ db, config }) {
  const router = Router();

  router.get('/', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 20));
      const total = Number(
        db.prepare('SELECT COUNT(*) AS total FROM memories WHERE user_id = ?').get(user.id).total
      );
      const rows = db
        .prepare(
          `SELECT * FROM memories
           WHERE user_id = ?
           ORDER BY created_at DESC, updated_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(user.id, pageSize, (page - 1) * pageSize);
      res.json({ items: rows.map(serialize), page, pageSize, total });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      const id = randomUUID();
      const memory = normalizeMemory(req.body || {}, id);
      withTransaction(db, () => {
        const count = Number(
          db.prepare('SELECT COUNT(*) AS total FROM memories WHERE user_id = ?').get(user.id).total
        );
        if (count >= MAX_MEMORIES) {
          throw new ApiError(400, 'INVALID_REQUEST', '足迹数量已达上限');
        }
        db.prepare(
          `INSERT INTO memories
             (id, user_id, place_id, scene_id, title, narration_text, dialect_id, params_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          memory.id,
          user.id,
          memory.placeId,
          memory.sceneId,
          memory.title,
          memory.narrationText,
          memory.dialectId,
          JSON.stringify(memory.params),
          memory.createdAt,
          nowIso()
        );
      });
      res.status(201).json(serialize(getOwned(db, id, user.id)));
    } catch (error) {
      next(error);
    }
  });

  router.put('/:id', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      const id = String(req.params.id || '');
      if (!MEMORY_ID_RE.test(id)) throw new ApiError(400, 'INVALID_REQUEST', '足迹 ID 不合法');

      const existing = db
        .prepare('SELECT user_id, created_at FROM memories WHERE id = ?')
        .get(id);
      if (existing && Number(existing.user_id) !== Number(user.id)) {
        throw new ApiError(404, 'NOT_FOUND', '足迹不存在');
      }

      const memory = normalizeMemory(req.body || {}, id);
      withTransaction(db, () => {
        if (existing) {
          db.prepare(
            `UPDATE memories
             SET place_id = ?, scene_id = ?, title = ?, narration_text = ?,
                 dialect_id = ?, params_json = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          ).run(
            memory.placeId,
            memory.sceneId,
            memory.title,
            memory.narrationText,
            memory.dialectId,
            JSON.stringify(memory.params),
            nowIso(),
            id,
            user.id
          );
          return;
        }

        const count = Number(
          db.prepare('SELECT COUNT(*) AS total FROM memories WHERE user_id = ?').get(user.id).total
        );
        if (count >= MAX_MEMORIES) {
          throw new ApiError(400, 'INVALID_REQUEST', '足迹数量已达上限');
        }
        db.prepare(
          `INSERT INTO memories
             (id, user_id, place_id, scene_id, title, narration_text, dialect_id, params_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          memory.id,
          user.id,
          memory.placeId,
          memory.sceneId,
          memory.title,
          memory.narrationText,
          memory.dialectId,
          JSON.stringify(memory.params),
          memory.createdAt,
          nowIso()
        );
      });

      res.json(serialize(getOwned(db, id, user.id)));
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', (req, res, next) => {
    try {
      const user = requireUser(req, db, config);
      const id = String(req.params.id || '');
      if (!MEMORY_ID_RE.test(id)) throw new ApiError(400, 'INVALID_REQUEST', '足迹 ID 不合法');
      const result = db
        .prepare('DELETE FROM memories WHERE id = ? AND user_id = ?')
        .run(id, user.id);
      if (Number(result.changes) === 0) throw new ApiError(404, 'NOT_FOUND', '足迹不存在');
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
