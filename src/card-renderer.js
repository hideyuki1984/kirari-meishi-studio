/**
 * Brand-Accurate Business Card Canvas Renderer (v3.1 — Visually Audited against all 54 Real PDFs)
 * Faithfully renders every Kirari Works client design:
 * - Advance Group (vertical 3-semicircle official front, multi-line dept/phones, 3-dot ADVANCE GROUP logo, 4-company colored back)
 * - Mainichi Gohan (vertical bowl icon, 2-column vertical tagline, bottom banner)
 * - Will Nursing Imakara (vertical front with white QR notch into navy band + navy 3-badge back)
 * - Will Nursing Misonocco (horizontal deep navy front with 3 circle badges + Yuzu yellow-band back)
 * - Yuzu Group (Social Welfare Yuzu, Yuzu Ikka with house-roof '居' emblem & watermark, Yuzu KK vertical top/mid variants, Yellow-Band Directory backs)
 * - Manabi no Hiroba (green house emblem, right-aligned underline name, 3-classroom back)
 * - Ibara Municipal Hospital (3-tone diagonal navy/teal left ribbon + real crest)
 * - Yamaichi Meat (hexagonal crest + gold divider + large vertical brush 'ご縁')
 * - Akebono Shokusan (circular 'A' mark front + charcoal English CEO back)
 * - Kakigoya Utsumicho Suisan (yellow vertical with dark gray hours band)
 * - Tatsuya Koumuten (left timber diagonal motif + LINE QR + qualifications/career back)
 * - TSx3 (3 isometric sugar cubes + cyan typography)
 * - Nishikawa Emi minimal + 4 versatile general layouts
 */

import { drawWashiQROnCanvas, evaluateWashiReadability, generateQR, optimizeUrlForWashi } from './qr-engine.js';
import { INITIAL_PRESETS } from './presets.js';

export const FONT_FAMILIES = {
  mincho: {
    id: 'mincho',
    label: '明朝体（和紙定番・上品）',
    css: '"Shippori Mincho", "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif'
  },
  gothic: {
    id: 'gothic',
    label: '角ゴシック（くっきり・福祉/法人）',
    css: '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
  },
  rounded: {
    id: 'rounded',
    label: 'やわらかゴシック（店舗・工房）',
    css: '"Zen Kaku Gothic New", "Hiragino Maru Gothic ProN", "Noto Sans JP", sans-serif'
  }
};

export function createDefaultCardData() {
  return structuredClone(INITIAL_PRESETS[0].card);
}

export function inspectWashiQuality(card, side = 'front') {
  const warnings = [];
  const f = card.front;
  const b = card.back;
  const mult = card.washiMode === 'bold_ink' ? 1.07 : 1.0;

  if (side === 'front') {
    const effMeta = (f.metaPt || 7) * mult;
    if (effMeta < 6.0) {
      warnings.push({ level: 'danger', field: 'metaPt', message: `連絡先文字が ${effMeta.toFixed(1)}pt です。手すき紙では6pt未満だと潰れやすいため6.5pt以上を推奨します。` });
    } else if (effMeta < 6.5) {
      warnings.push({ level: 'warn', field: 'metaPt', message: `連絡先文字が ${effMeta.toFixed(1)}pt です。凹凸の強い和紙では6.8pt前後がより安心です。` });
    }
    if (f.qrEnabled && f.qrUrl) {
      const opt = optimizeUrlForWashi(f.qrUrl);
      const qr = generateQR(opt.optimized || f.qrUrl, f.qrEcLevel || 'M');
      const ev = evaluateWashiReadability(qr.size, f.qrSizeMm || 15);
      if (ev.status !== 'ok') warnings.push({ level: ev.status, field: 'qr', message: `オモテ面QR：${ev.advice}` });
      if (opt.savedChars > 0) warnings.push({ level: 'warn', field: 'qrUrl', message: `QR URLに不要パラメータ（${opt.savedChars}文字）があります。「一括最適化」で自動短縮できます。` });
    }
  } else {
    if (b.mode === 'yuzu_directory' && Array.isArray(b.sections)) {
      b.sections.forEach((sec, idx) => {
        if (sec.qrUrl) {
          const opt = optimizeUrlForWashi(sec.qrUrl);
          const ev = evaluateWashiReadability(generateQR(opt.optimized || sec.qrUrl, 'M').size, 13.5);
          if (ev.status === 'danger') warnings.push({ level: 'warn', field: 'qr', message: `ウラ面QR(${idx + 1})がやや細かいです（${ev.moduleMm.toFixed(2)}mm）。短いURLを推奨します。` });
        }
      });
    } else if (b.qrEnabled && b.qrUrl) {
      const opt = optimizeUrlForWashi(b.qrUrl);
      const ev = evaluateWashiReadability(generateQR(opt.optimized || b.qrUrl, b.qrEcLevel || 'M').size, b.qrSizeMm || 14);
      if (ev.status !== 'ok') warnings.push({ level: ev.status, field: 'qr', message: `ウラ面QR：${ev.advice}` });
    }
  }
  return warnings;
}

function drawWashiTexture(ctx, w, h) {
  ctx.save();
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(0, 0, w, h);
  let seed = 4219;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 160; i++) {
    const x = rand() * w, y = rand() * h;
    const len = (0.015 + rand() * 0.045) * Math.max(w, h);
    const a = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(186,173,148,0.22)' : 'rgba(255,255,255,0.48)';
    ctx.lineWidth = Math.max(0.6, w * 0.0011);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVerticalText(ctx, text, x, y, stepPx) {
  const chars = [...(text || '')];
  chars.forEach((ch, idx) => {
    const cy = y + idx * stepPx;
    if ('ー−―「」『』（）()'.includes(ch)) {
      ctx.save();
      ctx.translate(x, cy + stepPx * 0.45);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, -stepPx * 0.45);
      ctx.restore();
    } else {
      ctx.fillText(ch, x, cy);
    }
  });
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPhoneIcon(ctx, x, y, s, color = '#222222') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Clean monochrome handset silhouette
  ctx.beginPath();
  ctx.moveTo(x + s * 0.22, y + s * 0.12);
  ctx.lineTo(x + s * 0.38, y + s * 0.28);
  ctx.lineTo(x + s * 0.28, y + s * 0.42);
  ctx.quadraticCurveTo(x + s * 0.42, y + s * 0.62, x + s * 0.58, y + s * 0.72);
  ctx.lineTo(x + s * 0.72, y + s * 0.62);
  ctx.lineTo(x + s * 0.88, y + s * 0.78);
  ctx.quadraticCurveTo(x + s * 0.84, y + s * 0.94, x + s * 0.64, y + s * 0.90);
  ctx.quadraticCurveTo(x + s * 0.22, y + s * 0.74, x + s * 0.10, y + s * 0.36);
  ctx.quadraticCurveTo(x + s * 0.06, y + s * 0.16, x + s * 0.22, y + s * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMailIcon(ctx, x, y, s, color = '#222222') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.11);
  ctx.lineJoin = 'round';
  const h = s * 0.72;
  const top = y + s * 0.14;
  ctx.strokeRect(x, top, s, h);
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x + s * 0.5, top + h * 0.54);
  ctx.lineTo(x + s, top);
  ctx.stroke();
  ctx.restore();
}

