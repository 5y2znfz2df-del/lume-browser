// Edge 加载项商店助手：商店页的“获取”按钮会按浏览器身份判定并置灰
// （提示“与你的浏览器不兼容”）。Lume 内核已允许安装任意来源的 CRX，
// 所以这里注入一个独立按钮，点击后直接走 Edge 官方 CRX 地址完成安装。

(() => {
  const BTN_ID = 'lume-store-install';
  const CRX_BASE = 'https://edge.microsoft.com/extensionwebstorebase/v1/crx';
  const ID_PATTERN = /\/addons\/detail\/(?:[^/]+\/)?([a-p]{32})(?:[/?#]|$)/i;

  function currentExtensionId() {
    const match = location.pathname.match(ID_PATTERN);
    return match ? match[1].toLowerCase() : '';
  }

  function crxUrl(id) {
    // Edge 的 CRX 接口必须带 installsource=ondemand，否则服务端返回 500
    // （页面显示“Download interrupted”）。
    return `${CRX_BASE}?response=redirect&x=id%3D${id}` +
        '%26uc%26installsource%3Dondemand';
  }

  const style = document.createElement('style');
  style.textContent = `
    #${BTN_ID} {
      position: fixed;
      left: 20px;
      bottom: 20px;
      z-index: 2147483000;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 10px 16px;
      border: none;
      border-radius: 14px;
      background: #ffffff;
      color: #1d1d1f;
      font: 500 13px/1.35 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
      box-shadow: 0 8px 24px rgba(0, 0, 0, .16), 0 1px 3px rgba(0, 0, 0, .10);
      cursor: pointer;
      transition: transform .16s ease, box-shadow .16s ease;
    }
    #${BTN_ID}:hover {
      transform: translateY(-1px);
      box-shadow: 0 12px 28px rgba(0, 0, 0, .20), 0 2px 4px rgba(0, 0, 0, .10);
    }
    #${BTN_ID}:disabled {
      opacity: .72;
      cursor: default;
      transform: none;
    }
    #${BTN_ID} small {
      color: #86868b;
      font-size: 11px;
      font-weight: 400;
    }
    @media (prefers-color-scheme: dark) {
      #${BTN_ID} { background: #2c2c2e; color: #f5f5f7; }
      #${BTN_ID} small { color: #98989d; }
    }
  `;

  function removeButton() {
    document.getElementById(BTN_ID)?.remove();
  }

  function ensureButton() {
    const id = currentExtensionId();
    if (!id) {
      removeButton();
      return;
    }
    if (document.getElementById(BTN_ID)) return;

    if (!document.head.contains(style)) document.head.append(style);

    const button = document.createElement('button');
    button.id = BTN_ID;
    button.type = 'button';

    const main = document.createElement('span');
    main.textContent = '用 Lume 安装';
    const hint = document.createElement('small');
    hint.textContent = '商店限制其它浏览器，Lume 直接安装';
    button.append(main, hint);

    button.addEventListener('click', () => {
      button.disabled = true;
      main.textContent = '正在下载并安装…';
      location.href = crxUrl(id);
    });

    document.documentElement.append(button);
  }

  // 商店是前端路由，页面切换时重新判断当前扩展 ID。
  document.addEventListener('DOMContentLoaded', ensureButton);
  window.addEventListener('popstate', ensureButton);
  window.addEventListener('hashchange', ensureButton);

  const observer = new MutationObserver(() => ensureButton());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  ensureButton();
})();
