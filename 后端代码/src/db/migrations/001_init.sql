-- 001_init.sql · 山河有声 v2.0 初始结构
-- 原则：不存图片、不存原始坐标；账号只存用户名与密码哈希。

CREATE TABLE IF NOT EXISTS users (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  username           TEXT    NOT NULL COLLATE NOCASE,
  password_hash      TEXT    NOT NULL,
  recovery_code_hash TEXT,
  status             TEXT    NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'disabled')),
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL,
  last_login_at      TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username ON users (username COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT    PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT    NOT NULL UNIQUE,
  created_at   TEXT    NOT NULL,
  expires_at   TEXT    NOT NULL,
  last_seen_at TEXT,
  revoked_at   TEXT,
  ip_hash      TEXT,
  user_agent   TEXT
);

CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_sessions_expires ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS memories (
  id             TEXT    PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id       TEXT    NOT NULL,
  scene_id       TEXT    NOT NULL,
  title          TEXT    NOT NULL,
  narration_text TEXT    NOT NULL,
  dialect_id     TEXT    NOT NULL DEFAULT 'mandarin',
  params_json    TEXT    NOT NULL DEFAULT '{}'
                 CHECK (json_valid(params_json)),
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_memories_user_created ON memories (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_dialect TEXT    NOT NULL DEFAULT 'wu',
  speech_rate     REAL    NOT NULL DEFAULT 1.0
                  CHECK (speech_rate BETWEEN 0.5 AND 2.0),
  auto_locate     INTEGER NOT NULL DEFAULT 1 CHECK (auto_locate IN (0, 1)),
  theme           TEXT    NOT NULL DEFAULT 'auto'
                  CHECK (theme IN ('auto', 'light', 'dark')),
  reduced_motion  INTEGER NOT NULL DEFAULT 0 CHECK (reduced_motion IN (0, 1)),
  updated_at      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  scope      TEXT    NOT NULL,
  usage_date TEXT    NOT NULL,
  feature    TEXT    NOT NULL CHECK (feature IN ('narration')),
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at TEXT    NOT NULL,
  UNIQUE (scope, usage_date, feature)
);

CREATE INDEX IF NOT EXISTS ix_ai_usage_date ON ai_usage (usage_date);
