# 山河有声 · Shanhe Yousheng

> 让每一张风景，开口讲故事。

上传一张风景照片，应用在本机完成画面理解，生成普通话 + 方言双语音解；读取定位或手动选点后，讲出此地的历史文化；还能修图、做水墨明信片、生成朋友圈文案，并把记忆收进本机足迹。

当前仓库是**带登录、AI 解说、足迹/设置同步的全栈应用**：前端仍是可离线使用的 PWA，后端是 Node.js + Express + SQLite。前端、后端、数据库、测试与 Spec 文档都放在对应目录。

---

## 目录导航

| 目录 | 放什么 | 当前状态 |
| --- | --- | --- |
| [需求文档](需求文档/README.md) | 需求说明、用户故事、验收标准、参考截图 | PRD 与 28 条用户故事已产出（PRD v1.0） |
| [原型图](原型图/README.md) | 页面原型、交互说明、线框图 | P-01–P-07 全部首版已产出 |
| [开发文档](开发文档/README.md) | 架构、接口设计、数据库设计、部署与协作 | 接口 v1 与数据库 v1 已产出 |
| [前端代码](前端代码/README.md) | PWA + 登录/注册页 | 登录、AI、足迹/设置同步已接真实 API |
| [后端代码](后端代码/README.md) | 服务端、API、数据库访问 | Express + SQLite + 认证 + AI + 同步已实现 |
| [测试代码](测试代码/README.md) | 单元测试、E2E、验收脚本 | 62 个单元测试 + 26 个 API 测试 + 浏览器验收 |
| [Render 部署](开发文档/Render部署.md) | Render Blueprint 全栈部署步骤 | 推荐上线方式 |
| [宝塔部署](开发文档/宝塔部署.md) | 阿里云 + 宝塔 + Nginx + Node 逐步清单 | 国内服务器可选 |

根目录保留的是**工程入口与部署配置**：`package.json`、`start.cmd`、`config/`（安全头）、`deploy/`、`Dockerfile`、`docker-compose.yml`、`render.yaml`、`netlify.toml`、`vercel.json`、`wrangler.toml`、`.github/`。这些文件必须留在根目录才能被工具识别。

> `_acl-recovery/` 是本次修复 Windows 文件权限时生成的诊断与回退记录，不属于项目内容，确认无问题后可删除。

---

## 手机 / 朋友临时访问

双击根目录的 **`start-public.cmd`**：

1. 自动启动本地服务；
2. 自动建立临时公网 HTTPS 隧道（优先 localtunnel，失败回退 Serveo / Cloudflare）；
3. 终端会打印一个可分享的 `https://...` 地址；
4. 手机或朋友打开该地址即可。

限制：

- 电脑必须保持开机联网；
- 这个地址是临时的，免费隧道可能随时断开或过期，重启脚本后会得到新地址；
- Serveo 免费隧道首次打开会显示安全提示，点「Continue to Site」即可；
- 不要把正式账号密码交给不可信的人；
- 这不是 Render 长期部署，只适合试用和给朋友看。


## 快速开始

环境：Node.js **24+**（后端使用内置 `node:sqlite`）。前端本身仍可离线运行。

```bash
npm install
npm start
# 打开 http://localhost:4173
```

Windows 上也可以双击 `start.cmd`。如果终端提示「node 不是命令」，说明 Node 未加入 PATH，可先安装 Node.js，或使用 `start.cmd` 的兜底路径。

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm start` | 启动本地全栈服务（默认 `http://localhost:4173`） |
| `npm run start:public` | 启动本地服务 + 临时 HTTPS 隧道 |
| `npm test` | 运行 62 个单元测试 |
| `npm run test:api` | 运行 26 个接口测试（认证 + AI + 同步，临时数据库） |
| `npm run test:e2e:auth` | 登录注册全流程 E2E（需后端 + Chrome 调试端口） |
| `npm run test:e2e:ai` | 结果页 AI 全流程 E2E（会消耗少量 DeepSeek Token） |
| `npm run test:e2e:sync` | 足迹/设置同步 E2E（注册→保存→拉回→删除） |
| `npm run test:e2e:city` | 地级市 E2E（搜索洛阳→选城市→城市卡） |
| `npm run test:e2e:region` | 地区确认 E2E（搜索浙江→点确定→不选景点） |
| `npm run db:users` | 只读查看用户、会话、足迹、设置统计（不显示密码） |
| 双击 `db-users.cmd` | 同上，适合不熟悉命令行的场景 |
| `npm run build` | 生成生产站点 `前端代码/dist/` |
| `npm run check:dist` | 45 项上线前检查 |
| `npm run preview` | 以生产安全头预览 `前端代码/dist/`（端口 4174） |
| `npm run test:e2e` | 浏览器验收（需 Chrome 开启 `--remote-debugging-port=9333`） |

---

## AI 配置

AI 解说的密钥只放本机后端环境变量，不进仓库：

```bash
# Windows
Copy-Item .env.example .env
# macOS / Linux
cp .env.example .env
# 填入真实 Key 与 SESSION_SECRET
# 建库并启动（首次会自动迁移）
npm start
# 真实联调（文字 ping + 一张小图）
npm run ai:smoke
```

`.env` 已被 `.gitignore` 忽略；前端与仓库中都不会出现 Key。

---

## 与 v1.1 的差异

- 原有前端代码、素材、构建脚本整体迁入 `前端代码/`，路径已同步更新；
- 单元测试迁入 `测试代码/unit/`，E2E 脚本迁入 `测试代码/e2e/`；
- 发布包与 v1.1 站点快照归档到 `开发文档/发布产物/`；
- 后端目录建立，但目前仍只有「静态文件服务 + 健康检查」，**没有登录、API、数据库**。

原有说明保留在 [v1.1 产品与技术说明](开发文档/v1.1-产品与技术说明.md)。下一步工作与缺口清单见 [开发文档/00-缺口清单与下一步](开发文档/00-缺口清单与下一步.md)。
