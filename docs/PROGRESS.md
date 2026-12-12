# 岁月博客 · 重构施工进度表（PROGRESS）

> 记录 6 个阶段的施工状态与阶段交付摘要。每完成一个阶段自动更新本文档。

## 总体进度

- [x] **阶段 1**：地基搭建、D1 建表与线装书视觉母版
- [x] **阶段 2**：无状态鉴权、后台骨架与存储中心（S3/R2 + OpenList）
- [x] **阶段 3**：岁月日志、文章归档与 AI 写作助手
- [ ] **阶段 4**：生活相册（浏览器端 EXIF 保 GPS + 缩略图直传）与个人网盘（8MB 分片直传 + 展卷台）
- [ ] **阶段 5**：常用导航、访客留言、内容评论与 Resend 异步邮件通知
- [ ] **阶段 6**：我的待办（无番茄钟）、Cron 定时备份还原、SEO 与全站总检

---

## 阶段 1 交付记录

- **状态**：已部署验收通过（`/health` 全绿）
- **已完成项**：
  1. 固化 `docs/SPEC.md`（总规范、5 项迁移决策、7 条补充铁律、防屎山规则）与 `docs/PROGRESS.md`。
  2. 完成 Cloudflare Workers + Hono + TypeScript 工程骨架（`wrangler.toml`、`package.json`、`tsconfig.json`、`.gitignore`、`.dev.vars.example`）。
  3. 完成全新 15 张瘦身 D1 建表脚本 `migrations/0001_init.sql`（去除 8 个空壳字段与旧表前缀）。
  4. 完成入口服务 `src/index.ts`：全局安全响应头、动态朱砂印章 `/favicon.svg`、环境变量首次自动初始化管理员与默认原生 R2 备份空间、未建表友好提示页、Cron 定时任务占位入口。
  5. 完成农历（1900–2100）与站点运行天数工具 `src/lib/lunar.ts`、站点设置读取与模块名映射 `src/lib/settings.ts`、Web Crypto PBKDF2/AES-GCM 基础安全库 `src/lib/crypto.ts`。
  6. 落地纯净四层 CSS（`01-tokens.css`、`02-layout.css`、`03-components.css`、`pages/home.css`、`pages/not-found.css`），零 Tailwind、零第三方 CDN、零页面硬编码色值，配置 `public/_headers` 静态资源强缓存与 `?v=` 版本防失效。
  7. 落地零内联 `onclick` 的模块化基础交互 `public/js/core.js`（唯一一套手机端侧滑抽屉、阅读进度条、回到顶部、印章提示）。
  8. 100% 还原线装书首页（`/`）与古风 404 页面。

---

## 阶段 2 交付记录

