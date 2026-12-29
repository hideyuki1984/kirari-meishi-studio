/**
 * POST /api/ai-extract
 * Server-side Gemini 2.5 Flash Vision proxy using Vercel's GEMINI_API_KEY env var.
 * Allows all office PCs to extract business card photos without setting per-PC API keys.
 */

import { readJsonBody, requireAuth } from './_lib/auth.js';

const PROMPT = `あなたは日本の名刺データ化・DTPの専門家です。
添付された名刺画像を正確に読み取り、以下のJSON形式のみで返答してください（マークダウン装飾や説明文は不要）。
読み取れない項目は空文字 "" にしてください。電話番号には "TEL "、携帯には "携帯 "、FAXには "FAX " のラベルを付けてください。
{
  "orientation": "yoko" または "tate",
  "layout": "business_left" または "washi_center" または "shop_qr" または "tate_modern",
  "fontId": "mincho" または "gothic" または "rounded",
  "accentColor": "#RRGGBB形式（名刺のアクセント色。白黒なら #2c2a27）",
  "company": "会社名・屋号",
  "department": "部署・事業所名",
  "title": "役職",
  "name": "氏名",
  "furigana": "ふりがな・ローマ字表記",
  "zip": "〒000-0000",
  "address": "住所",
  "tel": "TEL ...",
  "mobile": "携帯 ...",
  "fax": "FAX ...",
  "email": "メールアドレス",
  "web": "WebサイトURL",
  "note": "キャッチコピーや補足文",
  "qrUrl": "記載されているSNSやURL（あれば）",
  "qrIgHandle": "Instagramアカウント名（@なし、あれば）"
}`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const session = requireAuth(req, res);
  if (!session) return;

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({
      error: 'サーバー側の GEMINI_API_KEY が未設定です。ブラウザの「AI・プリンタ設定」または Vercel 環境変数に設定してください。'
    });
  }

  try {
    const body = await readJsonBody(req);
    const imageDataUrl = String(body.imageDataUrl || '');
    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: '画像データの形式が不正です（PNG/JPEGをアップロードしてください）。' });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: match[1], data: match[2] } }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return res.status(502).json({ error: `Gemini APIエラー (HTTP ${upstream.status}): ${errText.slice(0, 200)}` });
    }

    const json = await upstream.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(cleaned);

    return res.status(200).json({ ok: true, data: parsed });
  } catch (err) {
    console.error('[api/ai-extract]', err);
    return res.status(500).json({ error: `AI解析エラー: ${err.message}` });
  }
}
