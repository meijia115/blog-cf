/**
 * Web Crypto 安全基础工具：PBKDF2-SHA256、AES-256-GCM、HMAC-SHA256、SHA-256
 */

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const IV_BYTES = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(b64url: string): Uint8Array {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return fromBase64(b64);
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function randomHex(byteLength = 16): string {
  const buf = crypto.getRandomValues(new Uint8Array(byteLength));
  return toHex(buf);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function constantTimeEqualStr(a: string, b: string): boolean {
  return constantTimeEqual(encoder.encode(a), encoder.encode(b));
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const input = typeof data === 'string' ? encoder.encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', input);
  return toHex(new Uint8Array(digest));
}

export async function hmacSha256(
  keyBytes: string | Uint8Array,
  data: string | Uint8Array
): Promise<Uint8Array> {
  const rawKey = typeof keyBytes === 'string' ? encoder.encode(keyBytes) : keyBytes;
  const rawData = typeof data === 'string' ? encoder.encode(data) : data;
  const key = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, rawData);
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(
  keyBytes: string | Uint8Array,
  data: string | Uint8Array
): Promise<string> {
  return toHex(await hmacSha256(keyBytes, data));
}

/** 生成 PBKDF2-SHA256 密码哈希：pbkdf2$<iter>$<salt>$<hash> */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    HASH_BYTES * 8
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

/** 校验 PBKDF2-SHA256 密码（常量时间比对，防时序侧信道攻击） */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000) {
    return false;
  }
  try {
    const salt = fromBase64(parts[2]);
    const expected = fromBase64(parts[3]);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      expected.length * 8
    );
    return constantTimeEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

async function deriveAesKey(secret: string, domain = ''): Promise<CryptoKey> {
  const material = domain ? `${domain}:${secret}` : secret;
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(material));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** 使用 APP_SECRET 以 AES-256-GCM 加密敏感凭证（返回 v1:<iv>:<cipher>） */
export async function encryptSecret(plain: string, secret: string): Promise<string> {
  if (!plain) return '';
  if (!secret) throw new Error('APP_SECRET 未配置，无法加密敏感信息');
  const key = await deriveAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plain)
  );
  return `v1:${toBase64(iv)}:${toBase64(new Uint8Array(encrypted))}`;
}

/** 解密由 encryptSecret 生成的 AES-256-GCM 密文 */
export async function decryptSecret(cipherText: string, secret: string): Promise<string> {
  if (!cipherText) return '';
  if (!secret) throw new Error('APP_SECRET 未配置，无法解密敏感信息');
  const parts = cipherText.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('密文格式无效');
  }
  const key = await deriveAesKey(secret);
  const iv = fromBase64(parts[1]);
  const data = fromBase64(parts[2]);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return decoder.decode(plain);
}

/** 域隔离的 URL 安全 AES-256-GCM 封装（用于无状态 Cookie） */
export async function sealUrlToken(
  plain: string,
  secret: string,
  domain: string
): Promise<string> {
  if (!secret) throw new Error('APP_SECRET 未配置');
  const key = await deriveAesKey(secret, domain);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plain)
  );
  return `s1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

export async function openUrlToken(
  token: string,
  secret: string,
  domain: string
): Promise<string | null> {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 's1') return null;
  try {
    const key = await deriveAesKey(secret, domain);
    const iv = fromBase64Url(parts[1]);
    const data = fromBase64Url(parts[2]);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return decoder.decode(plain);
  } catch {
    return null;
  }
}
