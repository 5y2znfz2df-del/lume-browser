// Lume AI - side panel controller.
//
// Flow: read the active tab with activeTab/scripting, build a prompt, stream
// the answer from the chosen provider, render it as Markdown. Keys never leave
// the machine except in the Authorization header of the request the user asked
// for. No analytics, no proxy, no telemetry.

import {
  PROVIDER_LIST,
  getProvider,
  streamChat,
  fetchModels,
  newSessionId,
  ProviderError
} from './providers.js';
import * as store from './store.js';
import { renderMarkdown, escapeHtml } from './markdown.js';

const $ = (id) => document.getElementById(id);

const els = {
  btnNew: $('btnNew'),
  btnSettings: $('btnSettings'),
  modelSelect: $('modelSelect'),
  pageBar: $('pageBar'),
  pageTitle: $('pageTitle'),
  pageUrl: $('pageUrl'),
  btnSummarize: $('btnSummarize'),
  btnTranslate: $('btnTranslate'),
  messages: $('messages'),
  emptyState: $('emptyState'),
  prompt: $('prompt'),
  btnSelection: $('btnSelection'),
  btnStop: $('btnStop'),
  btnSend: $('btnSend'),
  settings: $('settings'),
  btnCloseSettings: $('btnCloseSettings'),
  credCount: $('credCount'),
  credentialList: $('credentialList'),
  emptyCred: $('emptyCred'),
  credForm: $('credForm'),
  setProvider: $('setProvider'),
  setLabel: $('setLabel'),
  setKey: $('setKey'),
  btnToggleKey: $('btnToggleKey'),
  setBaseUrl: $('setBaseUrl'),
  setModel: $('setModel'),
  btnFetchModels: $('btnFetchModels'),
  btnModelMenu: $('btnModelMenu'),
  modelMenu: $('modelMenu'),
  sessionRow: $('sessionRow'),
  setSession: $('setSession'),
  providerHint: $('providerHint'),
  btnResetForm: $('btnResetForm'),
  btnExport: $('btnExport'),
  btnImport: $('btnImport'),
  btnClear: $('btnClear'),
  fileImport: $('fileImport'),
  toast: $('toast')
};

const SYSTEM_PROMPT = [
  '你是 Lume 浏览器内置的 AI 助手，界面干净克制。',
  '使用与用户相同的语言回答；用户说中文就用中文。',
  '先给结论，再给必要细节。不要寒暄，不要重复问题。',
  '使用 Markdown 排版，代码放进围栏代码块并标注语言。',
  '你不知道的事情直接说明，不要编造链接、引用或数据。',
  '你无法联网，只能依据对话中提供的网页内容与用户输入作答。'
].join('\n');

const state = {
  credentials: [],
  activeId: '',
  history: [],
  tab: null,
  pageText: '',
  pageForTabId: 0,
  busy: false,
  controller: null,
  editingId: '',
  models: [],
  toastTimer: 0
};

const entryByElement = new WeakMap();

function activeCredential() {
  return state.credentials.find((item) => item.id === state.activeId) || null;
}

function clip(text, limit) {
  const value = String(text || '');
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n…（已截断）`;
}

function prettyUrl(url) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.hostname}${path}`.slice(0, 64);
  } catch {
    return String(url || '').slice(0, 64);
  }
}

function toast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, isError ? 4200 : 2200);
}

function autoGrow() {
  els.prompt.style.height = 'auto';
  els.prompt.style.height = `${Math.min(els.prompt.scrollHeight, 148)}px`;
}

function hideEmpty() {
  if (els.emptyState) els.emptyState.hidden = true;
}

function populateProviders() {
  els.setProvider.innerHTML = '';
  for (const provider of PROVIDER_LIST) {
    els.setProvider.add(new Option(provider.label, provider.id));
  }
}

function refreshCredentials() {
  state.credentials = store.loadAll();
  state.activeId = store.getActiveId();
  renderModelSelect();
  renderCredentialList();
}

