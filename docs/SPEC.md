# 岁月博客 · Cloudflare Workers 重构总规范（SPEC）

> 本文档为全项目最高施工宪法。后续 6 个阶段的每一次代码编写、样式调整与接口开发，必须严格遵守本规范，不得擅自偏离或引入历史包袱。

---

## 1. 技术底座

- **运行平台**：Cloudflare Workers + Static Assets（静态资源托管），支持绑定 GitHub 仓库自动构建部署。
- **后端技术栈**：TypeScript（`strict: true`）+ Hono（含 `hono/jsx` 服务端渲染）。
- **数据库**：Cloudflare D1（全新空库建表，不迁移旧版 SQLite/MySQL 数据，共 15 张瘦身表，取消 `sy_` 前缀）。
- **对象存储**：Cloudflare R2（原生绑定 + S3 兼容直传分工）+ OpenList（目录挂载认领）。
- **定时任务**：Cloudflare Cron Triggers（定时 D1 全库 JSON 导出至 R2 + 超额自动清理）。
- **邮件通知**：HTTP 邮件 API（优先适配 Resend，预留扩展适配器接口），经 `ctx.waitUntil()` 异步发送。

---

## 2. 功能增删红线（已拍板，严格执行）

### 2.1 彻底砍掉
1. **番茄钟模块**：前端界面、倒计时逻辑、提示音全部删除。
2. **历史废代码与冗余资产**：旧版全部死代码、僵尸方法、旧版手机抽屉（`.hamburger-btn` / `.sidebar-overlay`）、重复脚本、8 个数据库空壳字段（`users.remember_token`、`categories.parent_id`、`posts.slug`、`posts.cover`、`posts.editor`、`drive_files.visibility`、`drive_files.password_hash`、`drive_files.share_token`、`comments.url`、`nav_sites.visibility`）、3 个孤儿配置项（`per_page`、`font_mode`、`font_cdn`）、v1.0.4 旧版兼容路由。
3. **传统服务器依赖**：本机硬盘存储驱动、`uploads/` 与 `data/vault/` 物理隔离搬运、`.htaccess` 自愈、MySQL 双语兼容层、四步网页安装向导（`install.php`）、原生 SMTP 发信、服务端 GD/EXIF/ZipArchive/Office XML 拆包逻辑。

### 2.2 完整保留并重构
1. **视觉样式 100% 零偏差还原**：线装书布局（桌面暗灰纸桌 `#cfc6b5` + 左 240px 深色线装书脊 `#2c2a29` + 右宣纸内容区 `#f7f1e3` + 中缝折痕阴影）、精确设计色值、三套中文字体与 Phosphor 图标、全部核心动效（弹窗入场、展卷候墨骨架、拍立得扇形展开、私密相册负片、导航盖章、黑胶旋转与歌词滚动、待办延时浮窗，并在后续阶段补全状态脉冲动效）。
2. **全部核心业务**：博客首页、岁月日志（置顶/定时发布/加密/私有/长文目录/天气心情）、文章归档（时间轴+十二时辰）、生活相册（EXIF 展示/暗房看图器）、个人网盘（合集/展卷台/歌词）、常用导航、访客留言与内容评论（悄悄话/审核/拉黑/防刷）、我的待办（四象限看板与复盘统计，不含番茄钟）、AI 写作助手（拟纲续写/润色改写/整理排版/提要摘签）。

---

## 3. 五项核心迁移决策

1. **相册图片处理（铁红线：必须保留 GPS）**：照片 EXIF 提取、方向扶正、800px WebP 缩略图生成全部在后台浏览器端完成，再将原图与缩略图直传至 S3/R2。**严禁抹去或剥离原图的 GPS 定位信息与 EXIF 元数据**（彻底移除旧版“去除 GPS”选项）。
2. **网盘与存储挂载**：保留“存储空间 + 4 大业务绑定（`post`/`album`/`drive`/`backup`）”。绑定 S3/R2 时支持浏览器预签名直传与 8MB 分片直传；绑定 OpenList 时仅做目录挂载认领与跳转播放/下载，不经由 Worker 中转大文件上传。网盘 Office 预览：公网文件走微软在线预览，私有文件采用前端轻量预览或直接下载。
3. **邮件通知**：彻底废弃 SMTP，改用 HTTP 邮件 API（Resend 优先，预留扩展接口），全部经 `ctx.waitUntil()` 异步执行，绝不阻塞访客提交留言或评论。
4. **备份与待办导出**：保留备份开关、频率（每天/每周/每月）、保留份数设置；由 Cron Triggers 定时将 D1 全库导出为 JSON 存入 R2，后台支持一键下载与上传还原；待办复盘报表与文章批量导出均由浏览器端直接生成 `.csv` / `.md` 下载。
5. **防膨胀与无状态鉴权**：导航书签抓取的网站图标不得把超大 Base64 写入 D1，统一限制体积后转存至 R2 `_favicons/` 目录；登录态、加密内容解锁、图形验证码、分片上传会话全部改为无状态加密签名 Cookie/Token（AES-256-GCM / HMAC-SHA256）。

---

## 4. 七条补充施工铁律

### 架构与交付微调
1. **R2 原生绑定与 S3 直传分工明确**：
   - Cloudflare Workers 原生 R2 绑定（`env.R2`）专门用于 Worker 内部轻量读写（Cron 定时备份 JSON、导航 `_favicons/` 图标转存）。
   - 凡涉及“浏览器预签名直传”和“8MB 分片直传”的相册与网盘业务，统一走 S3 兼容驱动（填入 R2 的 S3 API 凭证），避免原生 R2 绑定无法签发预签名 URL 的技术冲突。
