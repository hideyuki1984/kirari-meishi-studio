/**
 * ISO/IEC 18004 Compliant Pure-JS QR Code Generator + Washi (Handmade Paper) Optimizer
 * Supports Versions 1-10, Error Correction Levels L/M/Q/H, UTF-8 Byte Mode, all 8 masks.
 */

const EC_LEVELS = { L: 1, M: 0, Q: 3, H: 2 }; // Format bits mapping

// Total codewords, EC codewords per block, and block counts for Versions 1..10
// Format: [totalCodewords, ecPerBlock, numBlocksG1, dataPerG1, numBlocksG2, dataPerG2]
const VERSION_TABLE = {
  1:  { L: [26, 7, 1, 19, 0, 0],   M: [26, 10, 1, 16, 0, 0],  Q: [26, 13, 1, 13, 0, 0],  H: [26, 17, 1, 9, 0, 0] },
  2:  { L: [44, 10, 1, 34, 0, 0],  M: [44, 16, 1, 28, 0, 0],  Q: [44, 22, 1, 22, 0, 0],  H: [44, 28, 1, 16, 0, 0] },
  3:  { L: [70, 15, 1, 55, 0, 0],  M: [70, 26, 1, 44, 0, 0],  Q: [70, 18, 2, 17, 0, 0],  H: [70, 22, 2, 13, 0, 0] },
  4:  { L: [100, 20, 1, 80, 0, 0], M: [100, 18, 2, 32, 0, 0], Q: [100, 26, 2, 24, 0, 0], H: [100, 16, 4, 9, 0, 0] },
  5:  { L: [134, 26, 1, 108, 0, 0],M: [134, 24, 2, 43, 0, 0], Q: [134, 18, 2, 15, 2, 16],H: [134, 22, 2, 11, 2, 12] },
  6:  { L: [172, 18, 2, 68, 0, 0], M: [172, 16, 4, 27, 0, 0], Q: [172, 24, 4, 19, 0, 0], H: [172, 28, 4, 15, 0, 0] },
  7:  { L: [196, 20, 2, 78, 0, 0], M: [196, 18, 4, 31, 0, 0], Q: [196, 18, 2, 14, 4, 15],H: [196, 26, 4, 13, 1, 14] },
  8:  { L: [242, 24, 2, 97, 0, 0], M: [242, 22, 2, 38, 2, 39],Q: [242, 22, 4, 18, 2, 19],H: [242, 26, 4, 14, 2, 15] },
  9:  { L: [292, 30, 2, 116, 0, 0],M: [292, 22, 3, 36, 2, 37],Q: [292, 20, 4, 16, 4, 17],H: [292, 24, 4, 12, 4, 13] },
  10: { L: [346, 18, 2, 68, 2, 69],M: [346, 26, 4, 43, 1, 44],Q: [346, 24, 6, 19, 2, 20],H: [346, 28, 6, 15, 2, 16] }
};

const ALIGNMENT_POSITIONS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEC(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function getFormatBits(ecLevel, mask) {
  const data = (EC_LEVELS[ecLevel] << 3) | mask;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function getVersionBits(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function chooseVersion(byteLen, ecLevel) {
  for (let v = 1; v <= 10; v++) {
    const info = VERSION_TABLE[v][ecLevel];
    const totalDataBytes = info[2] * info[3] + info[4] * info[5];
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLen * 8;
    if (neededBits <= totalDataBytes * 8) return v;
  }
  throw new Error('URLまたはテキストが長すぎます。URL短縮機能を使ってください。');
}

function encodeDataCodewords(bytes, version, ecLevel) {
  const info = VERSION_TABLE[version][ecLevel];
  const totalDataBytes = info[2] * info[3] + info[4] * info[5];
  const countBits = version <= 9 ? 8 : 16;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  // Byte mode indicator: 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);
  // Terminator up to 4 zero bits
  const maxBits = totalDataBytes * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);
  // Pad codewords 0xEC, 0x11
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }
  const dataCodewords = new Uint8Array(totalDataBytes);
  for (let i = 0; i < totalDataBytes; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    dataCodewords[i] = val;
  }
  // Split into RS blocks and interleave
  const [, ecPerBlock, g1Count, g1Data, g2Count, g2Data] = info;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i++) {
    const blk = dataCodewords.slice(offset, offset + g1Data);
    offset += g1Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEC(blk, ecPerBlock));
  }
  for (let i = 0; i < g2Count; i++) {
    const blk = dataCodewords.slice(offset, offset + g2Data);
    offset += g2Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEC(blk, ecPerBlock));
  }
  const result = [];
  const maxDataLen = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) result.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) {
      if (i < blk.length) result.push(blk[i]);
    }
  }
  return new Uint8Array(result);
}

