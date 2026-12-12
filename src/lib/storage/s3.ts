/**
 * 纯 Web Crypto AWS Signature V4 S3 兼容驱动
 * 支持 Cloudflare R2 S3 API、阿里云 OSS、腾讯云 COS、七牛云 Kodo、MinIO、AWS S3
 * 具备连接测试、目录浏览、建目录、对象读写删除及预签名 URL 能力
 */
import type { StorageEntry, StorageListResult, StorageTestResult } from '../../types';
import { hmacSha256, hmacSha256Hex, sha256Hex } from '../crypto';
import { cleanPath, joinPath, normalizeHttpUrl, type StorageDriver } from './path';

export interface S3DriverConfig {
  endpoint: string;
  bucket: string;
  region?: string;
  access_key: string;
  secret_key: string;
  public_url?: string;
  path_style?: boolean;
  root?: string;
}

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3Path(key: string): string {
  if (!key) return '/';
  return (
    '/' +
    key
      .split('/')
      .filter((s) => s.length > 0)
      .map((s) => encodeRfc3986(s))
      .join('/')
  );
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function buildCanonicalQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .sort(([ka, va], [kb, vb]) => (ka === kb ? va.localeCompare(vb) : ka.localeCompare(kb)))
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');
}

export class S3Driver implements StorageDriver {
  readonly type = 's3' as const;
  private readonly endpointUrl: URL;
  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKey: string;
  private readonly secretKey: string;
  private readonly publicUrl: string;
  private readonly pathStyle: boolean;
  private readonly root: string;

  constructor(cfg: S3DriverConfig) {
    const ep = normalizeHttpUrl(cfg.endpoint);
    if (!ep) throw new Error('S3 节点地址（Endpoint）格式无效');
    this.endpointUrl = new URL(ep);
    this.bucket = (cfg.bucket || '').trim();
    if (!this.bucket) throw new Error('请填写存储桶名称（Bucket）');
    this.region = (cfg.region || 'auto').trim() || 'auto';
    this.accessKey = (cfg.access_key || '').trim();
    this.secretKey = (cfg.secret_key || '').trim();
    if (!this.accessKey || !this.secretKey) {
      throw new Error('请完整填写 Access Key 与 Secret Key');
    }
    this.publicUrl = normalizeHttpUrl(cfg.public_url);
    this.pathStyle = cfg.path_style !== false;
    this.root = cleanPath(cfg.root);
  }

  private toKey(relPath: string): string {
    return joinPath(this.root, relPath);
  }

  /** 返回浏览器直传 PUT 所需的真实 Origin（供页面动态加入 CSP connect-src） */
  getUploadOrigin(): string {
    if (this.pathStyle) {
      return this.endpointUrl.origin;
    }
    return `${this.endpointUrl.protocol}//${this.bucket}.${this.endpointUrl.host}`;
  }

  private buildRequestTarget(
    objectKey: string,
    query: Record<string, string> = {}
  ): { url: URL; host: string; canonicalUri: string; canonicalQuery: string } {
    const basePath = this.endpointUrl.pathname.replace(/\/+$/, '');
    let host = this.endpointUrl.host;
    let canonicalUri: string;

    if (this.pathStyle) {
      const keyPart = objectKey ? encodeS3Path(objectKey) : '';
      canonicalUri = `${basePath}/${encodeRfc3986(this.bucket)}${keyPart || '/'}`;
    } else {
      host = `${this.bucket}.${this.endpointUrl.host}`;
      canonicalUri = `${basePath}${encodeS3Path(objectKey)}`;
    }
    if (!canonicalUri.startsWith('/')) canonicalUri = `/${canonicalUri}`;

    const canonicalQuery = buildCanonicalQuery(query);
    const fullUrl = new URL(
      `${this.endpointUrl.protocol}//${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`
    );
    return { url: fullUrl, host, canonicalUri, canonicalQuery };
  }

  private async deriveSigningKey(dateStamp: string): Promise<Uint8Array> {
    const kDate = await hmacSha256(`AWS4${this.secretKey}`, dateStamp);
    const kRegion = await hmacSha256(kDate, this.region);
    const kService = await hmacSha256(kRegion, 's3');
    return hmacSha256(kService, 'aws4_request');
  }

