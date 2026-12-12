import type { FC } from 'hono/jsx';

export const EncryptModal: FC = () => (
  <div id="encrypt-modal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="encrypt-modal-title">
    <div class="modal-card modal-card-sm">
      <div class="modal-header">
        <h3 id="encrypt-modal-title" class="font-serif">
          <i class="ph ph-lock-key" aria-hidden="true" /> 加密篇章
        </h3>
        <button type="button" class="modal-close" data-action="close-encrypt-modal" aria-label="关闭">
          <i class="ph ph-x" aria-hidden="true" />
        </button>
      </div>
      <form id="encrypt-unlock-form" class="modal-body" novalidate>
        <input id="encrypt-post-id" type="hidden" value="0" />
        <p id="encrypt-post-title" class="encrypt-modal-desc font-hand">
          此篇文字已加封口令，请输入口令启封阅览。
        </p>
        <div class="form-group">
          <input
            id="encrypt-password-input"
            name="password"
            type="password"
            class="form-input encrypt-password-input"
            placeholder="请输入访问口令"
            autocomplete="off"
            required
          />
        </div>
        <p id="encrypt-error-msg" class="form-error hidden" role="alert" />
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" data-action="close-encrypt-modal">
            取消
          </button>
          <button type="submit" id="encrypt-submit-btn" class="btn btn-primary">
            启封阅览
          </button>
        </div>
      </form>
    </div>
  </div>
);
