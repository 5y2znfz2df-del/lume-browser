# 架构说明

## 1. 三层结构

```text
┌──────────────────────────────────────────────────────────────┐
│ Layer 2  AI 前端（可独立更新）                                │
│ resources/ai_panel  →  MV3 页面，HTML/CSS/JS，零框架          │
│   sidepanel.html / app.js / providers.js / store.js / sse.js  │
└───────────────▲──────────────────────────────────────────────┘
                │ chrome-extension://<id>/sidepanel.html
┌───────────────┴──────────────────────────────────────────────┐
│ Layer 1  内核补丁层（少量、可审计）                            │
│  · 组件扩展注册：把 resources/ai_panel 作为内置扩展加载        │
│  · 品牌：BRANDING / 产品名 / 关于页字符串                      │
│  · 可选：工具栏视觉、工具栏 AI 按钮                            │
└───────────────▲──────────────────────────────────────────────┘
                │ Chromium source + GN
┌───────────────┴──────────────────────────────────────────────┐
│ Layer 0  官方 Chromium（pin 到固定 tag）                       │
└──────────────────────────────────────────────────────────────┘
```

依赖方向严格单向：AI 前端不 include 任何 C++；内核补丁不写业务逻辑；
Provider 接口变化只改 `resources/ai_panel/js/providers.js`。

## 2. 为什么 AI 面板是“内置 MV3 组件扩展”，而不是纯 WebUI

| 方案 | 跨域 API | 密钥位置 | 内核改动 | 可维护性 |
|---|---|---|---|---|
| `chrome://lume-ai` WebUI 直接 `fetch` | **会被 CORS 拦截**，多数厂商不返回 `Access-Control-Allow-Origin` | localStorage | 需要注册 WebUI + 资源打包 | 中 |
| `chrome://` WebUI + C++ `SimpleURLLoader` 代理 | 可以 | localStorage → `chrome.send` | 需要写网络代理、流式回传、错误映射 | **低** |
| 内置 MV3 组件扩展（本项目） | 声明 `host_permissions` 后合法跨域 | localStorage | 只加一个 `ComponentLoader::Add` | **高** |

关键点：它不是“外部程序”，也不是“另装一个扩展”。

- 安装包内置，随浏览器启动加载，不出现在用户可卸载的普通扩展列表里（组件扩展）；
- 页面运行在浏览器扩展进程/渲染进程内，使用标准 `fetch`；
- 不启动本地 HTTP 服务，不引入 Node/Electron/CEF；
- 面板 UI 完全由 `resources/ai_panel` 提供，替换该目录即可更新 AI 功能，不必重编内核。

## 3. 运行时数据流

### 3.1 总结当前网页

```text
用户点击“总结本页”
  → sidepanel.js 调用 chrome.tabs.query({active,lastFocusedWindow})
  → chrome.scripting.executeScript 注入读取函数
      { title, url, selection, text: body.innerText.slice(0, 16000) }
  → 组装 system + user prompt
  → providers.js 选择当前 credential
  → fetch(baseUrl + /chat/completions, { stream:true, Authorization: Bearer ... })
  → sse.js 逐块解析 choices[0].delta.content
  → UI 增量渲染，可 AbortController 停止
```

读取页面需要 `activeTab` 授权：用户通过工具栏图标、快捷键或右键菜单触发时获得。
如果面板是从侧边栏下拉直接打开、且从未在当前标签页触发过扩展，注入会失败，
面板会提示“点击工具栏 Lume AI 图标授权当前页面”，而不是静默失败。

### 3.2 选中文字提问

`executeScript` 同时读取 `window.getSelection().toString()`。
有选区时，快捷动作变为“解释选中 / 翻译选中 / 用选中内容提问”；
无选区时按钮禁用并提示先选中文字。

### 3.3 请求格式

统一 OpenAI Chat Completions：

```json
{
  "model": "deepseek-chat",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "stream": true,
  "temperature": 0.7
}
```

仅两处差异：

- OpenCodeGo：额外发送 `x-opencode-session: ses_<random>`，用于会话路由与缓存；
- 火山方舟：`model` 填推理接入点 ID（`ep-...`）或已开通的模型名。

MiniMax 国内/国际是两个独立注册项，Base URL 与 Key 都不通用：

- 国内：`https://api.minimax.cn/v1`
- 国际：`https://api.minimax.io/v1`

## 4. 内核补丁的边界

必选补丁只做两件事：

1. `chrome/browser/extensions/component_loader.cc`
   在默认组件扩展加载阶段从 `<resources>/lume_ai/manifest.json` 读取清单，调用
   `ComponentLoader::Add(manifest, root, /*skip_allowlist=*/true)`。
   `chrome::DIR_RESOURCES` 在 Windows 上指向 `<out>\resources`，安装版指向
   `<安装目录>\resources`；`03-build.ps1` 会把 `resources/ai_panel` 复制到
   `out\Release\resources\lume_ai`。
   因为扩展 ID 固定写在 manifest 的 `"key"` 里，属于第一方内置扩展，这里直接跳过
   允许清单检查，不需要修改 `component_extensions_allowlist`。
2. 品牌字符串：`branding/BRANDING` overlay 到 `chrome/app/theme/chromium/BRANDING`。
   **不改 User-Agent 中的 Chrome 标识为 Google Chrome**，也不注入 Google API Key。

预留的视觉增强补丁（`patches/optional`，仓库默认不附带）：

- 工具栏颜色/圆角/阴影：只改 `ThemeProperties` 与 `ToolbarView` 的背景绘制，不动渲染管线；
- 工具栏 AI 按钮：新增一个 `ToolbarButton`，点击调用现有 SidePanelCoordinator。

这些补丁的上下文依赖具体 Chromium 小版本，升级时需要 rebase；不应用也能正常使用
（通过侧边栏入口/快捷键/右键菜单打开 AI）。

## 5. 权限模型

`resources/ai_panel/manifest.json` 只申请必要权限：

- `sidePanel`：显示侧边面板
- `scripting` + `activeTab` + `tabs`：读取当前页标题/正文/选区
- `storage`：保存面板 UI 偏好（密钥仍走 localStorage，按需求指定）
- `contextMenus`：右键“解释选中内容”
- `commands`：`Alt+Shift+P` 打开面板
- `host_permissions`：仅六家 API 域名
- `optional_host_permissions: https://*/*`：仅当用户修改 Base URL 到自定义域名时，
  在设置页点击“授权此域名”后才申请

CSP：`script-src 'self'; object-src 'self'`，禁止远程脚本、内联脚本、eval。

## 6. 生命周期

- `background.js` 在 `onInstalled` 时设置 `sidePanel.setPanelBehavior({openPanelOnActionClick:true})`
  并创建右键菜单；
- 组件扩展随浏览器启动，无需用户手动启用；
- 面板关闭即销毁 DOM；对话历史只保存在当前页面内存，刷新/关闭即清空（避免把网页内容落盘）；
- 密钥独立保存在 localStorage，只有用户主动“清除”才删除。