  private async signedFetch(
    method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
    objectKey: string,
    options: {
      query?: Record<string, string>;
      body?: string | Uint8Array;
      contentType?: string;
    } = {}
  ): Promise<Response> {
    const { url, host, canonicalUri, canonicalQuery } = this.buildRequestTarget(
      objectKey,
      options.query
    );
    const { amzDate, dateStamp } = formatAmzDate(new Date());
    const payloadHash =
      options.body !== undefined && options.body.length > 0
        ? await sha256Hex(options.body)
        : EMPTY_SHA256;

    const headers: Record<string, string> = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (options.contentType) {
      headers['content-type'] = options.contentType;
    }

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k].trim()}\n`).join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = await this.deriveSigningKey(dateStamp);
    const signature = await hmacSha256Hex(signingKey, stringToSign);
    const authHeader = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const reqHeaders = new Headers();
    reqHeaders.set('Authorization', authHeader);
    reqHeaders.set('x-amz-date', amzDate);
    reqHeaders.set('x-amz-content-sha256', payloadHash);
    if (options.contentType) {
      reqHeaders.set('Content-Type', options.contentType);
    }

    return fetch(url.toString(), {
      method,
      headers: reqHeaders,
      body: options.body,
    });
  }

  /** 生成预签名 URL（供浏览器直传 PUT / 私有下载 GET 使用） */
  async presignUrl(
    method: 'GET' | 'PUT',
    relPath: string,
    expiresSeconds = 900
  ): Promise<string> {
    const objectKey = this.toKey(relPath);
    const { amzDate, dateStamp } = formatAmzDate(new Date());
    const expires = String(Math.min(604800, Math.max(60, Math.floor(expiresSeconds))));
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const query: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${this.accessKey}/${credentialScope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': expires,
      'X-Amz-SignedHeaders': 'host',
    };

    const { host, canonicalUri, canonicalQuery } = this.buildRequestTarget(objectKey, query);
    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      `host:${host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = await this.deriveSigningKey(dateStamp);
    const signature = await hmacSha256Hex(signingKey, stringToSign);
    return `${this.endpointUrl.protocol}//${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  getPublicUrl(relPath: string): string {
    const key = this.toKey(relPath);
    if (this.publicUrl) {
      return `${this.publicUrl}${encodeS3Path(key)}`;
    }
    return this.buildRequestTarget(key).url.toString();
  }

  async putObject(relPath: string, body: Uint8Array | string, contentType = 'application/octet-stream'): Promise<void> {
    const key = this.toKey(relPath);
    const resp = await this.signedFetch('PUT', key, { body, contentType });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 200);
      throw new Error(`上传对象失败（HTTP ${resp.status}）：${extractS3Error(txt) || resp.statusText}`);
    }
  }

  async deleteObject(relPath: string): Promise<void> {
    const key = this.toKey(relPath);
    const resp = await this.signedFetch('DELETE', key);
    if (!resp.ok && resp.status !== 204 && resp.status !== 404) {
      const txt = (await resp.text()).slice(0, 200);
      throw new Error(`删除对象失败（HTTP ${resp.status}）：${extractS3Error(txt) || resp.statusText}`);
    }
  }

  async test(): Promise<StorageTestResult> {
    try {
      const listResp = await this.signedFetch('GET', '', {
        query: { 'list-type': '2', 'max-keys': '1' },
      });
      if (!listResp.ok) {
        const body = (await listResp.text()).slice(0, 200);
        return {
          ok: false,
          message: `列目录失败（HTTP ${listResp.status}）：${extractS3Error(body) || '请检查 Endpoint、Bucket 与密钥权限'}`,
        };
      }

      const probeKey = this.toKey(`_sy_probe_${Date.now()}.tmp`);
      const putResp = await this.signedFetch('PUT', probeKey, {
        body: 'suiyue-s3-probe',
        contentType: 'text/plain; charset=utf-8',
      });
      if (!putResp.ok) {
        const body = (await putResp.text()).slice(0, 200);
        return {
          ok: false,
          message: `列目录正常，但写入测试失败（HTTP ${putResp.status}）：${extractS3Error(body) || '请检查写入权限'}`,
        };
      }

      const delResp = await this.signedFetch('DELETE', probeKey);
      if (!delResp.ok && delResp.status !== 204 && delResp.status !== 404) {
        return {
          ok: true,
          message: `读写测试通过（提示：探针清理返回 HTTP ${delResp.status}，请确认具备删除权限）`,
        };
      }

      return { ok: true, message: 'S3 兼容存储列目录、写入与删除权限全部通过' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `无法连接 S3 服务：${msg}` };
    }
  }

  async list(dir = ''): Promise<StorageListResult> {
    const relDir = cleanPath(dir);
    const fullPrefix = this.toKey(relDir);
    const prefix = fullPrefix ? `${fullPrefix}/` : '';

    const query: Record<string, string> = {
      'list-type': '2',
      delimiter: '/',
      'max-keys': '1000',
    };
    if (prefix) query.prefix = prefix;

    const resp = await this.signedFetch('GET', '', { query });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 200);
      throw new Error(`列目录失败（HTTP ${resp.status}）：${extractS3Error(txt) || resp.statusText}`);
    }

    const xml = await resp.text();
    const parsed = parseS3ListXml(xml, prefix, relDir);
    return parsed;
  }

  async mkdir(dir: string): Promise<void> {
    const rel = cleanPath(dir);
    if (!rel) throw new Error('目录名称不能为空');
    const key = this.toKey(`${rel}/.keep`);
    const resp = await this.signedFetch('PUT', key, {
      body: '',
      contentType: 'text/plain',
    });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 200);
      throw new Error(`新建目录失败（HTTP ${resp.status}）：${extractS3Error(txt) || resp.statusText}`);
    }
  }
}

export function extractS3Error(xml: string): string {
  const code = xml.match(/<Code>([^<]+)<\/Code>/)?.[1];
  const msg = xml.match(/<Message>([^<]+)<\/Message>/)?.[1];
  if (code && msg) return `${decodeXmlEntities(code)} - ${decodeXmlEntities(msg)}`;
  if (msg) return decodeXmlEntities(msg);
  if (code) return decodeXmlEntities(code);
  return '';
}

export function parseS3ListXml(
  xml: string,
  prefix: string,
  relDir: string
): StorageListResult {
  const dirs: StorageEntry[] = [];
  const seenDirs = new Set<string>();

  const cpRegex = /<CommonPrefixes>([\s\S]*?)<\/CommonPrefixes>/g;
  let cpMatch: RegExpExecArray | null;
  while ((cpMatch = cpRegex.exec(xml)) !== null) {
    const rawPrefix = cpMatch[1].match(/<Prefix>([\s\S]*?)<\/Prefix>/)?.[1];
    if (!rawPrefix) continue;
    const decoded = decodeXmlEntities(rawPrefix).replace(/\/+$/, '');
    const name = prefix && decoded.startsWith(prefix) ? decoded.slice(prefix.length) : decoded;
    if (!name || seenDirs.has(name)) continue;
    seenDirs.add(name);
    dirs.push({
      name,
      path: joinPath(relDir, name),
      is_dir: true,
      size: 0,
      modified: '',
    });
  }

  const files: StorageEntry[] = [];
  const itemRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    const block = itemMatch[1];
    const rawKey = block.match(/<Key>([\s\S]*?)<\/Key>/)?.[1];
    if (!rawKey) continue;
    const decodedKey = decodeXmlEntities(rawKey);
    if (decodedKey === prefix || decodedKey.endsWith('/')) continue;
    const name =
      prefix && decodedKey.startsWith(prefix) ? decodedKey.slice(prefix.length) : decodedKey;
    if (!name || name === '.keep' || name.includes('/')) continue;
    const size = Number(block.match(/<Size>(\d+)<\/Size>/)?.[1] || 0);
    const modified = decodeXmlEntities(
      block.match(/<LastModified>([\s\S]*?)<\/LastModified>/)?.[1] || ''
    );
    files.push({
      name,
      path: joinPath(relDir, name),
      is_dir: false,
      size,
      modified,
    });
  }

  dirs.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  files.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  return { path: relDir, dirs, files };
}
