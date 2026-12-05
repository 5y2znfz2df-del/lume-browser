// Lume AI - local credential store.
//
// Keys live in localStorage under the extension origin. Nothing is sent
// anywhere except to the provider the user picked, in the request header.
// localStorage is not encrypted: anyone with access to this browser profile
// can read it. The UI says so, and exports are plain JSON on purpose.

import { getProvider } from './providers.js';

const STORE_KEY = 'lume.credentials.v1';
const ACTIVE_KEY = 'lume.activeCredential.v1';

function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `cred_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalize(credential) {
  const provider = getProvider(credential?.provider);
  if (!provider) return null;
  const key = String(credential.key || '').trim();
  if (!key && !provider.allowEmptyKey) return null;

  return {
    id: String(credential.id || makeId()),
    provider: provider.id,
    label: String(credential.label || '').trim().slice(0, 40),
    key,
    baseUrl: String(credential.baseUrl || provider.baseUrl || '').trim().replace(/\/+$/, ''),
    model: String(credential.model || provider.defaultModel || '').trim(),
    session: String(credential.session || '').trim(),
    createdAt: Number(credential.createdAt) || Date.now(),
    updatedAt: Number(credential.updatedAt) || Date.now()
  };
}

export function loadAll() {
  const list = safeParse(localStorage.getItem(STORE_KEY), []);
  if (!Array.isArray(list)) return [];
  return list.map(normalize).filter(Boolean);
}

function persist(list) {
  localStorage.setItem(STORE_KEY, JSON.stringify(list));
}

export function getActiveId() {
  const id = localStorage.getItem(ACTIVE_KEY) || '';
  const list = loadAll();
  if (id && list.some((item) => item.id === id)) return id;
  return list[0]?.id || '';
}

export function setActive(id) {
  if (!id) {
    localStorage.removeItem(ACTIVE_KEY);
    return;
  }
  localStorage.setItem(ACTIVE_KEY, id);
}

export function findById(id) {
  return loadAll().find((item) => item.id === id) || null;
}

export function save(input) {
  const list = loadAll();
  const now = Date.now();
  const existing = input.id ? list.find((item) => item.id === input.id) : null;

  const normalized = normalize({
    ...input,
    id: existing?.id || input.id,
    createdAt: existing?.createdAt || now,
    updatedAt: now
  });

  if (!normalized) throw new Error('请填写有效的服务商与 API Key');

  if (existing) {
    const index = list.indexOf(existing);
    list[index] = normalized;
  } else {
    list.push(normalized);
  }

  persist(list);
  if (!getActiveId()) setActive(normalized.id);
  return normalized;
}

export function remove(id) {
  const list = loadAll().filter((item) => item.id !== id);
  persist(list);
  if (localStorage.getItem(ACTIVE_KEY) === id) {
    setActive(list[0]?.id || '');
  }
  return list;
}

export function clear() {
  localStorage.removeItem(STORE_KEY);
  localStorage.removeItem(ACTIVE_KEY);
}

export function maskKey(key) {
  const text = String(key || '');
  if (!text) return '无需 Key';
  if (text.length <= 8) return `${text.slice(0, 2)}••••`;
  return `${text.slice(0, 4)}••••${text.slice(-4)}`;
}

export function exportDocument() {
  return JSON.stringify(
    {
      app: 'Lume AI',
      version: 1,
      exportedAt: new Date().toISOString(),
      warning: '该文件包含明文 API Key，请勿分享或提交到代码仓库。',
      credentials: loadAll()
    },
    null,
    2
  );
}

export function importDocument(text) {
  const payload = safeParse(String(text || ''), null);
  if (!payload) throw new Error('文件不是有效的 JSON');

  const incoming = Array.isArray(payload) ? payload : payload.credentials;
  if (!Array.isArray(incoming)) throw new Error('文件里没有 credentials 数组');

  const list = loadAll();
  let imported = 0;
  let skipped = 0;

  for (const raw of incoming) {
    const normalized = normalize({ ...raw, updatedAt: Date.now() });
    if (!normalized) {
      skipped += 1;
      continue;
    }
    const index = list.findIndex(
      (item) => item.id === normalized.id || (item.provider === normalized.provider && item.key === normalized.key)
    );
    if (index >= 0) {
      list[index] = { ...normalized, createdAt: list[index].createdAt };
    } else {
      list.push(normalized);
    }
    imported += 1;
  }

  persist(list);
  if (!getActiveId()) setActive(list[0]?.id || '');
  return { imported, skipped };
}
