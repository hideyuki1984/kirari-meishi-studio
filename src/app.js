import { generateQR, optimizeUrlForWashi, evaluateWashiReadability, drawWashiQROnCanvas } from './qr-engine.js';
import { PCM15N_SPECS, getSlotBleed, buildTenUpPdf, extractEmbeddedJpegFromPdf } from './pdf-engine.js';
import { createDefaultCardData, inspectWashiQuality, renderCardToCanvas, removeWhiteBackground } from './card-renderer.js';
import { parseOrderTextOffline, analyzeCardImageWithGemini, analyzeCardImageViaServer } from './ai-engine.js';
import { CLIENT_CATEGORIES } from './presets.js';
import {
  cloudState, onCloudStateChange, initCloudSync, cloudFetchAll, cloudLogin, cloudLogout,
  loadTemplates, resetDefaultTemplatesAsync, saveTemplateAsync, deleteTemplateAsync,
  loadHistory, recordPrintJob, deleteHistoryItemAsync,
  loadGeminiKey, saveGeminiKey, loadPrinterCalib, savePrinterCalibAsync,
  exportAllDataJson, importAllDataJsonAsync
} from './storage.js';

const $ = (id) => document.getElementById(id);

const state = {
  activeTab: 'editor',
  activeSub: 'front',
  previewMode: 'both', // 'both' | 'front' | 'back'
  filterCat: 'all',
  searchQuery: '',
  activePresetId: null,
  card: createDefaultCardData(),
  refImageDataUrl: '',
  impose: { frontImg: null, backImg: null }
};

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ============================================================================
// PANE 1: Client Preset Library Sidebar
// ============================================================================
function renderCategoryPills() {
  const wrap = $('cat-pills');
  const all = loadTemplates();
  wrap.innerHTML = CLIENT_CATEGORIES.map((c) => {
    const cnt = c.id === 'all' ? all.length : all.filter((t) => t.group === c.id).length;
    const label = c.label.replace(/\s*\(\d+\)/, '');
    return `<button class="cat-pill ${state.filterCat === c.id ? 'active' : ''}" data-cat="${c.id}">${label} (${cnt})</button>`;
  }).join('');
  wrap.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.onclick = () => {
      state.filterCat = btn.dataset.cat;
      renderCategoryPills();
      renderPresetList();
    };
  });
}

