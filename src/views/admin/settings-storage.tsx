import type { FC } from 'hono/jsx';
import type { BusinessKey, StorageBindingRow, StoragePublicView } from '../../types';
import { BUSINESS_LIST, STORAGE_TYPE_LABELS } from '../../lib/storage/manager';

export interface SettingsStoragePanelProps {
  storages: StoragePublicView[];
  bindings: Record<BusinessKey, StorageBindingRow | null>;
}

export const SettingsStoragePanel: FC<SettingsStoragePanelProps> = ({ storages, bindings }) => {
  const initialJson = JSON.stringify({ storages, bindings }).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e');

  return (
    <section id="tab-storage" class="tab-panel" data-tab-panel="storage" role="tabpanel">
      <div class="admin-card">
        <div class="sub-tab-bar" role="tablist" aria-label="存储设置分组">
          <button
            type="button"
            class="sub-tab-btn active"
            data-subtab-target="storage-bindings"
            role="tab"
            aria-selected="true"
          >
            <i class="ph ph-folders" aria-hidden="true" /> 存放目录（4 大业务绑定）
          </button>
          <button
            type="button"
            class="sub-tab-btn"
            data-subtab-target="storage-spaces"
            role="tab"
            aria-selected="false"
          >
            <i class="ph ph-hard-drives" aria-hidden="true" /> 存储空间管理（{storages.length}）
          </button>
        </div>

        {/* 二级页签 1：4 大业务绑定 */}
        <div class="sub-tab-panel active" data-subtab-panel="storage-bindings">
          <div class="info-banner font-hand">
            <i class="ph ph-info" aria-hidden="true" />
            <span>
              分工规范：<strong>内置 R2 绑定</strong>专用于 Worker 内部定时备份与导航图标；
              <strong>文章 / 相册 / 网盘</strong>请绑定 <strong>S3 / R2 直传</strong>（浏览器预签名与 8MB 分片直传）或{' '}
              <strong>OpenList 挂载</strong>（仅目录浏览与文件认领）。
            </span>
          </div>

          <div id="storage-bindings-list" class="binding-grid">
            {BUSINESS_LIST.map((biz) => {
              const current = bindings[biz.key];
              const eligible = storages.filter(
                (s) => s.status !== 0 && biz.allowedTypes.includes(s.type)
              );
              return (
                <div class="binding-card" data-business-card={biz.key}>
                  <div class="binding-head">
                    <div>
                      <h4 class="binding-title font-serif">{biz.label}</h4>
                      <p class="binding-desc font-hand">{biz.desc}</p>
                    </div>
                    <span class="path-badge">{biz.key}</span>
                  </div>

                  <div class="binding-form-row">
                    <div class="form-group">
                      <label class="form-label" for={`bind-storage-${biz.key}`}>
                        绑定存储空间
                      </label>
                      <select
                        id={`bind-storage-${biz.key}`}
                        class="form-input"
                        data-bind-storage={biz.key}
                      >
                        <option value="0">-- 暂未绑定 --</option>
                        {eligible.map((st) => (
                          <option
                            value={String(st.id)}
                            selected={current?.storage_id === st.id}
                          >
                            {st.name}（{STORAGE_TYPE_LABELS[st.type]}）
                          </option>
                        ))}
                      </select>
                    </div>

                    <div class="form-group">
                      <label class="form-label" for={`bind-root-${biz.key}`}>
                        业务子目录
                      </label>
                      <div class="input-with-btn">
                        <input
                          id={`bind-root-${biz.key}`}
                          type="text"
                          class="form-input"
                          data-bind-root={biz.key}
                          value={current ? current.root : biz.defaultRoot}
                          placeholder={`如：${biz.defaultRoot}`}
                        />
                        <button
                          type="button"
                          class="btn btn-outline btn-sm"
                          data-action="browse-binding-dir"
                          data-business={biz.key}
                        >
                          <i class="ph ph-folder-open" aria-hidden="true" /> 浏览
                        </button>
                      </div>
                    </div>
                  </div>

                  <div class="binding-actions">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      data-action="save-binding"
                      data-business={biz.key}
                    >
                      <i class="ph ph-floppy-disk" aria-hidden="true" /> 保存绑定
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 二级页签 2：存储空间 CRUD 列表 */}
        <div class="sub-tab-panel" data-subtab-panel="storage-spaces">
          <div class="admin-toolbar">
            <p class="toolbar-hint font-hand">
              所有密钥与访问令牌均经 AES-256-GCM 加密后写入 D1，界面永不回显明文。
            </p>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-action="open-storage-modal"
            >
              <i class="ph ph-plus" aria-hidden="true" /> 新增存储空间
            </button>
          </div>

          <div id="storage-spaces-list" class="storage-card-list" />
        </div>
      </div>

      {/* 新增 / 编辑存储空间弹窗 */}
      <div
        id="storage-modal"
        class="modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="storage-modal-title"
        aria-hidden="true"
      >
        <div class="modal-content tex-paper-card">
          <div class="modal-head">
            <div>
              <h3 id="storage-modal-title" class="font-serif">
                新增存储空间
              </h3>
              <p class="modal-head-sub font-hand">
                支持 S3 / Cloudflare R2 直传接口与 OpenList 目录挂载
              </p>
            </div>
            <button
              type="button"
              class="sy-dialog-close"
              data-action="close-storage-modal"
              aria-label="关闭弹窗"
            >
              <i class="ph ph-x" aria-hidden="true" />
            </button>
          </div>

          <form id="storage-form" novalidate>
            <input type="hidden" id="st-id" name="id" value="0" />

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="st-name">
                  空间名称 *
                </label>
                <input
                  id="st-name"
                  name="name"
                  type="text"
                  class="form-input"
                  placeholder="如：Cloudflare R2 相册与网盘"
                  required
                />
              </div>

              <div class="form-group">
                <label class="form-label" for="st-type">
                  驱动类型 *
                </label>
                <select id="st-type" name="type" class="form-input">
                  <option value="s3">S3 / R2 兼容直传（推荐相册/网盘/文章）</option>
                  <option value="openlist">OpenList / AList v3（仅目录浏览与认领）</option>
                  <option value="r2_native" disabled>
                    Cloudflare R2 原生绑定（系统内置）
                  </option>
                </select>
              </div>
            </div>

            {/* S3 / R2 专属配置区 */}
            <div id="st-fields-s3" class="type-fields">
              <div class="preset-bar">
                <span class="preset-label font-hand">快速预设：</span>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="r2">
                  Cloudflare R2
                </button>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="oss">
                  阿里云 OSS
                </button>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="cos">
                  腾讯云 COS
                </button>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="kodo">
                  七牛云 Kodo
                </button>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="minio">
                  MinIO
                </button>
                <button type="button" class="preset-chip" data-action="apply-s3-preset" data-preset="aws">
                  AWS S3
                </button>
              </div>
              <input type="hidden" id="st-s3-preset" value="r2" />
              <p id="st-s3-preset-hint" class="field-hint font-hand">
                R2 Endpoint 格式：https://&lt;AccountID&gt;.r2.cloudflarestorage.com，Region 填 auto；请绑定自定义域名供国内访客加速访问。
              </p>

              <div class="form-grid-2">
                <div class="form-group">
                  <label class="form-label" for="st-s3-endpoint">
                    节点地址（Endpoint）*
                  </label>
                  <input
                    id="st-s3-endpoint"
                    type="url"
                    class="form-input"
                    placeholder="https://<account_id>.r2.cloudflarestorage.com"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-s3-bucket">
                    存储桶名称（Bucket）*
                  </label>
                  <input
                    id="st-s3-bucket"
                    type="text"
                    class="form-input"
                    placeholder="如：suiyue-media"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-s3-region">
                    区域（Region）
                  </label>
                  <input
                    id="st-s3-region"
                    type="text"
                    class="form-input"
                    value="auto"
                    placeholder="auto / us-east-1 / oss-cn-hangzhou"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-s3-public-url">
                    自定义公开访问域名（推荐）
                  </label>
                  <input
                    id="st-s3-public-url"
                    type="url"
                    class="form-input"
                    placeholder="https://media.yourdomain.com（切勿填 *.r2.dev）"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-s3-ak">
                    Access Key ID *
                  </label>
                  <input
                    id="st-s3-ak"
                    type="text"
                    class="form-input"
                    autocomplete="off"
                    placeholder="填写 S3 Access Key"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-s3-sk">
                    Secret Access Key *
                  </label>
                  <input
                    id="st-s3-sk"
                    type="password"
                    class="form-input"
                    autocomplete="new-password"
                    placeholder="填写 Secret Key（AES-256-GCM 加密存储）"
                  />
                </div>
              </div>

              <label class="check-inline font-hand">
                <input id="st-s3-path-style" type="checkbox" checked />
                <span>使用 Path-Style 路径风格（Cloudflare R2 与 MinIO 请保持勾选；阿里云 OSS / 腾讯云 COS 建议取消勾选）</span>
              </label>
            </div>

            {/* OpenList 专属配置区 */}
            <div id="st-fields-openlist" class="type-fields hidden">
              <div class="info-banner font-hand">
                <i class="ph ph-compass" aria-hidden="true" />
                <span>
                  OpenList 仅作目录挂载、连接探测与文件认领直链，不经由 Worker 中转大文件上传。
                </span>
              </div>

              <div class="form-group">
                <label class="form-label" for="st-ol-url">
                  OpenList 服务地址 *
                </label>
                <input
                  id="st-ol-url"
                  type="url"
                  class="form-input"
                  placeholder="https://pan.yourdomain.com"
                />
              </div>

              <div class="form-group">
                <label class="form-label" for="st-ol-token">
                  永久令牌 Token（推荐，留空则使用下方账号密码自动换取）
                </label>
                <input
                  id="st-ol-token"
                  type="password"
                  class="form-input"
                  autocomplete="new-password"
                  placeholder="在 OpenList 后台 → 设置 → 其他中复制令牌"
                />
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label class="form-label" for="st-ol-user">
                    登录用户名（可选）
                  </label>
                  <input
                    id="st-ol-user"
                    type="text"
                    class="form-input"
                    autocomplete="off"
                    placeholder="使用 Token 时可留空"
                  />
                </div>
                <div class="form-group">
                  <label class="form-label" for="st-ol-pass">
                    登录密码（可选）
                  </label>
                  <input
                    id="st-ol-pass"
                    type="password"
                    class="form-input"
                    autocomplete="new-password"
                    placeholder="登录令牌将加密缓存 24 小时"
                  />
                </div>
              </div>
            </div>

            {/* 内置 R2 提示区 */}
            <div id="st-fields-r2-native" class="type-fields hidden">
              <div class="info-banner font-hand">
                <i class="ph ph-cloud-check" aria-hidden="true" />
                <span>
                  此空间直接复用 <code>wrangler.toml</code> 中的 <code>R2</code> 原生绑定，无需填写密钥；专用于 Worker 内部定时备份与导航图标转存。
                </span>
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="st-root">
                  默认根目录（可选）
                </label>
                <input
                  id="st-root"
                  name="root"
                  type="text"
                  class="form-input"
                  placeholder="留空表示存储根路径，如：blog"
                />
              </div>
              <div class="form-group">
                <label class="form-label" for="st-remark">
                  备注说明（可选）
                </label>
                <input
                  id="st-remark"
                  name="remark"
                  type="text"
                  class="form-input"
                  placeholder="例如：主站图床桶"
                />
              </div>
            </div>

            <div id="st-test-result" class="test-result hidden" role="status" />

            <div class="modal-foot">
              <div class="modal-foot-left">
                <button
                  type="button"
                  id="btn-test-storage-form"
                  class="btn btn-outline btn-sm"
                  data-action="test-storage-form"
                >
                  <i class="ph ph-plugs-connected" aria-hidden="true" /> 测试连接
                </button>
              </div>
              <button
                type="button"
                class="btn btn-outline"
                data-action="close-storage-modal"
              >
                取消
              </button>
              <button type="submit" id="btn-save-storage" class="btn btn-primary">
                <i class="ph ph-check" aria-hidden="true" /> 保存空间
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* 初始存储 JSON 数据岛（零可执行内联脚本，完全满足 CSP script-src 'self'） */}
      <script
        id="storage-initial-data"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: initialJson }}
      />
    </section>
  );
};
