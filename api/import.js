/**
 * POST /api/import
 * Bulk imports templates, history, and printerCalib from a backup/master JSON file
 * (such as kirari_meishi_master_全個人ロゴ込み.json) inside a single SQL transaction.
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
    const templates = Array.isArray(body.templates) ? body.templates : null;
    const history = Array.isArray(body.history) ? body.history : null;
    const printerCalib = body.printerCalib && typeof body.printerCalib === 'object' ? body.printerCalib : null;
    const mode = body.mode === 'merge' ? 'merge' : 'replace';

    if (!templates && !history && !printerCalib) {
      return res.status(400).json({ error: 'インポート対象データ（templates / history / printerCalib）が見つかりません。' });
    }

    const db = getPool();
    const client = await db.connect();
    let importedTemplates = 0;
    let importedHistory = 0;

    try {
      await client.query('BEGIN');

      if (templates) {
        if (mode === 'replace') {
          await client.query('DELETE FROM meishi_templates');
        }
        for (let i = 0; i < templates.length; i++) {
          const tpl = templates[i];
          if (!tpl || !tpl.id || !tpl.name || !tpl.card) continue;
          await client.query(
            `
            INSERT INTO meishi_templates (id, name, group_id, badge, swatch, card_json, sort_order, updated_at)
            VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, NOW())
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              group_id = EXCLUDED.group_id,
              badge = EXCLUDED.badge,
              swatch = EXCLUDED.swatch,
              card_json = EXCLUDED.card_json,
              sort_order = EXCLUDED.sort_order,
              updated_at = NOW()
            `,
            [
              String(tpl.id).slice(0, 120),
              String(tpl.name).slice(0, 200),
              String(tpl.group || 'shop').slice(0, 60),
              String(tpl.badge || '').slice(0, 60),
              JSON.stringify(Array.isArray(tpl.swatch) ? tpl.swatch : []),
              JSON.stringify(tpl.card),
              i
            ]
          );
          importedTemplates++;
        }
      }

      if (history && history.length > 0) {
        if (mode === 'replace') {
          await client.query('DELETE FROM meishi_history');
        }
        for (const h of history.slice(0, 80)) {
          if (!h || !h.id || !h.fileName) continue;
          await client.query(
            `
            INSERT INTO meishi_history
              (id, project_key, version, is_latest, file_name, client_name, project_name, staff_name, orientation, sides, card_snapshot, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, NOW())
            ON CONFLICT (id) DO NOTHING
            `,
            [
              String(h.id).slice(0, 120),
              String(h.projectKey || `${h.clientName || ''}::${h.staffName || h.projectName || ''}`).slice(0, 400),
              Number(h.version || 1),
              Boolean(h.isLatest),
              String(h.fileName).slice(0, 300),
              String(h.clientName || '').slice(0, 200),
              String(h.projectName || '').slice(0, 200),
              String(h.staffName || '').slice(0, 200),
              String(h.orientation || 'yoko').slice(0, 20),
              String(h.sides || '').slice(0, 40),
              h.cardSnapshot ? JSON.stringify(h.cardSnapshot) : null
            ]
          );
          importedHistory++;
        }
      }

      if (printerCalib) {
        const val = {
          offsetXmm: Number(printerCalib.offsetXmm || 0),
          offsetYmm: Number(printerCalib.offsetYmm || 0)
        };
        await client.query(
          `
          INSERT INTO meishi_settings (key, value_json, updated_at)
          VALUES ('printerCalib', $1::jsonb, NOW())
          ON CONFLICT (key) DO UPDATE SET
            value_json = EXCLUDED.value_json,
            updated_at = NOW()
          `,
          [JSON.stringify(val)]
        );
      }

      await client.query('COMMIT');
      return res.status(200).json({
        ok: true,
        importedTemplates,
        importedHistory
      });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('[api/import]', err);
    return res.status(500).json({ error: `一括インポートエラー: ${err.message}` });
  }
}