function renderModelSelect() {
  const select = els.modelSelect;
  select.innerHTML = '';

  if (!state.credentials.length) {
    select.add(new Option('添加密钥以开始', ''));
    select.disabled = true;
    return;
  }

  select.disabled = state.busy;
  for (const credential of state.credentials) {
    const provider = getProvider(credential.provider);
    const label = provider?.label || credential.provider;
    const suffix = credential.label ? ` · ${credential.label}` : '';
    select.add(new Option(`${label} · ${credential.model || '默认模型'}${suffix}`, credential.id));
  }
  select.value = state.activeId;
}

function renderCredentialList() {
  els.credentialList.innerHTML = '';
  els.credCount.textContent = state.credentials.length ? `${state.credentials.length} 个` : '';
  els.emptyCred.hidden = state.credentials.length > 0;

  for (const credential of state.credentials) {
    const provider = getProvider(credential.provider);
    const active = credential.id === state.activeId;

    const row = document.createElement('div');
    row.className = `cred${active ? ' active' : ''}`;

    const radio = document.createElement('button');
    radio.type = 'button';
    radio.className = 'cred-radio';
    radio.title = '设为当前模型';
    radio.dataset.action = 'activate';
    radio.dataset.id = credential.id;
    radio.setAttribute('aria-label', '设为当前模型');

    const info = document.createElement('div');
    info.className = 'cred-info';
    const name = document.createElement('strong');
    name.textContent = credential.label || provider?.label || credential.provider;
    const meta = document.createElement('span');
    meta.textContent = `${provider?.label || credential.provider} · ${credential.model || '默认模型'} · ${store.maskKey(credential.key)}`;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'cred-actions';
    actions.append(
      iconButton('edit', '编辑', '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14.5 5.5 4 4"/>'),
      iconButton('delete', '删除', '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/>')
    );
    for (const button of actions.querySelectorAll('button')) {
      button.dataset.id = credential.id;
    }

    row.append(radio, info, actions);
    els.credentialList.append(row);
  }
}

function iconButton(action, label, paths) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.dataset.action = action;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return button;
}

/* ---------------- settings ---------------- */

function openSettings() {
  els.settings.hidden = false;
  state.editingId = '';
  syncFormDefaults(true);
  renderCredentialList();
  els.setKey.focus();
}

function closeSettings() {
  els.settings.hidden = true;
}

function syncFormDefaults(force) {
  const provider = getProvider(els.setProvider.value);
  if (!provider) return;

  els.providerHint.textContent = provider.hint || '';
  els.setModel.placeholder = provider.modelPlaceholder || '模型 ID';
  els.setBaseUrl.placeholder = provider.baseUrl || 'https://api.example.com/v1';
  els.setKey.placeholder = provider.allowEmptyKey ? '可留空（本地或无鉴权端点）' : '粘贴你的 API Key';

  if (force) {
    els.setBaseUrl.value = provider.baseUrl;
    els.setModel.value = provider.defaultModel || '';
    // 换了服务商，旧的模型列表不再适用。
    state.models = [];
    closeModelMenu();
  }

  if (els.sessionRow) {
    els.sessionRow.hidden = !provider.needsSession;
    if (provider.needsSession && els.setSession) {
      els.setSession.placeholder = provider.sessionHint || '可留空';
    }
  }
}

function resetForm() {
  state.editingId = '';
  els.setLabel.value = '';
  els.setKey.value = '';
  els.setKey.type = 'password';
  els.btnToggleKey.textContent = '显示';
  const provider = getProvider(els.setProvider.value);
  if (provider) {
    els.setBaseUrl.value = provider.baseUrl;
    els.setModel.value = provider.defaultModel || '';
  }
  if (els.setSession) els.setSession.value = '';
  els.setLabel.focus();
}

