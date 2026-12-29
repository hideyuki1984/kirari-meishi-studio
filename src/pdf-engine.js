/**
 * PCM-15N (新カット機) 10-Up Business Card PDF Imposition Engine
 * Pure JavaScript PDF 1.4 generator (zero external dependencies).
 *
 * Exact coordinates verified from official templates:
 * - PCM-15N_SIDE A_2-1_PM2_ABmode2_K cutmark_MEISHI_55x91.ai
 * - アドバンス_新カット_10丁横.ai (A4 Portrait 210x297mm)
 * - アドバンス_新カット_10丁タテ.ai / 両面ウラ.ai (A4 Landscape 297x210mm)
 */

export const MM_TO_PT = 72 / 25.4;

export const PCM15N_SPECS = {
  // 10丁 横型（A4縦 210x297mm、名刺 91x55mm、2列x5行）
  yoko: {
    id: 'yoko',
    label: '新カット_10丁横（A4縦・横型名刺 91×55mm）',
    pageW: 210.0,
    pageH: 297.0,
    cardW: 91.0,
    cardH: 55.0,
    // Left column x=9, right column x=110 (center gutter 10mm)
    // Rows from top to bottom in PDF bottom-left origin: 235, 178, 121, 64, 7 (row pitch 57mm, gutter 2mm)
    slots: [
      { col: 0, row: 0, x: 9.0,   y: 235.0 },
      { col: 1, row: 0, x: 110.0, y: 235.0 },
      { col: 0, row: 1, x: 9.0,   y: 178.0 },
      { col: 1, row: 1, x: 110.0, y: 178.0 },
      { col: 0, row: 2, x: 9.0,   y: 121.0 },
      { col: 1, row: 2, x: 110.0, y: 121.0 },
      { col: 0, row: 3, x: 9.0,   y: 64.0  },
      { col: 1, row: 3, x: 110.0, y: 64.0  },
      { col: 0, row: 4, x: 9.0,   y: 7.0   },
      { col: 1, row: 4, x: 110.0, y: 7.0   }
    ],
    // Optical sensor black square (6x6mm) at top center: x=102..108, y=284..290 (7mm from top edge)
    cutMark: { x: 102.0, y: 284.0, w: 6.0, h: 6.0 },
    // Center guide line (17mm) directly below cut mark
    centerLine: { x1: 105.0, y1: 267.0, x2: 105.0, y2: 284.0 }
  },

  // 10丁 タテ型（A4横 297x210mm、名刺 55x91mm、5列x2行）
  tate: {
    id: 'tate',
    label: '新カット_10丁タテ（A4横・縦型名刺 55×91mm）',
    pageW: 297.0,
    pageH: 210.0,
    cardW: 55.0,
    cardH: 91.0,
    // Columns left to right: 7, 64, 121, 178, 235 (pitch 57mm, gutter 2mm)
    // Rows: top y=110, bottom y=9 (center gutter 10mm)
    slots: [
      { col: 0, row: 0, x: 7.0,   y: 110.0 },
      { col: 1, row: 0, x: 64.0,  y: 110.0 },
      { col: 2, row: 0, x: 121.0, y: 110.0 },
      { col: 3, row: 0, x: 178.0, y: 110.0 },
      { col: 4, row: 0, x: 235.0, y: 110.0 },
      { col: 0, row: 1, x: 7.0,   y: 9.0   },
      { col: 1, row: 1, x: 64.0,  y: 9.0   },
      { col: 2, row: 1, x: 121.0, y: 9.0   },
      { col: 3, row: 1, x: 178.0, y: 9.0   },
      { col: 4, row: 1, x: 235.0, y: 9.0   }
    ],
    // Optical sensor black square (6x6mm) at right center: x=284..290, y=102..108
    cutMark: { x: 284.0, y: 102.0, w: 6.0, h: 6.0 },
    centerLine: { x1: 267.0, y1: 105.0, x2: 284.0, y2: 105.0 }
  }
};

/**
 * Computes per-side bleed in mm for a given slot obeying PCM-15N rules:
 * - Between adjacent cards separated by 2mm gutter, bleed must not exceed 1.0mm.
 * - Next to the cut mark (■) / center gutter, max 1.0mm bleed so it never collides with sensor.
 * - 'none' => 0mm all sides
 * - '1mm' => 1.0mm all sides (standard safe bleed)
 * - 'pro' => 2.0mm outer/safe edges, 1.0mm gutter & cut-mark edges (matches Ota-san's exact rule)
 */
