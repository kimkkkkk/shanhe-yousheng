# 后端代码

> 当前状态：**Express + SQLite + 认证 + AI 解说 + 足迹/设置同步已可运行**。注册、登录、退出、当前用户、健康检查、AI 解说、文字足迹与设置同步已实现。

## 目录

```text
后端代码/
├─ server.mjs                 # 启动入口：读配置 → 迁移 → 监听
├─ src/
│  ├─ app.mjs                 # Express 应用：安全头、JSON、路由、静态、错误处理
│  ├─ config.mjs              # .env 读取、AI/服务配置
│  ├─ db/
│  │  ├─ database.mjs         # node:sqlite 连接、迁移、事务
│  │  └─ migrations/001_init.sql、002_p1_sync.sql
│  ├─ http/                   # cookies、错误、请求 ID、Origin 校验
│  ├─ routes/auth.mjs         # 注册/登录/退出/me
│  ├─ routes/ai.mjs           # AI 解说：图片校验、配额、方言
│  ├─ routes/memories.mjs     # 足迹文字同步
│  ├─ routes/settings.mjs     # 设置同步
│  └─ services/
│     ├─ auth.mjs             # bcrypt、会话、登录限流
│     ├─ deepseek.mjs         # DeepSeek Chat Completions 客户端
│     └─ narration.mjs        # 6 段提示词与 JSON 校验
└─ scripts/smoke-deepseek.mjs # 真实 AI 联调
```

## 运行

环境：Node.js **24+**（使用内置 `node:sqlite`，无需原生编译）。

```bash
npm install          # 首次
npm start            # http://localhost:4173
npm run preview      # 服务 前端代码/dist，http://localhost:4174
node 后端代码/server.mjs --port 4300 --root 前端代码
```

首次启动会自动创建 `后端代码/data/shanhe.db` 并执行迁移；数据库文件已被 `.gitignore` 忽略。

## 查看数据库

推荐用只读脚本，不会显示密码哈希或会话 Token：

```bash
npm.cmd run db:users
npm.cmd run db:users -- --user Kim
```

也可以直接双击项目根目录的 **`db-users.cmd`**，或在命令行运行：

```bash
node db-users.mjs
```

也可以把 `后端代码/data/shanhe.db` 用 **DB Browser for SQLite** 只读打开，重点看：

- `users`：账号、状态、注册时间、最近登录时间；
- `sessions`：有效会话数量（不要复制/公开 Token 哈希）；
- `memories`：足记文字记录；
- `user_settings`：方言、语速、自动定位、题字；
- `ai_usage`：每日 AI 次数统计。

服务运行时数据库处于 WAL 模式，建议用脚本查看；如果复制备份，请同时复制 `shanhe.db`、`shanhe.db-wal`、`shanhe.db-shm`，或先停止服务。

## 已实现接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 版本、uptime、数据库状态；数据库异常返回 503 |
| POST | `/api/v1/auth/register` | 用户名 + 密码注册，自动登录 |
| POST | `/api/v1/auth/login` | 登录，支持 `remember` 30 天 |
| POST | `/api/v1/auth/logout` | 撤销当前会话并清 Cookie |
| GET | `/api/v1/auth/me` | 当前用户；未登录 401 |
| POST | `/api/v1/ai/narrate` | multipart 图片 + 地点/场景/方言 → 6 段解说；游客/登录配额 |
| GET | `/api/v1/memories` | 当前用户的文字足迹列表（分页 ≤50） |
| POST | `/api/v1/memories` | 新建文字足迹；只收文字/元数据 |
| PUT | `/api/v1/memories/:id` | 按客户端 ID 幂等新建/更新（同步用） |
| DELETE | `/api/v1/memories/:id` | 删除自己的足迹；越权返回 404 |
| GET | `/api/v1/settings` | 默认方言、语速、自动定位、题字 |
| PUT | `/api/v1/settings` | 部分更新设置 |

安全行为：