function fillForm(credential) {
  state.editingId = credential.id;
  els.setProvider.value = credential.provider;
  els.setLabel.value = credential.label || '';
  els.setKey.value = credential.key;
  els.setBaseUrl.value = credential.baseUrl;
  els.setModel.value = credential.model;
  if (els.setSession) els.setSession.value = credential.session || '';
  syncFormDefaults(false);
  els.setKey.focus();
  els.setKey.select();
}

async function ensureHostPermission(baseUrl) {
  let origin;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return false;
  }

  const pattern = `${origin}/*`;
  try {
    if (await chrome.permissions.contains({ origins: [pattern] })) return true;
    return await chrome.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}

async function handleCredentialSubmit(event) {
  event.preventDefault();
  const provider = getProvider(els.setProvider.value);
  if (!provider) return;

  const key = els.setKey.value.trim();
  const baseUrl = els.setBaseUrl.value.trim() || provider.baseUrl;
  const model = els.setModel.value.trim() || provider.defaultModel || '';

  if (!key && !provider.allowEmptyKey) {
    toast('请填写 API Key', true);
    return;
  }
  if (!baseUrl) {
    toast('请填写 Base URL', true);
    return;
  }
  if (!model) {
    toast('请填写模型名', true);
    return;
  }
  try {
    new URL(baseUrl);
  } catch {
    toast('Base URL 格式不正确', true);
    return;
  }

  if (!(await ensureHostPermission(baseUrl))) {
    toast('未授权该域名，请求可能被浏览器拦截', true);
  }

  let session = els.setSession ? els.setSession.value.trim() : '';
  if (provider.needsSession && !session) session = newSessionId();

  try {
    store.save({
      id: state.editingId || undefined,
      provider: provider.id,
      label: els.setLabel.value.trim(),
      key,
      baseUrl,
      model,
      session
    });
    refreshCredentials();
    resetForm();
    toast('已保存到本机');
  } catch (error) {
    toast(error.message || '保存失败', true);
  }
}

// 自定义下拉：datalist 的原生箭头在侧边栏里点不动，这里自己画一个。
function renderModelMenu() {
  const menu = els.modelMenu;
  if (!menu) return;

  const keyword = els.setModel.value.trim().toLowerCase();
  const items = keyword
    ? state.models.filter((id) => id.toLowerCase().includes(keyword))
    : state.models;

  menu.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'model-menu-empty';
    empty.textContent = state.models.length
      ? '没有匹配的模型'
      : '还没有模型列表，先点「从上游获取」';
    menu.append(empty);
    return;
  }

  for (const id of items) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = id;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(id === els.setModel.value.trim()));
    // 阻止 label 的默认转发，否则点击选项会被当成点击输入框。
    item.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    item.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      els.setModel.value = id;
      closeModelMenu();
    });
    menu.append(item);
  }
}

function openModelMenu() {
  if (!els.modelMenu) return;
  renderModelMenu();
  els.modelMenu.hidden = false;
  els.btnModelMenu?.setAttribute('aria-expanded', 'true');
}

function closeModelMenu() {
  if (!els.modelMenu) return;
  els.modelMenu.hidden = true;
  els.btnModelMenu?.setAttribute('aria-expanded', 'false');
}

function toggleModelMenu() {
  if (!els.modelMenu) return;
  if (!els.modelMenu.hidden) {
    closeModelMenu();
    return;
  }
  // 还没拉过列表就直接帮用户拉一次，点箭头即有反馈。
  if (!state.models.length) {
    fetchModelList();
    return;
  }
  openModelMenu();
}