export function getSlotBleed(orientation, slot, bleedMode = '1mm') {
  if (bleedMode === 'none') return { top: 0, right: 0, bottom: 0, left: 0 };
  if (bleedMode === '1mm') return { top: 1.0, right: 1.0, bottom: 1.0, left: 1.0 };

  // 'pro' mode: 2mm outer edges, 1mm between 2mm-gutter cards and near cutmark ■
  if (orientation === 'yoko') {
    return {
      top: slot.row === 0 ? 2.0 : 1.0,
      bottom: slot.row === 4 ? 2.0 : 1.0,
      left: slot.col === 0 ? 2.0 : 1.0,
      right: slot.col === 1 ? 2.0 : 1.0
    };
  } else {
    return {
      left: slot.col === 0 ? 2.0 : 1.0,
      right: slot.col === 4 ? 2.0 : 1.0,
      top: slot.row === 0 ? 2.0 : 1.0,
      bottom: slot.row === 1 ? 2.0 : 1.0
    };
  }
}

function base64ToUint8Array(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  let binStr;
  if (typeof atob === 'function') {
    binStr = atob(b64);
  } else {
    return Uint8Array.from(Buffer.from(b64, 'base64'));
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return bytes;
}

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function strBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/**
 * Generates a single-page or multi-page (e.g. Front + Back) A4 10-Up PCM-15N Print PDF.
 *
 * @param {Array<Object>} pages - Array of page specs:
 *   {
 *     orientation: 'yoko' | 'tate',
 *     jpegBytes: Uint8Array | null,     // JPEG bytes of 1 card (including sourceBleedMm on all 4 sides)
 *     jpegDataUrl: string | null,       // Alternative to jpegBytes
 *     imgWidthPx: number,
 *     imgHeightPx: number,
 *     sourceBleedMm: number,            // Bleed baked into the card image on all 4 sides (e.g. 2.0 or 0)
 *     bleedMode: 'none' | '1mm' | 'pro',
 *     showCutMark: boolean,             // PCM-15N black 6x6mm sensor square ■
 *     cutMarkSide: 'default' | 'opposite', // For tate front/back switching if needed
 *     showCenterLine: boolean,          // 17mm black center helper line
 *     showCardBorder: boolean,          // Thin 0.25pt trim frame (枠あり/枠なし)
 *     offsetXmm: number,                // Printer calibration X shift in mm
 *     offsetYmm: number                 // Printer calibration Y shift in mm
 *   }
 * @returns {Uint8Array} Valid PDF 1.4 binary ready to save/print
 */
export function buildTenUpPdf(pages) {
  const objects = []; // 1-indexed via objects[id - 1]
  const addObj = (bytes) => {
    objects.push(bytes);
    return objects.length;
  };

  // Reserve 1: Catalog, 2: Pages
  addObj(null);
  addObj(null);

  const pageObjIds = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const p = pages[pIdx];
    const spec = PCM15N_SPECS[p.orientation || 'yoko'];
    const jpeg = p.jpegBytes || base64ToUint8Array(p.jpegDataUrl);
    const imgW = p.imgWidthPx;
    const imgH = p.imgHeightPx;
    const srcBleed = p.sourceBleedMm ?? 0;
    const bleedMode = p.bleedMode || '1mm';
    const offX = Number(p.offsetXmm || 0);
    const offY = Number(p.offsetYmm || 0);

    // Image XObject
    const imgHeader = strBytes(
      `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`
    );
    const imgFooter = strBytes(`\nendstream`);
    const imgObjId = addObj(concatBytes([imgHeader, jpeg, imgFooter]));

    // Build page content stream
    const ops = [];
    const pt = (mm) => (mm * MM_TO_PT).toFixed(3);

    // Draw each of the 10 card slots
    for (const slot of spec.slots) {
      const b = getSlotBleed(spec.id, slot, bleedMode);
      const cx = slot.x + offX;
      const cy = slot.y + offY;

      // Clip rectangle = trim box expanded by allowed slot bleed
      const clipX = cx - b.left;
      const clipY = cy - b.bottom;
      const clipW = spec.cardW + b.left + b.right;
      const clipH = spec.cardH + b.bottom + b.top;

      // Image draw box: if source image has srcBleed baked in, map trim to trim;
      // if source image has NO bleed (e.g. customer supplied exact 91x55mm image) and bleed is requested,
      // gently scale image to cover clip box so there is no white edge gap!
      let drawX, drawY, drawW, drawH;
      if (srcBleed > 0) {
        drawX = cx - srcBleed;
        drawY = cy - srcBleed;
        drawW = spec.cardW + srcBleed * 2;
        drawH = spec.cardH + srcBleed * 2;
      } else {
        // Stretch-cover symmetrically by max bleed so center stays aligned
        const maxB = Math.max(b.top, b.bottom, b.left, b.right);
        drawX = cx - maxB;
        drawY = cy - maxB;
        drawW = spec.cardW + maxB * 2;
        drawH = spec.cardH + maxB * 2;
      }

      ops.push('q');
      ops.push(`${pt(clipX)} ${pt(clipY)} ${pt(clipW)} ${pt(clipH)} re W n`);
      if (p.rotate180) {
        ops.push(`-${pt(drawW)} 0 0 -${pt(drawH)} ${pt(drawX + drawW)} ${pt(drawY + drawH)} cm`);
      } else {
        ops.push(`${pt(drawW)} 0 0 ${pt(drawH)} ${pt(drawX)} ${pt(drawY)} cm`);
      }
      ops.push('/Im0 Do');
      ops.push('Q');

      // Optional trim border (枠あり / 枠なし)
      if (p.showCardBorder) {
        ops.push('q');
        ops.push('0.45 G 0.35 w');
        ops.push(`${pt(cx)} ${pt(cy)} ${pt(spec.cardW)} ${pt(spec.cardH)} re S`);
        ops.push('Q');
      }
    }

    // PCM-15N Cut Mark (■ 6x6mm solid black)
    if (p.showCutMark !== false) {
      let cm = { ...spec.cutMark };
      let cl = { ...spec.centerLine };
      if (p.cutMarkSide === 'opposite') {
        if (spec.id === 'yoko') {
          cm.y = 7.0;
          cl = { x1: 105.0, y1: 13.0, x2: 105.0, y2: 30.0 };
        } else {
          cm.x = 7.0;
          cl = { x1: 13.0, y1: 105.0, x2: 30.0, y2: 105.0 };
        }
      }
      ops.push('q');
      ops.push('0 g'); // 100% K black
      ops.push(`${pt(cm.x + offX)} ${pt(cm.y + offY)} ${pt(cm.w)} ${pt(cm.h)} re f`);
      if (p.showCenterLine) {
        ops.push('0 G 0.7 w');
        ops.push(`${pt(cl.x1 + offX)} ${pt(cl.y1 + offY)} m ${pt(cl.x2 + offX)} ${pt(cl.y2 + offY)} l S`);
      }
      ops.push('Q');
    }

    const contentStr = ops.join('\n');
    const contentBytes = strBytes(contentStr);
    const contentObjId = addObj(
      concatBytes([
        strBytes(`<< /Length ${contentBytes.length} >>\nstream\n`),
        contentBytes,
        strBytes(`\nendstream`)
      ])
    );

    const pageWpt = (spec.pageW * MM_TO_PT).toFixed(3);
    const pageHpt = (spec.pageH * MM_TO_PT).toFixed(3);
    const pageObjId = addObj(
      strBytes(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWpt} ${pageHpt}] ` +
        `/Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`
      )
    );
    pageObjIds.push(pageObjId);
  }

  // Fill Catalog (1) and Pages (2)
  objects[0] = strBytes(`<< /Type /Catalog /Pages 2 0 R >>`);
  objects[1] = strBytes(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`
  );

  // Assemble PDF with xref table
  const chunks = [];
  const header = strBytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  chunks.push(header);
  let byteOffset = header.length;

  const offsets = [0]; // obj 0 free
  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteOffset);
    const prefix = strBytes(`${i + 1} 0 obj\n`);
    const suffix = strBytes(`\nendobj\n`);
    chunks.push(prefix, objects[i], suffix);
    byteOffset += prefix.length + objects[i].length + suffix.length;
  }

  const xrefStart = byteOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`;

  chunks.push(strBytes(xrefLines.join('') + trailer));
  return concatBytes(chunks);
}

/**
 * Extracts the largest embedded JPEG (/DCTDecode) image from a single-page PDF file
 * completely offline (fallback when pdf.js is unavailable).
 */
export function extractEmbeddedJpegFromPdf(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  // Find all JPEG SOI (FF D8 FF) ... EOI (FF D9) inside PDF streams
  let best = null;
  for (let i = 0; i < bytes.length - 4; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      // Scan forward for matching EOI followed by whitespace/endstream
      for (let j = i + 100; j < bytes.length - 2; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          // Verify next few bytes contain endstream or newline+endstream
          let looksEnd = false;
          for (let k = j + 2; k < Math.min(bytes.length - 9, j + 16); k++) {
            if (
              bytes[k] === 0x65 && bytes[k + 1] === 0x6e && bytes[k + 2] === 0x64 &&
              bytes[k + 3] === 0x73 && bytes[k + 4] === 0x74 && bytes[k + 5] === 0x72
            ) {
              looksEnd = true;
              break;
            }
          }
          if (looksEnd) {
            const len = j + 2 - i;
            if (!best || len > best.length) {
              best = bytes.slice(i, j + 2);
            }
            i = j + 2;
            break;
          }
        }
      }
    }
  }
  return best;
}
