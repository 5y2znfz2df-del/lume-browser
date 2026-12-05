// Lume 内部页面：书签 / 历史 / 下载 / 应用 / 设置（hash 路由，纯原生）。

import { PROVIDER_LIST } from './providers.js';

const ACCENT_KEY = 'lume.accent';
const FAB_KEY = 'lume.showFab';
const PROVIDER_KEY = 'lume.defaultProvider';
const ACCENTS = ['#4c6fff', '#ff7a59', '#34c759'];
const DEFAULT_ACCENT = '#4c6fff';

const els = {
  backBtn: document.getElementById('backBtn'),
  pgTitle: document.getElementById('pgTitle'),
  historySearch: document.getElementById('historySearch'),
  bookmarkCount: document.getElementById('bookmarkCount'),
  historyCount: document.getElementById('historyCount'),
  downloadCount: document.getElementById('downloadCount'),
  appCount: document.getElementById('appCount'),
  bookmarksBody: document.getElementById('bookmarksBody'),
  historyBody: document.getElementById('historyBody'),
  downloadsBody: document.getElementById('downloadsBody'),
  appsBody: document.getElementById('appsBody'),
  toggleFab: document.getElementById('toggleFab'),
  defaultProvider: document.getElementById('defaultProvider'),
  openPanel: document.getElementById('openPanel'),
  toast: document.getElementById('toast')
};

const ROUTES = {
  bookmarks: { title: '书签', render: renderBookmarks },
  history: { title: '历史', render: renderHistory },
  downloads: { title: '下载', render: renderDownloads },
  apps: { title: '应用', render: renderApps },
  settings: { title: '设置', render: renderSettings }
};

let toastTimer = 0;

