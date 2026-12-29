/**
 * Persistent Client Template Library & Versioned Print History (v3.0 — Cloud Auto-Sync + Local Fallback)
 * - On Vercel (when /api/health returns cloud: true), all templates, print history, and printer calibration
 *   are automatically saved to & synced from PostgreSQL behind an internal staff passcode login.
 * - On GitHub Pages or offline HTML (file://), seamlessly falls back to browser localStorage with zero errors.
 */

import { INITIAL_PRESETS } from './presets.js';

const KEYS = {
  TEMPLATES: 'kirari_meishi_templates_v2',
  HISTORY: 'kirari_meishi_history_v2',
  GEMINI_KEY: 'kirari_meishi_gemini_key_v1',
  PRINTER_CALIB: 'kirari_meishi_printer_calib_v1'
};

export const cloudState = {
  enabled: false,
  dbConfigured: false,
  passcodeConfigured: false,
  aiProxyConfigured: false,
  authenticated: false,
  staff: null,
  dbEmpty: false,
  syncing: false,
  lastSyncedAt: null,
  error: null
};

let memTemplates = null;
let memHistory = null;
let memCalib = null;
const listeners = new Set();

export function onCloudStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notifyCloud() {
  for (const fn of listeners) {
    try { fn({ ...cloudState }); } catch {}
  }
}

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

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (res.status === 401) {
    cloudState.authenticated = false;
    cloudState.staff = null;
    notifyCloud();
  }
  if (!res.ok) {
    throw new Error(data.error || `サーバーエラー (HTTP ${res.status})`);
  }
  return data;
}

/**
 * Probes /api/health on boot to detect Vercel Cloud Mode vs Static/Offline Local Mode.
 */
export async function initCloudSync() {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    cloudState.enabled = false;
    notifyCloud();
    return { ...cloudState };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('/api/health', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timer);
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      cloudState.enabled = false;
      notifyCloud();
      return { ...cloudState };
    }
    const info = await res.json();
    if (!info || info.cloud !== true) {
      cloudState.enabled = false;
      notifyCloud();
      return { ...cloudState };
    }

    cloudState.enabled = true;
    cloudState.dbConfigured = Boolean(info.dbConfigured);
    cloudState.passcodeConfigured = Boolean(info.passcodeConfigured);
    cloudState.aiProxyConfigured = Boolean(info.aiProxyConfigured);
    cloudState.authenticated = Boolean(info.authenticated);
    cloudState.staff = info.staff || null;
    cloudState.error = null;
    notifyCloud();

    if (cloudState.authenticated && cloudState.dbConfigured) {
      await cloudFetchAll();
    }
  } catch {
    clearTimeout(timer);
    cloudState.enabled = false;
    notifyCloud();
  }
  return { ...cloudState };
}

export async function cloudFetchAll() {
  if (!cloudState.enabled || !cloudState.authenticated) return null;
  cloudState.syncing = true;
  cloudState.error = null;
  notifyCloud();
  try {
    const data = await apiJson('/api/data', { method: 'GET' });
    const tpls = Array.isArray(data.templates) ? data.templates : [];
    if (tpls.length > 0) {
      memTemplates = tpls;
      cloudState.dbEmpty = false;
    } else {
      memTemplates = structuredClone(INITIAL_PRESETS);
      cloudState.dbEmpty = true;
    }
    memHistory = Array.isArray(data.history) ? data.history : [];
    memCalib = data.printerCalib || { offsetXmm: 0, offsetYmm: 0 };
    cloudState.lastSyncedAt = new Date().toISOString();
    return data;
  } catch (err) {
    cloudState.error = err.message;
    throw err;
  } finally {
    cloudState.syncing = false;
    notifyCloud();
  }
}

export async function cloudLogin(passcode, staffName = '') {
  const res = await apiJson('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ passcode, staffName })
  });
  cloudState.authenticated = Boolean(res.authenticated);
  cloudState.staff = res.staff || 'スタッフ';
  cloudState.error = null;
  notifyCloud();
  if (cloudState.authenticated && cloudState.dbConfigured) {
    await cloudFetchAll();
  }
  return res;
}

