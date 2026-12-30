/**
 * Brand-Accurate Business Card Canvas Renderer (v3.2 — Print Typography & Balance Overhaul)
 * - ZERO horizontal text squishing: every text call uses proportional font-size fitting (drawFitText)
 *   so Japanese & Latin glyphs ALWAYS preserve exact 1:1 aspect ratio.
 * - Real Japanese DTP proportions calibrated to 55x91mm & 91x55mm physical cards (11.5–14pt names,
 *   5.6–6.4pt contact blocks, generous margins and clean hierarchy).
 * - Awaits document.fonts.ready for 350DPI PDF exports so web fonts never fall back to OS defaults.
 */

import { drawWashiQROnCanvas, evaluateWashiReadability, generateQR, optimizeUrlForWashi } from './qr-engine.js';
import { INITIAL_PRESETS } from './presets.js';

export const FONT_FAMILIES = {
  mincho: {
    id: 'mincho',
    label: '明朝体（和紙定番・上品）',
    css: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif'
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
    const effMeta = (f.metaPt || 6.5) * mult;
    if (effMeta < 5.5) {
      warnings.push({ level: 'danger', field: 'metaPt', message: `連絡先文字が ${effMeta.toFixed(1)}pt です。手すき紙では5.5pt未満だと潰れやすいため6.0pt以上を推奨します。` });
    } else if (effMeta < 6.0) {
      warnings.push({ level: 'warn', field: 'metaPt', message: `連絡先文字が ${effMeta.toFixed(1)}pt です。凹凸の強い和紙では6.2〜6.8pt前後がより安心です。` });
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
  ctx.fillStyle = '#f8f5ee';
  ctx.fillRect(0, 0, w, h);
  let seed = 4219;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 140; i++) {
    const x = rand() * w, y = rand() * h;
    const len = (0.014 + rand() * 0.04) * Math.max(w, h);
    const a = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(186,173,148,0.18)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(0.5, w * 0.001);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws text with 1:1 undistorted glyph aspect ratio!
 * If measured width exceeds maxWPx, scales font size down proportionally (never squishes X!).
 * Returns the actual rendered width in pixels and effective font size in px.
 */
function drawFitText(ctx, text, x, y, maxWPx, { weight = '400', style = '', sizePx, fontCss, color, align = 'left', baseline = 'top', minSizePx = 0 } = {}) {
  const str = String(text ?? '');
  if (!str) return { width: 0, sizePx };
  const prefix = style ? `${style} ` : '';
  let effSize = sizePx;
  ctx.font = `${prefix}${weight} ${effSize}px ${fontCss}`;
  let w = ctx.measureText(str).width;
  if (maxWPx > 0 && w > maxWPx) {
    const ratio = maxWPx / w;
    effSize = Math.max(minSizePx || sizePx * 0.55, sizePx * ratio);
    ctx.font = `${prefix}${weight} ${effSize}px ${fontCss}`;
    w = ctx.measureText(str).width;
  }
  if (color) ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
  return { width: w, sizePx: effSize };
}

/**
 * Draws Japanese text with clean manual letter-spacing (tracking) and zero horizontal distortion.
 */
function drawTrackedText(ctx, text, x, y, maxWPx, { weight = '500', sizePx, fontCss, color, align = 'left', baseline = 'top', trackingPx = 0 } = {}) {
  const chars = [...String(text ?? '')];
  if (chars.length === 0) return { width: 0, sizePx };
  let effSize = sizePx;
  let tr = trackingPx;

  const measure = (szPx, tPx) => {
    ctx.font = `${weight} ${szPx}px ${fontCss}`;
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      total += ctx.measureText(chars[i]).width + (i < chars.length - 1 ? tPx : 0);
    }
    return total;
  };

  let totalW = measure(effSize, tr);
  if (maxWPx > 0 && totalW > maxWPx) {
    // First tighten tracking if needed, then scale font proportionally
    tr = Math.min(tr, 0);
    totalW = measure(effSize, tr);
    if (totalW > maxWPx) {
      const ratio = maxWPx / totalW;
      effSize = Math.max(sizePx * 0.58, sizePx * ratio);
      totalW = measure(effSize, 0);
    }
  }

  ctx.font = `${weight} ${effSize}px ${fontCss}`;
  if (color) ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = baseline;
  let curX = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], curX, y);
    curX += ctx.measureText(chars[i]).width + (i < chars.length - 1 ? tr : 0);
  }
  return { width: totalW, sizePx: effSize };
}

