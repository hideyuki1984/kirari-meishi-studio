/**
 * /api/templates
 * POST   -> Upsert a single business card template into meishi_templates
 * DELETE -> Delete a template by ?id=... (or JSON body { id })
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
      const tpl = body.template || body;
      if (!tpl || !tpl.id || !tpl.name || !tpl.card) {
        return res.status(400).json({ error: 'テンプレートデータ（id, name, card）が不足しています。' });
      }

      const id = String(tpl.id).slice(0, 120);
      const name = String(tpl.name).slice(0, 200);
      const groupId = String(tpl.group || 'shop').slice(0, 60);
      const badge = String(tpl.badge || '').slice(0, 60);
      const swatch = JSON.stringify(Array.isArray(tpl.swatch) ? tpl.swatch : []);
      const cardJson = JSON.stringify(tpl.card);

      let sortOrder = Number.isFinite(Number(tpl.sortOrder)) ? Number(tpl.sortOrder) : null;
      if (sortOrder === null) {
        const minRes = await db.query('SELECT COALESCE(MIN(sort_order) - 1, 0) AS next_order FROM meishi_templates');
        sortOrder = Number(minRes.rows[0]?.next_order ?? 0);
      }

      const result = await db.query(
        `
        INSERT INTO meishi_templates (id, name, group_id, badge, swatch, card_json, sort_order, updated_at)
        VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          group_id = EXCLUDED.group_id,
          badge = EXCLUDED.badge,
          swatch = EXCLUDED.swatch,
          card_json = EXCLUDED.card_json,
          updated_at = NOW()
        RETURNING id, updated_at
        `,
        [id, name, groupId, badge, swatch, cardJson, sortOrder]
      );

      return res.status(200).json({
        ok: true,
        id: result.rows[0].id,
        updatedAt: new Date(result.rows[0].updated_at).toISOString().slice(0, 10)
      });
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
        return res.status(400).json({ error: '削除するテンプレートIDが指定されていません。' });
      }
      await db.query('DELETE FROM meishi_templates WHERE id = $1', [id]);
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('[api/templates]', err);
    return res.status(500).json({ error: `テンプレート保存エラー: ${err.message}` });
  }
}
