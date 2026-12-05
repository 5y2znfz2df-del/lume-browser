// Lume 新标签页：搜索、瓦片导航与轻量自定义（强调色 / 悬浮按钮开关）。

const ACCENT_KEY = 'lume.accent';
const FAB_KEY = 'lume.showFab';
const ENGINE_KEY = 'lume.searchEngine';
const ACCENTS = ['#4c6fff', '#ff7a59', '#34c759'];
const DEFAULT_ACCENT = '#4c6fff';

// 搜索引擎：默认 Bing，可在新标签页搜索框右侧切换。
const ENGINES = [
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=' },
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=' },
  { id: 'baidu', name: '百度', url: 'https://www.baidu.com/s?wd=' },
  { id: 'so360', name: '360 搜索', url: 'https://www.so.com/s?q=' },
  { id: 'sogou', name: '搜狗', url: 'https://www.sogou.com/web?query=' },
];
const DEFAULT_ENGINE = 'bing';

const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');
const engineBtn = document.getElementById('engineBtn');
const engineName = document.getElementById('engineName');
const engineMenu = document.getElementById('engineMenu');
const accountBtn = document.getElementById('accountBtn');
const customizeBtn = document.getElementById('customizeBtn');
const customize = document.getElementById('customize');
const toggleFab = document.getElementById('toggleFab');
const resetBtn = document.getElementById('resetBtn');

/* ---------------- 设置同步 ---------------- */

// 悬浮按钮运行在网页里，只能读 chrome.storage，这里同步一份。
function syncSetting(patch) {
  try {
    const task = chrome.storage?.local?.set(patch);
    if (task?.catch) task.catch(() => {});
  } catch {
    // storage 不可用时仅保留 localStorage。
  }
}

/* ---------------- 强调色 ---------------- */

function readAccent() {
  const stored = localStorage.getItem(ACCENT_KEY);
  return ACCENTS.includes(stored) ? stored : DEFAULT_ACCENT;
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

/* ---------------- 悬浮按钮开关 ---------------- */

function readShowFab() {
  return localStorage.getItem(FAB_KEY) !== '0';
}

function saveShowFab(show) {
  localStorage.setItem(FAB_KEY, show ? '1' : '0');
  syncSetting({ showFab: show });
}

/* ---------------- 搜索引擎 ---------------- */

function readEngine() {
  const stored = localStorage.getItem(ENGINE_KEY);
  return ENGINES.some((engine) => engine.id === stored) ? stored : DEFAULT_ENGINE;
}

function getEngine(id) {
  return ENGINES.find((engine) => engine.id === id) || ENGINES[0];
}

function applyEngine(id) {
  const engine = getEngine(id);
  engineName.textContent = engine.name;
  searchInput.placeholder = `在 ${engine.name} 中搜索`;
  for (const item of engineMenu.querySelectorAll('.engine-item')) {
    item.setAttribute('aria-selected', String(item.dataset.engine === engine.id));
  }
  return engine.id;
}

function saveEngine(id) {
  const value = applyEngine(id);
  localStorage.setItem(ENGINE_KEY, value);
  syncSetting({ searchEngine: value });
}

function setEngineMenuOpen(open) {
  engineMenu.hidden = !open;
  engineBtn.setAttribute('aria-expanded', String(open));
}

function buildEngineMenu() {
  const check = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  for (const engine of ENGINES) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'engine-item';
    item.dataset.engine = engine.id;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    item.innerHTML = `<span>${engine.name}</span>${check}`;
    item.addEventListener('click', () => {
      saveEngine(engine.id);
      setEngineMenuOpen(false);
      searchInput.focus();
    });
    engineMenu.appendChild(item);
  }
}

/* ---------------- 搜索 ---------------- */

async function runSearch() {
  const text = searchInput.value.trim();
  if (!text) {
    searchInput.focus();
    return;
  }
  const engine = getEngine(readEngine());
  // 直接按所选引擎拼 URL，保证切换立即生效（chrome.search 无法指定引擎）。
  location.href = engine.url + encodeURIComponent(text);
}

/* ---------------- 自定义浮层 ---------------- */

function setCustomizeOpen(open) {
  customize.hidden = !open;
  customizeBtn.setAttribute('aria-expanded', String(open));
}

/* ---------------- 事件 ---------------- */

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  runSearch();
});

engineBtn.addEventListener('click', () => {
  setEngineMenuOpen(engineMenu.hidden);
});

document.addEventListener('click', (event) => {
  if (engineMenu.hidden) return;
  if (engineMenu.contains(event.target) || engineBtn.contains(event.target)) return;
  setEngineMenuOpen(false);
});

accountBtn.addEventListener('click', () => {
  location.href = 'https://accounts.google.com/ServiceLogin?continue=https://www.google.com';
});

for (const tile of document.querySelectorAll('[data-tile]')) {
  tile.addEventListener('click', () => {
    const kind = tile.dataset.tile;
    if (kind === 'search') {
      searchInput.focus();
      searchInput.select();
      return;
    }
    location.href = `pages.html#${kind}`;
  });
}

customizeBtn.addEventListener('click', () => {
  setCustomizeOpen(customize.hidden);
});

document.addEventListener('click', (event) => {
  if (customize.hidden) return;
  if (customize.contains(event.target) || customizeBtn.contains(event.target)) return;
  setCustomizeOpen(false);
});

for (const swatch of document.querySelectorAll('.swatch')) {
  swatch.addEventListener('click', () => saveAccent(swatch.dataset.accent));
}

toggleFab.addEventListener('change', () => saveShowFab(toggleFab.checked));

resetBtn.addEventListener('click', () => {
  localStorage.removeItem(ACCENT_KEY);
  localStorage.removeItem(FAB_KEY);
  localStorage.removeItem(ENGINE_KEY);
  applyAccent(DEFAULT_ACCENT);
  applyEngine(DEFAULT_ENGINE);
  toggleFab.checked = true;
  syncSetting({ accent: DEFAULT_ACCENT, showFab: true, searchEngine: DEFAULT_ENGINE });
});

document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  event.preventDefault();
  searchInput.focus();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !customize.hidden) setCustomizeOpen(false);
  if (event.key === 'Escape' && !engineMenu.hidden) setEngineMenuOpen(false);
});

/* ---------------- 初始化 ---------------- */

applyAccent(readAccent());
toggleFab.checked = readShowFab();
customizeBtn.setAttribute('aria-expanded', 'false');
buildEngineMenu();
applyEngine(readEngine());
searchInput.focus();
