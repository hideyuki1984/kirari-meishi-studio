/**
 * Persistent Client Template Library & Versioned Print History (v2.0)
 * Pre-seeded with all 17 real client presets (Advance, Yuzu x4, and all 11 other clients).
 */

import { INITIAL_PRESETS } from './presets.js';

const KEYS = {
  TEMPLATES: 'kirari_meishi_templates_v2',
  HISTORY: 'kirari_meishi_history_v2',
  GEMINI_KEY: 'kirari_meishi_gemini_key_v1',
  PRINTER_CALIB: 'kirari_meishi_printer_calib_v1'
};

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeSet(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function loadTemplates() {
  const saved = safeGet(KEYS.TEMPLATES, null);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  safeSet(KEYS.TEMPLATES, INITIAL_PRESETS);
  return structuredClone(INITIAL_PRESETS);
}

export function resetDefaultTemplates() {
  safeSet(KEYS.TEMPLATES, INITIAL_PRESETS);
  return structuredClone(INITIAL_PRESETS);
}

export function saveTemplate(tpl) {
  const list = loadTemplates();
  const idx = list.findIndex((t) => t.id === tpl.id);
  const record = { ...tpl, updatedAt: new Date().toISOString().slice(0, 10) };
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);
  safeSet(KEYS.TEMPLATES, list);
  return list;
}

export function deleteTemplate(id) {
  const list = loadTemplates().filter((t) => t.id !== id);
  safeSet(KEYS.TEMPLATES, list);
  return list;
}

export function loadHistory() {
  return safeGet(KEYS.HISTORY, []);
}

export function recordPrintJob(entry) {
  const list = loadHistory();
  const key = `${entry.clientName || ''}::${entry.staffName || entry.projectName || ''}`;
  let maxVer = 0;
  for (const it of list) {
    if (it.projectKey === key) {
      it.isLatest = false;
      if (it.version > maxVer) maxVer = it.version;
    }
  }
  list.unshift({
    id: 'job-' + Date.now(),
    projectKey: key,
    version: maxVer + 1,
    isLatest: true,
    createdAt: new Date().toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
    ...entry
  });
  safeSet(KEYS.HISTORY, list.slice(0, 80));
  return list;
}

export function deleteHistoryItem(id) {
  const list = loadHistory().filter((h) => h.id !== id);
  safeSet(KEYS.HISTORY, list);
  return list;
}

export function loadGeminiKey() {
  try { return localStorage.getItem(KEYS.GEMINI_KEY) || ''; } catch { return ''; }
}
export function saveGeminiKey(k) {
  try { k ? localStorage.setItem(KEYS.GEMINI_KEY, k.trim()) : localStorage.removeItem(KEYS.GEMINI_KEY); } catch {}
}
export function loadPrinterCalib() {
  return safeGet(KEYS.PRINTER_CALIB, { offsetXmm: 0, offsetYmm: 0 });
}
export function savePrinterCalib(c) {
  safeSet(KEYS.PRINTER_CALIB, c);
}
export function exportAllDataJson() {
  return JSON.stringify({ exportedAt: new Date().toISOString(), templates: loadTemplates(), history: loadHistory(), printerCalib: loadPrinterCalib() }, null, 2);
}
export function importAllDataJson(str) {
  const p = JSON.parse(str);
  if (Array.isArray(p.templates)) safeSet(KEYS.TEMPLATES, p.templates);
  if (Array.isArray(p.history)) safeSet(KEYS.HISTORY, p.history);
  if (p.printerCalib) safeSet(KEYS.PRINTER_CALIB, p.printerCalib);
  return { templates: loadTemplates(), history: loadHistory() };
}
