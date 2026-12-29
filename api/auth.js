/**
 * /api/auth
 * GET    -> Current session status
 * POST   -> Login with { passcode, staffName }, sets HttpOnly HMAC-SHA256 cookie
 * DELETE -> Logout, clears session cookie
 */

import {
  clearSessionCookie,
  getExpectedPasscode,
  getSessionFromRequest,
  readJsonBody,
  safeEqual,
  setSessionCookie,
  signSessionToken
} from './_lib/auth.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const session = getSessionFromRequest(req);
    return res.status(200).json({
      authenticated: Boolean(session),
      staff: session?.staff || null
    });
  }

  if (req.method === 'POST') {
    const expected = getExpectedPasscode();
    if (!expected) {
      return res.status(503).json({
        error: 'APP_PASSCODE が未設定です。Vercel の Environment Variables に社内パスワードを設定してください。'
      });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return res.status(400).json({ error: 'リクエスト形式が不正です。' });
    }
    const passcode = String(body.passcode || '').trim();
    const staffName = String(body.staffName || 'スタッフ').trim().slice(0, 40) || 'スタッフ';

    if (!passcode || !safeEqual(passcode, expected)) {
      return res.status(401).json({ error: '社内パスワードが違います。もう一度確認してください。' });
    }

    const token = signSessionToken(staffName);
    setSessionCookie(res, token);
    return res.status(200).json({
      ok: true,
      authenticated: true,
      staff: staffName
    });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return res.status(200).json({ ok: true, authenticated: false });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