function buildMatrix(version, ecLevel, codewords) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Int8Array(size)); // 0/1
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    }
  };

  // Finder patterns + separators
  const drawFinder = (cr, cc) => {
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const r = cr + dr, c = cc + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        setFunc(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(3, size - 4);
  drawFinder(size - 4, 3);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const aligns = ALIGNMENT_POSITIONS[version];
  for (const ar of aligns) {
    for (const ac of aligns) {
      if (isFunc[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(ar + dr, ac + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = size - 8; i < size; i++) {
    setFunc(8, i, 0);
    setFunc(i, 8, 0);
  }
  setFunc(size - 8, 8, 1); // Dark module

  // Reserve version info for version >= 7
  if (version >= 7) {
    const vbits = getVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vbits >> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data bits in zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          modules[r][c] = bit;
        }
      }
    }
  }

  // Evaluate all 8 masks and pick lowest penalty
  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r, c) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  ];

  const applyFormat = (mat, mask) => {
    const fbits = getFormatBits(ecLevel, mask);
    // Around top-left
    const coords1 = [
      [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],
      [7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (fbits >> (14 - i)) & 1;
      mat[coords1[i][0]][coords1[i][1]] = bit;
    }
    // Bottom-left and top-right
    for (let i = 0; i < 7; i++) {
      mat[size - 1 - i][8] = (fbits >> (14 - i)) & 1;
    }
    for (let i = 7; i < 15; i++) {
      mat[8][size - 15 + i] = (fbits >> (14 - i)) & 1;
    }
  };

  const calcPenalty = (mat) => {
    let pen = 0;
    // Rule 1: adjacent runs >= 5
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (mat[r][c] === mat[r][c - 1]) {
          run++;
          if (run === 5) pen += 3;
          else if (run > 5) pen += 1;
        } else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (mat[r][c] === mat[r - 1][c]) {
          run++;
          if (run === 5) pen += 3;
          else if (run > 5) pen += 1;
        } else run = 1;
      }
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mat[r][c];
        if (v === mat[r][c+1] && v === mat[r+1][c] && v === mat[r+1][c+1]) pen += 3;
      }
    }
    // Rule 4: dark ratio
    let dark = 0;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += mat[r][c];
    const pct = (dark * 100) / (size * size);
    pen += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return pen;
  };

  let bestMask = 0;
  let bestPen = Infinity;
  let bestMat = null;

  for (let m = 0; m < 8; m++) {
    const candidate = modules.map((row, r) => {
      const copy = new Int8Array(row);
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskFn[m](r, c)) copy[c] ^= 1;
      }
      return copy;
    });
    applyFormat(candidate, m);
    const p = calcPenalty(candidate);
    if (p < bestPen) {
      bestPen = p;
      bestMask = m;
      bestMat = candidate;
    }
  }

  return { version, size, ecLevel, mask: bestMask, modules: bestMat };
}

/**
 * Generates a QR Code matrix from text/URL.
 */
export function generateQR(text, ecLevel = 'M') {
  const bytes = new TextEncoder().encode(text || 'https://example.com');
  const version = chooseVersion(bytes.length, ecLevel);
  const codewords = encodeDataCodewords(bytes, version, ecLevel);
  return buildMatrix(version, ecLevel, codewords);
}

/**
 * Washi (Handmade Paper) URL Cleaner & Shortener
 * Removes tracking query params like ?utm_source=qr, ?igsh=..., ?r=nametag
 * and normalizes Instagram URLs so QR code module density drops dramatically.
 */
export function optimizeUrlForWashi(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { original: '', optimized: '', savedChars: 0, instagramHandle: '' };

  let optimized = trimmed;
  let instagramHandle = '';

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    const removeKeys = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'igsh', 'igshid', 'r', 'hl', 'fbclid', 'gclid', 'si', 'ref'
    ];
    for (const k of removeKeys) u.searchParams.delete(k);

    // Detect Instagram URL and normalize
    if (/(^|\.)instagram\.com$/i.test(u.hostname)) {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 1 && !['p', 'reel', 'stories', 'explore'].includes(parts[0])) {
        instagramHandle = parts[0];
        optimized = `https://instagram.com/${parts[0]}`;
      } else {
        u.hostname = 'instagram.com';
        optimized = u.toString().replace(/\/$/, '');
      }
    } else {
      optimized = u.toString().replace(/\/$/, '');
    }
  } catch {
    // Keep as-is if not a valid URL
    optimized = trimmed;
  }

  return {
    original: trimmed,
    optimized,
    savedChars: Math.max(0, trimmed.length - optimized.length),
    instagramHandle
  };
}

/**
 * Evaluates physical print readability on textured handmade washi paper.
 * Based on real print feedback: ~0.20mm modules fail on washi; >=0.42mm is reliable.
 */
