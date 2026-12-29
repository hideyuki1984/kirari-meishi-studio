/**
 * /api/history
 * POST   -> Record a print job with automatic version increment & is_latest flagging
 * DELETE -> Delete a history entry by ?id=...
 */

import { readJsonBody, requireAuth } from './_lib/auth.js';
import { ensureSchema, getPool } from './_lib/db.js';

function getQueryId(req) {
  if (req.query?.id) return String(req.query.id);
  try {
    const u = new URL(req.url, 'http://localhost');
    return u.searchParams.get('id') || '';
  } catch {
    return '';
  }
}

export default async function handler(req, res) {
  const session = requireAuth(req, res);
  if (!session) return;

  try {
    await ensureSchema();
    const db = getPool();

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const entry = body.entry || body;
      if (!entry || !entry.fileName) {
        return res.status(400).json({ error: '出力履歴のファイル名が不足しています。' });
      }

      const id = String(entry.id || `job-${Date.now()}`).slice(0, 120);
      const clientName = String(entry.clientName || '').slice(0, 200);
      const projectName = String(entry.projectName || '').slice(0, 200);
      const staffName = String(entry.staffName || '').slice(0, 200);
      const projectKey = String(entry.projectKey || `${clientName}::${staffName || projectName}`).slice(0, 400);
      const fileName = String(entry.fileName).slice(0, 300);
      const orientation = String(entry.orientation || 'yoko').slice(0, 20);
      const sides = String(entry.sides || '').slice(0, 40);
      const cardSnapshot = entry.cardSnapshot ? JSON.stringify(entry.cardSnapshot) : null;

      const client = await db.connect();
      try {
        await client.query('BEGIN');
        const maxRes = await client.query(
          'SELECT COALESCE(MAX(version), 0) AS max_ver FROM meishi_history WHERE project_key = $1',
          [projectKey]
        );
        const nextVersion = Number(maxRes.rows[0]?.max_ver || 0) + 1;

        await client.query(
          'UPDATE meishi_history SET is_latest = FALSE WHERE project_key = $1 AND is_latest = TRUE',
          [projectKey]
        );

        await client.query(
          `
          INSERT INTO meishi_history
            (id, project_key, version, is_latest, file_name, client_name, project_name, staff_name, orientation, sides, card_snapshot, created_at)
          VALUES ($1, $2, $3, TRUE, $4, $5, $6, $7, $8, $9, $10::jsonb, NOW())
          ON CONFLICT (id) DO NOTHING
          `,
          [id, projectKey, nextVersion, fileName, clientName, projectName, staffName, orientation, sides, cardSnapshot]
        );
        await client.query('COMMIT');

        return res.status(200).json({ ok: true, id, version: nextVersion });
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    }

    if (req.method === 'DELETE') {
      let id = getQueryId(req);
      if (!id) {
        try {
          const body = await readJsonBody(req);
          id = String(body.id || '');
        } catch {}
      }
      if (!id) {
        return res.status(400).json({ error: '削除する履歴IDが指定されていません。' });
      }
      await db.query('DELETE FROM meishi_history WHERE id = $1', [id]);
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('[api/history]', err);
    return res.status(500).json({ error: `出力履歴保存エラー: ${err.message}` });
  }
}
