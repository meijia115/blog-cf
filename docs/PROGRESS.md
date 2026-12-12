# 岁月博客 · 重构施工进度表（PROGRESS）

> 记录 6 个阶段的施工状态与阶段交付摘要。每完成一个阶段自动更新本文档。

## 总体进度

- [x] **阶段 1**：地基搭建、D1 建表与线装书视觉母版
- [x] **阶段 2**：无状态鉴权、后台骨架与存储中心（S3/R2 + OpenList）
- [ ] **阶段 3**：岁月日志、文章归档与 AI 写作助手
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

- **状态**：已完成（待站长验收）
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
  5. **严格遵守四层纯净 CSS 与零污染规范**：扩展 `01-tokens.css` 与 `03-components.css`，新增 `pages/admin.css`、`pages/admin-dashboard.css`、`pages/admin-settings.css`，全站零 Tailwind、零页面硬编码十六进制色值、零内联 `onclick`、零 `window` 全局函数污染，版本号升级至 `2.0.0-p2`。
- **下一阶段入口**：阶段 3（岁月日志 CRUD/置顶/定时/加密/私有、Markdown 渲染与目录、文章归档时间轴与十二时辰、AI 写作助手、文章批量导出）。