function drawVerticalText(ctx, text, x, y, stepPx) {
  const chars = [...(text || '')];
  chars.forEach((ch, idx) => {
    const cy = y + idx * stepPx;
    if ('ー−―「」『』（）()'.includes(ch)) {
      ctx.save();
      ctx.translate(x, cy + stepPx * 0.48);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, -stepPx * 0.48);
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
  ctx.fillStyle = color;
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
  ctx.lineWidth = Math.max(0.9, s * 0.11);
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
  ctx.font = `700 ${h * 0.68}px ${fontCss}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FAX', x + w / 2, y + h / 2 + h * 0.04);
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
  ctx.lineWidth = r * 0.11;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.65);
  ctx.lineTo(cx - r * 0.54, cy + r * 0.52);
  ctx.moveTo(cx, cy - r * 0.65);
  ctx.lineTo(cx + r * 0.54, cy + r * 0.52);
  ctx.moveTo(cx - r * 0.33, cy + r * 0.12);
  ctx.lineTo(cx + r * 0.33, cy + r * 0.12);
  ctx.stroke();
  ctx.restore();
}

function drawTs3Cubes(ctx, cx, cy, s, color = '#5bc0de') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.0, s * 0.085);
  ctx.lineJoin = 'round';
  const drawCube = (ox, oy) => {
    const dx = s * 0.866, dy = s * 0.5;
    ctx.fillStyle = '#eef9fc';
    ctx.beginPath();
    ctx.moveTo(ox, oy - s); ctx.lineTo(ox + dx, oy - dy); ctx.lineTo(ox, oy); ctx.lineTo(ox - dx, oy - dy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ox - dx, oy - dy); ctx.lineTo(ox, oy); ctx.lineTo(ox, oy + s); ctx.lineTo(ox - dx, oy + dy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e0f4fa';
    ctx.beginPath();
    ctx.moveTo(ox + dx, oy - dy); ctx.lineTo(ox, oy); ctx.lineTo(ox, oy + s); ctx.lineTo(ox + dx, oy + dy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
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

  // Ensure web fonts are loaded when rendering print-quality exports (dpi >= 250)
  if (dpi >= 250 && typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch {}
  }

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
  const boost = bold ? 1.06 : 1.0;
  const bw = bold ? '500' : '400';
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
  // FRONT SIDE RENDERERS (Zero horizontal squishing, true print proportions)
  // =========================================================================
  if (side === 'front') {
    if (card.layout === 'advance_tate') {
      // ★ アドバンスグループ公式（縦型・実物PDF基準の精緻な余白と文字バランス）
      const baseY = H;
      ctx.save();
      ctx.fillStyle = '#0097b2';
      ctx.beginPath(); ctx.arc(mm(8.0), baseY, sz(7.4 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#c88a22';
      ctx.beginPath(); ctx.arc(mm(25.0), baseY, sz(9.8 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#dc384a';
      ctx.beginPath(); ctx.arc(mm(44.2), baseY, sz(12.2 + bleedMm), Math.PI, 0); ctx.fill();
      ctx.restore();

      // Top-right vertical company name or 3-dot ADVANCE GROUP logo
      ctx.save();
      if (f.useDotLogo) {
        const dx = 41.8, dy = 7.8;
        ctx.fillStyle = '#0097b2'; ctx.beginPath(); ctx.arc(mm(dx - 3.1), mm(dy), sz(1.05), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c88a22'; ctx.beginPath(); ctx.arc(mm(dx), mm(dy), sz(1.05), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#dc384a'; ctx.beginPath(); ctx.arc(mm(dx + 3.1), mm(dy), sz(1.05), 0, Math.PI * 2); ctx.fill();
        drawFitText(ctx, 'ADVANCE', mm(dx), mm(dy + 2.0), sz(17), { weight: '700', sizePx: pt(4.8), fontCss: gCss, color: '#33312e', align: 'center' });
        drawFitText(ctx, 'GROUP', mm(dx), mm(dy + 4.1), sz(17), { weight: '700', sizePx: pt(4.8), fontCss: gCss, color: '#33312e', align: 'center' });
        drawFitText(ctx, 'あどばんすぐるーぷ', mm(dx), mm(dy + 6.5), sz(17), { weight: '400', sizePx: pt(3.7), fontCss: gCss, color: '#555', align: 'center' });
      } else {
        const cols = (f.company || '有限会社アドバンス').split('\n').filter(Boolean);
        const vPt = Math.min(7.4, (f.companyPt || 7.2)) * boost;
        ctx.fillStyle = '#33312e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `400 ${pt(vPt)}px ${fCss}`;
        cols.forEach((colTxt, idx) => {
          drawVerticalText(ctx, colTxt, mm(48.2 - idx * 3.8), mm(7.0), pt(vPt * 1.18));
        });
      }
      ctx.restore();

      const lx = 6.4;
      const topMaxW = f.useDotLogo ? 26.5 : (f.company || '').includes('\n') ? 31.5 : 35.5;
      let y = 11.5;

      const deptLines = expandLines([f.department]);
      if (deptLines.length > 0) {
        const dPt = (deptLines.length > 1 ? 6.6 : 7.5) * boost;
        for (const dln of deptLines) {
          drawFitText(ctx, dln, mm(lx), mm(y), sz(topMaxW), { weight: '500', sizePx: pt(dPt), fontCss: fCss, color: tc });
          y += deptLines.length > 1 ? 3.5 : 4.2;
        }
        y = Math.max(y + 1.8, 20.5);
      } else {
        y = 20.5;
      }

      for (const sln of expandLines([f.subDepartment])) {
        drawFitText(ctx, sln, mm(lx), mm(y), sz(topMaxW), { weight: '400', sizePx: pt(6.2 * boost), fontCss: fCss, color: '#4a4640' });
        y += 3.3;
      }
      for (const tln of expandLines([f.title])) {
        drawFitText(ctx, tln, mm(lx), mm(y), sz(topMaxW), { weight: '400', sizePx: pt(6.4 * boost), fontCss: fCss, color: '#4a4640' });
        y += 3.8;
      }
      y += 0.8;
      if (f.name) {
        // Refined Japanese card scale (~12.2pt default, responds cleanly to user slider around 14.5)
        const nPt = Math.min(13.8, ((f.namePt || 14.5) * 0.84)) * boost;
        drawTrackedText(ctx, f.name, mm(lx), mm(y), sz(37.5), { weight: '600', sizePx: pt(nPt), fontCss: fCss, color: tc, trackingPx: pt(0.5) });
        y += nPt * 0.44 + 1.8;
      }
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(lx), mm(y), sz(37.5), { weight: '400', sizePx: pt(6.1 * boost), fontCss: gCss, color: '#635e57' });
      }

      // Contact block — crisp 5.8–6.0pt with comfortable clearance above semicircles (peak y=78.8mm)
      const contactLines = expandLines([f.zip, f.address, f.tel, f.mobile, f.fax, f.email]);
      const engLines = expandLines([f.englishAddress]);
      const cPt = Math.min(6.3, ((f.metaPt || 6.6) * 0.89)) * boost;
      const lh = contactLines.length >= 6 ? 3.0 : 3.25;
      const totalH = contactLines.length * lh + (engLines.length > 0 ? 1.8 + engLines.length * 2.35 : 0);
      let cy = Math.min(47.0, Math.max(42.0, 74.5 - totalH));

      for (const ln of contactLines) {
        drawFitText(ctx, ln, mm(lx), mm(cy), sz(42.5), { weight: '400', sizePx: pt(cPt), fontCss: fCss, color: '#33312e' });
        cy += lh;
      }
      if (engLines.length > 0) {
        cy += 1.6;
        for (const eln of engLines) {
          drawFitText(ctx, eln, mm(lx), mm(cy), sz(42.5), { weight: '400', sizePx: pt(4.8 * boost), fontCss: gCss, color: '#736d65' });
          cy += 2.35;
        }
      }
    } else if (card.layout === 'advance_mainichi') {
      // ★ まいにちごはん（株式会社府中家具給食・縦型）
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.38);
      ctx.beginPath(); ctx.arc(mm(12.5), mm(11.8), sz(4.0), 0, Math.PI); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = '#f3cf1d';
      ctx.fillRect(mm(8.8), mm(10.8), sz(7.4), sz(0.85));
      ctx.beginPath(); ctx.moveTo(mm(10.5), mm(16.2)); ctx.lineTo(mm(14.5), mm(16.2)); ctx.stroke();
      ctx.restore();

      drawFitText(ctx, f.department || 'まいにちごはん', mm(6.8), mm(18.4), sz(29), { weight: '700', sizePx: pt(8.4 * boost), fontCss: gCss, color: tc });
      drawTrackedText(ctx, 'MAINICHI GOHAN', mm(7.0), mm(22.5), sz(29), { weight: '600', sizePx: pt(4.5), fontCss: gCss, color: '#6b665e', trackingPx: pt(0.5) });

      if (f.note) {
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillStyle = ac; ctx.font = `500 ${pt(5.9 * boost)}px ${fCss}`;
        const cols = f.note.split('\n').filter(Boolean);
        cols.forEach((colTxt, idx) => {
          drawVerticalText(ctx, colTxt, mm(47.6 - idx * 3.5), mm(7.2), pt(6.9));
        });
        ctx.restore();
      }

      let y = 31.0;
      for (const sln of expandLines([f.subDepartment])) {
        drawFitText(ctx, sln, mm(6.8), mm(y), sz(35), { weight: '400', sizePx: pt(6.0 * boost), fontCss: gCss, color: '#555' }); y += 3.5;
      }
      for (const tln of expandLines([f.title])) {
        drawFitText(ctx, tln, mm(6.8), mm(y), sz(35), { weight: '500', sizePx: pt(6.4 * boost), fontCss: gCss, color: '#444' }); y += 4.0;
      }
      if (f.name) {
        const nPt = Math.min(13.5, (f.namePt || 14.5) * 0.85) * boost;
        drawTrackedText(ctx, f.name, mm(6.8), mm(y), sz(39), { weight: '700', sizePx: pt(nPt), fontCss: gCss, color: tc, trackingPx: pt(0.4) });
        y += nPt * 0.46 + 1.6;
      }
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(6.8), mm(y), sz(39), { weight: '400', sizePx: pt(6.0 * boost), fontCss: gCss, color: '#666' });
      }

      let cy = 53.5;
      drawFitText(ctx, f.company || '', mm(6.8), mm(cy), sz(41.5), { weight: '700', sizePx: pt(7.2 * boost), fontCss: gCss, color: tc }); cy += 4.2;
      const cPt = Math.min(6.0, (f.metaPt || 6.6) * 0.88) * boost;
      for (const ln of expandLines([f.zip, f.address, f.tel, f.fax, f.email, f.web])) {
        drawFitText(ctx, ln, mm(6.8), mm(cy), sz(41.5), { weight: '400', sizePx: pt(cPt), fontCss: gCss, color: '#333' }); cy += 3.2;
      }

      drawTrackedText(ctx, f.areaLabel || 'EVERYDAY GOOD GOHAN !', mm(cw / 2), mm(83.2), sz(45), { weight: '700', sizePx: pt(6.5), fontCss: gCss, color: tc, align: 'center', trackingPx: pt(0.4) });
    } else if (card.layout === 'yuzu_shafuku') {
      // ★ 社会福祉法人ゆず（コミュニティホームゆずの家・横型）
      drawYuzuFruitIcon(ctx, mm(79.0), mm(16.8), sz(5.8));
      ctx.save();
      ctx.translate(mm(66.5), mm(14.8));
      ctx.rotate(-0.14);
      ctx.fillStyle = '#333';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = `italic 600 ${pt(6.8)}px Georgia, serif`;
      ctx.fillText('Charge your', 0, 0);
      ctx.fillText('energy!', sz(1.8), pt(8.2));
      ctx.restore();

      const lx = 7.0;
      let y = 6.5;
      for (const tln of expandLines([f.title])) {
        drawFitText(ctx, tln, mm(lx), mm(y), sz(51), { weight: '500', sizePx: pt(5.8 * boost), fontCss: gCss, color: '#333' });
        y += 3.05;
      }
      y += 1.0;
      if (f.name) {
        const nPt = Math.min(14.2, (f.namePt || 15.5) * 0.88) * boost;
        drawTrackedText(ctx, f.name, mm(lx), mm(y), sz(50), { weight: '700', sizePx: pt(nPt), fontCss: gCss, color: tc, trackingPx: pt(0.5) });
        y += nPt * 0.44 + 1.4;
      }
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(lx), mm(y), sz(50), { weight: '400', sizePx: pt(6.4 * boost), fontCss: gCss, color: '#555' });
        y += 4.2;
      }
      if (f.mobile) {
        drawPhoneIcon(ctx, mm(lx), mm(y + 0.4), sz(2.2), tc);
        drawFitText(ctx, f.mobile.replace(/^携帯\s*/, ''), mm(lx + 3.0), mm(y), sz(44), { weight: '600', sizePx: pt(7.2 * boost), fontCss: gCss, color: tc });
      }

      // Bottom 2-column block
      const by = 35.5;
      drawFitText(ctx, f.company || '', mm(lx), mm(by), sz(38), { weight: '700', sizePx: pt(7.2 * boost), fontCss: gCss, color: tc });
      if (f.department) drawFitText(ctx, f.department, mm(lx), mm(by + 3.6), sz(38), { weight: '700', sizePx: pt(7.2 * boost), fontCss: gCss, color: tc });
      let sy = by + 7.8;
      for (const sln of expandLines([f.subDepartment])) {
        drawFitText(ctx, sln, mm(lx), mm(sy), sz(38), { weight: '400', sizePx: pt(5.6 * boost), fontCss: gCss, color: '#444' });
        sy += 2.95;
      }

      const rx = 47.8;
      const cPt = Math.min(6.4, (f.metaPt || 7.0) * 0.88) * boost;
      if (f.zip) drawFitText(ctx, f.zip, mm(rx), mm(by), sz(37.5), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc });
      if (f.address) drawFitText(ctx, f.address, mm(rx), mm(by + 3.5), sz(37.5), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc });
      if (f.tel) {
        drawPhoneIcon(ctx, mm(rx), mm(by + 8.0), sz(2.1), tc);
        drawFitText(ctx, f.tel.replace(/^TEL\s*/i, ''), mm(rx + 2.9), mm(by + 7.7), sz(34), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc });
      }
      if (f.fax) {
        drawFaxBadge(ctx, mm(rx), mm(by + 11.4), sz(5.2), sz(2.4), '#222222', '#ffffff', gCss);
        drawFitText(ctx, f.fax.replace(/^FAX\s*/i, ''), mm(rx + 6.1), mm(by + 11.3), sz(31), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc });
      }
    } else if (card.layout === 'yuzu_ikka') {
      // ★ ゆず一家（居宅介護支援・横型・家屋根『居』＋淡黄大透かし）
      ctx.save();
      ctx.fillStyle = 'rgba(243, 207, 29, 0.30)';
      ctx.font = `700 ${pt(136)}px ${gCss}`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText('居', mm(cw + 0.5), mm(ch * 0.56));
      ctx.restore();

      const lx = 6.2;
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.4);
      ctx.beginPath();
      ctx.moveTo(mm(lx + 4.4), mm(4.8));
      ctx.lineTo(mm(lx + 8.8), mm(7.8));
      ctx.lineTo(mm(lx + 8.0), mm(7.8));
      ctx.lineTo(mm(lx + 8.0), mm(12.6));
      ctx.lineTo(mm(lx + 0.8), mm(12.6));
      ctx.lineTo(mm(lx + 0.8), mm(7.8));
      ctx.lineTo(mm(lx), mm(7.8));
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = tc; ctx.font = `700 ${pt(10.5)}px ${gCss}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText('居', mm(lx + 4.4), mm(7.3));
      ctx.restore();

      drawFitText(ctx, f.company || '居宅介護支援事業所', mm(lx + 10.4), mm(5.2), sz(40), { weight: '500', sizePx: pt(5.5 * boost), fontCss: gCss, color: tc });
      drawFitText(ctx, f.department || 'ゆず一家', mm(lx + 10.4), mm(8.1), sz(40), { weight: '700', sizePx: pt(9.8 * boost), fontCss: gCss, color: tc });
      if (f.officeNumber) {
        drawFitText(ctx, `事業所番号：${f.officeNumber}`, mm(lx), mm(13.8), sz(44), { weight: '400', sizePx: pt(5.1 * boost), fontCss: gCss, color: '#444' });
      }

      if (f.areaLabel) {
        drawFitText(ctx, '相談エリア', mm(cw - 6.0), mm(5.2), sz(26), { weight: '500', sizePx: pt(5.4), fontCss: gCss, color: '#555', align: 'right' });
        drawFitText(ctx, f.areaLabel, mm(cw - 6.0), mm(8.4), sz(30), { weight: '700', sizePx: pt(9.2), fontCss: gCss, color: tc, align: 'right' });
      }

      // Center name block (NEVER squishes!)
      const midX = cw * 0.48;
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(midX), mm(19.0), sz(74), { weight: '500', sizePx: pt(6.2 * boost), fontCss: gCss, color: '#555', align: 'center' });
      }
      if (f.name) {
        const nPt = Math.min(16.0, (f.namePt || 18.0) * 0.86) * boost;
        drawTrackedText(ctx, f.name, mm(midX), mm(22.4), sz(72), { weight: '700', sizePx: pt(nPt), fontCss: gCss, color: tc, align: 'center', trackingPx: pt(0.6) });
      }
      if (f.title) {
        drawFitText(ctx, f.title, mm(midX), mm(31.5), sz(78), { weight: '500', sizePx: pt(6.4 * boost), fontCss: gCss, color: '#333', align: 'center', minSizePx: pt(4.8) });
      }

      // Bottom 2 columns
      if (f.mobile) {
        drawPhoneIcon(ctx, mm(lx), mm(41.8), sz(2.2), tc);
        drawFitText(ctx, f.mobile.replace(/^携帯\s*/, ''), mm(lx + 3.0), mm(41.2), sz(34), { weight: '700', sizePx: pt(8.0 * boost), fontCss: gCss, color: tc });
      }
      if (f.email) {
        drawMailIcon(ctx, mm(lx), mm(46.6), sz(2.3), tc);
        drawFitText(ctx, f.email, mm(lx + 3.1), mm(46.3), sz(36), { weight: '500', sizePx: pt(6.2 * boost), fontCss: gCss, color: tc });
      }
      const rx = cw - 6.0;
      if (f.zip) drawFitText(ctx, f.zip, mm(rx), mm(40.2), sz(44), { weight: '500', sizePx: pt(5.8 * boost), fontCss: gCss, color: tc, align: 'right' });
      if (f.address) drawFitText(ctx, f.address, mm(rx), mm(43.3), sz(45), { weight: '500', sizePx: pt(5.8 * boost), fontCss: gCss, color: tc, align: 'right' });
      const tfParts = [];
      if (f.tel) tfParts.push(`TEL ${f.tel.replace(/^TEL\s*/i, '')}`);
      if (f.fax) tfParts.push(`FAX ${f.fax.replace(/^FAX\s*/i, '')}`);
      if (tfParts.length) drawFitText(ctx, tfParts.join('  '), mm(rx), mm(46.4), sz(46), { weight: '500', sizePx: pt(5.7 * boost), fontCss: gCss, color: tc, align: 'right' });
    } else if (card.layout === 'yuzu_kk_tate') {
      // ★ 株式会社ゆず 法人本部（縦型中央揃え）
      let y = 11.0;
      if (f.department) {
        drawFitText(ctx, f.company || '株式会社ゆず', mm(cw / 2), mm(y), sz(45), { weight: '700', sizePx: pt(7.6 * boost), fontCss: gCss, color: tc, align: 'center' });
        y += 4.0;
        drawFitText(ctx, f.department, mm(cw / 2), mm(y), sz(45), { weight: '500', sizePx: pt(6.4 * boost), fontCss: gCss, color: '#444', align: 'center' });
        y += 7.5;
      } else {
        y = 14.5;
      }
      for (const tln of expandLines([f.title])) {
        drawFitText(ctx, tln, mm(cw / 2), mm(y), sz(46), { weight: '500', sizePx: pt(6.0 * boost), fontCss: gCss, color: '#333', align: 'center', minSizePx: pt(4.6) });
        y += 3.5;
      }
      y += 1.0;
      if (f.name) {
        const nPt = Math.min(14.0, (f.namePt || 15.5) * 0.86) * boost;
        drawTrackedText(ctx, f.name, mm(cw / 2), mm(y), sz(46), { weight: '700', sizePx: pt(nPt), fontCss: gCss, color: tc, align: 'center', trackingPx: pt(0.5) });
        y += nPt * 0.46 + 1.8;
      }
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(cw / 2), mm(y), sz(44), { weight: '500', sizePx: pt(5.9 * boost), fontCss: gCss, color: '#555', align: 'center' });
        y += 5.8;
      }
      if (f.mobile) {
        const mTxt = f.mobile.replace(/^携帯\s*/, '');
        ctx.font = `600 ${pt(7.2 * boost)}px ${gCss}`;
        const mw = ctx.measureText(mTxt).width / pxMm;
        drawPhoneIcon(ctx, mm(cw / 2 - mw / 2 - 2.6), mm(y + 0.4), sz(2.1), tc);
        drawFitText(ctx, mTxt, mm(cw / 2 + 1.2), mm(y), sz(42), { weight: '600', sizePx: pt(7.2 * boost), fontCss: gCss, color: tc, align: 'center' });
        y += 4.2;
      }
      if (f.email) {
        drawFitText(ctx, f.email, mm(cw / 2), mm(y), sz(46), { weight: '500', sizePx: pt(5.9 * boost), fontCss: gCss, color: tc, align: 'center' });
      }

      let by = f.department ? 62.5 : 58.0;
      if (!f.department) {
        drawFitText(ctx, f.company || '株式会社ゆず　法人本部', mm(cw / 2), mm(by), sz(46), { weight: '700', sizePx: pt(7.8 * boost), fontCss: gCss, color: tc, align: 'center' });
        by += 5.2;
      }
      const cPt = Math.min(6.0, (f.metaPt || 6.8) * 0.88) * boost;
      if (f.zip) { drawFitText(ctx, f.zip, mm(cw / 2), mm(by), sz(46), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc, align: 'center' }); by += 3.4; }
      for (const aln of expandLines([f.address])) {
        drawFitText(ctx, aln, mm(cw / 2), mm(by), sz(46), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc, align: 'center' }); by += 3.3;
      }
      by += 1.4;
      if (f.tel) {
        const tTxt = f.tel.replace(/^TEL\s*/i, '');
        ctx.font = `500 ${pt(cPt)}px ${gCss}`;
        const tw = ctx.measureText(tTxt).width / pxMm;
        drawPhoneIcon(ctx, mm(cw / 2 - tw / 2 - 2.4), mm(by + 0.35), sz(1.85), tc);
        drawFitText(ctx, tTxt, mm(cw / 2 + 1.1), mm(by), sz(42), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc, align: 'center' });
        by += 3.5;
      }
      if (f.fax) {
        const fxTxt = f.fax.replace(/^FAX\s*/i, '');
        ctx.font = `500 ${pt(cPt)}px ${gCss}`;
        const fw = ctx.measureText(fxTxt).width / pxMm;
        drawFaxBadge(ctx, mm(cw / 2 - fw / 2 - 5.6), mm(by + 0.05), sz(4.6), sz(2.15), '#222222', '#ffffff', gCss);
        drawFitText(ctx, fxTxt, mm(cw / 2 + 2.5), mm(by), sz(40), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc, align: 'center' });
      }
    } else if (card.layout === 'will_nursing') {
      // ★ ウィル訪問看護ステーション いまから（縦型＋下部濃紺帯＋白抜きQRノッチ）
      ctx.fillStyle = '#1e2a4a';
      ctx.fillRect(0, mm(ch - 6.8), W, sz(6.8 + bleedMm));

      if (logoImg) {
        const r = Math.min(sz(38 * (f.logoScale || 1)) / logoImg.width, sz(12.5 * (f.logoScale || 1)) / logoImg.height);
        const lw = logoImg.width * r, lh = logoImg.height * r;
        ctx.drawImage(logoImg, mm(cw / 2) - lw / 2, mm(6.8), lw, lh);
      } else {
        drawFitText(ctx, 'WL', mm(cw / 2), mm(6.5), sz(40), { weight: '700', sizePx: pt(20), fontCss: 'Georgia, serif', color: '#1e2a4a', align: 'center' });
        drawFitText(ctx, f.note || 'with your life, whatever you like', mm(cw / 2), mm(15.2), sz(45), { weight: '500', style: 'italic', sizePx: pt(5.3), fontCss: 'Georgia, serif', color: '#b89448', align: 'center' });
      }

      const rx = cw - 5.2;
      let y = 23.8;
      drawFitText(ctx, f.company || '', mm(rx), mm(y), sz(44), { weight: '500', sizePx: pt(6.3 * boost), fontCss: gCss, color: '#1e2a4a', align: 'right' }); y += 3.3;
      drawFitText(ctx, f.department || '', mm(rx), mm(y), sz(45), { weight: '700', sizePx: pt(6.6 * boost), fontCss: gCss, color: '#1e2a4a', align: 'right' }); y += 5.8;
      if (f.title) { drawFitText(ctx, f.title, mm(rx), mm(y), sz(44), { weight: '500', sizePx: pt(6.4 * boost), fontCss: gCss, color: '#1e2a4a', align: 'right' }); y += 3.8; }
      if (f.name) {
        const nPt = Math.min(13.2, (f.namePt || 14.5) * 0.88) * boost;
        drawTrackedText(ctx, f.name, mm(rx), mm(y), sz(44), { weight: '700', sizePx: pt(nPt), fontCss: gCss, color: '#1e2a4a', align: 'right', trackingPx: pt(0.4) });
        y += nPt * 0.46 + 1.4;
      }
      if (f.furigana) { drawFitText(ctx, f.furigana, mm(rx), mm(y), sz(44), { weight: '400', sizePx: pt(6.0), fontCss: gCss, color: '#6b7280', align: 'right' }); y += 5.2; }
      if (f.email) {
        const cleanMail = f.email.replace(/^E:\s*/i, '');
        const res = drawFitText(ctx, cleanMail, mm(rx), mm(y), sz(40), { weight: '500', sizePx: pt(5.8), fontCss: gCss, color: '#1e2a4a', align: 'right' });
        drawFitText(ctx, 'E:', mm(rx) - res.width - sz(0.7), mm(y), sz(6), { weight: '700', sizePx: res.sizePx, fontCss: gCss, color: '#b89448', align: 'right' });
        y += 4.4;
      }
      drawFitText(ctx, [f.zip, f.address].filter(Boolean).join(' '), mm(rx), mm(y), sz(45), { weight: '500', sizePx: pt(5.7 * boost), fontCss: gCss, color: '#1e2a4a', align: 'right' }); y += 3.3;
      drawFitText(ctx, [f.tel, f.fax].filter(Boolean).join('  '), mm(rx), mm(y), sz(45), { weight: '500', sizePx: pt(5.7 * boost), fontCss: gCss, color: '#1e2a4a', align: 'right' });

      if (f.qrEnabled && f.qrUrl) {
        const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 12.5;
        const qx = rx - qs, qy = ch - 5.2 - qs;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(mm(qx - 1.1), mm(qy - 1.1), sz(qs + 2.2), sz(qs + 2.2));
        drawFitText(ctx, '[HP]', mm(qx + qs / 2), mm(qy - 3.6), sz(qs), { weight: '700', sizePx: pt(4.8), fontCss: gCss, color: '#1e2a4a', align: 'center' });
        drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1e2a4a', bgColor: '#ffffff' });
      }
    } else if (card.layout === 'will_navy_yoko') {
      // ★ ウィル訪問看護ステーション みそのっこ（横型・濃紺全面オモテ面）
      const lx = 6.0;
      drawFitText(ctx, 'WL', mm(lx), mm(4.2), sz(12), { weight: '700', sizePx: pt(12.0), fontCss: 'Georgia, serif', color: '#ffffff' });
      drawFitText(ctx, f.department || 'ウィル訪問看護ステーション みそのっこ', mm(lx + 10.5), mm(5.6), sz(68), { weight: '700', sizePx: pt(7.4 * boost), fontCss: gCss, color: '#ffffff' });

      drawFitText(ctx, `${f.name || ''}　${f.title || ''}`.trim(), mm(lx), mm(12.6), sz(56), { weight: '500', sizePx: pt(6.5 * boost), fontCss: gCss, color: 'rgba(255,255,255,0.92)' });
      drawTrackedText(ctx, f.furigana || '', mm(lx), mm(17.5), sz(52), { weight: '700', sizePx: pt(14.5 * boost), fontCss: gCss, color: '#ffffff', trackingPx: pt(0.5) });

      const phoneTxt = (f.tel || '').replace(/^TEL[:：\s]*/i, '');
      drawPhoneIcon(ctx, mm(lx), mm(27.2), sz(3.8), '#ffffff');
      drawFitText(ctx, phoneTxt, mm(lx + 4.9), mm(26.5), sz(48), { weight: '700', sizePx: pt(12.2 * boost), fontCss: gCss, color: '#ffffff' });

      let by = 35.8;
      if (f.note) {
        drawFitText(ctx, f.note, mm(lx), mm(by), sz(50), { weight: '600', sizePx: pt(5.6 * boost), fontCss: gCss, color: '#e6c57a' });
        by += 3.4;
      }
      for (const aln of expandLines([[f.zip, f.address].filter(Boolean).join(' ')])) {
        drawFitText(ctx, aln, mm(lx), mm(by), sz(50), { weight: '400', sizePx: pt(5.3 * boost), fontCss: gCss, color: 'rgba(255,255,255,0.92)' });
        by += 3.0;
      }
      if (f.email) {
        drawMailIcon(ctx, mm(lx), mm(by + 0.4), sz(2.1), '#ffffff');
        drawFitText(ctx, f.email.replace(/^E:\s*/i, ''), mm(lx + 2.9), mm(by + 0.2), sz(46), { weight: '400', sizePx: pt(5.4 * boost), fontCss: gCss, color: '#ffffff' });
      }

      // 3 crisp non-overlapping circular badges on right
      const badges = (f.subDepartment || '小児対応\n土日祝定期訪問対応\n24時間365日の訪問看護').split('\n').filter(Boolean);
      const bCoords = [[66.5, 20.0], [80.8, 25.8], [66.5, 34.5]];
      badges.slice(0, 3).forEach((bg, idx) => {
        const [bx, bcy] = bCoords[idx];
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = sz(0.32);
        ctx.beginPath(); ctx.arc(mm(bx), mm(bcy), sz(5.5), 0, Math.PI * 2); ctx.stroke();
        if (bg.length <= 5) {
          drawFitText(ctx, bg, mm(bx), mm(bcy), sz(9.6), { weight: '600', sizePx: pt(4.6), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
        } else {
          const mid = Math.ceil(bg.length / 2);
          drawFitText(ctx, bg.slice(0, mid), mm(bx), mm(bcy - 1.3), sz(9.4), { weight: '600', sizePx: pt(4.2), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
          drawFitText(ctx, bg.slice(mid), mm(bx), mm(bcy + 1.3), sz(9.4), { weight: '600', sizePx: pt(4.2), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
        }
      });
      if (f.officeNumber) {
        drawFitText(ctx, `【事業所番号　${f.officeNumber}】`, mm(cw - 5.0), mm(47.4), sz(34), { weight: '500', sizePx: pt(5.2), fontCss: gCss, color: 'rgba(255,255,255,0.88)', align: 'right' });
      }
    } else if (card.layout === 'manabi_front') {
      // ★ まなびのひろば（緑ハウスロゴ＋右揃えグリーンライン）
      const lx = 7.2;
      ctx.save();
      ctx.strokeStyle = ac; ctx.lineWidth = sz(0.45);
      ctx.beginPath();
      ctx.moveTo(mm(lx + 4.2), mm(6.2));
      ctx.lineTo(mm(lx + 8.4), mm(9.2));
      ctx.lineTo(mm(lx + 7.5), mm(9.2));
      ctx.lineTo(mm(lx + 7.5), mm(13.5));
      ctx.lineTo(mm(lx + 0.9), mm(13.5));
      ctx.lineTo(mm(lx + 0.9), mm(9.2));
      ctx.lineTo(mm(lx), mm(9.2));
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(mm(lx + 4.2), mm(11.1), sz(1.0), 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      drawFitText(ctx, f.department || '児童発達支援・放課後等デイサービス', mm(lx + 10.2), mm(6.4), sz(66), { weight: '600', sizePx: pt(5.7 * boost), fontCss: gCss, color: ac });
      drawFitText(ctx, f.company || 'まなびのひろば', mm(lx + 10.2), mm(9.6), sz(66), { weight: '700', sizePx: pt(10.5 * boost), fontCss: gCss, color: ac });

      drawTrackedText(ctx, `${f.title ? f.title + '　' : ''}${f.name || ''}`, mm(cw - 8.0), mm(20.6), sz(66), { weight: '700', sizePx: pt(13.2 * boost), fontCss: gCss, color: tc, align: 'right', trackingPx: pt(0.4) });
      ctx.fillStyle = ac;
      ctx.fillRect(mm(26.0), mm(27.8), sz(cw - 26.0 - 7.5), sz(0.6));
      if (f.furigana) {
        drawFitText(ctx, f.furigana, mm(cw - 8.0), mm(29.5), sz(56), { weight: '500', sizePx: pt(6.3), fontCss: gCss, color: '#555', align: 'right' });
      }

      let by = 36.2;
      const subLines = expandLines([f.subDepartment]);
      subLines.forEach((sln, i) => {
        const isLast = i === subLines.length - 1;
        drawFitText(ctx, sln, mm(lx), mm(by), sz(76), { weight: isLast ? '700' : '500', sizePx: pt((isLast ? 6.8 : 5.3) * boost), fontCss: gCss, color: tc });
        by += isLast ? 3.5 : 2.7;
      });
      const cPt = Math.min(6.0, (f.metaPt || 6.6) * 0.9) * boost;
      drawFitText(ctx, [f.zip, f.address].filter(Boolean).join(' '), mm(lx), mm(by), sz(76), { weight: '400', sizePx: pt(cPt), fontCss: gCss, color: '#333' }); by += 3.2;
      drawFitText(ctx, [f.tel, f.fax, f.email].filter(Boolean).join('　'), mm(lx), mm(by), sz(76), { weight: '400', sizePx: pt(cPt), fontCss: gCss, color: '#333' });
    } else if (card.layout === 'ibara_hospital') {
      // ★ 井原市立井原市民病院（3色斜め帯＋実物ロゴ）
      ctx.save();
      ctx.fillStyle = '#163a66'; ctx.fillRect(0, 0, mm(5.8), H);
      ctx.fillStyle = '#1a4b84';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mm(14.0), 0); ctx.lineTo(mm(5.2), H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a88b5';
      ctx.beginPath(); ctx.moveTo(mm(9.0), mm(ch * 0.44)); ctx.lineTo(mm(16.2), H); ctx.lineTo(mm(4.8), H); ctx.closePath(); ctx.fill();
      ctx.restore();

      const lx = 21.5;
      if (logoImg) {
        const r = Math.min(sz(10.5 * (f.logoScale || 1)) / logoImg.width, sz(9.0 * (f.logoScale || 1)) / logoImg.height);
        ctx.drawImage(logoImg, mm(lx), mm(6.8), logoImg.width * r, logoImg.height * r);
      }
      drawFitText(ctx, f.company || '', mm(logoImg ? lx + 12.0 : lx), mm(8.4), sz(logoImg ? 52 : 64), { weight: '700', sizePx: pt(9.8 * boost), fontCss: fCss, color: tc });
      if (f.title) drawFitText(ctx, f.title, mm(lx), mm(16.8), sz(64), { weight: '500', sizePx: pt(6.8 * boost), fontCss: fCss, color: '#333' });
      if (f.name) drawTrackedText(ctx, f.name, mm(lx), mm(21.6), sz(64), { weight: '700', sizePx: pt(14.5 * boost), fontCss: fCss, color: tc, trackingPx: pt(0.8) });

      let cy = 35.0;
      const cPt = Math.min(6.2, (f.metaPt || 6.8) * 0.9) * boost;
      for (const ln of [f.zip, f.address, [f.tel, f.fax].filter(Boolean).join('  '), f.email].filter(Boolean)) {
        drawFitText(ctx, ln, mm(34.0), mm(cy), sz(52), { weight: '500', sizePx: pt(cPt), fontCss: gCss, color: tc }); cy += 3.5;
      }
    } else if (card.layout === 'yamaichi_goen') {
      // ★ 山一精肉店（六角家紋＋金ライン＋筆文字『ご縁』）
      const cx = 31.5;
      ctx.save();
      ctx.strokeStyle = tc; ctx.lineWidth = sz(0.4);
      const hr = sz(4.1), hcy = mm(9.0);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i - Math.PI / 2;
        const px = mm(cx) + Math.cos(a) * hr, py = hcy + Math.sin(a) * hr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
      drawFitText(ctx, '山一', mm(cx), hcy, sz(7), { weight: '700', sizePx: pt(7.2), fontCss: fCss, color: tc, align: 'center', baseline: 'middle' });
      ctx.restore();

      drawFitText(ctx, f.company || '山一精肉店', mm(cx), mm(14.2), sz(52), { weight: '700', sizePx: pt(10.0 * boost), fontCss: fCss, color: tc, align: 'center' });
      if (f.department) drawTrackedText(ctx, f.department, mm(cx), mm(19.0), sz(52), { weight: '500', sizePx: pt(5.0), fontCss: gCss, color: '#555', align: 'center', trackingPx: pt(0.5) });
      ctx.fillStyle = '#b89448';
      ctx.fillRect(mm(cx - 13), mm(22.2), sz(26), sz(0.28));

      if (f.name) drawTrackedText(ctx, `${f.title ? f.title + ' ' : ''}${f.name}`, mm(cx), mm(24.4), sz(52), { weight: '700', sizePx: pt(11.5 * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.6) });
      let cy = 32.5;
      for (const ln of [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.fax].filter(Boolean).join('  '), f.areaLabel ? `インスタグラム ${f.areaLabel}` : ''].filter(Boolean)) {
        drawFitText(ctx, ln, mm(cx), mm(cy), sz(54), { weight: '400', sizePx: pt(5.8 * boost), fontCss: fCss, color: '#333', align: 'center' }); cy += 3.6;
      }
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = tc;
      ctx.font = `700 ${pt(27)}px ${fCss}`;
      drawVerticalText(ctx, f.note || 'ご縁', mm(75.5), mm(10.5), pt(32));
      ctx.restore();
    } else if (card.layout === 'akebono_tate') {
      // ★ 株式会社曙殖産（縦型白オモテ：円形Aマーク＋中央氏名＋右下揃え連絡先）
      drawAkebonoMark(ctx, mm(cw / 2), mm(13.0), sz(4.8), tc);
      drawTrackedText(ctx, f.company || '株式会社曙殖産', mm(cw / 2), mm(20.0), sz(46), { weight: '600', sizePx: pt(8.2 * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.4) });

      let y = 34.0;
      if (f.title) { drawFitText(ctx, f.title, mm(cw / 2), mm(y), sz(44), { weight: '500', sizePx: pt(6.5 * boost), fontCss: fCss, color: '#444', align: 'center' }); y += 4.5; }
      if (f.name) { drawTrackedText(ctx, f.name, mm(cw / 2), mm(y), sz(46), { weight: '600', sizePx: pt(13.2 * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.6) }); y += 6.8; }
      if (f.furigana) drawFitText(ctx, f.furigana, mm(cw / 2), mm(y), sz(44), { weight: '400', sizePx: pt(6.0 * boost), fontCss: gCss, color: '#666', align: 'center' });

      const lines = expandLines([f.zip, f.address, f.tel, f.mobile, f.email]);
      const lh = 3.25;
      let cy = ch - 7.0 - lines.length * lh;
      for (const ln of lines) {
        drawFitText(ctx, ln, mm(cw - 5.2), mm(cy), sz(44.5), { weight: '400', sizePx: pt(5.6 * boost), fontCss: gCss, color: '#333', align: 'right' }); cy += lh;
      }
    } else if (card.layout === 'kakigoya_tate') {
      // ★ カキ小屋 内海町水産（縦型イエロー＋濃灰帯）
      drawFitText(ctx, f.company || 'カキ小屋', mm(cw / 2), mm(11.0), sz(46), { weight: '700', sizePx: pt(17.5 * boost), fontCss: fCss, color: tc, align: 'center' });
      drawFitText(ctx, f.zip || '', mm(cw / 2), mm(23.5), sz(46), { weight: '600', sizePx: pt(6.2 * boost), fontCss: gCss, color: tc, align: 'center' });
      drawFitText(ctx, f.address || '', mm(cw / 2), mm(27.2), sz(46), { weight: '600', sizePx: pt(6.2 * boost), fontCss: gCss, color: tc, align: 'center' });

      ctx.fillStyle = '#6e6c66';
      ctx.fillRect(0, mm(35.5), W, sz(8.2));
      drawFitText(ctx, f.note || '営業時間 11:00〜17:00', mm(cw / 2), mm(39.6), sz(48), { weight: '700', sizePx: pt(6.8 * boost), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });

      drawFitText(ctx, f.tel || '', mm(cw / 2), mm(49.2), sz(46), { weight: '700', sizePx: pt(9.8 * boost), fontCss: gCss, color: tc, align: 'center' });
      if (f.areaLabel) drawFitText(ctx, f.areaLabel, mm(cw / 2), mm(56.0), sz(46), { weight: '600', sizePx: pt(7.4 * boost), fontCss: gCss, color: tc, align: 'center' });

      if (f.fax) drawFitText(ctx, f.fax, mm(cw / 2), mm(67.5), sz(46), { weight: '500', sizePx: pt(5.8 * boost), fontCss: gCss, color: tc, align: 'center' });
      if (f.email) drawFitText(ctx, f.email, mm(cw / 2), mm(71.5), sz(48), { weight: '500', sizePx: pt(5.5 * boost), fontCss: gCss, color: tc, align: 'center' });
      if (f.department) drawFitText(ctx, f.department, mm(cw / 2), mm(78.8), sz(46), { weight: '700', sizePx: pt(8.4 * boost), fontCss: fCss, color: tc, align: 'center' });
    } else if (card.layout === 'tatsuya_koumuten') {
      // ★ 達也工務店（左端木組み斜めデザイン＋LINE QR）
      ctx.save();
      ctx.fillStyle = '#ece9e2';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mm(13.5), 0); ctx.lineTo(mm(7.5), H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6c6860'; ctx.lineWidth = sz(0.4);
      ctx.beginPath(); ctx.moveTo(mm(13.5), 0); ctx.lineTo(mm(7.5), H); ctx.stroke();
      ctx.restore();

      const lx = 17.5;
      drawTrackedText(ctx, f.company || '達也工務店', mm(lx), mm(7.5), sz(56), { weight: '700', sizePx: pt(11.2 * boost), fontCss: fCss, color: tc, trackingPx: pt(0.5) });

      let y = 19.2;
      if (f.title) { drawFitText(ctx, f.title, mm(lx), mm(y), sz(44), { weight: '500', sizePx: pt(6.5 * boost), fontCss: fCss, color: '#444' }); y += 3.8; }
      if (f.name) { drawTrackedText(ctx, f.name, mm(lx), mm(y), sz(50), { weight: '700', sizePx: pt(14.0 * boost), fontCss: fCss, color: tc, trackingPx: pt(0.6) }); y += 6.5; }
      if (f.furigana) drawFitText(ctx, f.furigana, mm(lx), mm(y), sz(48), { weight: '400', sizePx: pt(6.2), fontCss: gCss, color: '#666' });

      let cy = 38.0;
      for (const ln of [[f.zip, f.address].filter(Boolean).join(' '), f.tel || f.mobile, f.officeNumber ? `登録番号：${f.officeNumber}` : ''].filter(Boolean)) {
        drawFitText(ctx, ln, mm(lx), mm(cy), sz(51), { weight: '500', sizePx: pt(5.9 * boost), fontCss: gCss, color: '#333' }); cy += 3.4;
      }

      if (f.qrEnabled && f.qrUrl) {
        const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 13.5;
        const qx = cw - 5.5 - qs, qy = ch - 5.5 - qs;
        drawFitText(ctx, 'LINE', mm(qx + qs / 2), mm(qy - 3.3), sz(qs), { weight: '700', sizePx: pt(5.4), fontCss: gCss, color: '#06c755', align: 'center' });
        drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: '#ffffff' });
      }
    } else if (card.layout === 'ts3_brand') {
      // ★ TS×3（3連シュガーキューブ＋シアンロゴ）
      const col = ac || '#5bc0de';
      drawTs3Cubes(ctx, mm(20.5), mm(26.5), sz(5.8), col);
      drawTrackedText(ctx, 'TS×3', mm(37.5), mm(10.0), sz(48), { weight: '700', sizePx: pt(19.5), fontCss: gCss, color: col, trackingPx: pt(2.2) });
      drawFitText(ctx, f.company || 'THE SMALL SUGAR SIDE .CO', mm(38.0), mm(20.8), sz(48), { weight: '600', sizePx: pt(6.2), fontCss: gCss, color: col });
      ctx.fillStyle = col; ctx.fillRect(mm(38.0), mm(24.2), sz(43), sz(0.4));
      drawFitText(ctx, f.department || 'DTF Print & Brand Support', mm(38.0), mm(25.8), sz(48), { weight: '600', sizePx: pt(6.8), fontCss: gCss, color: col });

      if (f.name) drawTrackedText(ctx, `${f.title ? f.title + ' ' : ''}${f.name}`, mm(38.0), mm(34.5), sz(46), { weight: '700', sizePx: pt(10.8 * boost), fontCss: gCss, color: tc, trackingPx: pt(0.5) });
      let cy = 41.0;
      for (const ln of [f.tel, f.mobile, f.email].filter(Boolean)) {
        drawFitText(ctx, ln, mm(38.0), mm(cy), sz(46), { weight: '400', sizePx: pt(5.9 * boost), fontCss: gCss, color: '#444' }); cy += 3.3;
      }
    } else if (card.layout === 'nishikawa_minimal') {
      // ★ にしかわえみ様（縦型・極上和紙ミニマル）
      drawFitText(ctx, f.company || 'photo / movie / words', mm(cw - 6.0), mm(9.0), sz(43), { weight: '400', sizePx: pt(6.0), fontCss: fCss, color: '#8a857d', align: 'right' });

      const lx = 8.2;
      drawTrackedText(ctx, f.name || '', mm(lx), mm(45.5), sz(40), { weight: '500', sizePx: pt(12.8 * boost), fontCss: fCss, color: tc, trackingPx: pt(0.6) });
      if (f.furigana) drawTrackedText(ctx, f.furigana, mm(lx), mm(53.0), sz(40), { weight: '400', sizePx: pt(5.8), fontCss: gCss, color: '#736d65', trackingPx: pt(0.5) });

      let cy = 65.5;
      for (const ln of [f.tel, f.mobile, f.areaLabel ? `SNS  ${f.areaLabel}` : '', f.email].filter(Boolean)) {
        drawFitText(ctx, ln, mm(lx), mm(cy), sz(41), { weight: '400', sizePx: pt(5.9 * boost), fontCss: fCss, color: '#4a4640' }); cy += 4.0;
      }
    } else {
      // ★ 汎用4レイアウト（business_left / washi_center / shop_qr / tate_modern）
      if (card.showAccentBar) {
        ctx.fillStyle = ac;
        if (isTate) ctx.fillRect(0, 0, W, sz(2.0 + bleedMm));
        else if (card.layout === 'washi_center') ctx.fillRect(mm(cw / 2 - 11), mm(5.2), sz(22), sz(0.5));
        else ctx.fillRect(0, 0, sz(2.2 + bleedMm), H);
      }

      const padX = airy ? (isTate ? 6.8 : 8.5) : (isTate ? 5.5 : 6.8);
      if (isTate) {
        let curY = airy ? 11.0 : 8.5;
        if (logoImg) {
          const r = Math.min(sz(22 * (f.logoScale || 1)) / logoImg.width, sz(14 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw / 2) - logoImg.width * r / 2, mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 3.5;
        }
        const maxW = cw - padX * 2;
        if (f.company) { drawFitText(ctx, f.company, mm(cw / 2), mm(curY), sz(maxW), { weight: '700', sizePx: pt(Math.min(8.5, f.companyPt || 7.8) * boost), fontCss: fCss, color: tc, align: 'center' }); curY += 4.6; }
        if (f.department) { drawFitText(ctx, f.department, mm(cw / 2), mm(curY), sz(maxW), { weight: bw, sizePx: pt(6.2 * boost), fontCss: fCss, color: '#4a4640', align: 'center' }); curY += 4.0; }
        if (card.showAccentBar) { ctx.fillStyle = ac; ctx.fillRect(mm(cw / 2 - 6), mm(curY + 1.2), sz(12), sz(0.35)); curY += 5.5; }
        curY = Math.max(curY + 2.0, 34.0);
        if (f.title) { drawFitText(ctx, f.title, mm(cw / 2), mm(curY), sz(maxW), { weight: bw, sizePx: pt(6.6 * boost), fontCss: fCss, color: '#4a4640', align: 'center' }); curY += 4.4; }
        if (f.name) { drawTrackedText(ctx, f.name, mm(cw / 2), mm(curY), sz(maxW), { weight: '700', sizePx: pt(Math.min(13.8, (f.namePt || 15) * 0.88) * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.5) }); curY += 7.2; }
        if (f.furigana) { drawFitText(ctx, f.furigana, mm(cw / 2), mm(curY), sz(maxW), { weight: '400', sizePx: pt(5.8 * boost), fontCss: gCss, color: '#6c665d', align: 'center' }); curY += 4.6; }
        const lines = expandLines([f.zip, f.address, f.tel, f.mobile, f.fax, f.email, f.web]);
        const cPt = Math.min(6.0, (f.metaPt || 6.5) * 0.9) * boost;
        const lh = 3.2;
        const qh = f.qrEnabled && f.qrUrl ? (f.qrSizeMm || 14) + (f.qrShowIg ? 5 : 2) : 0;
        let cy = Math.max(curY + 3, ch - 6.5 - lines.length * lh - (qh > 0 ? qh + 3 : 0));
        for (const ln of lines) { drawFitText(ctx, ln, mm(padX), mm(cy), sz(maxW), { weight: bw, sizePx: pt(cPt), fontCss: fCss, color: tc }); cy += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 14;
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm((cw - qs) / 2), y: mm(ch - 5 - qs - (f.qrShowIg ? qs * 0.22 : 0)), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else if (card.layout === 'washi_center') {
        let curY = airy ? 7.5 : 6.5;
        if (logoImg) {
          const maxH = f.name ? 15 : 25;
          const r = Math.min(sz(32 * (f.logoScale || 1)) / logoImg.width, sz(maxH * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw / 2) - logoImg.width * r / 2, mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 2.8;
        }
        const maxW = cw - 14;
        if (f.company) { drawTrackedText(ctx, f.company, mm(cw / 2), mm(curY), sz(maxW), { weight: '700', sizePx: pt(Math.min(11.0, f.companyPt || 9.5) * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.5) }); curY += 5.2; }
        if (f.department || f.title) { drawFitText(ctx, [f.department, f.title].filter(Boolean).join('　'), mm(cw / 2), mm(curY), sz(maxW), { weight: bw, sizePx: pt(6.4 * boost), fontCss: fCss, color: '#55504a', align: 'center' }); curY += 4.5; }
        if (f.name) { drawTrackedText(ctx, f.name, mm(cw / 2), mm(curY), sz(maxW), { weight: '700', sizePx: pt(Math.min(13.8, (f.namePt || 14) * 0.9) * boost), fontCss: fCss, color: tc, align: 'center', trackingPx: pt(0.5) }); curY += 6.5; }
        if (f.furigana) { drawFitText(ctx, f.furigana, mm(cw / 2), mm(curY), sz(maxW), { weight: '400', sizePx: pt(5.8 * boost), fontCss: gCss, color: '#6c665d', align: 'center' }); curY += 4.0; }
        if (f.note) {
          for (const nln of expandLines([f.note])) {
            drawFitText(ctx, nln, mm(cw / 2), mm(curY), sz(maxW), { weight: '500', sizePx: pt(7.4 * boost), fontCss: fCss, color: tc, align: 'center' }); curY += 4.0;
          }
        }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile, f.fax].filter(Boolean).join('　'), [f.email, f.web].filter(Boolean).join('　')].filter(Boolean);
        const lh = 3.3; let by = ch - 5.2 - lines.length * lh;
        for (const ln of lines) { drawFitText(ctx, ln, mm(cw / 2), mm(by), sz(cw - (f.qrEnabled ? 30 : 14)), { weight: bw, sizePx: pt(6.0 * boost), fontCss: fCss, color: tc, align: 'center' }); by += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = f.qrSizeMm || 14;
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm(cw - 5.5 - qs), y: mm(ch - 5 - qs - (f.qrShowIg ? qs * 0.22 : 0)), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else if (card.layout === 'shop_qr') {
        const lw = 56; let curY = 7.0;
        if (logoImg) {
          const r = Math.min(sz(28 * (f.logoScale || 1)) / logoImg.width, sz(16 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(padX), mm(curY), logoImg.width * r, logoImg.height * r);
          curY += logoImg.height * r / pxMm + 2.8;
        }
        if (f.company) { drawFitText(ctx, f.company, mm(padX), mm(curY), sz(lw), { weight: '700', sizePx: pt(Math.min(11.0, (f.companyPt || 10.5)) * boost), fontCss: fCss, color: tc }); curY += 5.4; }
        if (f.department) { drawFitText(ctx, f.department, mm(padX), mm(curY), sz(lw), { weight: '600', sizePx: pt(6.2 * boost), fontCss: fCss, color: ac }); curY += 4.0; }
        if (f.note) { drawFitText(ctx, f.note, mm(padX), mm(curY), sz(lw), { weight: '500', sizePx: pt(5.9 * boost), fontCss: fCss, color: '#555' }); curY += 4.0; }
        if (f.name) { drawFitText(ctx, [f.title, f.name].filter(Boolean).join(' '), mm(padX), mm(curY), sz(lw), { weight: '700', sizePx: pt(10.5 * boost), fontCss: fCss, color: tc }); }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile].filter(Boolean).join(' / '), f.email, f.web].filter(Boolean);
        const lh = 3.2; let by = ch - 5.2 - lines.length * lh;
        for (const ln of lines) { drawFitText(ctx, ln, mm(padX), mm(by), sz(lw), { weight: bw, sizePx: pt(5.8 * boost), fontCss: fCss, color: tc }); by += lh; }
        if (f.qrEnabled && f.qrUrl) {
          const opt = optimizeUrlForWashi(f.qrUrl), qs = Math.max(15, f.qrSizeMm || 16);
          drawWashiQROnCanvas(ctx, { url: opt.optimized || f.qrUrl, ecLevel: f.qrEcLevel || 'M', x: mm(cw - 6 - qs), y: mm((ch - qs * (f.qrShowIg ? 1.22 : 1)) / 2), widthPx: sz(qs), fgColor: f.qrColor || tc, bgColor: f.qrBgWhite ? '#ffffff' : 'transparent', showIgLabel: f.qrShowIg, igHandle: f.qrIgHandle || opt.instagramHandle });
        }
      } else {
        let curY = airy ? 7.0 : 6.0;
        if (logoImg) {
          const r = Math.min(sz(20 * (f.logoScale || 1)) / logoImg.width, sz(11 * (f.logoScale || 1)) / logoImg.height);
          ctx.drawImage(logoImg, mm(cw - 6.5) - logoImg.width * r, mm(6.0), logoImg.width * r, logoImg.height * r);
        }
        const topW = logoImg ? cw - padX - 28 : cw - padX * 2;
        if (f.company) { drawFitText(ctx, f.company, mm(padX), mm(curY), sz(topW), { weight: '700', sizePx: pt(Math.min(10.0, f.companyPt || 9.0) * boost), fontCss: fCss, color: tc }); curY += 4.8; }
        if (f.department) { drawFitText(ctx, f.department, mm(padX), mm(curY), sz(topW), { weight: bw, sizePx: pt(6.2 * boost), fontCss: fCss, color: '#55504a' }); curY += 4.0; }
        curY = Math.max(curY + 2.2, 17.5);
        if (f.title) { drawFitText(ctx, f.title, mm(padX), mm(curY), sz(cw - padX * 2 - 16), { weight: bw, sizePx: pt(6.6 * boost), fontCss: fCss, color: '#55504a' }); curY += 3.8; }
        if (f.name) { drawTrackedText(ctx, f.name, mm(padX), mm(curY), sz(cw - padX * 2 - 16), { weight: '700', sizePx: pt(Math.min(14.0, (f.namePt || 15) * 0.88) * boost), fontCss: fCss, color: tc, trackingPx: pt(0.5) }); curY += 6.5; }
        if (f.furigana) { drawFitText(ctx, f.furigana, mm(padX), mm(curY), sz(cw - padX * 2 - 16), { weight: '400', sizePx: pt(5.8 * boost), fontCss: gCss, color: '#736c63' }); }
        const lines = [[f.zip, f.address].filter(Boolean).join(' '), [f.tel, f.mobile, f.fax].filter(Boolean).join('　'), [f.email, f.web].filter(Boolean).join('　')].filter(Boolean);
        const lh = 3.3, qw = f.qrEnabled && f.qrUrl ? (f.qrSizeMm || 15) + 5 : 0;
        let by = ch - 5.2 - lines.length * lh;
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(mm(padX), mm(by - 1.8), sz(cw - padX * 2 - qw), sz(0.25));
        for (const ln of lines) { drawFitText(ctx, ln, mm(padX), mm(by), sz(cw - padX * 2 - qw), { weight: bw, sizePx: pt(6.0 * boost), fontCss: fCss, color: tc }); by += lh; }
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
    // BACK SIDE RENDERERS (Zero squishing, clean DTP margins)
    // =======================================================================
    if (b.mode === 'advance_group' && Array.isArray(b.groups)) {
      const lx = 6.8;
      let y = 7.2;
      for (const grp of b.groups) {
        drawFitText(ctx, grp.name || '', mm(lx), mm(y), sz(cw - 13.5), { weight: '700', sizePx: pt(7.2 * boost), fontCss: gCss, color: grp.color || '#222222' });
        y += 3.8;
        for (const it of (grp.items || [])) {
          if (!it.trim()) continue;
          const prefix = it.startsWith('・') || it.startsWith('（') ? '' : '・';
          drawFitText(ctx, prefix + it, mm(lx + 0.8), mm(y), sz(cw - 14.5), { weight: '400', sizePx: pt(5.9 * boost), fontCss: gCss, color: '#33312e' });
          y += 3.05;
        }
        y += 2.3;
      }
      if (b.qrEnabled && b.qrUrl) {
        const opt = optimizeUrlForWashi(b.qrUrl), qs = b.qrSizeMm || 13.5;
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
        ctx.fillRect(0, 0, sz(8.8 + bleedMm), H);
        ctx.save();
        ctx.fillStyle = '#1f1e1c'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = `700 ${pt(8.2)}px ${gCss}`;
        drawVerticalText(ctx, b.bandTitle || '事業所一覧', mm(4.4), mm(11.5), pt(16.0));
        ctx.restore();

        const lx = 11.6;
        let y = 4.2;
        b.sections.forEach((sec, sIdx) => {
          if (sIdx > 0) {
            ctx.save(); ctx.setLineDash([sz(0.9), sz(0.9)]); ctx.strokeStyle = bandCol; ctx.lineWidth = sz(0.38);
            ctx.beginPath(); ctx.moveTo(mm(lx), mm(y - 1.4)); ctx.lineTo(mm(cw - 4.0), mm(y - 1.4)); ctx.stroke(); ctx.restore();
            y += 1.0;
          }
          const tRes = drawFitText(ctx, sec.title || '', mm(lx), mm(y), sz(30), { weight: '700', sizePx: pt(6.8), fontCss: gCss, color: '#1f1e1c' });
          const titleW = tRes.width / pxMm + 2.2;
          if (sec.tagline) {
            const pillX = lx + titleW;
            const maxPillW = cw - pillX - 4.0;
            ctx.font = `700 ${pt(4.8)}px ${gCss}`;
            const pillW = Math.min(maxPillW, ctx.measureText(sec.tagline).width / pxMm + 4.0);
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(pillX), mm(y - 0.2), sz(pillW), sz(3.1), sz(1.55));
            ctx.fill();
            drawFitText(ctx, sec.tagline, mm(pillX + pillW / 2), mm(y + 1.35), sz(pillW - 2.6), { weight: '700', sizePx: pt(4.8), fontCss: gCss, color: '#1f1e1c', align: 'center', baseline: 'middle' });
          }

          const secStartY = y + 4.2;
          let iy = secStartY;
          const qrReserve = sec.qrUrl ? (sIdx === 0 ? 18.0 : 14.5) : 4.0;
          const textMaxW = cw - (lx + 9.6) - qrReserve;

          for (const it of (sec.items || [])) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(iy), sz(8.2), sz(2.7), sz(0.6)); ctx.fill();
            drawFitText(ctx, it.tag || '', mm(lx + 4.1), mm(iy + 1.38), sz(7.4), { weight: '700', sizePx: pt(4.7), fontCss: gCss, color: '#1f1e1c', align: 'center', baseline: 'middle' });
            drawFitText(ctx, it.text || '', mm(lx + 9.6), mm(iy + 1.38), sz(textMaxW), { weight: '500', sizePx: pt(5.3), fontCss: gCss, color: '#222', baseline: 'middle', minSizePx: pt(4.2) });
            iy += 3.35;
          }

          if (sec.qrUrl) {
            const qs = sIdx === 0 ? 11.8 : 9.6;
            const qx = cw - 3.8 - qs;
            const qy = sIdx === 0 ? secStartY + 5.8 : secStartY - 0.6;
            if (sec.qrLabel) {
              drawFitText(ctx, sec.qrLabel, mm(qx + qs / 2), mm(qy - 3.0), sz(17.5), { weight: '500', sizePx: pt(4.2), fontCss: gCss, color: '#444', align: 'center' });
            }
            const opt = optimizeUrlForWashi(sec.qrUrl);
            drawWashiQROnCanvas(ctx, { url: opt.optimized || sec.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(qy), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: 'transparent' });
          }
          y = Math.max(iy + 2.8, sIdx === 0 ? 35.0 : iy + 1.8);
        });
      } else {
        // Vertical 55x91mm — cleanly proportioned so both sections + QRs fit comfortably inside 91mm
        ctx.fillStyle = bandCol;
        ctx.fillRect(0, 0, W, sz(8.0 + bleedMm));
        drawFitText(ctx, b.bandTitle || '事 業 所 一 覧', mm(cw / 2), mm(4.1), sz(48), { weight: '700', sizePx: pt(8.8), fontCss: gCss, color: '#1f1e1c', align: 'center', baseline: 'middle' });

        const lx = 4.2;
        let y = 10.4;
        b.sections.forEach((sec, sIdx) => {
          if (sIdx > 0) {
            ctx.save(); ctx.setLineDash([sz(0.9), sz(0.9)]); ctx.strokeStyle = bandCol; ctx.lineWidth = sz(0.4);
            ctx.beginPath(); ctx.moveTo(mm(lx), mm(y - 1.4)); ctx.lineTo(mm(cw - lx), mm(y - 1.4)); ctx.stroke(); ctx.restore();
            y += 1.0;
          }
          drawFitText(ctx, sec.title || '', mm(lx), mm(y), sz(46.5), { weight: '700', sizePx: pt(7.0), fontCss: gCss, color: '#1f1e1c' }); y += 3.4;
          if (sec.tagline) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(y), sz(46.6), sz(3.0), sz(1.5)); ctx.fill();
            drawFitText(ctx, sec.tagline, mm(cw / 2), mm(y + 1.52), sz(44), { weight: '700', sizePx: pt(4.9), fontCss: gCss, color: '#1f1e1c', align: 'center', baseline: 'middle' });
            y += 4.0;
          }
          for (const it of (sec.items || [])) {
            ctx.fillStyle = bandCol;
            drawRoundRect(ctx, mm(lx), mm(y), sz(8.0), sz(2.65), sz(0.6)); ctx.fill();
            drawFitText(ctx, it.tag || '', mm(lx + 4.0), mm(y + 1.35), sz(7.4), { weight: '700', sizePx: pt(4.7), fontCss: gCss, color: '#1f1e1c', align: 'center', baseline: 'middle' });
            drawFitText(ctx, it.text || '', mm(lx + 9.2), mm(y + 1.35), sz(35.6), { weight: '500', sizePx: pt(5.1), fontCss: gCss, color: '#222', baseline: 'middle', minSizePx: pt(3.9) });
            y += 3.25;
          }
          if (sec.qrUrl) {
            const qs = 10.2;
            const qx = cw - lx - qs;
            if (sec.qrLabel) {
              drawFitText(ctx, sec.qrLabel, mm(lx), mm(y + 3.2), sz(34), { weight: '500', sizePx: pt(4.6), fontCss: gCss, color: '#444' });
            }
            const opt = optimizeUrlForWashi(sec.qrUrl);
            drawWashiQROnCanvas(ctx, { url: opt.optimized || sec.qrUrl, ecLevel: 'M', x: mm(qx), y: mm(y + 0.6), widthPx: sz(qs), fgColor: '#1f1e1c', bgColor: 'transparent' });
            y += qs + 3.2;
          } else {
            y += 2.8;
          }
        });
      }
    } else if (b.mode === 'manabi_classrooms' && Array.isArray(b.classrooms)) {
      const lx = 7.5, col = b.brandColor || '#5cb83b';
      drawFitText(ctx, b.brandTitle || 'まなびのひろば', mm(lx), mm(5.2), sz(76), { weight: '700', sizePx: pt(9.0), fontCss: gCss, color: col });
      ctx.fillStyle = col; ctx.fillRect(mm(lx), mm(10.4), sz(cw - lx * 2), sz(0.42));

      let y = 13.0;
      for (const cr of b.classrooms) {
        drawFitText(ctx, cr.name || '', mm(lx), mm(y), sz(18.5), { weight: '700', sizePx: pt(8.2), fontCss: gCss, color: '#333' });
        let tx = lx + 19.5;
        for (const tg of (cr.tags || [])) {
          ctx.font = `600 ${pt(4.8)}px ${gCss}`;
          const tw = Math.min(28, ctx.measureText(tg).width / pxMm + 3.6);
          ctx.fillStyle = col; drawRoundRect(ctx, mm(tx), mm(y + 0.2), sz(tw), sz(3.1), sz(1.55)); ctx.fill();
          drawFitText(ctx, tg, mm(tx + tw / 2), mm(y + 1.75), sz(tw - 1.8), { weight: '600', sizePx: pt(4.8), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
          tx += tw + 1.4;
        }
        drawFitText(ctx, `${cr.zip || ''} ${cr.address || ''}`.trim(), mm(lx + 19.5), mm(y + 4.1), sz(56), { weight: '400', sizePx: pt(5.8), fontCss: gCss, color: '#444' });
        drawFitText(ctx, `${cr.tel || ''}　${cr.fax || ''}`.trim(), mm(lx + 19.5), mm(y + 7.2), sz(56), { weight: '400', sizePx: pt(5.8), fontCss: gCss, color: '#444' });
        y += 12.2;
      }
    } else if (b.mode === 'will_navy') {
      drawFitText(ctx, 'WL', mm(cw / 2), mm(5.8), sz(36), { weight: '700', sizePx: pt(12.0), fontCss: 'Georgia, serif', color: '#ffffff', align: 'center' });
      drawFitText(ctx, b.heading || 'ウィル訪問看護ステーション いまから', mm(cw / 2), mm(12.2), sz(cw - 6), { weight: '700', sizePx: pt(6.6), fontCss: gCss, color: '#ffffff', align: 'center' });
      drawTrackedText(ctx, b.hiraganaName || '', mm(cw / 2), mm(20.0), sz(cw - 6), { weight: '700', sizePx: pt(12.8), fontCss: gCss, color: '#ffffff', align: 'center', trackingPx: pt(0.5) });

      const pTxt = b.bigPhone || '';
      ctx.font = `700 ${pt(11.2)}px ${gCss}`;
      const pw = ctx.measureText(pTxt).width / pxMm;
      drawPhoneIcon(ctx, mm(cw / 2 - pw / 2 - 3.6), mm(31.2), sz(3.1), '#e6c57a');
      drawFitText(ctx, pTxt, mm(cw / 2 + 1.6), mm(30.6), sz(cw - 10), { weight: '700', sizePx: pt(11.2), fontCss: gCss, color: '#e6c57a', align: 'center' });

      const badges = b.badges || [];
      const bY = 50.5;
      badges.slice(0, 3).forEach((bg, idx) => {
        const bx = cw / 2 + (idx - 1) * 15.8;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = sz(0.32);
        ctx.beginPath(); ctx.arc(mm(bx), mm(bY), sz(6.6), 0, Math.PI * 2); ctx.stroke();
        if (bg.length <= 5) {
          drawFitText(ctx, bg, mm(bx), mm(bY), sz(11.6), { weight: '600', sizePx: pt(4.6), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
        } else {
          const mid = Math.ceil(bg.length / 2);
          drawFitText(ctx, bg.slice(0, mid), mm(bx), mm(bY - 1.35), sz(11.2), { weight: '600', sizePx: pt(4.3), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
          drawFitText(ctx, bg.slice(mid), mm(bx), mm(bY + 1.35), sz(11.2), { weight: '600', sizePx: pt(4.3), fontCss: gCss, color: '#ffffff', align: 'center', baseline: 'middle' });
        }
      });
      drawFitText(ctx, b.careScope || '', mm(cw / 2), mm(63.2), sz(cw - 6), { weight: '500', sizePx: pt(5.8), fontCss: gCss, color: '#ffffff', align: 'center' });
      drawFitText(ctx, b.officeNumber || '', mm(cw / 2), mm(76.2), sz(cw - 6), { weight: '400', sizePx: pt(5.5), fontCss: gCss, color: 'rgba(255,255,255,0.82)', align: 'center' });
    } else if (b.mode === 'akebono_dark') {
      drawAkebonoMark(ctx, mm(cw / 2), mm(13.0), sz(4.8), '#ffffff');
      drawFitText(ctx, b.heading || 'Akebono Shokusan Co., Ltd.', mm(cw / 2), mm(20.0), sz(46), { weight: '600', sizePx: pt(7.0), fontCss: gCss, color: '#ffffff', align: 'center' });

      const bodyLines = expandLines([b.body]);
      let y = 34.5;
      if (bodyLines[0]) { drawFitText(ctx, bodyLines[0], mm(cw / 2), mm(y), sz(44), { weight: '500', sizePx: pt(6.8), fontCss: gCss, color: 'rgba(255,255,255,0.85)', align: 'center' }); y += 4.6; }
      if (bodyLines[1]) { drawFitText(ctx, bodyLines[1], mm(cw / 2), mm(y), sz(46), { weight: '600', sizePx: pt(10.5), fontCss: gCss, color: '#ffffff', align: 'center' }); y += 6.5; }

      const contact = bodyLines.slice(2);
      const lh = 3.25;
      let cy = ch - 7.0 - contact.length * lh;
      for (const ln of contact) {
        drawFitText(ctx, ln, mm(cw - 5.2), mm(cy), sz(44.5), { weight: '400', sizePx: pt(5.3), fontCss: gCss, color: 'rgba(255,255,255,0.9)', align: 'right' }); cy += lh;
      }
    } else {
      const backLogoImg = b.logoDataUrl ? await loadImage(b.logoDataUrl) : null;
      const padX = isTate ? 6.0 : 7.5;
      const fg = isDarkBack ? '#ffffff' : tc;
      let curY = isTate ? 11.5 : 7.2;
      let textStartX = padX;
      if (backLogoImg && !isTate) {
        const r = Math.min(sz(25) / backLogoImg.width, sz(36) / backLogoImg.height);
        const lw = backLogoImg.width * r, lh = backLogoImg.height * r;
        ctx.drawImage(backLogoImg, mm(6.0), mm((ch - lh / pxMm) / 2), lw, lh);
        textStartX = 34.0;
      }
      if (b.heading) {
        const hPt = Math.min(9.0, b.headingPt || 8.5) * boost;
        drawFitText(ctx, b.heading, mm(textStartX), mm(curY), sz(cw - textStartX - 6), { weight: sw, sizePx: pt(hPt), fontCss: fCss, color: isDarkBack ? '#ffffff' : ac });
        curY += hPt * 0.48 + 1.6;
        ctx.fillStyle = isDarkBack ? '#ffffff' : ac;
        ctx.fillRect(mm(textStartX), mm(curY), sz(15), sz(0.4)); curY += 3.5;
      }
      const maxW = !isTate && b.qrEnabled && b.qrUrl ? cw - textStartX - 6 - (b.qrSizeMm || 17) - 4 : cw - textStartX - 6;
      const bPt = Math.min(7.2, (b.bodyPt || 6.6)) * boost;
      const lh = Math.max(3.2, bPt * 0.53);
      for (const ln of (b.body || '').split('\n')) {
        if (ln.trim()) drawFitText(ctx, ln, mm(textStartX), mm(curY), sz(maxW), { weight: bw, sizePx: pt(bPt), fontCss: fCss, color: fg });
        curY += lh;
      }
      if (b.footer) {
        drawFitText(ctx, b.footer, mm(textStartX), mm(ch - 7.0), sz(maxW), { weight: bw, sizePx: pt(5.8 * boost), fontCss: fCss, color: isDarkBack ? 'rgba(255,255,255,0.75)' : '#5c564e' });
      }
      if (b.qrEnabled && b.qrUrl) {
        const opt = optimizeUrlForWashi(b.qrUrl), qs = b.qrSizeMm || 17;
        const qx = isTate ? (cw - qs) / 2 : cw - 6.0 - qs;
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
