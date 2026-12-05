// Lume AI 面板的嵌入模式支持：?embedded=1 时透明背景、关闭按钮走 postMessage。
(() => {
  const accent = readAccent();
  if (accent) document.documentElement.style.setProperty('--accent', accent);

  const embedded = new URLSearchParams(location.search).get('embedded') === '1';
  if (!embedded) return;

  document.body.classList.add('embedded');

  const closeBtn = document.getElementById('btnClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      postToParent({ type: 'lume-close-panel' });
    });
  }

  // 父页面（悬浮按钮）转发选中的文字，直接填进输入框。
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.type !== 'lume-selection') return;

    const text = String(data.text || '').trim();
    const prompt = document.getElementById('prompt');
    if (!text || !prompt) return;

    prompt.value = text;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    prompt.focus();

    // 设置页覆盖在面板上方时先关掉，避免输入框被遮住。
    const settings = document.getElementById('settings');
    if (settings && !settings.hidden) {
      const closeSettings = document.getElementById('btnCloseSettings');
      if (closeSettings) closeSettings.click();
    }
  });

  // 焦点在面板内时按 Esc 关闭整个悬浮面板；设置页自己处理时交给 app.js。
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const settings = document.getElementById('settings');
    if (settings && !settings.hidden) return;
    postToParent({ type: 'lume-close-panel' });
  });

  function readAccent() {
    try {
      const value = localStorage.getItem('lume.accent');
      return /^#[0-9a-f]{6}$/i.test(value || '') ? value : '';
    } catch {
      return '';
    }
  }

  function postToParent(payload) {
    try {
      window.parent.postMessage(payload, '*');
      return;
    } catch {
      // ignore
    }
  }
})();
