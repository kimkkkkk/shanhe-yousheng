/**
 * 账号与会话服务。密码使用 bcrypt 哈希，会话只存 Token 的 SHA-256。
 */
import bcrypt from 'bcryptjs';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { nowIso } from '../db/database.mjs';
import { parseCookies } from '../http/cookies.mjs';

export const USERNAME_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]{3,20}$/;
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;

export function validateUsername(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!USERNAME_RE.test(value)) {
    return { ok: false, message: '用户名需为 3–20 位中文、字母、数字或下划线' };
  }
  if (/^\d+$/.test(value)) {
    return { ok: false, message: '用户名不能是纯数字' };
  }
  return { ok: true, value };
}

export function validatePassword(raw) {
  const value = typeof raw === 'string' ? raw : '';
  if (!PASSWORD_RE.test(value)) {
    return { ok: false, message: '密码需为 8–64 位，且至少包含一个字母和一个数字' };
  }
  return { ok: true, value };
}

export async function hashPassword(password, rounds = 12) {
  return bcrypt.hash(password, rounds);
}

export async function verifyPassword(password, hash) {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function hashIp(ip, secret) {
  return createHmac('sha256', secret).update(String(ip || 'unknown')).digest('hex');
}

export function publicUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? null
  };
}

export function findUserByUsername(db, username) {
  return db
    .prepare(
      `SELECT id, username, password_hash, status, created_at, last_login_at
       FROM users WHERE username = ?`
    )
    .get(String(username).trim());
}

export function createSession(db, { userId, remember, config, ip, userAgent }) {
  const token = randomBytes(32).toString('base64url');
  const days = remember ? config.rememberDays : config.sessionDays;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions
       (id, user_id, token_hash, created_at, expires_at, last_seen_at, revoked_at, ip_hash, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  ).run(
    randomUUID(),
    userId,
    hashToken(token),
    nowIso(),
    expiresAt,
    nowIso(),
    ip ? hashIp(ip, config.sessionSecret) : null,
    String(userAgent || '').slice(0, 200)
  );

  return { token, expiresAt };
}

export function getSessionByToken(db, token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at,
              u.id AS user_id, u.username, u.created_at, u.last_login_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
         AND u.status = 'active'`
    )
    .get(hashToken(token), nowIso());

  if (!row) return null;
  return {
    sessionId: row.session_id,
    expiresAt: row.expires_at,
    user: {
      id: Number(row.user_id),
      username: row.username,
      created_at: row.created_at,
      last_login_at: row.last_login_at
    }
  };
}

export function getSessionFromRequest(req, db, config) {
  const cookies = parseCookies(req.headers.cookie);
  return getSessionByToken(db, cookies[config.cookieName]);
}

export function revokeSessionByToken(db, token) {
  if (!token) return 0;
  const result = db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
    .run(nowIso(), hashToken(token));
  return Number(result.changes || 0);
}

export function revokeAllForUser(db, userId) {
  return db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(nowIso(), userId);
}

export function cleanupExpiredSessions(db) {
  return db
    .prepare(
      `DELETE FROM sessions
       WHERE expires_at < ?
          OR (revoked_at IS NOT NULL AND revoked_at < ?)`
    )
    .run(
      new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    );
}

/** 登录失败限流：同一 IP + 用户名，15 分钟 5 次。 */
export class LoginLimiter {
  constructor({ windowMs = 15 * 60 * 1000, max = 5 } = {}) {
    this.windowMs = windowMs;
    this.max = max;
    this.buckets = new Map();
  }

  static key(ip, username) {
    return `${ip || 'unknown'}|${String(username || '').trim().toLowerCase()}`;
  }

  check(key, now = Date.now()) {
    const entry = this.buckets.get(key);
    if (!entry || entry.resetAt <= now) return { allowed: true };
    if (entry.count >= this.max) {
      return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
    }
    return { allowed: true };
  }

  fail(key, now = Date.now()) {
    const entry = this.buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    entry.count += 1;
  }

  success(key) {
    this.buckets.delete(key);
  }
}