export async function cloudLogout() {
  if (cloudState.enabled) {
    try {
      await apiJson('/api/auth', { method: 'DELETE' });
    } catch {}
  }
  memTemplates = null;
  memHistory = null;
  memCalib = null;
  cloudState.authenticated = false;
  cloudState.staff = null;
  cloudState.dbEmpty = false;
  cloudState.lastSyncedAt = null;
  notifyCloud();
}

// ============================================================================
// Templates
// ============================================================================
export function loadTemplates() {
  if (cloudState.enabled && Array.isArray(memTemplates)) {
    return memTemplates;
  }
  const saved = safeGet(KEYS.TEMPLATES, null);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  safeSet(KEYS.TEMPLATES, INITIAL_PRESETS);
  return structuredClone(INITIAL_PRESETS);
}

export function resetDefaultTemplates() {
  const fresh = structuredClone(INITIAL_PRESETS);
  if (cloudState.enabled && cloudState.authenticated) {
    memTemplates = fresh;
    cloudState.dbEmpty = false;
    notifyCloud();
    void cloudImportPayload({ templates: fresh, mode: 'replace' });
    return memTemplates;
  }
  safeSet(KEYS.TEMPLATES, fresh);
  return fresh;
}

export async function resetDefaultTemplatesAsync() {
  const fresh = structuredClone(INITIAL_PRESETS);
  if (cloudState.enabled && cloudState.authenticated) {
    await cloudImportPayload({ templates: fresh, mode: 'replace' });
    memTemplates = fresh;
    cloudState.dbEmpty = false;
    notifyCloud();
    return memTemplates;
  }
  safeSet(KEYS.TEMPLATES, fresh);
  return fresh;
}

export function saveTemplate(tpl) {
  const list = cloudState.enabled && Array.isArray(memTemplates)
    ? [...memTemplates]
    : loadTemplates();
  const idx = list.findIndex((t) => t.id === tpl.id);
  const record = { ...tpl, updatedAt: new Date().toISOString().slice(0, 10) };
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);

  if (cloudState.enabled && cloudState.authenticated) {
    memTemplates = list;
    cloudState.dbEmpty = false;
    return list;
  }
  safeSet(KEYS.TEMPLATES, list);
  return list;
}

export async function saveTemplateAsync(tpl) {
  const list = saveTemplate(tpl);
  if (cloudState.enabled && cloudState.authenticated) {
    cloudState.syncing = true;
    cloudState.error = null;
    notifyCloud();
    try {
      await apiJson('/api/templates', {
        method: 'POST',
        body: JSON.stringify({ template: tpl })
      });
      cloudState.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      cloudState.error = err.message;
      throw err;
    } finally {
      cloudState.syncing = false;
      notifyCloud();
    }
  }
  return list;
}

export function deleteTemplate(id) {
  const list = loadTemplates().filter((t) => t.id !== id);
  if (cloudState.enabled && cloudState.authenticated) {
    memTemplates = list;
    return list;
  }
  safeSet(KEYS.TEMPLATES, list);
  return list;
}

