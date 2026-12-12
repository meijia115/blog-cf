import type { FC } from 'hono/jsx';

export interface LoginModalProps {
  isAdmin: boolean;
  turnstileActive: boolean;
  turnstileSiteKey: string;
  adminUsername?: string;
}

export const LoginModal: FC<LoginModalProps> = ({
  isAdmin,
  turnstileActive,
  turnstileSiteKey,
  adminUsername,
}) => {
  return (
    <>
      {/* 管理员已登录时的「主」字红印快捷浮层 */}
      <div
        id="sy-host-menu"
        class="sy-host-menu tex-paper-card hidden"
        role="menu"
        aria-label="主人快捷菜单"
      >
        {adminUsername && (
          <div class="sy-host-user font-hand">
            <i class="ph ph-seal-check" aria-hidden="true" />
            <span>{adminUsername}</span>
          </div>
        )}
        <a href="/admin" class="sy-host-item" role="menuitem">
          <i class="ph ph-gauge" aria-hidden="true" />
          <span>进入后台管理</span>
        </a>
        <a href="/admin/post-edit" class="sy-host-item" role="menuitem">
          <i class="ph ph-pen-nib" aria-hidden="true" />
          <span>写新文章</span>
        </a>
        <a href="/admin/settings" class="sy-host-item" role="menuitem">
          <i class="ph ph-gear" aria-hidden="true" />
          <span>系统设置</span>
        </a>
        <div class="sy-host-sep" role="separator" />
        <button
          type="button"
          class="sy-host-item is-danger"
          role="menuitem"
          data-action="admin-logout"
        >
          <i class="ph ph-sign-out" aria-hidden="true" />
          <span>收起私印（退出）</span>
        </button>
      </div>

      {/* 未登录时的宣纸风格加盖私印弹窗 */}
      {!isAdmin && (
        <div
          id="password-modal"
          class="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-modal-title"
          aria-hidden="true"
          data-turnstile-active={turnstileActive ? '1' : '0'}
          data-turnstile-sitekey={turnstileSiteKey}
        >
          <div class="modal-box login-modal-box tex-paper-card">
            <div class="login-modal-head">
              <div class="login-seal-mark" aria-hidden="true">印</div>
              <div>
                <h3 id="login-modal-title" class="login-modal-title font-serif">
                  加盖私印
                </h3>
                <p class="login-modal-sub font-hand">请输入主人名号与印泥密码</p>
              </div>
              <button
                type="button"
                class="sy-dialog-close"
                data-action="close-login-modal"
                aria-label="关闭登录弹窗"
              >
                <i class="ph ph-x" aria-hidden="true" />
              </button>
            </div>

            <form id="login-form" class="login-form" autocomplete="on" novalidate>
              <div class="form-group">
                <label class="form-label" for="login-username">
                  名号（用户名）
                </label>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  class="form-input"
                  placeholder="请输入管理员名号"
                  autocomplete="username"
                  required
                />
              </div>

              <div class="form-group">
                <label class="form-label" for="login-password">
                  印泥（密码）
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  class="form-input"
                  placeholder="请输入管理员密码"
                  autocomplete="current-password"
                  required
                />
              </div>

              {turnstileActive && (
                <div class="login-turnstile-wrap">
                  <div id="login-turnstile-widget" class="login-turnstile-box" />
                </div>
              )}

              <p id="login-error" class="form-error hidden" role="alert" />

              <div class="login-modal-actions">
                <button
                  type="button"
                  class="btn btn-outline"
                  data-action="close-login-modal"
                >
                  取消
                </button>
                <button type="submit" id="login-submit-btn" class="btn btn-primary">
                  <i class="ph ph-stamp" aria-hidden="true" />
                  <span>盖印</span>
                </button>
              </div>
            </form>

            <p class="login-modal-tip font-hand">
              <i class="ph ph-shield-check" aria-hidden="true" />
              首次启动自动读取 Cloudflare 环境变量初始化账号；修改密码将即时撤销所有旧会话。
            </p>
          </div>
        </div>
      )}
    </>
  );
};
