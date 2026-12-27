const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_PREFIX = 'pbkdf2_v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hashBuffer));
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function derivePbkdf2Hex(secret: string, saltHex: string, iterations: number): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const saltBytes = hexToBytes(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

/**
 * Hashes a password, PIN, or admin passcode using PBKDF2-HMAC-SHA256 (120,000 iterations)
 * with a cryptographically random 128-bit salt.
 */
export async function hashSecret(secret: string): Promise<string> {
  const saltHex = randomHex(16);
  const hashHex = await derivePbkdf2Hex(secret, saltHex, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

export function needsHashUpgrade(storedHash: string): boolean {
  return !storedHash.startsWith(`${PBKDF2_PREFIX}$`);
}

/**
 * Verifies a secret against PBKDF2 hashes (current) or legacy salted SHA-256 hashes
 * using constant-time comparison to prevent timing side-channels.
 */
export async function verifySecret(secret: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;

  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
      return false;
    }
    const actualHex = await derivePbkdf2Hex(secret, saltHex, iterations);
    return timingSafeEqualHex(actualHex, expectedHex);
  }

  // Backward compatibility for legacy salt:sha256 entries
  if (storedHash.includes(':')) {
    const [salt, expected] = storedHash.split(':');
    if (!salt || !expected) return false;
    const actual = await sha256Hex(`${salt}:${secret.trim()}`);
    return timingSafeEqualHex(actual, expected);
  }

  return false;
}

export async function hashShortCode(code: string): Promise<string> {
  return sha256Hex(`mqb_short_code_v1:${code.trim()}`);
}

export function generateIdempotencyKey(prefix = 'op'): string {
  const ts = Date.now().toString(36);
  const rand = randomHex(6);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateTxRef(prefix = 'TX'): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const r = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${y}${m}${d}-${r}`;
}

export function generateSixDigitCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export function generateActivationCode(): string {
  return `ACT-${generateSixDigitCode()}`;
}

export function generateTempPassword(): string {
  const digits = generateSixDigitCode();
  return `Mqb@${digits.slice(0, 4)}`;
}

export function toWesternDigits(raw: string): string {
  return String(raw || '')
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0));
}

export function normalizeYemenPhone(raw: string): string {
  const digits = toWesternDigits(raw).replace(/\D/g, '');
  if (digits.startsWith('00967') && digits.length === 14) {
    return digits.slice(5);
  }
  if (digits.startsWith('967') && digits.length === 12) {
    return digits.slice(3);
  }
  return digits;
}

export function isValidYemenPhone(raw: string): boolean {
  const clean = normalizeYemenPhone(raw);
  return /^(77|73|71|70)[0-9]{7}$/.test(clean);
}

export function formatYER(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDateTimeAr(value: unknown): string {
  if (!value) return '—';
  let date: Date;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'number') {
    date = new Date(value);
  } else if (typeof value === 'string') {
    date = new Date(value);
  } else {
    return '—';
  }
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateKey(value: unknown): string {
  if (!value) return '';
  let date: Date;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'number') {
    date = new Date(value);
  } else {
    return '';
  }
  return date.toISOString().slice(0, 10);
}

export function toWhatsAppUrl(phone: string, text: string): string {
  const clean = normalizeYemenPhone(phone);
  const full = clean.length === 9 ? `967${clean}` : clean;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export async function compressImageToDataUrl(file: File, maxDim = 900, quality = 0.65): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 240000) {
          resolve(canvas.toDataURL('image/jpeg', 0.42));
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('صيغة الصورة غير صالحة'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

export function sanitizeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function isSameDay(ts: unknown): boolean {
  const key = formatDateKey(ts);
  if (!key) return false;
  return key === new Date().toISOString().slice(0, 10);
}
