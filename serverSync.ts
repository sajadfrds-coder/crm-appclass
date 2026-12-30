import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

// --- Firebase projectId for server-side ID token verification ---
const FIREBASE_PROJECT_ID =
  (typeof firebaseConfig.projectId === 'string' && firebaseConfig.projectId) ||
  process.env.FIREBASE_PROJECT_ID ||
  '';

// --- Google public certs cache for Firebase ID token RS256 verification ---
let certCache: { certs: Record<string, string>; expiresAt: number } = { certs: {}, expiresAt: 0 };

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certCache.expiresAt && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const ttlSec = match ? Math.min(Number(match[1]), 3600) : 1800;
  certCache = { certs, expiresAt: Date.now() + ttlSec * 1000 };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export async function requireFirebaseUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'برای انجام این عملیات ابتدا وارد حساب کاربری شوید.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      res.status(401).json({ error: 'توکن ورود نامعتبر است.' });
      return;
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as { alg?: string; kid?: string };
    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) {
      res.status(401).json({ error: 'الگوریتم توکن پشتیبانی نمی‌شود.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.exp || payload.exp <= nowSec || (payload.iat && payload.iat > nowSec + 300)) {
      res.status(401).json({ error: 'نشست کاربری منقضی شده است.' });
      return;
    }
    if (FIREBASE_PROJECT_ID) {
      if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
        res.status(401).json({ error: 'توکن متعلق به این برنامه نیست.' });
        return;
      }
    }

    const certs = await getFirebasePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) {
      res.status(401).json({ error: 'کلید امضای توکن یافت نشد.' });
      return;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const valid = verifier.verify(certPem, base64UrlDecode(sigB64));
    if (!valid) {
      res.status(401).json({ error: 'امضای توکن نامعتبر است.' });
      return;
    }

    (req as Request & { firebaseUid?: string }).firebaseUid = payload.sub;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'اعتبارسنجی نشست کاربری ناموفق بود.' });
  }
}

// --- SSRF-safe URL validation for DK_BASE_URL ---
export function getValidatedDkBaseUrl(): { url: string | null; reason?: string } {
  const raw = (process.env.DK_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return { url: null, reason: 'not-configured' };
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { url: null, reason: 'invalid-url' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { url: null, reason: 'invalid-protocol' };
  }
  const host = parsed.hostname.toLowerCase();
  const isBlockedHost =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isBlockedHost) {
    return { url: null, reason: 'blocked-host' };
  }
  return { url: parsed.origin + parsed.pathname.replace(/\/+$/, '') };
}

export function getDkSecret(): string | null {
  const s = (process.env.DK_SYNC_SECRET || '').trim();
  return s.length >= 8 ? s : null;
}

// --- HMAC-SHA256 signing & verification matching Daftar Kelas spec ---
export function signSyncBody(secret: string, rawBody: string): {
  timestamp: string;
  nonce: string;
  signature: string;
} {
  const timestamp = String(Date.now());
  const nonce = crypto.randomBytes(16).toString('hex');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${nonce}.${rawBody}`)
    .digest('hex');
  return { timestamp, nonce, signature };
}

const usedNonces = new Map<string, number>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const TEN_MINUTES_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 60;
const RATE_WINDOW_MS = 60 * 1000;

function cleanupCaches(now: number): void {
  for (const [k, exp] of usedNonces.entries()) {
    if (exp <= now) usedNonces.delete(k);
  }
  for (const [k, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) rateBuckets.delete(k);
  }
}

export function checkSyncRateLimit(clientKey: string): boolean {
  const now = Date.now();
  cleanupCaches(now);
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX) return false;
  bucket.count += 1;
  return true;
}

export function verifyInboundSyncHeaders(
  secret: string,
  rawBody: string,
  headers: { timestamp?: string; nonce?: string; signature?: string }
): { ok: true } | { ok: false; code: string } {
  const ts = (headers.timestamp || '').trim();
  const nonce = (headers.nonce || '').trim();
  const sig = (headers.signature || '').trim().toLowerCase();

  if (!ts || !/^\d{10,16}$/.test(ts)) {
    return { ok: false, code: 'unauthorized:bad-timestamp' };
  }
  const tsNum = Number(ts);
  const now = Date.now();
  if (!Number.isFinite(tsNum) || Math.abs(now - tsNum) > TEN_MINUTES_MS) {
    return { ok: false, code: 'unauthorized:timestamp-expired' };
  }
  if (!/^[a-f0-9]{8,64}$/i.test(nonce)) {
    return { ok: false, code: 'unauthorized:bad-nonce' };
  }
  if (!/^[a-f0-9]{64}$/.test(sig)) {
    return { ok: false, code: 'unauthorized:bad-signature' };
  }

  cleanupCaches(now);
  if (usedNonces.has(nonce)) {
    return { ok: false, code: 'unauthorized:replay-nonce' };
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${nonce}.${rawBody}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, code: 'unauthorized:bad-signature' };
  }

  usedNonces.set(nonce, now + TEN_MINUTES_MS);
  return { ok: true };
}

// --- In-memory inbound snapshot store (populated by signed POST /api/sync/push from Daftar Kelas) ---
export interface InboundStudentItem {
  id: string;
  name: string;
  level: string;
  status: string;
  goal: string;
  updatedAt: string;
}

export interface SyncState {
  lastOutboundAt: string | null;
  lastOutboundOk: boolean | null;
  lastOutboundStatus: string | null;
  lastOutboundCounts: {
    students: number;
    grades: number;
    tasks: number;
    sessions: number;
    handouts: number;
  } | null;
  lastInboundAt: string | null;
  lastInboundFrom: string | null;
  lastInboundFp: string | null;
  inboundStudents: InboundStudentItem[];
}

export const syncState: SyncState = {
  lastOutboundAt: null,
  lastOutboundOk: null,
  lastOutboundStatus: null,
  lastOutboundCounts: null,
  lastInboundAt: null,
  lastInboundFrom: null,
  lastInboundFp: null,
  inboundStudents: [],
};

export function computeFingerprint(payloadWithoutFp: Record<string, unknown>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payloadWithoutFp))
    .digest('hex')
    .slice(0, 16);
}
