import { Router } from 'express';
import { ApiError } from '../http/errors.mjs';
import { sessionCookieOptions, parseCookies } from '../http/cookies.mjs';
import {
  LoginLimiter,
  createSession,
  findUserByUsername,
  getSessionFromRequest,
  hashPassword,
  publicUser,
  revokeSessionByToken,
  validatePassword,
  validateUsername,
  verifyPassword
} from '../services/auth.mjs';
import { nowIso, withTransaction } from '../db/database.mjs';

function setSessionCookie(res, token, expiresAt, config) {
  const maxAge = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  res.cookie(config.cookieName, token, sessionCookieOptions(config, maxAge));
}

function clearSessionCookie(res, config) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(config.cookieSecure),
    path: '/'
  });
}

export function createAuthRouter({ db, config, limiter = new LoginLimiter() }) {
  const router = Router();
  const registerLimiter = new LoginLimiter({
    windowMs: 60 * 60 * 1000,
    max: config.registerLimitMax ?? 5
  });

  router.post('/register', async (req, res, next) => {
    try {
      const registerGate = registerLimiter.check(req.ip);
      if (!registerGate.allowed) {
        throw new ApiError(429, 'RATE_LIMITED', '注册过于频繁，请稍后再试', {
          retryAfter: registerGate.retryAfter
        });
      }
      registerLimiter.fail(req.ip);

      const body = req.body || {};
      const username = validateUsername(body.username);
      if (!username.ok) throw new ApiError(400, 'INVALID_USERNAME', username.message);
      const password = validatePassword(body.password);
      if (!password.ok) throw new ApiError(400, 'WEAK_PASSWORD', password.message);

      const passwordHash = await hashPassword(password.value, config.bcryptRounds);

      let userId;
      try {
        userId = withTransaction(db, () => {
          const result = db
            .prepare(
              `INSERT INTO users (username, password_hash, created_at, updated_at)
               VALUES (?, ?, ?, ?)`
            )
            .run(username.value, passwordHash, nowIso(), nowIso());
          const id = Number(result.lastInsertRowid);
          db.prepare('INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)').run(id, nowIso());
          return id;
        });
      } catch (error) {
        if (/UNIQUE constraint failed: users\.username/.test(String(error.message))) {
          throw new ApiError(409, 'USERNAME_TAKEN', '这个用户名已经被使用了');
        }
        throw error;
      }

      const user = findUserByUsername(db, username.value);
      const session = createSession(db, {
        userId,
        remember: false,
        config,
        ip: req.ip,
        userAgent: req.get('user-agent')
      });
      setSessionCookie(res, session.token, session.expiresAt, config);

      res.status(201).json({ user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const body = req.body || {};
      const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
      const rawPassword = typeof body.password === 'string' ? body.password : '';
      if (!rawUsername || !rawPassword) {
        throw new ApiError(400, 'INVALID_REQUEST', '请输入用户名和密码');
      }

      const key = LoginLimiter.key(req.ip, rawUsername);
      const gate = limiter.check(key);
      if (!gate.allowed) {
        throw new ApiError(429, 'RATE_LIMITED', '尝试次数过多，请稍后再试', {
          retryAfter: gate.retryAfter
        });
      }

      const user = findUserByUsername(db, rawUsername);
      const valid =
        user &&
        user.status === 'active' &&
        (await verifyPassword(rawPassword, user.password_hash));

      if (!valid) {
        limiter.fail(key);
        throw new ApiError(401, 'INVALID_CREDENTIALS', '用户名或密码错误');
      }

      limiter.success(key);
      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(
        nowIso(),
        nowIso(),
        user.id
      );

      const session = createSession(db, {
        userId: user.id,
        remember: body.remember === true,
        config,
        ip: req.ip,
        userAgent: req.get('user-agent')
      });
      setSessionCookie(res, session.token, session.expiresAt, config);

      res.json({ user: publicUser(findUserByUsername(db, rawUsername)) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', (req, res, next) => {
    try {
      const token = parseCookies(req.headers.cookie)[config.cookieName];
      if (token) revokeSessionByToken(db, token);
      clearSessionCookie(res, config);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', (req, res, next) => {
    try {
      const session = getSessionFromRequest(req, db, config);
      if (!session) throw new ApiError(401, 'UNAUTHENTICATED', '请先登录');
      res.json({
        user: {
          id: Number(session.user.id),
          username: session.user.username,
          createdAt: session.user.created_at,
          lastLoginAt: session.user.last_login_at ?? null
        }
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