function renderPresetList() {
  const list = loadTemplates();
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = list.filter((t) => {
    if (state.filterCat !== 'all' && t.group !== state.filterCat) return false;
    if (q) {
      const f = t.card?.front || {};
      const hay = `${t.name} ${t.card?.clientName || ''} ${f.company || ''} ${f.department || ''} ${f.name || ''} ${f.furigana || ''} ${f.title || ''} ${f.mobile || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const wrap = $('preset-list');
  if (filtered.length === 0) {
    wrap.innerHTML = `<div style="padding:20px; text-align:center; font-size:12px; color:var(--ink-3);">該当する案件がありません</div>`;
    return;
  }

  wrap.innerHTML = filtered.map((t) => {
    const sw = (t.swatch || [t.card.accentColor || '#222']).map((col) => `<span class="swatch-dot" style="background:${col}"></span>`).join('');
    const orient = t.card.orientation === 'tate' ? '10丁タテ' : '10丁横';
    const sides = t.card.hasBack ? '両面' : '片面';
    return `
      <button class="preset-item ${state.activePresetId === t.id ? 'active' : ''}" data-pid="${t.id}">
        <div class="preset-top">
          <span class="swatch-dots">${sw}</span>
          <span class="badge b-muted" style="font-size:10px;">${esc(t.badge || orient)}</span>
        </div>
        <div class="preset-name">${esc(t.name)}</div>
        <div class="preset-meta">
          <span>${orient}</span><span>・</span><span>${sides}</span><span>・</span><span>${t.card.showFrame ? '枠あり' : '枠なし'}</span>
        </div>
      </button>`;
  }).join('');

  wrap.querySelectorAll('.preset-item').forEach((btn) => {
    btn.onclick = () => selectPreset(btn.dataset.pid);
  });
}

function selectPreset(id) {
  const tpl = loadTemplates().find((t) => t.id === id);
  if (!tpl) return;
  state.activePresetId = tpl.id;
  state.card = structuredClone(tpl.card);
  $('active-preset-heading').textContent = tpl.name;
  renderPresetList();
  syncFormFromCard();
  renderStructuredBackEditor();
  renderPreviews();
}

// ============================================================================
// PANE 2: Structured Back-Side Editor (Advance / Yuzu / Manabi / Will / Free)
// ============================================================================
function ensureBackModeData(mode) {
  const b = state.card.back;
  b.mode = mode;
  if (mode === 'advance_group' && !Array.isArray(b.groups)) {
    b.groups = [
      { name: '有限会社アドバンス', color: '#d48817', items: ['介護事業', '企業主導型保育事業'] },
      { name: '株式会社トータルウィン', color: '#17a2b8', items: ['放課後等デイサービス', '児童発達支援事業', '就労支援事業', '教育研修事業', '人材事業'] },
      { name: '株式会社府中家具給食', color: '#e03c4b', items: ['給食／弁当製造', '配食'] },
      { name: 'コネクト協同組合', color: '#2c2a27', items: ['（技術実習管理団体）'] }
    ];
  } else if (mode === 'yuzu_directory' && !Array.isArray(b.sections)) {
    b.bandTitle = b.bandTitle || '事業所一覧';
    b.bandColor = b.bandColor || '#f3cf1d';
    b.sections = [
      {
        title: '株式会社ゆず', tagline: '介護・保育・医療・住まい複合事業',
        qrLabel: 'ホームページ、各事業所の詳細', qrUrl: 'https://yuzucco.com',
        items: [
          { tag: '介 護', text: 'GH / 小規模 / 看多機 / デイ' },
          { tag: '保 育', text: '企業主導型 / 病児' },
          { tag: '住まい', text: 'FREE HOUSE / 学生シェアハウス' },
          { tag: '医 療', text: '訪問看護' },
          { tag: '相 談', text: '居宅介護支援' },
          { tag: '交 流', text: '尾道のおばあちゃんとわたくしホテル' }
        ]
      },
      {
        title: '社会福祉法人ゆず', tagline: '地域に根ざした支援と子育ての拠点',
        qrLabel: '', qrUrl: 'https://yuzucco.com',
        items: [
          { tag: '介 護', text: '地域密着型介護 / ショートステイ / 自立支援型デイ' },
          { tag: '保 育', text: '認可型小規模保育事業' }
        ]
      }
    ];
  } else if (mode === 'manabi_classrooms' && !Array.isArray(b.classrooms)) {
    b.brandTitle = b.brandTitle || 'まなびのひろば';
    b.brandColor = b.brandColor || '#5cb83b';
    b.classrooms = [
      { name: '瀬戸教室', tags: ['放課後等デイサービス', '児童発達支援'], zip: '〒720-0836', address: '福山市瀬戸町大字長和 2713-1', tel: 'TEL：084-959-5918', fax: 'FAX：084-971-5125' }
    ];
  } else if (mode === 'will_navy' && !Array.isArray(b.badges)) {
    b.hiraganaName = b.hiraganaName || 'かんご はなこ';
    b.bigPhone = b.bigPhone || '0847-40-3026';
    b.badges = ['小児対応', '土日祝定期訪問対応', '24時間365日の訪問看護'];
    b.careScope = b.careScope || '看取り・がん・小児・精神・難病対応';
    b.officeNumber = b.officeNumber || '事業所番号 3461591160';
  }
}

function renderStructuredBackEditor() {
  const b = state.card.back;
  const mode = b.mode || 'free';
  $('b-mode').value = mode;
  const mount = $('structured-back-editor');

  if (mode === 'advance_group') {
    ensureBackModeData('advance_group');
    mount.innerHTML = `
      <div class="sec-label"><span>アドバンスグループ 法人ブロック（1社ずつ編集・追加）</span><button id="btn-adv-add-grp" class="btn btn-soft btn-xs">+ 法人を追加</button></div>
      ${b.groups.map((g, gi) => `
        <div class="struct-block" style="border-left:4px solid ${esc(g.color || '#333')};">
          <div class="struct-block-head">
            <div class="row" style="flex:1;">
              <input type="color" value="${esc(g.color || '#333333')}" data-adv-col="${gi}" />
              <input type="text" value="${esc(g.name)}" data-adv-name="${gi}" style="flex:1; font-weight:700;" placeholder="法人名" />
            </div>
            <button class="btn btn-ghost btn-xs" data-adv-delgrp="${gi}">削除</button>
          </div>
          ${(g.items || []).map((it, ii) => `
            <div class="struct-bullet-row">
              <input type="text" value="${esc(it)}" data-adv-item="${gi}:${ii}" placeholder="事業内容（例: 介護事業）" />
              <button class="btn btn-ghost btn-xs" data-adv-delitem="${gi}:${ii}">×</button>
            </div>
          `).join('')}
          <button class="btn btn-ghost btn-xs" data-adv-additem="${gi}" style="margin-top:4px;">+ 事業項目を追加</button>
        </div>
      `).join('')}
      <div class="sec-label"><span>右下QRコード（削除・変更ワンクリック）</span></div>
      <div class="fgrid">
        <div class="fld span-2"><label class="chk"><input id="adv-qr-on" type="checkbox" ${b.qrEnabled ? 'checked' : ''} /> ウラ面QRを表示する（不要時はOFF）</label></div>
        <div class="fld"><label>QRコードURL</label><input id="adv-qr-url" type="url" value="${esc(b.qrUrl || '')}" /></div>
        <div class="fld"><label>QRサイズ（mm角）</label><input id="adv-qr-size" type="number" min="10" max="22" value="${b.qrSizeMm || 14}" /></div>
      </div>
    `;

    $('btn-adv-add-grp').onclick = () => { b.groups.push({ name: '新規法人名', color: '#2c2a27', items: ['新規事業'] }); renderStructuredBackEditor(); renderPreviews(); };
    mount.querySelectorAll('[data-adv-col]').forEach((el) => el.oninput = () => { b.groups[el.dataset.advCol].color = el.value; el.closest('.struct-block').style.borderLeftColor = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-adv-name]').forEach((el) => el.oninput = () => { b.groups[el.dataset.advName].name = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-adv-delgrp]').forEach((el) => el.onclick = () => { b.groups.splice(Number(el.dataset.advDelgrp), 1); renderStructuredBackEditor(); renderPreviews(); });
    mount.querySelectorAll('[data-adv-item]').forEach((el) => el.oninput = () => { const [gi, ii] = el.dataset.advItem.split(':').map(Number); b.groups[gi].items[ii] = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-adv-delitem]').forEach((el) => el.onclick = () => { const [gi, ii] = el.dataset.advDelitem.split(':').map(Number); b.groups[gi].items.splice(ii, 1); renderStructuredBackEditor(); renderPreviews(); });
    mount.querySelectorAll('[data-adv-additem]').forEach((el) => el.onclick = () => { b.groups[Number(el.dataset.advAdditem)].items.push(''); renderStructuredBackEditor(); renderPreviews(); });
    $('adv-qr-on').onchange = () => { b.qrEnabled = $('adv-qr-on').checked; renderPreviews(); };
    $('adv-qr-url').oninput = () => { b.qrUrl = $('adv-qr-url').value; renderPreviews(); };
    $('adv-qr-size').oninput = () => { b.qrSizeMm = Number($('adv-qr-size').value || 14); renderPreviews(); };

  } else if (mode === 'yuzu_directory') {
    ensureBackModeData('yuzu_directory');
    mount.innerHTML = `
      <div class="fgrid" style="margin-bottom:10px;">
        <div class="fld"><label>帯タイトル</label><input id="yz-band-title" type="text" value="${esc(b.bandTitle || '事業所一覧')}" /></div>
        <div class="fld"><label>帯・バッジカラー（ゆずイエロー）</label><input id="yz-band-col" type="color" value="${esc(b.bandColor || '#f3cf1d')}" /></div>
      </div>
      ${b.sections.map((sec, si) => `
        <div class="struct-block" style="border-left:4px solid ${esc(b.bandColor || '#f3cf1d')};">
          <div class="struct-block-head">
            <strong style="font-size:12.5px;">セクション ${si + 1}：${esc(sec.title)}</strong>
          </div>
          <div class="fgrid" style="margin-bottom:8px;">
            <div class="fld"><label>法人見出し</label><input type="text" value="${esc(sec.title)}" data-yz-title="${si}" /></div>
            <div class="fld"><label>黄色ピルキャッチ</label><input type="text" value="${esc(sec.tagline)}" data-yz-tag="${si}" /></div>
          </div>
          <div style="font-size:11px; color:var(--ink-3); margin-bottom:4px;">カテゴリバッジ ＋ 事業内容リスト</div>
          ${(sec.items || []).map((it, ii) => `
            <div class="struct-row">
              <input type="text" value="${esc(it.tag)}" data-yz-itag="${si}:${ii}" placeholder="例: 介 護" style="font-weight:700; text-align:center;" />
              <input type="text" value="${esc(it.text)}" data-yz-itxt="${si}:${ii}" placeholder="事業内容" />
              <button class="btn btn-ghost btn-xs" data-yz-idel="${si}:${ii}">×</button>
            </div>
          `).join('')}
          <button class="btn btn-ghost btn-xs" data-yz-iadd="${si}" style="margin:4px 0 8px;">+ 事業行を追加</button>
          <div class="fgrid">
            <div class="fld"><label>QRコードURL（空欄で非表示）</label><input type="url" value="${esc(sec.qrUrl || '')}" data-yz-qrurl="${si}" /></div>
            <div class="fld"><label>QR上ラベル</label><input type="text" value="${esc(sec.qrLabel || '')}" data-yz-qrlbl="${si}" /></div>
          </div>
        </div>
      `).join('')}
    `;

    $('yz-band-title').oninput = () => { b.bandTitle = $('yz-band-title').value; renderPreviews(); };
    $('yz-band-col').oninput = () => { b.bandColor = $('yz-band-col').value; renderPreviews(); };
    mount.querySelectorAll('[data-yz-title]').forEach((el) => el.oninput = () => { b.sections[el.dataset.yzTitle].title = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-yz-tag]').forEach((el) => el.oninput = () => { b.sections[el.dataset.yzTag].tagline = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-yz-itag]').forEach((el) => el.oninput = () => { const [si, ii] = el.dataset.yzItag.split(':').map(Number); b.sections[si].items[ii].tag = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-yz-itxt]').forEach((el) => el.oninput = () => { const [si, ii] = el.dataset.yzItxt.split(':').map(Number); b.sections[si].items[ii].text = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-yz-idel]').forEach((el) => el.onclick = () => { const [si, ii] = el.dataset.yzIdel.split(':').map(Number); b.sections[si].items.splice(ii, 1); renderStructuredBackEditor(); renderPreviews(); });
    mount.querySelectorAll('[data-yz-iadd]').forEach((el) => el.onclick = () => { b.sections[Number(el.dataset.yzIadd)].items.push({ tag: '新 規', text: '' }); renderStructuredBackEditor(); renderPreviews(); });
    mount.querySelectorAll('[data-yz-qrurl]').forEach((el) => el.oninput = () => { b.sections[el.dataset.yzQrurl].qrUrl = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-yz-qrlbl]').forEach((el) => el.oninput = () => { b.sections[el.dataset.yzQrlbl].qrLabel = el.value; renderPreviews(); });

  } else if (mode === 'manabi_classrooms') {
    ensureBackModeData('manabi_classrooms');
    mount.innerHTML = `
      <div class="fgrid" style="margin-bottom:10px;">
        <div class="fld"><label>上部ブランド見出し</label><input id="mn-title" type="text" value="${esc(b.brandTitle || 'まなびのひろば')}" /></div>
        <div class="fld"><label>テーマカラー</label><input id="mn-col" type="color" value="${esc(b.brandColor || '#5cb83b')}" /></div>
      </div>
      ${b.classrooms.map((cr, ci) => `
        <div class="struct-block" style="border-left:4px solid ${esc(b.brandColor || '#5cb83b')};">
          <div class="struct-block-head">
            <input type="text" value="${esc(cr.name)}" data-mn-name="${ci}" style="font-weight:700; max-width:160px;" />
            <button class="btn btn-ghost btn-xs" data-mn-del="${ci}">削除</button>
          </div>
          <div class="fgrid">
            <div class="fld span-2"><label>タグ（カンマ区切り）</label><input type="text" value="${esc((cr.tags || []).join(', '))}" data-mn-tags="${ci}" /></div>
            <div class="fld"><label>郵便番号</label><input type="text" value="${esc(cr.zip || '')}" data-mn-zip="${ci}" /></div>
            <div class="fld"><label>住所</label><input type="text" value="${esc(cr.address || '')}" data-mn-addr="${ci}" /></div>
            <div class="fld"><label>TEL</label><input type="text" value="${esc(cr.tel || '')}" data-mn-tel="${ci}" /></div>
            <div class="fld"><label>FAX</label><input type="text" value="${esc(cr.fax || '')}" data-mn-fax="${ci}" /></div>
          </div>
        </div>
      `).join('')}
      <button id="btn-mn-add" class="btn btn-soft btn-xs">+ 教室を追加</button>
    `;
    $('mn-title').oninput = () => { b.brandTitle = $('mn-title').value; renderPreviews(); };
    $('mn-col').oninput = () => { b.brandColor = $('mn-col').value; renderPreviews(); };
    $('btn-mn-add').onclick = () => { b.classrooms.push({ name: '新規教室', tags: ['放課後等デイサービス'], zip: '〒720-0000', address: '', tel: 'TEL：', fax: 'FAX：' }); renderStructuredBackEditor(); renderPreviews(); };
    mount.querySelectorAll('[data-mn-name]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnName].name = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-mn-tags]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnTags].tags = el.value.split(',').map((s) => s.trim()).filter(Boolean); renderPreviews(); });
    mount.querySelectorAll('[data-mn-zip]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnZip].zip = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-mn-addr]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnAddr].address = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-mn-tel]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnTel].tel = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-mn-fax]').forEach((el) => el.oninput = () => { b.classrooms[el.dataset.mnFax].fax = el.value; renderPreviews(); });
    mount.querySelectorAll('[data-mn-del]').forEach((el) => el.onclick = () => { b.classrooms.splice(Number(el.dataset.mnDel), 1); renderStructuredBackEditor(); renderPreviews(); });

  } else if (mode === 'will_navy') {
    ensureBackModeData('will_navy');
    mount.innerHTML = `
      <div class="struct-block" style="border-left:4px solid #1e2a4a;">
        <div class="fgrid">
          <div class="fld span-2"><label>事業所名見出し</label><input id="wl-head" type="text" value="${esc(b.heading || '')}" /></div>
          <div class="fld"><label>大きく表示するひらがな氏名</label><input id="wl-hira" type="text" value="${esc(b.hiraganaName || '')}" /></div>
          <div class="fld"><label>大きく表示する電話番号</label><input id="wl-tel" type="text" value="${esc(b.bigPhone || '')}" /></div>
          <div class="fld span-2"><label>3つの丸バッジ（カンマ区切り）</label><input id="wl-badges" type="text" value="${esc((b.badges || []).join(', '))}" /></div>
          <div class="fld"><label>対応領域</label><input id="wl-scope" type="text" value="${esc(b.careScope || '')}" /></div>
          <div class="fld"><label>事業所番号</label><input id="wl-num" type="text" value="${esc(b.officeNumber || '')}" /></div>
        </div>
      </div>
    `;
    $('wl-head').oninput = () => { b.heading = $('wl-head').value; renderPreviews(); };
    $('wl-hira').oninput = () => { b.hiraganaName = $('wl-hira').value; renderPreviews(); };
    $('wl-tel').oninput = () => { b.bigPhone = $('wl-tel').value; renderPreviews(); };
    $('wl-badges').oninput = () => { b.badges = $('wl-badges').value.split(',').map((s) => s.trim()).filter(Boolean); renderPreviews(); };
    $('wl-scope').oninput = () => { b.careScope = $('wl-scope').value; renderPreviews(); };
    $('wl-num').oninput = () => { b.officeNumber = $('wl-num').value; renderPreviews(); };

  } else {
    // 'free' or 'akebono_dark'
    mount.innerHTML = `
      <div class="fgrid">
        <div class="fld span-2"><label>見出し</label><input id="fb-head" type="text" value="${esc(b.heading || '')}" /></div>
        <div class="fld span-2">
          <label>本文（改行可） <span id="lbl-fb-pt">${Number(b.bodyPt || 7.6).toFixed(1)}pt</span></label>
          <textarea id="fb-body" rows="5">${esc(b.body || '')}</textarea>
          <input id="fb-pt" type="range" min="5.5" max="11.0" step="0.2" value="${b.bodyPt || 7.6}" />
        </div>
        <div class="fld span-2"><label>下部フッター</label><input id="fb-foot" type="text" value="${esc(b.footer || '')}" /></div>
        <div class="fld span-2" style="padding-top:8px; border-top:1px solid var(--line);">
          <label class="chk"><input id="fb-qron" type="checkbox" ${b.qrEnabled ? 'checked' : ''} /> ウラ面に手すき紙QRコードを配置</label>
        </div>
        <div class="fld"><label>QRコードURL</label><input id="fb-qrurl" type="url" value="${esc(b.qrUrl || '')}" /></div>
        <div class="fld"><label>Instagramアカウント名</label><input id="fb-qrhdl" type="text" value="${esc(b.qrIgHandle || '')}" /></div>
        <div class="fld"><label>QRサイズ（mm角）</label><input id="fb-qrsz" type="number" min="11" max="26" value="${b.qrSizeMm || 17}" /></div>
        <div class="fld"><label>QR色</label><input id="fb-qrcol" type="color" value="${esc(b.qrColor || '#1f1e1c')}" /></div>
        <div class="row span-2">
          <label class="chk"><input id="fb-qrig" type="checkbox" ${b.qrShowIg ? 'checked' : ''} /> インスタアイコン付き</label>
          <label class="chk"><input id="fb-qrbg" type="checkbox" ${b.qrBgWhite ? 'checked' : ''} /> 白背景を敷く</label>
        </div>
      </div>
    `;
    $('fb-head').oninput = () => { b.heading = $('fb-head').value; renderPreviews(); };
    $('fb-body').oninput = () => { b.body = $('fb-body').value; renderPreviews(); };
    $('fb-pt').oninput = () => { b.bodyPt = Number($('fb-pt').value); $('lbl-fb-pt').textContent = `${b.bodyPt.toFixed(1)}pt`; renderPreviews(); };
    $('fb-foot').oninput = () => { b.footer = $('fb-foot').value; renderPreviews(); };
    $('fb-qron').onchange = () => { b.qrEnabled = $('fb-qron').checked; renderPreviews(); };
    $('fb-qrurl').oninput = () => { b.qrUrl = $('fb-qrurl').value; renderPreviews(); };
    $('fb-qrhdl').oninput = () => { b.qrIgHandle = $('fb-qrhdl').value; renderPreviews(); };
    $('fb-qrsz').oninput = () => { b.qrSizeMm = Number($('fb-qrsz').value || 17); renderPreviews(); };
    $('fb-qrcol').oninput = () => { b.qrColor = $('fb-qrcol').value; renderPreviews(); };
    $('fb-qrig').onchange = () => { b.qrShowIg = $('fb-qrig').checked; renderPreviews(); };
    $('fb-qrbg').onchange = () => { b.qrBgWhite = $('fb-qrbg').checked; renderPreviews(); };
  }
}

// ============================================================================
// Form Sync & Dual Live Previews
// ============================================================================
function syncFormFromCard() {
  const c = state.card, f = c.front;
  $('ed-projectName').value = c.projectName || '';
  $('ed-clientName').value = c.clientName || '';
  $('ed-orientation').value = c.orientation;
  $('ed-layout').value = c.layout;
  $('ed-washiMode').value = c.washiMode;
  $('ed-fontId').value = c.fontId;
  $('ed-textColor').value = c.textColor || '#222222';
  $('ed-accentColor').value = c.accentColor || '#b03e2e';
  $('ed-bgColor').value = c.bgColor || '#ffffff';
  $('ed-showAccentBar').checked = Boolean(c.showAccentBar);
  $('ed-showFrame').checked = Boolean(c.showFrame);
  $('ed-hasBack').checked = Boolean(c.hasBack);
  $('ed-backRotate180').checked = Boolean(c.backRotate180);

  for (const k of ['company', 'department', 'subDepartment', 'title', 'name', 'furigana', 'areaLabel', 'zip', 'officeNumber', 'address', 'tel', 'mobile', 'fax', 'email', 'web', 'note', 'englishAddress', 'qrUrl', 'qrIgHandle', 'qrColor']) {
    const el = $(`f-${k}`);
    if (el) el.value = f[k] ?? (k === 'qrColor' ? '#1f1e1c' : '');
  }
  $('f-companyPt').value = f.companyPt || 8.0; $('lbl-companyPt').textContent = `${Number(f.companyPt || 8).toFixed(1)}pt`;
  $('f-namePt').value = f.namePt || 15.0; $('lbl-namePt').textContent = `${Number(f.namePt || 15).toFixed(1)}pt`;
  $('f-metaPt').value = f.metaPt || 6.8; $('lbl-metaPt').textContent = `${Number(f.metaPt || 6.8).toFixed(1)}pt`;

  const hasLogo = Boolean(f.logoDataUrl);
  $('btn-logo-remove-bg').disabled = !hasLogo;
  $('btn-logo-clear').disabled = !hasLogo;
  $('logo-scale-wrap').style.display = hasLogo ? 'block' : 'none';
  $('f-logoScale').value = f.logoScale || 1.0;
  $('lbl-logoScale').textContent = `${Number(f.logoScale || 1).toFixed(2)}x`;

  $('f-qrEnabled').checked = Boolean(f.qrEnabled);
  $('f-qr-fields').style.display = f.qrEnabled ? 'grid' : 'none';
  $('f-qrSizeMm').value = f.qrSizeMm || 15;
  $('lbl-f-qrSizeMm').textContent = `${f.qrSizeMm || 15}mm`;
  $('f-qrShowIg').checked = Boolean(f.qrShowIg);
  $('f-qrBgWhite').checked = Boolean(f.qrBgWhite);
}

async function renderPreviews() {
  const c = state.card;
  const showTex = $('chk-washi-tex').checked;
  const showGuide = $('chk-safe-guide').checked;
  const pm = state.previewMode;
  const showFront = pm === 'both' || pm === 'front';
  const showBack = (pm === 'both' && c.hasBack) || pm === 'back';

  $('wrap-preview-front').style.display = showFront ? 'flex' : 'none';
  $('wrap-preview-back').style.display = showBack ? 'flex' : 'none';

  const dimLabel = c.orientation === 'tate' ? '55×91mm・10丁タテ' : '91×55mm・10丁横';
  $('cap-front').textContent = `オモテ面（${dimLabel}）`;
  $('cap-back').textContent = c.hasBack ? `ウラ面（共通面・${c.backRotate180 ? '印刷時180°反転' : '正立'}）` : 'ウラ面（現在OFF）';

  const previewDpi = pm === 'both' ? (c.orientation === 'tate' ? 96 : 110) : 175;
  if (showFront) {
    await renderCardToCanvas($('preview-front-canvas'), c, { side: 'front', dpi: previewDpi, showWashiPaper: showTex, showSafeGuides: showGuide });
  }
  if (showBack) {
    await renderCardToCanvas($('preview-back-canvas'), c, { side: 'back', dpi: previewDpi, showWashiPaper: showTex, showSafeGuides: showGuide });
  }

  // Front QR badge
  const fQrEl = $('f-qr-status');
  if (!c.front.qrEnabled || !c.front.qrUrl) {
    fQrEl.className = 'badge b-muted'; fQrEl.textContent = c.front.qrEnabled ? 'URL未入力' : 'OFF';
  } else {
    const opt = optimizeUrlForWashi(c.front.qrUrl);
    const ev = evaluateWashiReadability(generateQR(opt.optimized || c.front.qrUrl, 'M').size, Number(c.front.qrSizeMm || 15));
    fQrEl.className = `badge b-${ev.status}`; fQrEl.textContent = `${ev.moduleMm.toFixed(2)}mm ${ev.status === 'ok' ? '読取OK' : '要調整'}`;
  }

  // Combined Quality Bar (front + back)
  const wFront = inspectWashiQuality(c, 'front');
  const wBack = c.hasBack ? inspectWashiQuality(c, 'back') : [];
  const allW = [...wFront, ...wBack];
  const box = $('washi-quality-list');
  if (allW.length === 0) {
    box.innerHTML = `<div class="q-alert q-ok"><span>✓ <strong>手すき紙 品質チェックOK</strong>（文字サイズ・QR密度ともに安全基準内）</span></div>`;
  } else {
    box.innerHTML = allW.map((w) => `<div class="q-alert q-${w.level}"><span>${w.level === 'danger' ? '!' : '▲'} ${esc(w.message)}</span></div>`).join('');
  }
}

// ============================================================================
// PDF & Proof Exports
// ============================================================================
async function export10Up(mode = 'all') {
  const c = state.card;
  const calib = loadPrinterCalib();
  const bleedMode = $('ed-bleedMode').value;
  const showCutMark = $('ed-cutMark').checked;
  const showCenterLine = $('ed-centerLine').checked;
  const showCardBorder = $('ed-trimBorder').checked;

  const sides = mode === 'front' ? ['front'] : mode === 'back' ? ['back'] : c.hasBack ? ['front', 'back'] : ['front'];
  const pages = [];
  const off = document.createElement('canvas');

  for (const s of sides) {
    const info = await renderCardToCanvas(off, c, { side: s, dpi: 350, bleedMm: 2.0 });
    const isTateFront = c.orientation === 'tate' && s === 'front' && c.backRotate180;
    const isTateBack = c.orientation === 'tate' && s === 'back' && c.backRotate180;
    pages.push({
      orientation: c.orientation,
      jpegDataUrl: off.toDataURL('image/jpeg', 0.95),
      imgWidthPx: info.widthPx,
      imgHeightPx: info.heightPx,
      sourceBleedMm: 2.0,
      bleedMode,
      showCutMark,
      cutMarkSide: isTateFront ? 'opposite' : 'default',
      rotate180: isTateBack,
      showCenterLine,
      showCardBorder,
      offsetXmm: calib.offsetXmm || 0,
      offsetYmm: calib.offsetYmm || 0
    });
  }

  const pdfBytes = buildTenUpPdf(pages);
  const oLbl = c.orientation === 'tate' ? '10丁タテ' : '10丁横';
  const sLbl = sides.length === 2 ? '両面' : sides[0] === 'front' ? 'オモテ面' : 'ウラ面';
  const safeName = (c.front.name || c.projectName || '名刺').replace(/[\\/:*?"<>|]/g, '_');
  const fileName = `【${c.clientName || ''}_${safeName}_${sLbl}_${todayStamp()}】新カット_${oLbl}.pdf`;
  downloadBlob(new Blob([pdfBytes], { type: 'application/pdf' }), fileName);

  recordPrintJob({
    projectName: c.projectName, clientName: c.clientName, staffName: c.front.name,
    orientation: c.orientation, fileName, sides: sLbl, cardSnapshot: structuredClone(c)
  });
  showToast(`印刷用PDF「${fileName}」を出力しました`);
}

async function exportProofPng() {
  const c = state.card;
  const off = document.createElement('canvas');
  const side = state.previewMode === 'back' && c.hasBack ? 'back' : 'front';
  await renderCardToCanvas(off, c, { side, dpi: 260, showWashiPaper: true, showProofWatermark: true });
  const blob = await (await fetch(off.toDataURL('image/png'))).blob();
  const safeName = (c.front.name || c.projectName || '名刺').replace(/[\\/:*?"<>|]/g, '_');
  downloadBlob(blob, `【確認用】${safeName}_${side === 'front' ? 'オモテ' : 'ウラ'}_${todayStamp()}.png`);
  showToast('お客様確認用サンプル画像（PNG）を保存しました');
}

// ============================================================================
// TAB 2: 10-Up Imposition Converter
// ============================================================================
function loadImageFromFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { const i = new Image(); i.onload = () => res({ img: i, dataUrl: r.result }); i.onerror = rej; i.src = r.result; };
    r.onerror = rej; r.readAsDataURL(file);
  });
}

async function handleImposeFile(file, side) {
  if (!file) return;
  try {
    let loaded;
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const jpg = extractEmbeddedJpegFromPdf(await file.arrayBuffer());
      if (!jpg) return showToast('ベクター専用PDFのため、画像（PNG/JPG）に変換して読み込んでください');
      loaded = await loadImageFromFile(new Blob([jpg], { type: 'image/jpeg' }));
    } else loaded = await loadImageFromFile(file);

    if (side === 'front') {
      state.impose.frontImg = loaded.img;
      $('imp-front-info').textContent = `✓ ${file.name} (${loaded.img.width}×${loaded.img.height}px)`;
      $('imp-orientation').value = loaded.img.height > loaded.img.width ? 'tate' : 'yoko';
      $('imp-filename').value = file.name.replace(/\.[^.]+$/, '');
    } else {
      state.impose.backImg = loaded.img;
      $('imp-back-info').textContent = `✓ ${file.name} (${loaded.img.width}×${loaded.img.height}px)`;
    }
    renderImposePreview();
    showToast(`${side === 'front' ? 'オモテ面' : 'ウラ面'}を読み込みました`);
  } catch (err) { showToast(`読み込みエラー: ${err.message}`); }
}

function renderImposePreview() {
  const orient = $('imp-orientation').value, spec = PCM15N_SPECS[orient];
  const bleedMode = $('imp-bleedMode').value, showCut = $('imp-cutMark').checked;
  const side = $('imp-cutMarkSide').value, showCL = $('imp-centerLine').checked, showB = $('imp-cardBorder').checked;
  const offX = Number($('imp-offX').value || 0), offY = Number($('imp-offY').value || 0);
  $('imp-spec-badge').textContent = `${spec.pageW}×${spec.pageH}mm / 10面`;

  const cv = $('imp-preview-canvas'), sc = 2.1;
  cv.width = Math.round(spec.pageW * sc); cv.height = Math.round(spec.pageH * sc);
  const ctx = cv.getContext('2d'), cx = (m) => m * sc, cy = (m) => (spec.pageH - m) * sc;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const img = state.impose.frontImg;

  for (const slot of spec.slots) {
    const b = getSlotBleed(spec.id, slot, bleedMode);
    const sx = slot.x + offX, sy = slot.y + offY;
    ctx.save();
    ctx.beginPath(); ctx.rect(cx(sx - b.left), cy(sy + spec.cardH + b.top), (spec.cardW + b.left + b.right) * sc, (spec.cardH + b.top + b.bottom) * sc); ctx.clip();
    if (img) {
      const mb = Math.max(b.top, b.bottom, b.left, b.right);
      ctx.drawImage(img, cx(sx - mb), cy(sy + spec.cardH + mb), (spec.cardW + mb * 2) * sc, (spec.cardH + mb * 2) * sc);
    } else {
      ctx.fillStyle = '#f4f0e8'; ctx.fillRect(cx(sx), cy(sy + spec.cardH), spec.cardW * sc, spec.cardH * sc);
      ctx.fillStyle = '#9b9387'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${spec.cardW}×${spec.cardH}mm`, cx(sx + spec.cardW / 2), cy(sy + spec.cardH / 2));
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = showB ? '#555' : 'rgba(176,62,46,0.28)';
    if (!showB) ctx.setLineDash([3, 3]);
    ctx.lineWidth = 0.8; ctx.strokeRect(cx(sx), cy(sy + spec.cardH), spec.cardW * sc, spec.cardH * sc);
    ctx.restore();
  }
  if (showCut) {
    let cm = { ...spec.cutMark }, cl = { ...spec.centerLine };
    if (side === 'opposite') {
      if (spec.id === 'yoko') { cm.y = 7; cl = { x1: 105, y1: 13, x2: 105, y2: 30 }; }
      else { cm.x = 7; cl = { x1: 13, y1: 105, x2: 30, y2: 105 }; }
    }
    ctx.fillStyle = '#000'; ctx.fillRect(cx(cm.x + offX), cy(cm.y + cm.h + offY), cm.w * sc, cm.h * sc);
    if (showCL) { ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx(cl.x1 + offX), cy(cl.y1 + offY)); ctx.lineTo(cx(cl.x2 + offX), cy(cl.y2 + offY)); ctx.stroke(); }
  }
}