// 拉取服务商模型列表（OpenAI 兼容 GET /models），填进自定义下拉。
async function fetchModelList() {
  const provider = getProvider(els.setProvider.value);
  if (!provider || !els.btnFetchModels) return;

  const baseUrl = els.setBaseUrl.value.trim() || provider.baseUrl;
  if (!baseUrl) {
    toast('请先填写 Base URL', true);
    els.setBaseUrl.focus();
    return;
  }
  try {
    new URL(baseUrl);
  } catch {
    toast('Base URL 格式不正确', true);
    return;
  }

  if (!(await ensureHostPermission(baseUrl))) {
    toast('未授权该域名，无法获取模型列表', true);
    return;
  }

  const label = els.btnFetchModels.textContent;
  els.btnFetchModels.disabled = true;
  els.btnFetchModels.textContent = '获取中…';
  try {
    const ids = await fetchModels({
      credential: {
        provider: provider.id,
        key: els.setKey.value.trim(),
        baseUrl,
        session: els.setSession ? els.setSession.value.trim() : ''
      }
    });
    if (!ids.length) {
      toast('上游没有返回模型列表', true);
      return;
    }

    state.models = ids;
    if (ids.length === 1) {
      els.setModel.value = ids[0];
      closeModelMenu();
    } else {
      openModelMenu();
    }
    toast(`已获取 ${ids.length} 个模型，点右侧箭头选择`);
  } catch (error) {
    toast(error.message || '获取模型列表失败', true);
  } finally {
    els.btnFetchModels.disabled = false;
    els.btnFetchModels.textContent = label;
  }
}

function downloadKeys() {
  const blob = new Blob([store.exportDocument()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'lume-keys.json';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('已导出，注意文件里有明文密钥', true);
}

async function importKeys(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const result = store.importDocument(text);
    refreshCredentials();
    toast(`导入 ${result.imported} 个${result.skipped ? `，跳过 ${result.skipped} 个` : ''}`);
  } catch (error) {
    toast(error.message || '导入失败', true);
  } finally {
    els.fileImport.value = '';
  }
}

/* ---------------- messages ---------------- */

function appendUser(text) {
  hideEmpty();
  const row = document.createElement('div');
  row.className = 'msg user';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  row.append(bubble);
  els.messages.append(row);
  scrollToBottom();
  return row;
}

function appendAssistant() {
  hideEmpty();
  const row = document.createElement('div');
  row.className = 'msg assistant';

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.textContent = 'AI';

  const body = document.createElement('div');
  body.className = 'msg-body';

  const reasoning = document.createElement('details');
  reasoning.className = 'reasoning';
  reasoning.hidden = true;
  const summary = document.createElement('summary');
  summary.textContent = '思考过程';
  const reasoningText = document.createElement('div');
  reasoning.append(summary, reasoningText);

  const bubble = document.createElement('div');
  bubble.className = 'bubble markdown';

  body.append(reasoning, bubble);
  row.append(avatar, body);
  els.messages.append(row);
  scrollToBottom();

  const entry = {
    element: row,
    bubble,
    reasoning,
    reasoningText,
    content: '',
    reasoningContent: '',
    copyText: '',
    actions: null
  };
  entryByElement.set(row, entry);
  return entry;
}

function paintAssistant(entry, content, reasoning) {
  entry.content = content;
  entry.reasoningContent = reasoning;

  if (reasoning) {
    entry.reasoning.hidden = false;
    entry.reasoningText.textContent = reasoning;
  }

  const visible = content || (reasoning ? '正在思考…' : '');
  entry.bubble.innerHTML = visible
    ? `${renderMarkdown(visible)}<span class="stream-caret"></span>`
    : '<span class="stream-caret"></span>';
  scrollToBottom();
}

function finishAssistant(entry, { content, reasoning, stopped, error }) {
  if (reasoning) {
    entry.reasoning.hidden = false;
    entry.reasoningText.textContent = reasoning;
  }

  entry.bubble.classList.remove('error-text');

  if (error) {
    entry.bubble.innerHTML = `<p>${escapeHtml(error)}</p>`;
    entry.bubble.classList.add('error-text');
    entry.copyText = '';
  } else if (!content) {
    entry.bubble.innerHTML = `<p>${stopped ? '已停止' : '没有返回内容'}</p>`;
    entry.copyText = '';
  } else {
    entry.bubble.innerHTML = renderMarkdown(content);
    entry.copyText = content;
    if (stopped) {
      const note = document.createElement('p');
      note.className = 'stopped-note';
      note.textContent = '（已停止生成）';
      entry.bubble.append(note);
    }
  }

  entry.actions = document.createElement('div');
  entry.actions.className = 'msg-actions';
  if (entry.copyText) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'mini-btn';
    copy.dataset.action = 'copy';
    copy.textContent = '复制回复';
    entry.actions.append(copy);
  }
  entry.element.querySelector('.msg-body').append(entry.actions);
  scrollToBottom();
}