- **状态**：已验收（3 项体验优化随阶段 3 一并落地）
- **已完成项**：
  1. **无状态鉴权与安全防护（`src/lib/auth.ts`、`src/routes/api/auth.ts`）**：
     - 实现基于 `APP_SECRET` 的域隔离 AES-256-GCM 无状态加密 Cookie（`sy_session`），每次鉴权校验 `users.token_version`，修改密码自动递增 `token_version` 即时踢下线全端设备。
     - 实现 HttpOnly 签名 CSRF Cookie（`sy_csrf`）与 `<meta name="csrf-token">` + `X-CSRF-Token` 请求头双重校验，叠加同源 `Origin` 检查。
     - 实现基于 `CF-Connecting-IP` + D1 `login_attempts` 表的登录防爆破（15 分钟最多 5 次失败，超限返回 429 并提示剩余等待时间，登录成功自动清零）。
     - 接入 Cloudflare Turnstile 登录真人验证（后台开启且密钥齐全后方才按需加载，CSP 动态放行 `challenges.cloudflare.com`，关闭时前台零外部脚本）。
     - 完成前台「主」字红印双态交互：未登录弹出宣纸「加盖私印」弹窗（支持 `?login=1&redirect=...` 自动唤起）；已登录展开宣纸快捷浮层（进入后台管理 / 写新文章 / 系统设置 / 收起私印）。
  2. **后台 7 菜单母版、仪表盘与系统设置（`src/views/layouts/admin.tsx`、`src/views/partials/admin-chrome.tsx`、`src/views/admin/dashboard.tsx`、`src/views/admin/settings.tsx`、`src/routes/admin/index.tsx`）**：
     - 100% 还原旧版宣纸古风 7 菜单后台母版（管理仪表盘、文章管理、相册管理、网盘管理、导航管理、留言管理含未读徽章、系统设置、收起私印与「返」字金印），为阶段 3～5 预留整洁古风占位页。
     - 实现仪表盘实时 D1 指标（6 张核心统计卡、4 枚快捷入口、最近文章与留言双列、存储空间状态与 Workers 运行概览）。
     - 实现系统设置 6 大页签（基础设置含印章实时预览与导航称谓自定义、存储设置、AI 助手配置、安全设置含 Turnstile 与改密踢下线、时区设置、备份计划与记录展示）及后端白名单保存接口 `src/routes/api/settings.ts`。
  3. **存储中心与 4 大业务绑定（`src/lib/storage/*`、`src/routes/api/storage.ts`）**：
     - 严格执行分工规范：`r2_native`（Workers 原生 `env.R2` 绑定，仅用于定时备份与导航图标）、`s3`（纯 Web Crypto AWS SigV4 驱动，支持 R2/OSS/COS/Kodo/MinIO/AWS 预设与预签名 URL 能力，供阶段 4 浏览器直传与分片直传）、`openlist`（OpenList/AList v3 驱动，仅目录浏览、建目录与文件认领直链，登录 Token 加密缓存于 D1）。
     - 所有密钥/令牌统一经 AES-256-GCM 加密落库，前端脱敏仅显示“已加密保存”，支持“测试连接”、启停、安全删除（绑定中禁止删停）及 4 大业务（`post`/`album`/`drive`/`backup`）目录绑定与在线目录浏览。
  4. **五大可复用公共前端 ES Module 组件（`public/js/components/*`）**：
     - `dialog.js`：宣纸确认/输入弹窗（`syConfirm` / `syPrompt`，支持复选框、精确口令校验与 ESC/遮罩关闭）与 `showToast`。
     - `storage-browser.js`：通用存储目录浏览器（面包屑、返回上级、新建文件夹、缺省目录自动回退根目录）。
     - `sortable-table.js`：多列可排序文件表格（支持中文自然文本、数值、文件体积、日期 4 种排序与动态刷新）。
     - `md-toolbar.js`：Markdown 快捷工具栏（13 项常用排版命令、撤销栈保留、快捷键与阶段 3 扩展钩子）。
     - `batch-selector.js`：批量全选与半选（`indeterminate`）联动管理器（动态列表委托、Shift 连选、计数与操作栏联动）。

---

## 阶段 3 交付记录

- **状态**：已完成（待站长验收）
- **开工前顺手修复（阶段 2 验收反馈 3 项）**：
  1. **后台主内容区宽度统一**：在 `public/css/pages/admin.css` 中为 `.admin-page-inner` 补齐 `width: 100%`，消除内容较少页面（空列表、施工占位页）向中间收缩的问题。
  2. **修复「存储空间管理」显示为 0**：修正 `src/views/admin/settings-storage.tsx` 中 JSON 数据岛被 JSX 自动转义导致解析失败的问题（改用 `dangerouslySetInnerHTML` 配合安全转义），并在 `public/js/pages/admin-settings.js` 增加 `/api/admin/storage/list` 兜底拉取，确保内置 R2 与新增空间完整展示并支持「测试连接」。
  3. **优化基础设置页首屏排版**：将「导航菜单与副标题称谓」区块改为默认折叠的 `<details class="settings-collapsible">`，点击后平滑展开并将「恢复默认称谓」按钮收纳于展开区内部。
