/**
 * AI Business Card Draft Generator (Gemini API) + Offline Smart Request Parser
 * - When a Gemini API key is configured in browser localStorage, calls Gemini 2.5 Flash directly
 *   from the browser to extract structured fields + orientation + color from any business card photo.
 * - Even WITHOUT an API key, provides an instant offline Smart Text Parser for Chatwork/email orders.
 */

export function parseOrderTextOffline(rawText) {
  const text = (rawText || '').replace(/\r\n/g, '\n').trim();
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  const out = {};

  // Email
  const emailM = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailM) out.email = emailM[0];

  // URL / Instagram
  const urlM = text.match(/https?:\/\/[^\s　]+/);
  if (urlM) {
    out.web = urlM[0];
    if (/instagram\.com/i.test(urlM[0])) {
      out.qrUrl = urlM[0];
      out.qrEnabled = true;
      out.qrShowIg = true;
    }
  }
  const igHandleM = text.match(/@([a-zA-Z0-9._]{2,30})/);
  if (igHandleM && !out.email?.includes(igHandleM[0])) {
    out.qrIgHandle = igHandleM[1];
    if (!out.qrUrl) {
      out.qrUrl = `https://instagram.com/${igHandleM[1]}`;
      out.qrEnabled = true;
      out.qrShowIg = true;
    }
  }

  // Zip code
  const zipM = text.match(/〒?\s*(\d{3}[-ー−]\d{4})/);
  if (zipM) out.zip = '〒' + zipM[1].replace(/[ー−]/g, '-');

  // Mobile vs TEL vs FAX
  const phones = [...text.matchAll(/(TEL|電話|携帯|携帯電話|Mobile|FAX|ファックス)?[\s:：]*?(0\d{1,4}[-ー−]\d{1,4}[-ー−]\d{3,4})/gi)];
  for (const m of phones) {
    const label = (m[1] || '').toLowerCase();
    const num = m[2].replace(/[ー−]/g, '-');
    if (label.includes('fax') || label.includes('ファックス')) {
      out.fax = `FAX ${num}`;
    } else if (/^0[789]0-/.test(num) || label.includes('携帯') || label.includes('mobile')) {
      out.mobile = `携帯 ${num}`;
    } else if (!out.tel) {
      out.tel = `TEL ${num}`;
    }
  }

  // Address line heuristic (contains 都道府県 or 市区町村)
  for (const ln of lines) {
    if (/[都道府県市区町村]/.test(ln) && !/^(TEL|FAX|〒\d{3}-\d{4}$)/i.test(ln)) {
      out.address = ln.replace(/〒?\s*\d{3}[-ー−]\d{4}\s*/, '').trim();
      break;
    }
  }

  // Company heuristic
  for (const ln of lines) {
    if (/(株式会社|有限会社|合同会社|社会福祉法人|医療法人|NPO法人|一般社団法人|事業所|ワークス|商店|工務店|保育園|訪問看護|病院)/.test(ln)) {
      out.company = ln.replace(/^(会社名|法人名|屋号)[:：\s]*/, '').trim();
      break;
    }
  }

  // Name heuristic (short Japanese name or explicit label)
  for (const ln of lines) {
    const labeled = ln.match(/^(氏名|お名前|名前|担当)[:：\s]*(.+)$/);
    if (labeled) {
      out.name = labeled[2].replace(/様$/, '').trim();
      break;
    }
  }
  if (!out.name) {
    for (const ln of lines) {
      if (ln === out.company || ln === out.address) continue;
      if (/^[一-龥ぁ-んァ-ヶ]{1,5}[\s　]+[一-龥ぁ-んァ-ヶ]{1,5}様?$/.test(ln)) {
        out.name = ln.replace(/様$/, '').trim();
        break;
      }
    }
  }

  // Title heuristic
  for (const ln of lines) {
    if (/(代表取締役|代表|社長|取締役|部長|課長|係長|施設長|管理者|サービス管理責任者|主任|ケアマネジャー|介護支援専門員|生活支援員|職業指導員|児童発達支援管理責任者|看護師|保育士|理学療法士|作業療法士|相談支援専門員|店長|オーナー)/.test(ln) && ln.length <= 24) {
      out.title = ln;
      break;
    }
  }

  return out;
}

/**
 * Calls Gemini Vision API directly from browser using user's API key
 * to extract full business card layout and text from a photo/image.
 */
export async function analyzeCardImageWithGemini(apiKey, imageDataUrl) {
  if (!apiKey) {
    throw new Error('Gemini APIキーが未設定です。右上の「AI設定」からAPIキーを登録してください。');
  }
  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('画像データの形式が不正です（PNG/JPEGをアップロードしてください）。');
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = `あなたは日本の名刺データ化・DTPの専門家です。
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

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini APIエラー (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  return JSON.parse(cleaned);
}

/**
 * Calls server-side /api/ai-extract (Vercel GEMINI_API_KEY) when running in cloud mode.
 */
export async function analyzeCardImageViaServer(imageDataUrl) {
  const res = await fetch('/api/ai-extract', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `AI解析サーバーエラー (HTTP ${res.status})`);
  }
  return json.data || {};
}

