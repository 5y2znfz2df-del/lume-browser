// Lume 悬浮 AI 按钮：closed Shadow DOM 注入，点击从右侧滑出 AI 面板（非模块脚本）。
(() => {
  'use strict';

  if (window.top !== window) return;
  if (window.__lumeFabMounted) return;

  const protocol = location.protocol;
  if (protocol !== 'http:' && protocol !== 'https:' && protocol !== 'file:') return;
  if (document.fullscreenElement) return;

  const HOST_TAG = 'lume-ai-fab';
  if (document.querySelector(HOST_TAG)) return;

  const extOrigin = chrome.runtime.getURL('').slice(0, -1);
  const panelUrl = chrome.runtime.getURL('sidepanel.html?embedded=1');

  // 页面 CSP 可能拦截注入的 <style>，优先使用构造样式表。
  const CSS_TEXT = `
    .orb {
      position: relative;
      z-index: 2147483647;
      width: 52px;
      height: 52px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #7c9cff 0%, #4c6fff 52%, #9b7bff 100%);
      box-shadow: 0 10px 26px rgba(76, 111, 255, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.35);
      cursor: pointer;
      transition: transform 250ms cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 180ms ease;
      -webkit-appearance: none;
      appearance: none;
    }

    .orb:hover {
      transform: scale(1.06);
      box-shadow: 0 14px 32px rgba(76, 111, 255, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.4);
    }

    .orb:active {
      transform: scale(0.96);
    }

    /* 面板展开时按钮让到面板左侧，仍可点击关闭 */
    .orb.is-shifted,
    .orb.is-shifted:hover {
      transform: translateX(-424px);
    }

    .orb.is-shifted:hover {
      box-shadow: 0 14px 32px rgba(76, 111, 255, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.4);
    }

    .orb:focus-visible {
      outline: 2px solid rgba(76, 111, 255, 0.55);
      outline-offset: 3px;
    }

    .orb svg {
      display: block;
      pointer-events: none;
    }

    .scrim {
      position: fixed;
      inset: 0;
      z-index: 2147483645;
      background: rgba(0, 0, 0, 0.12);
      opacity: 0;
      pointer-events: none;
      transition: opacity 220ms ease;
    }

    .scrim.is-open {
      opacity: 1;
      pointer-events: auto;
    }

    .panel {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 2147483647;
      width: 400px;
      max-width: 100vw;
      background: #fff;
      border-radius: 20px 0 0 20px;
      box-shadow: -22px 0 60px rgba(17, 24, 39, 0.18);
      overflow: hidden;
      transform: translateX(102%);
      transition: transform 250ms cubic-bezier(0.22, 0.61, 0.36, 1);
      will-change: transform;
      pointer-events: auto;
    }

    .panel.is-open {
      transform: translateX(0);
    }

    .panel iframe {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: #fff;
    }

    @media (max-width: 520px) {
      .panel {
        width: 100vw;
        border-radius: 0;
      }

      .orb.is-shifted,
      .orb.is-shifted:hover {
        opacity: 0;
        pointer-events: none;
        transform: none;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .orb,
      .scrim,
      .panel {
        transition-duration: 0.01ms;
      }
    }
  `;

  const host = document.createElement(HOST_TAG);
  host.setAttribute('data-hidden', 'true');
  const shadow = host.attachShadow({ mode: 'closed' });

  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS_TEXT);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    shadow.append(style);
  }

  const orb = document.createElement('button');
  orb.type = 'button';
  orb.className = 'orb';
  orb.setAttribute('aria-label', '打开 Lume AI');
  orb.setAttribute('aria-expanded', 'false');
  orb.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="7.6" opacity="0.55"/>' +
    '<circle cx="12" cy="12" r="4.2" opacity="0.85"/>' +
    '<circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>' +
    '</svg>';

  const scrim = document.createElement('div');
  scrim.className = 'scrim';

  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('aria-hidden', 'true');

  const iframe = document.createElement('iframe');
  iframe.title = 'Lume AI';
  iframe.setAttribute('allow', 'clipboard-write');
  panel.append(iframe);

  shadow.append(scrim, panel, orb);
  document.documentElement.append(host);

  let isOpen = false;
  let isFrameLoaded = false;
  let pendingSelection = '';
  let showEnabled = true;

  function ensureFrame() {
    if (iframe.getAttribute('src')) return;
    iframe.addEventListener(
      'load',
      () => {
        isFrameLoaded = true;
        flushSelection();
      },
      { once: true }
    );
    iframe.src = panelUrl;
  }

  function flushSelection() {
    if (!pendingSelection || !isFrameLoaded) return;
    try {
      iframe.contentWindow.postMessage({ type: 'lume-selection', text: pendingSelection }, extOrigin);
      pendingSelection = '';
    } catch {
      // 面板尚未就绪，保留待转发内容。
    }
  }

  function openPanel(selection) {
    if (selection) pendingSelection = String(selection);
    ensureFrame();
    isOpen = true;
    scrim.classList.add('is-open');
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
    orb.classList.add('is-shifted');
    orb.setAttribute('aria-expanded', 'true');
    flushSelection();
  }

  function closePanel() {
    if (!isOpen) return;
    isOpen = false;
    scrim.classList.remove('is-open');
    panel.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    orb.classList.remove('is-shifted');
    orb.setAttribute('aria-expanded', 'false');
  }

  function refreshVisibility() {
    const hidden = !showEnabled || Boolean(document.fullscreenElement);
    if (hidden) {
      closePanel();
      host.setAttribute('data-hidden', 'true');
    } else {
      host.removeAttribute('data-hidden');
    }
  }

  orb.addEventListener('click', () => {
    if (isOpen) closePanel();
    else openPanel();
  });

  scrim.addEventListener('click', closePanel);

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && isOpen) closePanel();
    },
    true
  );

  document.addEventListener('fullscreenchange', refreshVisibility);

  window.addEventListener('message', (event) => {
    if (event.origin !== extOrigin) return;
    if (event.data && event.data.type === 'lume-close-panel') closePanel();
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'lume-open-panel') return;
    openPanel(message.selection || '');
  });

  try {
    chrome.storage.local.get({ showFab: true }, (value) => {
      showEnabled = value.showFab !== false;
      refreshVisibility();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.showFab) return;
      showEnabled = changes.showFab.newValue !== false;
      refreshVisibility();
    });
  } catch {
    refreshVisibility();
  }

  window.__lumeFabMounted = true;
})();
