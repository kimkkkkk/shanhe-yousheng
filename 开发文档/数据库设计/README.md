# 数据库设计

已产出正式数据库设计，建表与迁移以它为准：

| 文档 | 内容 |
| --- | --- |
| [数据库设计 v1](数据库设计-v1.md) | SQLite 表结构、DDL、索引、事务、保留清理、备份与 PostgreSQL 迁移路径 |

## 核心结论

- 数据库：SQLite 单文件，开启 WAL、外键、`busy_timeout`；
- 表：`users`、`sessions`、`memories`、`user_settings`、`ai_usage`、`schema_migrations`（P1 可选 `audit_logs`）；
- **不存图片、缩略图、base64、原始定位坐标**；
- 账号只存用户名与 `bcrypt` 哈希；会话只存 Token 哈希；
- 足迹只存文字、地点、场景、方言与参数，单用户上限 500 条；
- AI 配额用 `ai_usage(scope, usage_date, feature, count)` 计数，`scope` 为 `u:<id>` 或 `ip:<hmac>`；
- 迁移文件按 `001_init.sql`、`002_*.sql` 编号，每天备份保留 7 天。

> 迁移到 PostgreSQL 时，按文档第 11 节逐项替换类型与 JSON 实现，业务查询保持参数化。