/* ---------------- 通用 ---------------- */

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function emptyState(message) {
  const box = document.createElement('div');
  box.className = 'empty-state';
  box.innerHTML =
    '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="8.2"/><path d="M8.5 12h7"/></svg>';
  const text = document.createElement('p');
  text.textContent = message;
  box.append(text);
  return box;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isWebUrl(url) {
  return /^https?:\/\//i.test(String(url || ''));
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function clockOf(timestamp) {
  const date = new Date(timestamp || 0);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function dayLabel(timestamp) {
  const date = new Date(timestamp || 0);
  if (Number.isNaN(date.getTime())) return '未知日期';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '未知大小';
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
}

function faviconUrl(url) {
  try {
    return chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`);
  } catch {
    return '';
  }
}

function favicon(url) {
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.src = faviconUrl(url);
  image.addEventListener('error', () => {
    const fallback = document.createElement('span');
    fallback.className = 'favicon-fallback';
    fallback.textContent = (hostOf(url)[0] || '•').toUpperCase();
    image.replaceWith(fallback);
  });
  return image;
}

/* ---------------- 路由 ---------------- */

function currentRoute() {
  // 兼容 #settings 与 #/settings 两种写法。
  const key = location.hash.replace(/^#\/?/, '');
  return ROUTES[key] ? key : 'bookmarks';
}

async function showRoute() {
  const key = currentRoute();
  const route = ROUTES[key];

  for (const name of Object.keys(ROUTES)) {
    document.getElementById(`panel-${name}`).hidden = name !== key;
  }
  for (const link of document.querySelectorAll('.pg-nav-item')) {
    link.classList.toggle('active', link.dataset.nav === key);
  }
  els.pgTitle.textContent = route.title;
  document.title = `Lume · ${route.title}`;

  try {
    await route.render();
  } catch (error) {
    console.warn('[Lume] 页面渲染失败', error);
  }
}

/* ---------------- 书签 ---------------- */

function countBookmarks(node) {
  if (node.url) return 1;
  return (node.children || []).reduce((sum, child) => sum + countBookmarks(child), 0);
}

function bookmarkItem(node) {
  // 非 http(s) 地址（如 chrome://）无法从扩展页跳转，只展示不设链接。
  const link = document.createElement(isWebUrl(node.url) ? 'a' : 'div');
  link.className = 'bookmark-item';
  if (link.tagName === 'A') link.href = node.url;
  link.title = node.url;

  const title = document.createElement('span');
  title.className = 'bm-title';
  title.textContent = node.title || node.url;

  const url = document.createElement('span');
  url.className = 'bm-url';
  url.textContent = hostOf(node.url);

  link.append(favicon(node.url), title, url);
  return link;
}

function folderNode(node) {
  const details = document.createElement('details');
  details.className = 'bookmark-folder';

  const summary = document.createElement('summary');
  summary.innerHTML =
    '<svg class="chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="m9 6 6 6-6 6"/></svg>';
  const label = document.createElement('span');
  label.textContent = node.title || '未命名文件夹';
  const count = document.createElement('span');
  count.className = 'folder-count';
  count.textContent = String(countBookmarks(node));
  summary.append(label, count);
  details.append(summary);

  const body = document.createElement('div');
  body.className = 'folder-body';
  for (const child of node.children || []) {
    body.append(child.url ? bookmarkItem(child) : folderNode(child));
  }
  details.append(body);
  return details;
}

async function renderBookmarks() {
  els.bookmarksBody.textContent = '';
  let roots = [];
  try {
    const tree = await chrome.bookmarks.getTree();
    roots = tree?.[0]?.children || [];
  } catch {
    els.bookmarkCount.textContent = '';
    els.bookmarksBody.append(emptyState('无法读取书签，请检查扩展权限。'));
    return;
  }

  const total = roots.reduce((sum, node) => sum + countBookmarks(node), 0);
  els.bookmarkCount.textContent = total ? `${total} 个` : '';

  const visible = roots.filter((node) => countBookmarks(node) > 0);
  if (!visible.length) {
    els.bookmarksBody.append(emptyState('还没有书签，在网页上点星标即可收藏。'));
    return;
  }

  for (const root of visible) {
    const folder = folderNode(root);
    folder.open = true;
    els.bookmarksBody.append(folder);
  }
}

/* ---------------- 历史 ---------------- */

function historyRow(item) {
  const link = document.createElement('a');
  link.className = 'history-item';
  link.href = item.url;
  link.title = item.url;

  const main = document.createElement('div');
  main.className = 'history-main';
  const title = document.createElement('div');
  title.className = 'history-title';
  title.textContent = item.title || item.url;
  const domain = document.createElement('div');
  domain.className = 'history-domain';
  domain.textContent = hostOf(item.url);
  main.append(title, domain);

  const time = document.createElement('span');
  time.className = 'history-time';
  time.textContent = clockOf(item.lastVisitTime);

  link.append(main, time);
  return link;
}

async function renderHistory() {
  const query = els.historySearch.value.trim();
  els.historyBody.textContent = '';

  let items = [];
  try {
    items = await chrome.history.search({ text: query, maxResults: 200, startTime: 0 });
  } catch {
    els.historyCount.textContent = '';
    els.historyBody.append(emptyState('无法读取历史记录，请检查扩展权限。'));
    return;
  }

  items = items
    .filter((item) => isWebUrl(item.url))
    .sort((a, b) => (b.lastVisitTime || 0) - (a.lastVisitTime || 0));
  els.historyCount.textContent = items.length ? `${items.length} 条` : '';

  if (!items.length) {
    els.historyBody.append(emptyState(query ? '没有匹配的历史记录。' : '还没有历史记录。'));
    return;
  }

  const groups = new Map();
  for (const item of items) {
    const label = dayLabel(item.lastVisitTime);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }

  for (const [label, list] of groups) {
    const section = document.createElement('section');
    section.className = 'history-day';
    const heading = document.createElement('h3');
    heading.textContent = label;
    section.append(heading);
    for (const item of list) section.append(historyRow(item));
    els.historyBody.append(section);
  }
}

/* ---------------- 下载 ---------------- */

const DOWNLOAD_STATES = {
  in_progress: { text: '下载中', className: 'warn' },
  complete: { text: '已完成', className: 'ok' },
  interrupted: { text: '失败', className: 'fail' }
};

function downloadRow(item) {
  const row = document.createElement('div');
  row.className = 'download-item';

  const icon = document.createElement('span');
  icon.className = 'download-icon';
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 4.6v9.2M8.4 10.4 12 14l3.6-3.6"/><path d="M5 17.4v1A1.6 1.6 0 0 0 6.6 20h10.8a1.6 1.6 0 0 0 1.6-1.6v-1"/></svg>';

  const main = document.createElement('div');
  main.className = 'download-main';
  const name = document.createElement('div');
  name.className = 'download-name';
  name.textContent = item.filename || '未知文件';
  name.title = item.filename || '';
  const meta = document.createElement('div');
  meta.className = 'download-meta';

  const state = DOWNLOAD_STATES[item.state] || { text: item.state || '未知', className: '' };
  const badge = document.createElement('span');
  badge.className = `badge ${state.className}`.trim();
  badge.textContent = state.text;

  const size = document.createElement('span');
  size.textContent = formatBytes(item.fileSize ?? item.totalBytes);

  const time = document.createElement('span');
  const date = new Date(item.startTime || 0);
  time.textContent = Number.isNaN(date.getTime()) ? '' : `${dayLabel(item.startTime)} ${clockOf(item.startTime)}`;

  meta.append(badge, size, time);
  main.append(name, meta);

  const reveal = document.createElement('button');
  reveal.type = 'button';
  reveal.className = 'pill-btn small';
  reveal.textContent = '在文件夹中显示';
  reveal.addEventListener('click', async () => {
    try {
      await chrome.downloads.show(item.id);
    } catch {
      toast('无法定位该文件，可能已被移动或删除。');
    }
  });

  row.append(icon, main, reveal);
  return row;
}

async function renderDownloads() {
  els.downloadsBody.textContent = '';
  let items = [];
  try {
    items = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 100 });
  } catch {
    els.downloadCount.textContent = '';
    els.downloadsBody.append(emptyState('无法读取下载记录，请检查扩展权限。'));
    return;
  }

  items = items.filter(Boolean);
  els.downloadCount.textContent = items.length ? `${items.length} 条` : '';
  if (!items.length) {
    els.downloadsBody.append(emptyState('还没有下载记录。'));
    return;
  }

  for (const item of items) els.downloadsBody.append(downloadRow(item));
}

/* ---------------- 应用 ---------------- */

const APP_TYPES = {
  extension: '扩展',
  hosted_app: '应用',
  packaged_app: '应用',
  legacy_packaged_app: '应用',
  theme: '主题'
};

function appCard(item) {
  const card = document.createElement('div');
  card.className = 'app-card';

  const icon = document.createElement('span');
  icon.className = 'app-icon';
  const best = (item.icons || []).slice().sort((a, b) => b.size - a.size)[0];
  if (best?.url) {
    const image = document.createElement('img');
    image.src = best.url;
    image.alt = '';
    image.addEventListener('error', () => image.remove());
    icon.append(image);
  } else {
    icon.textContent = (item.name || '?').trim().slice(0, 1).toUpperCase();
  }

  const main = document.createElement('div');
  main.className = 'app-main';
  const name = document.createElement('div');
  name.className = 'app-name';
  name.textContent = item.name || '未命名';
  name.title = item.name || '';
  const meta = document.createElement('div');
  meta.className = 'app-meta';
  meta.textContent = `${APP_TYPES[item.type] || '扩展'} · v${item.version || '0'} · ${item.enabled ? '已启用' : '已停用'}`;
  main.append(name, meta);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'pill-btn small';
  toggle.textContent = item.enabled ? '停用' : '启用';
  toggle.addEventListener('click', async () => {
    toggle.disabled = true;
    try {
      await chrome.management.setEnabled(item.id, !item.enabled);
    } catch {
      toast('无法修改该项目的启用状态。');
    }
    await renderApps();
  });

  card.append(icon, main, toggle);
  return card;
}

async function renderApps() {
  els.appsBody.textContent = '';
  let items = [];
  try {
    items = await chrome.management.getAll();
  } catch {
    els.appCount.textContent = '';
    els.appsBody.append(emptyState('无法读取已安装的扩展，请检查扩展权限。'));
    return;
  }

  items = items
    .filter((item) => item && item.id !== chrome.runtime.id)
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.name || '').localeCompare(b.name || ''));

  els.appCount.textContent = items.length ? `${items.length} 个` : '';
  if (!items.length) {
    els.appsBody.append(emptyState('没有其他已安装的扩展或应用。'));
    return;
  }

  for (const item of items) els.appsBody.append(appCard(item));
}

/* ---------------- 设置 ---------------- */

function readAccent() {
  const stored = localStorage.getItem(ACCENT_KEY);
  return ACCENTS.includes(stored) ? stored : DEFAULT_ACCENT;
}

function syncSetting(patch) {
  try {
    const task = chrome.storage?.local?.set(patch);
    if (task?.catch) task.catch(() => {});
  } catch {
    // storage 不可用时仅保留 localStorage。
  }
}

function applyAccent(accent) {
  const value = ACCENTS.includes(accent) ? accent : DEFAULT_ACCENT;
  document.documentElement.style.setProperty('--lume-accent', value);
  for (const swatch of document.querySelectorAll('.swatch')) {
    swatch.classList.toggle('selected', swatch.dataset.accent === value);
  }
  return value;
}

function saveAccent(accent) {
  const value = applyAccent(accent);
  localStorage.setItem(ACCENT_KEY, value);
  syncSetting({ accent: value });
}

function resetProviderOptions() {
  els.defaultProvider.textContent = '';
  const none = new Option('跟随上次使用', '');
  els.defaultProvider.add(none);
  for (const provider of PROVIDER_LIST) {
    els.defaultProvider.add(new Option(provider.label, provider.id));
  }
  const stored = localStorage.getItem(PROVIDER_KEY) || '';
  els.defaultProvider.value = PROVIDER_LIST.some((item) => item.id === stored) ? stored : '';
}

async function renderSettings() {
  applyAccent(readAccent());
  els.toggleFab.checked = localStorage.getItem(FAB_KEY) !== '0';
  if (!els.defaultProvider.options.length) resetProviderOptions();
}

async function openAiPanel() {
  let opened = false;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'lume-open-fab' });
    opened = Boolean(response?.ok);
  } catch {
    opened = false;
  }
  if (opened) return;

  // 当前标签是扩展页，页面里没有悬浮球：回退到浏览器原生侧边面板。
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    return;
  } catch {
    toast('请先在普通网页中点击右下角的 Lume 光球。');
  }
}

/* ---------------- 事件绑定 ---------------- */

els.backBtn.addEventListener('click', () => {
  if (history.length > 1) history.back();
  else location.href = 'newtab.html';
});

let historyTimer = 0;
els.historySearch.addEventListener('input', () => {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    renderHistory().catch(() => {});
  }, 220);
});

for (const swatch of document.querySelectorAll('.swatch')) {
  swatch.addEventListener('click', () => saveAccent(swatch.dataset.accent));
}

els.toggleFab.addEventListener('change', () => {
  const show = els.toggleFab.checked;
  localStorage.setItem(FAB_KEY, show ? '1' : '0');
  syncSetting({ showFab: show });
});

els.defaultProvider.addEventListener('change', () => {
  const value = els.defaultProvider.value;
  if (value) localStorage.setItem(PROVIDER_KEY, value);
  else localStorage.removeItem(PROVIDER_KEY);
});

els.openPanel.addEventListener('click', () => {
  openAiPanel().catch(() => toast('打开 AI 面板失败。'));
});

window.addEventListener('hashchange', () => {
  showRoute().catch(() => {});
});

/* ---------------- 启动 ---------------- */

resetProviderOptions();
applyAccent(readAccent());
els.toggleFab.checked = localStorage.getItem(FAB_KEY) !== '0';
showRoute().catch(() => {});