- 密码 `bcrypt`（cost 12），数据库只存哈希；
- 会话 Token 32 字节随机值，数据库只存 SHA-256；Cookie `HttpOnly + SameSite=Lax`，生产 `Secure`；
- 登录失败 5 次 / 15 分钟锁定；注册 5 次 / 小时 / IP；
- 写请求校验 `Origin` 与 `Sec-Fetch-Site`，跨站返回 403；
- 统一错误体 `{ error: { code, message, requestId } }`，500 不返回堆栈；
- 请求体上限 64KB；API 响应 `no-store`；安全头与前端构建共用 `config/security.mjs`。

限流当前是**进程内存**实现，单机有效；多实例部署前需换成 Redis。

## 环境变量

| 变量 | 用途 | 是否必需 |
| --- | --- | --- |
| `SESSION_SECRET` | 会话签名/IP 哈希 | 必需 |
| `DATABASE_PATH` | SQLite 文件路径 | 可选（默认 `后端代码/data/shanhe.db`） |
| `DEEPSEEK_API_KEY` | 调用 `deepseek-flash` | 使用 AI 时必需 |
| `DEEPSEEK_BASE_URL` | 默认 `https://api.deepseek.com` | 可选 |
| `DEEPSEEK_MODEL` | 默认 `deepseek-flash` | 可选 |
| `DEEPSEEK_TIMEOUT_MS` | 默认 25000 | 可选 |
| `BCRYPT_ROUNDS` | 默认 12 | 可选 |
| `PORT` / `HOST` | 默认 4173 / 0.0.0.0 | 可选 |
| `TRUST_PROXY` | 反向代理后设为 `1` | 可选 |
| `APP_ORIGINS` | 额外允许的 Origin，逗号分隔 | 可选 |

> `.env` 已在 `.gitignore` 中；仓库只提交 `.env.example`。Key 只放后端，前端永远拿不到。

## 测试

```bash
npm test          # 62 个单元测试（含 DeepSeek 客户端与 6 段校验）
npm run test:api  # 26 个接口测试（认证 + AI + 同步，临时数据库，真实 HTTP）
```

接口测试覆盖：健康检查、迁移、注册、重名、弱密码、非法用户名、跨域拒绝、登录、me、退出、错误密码、5 次失败锁定、无 Cookie 401、AI 6 段/配额/退款/城市地点、足迹 CRUD/越权/脱敏、设置校验。

## 已实现：DeepSeek 客户端（2026-11-30）

| 文件 | 职责 |
| --- | --- |
| `src/services/deepseek.mjs` | 请求、超时、错误码映射；默认关闭思考模式 |
| `src/services/narration.mjs` | 图片 data URL、6 段提示词、JSON 严格校验 |
| `scripts/smoke-deepseek.mjs` | 文字 ping + 小图生成 6 段解说 |

真实联调：文字 ping 约 0.4 秒；视觉解说约 5 秒、约 1098 tokens（关闭思考模式后 completion 从 1555 降到 481）。

```bash
npm run ai:smoke
```

约束：图片只在内存中转 base64，不落盘、不进日志；模型返回必须是 6 段固定标题，否则按 `AI_INVALID_OUTPUT` 处理。

## 待实现

| 能力 | 状态 |
| --- | --- |
| `POST /api/v1/ai/narrate` | ✅ 已实现（图片内存转发、方言风格、配额、超时/失败退款、6 段校验） |
| 足迹文字同步 | ✅ 已实现（GET/POST/PUT/DELETE，不含图片/坐标） |
| 设置同步 | ✅ 已实现（方言、语速、自动定位、题字） |
| 修改密码 / 恢复码 / 注销 | P1 |
| 审计日志 | P1，表设计已留 |
| 生产部署 | 反向代理、备份、进程守护 |

## 与前端的关系

前端仍保持「照片只在本机保存」的隐私边界。AI 时图片只经后端内存转发给 DeepSeek；服务器不保存照片、缩略图、原始坐标。
