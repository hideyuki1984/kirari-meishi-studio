/**
 * GET /api/data
 * Loads all templates, latest 80 print history records, and shared printer calibration from PostgreSQL.
 */

import { requireAuth } from './_lib/auth.js';
import { ensureSchema, getPool } from './_lib/db.js';

function formatJaTimestamp(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(ts);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const session = requireAuth(req, res);
  if (!session) return;

  try {
    await ensureSchema();
    const db = getPool();

    const [tplRes, histRes, setRes] = await Promise.all([
      db.query(`
        SELECT id, name, group_id, badge, swatch, card_json, sort_order, updated_at
        FROM meishi_templates
        ORDER BY sort_order ASC, updated_at DESC
      `),
      db.query(`
        SELECT id, project_key, version, is_latest, file_name, client_name, project_name,
               staff_name, orientation, sides, card_snapshot, created_at
        FROM meishi_history
        ORDER BY created_at DESC
        LIMIT 80
      `),
      db.query(`SELECT value_json FROM meishi_settings WHERE key = 'printerCalib'`)
    ]);

    const templates = tplRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      group: r.group_id,
      badge: r.badge || '',
      swatch: Array.isArray(r.swatch) ? r.swatch : [],
      card: r.card_json,
      sortOrder: r.sort_order,
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString().slice(0, 10) : ''
    }));

    const history = histRes.rows.map((r) => ({
      id: r.id,
      projectKey: r.project_key,
      version: r.version,
      isLatest: Boolean(r.is_latest),
      fileName: r.file_name,
      clientName: r.client_name || '',
      projectName: r.project_name || '',
      staffName: r.staff_name || '',
      orientation: r.orientation || 'yoko',
      sides: r.sides || '',
      cardSnapshot: r.card_snapshot || null,
      createdAt: formatJaTimestamp(r.created_at)
    }));

    const printerCalib = setRes.rows[0]?.value_json || { offsetXmm: 0, offsetYmm: 0 };

    return res.status(200).json({
      ok: true,
      staff: session.staff,
      templates,
      history,
      printerCalib,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    console.error('[api/data]', err);
    return res.status(500).json({ error: `データベース読込エラー: ${err.message}` });
  }
}