function drawFaxBadge(ctx, x, y, w, h, bg = '#222222', fg = '#ffffff', fontCss = 'sans-serif') {
  ctx.save();
  ctx.fillStyle = bg;
  drawRoundRect(ctx, x, y, w, h, h * 0.22);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = `700 ${h * 0.72}px ${fontCss}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FAX', x + w / 2, y + h / 2 + h * 0.03);
  ctx.restore();
}

function drawYuzuFruitIcon(ctx, cx, cy, r) {
  ctx.save();
  ctx.fillStyle = '#f5d428';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const [dx, dy] of [[-0.35, -0.25], [0.25, -0.35], [0.4, 0.2], [-0.2, 0.35], [0.05, 0.1]]) {
    ctx.beginPath();
    ctx.arc(cx + dx * r, cy + dy * r, r * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#8db83c';
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.38, cy - r * 0.92, r * 0.45, r * 0.22, -0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAkebonoMark(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.65);
  ctx.lineTo(cx - r * 0.55, cy + r * 0.52);
  ctx.moveTo(cx, cy - r * 0.65);
  ctx.lineTo(cx + r * 0.55, cy + r * 0.52);
  ctx.moveTo(cx - r * 0.34, cy + r * 0.12);
  ctx.lineTo(cx + r * 0.34, cy + r * 0.12);
  ctx.stroke();
  ctx.restore();
}

function drawTs3Cubes(ctx, cx, cy, s, color = '#5bc0de') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.1, s * 0.09);
  ctx.lineJoin = 'round';
  const drawCube = (ox, oy) => {
    const dx = s * 0.866, dy = s * 0.5;
    // Top face
    ctx.fillStyle = '#eef9fc';
    ctx.beginPath();
    ctx.moveTo(ox, oy - s);
    ctx.lineTo(ox + dx, oy - dy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox - dx, oy - dy);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Left face
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ox - dx, oy - dy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox, oy + s);
    ctx.lineTo(ox - dx, oy + dy);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Right face
    ctx.fillStyle = '#e0f4fa';
    ctx.beginPath();
    ctx.moveTo(ox + dx, oy - dy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox, oy + s);
    ctx.lineTo(ox + dx, oy + dy);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  };
  drawCube(cx, cy - s * 0.72);
  drawCube(cx - s * 0.88, cy + s * 0.75);
  drawCube(cx + s * 0.88, cy + s * 0.75);
  ctx.restore();
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function expandLines(arr) {
  const out = [];
  for (const item of arr) {
    if (!item) continue;
    for (const ln of String(item).split('\n')) {
      if (ln.trim()) out.push(ln);
    }
  }
  return out;
}

export async function renderCardToCanvas(canvas, card, opts = {}) {
  const {
    side = 'front',
    dpi = 190,
    bleedMm = 0,
    showWashiPaper = false,
    showSafeGuides = false,
    showProofWatermark = false
  } = opts;

  const isTate = card.orientation === 'tate';
  const cw = isTate ? 55.0 : 91.0;
  const ch = isTate ? 91.0 : 55.0;
  const pxMm = dpi / 25.4;
  const pxPt = dpi / 72.0;

  const W = Math.round((cw + bleedMm * 2) * pxMm);
  const H = Math.round((ch + bleedMm * 2) * pxMm);
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  const mm = (v) => (v + bleedMm) * pxMm;
  const sz = (v) => v * pxMm;
  const pt = (v) => v * pxPt;

  const fCss = (FONT_FAMILIES[card.fontId] || FONT_FAMILIES.mincho).css;
  const gCss = FONT_FAMILIES.gothic.css;
  const bold = card.washiMode === 'bold_ink';
  const airy = card.washiMode === 'washi_airy';
  const boost = bold ? 1.07 : 1.0;
  const bw = bold ? '600' : '400';
  const sw = '700';
  const tc = card.textColor || '#222222';
  const ac = card.accentColor || '#a63d2f';

  // Background
  const isDarkFront = side === 'front' && card.layout === 'will_navy_yoko';
  const isDarkBack = side === 'back' && (card.back?.mode === 'will_navy' || card.back?.mode === 'akebono_dark');
  if (isDarkFront) {
    ctx.fillStyle = '#1e2a4a';
    ctx.fillRect(0, 0, W, H);
  } else if (isDarkBack) {
    ctx.fillStyle = card.back.mode === 'will_navy' ? '#1e2a4a' : '#4a4847';
    ctx.fillRect(0, 0, W, H);
  } else if (showWashiPaper && (!card.bgColor || card.bgColor.toLowerCase() === '#ffffff')) {
    drawWashiTexture(ctx, W, H);
  } else {
    ctx.fillStyle = card.bgColor || '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }

  const f = card.front;
  const b = card.back || {};
  const logoImg = side === 'front' && f.logoDataUrl ? await loadImage(f.logoDataUrl) : null;

  // =========================================================================
  // FRONT SIDE RENDERERS
  // =========================================================================
  if (side === 'front') {
    if (card.layout === 'advance_tate') {
      // ★ アドバンスグループ公式（縦型・右上縦書き社名／3色ドットロゴ＋下部3色半円モチーフ）
      const baseY = H;
      ctx.save();
      ctx.fillStyle = '#0097b2'; // Cyan blue (left)
      ctx.beginPath(); ctx.arc(mm(8.5), baseY, sz(8.0 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#c88a22'; // Warm ochre (center)
      ctx.beginPath(); ctx.arc(mm(25.0), baseY, sz(10.8 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#dc384a'; // Crimson red (right)
      ctx.beginPath(); ctx.arc(mm(44.2), baseY, sz(13.5 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.restore();

      // Top-right vertical company name (supports 2 columns via \n) or 3-dot ADVANCE GROUP logo
      ctx.save();
      if (f.useDotLogo) {
        const dx = 41.2, dy = 8.2;
        ctx.fillStyle = '#0097b2'; ctx.beginPath(); ctx.arc(mm(dx - 3.6), mm(dy), sz(1.25), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c88a22'; ctx.beginPath(); ctx.arc(mm(dx), mm(dy), sz(1.25), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#dc384a'; ctx.beginPath(); ctx.arc(mm(dx + 3.6), mm(dy), sz(1.25), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#33312e'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = `700 ${pt(5.5)}px ${gCss}`;
        ctx.fillText('ADVANCE', mm(dx), mm(dy + 2.2), sz(18));
        ctx.fillText('GROUP', mm(dx), mm(dy + 4.4), sz(18));
        ctx.font = `400 ${pt(4.3)}px ${gCss}`;
        ctx.fillText('あどばんすぐるーぷ', mm(dx), mm(dy + 7.1), sz(18));
      } else {
        ctx.fillStyle = '#33312e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const vPt = (f.companyPt || 7.8) * boost;
        ctx.font = `500 ${pt(vPt)}px ${fCss}`;
        const cols = (f.company || '有限会社アドバンス').split('\n').filter(Boolean);
        cols.forEach((colTxt, idx) => {
          drawVerticalText(ctx, colTxt, mm(47.2 - idx * 4.2), mm(7.2), pt(vPt * 1.15));
        });
      }
      ctx.restore();

      // Left column text (multi-line safe!)
      const lx = 6.8;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      let y = 11.5;
      const deptLines = expandLines([f.department]);
      if (deptLines.length > 0) {
        ctx.fillStyle = tc;
        ctx.font = `500 ${pt((deptLines.length > 1 ? 7.6 : 8.5) * boost)}px ${fCss}`;
        for (const dln of deptLines) {
          ctx.fillText(dln, mm(lx), mm(y), sz(34));
          y += 4.2;
        }
        y = Math.max(y + 1.2, 20.5);
      } else {
        y = 19.5;
      }

      for (const sln of expandLines([f.subDepartment])) {
        ctx.fillStyle = '#4a4640';
        ctx.font = `400 ${pt(7.0 * boost)}px ${fCss}`;
        ctx.fillText(sln, mm(lx), mm(y), sz(34));
        y += 3.8;
      }
      for (const tln of expandLines([f.title])) {
        ctx.fillStyle = '#4a4640';
        ctx.font = `400 ${pt(7.2 * boost)}px ${fCss}`;
        ctx.fillText(tln, mm(lx), mm(y), sz(34));
        y += 4.2;
      }
      y += 0.6;
      if (f.name) {
        ctx.fillStyle = tc;
        ctx.font = `500 ${pt((f.namePt || 14.5) * boost)}px ${fCss}`;
        ctx.fillText(f.name, mm(lx), mm(y), sz(36));
        y += (f.namePt || 14.5) * 0.44 + 1.6;
      }
      if (f.furigana) {
        ctx.fillStyle = '#5a554e';
        ctx.font = `400 ${pt(6.8 * boost)}px ${fCss}`;
        ctx.fillText(f.furigana, mm(lx), mm(y), sz(36));
      }

      // Contact block (all lines split cleanly on \n, kept well above bottom semicircles)
      const contactLines = expandLines([f.zip, f.address, f.tel, f.mobile, f.fax, f.email]);
      const engLines = expandLines([f.englishAddress]);
      const lh = contactLines.length >= 6 ? 3.25 : Math.max(3.45, (f.metaPt || 6.6) * 0.52);
      const totalBlockH = contactLines.length * lh + (engLines.length > 0 ? 1.8 + engLines.length * 2.65 : 0);
      let cy = Math.min(46.5, Math.max(41.5, 75.5 - totalBlockH));

      ctx.fillStyle = '#33312e';
      ctx.font = `400 ${pt((f.metaPt || 6.6) * boost)}px ${fCss}`;
      for (const ln of contactLines) {
        ctx.fillText(ln, mm(lx), mm(cy), sz(41.5));
        cy += lh;
      }
      if (engLines.length > 0) {
        cy += 1.6;
        ctx.fillStyle = '#6c665d';
        ctx.font = `400 ${pt(5.5 * boost)}px ${gCss}`;
        for (const eln of engLines) {
          ctx.fillText(eln, mm(lx), mm(cy), sz(41.5));
          cy += 2.65;
        }
      }
    } else if (card.layout === 'advance_mainichi') {
      // ★ まいにちごはん（株式会社府中家具給食・縦型）
      // Top-left rice bowl emblem + まいにちごはん
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.42);
      ctx.beginPath(); ctx.arc(mm(13.2), mm(12.2), sz(4.5), 0, Math.PI); ctx.closePath(); ctx.stroke();
      // Warm yellow lid highlight
      ctx.fillStyle = '#f3cf1d';
      ctx.fillRect(mm(9.0), mm(11.1), sz(8.4), sz(0.9));
      ctx.beginPath(); ctx.moveTo(mm(11.0), mm(17.1)); ctx.lineTo(mm(15.4), mm(17.1)); ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = tc; ctx.font = `700 ${pt(9.5 * boost)}px ${gCss}`;
      ctx.fillText(f.department || 'まいにちごはん', mm(7.2), mm(19.2), sz(30));
      ctx.fillStyle = '#666'; ctx.font = `600 ${pt(5.0)}px ${gCss}`;
      ctx.fillText('MAINICHI GOHAN', mm(7.4), mm(23.5), sz(30));

      // Top-right 2-column vertical tagline（「おいしい」が / まいにちとどく）
      if (f.note) {
        ctx.textAlign = 'center';
        ctx.fillStyle = ac; ctx.font = `600 ${pt(6.6 * boost)}px ${fCss}`;
        const cols = f.note.split('\n').filter(Boolean);
        cols.forEach((colTxt, idx) => {
          drawVerticalText(ctx, colTxt, mm(47.2 - idx * 3.8), mm(7.5), pt(7.6));
        });
      }

      ctx.textAlign = 'left';
      let y = 31.5;
      for (const sln of expandLines([f.subDepartment])) {
        ctx.fillStyle = '#555'; ctx.font = `400 ${pt(6.8 * boost)}px ${gCss}`;
        ctx.fillText(sln, mm(7.2), mm(y), sz(36)); y += 4.0;
      }
      for (const tln of expandLines([f.title])) {
        ctx.fillStyle = '#444'; ctx.font = `500 ${pt(7.2 * boost)}px ${gCss}`;
        ctx.fillText(tln, mm(7.2), mm(y), sz(36)); y += 4.6;
      }
      if (f.name) {
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 14.5) * boost)}px ${gCss}`;
        ctx.fillText(f.name, mm(7.2), mm(y), sz(38)); y += 6.8;
      }
      if (f.furigana) {
        ctx.fillStyle = '#666'; ctx.font = `400 ${pt(6.8 * boost)}px ${gCss}`;
        ctx.fillText(f.furigana, mm(7.2), mm(y), sz(38));
      }

      let cy = 53.5;
      ctx.fillStyle = tc; ctx.font = `700 ${pt((f.companyPt || 8.0) * boost)}px ${gCss}`;
      ctx.fillText(f.company || '', mm(7.2), mm(cy), sz(40.5)); cy += 4.6;
      ctx.font = `400 ${pt((f.metaPt || 6.6) * boost)}px ${gCss}`;
      for (const ln of expandLines([f.zip, f.address, f.tel, f.fax, f.email, f.web])) {
        ctx.fillText(ln, mm(7.2), mm(cy), sz(40.5)); cy += 3.5;
      }

      // Bottom tagline
      ctx.textAlign = 'center'; ctx.fillStyle = tc;
      ctx.font = `700 ${pt(7.4)}px ${gCss}`;
      ctx.fillText(f.areaLabel || 'EVERYDAY GOOD GOHAN !', mm(cw / 2), mm(82.5), sz(44));
    } else if (card.layout === 'yuzu_shafuku') {
      // ★ 社会福祉法人ゆず（コミュニティホームゆずの家・横型）
      drawYuzuFruitIcon(ctx, mm(78.5), mm(17.5), sz(6.5));
      ctx.save();
      ctx.translate(mm(65.0), mm(15.5));
      ctx.rotate(-0.14);
      ctx.fillStyle = '#333';
      ctx.textAlign = 'center';
      ctx.font = `italic 600 ${pt(7.8)}px Georgia, serif`;
      ctx.fillText('Charge your', 0, 0);
      ctx.fillText('energy!', sz(2.0), pt(9.5));
      ctx.restore();

      const lx = 7.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      let y = 6.8;
      ctx.fillStyle = '#333';
      ctx.font = `500 ${pt(6.4 * boost)}px ${gCss}`;
      for (const tln of expandLines([f.title])) {
        ctx.fillText(tln, mm(lx), mm(y), sz(50)); y += 3.35;
      }
      y += 0.8;
      if (f.name) {
        ctx.fillStyle = tc;
        ctx.font = `700 ${pt((f.namePt || 15.5) * boost)}px ${gCss}`;
        ctx.fillText(f.name, mm(lx), mm(y), sz(50));
        y += 6.6;
      }
      if (f.furigana) {
        ctx.fillStyle = '#555';
        ctx.font = `400 ${pt(7.0 * boost)}px ${gCss}`;
        ctx.fillText(f.furigana, mm(lx), mm(y), sz(50));
        y += 4.6;
      }
      if (f.mobile) {
        drawPhoneIcon(ctx, mm(lx), mm(y + 0.5), sz(2.5), tc);
        ctx.fillStyle = tc;
        ctx.font = `600 ${pt(8.0 * boost)}px ${gCss}`;
        ctx.fillText(f.mobile.replace(/^携帯\s*/, ''), mm(lx + 3.3), mm(y), sz(44));
      }

      // Bottom 2-column block
      const by = 35.5;
      ctx.fillStyle = tc;
      ctx.font = `700 ${pt((f.companyPt || 8.0) * boost)}px ${gCss}`;
      ctx.fillText(f.company || '', mm(lx), mm(by), sz(37));
      if (f.department) ctx.fillText(f.department, mm(lx), mm(by + 3.9), sz(37));
      ctx.font = `400 ${pt(6.3 * boost)}px ${gCss}`;
      let sy = by + 8.3;
      for (const sln of expandLines([f.subDepartment])) {
        ctx.fillText(sln, mm(lx), mm(sy), sz(37)); sy += 3.2;
      }

      const rx = 47.0;
      ctx.font = `500 ${pt((f.metaPt || 7.0) * boost)}px ${gCss}`;
      if (f.zip) ctx.fillText(f.zip, mm(rx), mm(by), sz(38));
      if (f.address) ctx.fillText(f.address, mm(rx), mm(by + 3.7), sz(38));
      if (f.tel) {
        drawPhoneIcon(ctx, mm(rx), mm(by + 8.4), sz(2.3), tc);
        ctx.fillText(f.tel.replace(/^TEL\s*/i, ''), mm(rx + 3.2), mm(by + 8.1), sz(34));
      }
      if (f.fax) {
        drawFaxBadge(ctx, mm(rx), mm(by + 11.9), sz(5.6), sz(2.6), '#222222', '#ffffff', gCss);
        ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = tc;
        ctx.font = `500 ${pt((f.metaPt || 7.0) * boost)}px ${gCss}`;
        ctx.fillText(f.fax.replace(/^FAX\s*/i, ''), mm(rx + 6.6), mm(by + 11.9), sz(31));
      }
    } else if (card.layout === 'yuzu_ikka') {
      // ★ ゆず一家（居宅介護支援・横型・右背景『居』大透かし＋家屋根『居』アイコン）
      ctx.save();
      ctx.fillStyle = 'rgba(243, 207, 29, 0.34)';
      ctx.font = `700 ${pt(142)}px ${gCss}`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText('居', mm(cw + 1), mm(ch * 0.56));
      ctx.restore();

      const lx = 6.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      // Stylized house-roof '居' emblem top-left
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.45);
      ctx.beginPath();
      ctx.moveTo(mm(lx + 4.7), mm(4.8));
      ctx.lineTo(mm(lx + 9.4), mm(8.0));
      ctx.lineTo(mm(lx + 8.6), mm(8.0));
      ctx.lineTo(mm(lx + 8.6), mm(13.2));
      ctx.lineTo(mm(lx + 0.8), mm(13.2));
      ctx.lineTo(mm(lx + 0.8), mm(8.0));
      ctx.lineTo(mm(lx), mm(8.0));
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = tc; ctx.font = `700 ${pt(11.5)}px ${gCss}`; ctx.textAlign = 'center';
      ctx.fillText('居', mm(lx + 4.7), mm(7.4));
      ctx.restore();

      ctx.fillStyle = tc; ctx.font = `500 ${pt(6.0 * boost)}px ${gCss}`;
      ctx.fillText(f.company || '居宅介護支援事業所', mm(lx + 11.0), mm(5.3), sz(42));
      ctx.font = `700 ${pt(11.0 * boost)}px ${gCss}`;
      ctx.fillText(f.department || 'ゆず一家', mm(lx + 11.0), mm(8.5), sz(42));
      if (f.officeNumber) {
        ctx.font = `400 ${pt(5.6 * boost)}px ${gCss}`;
        ctx.fillText(`事業所番号：${f.officeNumber}`, mm(lx), mm(14.3), sz(44));
      }

      if (f.areaLabel) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#444'; ctx.font = `500 ${pt(6.0)}px ${gCss}`;
        ctx.fillText('相談エリア', mm(cw - 6.0), mm(5.3));
        ctx.fillStyle = tc; ctx.font = `700 ${pt(10.5)}px ${gCss}`;
        ctx.fillText(f.areaLabel, mm(cw - 6.0), mm(8.9), sz(30));
      }

      // Center furigana + big name + qualifications
      ctx.textAlign = 'center';
      if (f.furigana) {
        ctx.fillStyle = '#444'; ctx.font = `500 ${pt(7.0 * boost)}px ${gCss}`;
        ctx.fillText(f.furigana, mm(cw * 0.47), mm(19.2), sz(66));
      }
      if (f.name) {
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 18.0) * boost)}px ${gCss}`;
        ctx.fillText(f.name, mm(cw * 0.47), mm(22.8), sz(68));
      }
      if (f.title) {
        ctx.fillStyle = '#333'; ctx.font = `500 ${pt(7.2 * boost)}px ${gCss}`;
        ctx.fillText(f.title, mm(cw * 0.47), mm(32.2), sz(76));
      }

      // Bottom 2 columns
      ctx.textAlign = 'left'; ctx.fillStyle = tc;
      if (f.mobile) {
        drawPhoneIcon(ctx, mm(lx), mm(41.8), sz(2.5), tc);
        ctx.font = `700 ${pt(9.0 * boost)}px ${gCss}`;
        ctx.fillText(f.mobile.replace(/^携帯\s*/, ''), mm(lx + 3.3), mm(41.2), sz(36));
      }
      if (f.email) {
        drawMailIcon(ctx, mm(lx), mm(46.7), sz(2.6), tc);
        ctx.font = `500 ${pt(7.0 * boost)}px ${gCss}`;
        ctx.fillText(f.email, mm(lx + 3.4), mm(46.4), sz(38));
      }
      ctx.textAlign = 'right';
      ctx.font = `500 ${pt(6.4 * boost)}px ${gCss}`;
      if (f.zip) ctx.fillText(f.zip, mm(cw - 6.0), mm(40.2));
      if (f.address) ctx.fillText(f.address, mm(cw - 6.0), mm(43.5), sz(44));
      const tfParts = [];
      if (f.tel) tfParts.push(`TEL ${f.tel.replace(/^TEL\s*/i, '')}`);
      if (f.fax) tfParts.push(`FAX ${f.fax.replace(/^FAX\s*/i, '')}`);
      if (tfParts.length) ctx.fillText(tfParts.join('  '), mm(cw - 6.0), mm(46.8), sz(45));
    } else if (card.layout === 'yuzu_kk_tate') {
      // ★ 株式会社ゆず 法人本部（縦型中央揃え：上社名型／中央社名型どちらも完全対応）
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      let y = 11.5;
      if (f.department) {
        // 宍戸・村上・作田スタイル：上部に会社名＋法人本部
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.companyPt || 8.4) * boost)}px ${gCss}`;
        ctx.fillText(f.company || '株式会社ゆず', mm(cw / 2), mm(y), sz(46)); y += 4.3;
        ctx.font = `500 ${pt(7.2 * boost)}px ${gCss}`;
        ctx.fillText(f.department, mm(cw / 2), mm(y), sz(46)); y += 7.5;
      } else {
        y = 14.5;
      }
      if (f.title) {
        ctx.fillStyle = '#333'; ctx.font = `500 ${pt(6.8 * boost)}px ${gCss}`;
        for (const tln of expandLines([f.title])) {
          ctx.fillText(tln, mm(cw / 2), mm(y), sz(46)); y += 3.8;
        }
        y += 1.0;
      }
      if (f.name) { ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 15.5) * boost)}px ${gCss}`; ctx.fillText(f.name, mm(cw / 2), mm(y), sz(46)); y += 7.2; }
      if (f.furigana) { ctx.fillStyle = '#555'; ctx.font = `500 ${pt(6.6 * boost)}px ${gCss}`; ctx.fillText(f.furigana, mm(cw / 2), mm(y), sz(44)); y += 6.2; }
      ctx.fillStyle = tc;
      if (f.mobile) {
        ctx.font = `600 ${pt(8.0 * boost)}px ${gCss}`;
        const mTxt = f.mobile.replace(/^携帯\s*/, '');
        const mw = ctx.measureText(mTxt).width / pxMm;
        drawPhoneIcon(ctx, mm(cw / 2 - mw / 2 - 3.0), mm(y + 0.5), sz(2.3), tc);
        ctx.fillText(mTxt, mm(cw / 2 + 1.4), mm(y), sz(42)); y += 4.4;
      }
      if (f.email) {
        ctx.font = `500 ${pt(6.6 * boost)}px ${gCss}`;
        ctx.fillText(f.email, mm(cw / 2), mm(y), sz(46));
      }

      // Bottom HQ block
      let by = f.department ? 62.5 : 58.0;
      if (!f.department) {
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.companyPt || 8.6) * boost)}px ${gCss}`;
        ctx.fillText(f.company || '株式会社ゆず　法人本部', mm(cw / 2), mm(by), sz(46)); by += 5.4;
      }
      ctx.fillStyle = tc; ctx.font = `500 ${pt((f.metaPt || 6.8) * boost)}px ${gCss}`;
      if (f.zip) { ctx.fillText(f.zip, mm(cw / 2), mm(by)); by += 3.7; }
      for (const aln of expandLines([f.address])) {
        ctx.fillText(aln, mm(cw / 2), mm(by), sz(46)); by += 3.5;
      }
      by += 1.4;
      if (f.tel) {
        const tTxt = f.tel.replace(/^TEL\s*/i, '');
        const tw = ctx.measureText(tTxt).width / pxMm;
        drawPhoneIcon(ctx, mm(cw / 2 - tw / 2 - 2.8), mm(by + 0.4), sz(2.0), tc);
        ctx.fillText(tTxt, mm(cw / 2 + 1.2), mm(by)); by += 3.8;
      }
      if (f.fax) {
        const fxTxt = f.fax.replace(/^FAX\s*/i, '');
        const fw = ctx.measureText(fxTxt).width / pxMm;
        drawFaxBadge(ctx, mm(cw / 2 - fw / 2 - 6.2), mm(by + 0.1), sz(5.0), sz(2.3), '#222222', '#ffffff', gCss);
        ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = tc;
        ctx.fillText(fxTxt, mm(cw / 2 + 2.8), mm(by));
      }
    } else if (card.layout === 'will_nursing') {
      // ★ ウィル訪問看護ステーション いまから（縦型＋下部濃紺帯＋白抜きQRノッチ）
      ctx.fillStyle = '#1e2a4a';
      ctx.fillRect(0, mm(ch - 7.5), W, sz(7.5 + bleedMm));

      if (logoImg) {
        const r = Math.min(sz(40 * (f.logoScale || 1)) / logoImg.width, sz(13 * (f.logoScale || 1)) / logoImg.height);
        const lw = logoImg.width * r, lh = logoImg.height * r;
        ctx.drawImage(logoImg, mm(cw / 2) - lw / 2, mm(7.0), lw, lh);
      } else {
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillStyle = '#1e2a4a'; ctx.font = `700 ${pt(22)}px Georgia, serif`;
        ctx.fillText('WL', mm(cw / 2), mm(6.8));
        ctx.fillStyle = '#b89448'; ctx.font = `italic 500 ${pt(5.6)}px Georgia, serif`;
        ctx.fillText(f.note || 'with your life, whatever you like', mm(cw / 2), mm(15.8), sz(46));
      }

      const rx = cw - 5.5;
      ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      let y = 24.0;
      ctx.fillStyle = '#1e2a4a';
      ctx.font = `500 ${pt(7.0 * boost)}px ${gCss}`;
      ctx.fillText(f.company || '', mm(rx), mm(y), sz(44)); y += 3.5;
      ctx.font = `700 ${pt(7.2 * boost)}px ${gCss}`;
      ctx.fillText(f.department || '', mm(rx), mm(y), sz(45)); y += 6.0;
      if (f.title) { ctx.font = `500 ${pt(7.2 * boost)}px ${gCss}`; ctx.fillText(f.title, mm(rx), mm(y), sz(44)); y += 4.0; }
      if (f.name) { ctx.font = `700 ${pt((f.namePt || 14.5) * boost)}px ${gCss}`; ctx.fillText(f.name, mm(rx), mm(y), sz(44)); y += 6.4; }
      if (f.furigana) { ctx.fillStyle = '#6b7280'; ctx.font = `400 ${pt(6.6)}px ${gCss}`; ctx.fillText(f.furigana, mm(rx), mm(y), sz(44)); y += 5.4; }
      if (f.email) {
        const cleanMail = f.email.replace(/^E:\s*/i, '');
        ctx.fillStyle = '#1e2a4a'; ctx.font = `500 ${pt(6.4)}px ${gCss}`;
        ctx.fillText(cleanMail, mm(rx), mm(y), sz(41));
        const mw = ctx.measureText(cleanMail).width / pxMm;
        ctx.fillStyle = '#b89448'; ctx.font = `700 ${pt(6.4)}px ${gCss}`;
        ctx.fillText('E:', mm(rx - mw - 0.8), mm(y));
        y += 4.8;
      }
      ctx.fillStyle = '#1e2a4a'; ctx.font = `500 ${pt(6.3 * boost)}px ${gCss}`;
      ctx.fillText([f.zip, f.address].filter(Boolean).join(' '), mm(rx), mm(y), sz(45)); y += 3.5;
      ctx.fillText([f.tel, f.fax].filter(Boolean).join('  '), mm(rx), mm(y), sz(45));

      if (f.qrEnabled && f.qrUrl) {
        const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 13;
        const qx = rx - qs, qy = ch - 6.0 - qs;
        // White notch cutting cleanly into bottom navy band
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mm(qx - 1.2), mm(qy - 1.2), sz(qs + 2.4), sz(qs + 2.4));
        ctx.fillStyle = '#1e2a4a'; ctx.textAlign = 'center'; ctx.font = `700 ${pt(5.4)}px ${gCss}`;
        ctx.fillText('[HP]', mm(qx + qs / 2), mm(qy - 4.0));
        drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1e2a4a', bgColor: '#ffffff' });
      }
    } else if (card.layout === 'will_navy_yoko') {
      // ★ ウィル訪問看護ステーション みそのっこ（横型・濃紺全面オモテ面）
      const lx = 6.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      // Top WL mark + station name
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${pt(14.0)}px Georgia, serif`;
      ctx.fillText('WL', mm(lx), mm(4.2));
      ctx.font = `700 ${pt(8.2 * boost)}px ${gCss}`;
      ctx.fillText(f.department || 'ウィル訪問看護ステーション みそのっこ', mm(lx + 12.0), mm(5.6), sz(65));

      // Kanji name + title
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `600 ${pt(7.2 * boost)}px ${gCss}`;
      ctx.fillText(`${f.name || ''}　${f.title || ''}`.trim(), mm(lx), mm(13.0), sz(78));

      // Huge white Hiragana
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${pt((f.namePt || 17.0) * boost)}px ${gCss}`;
      ctx.fillText(f.furigana || '', mm(lx), mm(17.8), sz(56));

      // Huge white phone number
      const phoneTxt = (f.tel || '').replace(/^TEL[:：\s]*/i, '');
      drawPhoneIcon(ctx, mm(lx), mm(27.8), sz(4.4), '#ffffff');
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${pt(14.0 * boost)}px ${gCss}`;
      ctx.fillText(phoneTxt, mm(lx + 5.6), mm(26.8), sz(52));

      // Bottom-left care scope, address, email
      let by = 36.2;
      if (f.note) {
        ctx.fillStyle = '#e6c57a'; ctx.font = `600 ${pt(6.2 * boost)}px ${gCss}`;
        ctx.fillText(f.note, mm(lx), mm(by), sz(50)); by += 3.6;
      }
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = `400 ${pt(5.8 * boost)}px ${gCss}`;
      for (const aln of expandLines([[f.zip, f.address].filter(Boolean).join(' ')])) {
        ctx.fillText(aln, mm(lx), mm(by), sz(48)); by += 3.1;
      }
      if (f.email) {
        drawMailIcon(ctx, mm(lx), mm(by + 0.4), sz(2.3), '#ffffff');
        ctx.fillText(f.email.replace(/^E:\s*/i, ''), mm(lx + 3.1), mm(by + 0.2), sz(46));
      }

      // Right side 3 white circular badges + office number
      const badges = (f.subDepartment || '小児対応\n土日祝定期訪問対応\n24時間365日の訪問看護').split('\n').filter(Boolean);
      const bCoords = [[72.0, 22.5], [82.5, 29.0], [70.0, 35.8]];
      badges.slice(0, 3).forEach((bg, idx) => {
        const [bx, bcy] = bCoords[idx];
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = sz(0.35);
        ctx.beginPath(); ctx.arc(mm(bx), mm(bcy), sz(5.6), 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `600 ${pt(4.5)}px ${gCss}`;
        if (bg.length <= 5) {
          ctx.fillText(bg, mm(bx), mm(bcy), sz(10.0));
        } else {
          const mid = Math.ceil(bg.length / 2);
          ctx.fillText(bg.slice(0, mid), mm(bx), mm(bcy - 1.3), sz(10.0));
          ctx.fillText(bg.slice(mid), mm(bx), mm(bcy + 1.3), sz(10.0));
        }
      });
      if (f.officeNumber) {
        ctx.textAlign = 'right'; ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.font = `500 ${pt(5.6)}px ${gCss}`;
        ctx.fillText(`【事業所番号　${f.officeNumber}】`, mm(cw - 5.0), mm(47.2));
      }
    } else if (card.layout === 'manabi_front') {
      // ★ まなびのひろば（緑ハウスロゴ＋右揃えグリーンライン）
      const lx = 7.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      // Small green house roof icon
      ctx.save();
      ctx.strokeStyle = ac; ctx.lineWidth = sz(0.5);
      ctx.beginPath();
      ctx.moveTo(mm(lx + 4.5), mm(6.2));
      ctx.lineTo(mm(lx + 9.0), mm(9.4));
      ctx.lineTo(mm(lx + 8.0), mm(9.4));
      ctx.lineTo(mm(lx + 8.0), mm(14.0));
      ctx.lineTo(mm(lx + 1.0), mm(14.0));
      ctx.lineTo(mm(lx + 1.0), mm(9.4));
      ctx.lineTo(mm(lx), mm(9.4));
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(mm(lx + 4.5), mm(11.3), sz(1.1), 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      ctx.fillStyle = ac;
      ctx.font = `600 ${pt(6.3 * boost)}px ${gCss}`;
      ctx.fillText(f.department || '児童発達支援・放課後等デイサービス', mm(lx + 10.8), mm(6.6), sz(66));
      ctx.font = `700 ${pt((f.companyPt || 11.5) * boost)}px ${gCss}`;
      ctx.fillText(f.company || 'まなびのひろば', mm(lx + 10.8), mm(10.0), sz(66));

      // Right-center name + green underline extending right
      ctx.textAlign = 'right';
      ctx.fillStyle = tc;
      ctx.font = `700 ${pt((f.namePt || 15.0) * boost)}px ${gCss}`;
      ctx.fillText(`${f.title ? f.title + '　' : ''}${f.name || ''}`, mm(cw - 8.0), mm(21.0), sz(66));
      ctx.fillStyle = ac;
      ctx.fillRect(mm(26.0), mm(28.6), sz(cw - 26.0 - 7.5), sz(0.65));
      if (f.furigana) {
        ctx.fillStyle = '#555'; ctx.font = `500 ${pt(7.0)}px ${gCss}`;
        ctx.fillText(f.furigana, mm(cw - 8.0), mm(30.3));
      }

      // Bottom-left operating company & contact
      ctx.textAlign = 'left'; ctx.fillStyle = tc;
      let by = 36.2;
      const subLines = expandLines([f.subDepartment]);
      subLines.forEach((sln, i) => {
        ctx.font = `${i === subLines.length - 1 ? '700' : '500'} ${pt((i === subLines.length - 1 ? 7.4 : 5.8) * boost)}px ${gCss}`;
        ctx.fillText(sln, mm(lx), mm(by), sz(76));
        by += i === subLines.length - 1 ? 3.8 : 2.9;
      });
      ctx.font = `400 ${pt((f.metaPt || 6.6) * boost)}px ${gCss}`;
      ctx.fillText([f.zip, f.address].filter(Boolean).join(' '), mm(lx), mm(by), sz(76)); by += 3.5;
      ctx.fillText([f.tel, f.fax, f.email].filter(Boolean).join('　'), mm(lx), mm(by), sz(76));
    } else if (card.layout === 'ibara_hospital') {
      // ★ 井原市立井原市民病院（左端3色濃紺×青斜め帯＋病院ロゴ）
      ctx.save();
      ctx.fillStyle = '#163a66';
      ctx.fillRect(0, 0, mm(6.0), H);
      ctx.fillStyle = '#1a4b84';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(mm(14.5), 0); ctx.lineTo(mm(5.5), H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a88b5';
      ctx.beginPath();
      ctx.moveTo(mm(9.2), mm(ch * 0.44)); ctx.lineTo(mm(16.8), H); ctx.lineTo(mm(5.0), H); ctx.closePath(); ctx.fill();
      ctx.restore();

      const lx = 21.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      if (logoImg) {
        const r = Math.min(sz(11.5 * (f.logoScale || 1)) / logoImg.width, sz(9.5 * (f.logoScale || 1)) / logoImg.height);
        ctx.drawImage(logoImg, mm(lx), mm(6.8), logoImg.width * r, logoImg.height * r);
      }
      ctx.fillStyle = tc;
      ctx.font = `700 ${pt((f.companyPt || 10.5) * boost)}px ${fCss}`;
      ctx.fillText(f.company || '', mm(logoImg ? lx + 12.8 : lx), mm(8.4), sz(logoImg ? 52 : 64));
      if (f.title) { ctx.font = `500 ${pt(7.5 * boost)}px ${fCss}`; ctx.fillText(f.title, mm(lx), mm(16.6), sz(64)); }
      if (f.name) { ctx.font = `700 ${pt((f.namePt || 16.5) * boost)}px ${fCss}`; ctx.fillText(f.name, mm(lx), mm(21.8), sz(64)); }

      let cy = 34.5;
      ctx.font = `500 ${pt((f.metaPt || 6.8) * boost)}px ${gCss}`;
      for (const ln of [f.zip, f.address, [f.tel, f.fax].filter(Boolean).join('  '), f.email].filter(Boolean)) {
        ctx.fillText(ln, mm(33.5), mm(cy), sz(53)); cy += 3.75;
      }
    } else if (card.layout === 'yamaichi_goen') {
      // ★ 山一精肉店（左中央揃え：六角家紋＋金ライン＋山本真司 ／ 右：大きく筆文字『ご縁』）
      const cx = 31.5;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      // Hexagonal Yamaichi crest
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.45);
      const hr = sz(4.4), hcy = mm(9.2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i - Math.PI / 2;
        const px = mm(cx) + Math.cos(a) * hr, py = hcy + Math.sin(a) * hr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = tc; ctx.font = `700 ${pt(8.0)}px ${fCss}`; ctx.textBaseline = 'middle';
      ctx.fillText('山一', mm(cx), hcy);
      ctx.restore();

      ctx.textBaseline = 'top'; ctx.fillStyle = tc;
      ctx.font = `700 ${pt((f.companyPt || 11.0) * boost)}px ${fCss}`;
      ctx.fillText(f.company || '山一精肉店', mm(cx), mm(14.5), sz(52));
      if (f.department) {
        ctx.fillStyle = '#555'; ctx.font = `500 ${pt(5.6)}px ${gCss}`;
        ctx.fillText(f.department, mm(cx), mm(19.6), sz(52));
      }
      // Subtle gold divider
      ctx.fillStyle = '#b89448';
      ctx.fillRect(mm(cx - 14), mm(23.0), sz(28), sz(0.3));

      if (f.name) {
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 12.5) * boost)}px ${fCss}`;
        ctx.fillText(`${f.title ? f.title + ' ' : ''}${f.name}`, mm(cx), mm(25.0), sz(52));
      }
      let cy = 32.5;
      ctx.fillStyle = '#333'; ctx.font = `400 ${pt((f.metaPt || 6.4) * boost)}px ${fCss}`;
      for (const ln of [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.fax].filter(Boolean).join('  '), f.areaLabel ? `インスタグラム ${f.areaLabel}` : ''].filter(Boolean)) {
        ctx.fillText(ln, mm(cx), mm(cy), sz(54)); cy += 3.8;
      }
      // Large vertical brush calligraphy on right
      ctx.textAlign = 'center'; ctx.fillStyle = tc;
      ctx.font = `700 ${pt(29)}px ${fCss}`;
      drawVerticalText(ctx, f.note || 'ご縁', mm(75.5), mm(10.5), pt(34));
    } else if (card.layout === 'akebono_tate') {
      // ★ 株式会社曙殖産（縦型白オモテ：円形Aマーク＋中央氏名＋右下揃え連絡先）
      drawAkebonoMark(ctx, mm(cw / 2), mm(13.0), sz(5.2), tc);
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = tc; ctx.font = `700 ${pt((f.companyPt || 9.0) * boost)}px ${fCss}`;
      ctx.fillText(f.company || '株式会社曙殖産', mm(cw / 2), mm(20.5), sz(46));

      let y = 34.0;
      if (f.title) { ctx.fillStyle = '#444'; ctx.font = `500 ${pt(7.2 * boost)}px ${fCss}`; ctx.fillText(f.title, mm(cw / 2), mm(y), sz(44)); y += 4.8; }
      if (f.name) { ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 15.0) * boost)}px ${fCss}`; ctx.fillText(f.name, mm(cw / 2), mm(y), sz(46)); y += 7.2; }
      if (f.furigana) { ctx.fillStyle = '#666'; ctx.font = `400 ${pt(6.8 * boost)}px ${gCss}`; ctx.fillText(f.furigana, mm(cw / 2), mm(y), sz(44)); }

      // Bottom right-aligned contact block
      const lines = expandLines([f.zip, f.address, f.tel, f.mobile, f.email]);
      const lh = 3.6;
      let cy = ch - 7.5 - lines.length * lh;
      ctx.textAlign = 'right'; ctx.fillStyle = '#333';
      ctx.font = `400 ${pt((f.metaPt || 6.3) * boost)}px ${gCss}`;
      for (const ln of lines) {
        ctx.fillText(ln, mm(cw - 5.5), mm(cy), sz(44)); cy += lh;
      }
    } else if (card.layout === 'kakigoya_tate') {
      // ★ カキ小屋 内海町水産（縦型イエロー背景＋濃灰の営業時間帯）
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = tc;
      ctx.font = `700 ${pt((f.companyPt || 19.0) * boost)}px ${fCss}`;
      ctx.fillText(f.company || 'カキ小屋', mm(cw / 2), mm(11.0), sz(46));

      ctx.font = `600 ${pt(6.6 * boost)}px ${gCss}`;
      ctx.fillText(f.zip || '', mm(cw / 2), mm(24.0), sz(46));
      ctx.fillText(f.address || '', mm(cw / 2), mm(28.0), sz(46));

      // Full-width dark gray hours band
      ctx.fillStyle = '#6e6c66';
      ctx.fillRect(0, mm(36.0), W, sz(8.5));
      ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${pt(7.2 * boost)}px ${gCss}`;
      ctx.fillText(f.note || '営業時間 11:00〜17:00', mm(cw / 2), mm(40.25), sz(48));

      ctx.textBaseline = 'top'; ctx.fillStyle = tc;
      ctx.font = `700 ${pt(10.5 * boost)}px ${gCss}`;
      ctx.fillText(f.tel || '', mm(cw / 2), mm(49.5), sz(46));
      if (f.areaLabel) {
        ctx.font = `600 ${pt(8.0 * boost)}px ${gCss}`;
        ctx.fillText(f.areaLabel, mm(cw / 2), mm(56.5), sz(46));
      }

      ctx.font = `500 ${pt(6.3 * boost)}px ${gCss}`;
      if (f.fax) ctx.fillText(f.fax, mm(cw / 2), mm(68.0), sz(46));
      if (f.email) ctx.fillText(f.email, mm(cw / 2), mm(72.2), sz(48));
      if (f.department) {
        ctx.font = `700 ${pt(9.0 * boost)}px ${fCss}`;
        ctx.fillText(f.department, mm(cw / 2), mm(79.0), sz(46));
      }
    } else if (card.layout === 'tatsuya_koumuten') {
      // ★ 達也工務店（左端木組み斜めデザイン＋中央代表名＋右下LINE QR）
      ctx.save();
      ctx.fillStyle = '#e8e5df';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mm(14), 0); ctx.lineTo(mm(8), H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6c6860'; ctx.lineWidth = sz(0.45);
      ctx.beginPath(); ctx.moveTo(mm(14), 0); ctx.lineTo(mm(8), H); ctx.stroke();
      ctx.restore();

      const lx = 17.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = tc; ctx.font = `700 ${pt((f.companyPt || 12.0) * boost)}px ${fCss}`;
      ctx.fillText(f.company || '達也工務店', mm(lx), mm(7.5), sz(56));

      let y = 19.5;
      if (f.title) { ctx.fillStyle = '#444'; ctx.font = `500 ${pt(7.2 * boost)}px ${fCss}`; ctx.fillText(f.title, mm(lx), mm(y)); y += 4.2; }
      if (f.name) { ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 15.5) * boost)}px ${fCss}`; ctx.fillText(f.name, mm(lx), mm(y), sz(52)); y += 6.8; }
      if (f.furigana) { ctx.fillStyle = '#666'; ctx.font = `400 ${pt(6.8)}px ${gCss}`; ctx.fillText(f.furigana, mm(lx), mm(y)); }

      let cy = 38.2;
      ctx.fillStyle = '#333'; ctx.font = `500 ${pt((f.metaPt || 6.6) * boost)}px ${gCss}`;
      for (const ln of [[f.zip, f.address].filter(Boolean).join(' '), f.tel || f.mobile, f.officeNumber ? `登録番号：${f.officeNumber}` : ''].filter(Boolean)) {
        ctx.fillText(ln, mm(lx), mm(cy), sz(50)); cy += 3.7;
      }

      if (f.qrEnabled && f.qrUrl) {
        const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 14;
        const qx = cw - 5.5 - qs, qy = ch - 5.5 - qs;
        ctx.fillStyle = '#06c755'; ctx.textAlign = 'center'; ctx.font = `700 ${pt(5.8)}px ${gCss}`;
        ctx.fillText('LINE', mm(qx + qs / 2), mm(qy - 3.6));
        drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: '#ffffff' });
      }
    } else if (card.layout === 'ts3_brand') {
      // ★ TS×3（3連シュガーキューブ＋シアンロゴ）
      const col = ac || '#5bc0de';
      drawTs3Cubes(ctx, mm(21.0), mm(26.5), sz(6.2), col);
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = col;
      ctx.font = `700 ${pt(21.0)}px ${gCss}`;
      ctx.fillText('T S × 3', mm(38.0), mm(10.5), sz(48));
      ctx.font = `600 ${pt(6.6)}px ${gCss}`;
      ctx.fillText(f.company || 'THE SMALL SUGAR SIDE .CO', mm(38.5), mm(21.5), sz(48));
      ctx.fillRect(mm(38.5), mm(25.2), sz(44), sz(0.45));
      ctx.font = `600 ${pt(7.2)}px ${gCss}`;
      ctx.fillText(f.department || 'DTF Print & Brand Support', mm(38.5), mm(26.8), sz(48));

      // Staff name & contact bottom-right
      if (f.name) {
        ctx.fillStyle = tc; ctx.font = `700 ${pt((f.namePt || 11.5) * boost)}px ${gCss}`;
        ctx.fillText(`${f.title ? f.title + ' ' : ''}${f.name}`, mm(38.5), mm(34.5), sz(46));
      }
      ctx.fillStyle = '#444'; ctx.font = `400 ${pt((f.metaPt || 6.6) * boost)}px ${gCss}`;
      let cy = 41.0;
      for (const ln of [f.tel, f.mobile, f.email].filter(Boolean)) {
        ctx.fillText(ln, mm(38.5), mm(cy), sz(46)); cy += 3.5;
      }
    } else if (card.layout === 'nishikawa_minimal') {
      // ★ にしかわえみ様（縦型・極上和紙ミニマル）
      ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillStyle = '#8a857d';
      ctx.font = `400 ${pt(6.5)}px ${fCss}`;
      ctx.fillText(f.company || 'photo / movie / words', mm(cw - 6.5), mm(9.0), sz(42));

      const lx = 8.5;
      ctx.textAlign = 'left';
      ctx.fillStyle = tc;
      ctx.font = `500 ${pt((f.namePt || 14.5) * boost)}px ${fCss}`;
      ctx.fillText(f.name || '', mm(lx), mm(45.5), sz(40));
      if (f.furigana) {
        ctx.fillStyle = '#736d65'; ctx.font = `400 ${pt(6.4)}px ${gCss}`;
        ctx.fillText(f.furigana, mm(lx), mm(53.5), sz(40));
      }
      let cy = 65.0;
      ctx.fillStyle = '#4a4640'; ctx.font = `400 ${pt((f.metaPt || 6.6) * boost)}px ${fCss}`;
      for (const ln of [f.tel, f.mobile, f.areaLabel ? `SNS  ${f.areaLabel}` : '', f.email].filter(Boolean)) {
        ctx.fillText(ln, mm(lx), mm(cy), sz(41)); cy += 4.3;
      }
    } else {
      // ★ 汎用4レイアウト（business_left / washi_center / shop_qr / tate_modern）
      if (card.showAccentBar) {
        ctx.fillStyle = ac;
        if (isTate) ctx.fillRect(0, 0, W, sz(2.2 + bleedMm));
        else if (card.layout === 'washi_center') ctx.fillRect(mm(cw / 2 - 12), mm(5.5), sz(24), sz(0.6));
        else ctx.fillRect(0, 0, sz(2.4 + bleedMm), H);
      }

      const padX = airy ? (isTate ? 7.0 : 9.0) : (isTate ? 5.5 : 7.0);
      if (isTate) {
        let curY = airy ? 11.5 : 9.0;
        if (logoImg) {
          const r = Math.min(sz(24 * (f.logoScale || 1)) / logoImg.width, sz(15 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw / 2) - logoImg.width * r / 2, mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 3.8;
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        if (f.company) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.companyPt * boost)}px ${fCss}`; ctx.fillText(f.company, mm(cw / 2), mm(curY), sz(cw - padX * 2)); curY += f.companyPt * 0.42 + 2.8; }
        if (f.department) { ctx.fillStyle = '#4a4640'; ctx.font = `${bw} ${pt(Math.max(6.5, f.metaPt * boost))}px ${fCss}`; ctx.fillText(f.department, mm(cw / 2), mm(curY), sz(cw - padX * 2)); curY += 4.5; }
        if (card.showAccentBar) { ctx.fillStyle = ac; ctx.fillRect(mm(cw / 2 - 7), mm(curY + 1.5), sz(14), sz(0.4)); curY += 6.2; }
        if (f.title) { ctx.fillStyle = '#4a4640'; ctx.font = `${bw} ${pt(Math.max(6.5, (f.metaPt + 0.5) * boost))}px ${fCss}`; ctx.fillText(f.title, mm(cw / 2), mm(curY), sz(cw - padX * 2)); curY += 4.8; }
        if (f.name) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.namePt * boost)}px ${fCss}`; ctx.fillText(f.name, mm(cw / 2), mm(curY), sz(cw - padX * 2)); curY += f.namePt * 0.44 + 2.2; }
        if (f.furigana) { ctx.fillStyle = '#6c665d'; ctx.font = `500 ${pt(Math.max(6, (f.metaPt - 0.5) * boost))}px ${gCss}`; ctx.fillText(f.furigana, mm(cw / 2), mm(curY), sz(cw - padX * 2)); curY += 5.0; }
        const lines = expandLines([f.zip, f.address, f.tel, f.mobile, f.fax, f.email, f.web]);
        const lh = Math.max(3.5, f.metaPt * 0.52);
        const qh = f.qrEnabled && f.qrUrl ? (f.qrSizeMm || 15) + (f.qrShowIg ? 5 : 2) : 0;
        let cy = Math.max(curY + 3, ch - 6.0 - lines.length * lh - (qh > 0 ? qh + 3 : 0));
        ctx.textAlign = 'left'; ctx.fillStyle = tc; ctx.font = `${bw} ${pt(f.metaPt * boost)}px ${fCss}`;
        for (const ln of lines) { ctx.fillText(ln, mm(padX), mm(cy), sz(cw - padX * 2)); cy += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 15;
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm((cw - qs) / 2), y: mm(ch - 5 - qs - (f.qrShowIg ? qs * 0.22 : 0)), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else if (card.layout === 'washi_center') {
        ctx.textAlign = 'center'; ctx.textBaseline = 'top'; let curY = airy ? 8.5 : 7.0;
        if (logoImg) {
          const maxH = f.name ? 16 : 26;
          const r = Math.min(sz(34 * (f.logoScale || 1)) / logoImg.width, sz(maxH * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw / 2) - logoImg.width * r / 2, mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 2.8;
        }
        if (f.company) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.companyPt * boost)}px ${fCss}`; ctx.fillText(f.company, mm(cw / 2), mm(curY), sz(cw - 16)); curY += 5.0; }
        if (f.department || f.title) { ctx.fillStyle = '#55504a'; ctx.font = `${bw} ${pt(Math.max(6.5, f.metaPt * boost))}px ${fCss}`; ctx.fillText([f.department, f.title].filter(Boolean).join('　'), mm(cw / 2), mm(curY), sz(cw - 16)); curY += 4.8; }
        if (f.name) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.namePt * boost)}px ${fCss}`; ctx.fillText(f.name, mm(cw / 2), mm(curY), sz(cw - 16)); curY += f.namePt * 0.43 + 1.5; }
        if (f.furigana) { ctx.fillStyle = '#6c665d'; ctx.font = `500 ${pt(Math.max(6, (f.metaPt - 0.5) * boost))}px ${gCss}`; ctx.fillText(f.furigana, mm(cw / 2), mm(curY), sz(cw - 16)); curY += 4.0; }
        if (f.note) {
          ctx.fillStyle = tc; ctx.font = `500 ${pt(8.0 * boost)}px ${fCss}`;
          for (const nln of expandLines([f.note])) {
            ctx.fillText(nln, mm(cw / 2), mm(curY), sz(cw - 16)); curY += 4.4;
          }
        }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile, f.fax].filter(Boolean).join('　'), [f.email, f.web].filter(Boolean).join('　')].filter(Boolean);
        const lh = Math.max(3.5, f.metaPt * 0.5); let by = ch - 5.2 - lines.length * lh;
        ctx.fillStyle = tc; ctx.font = `${bw} ${pt(f.metaPt * boost)}px ${fCss}`;
        for (const ln of lines) { ctx.fillText(ln, mm(cw / 2), mm(by), sz(cw - (f.qrEnabled ? 30 : 14))); by += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 14;
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm(cw - 5.5 - qs), y: mm(ch - 5 - qs - (f.qrShowIg ? qs * 0.22 : 0)), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else if (card.layout === 'shop_qr') {
        const lw = 56; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; let curY = 7.5;
        if (logoImg) {
          const r = Math.min(sz(30 * (f.logoScale || 1)) / logoImg.width, sz(18 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(padX), mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 3.0;
        }
        if (f.company) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt((f.companyPt + 1) * boost)}px ${fCss}`; ctx.fillText(f.company, mm(padX), mm(curY), sz(lw)); curY += 6.2; }
        if (f.note || f.department) { ctx.fillStyle = ac; ctx.font = `${bw} ${pt(Math.max(6.5, f.metaPt * boost))}px ${fCss}`; ctx.fillText(f.note || f.department, mm(padX), mm(curY), sz(lw)); curY += 5.0; }
        if (f.name) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt((f.namePt - 1.5) * boost)}px ${fCss}`; ctx.fillText([f.title, f.name].filter(Boolean).join(' '), mm(padX), mm(curY), sz(lw)); }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile].filter(Boolean).join(' / '), f.email, f.web].filter(Boolean);
        const lh = Math.max(3.6, f.metaPt * 0.52); let by = ch - 5.5 - lines.length * lh;
        ctx.fillStyle = tc; ctx.font = `${bw} ${pt(f.metaPt * boost)}px ${fCss}`;
        for (const ln of lines) { ctx.fillText(ln, mm(padX), mm(by), sz(lw)); by += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = Math.max(15, f.qrSizeMm || 17);
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm(cw - 6 - qs), y: mm((ch - qs * (f.qrShowIg ? 1.22 : 1)) / 2), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else {
        ctx.textAlign = 'left'; ctx.textBaseline = 'top'; let curY = airy ? 7.5 : 6.2;
        if (logoImg) {
          const r = Math.min(sz(22 * (f.logoScale || 1)) / logoImg.width, sz(12 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw - 6.5) - logoImg.width * r, mm(6.0), logoImg.width * r, logoImg.height * r);
        }
        const topW = logoImg ? cw - padX - 30 : cw - padX * 2;
        if (f.company) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.companyPt * boost)}px ${fCss}`; ctx.fillText(f.company, mm(padX), mm(curY), sz(topW)); curY += f.companyPt * 0.44 + 1.6; }
        if (f.department) { ctx.fillStyle = '#55504a'; ctx.font = `${bw} ${pt(Math.max(6.5, f.metaPt * boost))}px ${fCss}`; ctx.fillText(f.department, mm(padX), mm(curY), sz(topW)); curY += 4.2; }
        curY = Math.max(curY + 2.4, 18.0);
        if (f.title) { ctx.fillStyle = '#55504a'; ctx.font = `${bw} ${pt(Math.max(6.5, (f.metaPt + 0.3) * boost))}px ${fCss}`; ctx.fillText(f.title, mm(padX), mm(curY), sz(cw - padX * 2 - 18)); curY += 4.0; }
        if (f.name) { ctx.fillStyle = tc; ctx.font = `${sw} ${pt(f.namePt * boost)}px ${fCss}`; ctx.fillText(f.name, mm(padX), mm(curY), sz(cw - padX * 2 - 18)); curY += f.namePt * 0.42 + 1.4; }
        if (f.furigana) { ctx.fillStyle = '#736c63'; ctx.font = `500 ${pt(Math.max(6, (f.metaPt - 0.5) * boost))}px ${gCss}`; ctx.fillText(f.furigana, mm(padX), mm(curY), sz(cw - padX * 2 - 18)); }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile, f.fax].filter(Boolean).join('　'), [f.email, f.web].filter(Boolean).join('　')].filter(Boolean);
        const lh = Math.max(3.5, f.metaPt * 0.51), qw = f.qrEnabled && f.qrUrl ? (f.qrSizeMm || 15) + 5 : 0;
        let by = ch - 5.2 - lines.length * lh;
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(mm(padX), mm(by - 2.0), sz(cw - padX * 2 - qw), sz(0.25));
        ctx.fillStyle = tc; ctx.font = `${bw} ${pt(f.metaPt * boost)}px ${fCss}`;
        for (const ln of lines) { ctx.fillText(ln, mm(padX), mm(by), sz(cw - padX * 2 - qw)); by += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 15;
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm(cw - 5.5 - qs), y: mm(ch - 4.8 - qs - (f.qrShowIg ? qs * 0.22 : 0)), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      }
    }

    if (card.showFrame) {
      ctx.save(); ctx.strokeStyle = ac; ctx.lineWidth = Math.max(1, sz(0.35));
      ctx.strokeRect(mm(3.5), mm(3.5), sz(cw - 7), sz(ch - 7)); ctx.restore();
    }
  } else {
    // =======================================================================
    // BACK SIDE RENDERERS (Structured & Easy-to-Edit!)
    // =======================================================================
    if (b.mode === 'advance_group' && Array.isArray(b.groups)) {
      const lx = 7.0;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      let y = 7.5;
      for (const grp of b.groups) {
        ctx.fillStyle = grp.color || '#222222';
        ctx.font = `700 ${pt(8.4 * boost)}px ${gCss}`;
        ctx.fillText(grp.name || '', mm(lx), mm(y), sz(cw - 14));
        y += 4.3;
        ctx.fillStyle = '#33312e';
        ctx.font = `400 ${pt(6.8 * boost)}px ${gCss}`;
        for (const it of (grp.items || [])) {
          if (!it.trim()) continue;
          const prefix = it.startsWith('・') || it.startsWith('（') ? '' : '・';
          ctx.fillText(prefix + it, mm(lx + 1.0), mm(y), sz(cw - 15));
          y += 3.35;
        }
        y += 2.6;
      }
      if (b.qrEnabled && b.qrUrl) {
        const opt = optimizeUrlForWashi(b.qrUrl), qs = b.qrSizeMm || 14;
        drawWashiQROnCanvas(ctx, {
          url: opt.optimized || b.qrUrl, ecLevel: b.qrEcLevel || 'M',
          x: mm(cw - 5.5 - qs), y: mm(ch - 5.5 - qs),
          widthPx: sz(qs), fgColor: b.qrColor || '#1f1e1c', bgColor: b.qrBgWhite ? '#ffffff' : 'transparent'
        });
      }
    } else if (b.mode === 'yuzu_directory' && Array.isArray(b.sections)) {
      const bandCol = b.bandColor || '#f5d428';
      if (!isTate) {
        ctx.fillStyle = bandCol;
        ctx.fillRect(0, 0, sz(9.0 + bleedMm), H);
        ctx.fillStyle = '#1f1e1c';
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = `700 ${pt(9.0)}px ${gCss}`;
        drawVerticalText(ctx, b.bandTitle || '事業所一覧', mm(4.5), mm(11.0), pt(17));

        const lx = 12.0;
        let y = 4.2;
        b.sections.forEach((sec, sIdx) => {
          if (sIdx > 0) {
            ctx.save(); ctx.setLineDash([sz(1.0), sz(1.0)]); ctx.strokeStyle = bandCol; ctx.lineWidth = sz(0.4);
            ctx.beginPath(); ctx.moveTo(mm(lx), mm(y - 1.5)); ctx.lineTo(mm(cw - 4.0), mm(y - 1.5)); ctx.stroke(); ctx.restore();
            y += 1.2;
          }
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          ctx.fillStyle = '#1f1e1c'; ctx.font = `700 ${pt(7.6)}px ${gCss}`;
          ctx.fillText(sec.title || '', mm(lx), mm(y), sz(32));
          const titleW = Math.min(28, ctx.measureText(sec.title || '').width / pxMm + 2.5);
          if (sec.tagline) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx + titleW), mm(y - 0.3), sz(Math.min(44, cw - lx - titleW - 4)), sz(3.4), sz(1.7));
            ctx.fill();
            ctx.fillStyle = '#1f1e1c'; ctx.font = `700 ${pt(5.4)}px ${gCss}`;
            ctx.fillText(sec.tagline, mm(lx + titleW + 1.8), mm(y + 0.4), sz(40));
          }

          const secStartY = y + 4.4;
          let iy = secStartY;
          for (const it of (sec.items || [])) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(iy), sz(8.5), sz(2.9), sz(0.7)); ctx.fill();
            ctx.fillStyle = '#1f1e1c'; ctx.textAlign = 'center'; ctx.font = `700 ${pt(5.2)}px ${gCss}`;
            ctx.fillText(it.tag || '', mm(lx + 4.25), mm(iy + 0.45), sz(8.0));
            ctx.textAlign = 'left'; ctx.font = `500 ${pt(6.0)}px ${gCss}`;
            ctx.fillText(it.text || '', mm(lx + 10.0), mm(iy + 0.25), sz(49));
            iy += 3.55;
          }

          if (sec.qrUrl) {
            const qs = sIdx === 0 ? 12.5 : 10.0;
            const qx = cw - 4.0 - qs;
            const qy = sIdx === 0 ? secStartY + 5.5 : secStartY - 1.5;
            if (sec.qrLabel) {
              ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.font = `500 ${pt(4.8)}px ${gCss}`;
              ctx.fillText(sec.qrLabel, mm(qx + qs / 2), mm(qy - 3.0), sz(16));
            }
            const opt = optimizeUrlForWashi(sec.qrUrl);
            drawWashiQROnCanvas(ctx, { url: opt.optimized || sec.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: 'transparent' });
          }
          y = Math.max(iy + 3.2, sIdx === 0 ? 35.5 : iy + 2.0);
        });
      } else {
        ctx.fillStyle = bandCol;
        ctx.fillRect(0, 0, W, sz(8.5 + bleedMm));
        ctx.fillStyle = '#1f1e1c';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `700 ${pt(10.0)}px ${gCss}`;
        ctx.fillText(b.bandTitle || '事 業 所 一 覧', mm(cw / 2), mm(4.4));

        const lx = 4.5;
        let y = 11.2;
        b.sections.forEach((sec, sIdx) => {
          if (sIdx > 0) {
            ctx.save(); ctx.setLineDash([sz(1.0), sz(1.0)]); ctx.strokeStyle = bandCol; ctx.lineWidth = sz(0.45);
            ctx.beginPath(); ctx.moveTo(mm(lx), mm(y - 1.8)); ctx.lineTo(mm(cw - lx), mm(y - 1.8)); ctx.stroke(); ctx.restore();
            y += 1.4;
          }
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          ctx.fillStyle = '#1f1e1c'; ctx.font = `700 ${pt(8.0)}px ${gCss}`;
          ctx.fillText(sec.title || '', mm(lx), mm(y), sz(46)); y += 3.8;
          if (sec.tagline) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(y), sz(46), sz(3.4), sz(1.7)); ctx.fill();
            ctx.fillStyle = '#1f1e1c'; ctx.textAlign = 'center'; ctx.font = `700 ${pt(5.5)}px ${gCss}`;
            ctx.fillText(sec.tagline, mm(cw / 2), mm(y + 0.55), sz(44));
            y += 4.6;
          }
          for (const it of (sec.items || [])) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(y), sz(8.5), sz(3.0), sz(0.7)); ctx.fill();
            ctx.fillStyle = '#1f1e1c'; ctx.textAlign = 'center'; ctx.font = `700 ${pt(5.2)}px ${gCss}`;
            ctx.fillText(it.tag || '', mm(lx + 4.25), mm(y + 0.5), sz(8.0));
            ctx.textAlign = 'left'; ctx.font = `500 ${pt(5.8)}px ${gCss}`;
            ctx.fillText(it.text || '', mm(lx + 9.8), mm(y + 0.3), sz(36.5));
            y += 3.8;
          }
          if (sec.qrUrl) {
            const qs = 11.5;
            const qx = cw - lx - qs;
            if (sec.qrLabel) {
              ctx.fillStyle = '#333'; ctx.textAlign = 'left'; ctx.font = `500 ${pt(5.4)}px ${gCss}`;
              ctx.fillText(sec.qrLabel, mm(lx), mm(y + 3.5), sz(32));
            }
            const opt = optimizeUrlForWashi(sec.qrUrl);
            drawWashiQROnCanvas(ctx, { url: opt.optimized || sec.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(y + 0.5), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: 'transparent' });
            y += qs + 4.5;
          } else {
            y += 3.5;
          }
        });
      }
    } else if (b.mode === 'manabi_classrooms' && Array.isArray(b.classrooms)) {
      const lx = 8.0, col = b.brandColor || '#5cb83b';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = col; ctx.font = `700 ${pt(10.0)}px ${gCss}`;
      ctx.fillText(b.brandTitle || 'まなびのひろば', mm(lx), mm(5.5));
      ctx.fillRect(mm(lx), mm(11.0), sz(cw - lx * 2), sz(0.45));

      let y = 13.8;
      for (const cr of b.classrooms) {
        ctx.fillStyle = '#333'; ctx.font = `700 ${pt(9.2)}px ${gCss}`;
        ctx.fillText(cr.name || '', mm(lx), mm(y), sz(20));
        let tx = lx + 20.0;
        for (const tg of (cr.tags || [])) {
          const tw = Math.min(24, tg.length * 2.2 + 3.5);
          ctx.fillStyle = col; drawRoundRect(ctx, mm(tx), mm(y + 0.2), sz(tw), sz(3.4), sz(1.5)); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `600 ${pt(5.3)}px ${gCss}`;
          ctx.fillText(tg, mm(tx + tw / 2), mm(y + 0.8), sz(tw - 1.5));
          tx += tw + 1.5;
        }
        ctx.textAlign = 'left'; ctx.fillStyle = '#444'; ctx.font = `400 ${pt(6.4)}px ${gCss}`;
        ctx.fillText(`${cr.zip || ''} ${cr.address || ''}`.trim(), mm(lx + 20.0), mm(y + 4.4), sz(56));
        ctx.fillText(`${cr.tel || ''}　${cr.fax || ''}`.trim(), mm(lx + 20.0), mm(y + 7.7), sz(56));
        y += 12.6;
      }
    } else if (b.mode === 'will_navy') {
      // ★ ウィル訪問看護ステーション 濃紺ウラ面（クリーンな白ベクター電話＆3丸バッジ）
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${pt(13.0)}px Georgia, serif`;
      ctx.fillText('WL', mm(cw / 2), mm(5.5));
      ctx.font = `700 ${pt(7.4)}px ${gCss}`;
      ctx.fillText(b.heading || 'ウィル訪問看護ステーション いまから', mm(cw / 2), mm(12.2), sz(cw - 6));
      ctx.font = `700 ${pt(14.5)}px ${gCss}`;
      ctx.fillText(b.hiraganaName || '', mm(cw / 2), mm(20.0), sz(cw - 6));

      const pTxt = b.bigPhone || '';
      ctx.font = `700 ${pt(12.5)}px ${gCss}`;
      const pw = ctx.measureText(pTxt).width / pxMm;
      drawPhoneIcon(ctx, mm(cw / 2 - pw / 2 - 4.0), mm(31.8), sz(3.4), '#e6c57a');
      ctx.fillStyle = '#e6c57a';
      ctx.fillText(pTxt, mm(cw / 2 + 1.8), mm(31.0), sz(cw - 10));

      const badges = b.badges || [];
      const bY = 50.0;
      badges.slice(0, 3).forEach((bg, idx) => {
        const bx = cw / 2 + (idx - 1) * 15.8;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = sz(0.35);
        ctx.beginPath(); ctx.arc(mm(bx), mm(bY), sz(6.9), 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = `600 ${pt(5.0)}px ${gCss}`; ctx.textBaseline = 'middle';
        if (bg.length <= 5) {
          ctx.fillText(bg, mm(bx), mm(bY), sz(12.4));
        } else {
          const mid = Math.ceil(bg.length / 2);
          ctx.fillText(bg.slice(0, mid), mm(bx), mm(bY - 1.4), sz(12.4));
          ctx.fillText(bg.slice(mid), mm(bx), mm(bY + 1.4), sz(12.4));
        }
      });
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#ffffff'; ctx.font = `500 ${pt(6.4)}px ${gCss}`;
      ctx.fillText(b.careScope || '', mm(cw / 2), mm(63.0), sz(cw - 6));
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = `400 ${pt(6.0)}px ${gCss}`;
      ctx.fillText(b.officeNumber || '', mm(cw / 2), mm(76.0), sz(cw - 6));
    } else if (b.mode === 'akebono_dark') {
      // ★ 曙殖産 チャコール英語ウラ面（円形白Aマーク＋中央CEO＋右下英語連絡先）
      drawAkebonoMark(ctx, mm(cw / 2), mm(13.0), sz(5.2), '#ffffff');
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = '#ffffff';
      ctx.font = `600 ${pt(7.6)}px ${gCss}`;
      ctx.fillText(b.heading || 'Akebono Shokusan Co., Ltd.', mm(cw / 2), mm(20.5), sz(46));

      const bodyLines = expandLines([b.body]);
      let y = 35.0;
      if (bodyLines[0]) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `500 ${pt(7.5)}px ${gCss}`; ctx.fillText(bodyLines[0], mm(cw / 2), mm(y), sz(44)); y += 5.0; }
      if (bodyLines[1]) { ctx.fillStyle = '#ffffff'; ctx.font = `600 ${pt(11.5)}px ${gCss}`; ctx.fillText(bodyLines[1], mm(cw / 2), mm(y), sz(46)); y += 7.0; }

      const contact = bodyLines.slice(2);
      const lh = 3.5;
      let cy = ch - 7.5 - contact.length * lh;
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `400 ${pt(5.8)}px ${gCss}`;
      for (const ln of contact) {
        ctx.fillText(ln, mm(cw - 5.5), mm(cy), sz(44)); cy += lh;
      }
    } else {
      // ★ 汎用自由記述ウラ面（おはぎ商店イラスト・達也工務店資格経歴・QR付き）
      const backLogoImg = b.logoDataUrl ? await loadImage(b.logoDataUrl) : null;
      const padX = isTate ? 6.0 : 8.0;
      const fg = isDarkBack ? '#ffffff' : tc;
      ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      let curY = isTate ? 12.0 : 7.5;
      let textStartX = padX;
      if (backLogoImg && !isTate) {
        const r = Math.min(sz(26) / backLogoImg.width, sz(38) / backLogoImg.height);
        const lw = backLogoImg.width * r, lh = backLogoImg.height * r;
        ctx.drawImage(backLogoImg, mm(6.0), mm((ch - lh / pxMm) / 2), lw, lh);
        textStartX = 35.0;
      }
      if (b.heading) {
        ctx.fillStyle = isDarkBack ? '#ffffff' : ac;
        ctx.font = `${sw} ${pt((b.headingPt || 9.0) * boost)}px ${fCss}`;
        ctx.fillText(b.heading, mm(textStartX), mm(curY), sz(cw - textStartX - 6));
        curY += (b.headingPt || 9.0) * 0.48 + 1.8;
        ctx.fillRect(mm(textStartX), mm(curY), sz(16), sz(0.45)); curY += 3.8;
      }
      const maxW = !isTate && b.qrEnabled && b.qrUrl ? cw - textStartX - 6 - (b.qrSizeMm || 18) - 4 : cw - textStartX - 6;
      const lh = Math.max(3.4, (b.bodyPt || 7.2) * 0.54);
      ctx.fillStyle = fg; ctx.font = `${bw} ${pt((b.bodyPt || 7.2) * boost)}px ${fCss}`;
      for (const ln of (b.body || '').split('\n')) {
        if (ln.trim()) ctx.fillText(ln, mm(textStartX), mm(curY), sz(maxW));
        curY += lh;
      }
      if (b.footer) {
        ctx.fillStyle = isDarkBack ? 'rgba(255,255,255,0.75)' : '#5c564e';
        ctx.font = `${bw} ${pt(Math.max(6.0, ((b.bodyPt || 7.2) - 0.6) * boost))}px ${fCss}`;
        ctx.fillText(b.footer, mm(textStartX), mm(ch - 7.0), sz(maxW));
      }
      if (b.qrEnabled && b.qrUrl) {
        const opt = optimizeUrlForWashi(b.qrUrl), qs = b.qrSizeMm || 18;
        const qx = isTate ? (cw - qs) / 2 : cw - 6.5 - qs;
        const qy = isTate ? ch - 7 - qs - (b.qrShowIg ? qs * 0.22 : 0) : (ch - qs * (b.qrShowIg ? 1.22 : 1)) / 2;
        drawWashiQROnCanvas(ctx, {
          url: opt.optimized || b.qrUrl, ecLevel: b.qrEcLevel || 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs),
          fgColor: b.qrColor || fg, bgColor: b.qrBgWhite ? '#ffffff' : 'transparent',
          showIgLabel: b.qrShowIg, igHandle: b.qrIgHandle || opt.instagramHandle
        });
      }
    }
  }

  // Preview-only overlays
  if (showSafeGuides) {
    ctx.save(); ctx.setLineDash([sz(1.2), sz(1.2)]); ctx.strokeStyle = 'rgba(46,125,98,0.5)';
    ctx.lineWidth = Math.max(1, sz(0.25)); ctx.strokeRect(mm(4), mm(4), sz(cw - 8), sz(ch - 8)); ctx.restore();
  }
  if (showProofWatermark) {
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.32);
    ctx.fillStyle = 'rgba(180,60,40,0.14)'; ctx.font = `700 ${Math.round(W * 0.085)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('校正用サンプル / SAMPLE', 0, 0); ctx.restore();
  }
  return { widthPx: W, heightPx: H, bleedMm };
}

export function removeWhiteBackground(dataUrl, threshold = 238) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      const id = ctx.getImageData(0, 0, c.width, c.height); const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum >= threshold) d[i + 3] = 0;
        else if (lum >= threshold - 25) d[i + 3] = Math.round(d[i + 3] * (threshold - lum) / 25);
      }
      ctx.putImageData(id, 0, 0); resolve(c.toDataURL('image/png'));
    };
    img.onerror = reject; img.src = dataUrl;
  });
}