2. **外置字体极简方案**：
   - 严禁在代码仓库内保留或动态拼接旧版 5831 行 `fonts.css` 及 593 个 `.woff2` 字体分片。
   - 站长将 `fonts.css` 与全部 `.woff2` 原样上传至自有 R2 公共目录；模板仅按 `${FONT_BASE_URL}/fonts.css?v=...` 引用；未配置 `FONT_BASE_URL` 时优雅降级为系统宋体，绝不报错。
3. **防失忆与全新独立仓库**：
   - 本仓库只包含全新 Cloudflare 重构代码，不混入任何旧版 PHP 文件。
   - 维护 `docs/SPEC.md`（总规范）与 `docs/PROGRESS.md`（6 阶段进度追踪），每完成一个阶段自动更新 `docs/PROGRESS.md`。

### 中国大陆访客网络优化铁律
4. **零外部第三方 CDN**：严禁在任何页面、CSS 或 JS 中引用 Google Fonts、jsDelivr、unpkg、cdnjs、Cloudflare 公共 CDN 等外部资源。所有前端依赖（Phosphor 图标字体、EXIF 解析库等）必须自托管在 `public/` 或站长自有 R2 桶内。
5. **自定义域名与相对路径**：绝不硬编码 `*.workers.dev` 或 `*.r2.dev` 域名。站内静态资源一律使用相对路径（`/css/...`、`/js/...`、`/icons/...`、`/images/...`），外置资源走可配置的自定义域名（如环境变量 `FONT_BASE_URL` 或存储空间自定义公共域名）。
6. **字体防白屏**：外置字体加载必须确保使用 `font-display: swap`，保证国内弱网环境下先秒出系统宋体文字，再平滑替换为 R2 字体。
7. **静态资源强缓存与防失效**：通过 `public/_headers` 为 `/css/*`、`/js/*`、`/icons/*`、`/images/*` 配置长期强缓存，并在 HTML 模板引用处统一附加 `?v=<版本号>`，防止重复下载与升级后旧缓存错乱。

---

## 5. 防屎山编码铁律

### 5.1 四层纯净 CSS 架构
彻底废除 Tailwind 原子类与三套样式混战，全站仅保留四层样式，页面级样式严禁硬编码十六进制色值：
1. `public/css/01-tokens.css` — 唯一设计令牌（色板、字族、阴影、圆角、过渡时长）。
2. `public/css/02-layout.css` — 基础重置、书桌背景、宣纸/书脊纹理、线装书双栏布局、唯一一套手机端顶栏与侧滑抽屉、阅读进度条、回到顶部按钮。
3. `public/css/03-components.css` — 全站通用组件（按钮、印章、页面抬头、水印、标签、空状态、Toast、统一宣纸弹窗、表单与卡片基底）。
4. `public/css/pages/<page>.css` — 各页面专属样式，按页按需加载。

### 5.2 模块化 JS 架构
- 全部采用原生 ES Module（`<script type="module">`），**严禁 HTML 内联 `onclick` / `onchange` / `onload`**，**严禁向 `window` 挂载全局函数污染命名空间**。
- 交互统一采用 `data-action` 事件委托。
- 阶段 2 起封装五大复用模块：宣纸确认/输入弹窗、存储目录浏览器、可排序表格、Markdown 编辑器工具栏、批量全选管理。

### 5.3 后端与安全规范
- 单文件职责单一，尽量控制在 300 行以内；路由、业务服务、视图模板清晰分层。
- 存入 D1 的敏感凭证（存储密钥、OpenList Token、AI API Key、邮件 API Key）必须使用 `APP_SECRET` 派生的密钥经 AES-256-GCM 加密后落库。
- 密码哈希使用 Web Crypto PBKDF2-SHA256（随机盐 + 高迭代次数 + 常量时间比对）。
- 全局输出安全响应头：`X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy` 与合理 `Content-Security-Policy`。

---

## 6. 六阶段施工路线图

| 阶段 | 名称 | 核心交付 |
| --- | --- | --- |
| 阶段 1 | 地基搭建、D1 建表与线装书视觉母版 | 规范文档、工程骨架、15 张 D1 表、环境变量首启初始化、农历/运行天数、四层 CSS、线装书首页与古风 404 |
| 阶段 2 | 无状态鉴权、后台骨架与存储中心 | 登录/登出/防爆破、后台布局与仪表盘、五大前端通用组件、系统设置、存储空间与 4 大业务绑定（S3/R2 + OpenList） |
| 阶段 3 | 岁月日志、文章归档与 AI 写作助手 | 日志 CRUD/置顶/定时/加密/私有、Markdown 渲染与目录、归档时间轴与十二时辰、AI 写作助手、文章批量导出 |
| 阶段 4 | 生活相册与个人网盘 | 浏览器端 EXIF（保 GPS）+ WebP 缩略图直传、暗房看图器、网盘 8MB 分片直传与 OpenList 认领、展卷台（黑胶+歌词+预览） |
| 阶段 5 | 常用导航、访客留言、内容评论与邮件通知 | 导航与 R2 图标转存、留言与三处信笺评论（悄悄话/审核/防刷）、Resend 异步发信 |
| 阶段 6 | 我的待办、定时备份还原与上线总检 | 四象限待办与复盘 CSV 导出、Cron D1 JSON 定时备份与一键还原、SEO（robots/sitemap）、全站安全与体验验收 |
