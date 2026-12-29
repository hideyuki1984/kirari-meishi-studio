/**
 * POST /api/settings
 * Saves shared printer calibration settings (offsetXmm, offsetYmm) across all office PCs.
 */

import { readJsonBody, requireAuth } from './_lib/auth.js';
import { ensureSchema, getPool } from './_lib/db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const session = requireAuth(req, res);
  if (!session) return;

  try {
    await ensureSchema();
    const body = await readJsonBody(req);
    const calib = body.printerCalib || body;
    const value = {
      offsetXmm: Number(calib.offsetXmm || 0),
      offsetYmm: Number(calib.offsetYmm || 0)
    };

    const db = getPool();
    await db.query(
      `
      INSERT INTO meishi_settings (key, value_json, updated_at)
      VALUES ('printerCalib', $1::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET
        value_json = EXCLUDED.value_json,
        updated_at = NOW()
      `,
      [JSON.stringify(value)]
    );

    return res.status(200).json({ ok: true, printerCalib: value });
  } catch (err) {
    console.error('[api/settings]', err);
    return res.status(500).json({ error: `設定保存エラー: ${err.message}` });
  }
}