async function copyText(text) {
  const value = String(text || '');
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    toast('已复制');
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      document.execCommand('copy');
      toast('已复制');
    } catch {
      toast('复制失败', true);
    }
    area.remove();
  }
}

function scrollToBottom() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

function clearConversation() {
  if (state.controller) state.controller.abort();
  state.history = [];
  for (const row of els.messages.querySelectorAll('.msg')) row.remove();
  if (els.emptyState) els.emptyState.hidden = false;
  els.prompt.value = '';
  autoGrow();
  els.prompt.focus();
}

/* ---------------- page context ---------------- */

function isUsableTab(tab) {
  return Boolean(tab?.id && /^https?:/i.test(tab.url || ''));
}

async function refreshTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tab || null;
  } catch {
    state.tab = null;
  }

  const usable = isUsableTab(state.tab);
  els.pageBar.classList.toggle('connected', usable);
  els.pageTitle.textContent = usable ? state.tab.title || '未命名页面' : '此页面不可读取';
  els.pageUrl.textContent = usable ? prettyUrl(state.tab.url) : '打开普通网页后再试';
  els.btnSummarize.disabled = !usable;
  els.btnTranslate.disabled = !usable;

  if (!usable || state.pageForTabId !== state.tab.id) {
    state.pageText = '';
    state.pageForTabId = usable ? state.tab.id : 0;
  }

  void detectForeignPage(usable);
}

// 自动识别非中文页面，把「翻译本页」按钮标记出来，点击即可整页翻译。
async function detectForeignPage(usable) {
  els.btnTranslate.textContent = '翻译本页';
  if (!usable) return;

  const tabId = state.tab.id;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        lang: (document.documentElement.lang || '').toLowerCase(),
        sample: String(document.body?.innerText || '').slice(0, 500)
      })
    });
    // 用户已切到别的标签，丢弃过期结果
    if (!state.tab || state.tab.id !== tabId) return;

    const lang = String(result?.lang || '');
    const sample = String(result?.sample || '');
    const cjk = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
    const foreign = lang
      ? !lang.startsWith('zh')
      : sample.length > 40 && cjk / sample.length < 0.05;
    els.btnTranslate.textContent = foreign ? '翻译本页 · 非中文' : '翻译本页';
  } catch {
    // chrome:// 等受限页面读不到内容，保持默认文案
  }
}

function extractPageText() {
  const candidates = ['article', 'main', '[role="main"]', '#content', '.article', '.post', '.markdown-body'];
  let root = null;

  for (const selector of candidates) {
    const node = document.querySelector(selector);
    if (node && (node.textContent || '').trim().length > 300) {
      root = node;
      break;
    }
  }
  root = root || document.body;
  if (!root) return '';

  const clone = root.cloneNode(true);
  clone
    .querySelectorAll('script,style,noscript,svg,iframe,form,nav,aside,footer,header,button,select')
    .forEach((node) => node.remove());

  const text = (clone.innerText || clone.textContent || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text.slice(0, 24000);
}

async function ensurePageText() {
  if (!isUsableTab(state.tab)) throw new Error('当前页面不支持读取正文');
  if (state.pageText) return state.pageText;

  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId: state.tab.id },
    func: extractPageText
  });

  const text = String(result || '').trim();
  if (!text) throw new Error('这个页面没有可读取的正文');
  state.pageText = text;
  return text;
}

async function getSelectionText() {
  if (!isUsableTab(state.tab)) return '';
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId: state.tab.id },
      func: () => String(window.getSelection()?.toString() || '').slice(0, 8000)
    });
    return String(result || '').trim();
  } catch {
    return '';
  }
}

