/**
 * Zero-dependency HMAC-SHA256 HttpOnly Session Cookie Authentication
 * Protects all cloud business card data behind an internal staff passcode (APP_PASSCODE).
 */

import crypto from 'node:crypto';

const COOKIE_NAME = 'kirari_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function getSecret() {
  return process.env.SESSION_SECRET || process.env.APP_PASSCODE || 'kirari-fallback-secret';
}

export function getExpectedPasscode() {
  return (process.env.APP_PASSCODE || '').trim();
}

export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(staffName = 'スタッフ') {
  const payload = {
    staff: String(staffName || 'スタッフ').slice(0, 40),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(b64).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function getSessionFromRequest(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function setSessionCookie(res, token) {
  const isProd = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`
  ];
  if (isProd) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function requireAuth(req, res) {
  const expected = getExpectedPasscode();
  if (!expected) {
    res.status(503).json({
      error: 'APP_PASSCODE が未設定です。Vercel の環境変数に社内パスワードを設定してください。'
    });
    return null;
  }
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'ログインが必要です。' });
    return null;
  }
  return session;
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}