// ============================================================================
// TAB 3: QR Studio
// ============================================================================
function renderQrStudio() {
  const raw = $('qr-input-url').value.trim(), sizeMm = Number($('qr-size-mm').value || 16);
  const ec = $('qr-ec-level').value, fg = $('qr-color').value, showIg = $('qr-show-ig').checked, bgW = $('qr-bg-white').checked, hdl = $('qr-handle').value.trim();
  $('lbl-qr-size').textContent = `${sizeMm}mm`;
  const opt = optimizeUrlForWashi(raw), eff = opt.optimized || raw || 'https://instagram.com/kirari_works';
  $('qr-opt-diff').innerHTML = opt.savedChars > 0
    ? `<span><strong>URL自動短縮（-${opt.savedChars}文字）</strong>：<code>${esc(eff)}</code></span>`
    : `<span>最適化済みURL：<code>${esc(eff)}</code></span>`;
  const cv = $('qr-studio-canvas'), w = 300, lh = (showIg || hdl) ? Math.round(w * 0.22) : 0;
  cv.width = w; cv.height = w + lh;
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height);
  const { qr } = drawWashiQROnCanvas(ctx, { url: eff, ecLevel: ec, x: 0, y: 0, widthPx: w, fgColor: fg, bgColor: bgW ? '#ffffff' : 'transparent', showIgLabel: showIg, igHandle: hdl });
  const ev = evaluateWashiReadability(qr.size, sizeMm);
  $('qr-read-badge').className = `badge b-${ev.status}`; $('qr-read-badge').textContent = ev.label;
  $('qr-diagnosis-box').innerHTML = `<div class="q-alert q-${ev.status}"><span>${esc(ev.advice)}</span></div>`;
  $('qr-stat-dot').textContent = `${ev.moduleMm.toFixed(2)}mm`;
  $('qr-stat-ver').textContent = `V${qr.version} (${qr.size}×${qr.size})`;
  $('qr-stat-min').textContent = `${ev.recommendedMinMm}mm角`;
}

