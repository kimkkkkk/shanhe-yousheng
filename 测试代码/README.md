# 测试代码

## 已有

### 接口测试 `api/`（26 个，全部通过）

| 文件 | 覆盖 |
| --- | --- |
| `auth.test.js` | 健康检查、迁移、注册、重名、弱密码、非法用户名、跨域拒绝、登录、me、退出、错误密码、5 次失败锁定、无 Cookie 401、静态首页 |
| `ai.test.js` | AI 解说 6 段返回、游客/用户配额、图片魔数、未知地点/方言、超时/格式错误退款 |
| `sync.test.js` | 足迹文字 CRUD、账号隔离、参数脱敏、分页；设置默认/部分更新/校验 |

```bash
npm run test:api
```

接口测试会创建临时 SQLite 数据库，不污染 `后端代码/data/`。

### 单元测试 `unit/`（62 个，全部通过）

| 文件 | 覆盖 |
| --- | --- |
| `deepseek.test.js` | DeepSeek 客户端请求格式、超时/错误映射、提示词、6 段 JSON 校验 |
| `auth-client.test.js` | 登录/注册/退出客户端与错误处理 |
| `recognizer.test.js` | 场景分类、指标、文件名提示、异常图像 |
| `geo.test.js` | 球面距离、方位角、附近匹配、坐标兜底 |
| `narration.test.js` | 6 段式普通话/方言解说、时长、语音分段、文稿 |
| `copywriter.test.js` | 4 种朋友圈语气、确定性 |
| `data.test.js` | 53 个地点数据完整性、333 个地级市、34 个省级地区、搜索 |
| `postcard.test.js` | 明信片标题/短句校验、调色板、2:3 尺寸 |

```bash
npm test
```

测试通过相对路径 `../../前端代码/src/` 直接导入源码，无需构建。

### 浏览器验收 `e2e/`（Chrome DevTools Protocol）

| 脚本 | 内容 |
| --- | --- |
| `browser-check.mjs` | 移动端布局、上传、定位、方言、选点、修图、足迹、设置、离线 |
| `postcard-check.mjs` | 明信片工作室、换文案、换构图 |
| `postcard-export-check.mjs` | 4K PNG 导出尺寸校验 |
| `prototype-check.mjs` | 原型交互自检：登录/注册、AI 状态、首页、足迹、设置、隐私页 |
| `prototype-shots.mjs` | 原型评审截图（P-01–P-07，输出到 `原型图/图片/`） |
| `auth-flow.mjs` | 真实登录 E2E：注册→登录态→设置→退出→错误密码→再登录 |
| `ai-flow.mjs` | 真实 AI E2E：演示图→选方言→生成 6 段→播放按钮→配额扣减 |
| `sync-flow.mjs` | 同步 E2E：保存足迹→设置同步→清本机→从云端拉回→删除云端 |
| `city-sample.mjs` | 城市样本：搜索“洛阳”→选城市→城市卡与生成入口 |
| `region-confirm.mjs` | 地区确认：搜索“浙江”→点确定→地区卡，不强制选景点 |
| `capture.mjs` / `metrics.mjs` | 截图与识别指标导出 |
| `cdp.mjs` | 最小 CDP 封装（连接、导航、点击、截图） |

运行前提：Chrome 以 `--remote-debugging-port=9333` 启动，本地服务器已在 `4173`（可用 `APP_URL` 覆盖）。

```bash
npm run test:e2e
npm run test:e2e:auth
npm run test:e2e:ai
npm run test:e2e:sync
```

截图输出到 `测试代码/artifacts/shots/`（已 gitignore）。

## 缺口

- 已补 **后端接口测试**（登录、鉴权、越权、参数校验、AI、足迹/设置同步）；
- 已有 **登录、AI、同步流程 E2E**；
- 没有测试覆盖率统计，也没有 CI 中的 E2E（当前 E2E 依赖本机 Chrome 调试端口）；
- 没有测试数据工厂；API 测试目前按文件创建临时数据库。