export function evaluateWashiReadability(qrSizeModules, printSizeMm, quietZoneModules = 2) {
  const totalModules = qrSizeModules + quietZoneModules * 2;
  const moduleMm = printSizeMm / totalModules;
  let status = 'ok';
  let label = '手すき紙でも読取OK（安心）';
  let advice = '凹凸のある手すき和紙でも潰れにくい十分なドットサイズです。';

  if (moduleMm < 0.30) {
    status = 'danger';
    label = '手すき紙で潰れる危険（要調整）';
    advice = `1マスが ${moduleMm.toFixed(2)}mm と細かすぎます。URL短縮・誤り訂正L・またはサイズを ${Math.ceil(totalModules * 0.42)}mm 以上に拡大してください。`;
  } else if (moduleMm < 0.42) {
    status = 'warn';
    label = 'やや細かい（試し刷り推奨）';
    advice = `1マスが ${moduleMm.toFixed(2)}mm です。紙の凹凸が強い場合は ${Math.ceil(totalModules * 0.45)}mm 角以上にするとさらに確実です。`;
  }

  return {
    moduleMm: Number(moduleMm.toFixed(3)),
    totalModules,
    status,
    label,
    advice,
    recommendedMinMm: Math.ceil(totalModules * 0.42)
  };
}

/**
 * Renders a Washi-optimized QR code (with optional Instagram icon + @handle label) onto a Canvas 2D context.
 */
export function drawWashiQROnCanvas(ctx, options) {
  const {
    url,
    ecLevel = 'M',
    x = 0,
    y = 0,
    widthPx = 300,
    fgColor = '#1a1a1a',
    bgColor = '#ffffff', // null or 'transparent' for transparent
    quietZone = 2,
    showIgLabel = false,
    igHandle = '',
    customLabel = ''
  } = options;

  const qr = generateQR(url, ecLevel);
  const labelText = customLabel || (igHandle ? `@${igHandle.replace(/^@/, '')}` : '');
  const hasLabel = Boolean(showIgLabel || labelText);
  const labelHeightPx = hasLabel ? Math.round(widthPx * 0.22) : 0;
  const totalHeightPx = widthPx + labelHeightPx;

  ctx.save();
  if (bgColor && bgColor !== 'transparent') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, widthPx, totalHeightPx);
  }

  const totalMods = qr.size + quietZone * 2;
  const cell = widthPx / totalMods;
  ctx.fillStyle = fgColor;

  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        // Slight +0.02 overlap avoids subpixel hairline gaps when scaled
        ctx.fillRect(
          x + (c + quietZone) * cell,
          y + (r + quietZone) * cell,
          cell + 0.25,
          cell + 0.25
        );
      }
    }
  }

  if (hasLabel) {
    const centerY = y + widthPx + labelHeightPx * 0.45;
    const fontSize = Math.max(10, Math.round(widthPx * 0.105));
    ctx.font = `700 ${fontSize}px "Noto Sans JP", "Hiragino Kaku Gothic ProN", sans-serif`;
    ctx.fillStyle = fgColor;
    ctx.textBaseline = 'middle';

    const iconSize = showIgLabel ? Math.round(fontSize * 1.05) : 0;
    const gap = showIgLabel && labelText ? Math.round(fontSize * 0.3) : 0;
    const textW = labelText ? ctx.measureText(labelText).width : 0;
    const totalW = iconSize + gap + textW;
    let curX = x + (widthPx - totalW) / 2;

    if (showIgLabel) {
      // Crisp vector Instagram camera icon
      const ix = curX;
      const iy = centerY - iconSize / 2;
      const r = iconSize * 0.24;
      const lw = Math.max(1.2, iconSize * 0.1);
      ctx.strokeStyle = fgColor;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(ix + r, iy);
      ctx.lineTo(ix + iconSize - r, iy);
      ctx.quadraticCurveTo(ix + iconSize, iy, ix + iconSize, iy + r);
      ctx.lineTo(ix + iconSize, iy + iconSize - r);
      ctx.quadraticCurveTo(ix + iconSize, iy + iconSize, ix + iconSize - r, iy + iconSize);
      ctx.lineTo(ix + r, iy + iconSize);
      ctx.quadraticCurveTo(ix, iy + iconSize, ix, iy + iconSize - r);
      ctx.lineTo(ix, iy + r);
      ctx.quadraticCurveTo(ix, iy, ix + r, iy);
      ctx.closePath();
      ctx.stroke();

      // Inner lens circle
      ctx.beginPath();
      ctx.arc(ix + iconSize / 2, iy + iconSize / 2, iconSize * 0.23, 0, Math.PI * 2);
      ctx.stroke();

      // Top-right dot
      ctx.fillStyle = fgColor;
      ctx.beginPath();
      ctx.arc(ix + iconSize * 0.74, iy + iconSize * 0.26, iconSize * 0.075, 0, Math.PI * 2);
      ctx.fill();

      curX += iconSize + gap;
    }

    if (labelText) {
      ctx.textAlign = 'left';
      ctx.fillText(labelText, curX, centerY + 0.5);
    }
  }

  ctx.restore();
  return { qr, totalHeightPx };
}