- **阶段 3 四大核心交付**：
  1. **首页动态数据打通（`src/routes/front/home.tsx`、`src/views/front/home.tsx`、`public/css/pages/home.css`）**：
     - 首页真实读取 D1 最新文章（含置顶、加密与私有标记，按发布时间与置顶排序）；「近期光影」在尚无相册数据时呈现古风宣纸留白占位卡，静待阶段 4 接入。
  2. **后台文章管理 & 沉浸式 Markdown 编辑器（`src/routes/admin/index.tsx`、`src/routes/api/posts.ts`、`src/views/admin/posts.tsx`、`src/views/admin/post-edit.tsx`、`public/js/pages/admin-posts.js`、`public/js/pages/admin-post-edit.js`）**：
     - **文章列表与分类管理**：双页签切换；支持分类、状态（草稿 / 已发布 / 定时发布）、可见性（公开 / 密码 / 私有）与关键词多维筛选；支持置顶切换（最多 2 篇）、批量修改分类、批量导出 Markdown、批量删除及单篇文章附件管理弹窗；强制复用 `batch-selector.js` 与 `dialog.js`。
     - **沉浸式 Markdown 编辑器**：强制复用 `md-toolbar.js`；顶部自动保存呼吸灯（补全 `@keyframes status-pulse` 动效）；`localStorage` 本机防丢暂存与一键恢复横幅；定时发布时间选择；可折叠属性胶囊（分类 / 可见性 / 密码 / 置顶 / 发布时间、天气与心情双色快捷印章、标签与摘要、附件抽屉）；粘贴截图或拖拽文件直传 S3/R2（预签名直传优先，动态放行 CSP `connect-src`，内置 R2 自动走 Workers 代理回退）并入库 `attachments`；左右分栏实时预览与全屏专注模式。
  3. **AI 写作助手（`src/lib/ai.ts`、`src/routes/api/ai.ts`、`src/views/admin/settings.tsx`、`public/js/pages/admin-settings.js`、`public/js/pages/admin-post-edit.js`）**：
     - 后台 AI 设置支持 Google Gemini、Cloudflare Workers AI、OpenAI/DeepSeek/自定义兼容接口；API 密钥经 AES-256-GCM 加密存库；提供「拉取模型列表」下拉选择与「测试连接」实时反馈；严格校验外部请求 URL 防 SSRF。
     - 编辑器右侧滑出宣纸抽屉，完整实现 **拟纲续写**（拟提纲 / 续写 / 扩写）、**润色改写**（划词 / 当前段 / 全文）、**整理排版**（`[[SY_TOKEN_N]]` 占位符无损保护代码块、行内代码、图片、链接与 HTML 媒体标签）与 **提要摘签**（生成摘要并优先参考站点已有标签推荐），支持原文与建议稿对照采纳及一键撤回。
  4. **前台岁月日志、文章正文与归档时间轴（`src/lib/markdown.ts`、`src/lib/lunar.ts`、`src/lib/auth.ts`、`src/routes/front/posts.tsx`、`src/routes/front/archive.tsx`、`src/views/front/posts.tsx`、`src/views/front/post.tsx`、`src/views/front/archive.tsx`、`public/js/pages/posts.js`、`public/js/pages/archive.js`）**：
     - **岁月日志（`/posts`、`/posts/category/:slug`）**：分类筛选条、关键词搜索、标签筛选、按「年份（干支卷名折叠）→ 月份（四季雅称）」古书目录排版、置顶/加密/私有图标、点击加密文章直接弹出宣纸口令框验证、中文大写数字分页（`【 壹 】【 贰 】`）。
     - **文章正文（`/post/:id`）**：展示标题、日期、分类、阅读量、字数与预计阅读时间、天气心情双色印章；≥2 个小标题自动生成右侧跟随高亮目录；图片内嵌「展卷候墨」加载骨架与点击全屏灯箱看图；代码块一键复制；上下篇无缝切换；无状态加密文章解锁 Cookie（`sy_unlock` 校验密码哈希指纹，改密即失效）。
     - **归档时间轴（`/archive`）**：按时间倒序呈现（标注 `【志】` / `【影】`）、顶部统计与古风年份下拉快速跳转、古代十二时辰徽章与时辰提示、基于 `<template>` 与 IntersectionObserver 的滚动分批懒加载。
  5. **严格遵守四层纯净 CSS 与红线规范**：扩展 `01-tokens.css` 与 `03-components.css`，新增 `pages/posts.css`、`pages/archive.css`、`pages/admin-posts.css`、`pages/admin-post-edit.css`，全站零 Tailwind、零硬编码十六进制色值、零内联 `onclick`、零外部第三方 CDN、未改动 `wrangler.toml`，版本号升级至 `2.0.0-p3`。
- **下一阶段入口**：阶段 4（生活相册 EXIF 保 GPS + 缩略图直传、个人网盘 8MB 分片直传 + 展卷台）。
