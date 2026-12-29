/**
 * GET /api/health
 * Returns cloud availability, configuration flags, and current staff login status.
 * Frontend calls this on startup to auto-detect Vercel Cloud Mode vs GitHub Pages Local Mode.
 */

import { getExpectedPasscode, getSessionFromRequest } from './_lib/auth.js';
import { isDbConfigured } from './_lib/db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const session = getSessionFromRequest(req);
  return res.status(200).json({
    ok: true,
    cloud: true,
    dbConfigured: isDbConfigured(),
    passcodeConfigured: Boolean(getExpectedPasscode()),
    aiProxyConfigured: Boolean(process.env.GEMINI_API_KEY),
    authenticated: Boolean(session),
    staff: session?.staff || null,
    serverTime: new Date().toISOString()
  });
}
