# 开发文档

面向开发与维护的说明。这里回答「怎么实现、接口长什么样、数据如何存、如何部署」。

## 目录

| 内容 | 说明 |
| --- | --- |
| [00-缺口清单与下一步](00-缺口清单与下一步.md) | 当前距离「带登录的全栈应用」还缺什么 |
| [v1.1-产品与技术说明](v1.1-产品与技术说明.md) | 现有离线识别、解说、定位、修图、PWA 的实现细节（v1.1 归档） |
| [部署指南](部署指南.md) | 静态托管说明（旧版）+ 全栈部署注意事项 |
| [Render 部署](Render部署.md) | 推荐的 Render Node + 持久磁盘 + HTTPS 全栈部署 |
| [宝塔部署](宝塔部署.md) | 阿里云 + 宝塔面板 + Nginx + Node + SQLite 的逐步部署清单 |
| [GitHub协作](GitHub协作.md) | 提交、分支、推送与 GitHub Pages 配置 |
| [接口设计/](接口设计/README.md) | REST API 契约：认证、AI、足迹、设置、错误码（[v1](接口设计/接口文档-v1.md)） |
| [数据库设计/](数据库设计/README.md) | SQLite 表结构、DDL、索引、迁移（[v1](数据库设计/数据库设计-v1.md)） |
| [发布产物/](发布产物/) | v1.1 的 ZIP、校验和与站点快照 |

## 当前架构（v1.2）

```text
浏览器（PWA，原生 JS + Canvas）
  ├─ 识别 / 解说 / 文案 / 明信片：src/logic（纯函数）
  ├─ 数据：src/data（53 精选地标、333 地级市、34 省级地区）
  ├─ 状态与交互：src/app.js
  └─ 存储：localStorage（照片/足迹）+ 同源 API
Node/Express（后端代码/server.mjs）
  ├─ 认证：bcrypt + HttpOnly Cookie 会话
  ├─ AI：DeepSeek 图片转发，不保存图片
  ├─ 同步：足迹文字、设置
  └─ SQLite：账号、会话、足迹文字、设置、AI 用量
```

部署时需要 Node 进程和持久化数据库；纯静态托管不够。

## 根目录入口文件（不要移动）

- `config/security.mjs`：CSP 与安全头单一来源，构建脚本和服务器共用；
- `Dockerfile` / `docker-compose.yml` / `deploy/Caddyfile`：容器部署；
- `netlify.toml` / `vercel.json` / `wrangler.toml`：平台构建配置（平台只读根目录）；
- `package.json`：统一的 `start/build/test/preview` 编排入口；
- `.github/workflows`：CI 与 GitHub Pages。

## 升级为全栈后的目标分层

```text
前端代码/    页面、交互、API 客户端、登录态
后端代码/    HTTP 路由、认证、业务服务、数据访问
测试代码/    单元 + 接口 + E2E
```

后端禁止直接操作浏览器本地数据；前端禁止绕过 API 直接写数据库。