// ============================================================================
// TAB 4: Versioned History
// ============================================================================
function renderHistory() {
  const list = loadHistory();
  const mount = $('history-list');
  if (list.length === 0) {
    mount.innerHTML = `<div style="padding:24px; text-align:center; color:var(--ink-3); font-size:12.5px;">まだ出力履歴がありません。PDFを出力すると自動で最新版管理されます。</div>`;
    return;
  }
  mount.innerHTML = list.map((h) => `
    <div class="hist-item ${h.isLatest ? '' : 'old'}">
      <div>
        <div class="row">
          <span class="badge ${h.isLatest ? 'b-ok' : 'b-muted'}">${h.isLatest ? '最新版' : '旧版'}</span>
          <span class="badge b-muted">v${h.version}</span>
          <strong style="font-size:13px;">${esc(h.fileName)}</strong>
        </div>
        <div style="font-size:11.5px; color:var(--ink-3); margin-top:3px;">${esc(h.createdAt)} ・ ${esc(h.clientName || '')} ・ ${esc(h.sides || '')}</div>
      </div>
      <div class="row">
        ${h.cardSnapshot ? `<button class="btn btn-soft btn-xs" data-hact="open" data-id="${h.id}">この版を開く</button>` : ''}
        <button class="btn btn-ghost btn-xs" data-hact="del" data-id="${h.id}">削除</button>
      </div>
    </div>`).join('');

  mount.querySelectorAll('button[data-hact]').forEach((btn) => {
    btn.onclick = async () => {
      if (btn.dataset.hact === 'open') {
        const it = loadHistory().find((x) => x.id === btn.dataset.id);
        if (it?.cardSnapshot) {
          state.card = structuredClone(it.cardSnapshot);
          syncFormFromCard(); renderStructuredBackEditor(); renderPreviews();
          switchTab('editor'); showToast(`v${it.version} を復元しました`);
        }
      } else {
        try {
          await deleteHistoryItemAsync(btn.dataset.id);
          renderHistory();
        } catch (err) {
          showToast(`削除エラー: ${err.message}`);
        }
      }
    };
  });
}