function pageErrorText(error) {
  const message = String(error?.message || error || '');
  if (/cannot access|Cannot access|extensions gallery|chrome:\/\//i.test(message)) {
    return '无法读取该页面，请点击工具栏图标或按 Alt+Shift+P 后再试';
  }
  return message || '读取网页失败';
}

/* ---------------- chat ---------------- */

function formatError(error) {
  if (error instanceof ProviderError) return error.message;
  if (error?.name === 'TypeError') return '网络请求失败：检查网络或服务商地址';
  return error?.message || '请求失败';
}

async function ask({ displayUser, apiUser }) {
  if (state.busy) return;

  const credential = activeCredential();
  if (!credential) {
    openSettings();
    toast('先添加一个 API 密钥', true);
    return;
  }

  const provider = getProvider(credential.provider);
  if (!(credential.model || provider?.defaultModel)) {
    openSettings();
    toast('先填写模型名', true);
    return;
  }

  appendUser(displayUser);
  const entry = appendAssistant();
  state.busy = true;
  state.controller = new AbortController();
  toggleBusy(true);

  let content = '';
  let reasoning = '';
  let lastPaint = 0;
  let timer = 0;

  const paint = (force = false) => {
    const now = performance.now();
    if (!force && now - lastPaint < 80) {
      if (!timer) {
        timer = setTimeout(() => {
          timer = 0;
          paint(true);
        }, 80);
      }
      return;
    }
    lastPaint = now;
    paintAssistant(entry, content, reasoning);
  };

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...state.history.slice(-12),
    { role: 'user', content: apiUser }
  ];

  try {
    const result = await streamChat({
      credential,
      messages,
      signal: state.controller.signal,
      onDelta: (chunk) => {
        content += chunk;
        paint();
      },
      onReasoning: (chunk) => {
        reasoning += chunk;
        paint();
      }
    });

    content = result.content || content;
    reasoning = result.reasoning || reasoning;
    if (timer) clearTimeout(timer);
    paintAssistant(entry, content, reasoning);

    state.history.push({ role: 'user', content: displayUser });
    state.history.push({ role: 'assistant', content });
    finishAssistant(entry, { content, reasoning, stopped: false });
  } catch (error) {
    if (timer) clearTimeout(timer);
    const stopped = error?.name === 'AbortError';

    if (stopped) {
      if (content) {
        state.history.push({ role: 'user', content: displayUser });
        state.history.push({ role: 'assistant', content });
      }
      finishAssistant(entry, { content, reasoning, stopped: true });
    } else {
      finishAssistant(entry, { content, reasoning, stopped: false, error: formatError(error) });
    }
  } finally {
    state.busy = false;
    state.controller = null;
    toggleBusy(false);
    els.prompt.focus();
  }
}

function toggleBusy(busy) {
  els.btnSend.hidden = busy;
  els.btnStop.hidden = !busy;
  els.modelSelect.disabled = busy || !state.credentials.length;
  els.btnSummarize.disabled = busy || !isUsableTab(state.tab);
  els.btnTranslate.disabled = busy || !isUsableTab(state.tab);
  els.prompt.disabled = false;
}

async function handleTranslate() {
  if (state.busy) return;

  // Selected text wins: translate just the fragment the user highlighted.
  const selection = await getSelectionText();
  if (selection) {
    await ask({
      displayUser: `翻译选中内容：\n“${clip(selection, 160)}”`,
      apiUser: [
        '把下面这段内容翻译成简体中文。保留原有语气、术语和人名，不要添加解释。',
        '',
        '"""',
        clip(selection, 8000),
        '"""'
      ].join('\n')
    });
    return;
  }

  try {
    const page = await ensurePageText();
    await ask({
      displayUser: '翻译本页',
      apiUser: [
        '把下面这个网页的正文翻译成简体中文。',
        `标题：${state.tab?.title || '未命名'}`,
        `地址：${state.tab?.url || ''}`,
        '要求：按原文段落顺序输出译文，保留标题层级、列表和代码块；专有名词首次出现时保留原文。',
        '正文：',
        '"""',
        clip(page, 16000),
        '"""'
      ].join('\n')
    });
  } catch (error) {
    toast(pageErrorText(error), true);
  }
}