export async function deleteTemplateAsync(id) {
  const list = deleteTemplate(id);
  if (cloudState.enabled && cloudState.authenticated) {
    cloudState.syncing = true;
    cloudState.error = null;
    notifyCloud();
    try {
      await apiJson(`/api/templates?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      cloudState.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      cloudState.error = err.message;
      throw err;
    } finally {
      cloudState.syncing = false;
      notifyCloud();
    }
  }
  return list;
}

// ============================================================================
// Versioned Print History
// ============================================================================
export function loadHistory() {
  if (cloudState.enabled && Array.isArray(memHistory)) {
    return memHistory;
  }
  return safeGet(KEYS.HISTORY, []);
}

export function recordPrintJob(entry) {
  const list = cloudState.enabled && Array.isArray(memHistory)
    ? [...memHistory]
    : loadHistory();
  const key = `${entry.clientName || ''}::${entry.staffName || entry.projectName || ''}`;
  let maxVer = 0;
  for (const it of list) {
    if (it.projectKey === key) {
      it.isLatest = false;
      if (it.version > maxVer) maxVer = it.version;
    }
  }
  const newItem = {
    id: 'job-' + Date.now(),
    projectKey: key,
    version: maxVer + 1,
    isLatest: true,
    createdAt: new Date().toLocaleString('ja-JP', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }),
    ...entry
  };
  list.unshift(newItem);
  const trimmed = list.slice(0, 80);

  if (cloudState.enabled && cloudState.authenticated) {
    memHistory = trimmed;
    void syncHistoryAdd(newItem);
    return trimmed;
  }
  safeSet(KEYS.HISTORY, trimmed);
  return trimmed;
}

async function syncHistoryAdd(item) {
  cloudState.syncing = true;
  notifyCloud();
  try {
    await apiJson('/api/history', {
      method: 'POST',
      body: JSON.stringify({ entry: item })
    });
    cloudState.lastSyncedAt = new Date().toISOString();
  } catch (err) {
    cloudState.error = err.message;
  } finally {
    cloudState.syncing = false;
    notifyCloud();
  }
}

export function deleteHistoryItem(id) {
  const list = loadHistory().filter((h) => h.id !== id);
  if (cloudState.enabled && cloudState.authenticated) {
    memHistory = list;
    return list;
  }
  safeSet(KEYS.HISTORY, list);
  return list;
}

export async function deleteHistoryItemAsync(id) {
  const list = deleteHistoryItem(id);
  if (cloudState.enabled && cloudState.authenticated) {
    cloudState.syncing = true;
    notifyCloud();
    try {
      await apiJson(`/api/history?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      cloudState.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      cloudState.error = err.message;
      throw err;
    } finally {
      cloudState.syncing = false;
      notifyCloud();
    }
  }
  return list;
}

// ============================================================================
// Settings & Bulk Import/Export
// ============================================================================
export function loadGeminiKey() {
  try { return localStorage.getItem(KEYS.GEMINI_KEY) || ''; } catch { return ''; }
}
export function saveGeminiKey(k) {
  try { k ? localStorage.setItem(KEYS.GEMINI_KEY, k.trim()) : localStorage.removeItem(KEYS.GEMINI_KEY); } catch {}
}

export function loadPrinterCalib() {
  if (cloudState.enabled && memCalib) return memCalib;
  return safeGet(KEYS.PRINTER_CALIB, { offsetXmm: 0, offsetYmm: 0 });
}

export function savePrinterCalib(c) {
  if (cloudState.enabled && cloudState.authenticated) {
    memCalib = { offsetXmm: Number(c.offsetXmm || 0), offsetYmm: Number(c.offsetYmm || 0) };
    return;
  }
  safeSet(KEYS.PRINTER_CALIB, c);
}

export async function savePrinterCalibAsync(c) {
  savePrinterCalib(c);
  if (cloudState.enabled && cloudState.authenticated) {
    cloudState.syncing = true;
    notifyCloud();
    try {
      await apiJson('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ printerCalib: c })
      });
      cloudState.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      cloudState.error = err.message;
      throw err;
    } finally {
      cloudState.syncing = false;
      notifyCloud();
    }
  }
}

export function exportAllDataJson() {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    templates: loadTemplates(),
    history: loadHistory(),
    printerCalib: loadPrinterCalib()
  }, null, 2);
}

export function importAllDataJson(str) {
  const p = JSON.parse(str);
  if (Array.isArray(p.templates)) safeSet(KEYS.TEMPLATES, p.templates);
  if (Array.isArray(p.history)) safeSet(KEYS.HISTORY, p.history);
  if (p.printerCalib) safeSet(KEYS.PRINTER_CALIB, p.printerCalib);
  return { templates: loadTemplates(), history: loadHistory() };
}

async function cloudImportPayload(payload) {
  cloudState.syncing = true;
  cloudState.error = null;
  notifyCloud();
  try {
    const res = await apiJson('/api/import', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    cloudState.lastSyncedAt = new Date().toISOString();
    return res;
  } catch (err) {
    cloudState.error = err.message;
    throw err;
  } finally {
    cloudState.syncing = false;
    notifyCloud();
  }
}

export async function importAllDataJsonAsync(str, mode = 'replace') {
  const p = JSON.parse(str);
  if (cloudState.enabled && cloudState.authenticated) {
    await cloudImportPayload({
      templates: Array.isArray(p.templates) ? p.templates : undefined,
      history: Array.isArray(p.history) ? p.history : undefined,
      printerCalib: p.printerCalib || undefined,
      mode
    });
    await cloudFetchAll();
    return { templates: loadTemplates(), history: loadHistory() };
  }
  return importAllDataJson(str);
}