function switchTab(id) {
  state.activeTab = id;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
  document.querySelectorAll('.tab-view').forEach((v) => v.classList.toggle('active', v.id === `view-${id}`));
  if (id === 'impose') renderImposePreview();
  if (id === 'qr') renderQrStudio();
  if (id === 'history') renderHistory();
}

function switchSub(sub) {
  state.activeSub = sub;
  document.querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b.dataset.sub === sub));
  document.querySelectorAll('.subpanel').forEach((p) => p.classList.toggle('active', p.id === `sub-${sub}`));
}

function updateAiBadge() {
  const localOk = Boolean(loadGeminiKey());
  const serverOk = cloudState.enabled && cloudState.aiProxyConfigured;
  const ok = localOk || serverOk;
  $('ai-status-badge').className = `badge ${ok ? 'b-ok' : 'b-muted'}`;
  $('ai-status-badge').textContent = serverOk && !localOk ? '☁️ 社内AI連携ON' : ok ? 'Gemini AI連携ON' : 'AIキー未設定';
}

function updateCloudUi(cs = cloudState) {
  const pill = $('cloud-status-pill');
  const syncBtn = $('btn-cloud-sync');
  const banner = $('cloud-empty-banner');
  const sessionBox = $('cloud-session-box');
  const gate = $('cloud-login-gate');
  const setupBox = $('login-setup-box');
  const setupDetail = $('login-setup-detail');
  const loginForm = $('login-form');

  if (!cs.enabled) {
    pill.className = 'cloud-pill local';
    pill.textContent = 'ローカル保存';
    syncBtn.style.display = 'none';
    banner.style.display = 'none';
    sessionBox.style.display = 'none';
    gate.classList.remove('open');
    updateAiBadge();
    return;
  }

  // Cloud Mode (Vercel)
  if (!cs.authenticated) {
    pill.className = 'cloud-pill local';
    pill.textContent = '🔒 未ログイン';
    syncBtn.style.display = 'none';
    banner.style.display = 'none';
    sessionBox.style.display = 'none';
    gate.classList.add('open');

    const missing = [];
    if (!cs.dbConfigured) missing.push('DATABASE_URL（Vercel Storage の Neon / Postgres 接続）');
    if (!cs.passcodeConfigured) missing.push('APP_PASSCODE（社内ログインパスワード）');
    if (missing.length > 0) {
      setupBox.style.display = 'block';
      setupDetail.innerHTML = `Vercel の管理画面で以下を設定して再デプロイしてください：<br>• ${missing.join('<br>• ')}`;
      loginForm.style.display = cs.passcodeConfigured ? 'flex' : 'none';
    } else {
      setupBox.style.display = 'none';
      loginForm.style.display = 'flex';
    }
    updateAiBadge();
    return;
  }

  // Authenticated Cloud Mode
  gate.classList.remove('open');
  syncBtn.style.display = 'inline-flex';
  sessionBox.style.display = 'flex';
  $('lbl-cloud-staff').textContent = `担当者：${cs.staff || 'スタッフ'}`;
  banner.style.display = cs.dbEmpty ? 'flex' : 'none';

  if (cs.syncing) {
    pill.className = 'cloud-pill syncing';
    pill.textContent = '☁️ 同期中...';
  } else if (cs.error) {
    pill.className = 'cloud-pill error';
    pill.textContent = '⚠ 同期エラー';
    pill.title = cs.error;
  } else {
    pill.className = 'cloud-pill synced';
    pill.textContent = `☁️ クラウド同期中${cs.staff ? `（${cs.staff}）` : ''}`;
    pill.title = cs.lastSyncedAt ? `最終同期: ${new Date(cs.lastSyncedAt).toLocaleTimeString('ja-JP')}` : 'クラウド同期済み';
  }
  updateAiBadge();
}

