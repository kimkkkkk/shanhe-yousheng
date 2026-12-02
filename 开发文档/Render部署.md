# 部署到 Render

> 这是全栈部署：Render 同时运行 Node/Express、SQLite 和前端静态文件。  
> 不要使用 Netlify/Vercel/Cloudflare Pages 的纯静态托管，否则登录、AI、同步接口都会 404。

## 前置条件

- 一个 Render 账号；
- 仓库已推送到 GitHub：<https://github.com/kimkkkkk/shanhe-yousheng>；
- Render 的 **Starter** 计划和一块 **1GB 持久磁盘**（免费实例不适合保存账号和同步数据）；
- 一个 DeepSeek API Key（只填在 Render 环境变量里，不要提交到仓库）。

## 方式一：Blueprint（推荐）

仓库根目录已经提供 `render.yaml`。

1. 打开 <https://dashboard.render.com/blueprints>；
2. 点 **New Blueprint Instance**；
3. 连接 GitHub，选择 `kimkkkkk/shanhe-yousheng`；
4. Render 读取 `render.yaml`，会创建：
   - Node Web Service；
   - 1GB 持久磁盘，挂载到 `/var/data`；
   - 自动生成的 `SESSION_SECRET`；
   - 需要你填写的 `DEEPSEEK_API_KEY`；
5. 填入 DeepSeek Key，创建服务；
6. 等构建结束，Render 给出类似：

```text
https://shanhe-yousheng-xxxx.onrender.com
```

7. 打开该 HTTPS 地址，注册账号、上传照片、测试同步；
8. 手机浏览器用「添加到主屏幕」安装。

## 方式二：手动创建 Web Service

如果不想用 Blueprint：

| 配置项 | 值 |
| --- | --- |
| Runtime | Node |
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Plan | Starter |
| Disk Mount Path | `/var/data` |
| Disk Size | 1 GB |

环境变量：

```text
NODE_VERSION=24
NODE_ENV=production
FRONTEND_ROOT=前端代码/dist
DATABASE_PATH=/var/data/shanhe.db
TRUST_PROXY=1
SESSION_SECRET=自动生成的长随机字符串
DEEPSEEK_API_KEY=你的Key
```

`APP_ORIGINS` 可以不填：同源请求会按 Render 的 `Host` 自动匹配。只有绑定额外域名、需要跨域时才填。

## 为什么必须是 Web Service，不是 Static Site

这个项目现在包含：

- 注册/登录/会话；
- AI 解说接口；
- 足迹文字和设置同步；
- SQLite 数据库。

这些都需要 Node 进程和持久磁盘，纯静态托管无法运行。

## 部署后检查

1. 打开 `/api/health`，应返回 `{"ok":true,"db":"up"}`；
2. 打开首页，确认不是 404；
3. 注册一个账号，登录，刷新后仍保持登录；
4. 上传照片，生成一次 AI 解说；
5. 换浏览器/设备登录，确认足迹文字和设置同步；
6. 手机用 HTTPS 地址打开，允许定位，安装到桌面；
7. 把 HTTPS 地址发给朋友测试。

## 成本与限制

- Render 持久磁盘需要付费计划；
- SQLite 是单写者，当前只适合单实例，不要水平扩容；
- 聊天里出现过 DeepSeek Key，建议先在 DeepSeek 控制台轮换，再把新 Key 填到 Render；
- 朋友使用 AI 会消耗你的 Key 额度，现有上限是游客 5 次/天、登录用户 30 次/天；
- 生产数据库在 `/var/data/shanhe.db`，需要定期备份；
- 中国大陆访问 Render 的延迟取决于区域；新加坡区域通常比美国更快。

## 备份

在 Render Shell 中或通过临时下载备份：

```bash
sqlite3 /var/data/shanhe.db ".backup '/var/data/shanhe-backup.db'"
```

如果镜像没有 `sqlite3`，用项目脚本只读导出用户和足迹信息，或先在本地停止服务后复制 `.db`、`.db-wal`、`.db-shm`。

## 更新

Blueprint 已开启 `autoDeploy: true`；推送 `main` 后 Render 自动重新构建。

更新后注意：

- 数据库在持久磁盘，重新部署不会丢；
- 前端 Service Worker 版本由构建哈希更新，手机上关闭再打开即可；
- 如果改了 `render.yaml`，在 Blueprint 页面重新同步。
