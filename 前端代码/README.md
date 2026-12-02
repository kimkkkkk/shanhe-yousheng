# 前端代码

现有 PWA 前端 + 真实登录/注册页。原生 JavaScript + Canvas，无框架、无打包器，开发时无需构建。

## 目录

```text
前端代码/
├─ index.html              # 应用壳、图标 sprite、登录入口
├─ login.html              # 登录页（真实 API）
├─ register.html           # 注册页（真实 API）
├─ manifest.webmanifest    # PWA 清单
├─ sw.js                   # Service Worker（离线缓存，登录页不缓存）
├─ src/
│  ├─ app.js               # 状态、渲染、交互、定位、足迹、登录态
│  ├─ styles.css           # 视觉系统与响应式
│  ├─ auth/
│  │  ├─ client.js         # /api/v1/auth 客户端（Cookie 会话）
│  │  ├─ page.js           # 登录/注册表单逻辑
│  │  └─ auth.css          # 登录/注册页样式
│  ├─ data/                # 13 场景、5 方言、53 地标、明信片文案
│  ├─ logic/               # 识别、解说、文案、明信片、地理、图片、语音
│  └─ ui/                  # 修图、明信片工作室
├─ assets/                 # 示例风景 SVG
├─ icons/                  # PWA 图标
└─ scripts/                # build.mjs、check-dist.mjs、make-icons.py
```

## 运行

从仓库根目录启动：

```bash
npm install
npm start        # 后端代码/server.mjs 默认把 前端代码/ 当作站点根目录
# http://localhost:4173
```

也可以直接用任意静态服务器指向本目录，但登录/注册需要后端；只做前端预览时可访问 `/login.html` 查看表单（提交会失败）。

**不要**把 `前端代码/` 本身当部署目录用于生产；生产请用：

```bash
npm run build    # 输出 前端代码/dist/
```

## 登录与账号（2026-11-30 接入）

- 页面：`/login.html`、`/register.html`；
- 首页右上角 `#auth-entry`：游客显示“登录”，登录后显示用户名 + 绿点；
- 设置面板顶部的“账号”组：登录入口或用户名 / 退出登录；
- 会话完全由后端 `HttpOnly` Cookie 维护，前端不保存 Token、不接触 API Key；
- 登录/注册成功后回到 `next` 参数指定的页面（默认 `/`）；
- 登录页、注册页**不进入 Service Worker 缓存**，避免把认证页当成离线应用壳；
- 退出登录会调用 `POST /api/v1/auth/logout`，失败也会清本地界面状态。

```bash
npm run test:e2e:auth   # 需后端 + Chrome 调试端口
```

## 说明

- 页面通过根路径引用资源（`/src/app.js`、`/assets/...`），所以必须把 `前端代码/` 作为站点根目录；
- 生产构建会写入 `dist/_headers`、`.nojekyll`、`robots.txt`，并把构建哈希写进 `sw.js`；
- 结果页默认只显示「生成解说」入口，不展示本地解说；点击后才调用 `/api/v1/ai/narrate`；
- 生成前可选普通话、四川话、粤语、东北话、吴语、陕西话；选择结果随请求发送给后端，由提示词决定文本风格；
- 生成成功后可用「播放」按所选方言的 locale/语音提示朗读；设备没有对应语音包时会用普通话代读并提示；
- 成功后展示 6 段解说（行楷）；失败只显示重试提示，不回退展示本地解说；
- 结果页不出现“AI / DeepSeek / AI 生成”等字样，隐私说明只写“生成时临时发送、不保存”；
- 已加入 **333 个地级市/自治州/盟**（不含港澳台和直辖市，直辖市由省级地区覆盖）：城市卡只显示基础概况，缺失的史料/诗句/美食明确写“资料未收录”，不编造；坐标来自阿里云 DataV 行政区划 GeoJSON，是行政中心参考点，不是景点坐标；商用前需再核对数据许可；
- 已加入 **34 个省级地区**：搜索“浙江”等省份时，可直接点「确定」以省域为地点，不必被限定到热门景点；地区卡只讲基础概况；
- 登录后自动同步足迹文字与设置：本地照片不上传，云端卡片在缺少原图时显示“文字已同步”占位；
- 设置按 `updatedAt` 合并：本机改过且更新，则上传；新设备没有本地时间戳时以云端为准；
- 同步失败保留本地数据，设置/保存/删除会在稍后重试；设置页和足迹页都可手动「同步」；
- Service Worker 预缓存 `src/auth/client.js`、`src/api/ai.js` 与 `src/api/sync.js`，登录页与 API 不走缓存；
- `scripts/build.mjs` 从仓库根 `package.json` 读取版本号，从 `config/security.mjs` 读取安全头。