// ============================================================================
// Init & Event Wiring
// ============================================================================
function init() {
  document.querySelectorAll('.nav-btn').forEach((b) => b.onclick = () => switchTab(b.dataset.tab));
  document.querySelectorAll('.subtab').forEach((b) => b.onclick = () => switchSub(b.dataset.sub));

  $('preview-mode-seg').querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      state.previewMode = b.dataset.pmode;
      $('preview-mode-seg').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      renderPreviews();
    };
  });

  $('preset-search').oninput = () => { state.searchQuery = $('preset-search').value; renderPresetList(); };

  $('btn-new-blank').onclick = () => {
    state.activePresetId = null;
    state.card = createDefaultCardData();
    state.card.layout = 'business_left';
    state.card.orientation = 'yoko';
    state.card.projectName = '新規案件';
    state.card.clientName = '新規クライアント';
    state.card.back = { mode: 'free', heading: '事業内容', body: '', footer: '', headingPt: 9.5, bodyPt: 7.5, qrEnabled: false, qrUrl: '', qrSizeMm: 16, qrColor: '#222222', qrBgWhite: false, qrEcLevel: 'M', qrShowIg: false, qrIgHandle: '' };
    $('active-preset-heading').textContent = '新規名刺案件';
    renderPresetList(); syncFormFromCard(); renderStructuredBackEditor(); renderPreviews();
    showToast('新規名刺を作成しました');
  };

  $('btn-save-overwrite').onclick = async () => {
    const list = loadTemplates();
    const existing = list.find((t) => t.id === state.activePresetId);
    if (existing) {
      const updated = { ...existing, card: structuredClone(state.card) };
      try {
        await saveTemplateAsync(updated);
        renderPresetList();
        showToast(cloudState.enabled ? `☁️ 「${existing.name}」をクラウドへ保存しました（全PC同期）` : `「${existing.name}」の変更を上書き保存しました`);
      } catch (err) {
        showToast(`保存エラー: ${err.message}`);
      }
    } else {
      $('btn-save-as-new').click();
    }
  };

  $('btn-save-as-new').onclick = async () => {
    const defaultLabel = state.card.front.name
      ? `${state.card.clientName || '新規'}｜${state.card.front.name}`
      : `${state.card.clientName || '新規'}（${state.card.orientation === 'tate' ? '縦' : '横'}）`;
    const name = prompt('保存するプリセット名を入力', defaultLabel);
    if (!name) return;
    const newId = 'tpl-' + Date.now();
    const activeTpl = loadTemplates().find((t) => t.id === state.activePresetId);
    const group = activeTpl?.group || 'shop';
    try {
      await saveTemplateAsync({
        id: newId, name, group, badge: state.card.orientation === 'tate' ? '10丁タテ' : '10丁横',
        swatch: [state.card.accentColor || '#222'], card: structuredClone(state.card)
      });
      state.activePresetId = newId;
      $('active-preset-heading').textContent = name;
      renderCategoryPills(); renderPresetList();
      showToast(cloudState.enabled ? `☁️ 「${name}」をクラウドへ新規保存しました（全PC同期）` : `新規テンプレート「${name}」を保存しました`);
    } catch (err) {
      showToast(`保存エラー: ${err.message}`);
    }
  };

  $('btn-delete-preset').onclick = async () => {
    const list = loadTemplates();
    const target = list.find((t) => t.id === state.activePresetId);
    if (!target) return showToast('削除するデータを選択してください');
    if (list.length <= 1) return showToast('最後の1件は削除できません');
    if (!confirm(`「${target.name}」を削除してもよろしいですか？${cloudState.enabled ? '\n※クラウド上のデータも削除されます。' : ''}`)) return;
    try {
      const remaining = await deleteTemplateAsync(target.id);
      renderCategoryPills();
      if (remaining.length > 0) selectPreset(remaining[0].id);
      showToast(`「${target.name}」を削除しました`);
    } catch (err) {
      showToast(`削除エラー: ${err.message}`);
    }
  };

  // Top-level bindings
  const bindT = (id, key, chk = false) => $(id).addEventListener('input', () => {
    state.card[key] = chk ? $(id).checked : $(id).value;
    if (key === 'layout') {
      const tateLayouts = ['advance_tate', 'advance_mainichi', 'will_nursing', 'yuzu_kk_tate', 'akebono_tate', 'kakigoya_tate', 'nishikawa_minimal', 'tate_modern'];
      state.card.orientation = tateLayouts.includes(state.card.layout) ? 'tate' : 'yoko';
      $('ed-orientation').value = state.card.orientation;
    }
    renderPreviews();
  });
  bindT('ed-projectName', 'projectName'); bindT('ed-clientName', 'clientName');
  bindT('ed-orientation', 'orientation'); bindT('ed-layout', 'layout');
  bindT('ed-washiMode', 'washiMode'); bindT('ed-fontId', 'fontId');
  bindT('ed-textColor', 'textColor'); bindT('ed-accentColor', 'accentColor'); bindT('ed-bgColor', 'bgColor');
  bindT('ed-showAccentBar', 'showAccentBar', true); bindT('ed-showFrame', 'showFrame', true);
  bindT('ed-hasBack', 'hasBack', true); bindT('ed-backRotate180', 'backRotate180', true);

  $('b-mode').onchange = () => {
    ensureBackModeData($('b-mode').value);
    renderStructuredBackEditor();
    renderPreviews();
  };

  // Front field bindings
  for (const k of ['company', 'department', 'subDepartment', 'title', 'name', 'furigana', 'areaLabel', 'zip', 'officeNumber', 'address', 'tel', 'mobile', 'fax', 'email', 'web', 'note', 'englishAddress', 'qrUrl', 'qrIgHandle', 'qrColor']) {
    $(`f-${k}`).addEventListener('input', () => {
      state.card.front[k] = $(`f-${k}`).value;
      renderPreviews();
    });
  }
  for (const [k, l, u, d] of [['companyPt', 'lbl-companyPt', 'pt', 1], ['namePt', 'lbl-namePt', 'pt', 1], ['metaPt', 'lbl-metaPt', 'pt', 1], ['logoScale', 'lbl-logoScale', 'x', 2], ['qrSizeMm', 'lbl-f-qrSizeMm', 'mm', 0]]) {
    $(`f-${k}`).addEventListener('input', () => {
      state.card.front[k] = Number($(`f-${k}`).value);
      $(l).textContent = `${state.card.front[k].toFixed(d)}${u}`;
      renderPreviews();
    });
  }
  for (const k of ['qrEnabled', 'qrShowIg', 'qrBgWhite']) {
    $(`f-${k}`).addEventListener('change', () => {
      state.card.front[k] = $(`f-${k}`).checked;
      if (k === 'qrEnabled') $('f-qr-fields').style.display = state.card.front.qrEnabled ? 'grid' : 'none';
      renderPreviews();
    });
  }

  $('chk-washi-tex').onchange = renderPreviews;
  $('chk-safe-guide').onchange = renderPreviews;

  $('btn-auto-fix').onclick = () => {
    const f = state.card.front;
    if (f.metaPt < 6.8) f.metaPt = 7.0;
    if (f.qrEnabled && f.qrUrl) {
      const o = optimizeUrlForWashi(f.qrUrl); f.qrUrl = o.optimized || f.qrUrl;
      const ev = evaluateWashiReadability(generateQR(f.qrUrl, 'M').size, f.qrSizeMm || 15);
      if (ev.status !== 'ok') f.qrSizeMm = Math.min(24, ev.recommendedMinMm);
    }
    syncFormFromCard(); renderPreviews();
    showToast('文字サイズとQRコードを手すき紙安全基準に最適化しました');
  };

  // Logo
  $('btn-logo-upload').onclick = () => $('logo-file-input').click();
  $('logo-file-input').onchange = async (e) => { const fl = e.target.files?.[0]; if (!fl) return; state.card.front.logoDataUrl = (await loadImageFromFile(fl)).dataUrl; syncFormFromCard(); renderPreviews(); showToast('ロゴを読み込みました'); };
  $('btn-logo-remove-bg').onclick = async () => { if (!state.card.front.logoDataUrl) return; state.card.front.logoDataUrl = await removeWhiteBackground(state.card.front.logoDataUrl); renderPreviews(); showToast('白背景を自動透過しました'); };
  $('btn-logo-clear').onclick = () => { state.card.front.logoDataUrl = ''; syncFormFromCard(); renderPreviews(); };

  // AI & Smart Parse
  const handleRef = async (fl) => { if (!fl) return; state.refImageDataUrl = (await loadImageFromFile(fl)).dataUrl; $('ref-thumb-img').src = state.refImageDataUrl; $('ref-preview-area').style.display = 'block'; };
  $('ref-dropzone').onclick = () => $('ref-file-input').click();
  $('ref-file-input').onchange = (e) => handleRef(e.target.files?.[0]);
  $('btn-ref-clear').onclick = () => { state.refImageDataUrl = ''; $('ref-preview-area').style.display = 'none'; };
  $('btn-smart-parse').onclick = () => {
    const t = $('smart-paste-text').value; if (!t.trim()) return showToast('テキストを入力してください');
    const p = parseOrderTextOffline(t); Object.assign(state.card.front, p);
    syncFormFromCard(); renderPreviews(); switchSub('front');
    showToast(`${Object.keys(p).length} 項目を自動振り分けしました`);
  };
  $('btn-ai-extract').onclick = async () => {
    const key = loadGeminiKey();
    const useServerProxy = !key && cloudState.enabled && cloudState.aiProxyConfigured;
    if (!key && !useServerProxy) {
      $('modal-settings').classList.add('open');
      return showToast('Gemini APIキーを設定してください');
    }
    const btn = $('btn-ai-extract'); btn.disabled = true; btn.textContent = 'AI解析中...';
    try {
      const p = useServerProxy
        ? await analyzeCardImageViaServer(state.refImageDataUrl)
        : await analyzeCardImageWithGemini(key, state.refImageDataUrl);
      for (const k of ['company', 'department', 'title', 'name', 'furigana', 'zip', 'address', 'tel', 'mobile', 'fax', 'email', 'web', 'note', 'qrUrl', 'qrIgHandle']) if (p[k]) state.card.front[k] = p[k];
      if (p.qrUrl) state.card.front.qrEnabled = true;
      syncFormFromCard(); renderPreviews(); switchSub('front'); showToast('AIたたき台を生成しました');
    } catch (e) { showToast(e.message); }
    finally { btn.disabled = false; btn.textContent = 'AIで文字・配置を自動抽出'; }
  };

  // Exports
  $('btn-export-10up-all').onclick = () => export10Up('all');
  $('btn-export-10up-front').onclick = () => export10Up('front');
  $('btn-export-10up-back').onclick = () => export10Up('back');
  $('btn-export-proof').onclick = exportProofPng;

  // Quick Staff Swap Modal
  $('btn-quick-swap').onclick = () => {
    $('swap-tpl-title').textContent = `対象テンプレート：${$('active-preset-heading').textContent}`;
    $('swap-name').value = ''; $('swap-furigana').value = '';
    $('swap-department').value = state.card.front.department || '';
    $('swap-title').value = (state.card.front.title || '').replace(/\n/g, ' / ');
    $('swap-mobile').value = ''; $('swap-email').value = '';
    $('modal-staff-swap').classList.add('open');
  };
  $('btn-close-swap').onclick = () => $('modal-staff-swap').classList.remove('open');
  const applySwap = () => {
    const nm = $('swap-name').value.trim(); if (!nm) { showToast('新しい氏名を入力してください'); return false; }
    state.card.front.name = nm;
    state.card.front.furigana = $('swap-furigana').value.trim();
    state.card.front.department = $('swap-department').value.trim();
    state.card.front.title = $('swap-title').value.trim();
    state.card.front.mobile = $('swap-mobile').value.trim();
    state.card.front.email = $('swap-email').value.trim();
    if (state.card.back?.mode === 'will_navy' && state.card.front.furigana) {
      state.card.back.hiraganaName = state.card.front.furigana;
    }
    $('modal-staff-swap').classList.remove('open');
    syncFormFromCard(); renderStructuredBackEditor(); renderPreviews();
    return true;
  };
  $('btn-swap-apply').onclick = () => { if (applySwap()) showToast('スタッフ情報を差し替えました'); };
  $('btn-swap-pdf').onclick = async () => { if (applySwap()) await export10Up('all'); };

  // TAB 2: Impose
  for (const [z, i, s] of [['imp-drop-front', 'imp-file-front', 'front'], ['imp-drop-back', 'imp-file-back', 'back']]) {
    $(z).onclick = () => $(i).click(); $(i).onchange = (e) => handleImposeFile(e.target.files?.[0], s);
    $(z).ondragover = (e) => { e.preventDefault(); $(z).classList.add('dragover'); };
    $(z).ondragleave = () => $(z).classList.remove('dragover');
    $(z).ondrop = (e) => { e.preventDefault(); $(z).classList.remove('dragover'); handleImposeFile(e.dataTransfer.files?.[0], s); };
  }
  ['imp-orientation', 'imp-bleedMode', 'imp-cutMarkSide', 'imp-cutMark', 'imp-centerLine', 'imp-cardBorder'].forEach((id) => $(id).onchange = renderImposePreview);
  $('imp-offX').oninput = () => { $('lbl-imp-offX').textContent = `${Number($('imp-offX').value).toFixed(1)}mm`; renderImposePreview(); };
  $('imp-offY').oninput = () => { $('lbl-imp-offY').textContent = `${Number($('imp-offY').value).toFixed(1)}mm`; renderImposePreview(); };
  $('btn-imp-clear').onclick = () => { state.impose = { frontImg: null, backImg: null }; $('imp-front-info').textContent = ''; $('imp-back-info').textContent = ''; renderImposePreview(); };
  $('btn-imp-from-editor').onclick = async () => {
    const off = document.createElement('canvas');
    await renderCardToCanvas(off, state.card, { side: 'front', dpi: 350 });
    const fImg = new Image(); fImg.src = off.toDataURL('image/png');
    await new Promise((r) => fImg.onload = r);
    state.impose.frontImg = fImg; $('imp-front-info').textContent = `✓ ${state.card.front.name || 'オモテ面'}`;
    $('imp-orientation').value = state.card.orientation;
    $('imp-filename').value = `${state.card.clientName || ''}_${state.card.front.name || ''}`;
    $('imp-backRotate180').checked = Boolean(state.card.backRotate180);
    if (state.card.hasBack) {
      await renderCardToCanvas(off, state.card, { side: 'back', dpi: 350 });
      const bImg = new Image(); bImg.src = off.toDataURL('image/png');
      await new Promise((r) => bImg.onload = r);
      state.impose.backImg = bImg; $('imp-back-info').textContent = '✓ ウラ面（共通面）';
    }
    renderImposePreview(); showToast('編集中の名刺を取り込みました');
  };
  $('btn-imp-download').onclick = () => {
    if (!state.impose.frontImg) return showToast('先にオモテ面を読み込んでください');
    const toJ = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0); return { url: c.toDataURL('image/jpeg', 0.95), w: c.width, h: c.height }; };
    const orient = $('imp-orientation').value, pages = [];
    const rotBack = $('imp-backRotate180').checked;
    const f = toJ(state.impose.frontImg);
    pages.push({ orientation: orient, jpegDataUrl: f.url, imgWidthPx: f.w, imgHeightPx: f.h, sourceBleedMm: 0, bleedMode: $('imp-bleedMode').value, showCutMark: $('imp-cutMark').checked, cutMarkSide: $('imp-cutMarkSide').value, showCenterLine: $('imp-centerLine').checked, showCardBorder: $('imp-cardBorder').checked, offsetXmm: Number($('imp-offX').value || 0), offsetYmm: Number($('imp-offY').value || 0) });
    if (state.impose.backImg) {
      const b = toJ(state.impose.backImg);
      pages.push({ orientation: orient, jpegDataUrl: b.url, imgWidthPx: b.w, imgHeightPx: b.h, sourceBleedMm: 0, bleedMode: $('imp-bleedMode').value, showCutMark: $('imp-cutMark').checked, cutMarkSide: 'default', rotate180: rotBack, showCenterLine: $('imp-centerLine').checked, showCardBorder: $('imp-cardBorder').checked, offsetXmm: Number($('imp-offX').value || 0), offsetYmm: Number($('imp-offY').value || 0) });
    }
    const fn = `【${($('imp-filename').value || '名刺').replace(/[\\/:*?"<>|]/g, '_')}_${todayStamp()}】新カット_${orient === 'tate' ? '10丁タテ' : '10丁横'}.pdf`;
    downloadBlob(new Blob([buildTenUpPdf(pages)], { type: 'application/pdf' }), fn);
    recordPrintJob({ projectName: $('imp-filename').value, clientName: '単面変換', staffName: $('imp-filename').value, orientation: orient, fileName: fn, sides: pages.length === 2 ? '両面' : '片面' });
    showToast(`10丁付けPDF「${fn}」を出力しました`);
  };

  // TAB 3: QR Studio
  ['qr-input-url', 'qr-size-mm', 'qr-ec-level', 'qr-handle', 'qr-color', 'qr-show-ig', 'qr-bg-white'].forEach((id) => {
    $(id).addEventListener('input', () => {
      if (id === 'qr-input-url') { const o = optimizeUrlForWashi($('qr-input-url').value); if (o.instagramHandle) $('qr-handle').value = o.instagramHandle; }
      renderQrStudio();
    });
  });
  document.querySelectorAll('.qr-swatch').forEach((b) => b.onclick = () => { $('qr-color').value = b.dataset.color; renderQrStudio(); });
  const applyQr = (side) => {
    const o = optimizeUrlForWashi($('qr-input-url').value.trim());
    const t = side === 'front' ? state.card.front : state.card.back;
    t.qrEnabled = true; t.qrUrl = o.optimized || $('qr-input-url').value.trim(); t.qrSizeMm = Number($('qr-size-mm').value || 16);
    t.qrEcLevel = $('qr-ec-level').value; t.qrColor = $('qr-color').value; t.qrShowIg = $('qr-show-ig').checked; t.qrBgWhite = $('qr-bg-white').checked; t.qrIgHandle = $('qr-handle').value.trim();
    syncFormFromCard(); renderStructuredBackEditor(); renderPreviews(); switchTab('editor');
    showToast(`手すき紙QRを${side === 'front' ? 'オモテ面' : 'ウラ面'}へ反映しました`);
  };
  $('btn-qr-apply-front').onclick = () => applyQr('front');
  $('btn-qr-apply-back').onclick = () => applyQr('back');
  $('btn-qr-download').onclick = async () => {
    const blob = await (await fetch($('qr-studio-canvas').toDataURL('image/png'))).blob();
    downloadBlob(blob, `手すき紙用QR_${$('qr-handle').value || 'code'}_${todayStamp()}.png`);
    showToast('高解像度QR PNGを保存しました');
  };

  // TAB 4: Backup & Reset
  $('btn-backup-export').onclick = () => { downloadBlob(new Blob([exportAllDataJson()], { type: 'application/json' }), `kirari_meishi_backup_${todayStamp()}.json`); showToast('バックアップJSONを出力しました'); };
  $('btn-backup-import').onclick = () => $('backup-import-input').click();
  $('btn-quick-master').onclick = () => $('quick-master-input').click();
  $('btn-banner-import').onclick = () => $('quick-master-input').click();
  const handleJsonImport = async (e) => {
    const fl = e.target.files?.[0];
    if (!fl) return;
    try {
      if (cloudState.enabled) showToast('☁️ クラウドDBへ一括登録中...');
      await importAllDataJsonAsync(await fl.text(), 'replace');
      hydrateUiFromStorage(true);
      const all = loadTemplates();
      showToast(cloudState.enabled
        ? `☁️ マスターデータ（全${all.length}件）をクラウドへ登録しました！全PCに自動同期されます`
        : `マスターデータ（全${all.length}件）を読み込みました！`);
    } catch (err) {
      showToast(`JSON読込エラー: ${err.message || 'ファイル形式を確認してください'}`);
    }
    e.target.value = '';
  };
  $('backup-import-input').onchange = handleJsonImport;
  $('quick-master-input').onchange = handleJsonImport;
  $('btn-reset-presets').onclick = async () => {
    if (!confirm('初期19社プリセットをすべて最新状態に復元しますか？')) return;
    try {
      await resetDefaultTemplatesAsync();
      hydrateUiFromStorage(true);
      showToast('初期プリセットを復元しました');
    } catch (err) {
      showToast(`復元エラー: ${err.message}`);
    }
  };

  // Settings & Cloud Session
  $('btn-open-settings').onclick = () => {
    $('set-gemini-key').value = loadGeminiKey();
    const c = loadPrinterCalib();
    $('set-calib-x').value = c.offsetXmm || 0;
    $('set-calib-y').value = c.offsetYmm || 0;
    updateCloudUi();
    $('modal-settings').classList.add('open');
  };
  $('btn-close-settings').onclick = () => $('modal-settings').classList.remove('open');
  $('btn-save-settings').onclick = async () => {
    saveGeminiKey($('set-gemini-key').value);
    const cx = Number($('set-calib-x').value || 0), cy = Number($('set-calib-y').value || 0);
    try {
      await savePrinterCalibAsync({ offsetXmm: cx, offsetYmm: cy });
      $('imp-offX').value = cx; $('imp-offY').value = cy;
      $('lbl-imp-offX').textContent = `${cx.toFixed(1)}mm`; $('lbl-imp-offY').textContent = `${cy.toFixed(1)}mm`;
      updateAiBadge();
      $('modal-settings').classList.remove('open');
      showToast(cloudState.enabled ? '☁️ 設定をクラウド保存しました（全PC共通）' : '設定を保存しました');
    } catch (err) {
      showToast(`設定保存エラー: ${err.message}`);
    }
  };

  // Helper: Refresh UI from current storage (cloud cache or localStorage)
  const hydrateUiFromStorage = (forceSelectFirst = false) => {
    const cal = loadPrinterCalib();
    $('imp-offX').value = cal.offsetXmm || 0;
    $('imp-offY').value = cal.offsetYmm || 0;
    $('lbl-imp-offX').textContent = `${Number(cal.offsetXmm || 0).toFixed(1)}mm`;
    $('lbl-imp-offY').textContent = `${Number(cal.offsetYmm || 0).toFixed(1)}mm`;
    renderCategoryPills();
    const list = loadTemplates();
    if (list.length > 0) {
      const keepExisting = !forceSelectFirst && state.activePresetId && list.some((t) => t.id === state.activePresetId);
      if (keepExisting) {
        renderPresetList();
      } else {
        selectPreset(list[0].id);
      }
    } else {
      renderPresetList();
    }
    if (state.activeTab === 'history') renderHistory();
  };

  // Cloud Login / Logout / Manual Sync
  onCloudStateChange(updateCloudUi);

  $('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const pass = $('login-passcode').value.trim();
    const staff = $('login-staff-name').value.trim();
    const errEl = $('login-error-msg');
    const btn = $('btn-login-submit');
    errEl.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'ログイン＆同期中...';
    try {
      await cloudLogin(pass, staff);
      $('login-passcode').value = '';
      hydrateUiFromStorage(true);
      showToast(`☁️ ログインしました（${cloudState.staff || 'スタッフ'}）`);
    } catch (err) {
      errEl.textContent = err.message || 'ログインに失敗しました';
      errEl.style.display = 'flex';
    } finally {
      btn.disabled = false;
      btn.textContent = 'ログインして全PCクラウド同期を開始';
    }
  };

  $('btn-cloud-logout').onclick = async () => {
    if (!confirm('ログアウトしますか？（次回利用時に社内パスワードの入力が必要です）')) return;
    $('modal-settings').classList.remove('open');
    await cloudLogout();
    showToast('ログアウトしました');
  };

  $('btn-cloud-sync').onclick = async () => {
    try {
      await cloudFetchAll();
      hydrateUiFromStorage(false);
      showToast('☁️ クラウドから最新データを同期しました');
    } catch (err) {
      showToast(`同期エラー: ${err.message}`);
    }
  };

  // Auto-refresh template list & history when returning to the tab after >30s
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!cloudState.enabled || !cloudState.authenticated || cloudState.syncing) return;
    const last = cloudState.lastSyncedAt ? new Date(cloudState.lastSyncedAt).getTime() : 0;
    if (Date.now() - last > 30000) {
      cloudFetchAll().then(() => hydrateUiFromStorage(false)).catch(() => {});
    }
  });

  // Boot: Render immediately with local/initial presets, then probe /api/health for Vercel Cloud Mode
  updateAiBadge();
  hydrateUiFromStorage(true);
  renderImposePreview();
  renderQrStudio();

  // Re-render previews once Google Fonts finish loading so typography is 100% crisp
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      renderPreviews();
    }).catch(() => {});
  }

  initCloudSync().then((cs) => {
    updateCloudUi(cs);
    if (cs.enabled && cs.authenticated) {
      hydrateUiFromStorage(true);
    }
  }).catch(() => {});
}

document.addEventListener('DOMContentLoaded', init);
