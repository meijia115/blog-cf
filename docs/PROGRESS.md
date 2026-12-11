# 岁月博客 · 重构施工进度表（PROGRESS）

> 记录 6 个阶段的施工状态与阶段交付摘要。每完成一个阶段自动更新本文档。

## 总体进度

- [x] **阶段 1**：地基搭建、D1 建表与线装书视觉母版
- [ ] **阶段 2**：无状态鉴权、后台骨架与存储中心（S3/R2 + OpenList）
- [ ] **阶段 3**：岁月日志、文章归档与 AI 写作助手
- [ ] **阶段 4**：生活相册（浏览器端 EXIF 保 GPS + 缩略图直传）与个人网盘（8MB 分片直传 + 展卷台）
- [ ] **阶段 5**：常用导航、访客留言、内容评论与 Resend 异步邮件通知
- [ ] **阶段 6**：我的待办（无番茄钟）、Cron 定时备份还原、SEO 与全站总检

---

## 阶段 1 交付记录

- **状态**：已完成（待站长验收）
- **已完成项**：
  1. 固化 `docs/SPEC.md`（总规范、5 项迁移决策、7 条补充铁律、防屎山规则）与 `docs/PROGRESS.md`。
  2. 完成 Cloudflare Workers + Hono + TypeScript 工程骨架（`wrangler.toml`、`package.json`、`tsconfig.json`、`.gitignore`、`.dev.vars.example`）。
  3. 完成全新 15 张瘦身 D1 建表脚本 `migrations/0001_init.sql`（去除 8 个空壳字段与旧表前缀）。
  4. 完成入口服务 `src/index.ts`：全局安全响应头、动态朱砂印章 `/favicon.svg`、环境变量首次自动初始化管理员与默认原生 R2 备份空间、未建表友好提示页、Cron 定时任务占位入口。
  5. 完成农历（1900–2100）与站点运行天数工具 `src/lib/lunar.ts`、站点设置读取与模块名映射 `src/lib/settings.ts`、Web Crypto PBKDF2/AES-GCM 基础安全库 `src/lib/crypto.ts`。
  6. 落地纯净四层 CSS（`01-tokens.css`、`02-layout.css`、`03-components.css`、`pages/home.css`、`pages/not-found.css`），零 Tailwind、零第三方 CDN、零页面硬编码色值，配置 `public/_headers` 静态资源强缓存与 `?v=` 版本防失效。
  7. 落地零内联 `onclick` 的模块化基础交互 `public/js/core.js`（唯一一套手机端侧滑抽屉、阅读进度条、回到顶部、印章提示）。
  8. 100% 还原线装书首页（`/`）与古风 404 页面。
- **下一阶段入口**：阶段 2（登录/登出、后台母版与仪表盘、五大复用前端组件、系统设置、存储空间与 4 大业务绑定）。