async function handleSummary() {
  if (state.busy) return;
  try {
    const page = await ensurePageText();
    const apiUser = [
      '请阅读并总结这个网页。',
      `标题：${state.tab?.title || '未命名'}`,
      `地址：${state.tab?.url || ''}`,
      '正文：',
      '"""',
      clip(page, 16000),
      '"""',
      '',
      '先用要点列出核心内容，再给出一句话结论。'
    ].join('\n');

    await ask({ displayUser: '总结本页', apiUser });
  } catch (error) {
    toast(pageErrorText(error), true);
  }
}

async function handleSelection(selection) {
  if (state.busy) return;
  const text = String(selection || '').trim() || (await getSelectionText());
  if (!text) {
    toast('先在网页上选中一段文字', true);
    return;
  }

  const apiUser = [
    '请解释下面这段内容。',
    '',
    '"""',
    clip(text, 8000),
    '"""',
    '',
    '说明它是什么、关键点，以及需要注意的地方。'
  ].join('\n');

  await ask({
    displayUser: `解释选中内容：\n“${clip(text, 160)}”`,
    apiUser
  });
}

async function handleCode() {
  if (state.busy) return;
  const selection = await getSelectionText();
  if (selection) {
    await ask({
      displayUser: `解释选中的代码：\n“${clip(selection, 120)}”`,
      apiUser: `请解释下面这段代码：它做什么、关键步骤、可能的坑。\n\n\`\`\`\n${clip(selection, 8000)}\n\`\`\``
    });
    return;
  }

  els.prompt.value = '请解释这段代码：\n```\n\n```';
  autoGrow();
  els.prompt.focus();
  const caret = els.prompt.value.indexOf('```\n\n```') + 4;
  els.prompt.setSelectionRange(caret, caret);
}

async function withPageContext(question) {
  if (!isUsableTab(state.tab)) return question;
  try {
    const page = await ensurePageText();
    return [
      `网页标题：${state.tab.title || '未命名'}`,
      `网页地址：${state.tab.url}`,
      '网页正文（节选）：',
      '"""',
      clip(page, 6000),
      '"""',
      '',
      `我的问题：${question}`
    ].join('\n');
  } catch {
    return question;
  }
}

async function handleSend() {
  if (state.busy) return;
  const text = els.prompt.value.trim();
  if (!text) return;

  els.prompt.value = '';
  autoGrow();
  await ask({
    displayUser: text,
    apiUser: await withPageContext(text)
  });
}

/* ---------------- wiring ---------------- */

