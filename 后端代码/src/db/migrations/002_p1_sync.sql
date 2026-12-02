-- 002_p1_sync.sql · P1 足迹/设置同步
-- 只补设置字段，记忆表沿用 001 的文字/元数据设计。

ALTER TABLE user_settings
  ADD COLUMN watermark INTEGER NOT NULL DEFAULT 1 CHECK (watermark IN (0, 1));