function bindEvents() {
  els.btnNew.addEventListener('click', clearConversation);
  els.btnSettings.addEventListener('click', openSettings);
  els.btnCloseSettings.addEventListener('click', closeSettings);
  els.btnSummarize.addEventListener('click', handleSummary);
  els.btnTranslate.addEventListener('click', handleTranslate);
  els.btnSelection.addEventListener('click', () => handleSelection());
  els.btnSend.addEventListener('click', handleSend);
  els.btnStop.addEventListener('click', () => state.controller?.abort());

  els.prompt.addEventListener('input', autoGrow);
  els.prompt.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      handleSend();
    }
  });

  els.modelSelect.addEventListener('change', () => {
    state.activeId = els.modelSelect.value;
    store.setActive(state.activeId);
    renderCredentialList();
  });

  els.messages.addEventListener('click', (event) => {
    const codeButton = event.target.closest('.code-copy');
    if (codeButton) {
      const code = codeButton.closest('pre')?.querySelector('code');
      copyText(code?.textContent || '');
      return;
    }

    const copyButton = event.target.closest('[data-action="copy"]');
    if (copyButton) {
      const row = copyButton.closest('.msg');
      const entry = row ? entryByElement.get(row) : null;
      if (entry) copyText(entry.copyText);
      return;
    }

    const suggestion = event.target.closest('[data-suggest]');
    if (!suggestion) return;
    const kind = suggestion.dataset.suggest;
    if (kind === 'summary') handleSummary();
    else if (kind === 'selection') handleSelection();
    else if (kind === 'code') handleCode();
    else els.prompt.focus();
  });

  els.setProvider.addEventListener('change', () => syncFormDefaults(true));
  els.credForm.addEventListener('submit', handleCredentialSubmit);
  els.btnFetchModels?.addEventListener('click', fetchModelList);
  els.btnModelMenu?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleModelMenu();
  });
  els.setModel?.addEventListener('input', () => {
    if (els.modelMenu && !els.modelMenu.hidden) renderModelMenu();
  });
  document.addEventListener('click', (event) => {
    if (!els.modelMenu || els.modelMenu.hidden) return;
    if (els.modelMenu.contains(event.target) ||
        els.btnModelMenu?.contains(event.target)) {
      return;
    }
    closeModelMenu();
  });
  els.btnResetForm.addEventListener('click', resetForm);
  els.btnToggleKey.addEventListener('click', () => {
    const hidden = els.setKey.type === 'password';
    els.setKey.type = hidden ? 'text' : 'password';
    els.btnToggleKey.textContent = hidden ? '隐藏' : '显示';
  });

  els.credentialList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const id = button.dataset.id;
    const credential = state.credentials.find((item) => item.id === id);
    if (!credential) return;

    if (button.dataset.action === 'activate') {
      state.activeId = id;
      store.setActive(id);
      renderModelSelect();
      renderCredentialList();
    } else if (button.dataset.action === 'edit') {
      fillForm(credential);
    } else if (button.dataset.action === 'delete') {
      if (!confirm('删除这个密钥？')) return;
      store.remove(id);
      refreshCredentials();
      toast('已删除');
    }
  });

  els.btnExport.addEventListener('click', downloadKeys);
  els.btnImport.addEventListener('click', () => els.fileImport.click());
  els.fileImport.addEventListener('change', () => importKeys(els.fileImport.files?.[0]));
  els.btnClear.addEventListener('click', () => {
    if (!confirm('清除本机保存的全部密钥？此操作不可撤销。')) return;
    store.clear();
    refreshCredentials();
    resetForm();
    toast('已清除');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.settings.hidden) closeSettings();
  });
}

function watchTabs() {
  chrome.tabs.onActivated.addListener(() => refreshTab());
  chrome.tabs.onRemoved.addListener(() => refreshTab());
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (state.tab?.id !== tabId) return;
    if (changeInfo.status === 'loading') state.pageText = '';
    if (changeInfo.status === 'complete' || changeInfo.title) refreshTab();
  });
}

async function consumePendingSelection() {
  try {
    const data = await chrome.storage.session.get('pendingSelection');
    const pending = data?.pendingSelection;
    if (!pending?.text) return;
    await chrome.storage.session.remove('pendingSelection');
    if (Date.now() - Number(pending.createdAt || 0) > 60000) return;
    await refreshTab();
    handleSelection(pending.text);
  } catch {
    // Session storage is optional; the panel still works without it.
  }
}

function watchPendingSelection() {
  try {
    chrome.storage.session.onChanged.addListener((changes) => {
      const pending = changes?.pendingSelection?.newValue;
      if (!pending?.text) return;
      const removal = chrome.storage.session.remove('pendingSelection');
      if (removal?.catch) removal.catch(() => {});
      handleSelection(pending.text);
    });
  } catch {
    // Older component builds may not expose storage.session.
  }
}

async function init() {
  populateProviders();
  bindEvents();
  refreshCredentials();
  await refreshTab();
  watchTabs();
  watchPendingSelection();
  consumePendingSelection();
  autoGrow();
  els.prompt.focus();
}

init();
