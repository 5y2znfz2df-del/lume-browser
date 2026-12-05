# Lume Browser

基于官方 Chromium 源码的 Windows 桌面浏览器，MIT 开源。设计目标是：

- **原生内核**：直接编译 Chromium，不使用 Electron / CEF / WebView 套壳。
- **轻量**：关闭不需要的媒体、硬件、测试组件，只保留日常浏览所需的子集。
- **Apple 式极简界面**：低饱和配色、圆角、柔和阴影、克制的动效。
- **内置 AI 侧边面板**：总结网页、选中文字提问、对话、代码解释、流式输出。
- **密钥只在本机**：API Key 存在浏览器扩展页的 `localStorage`，不经过任何中转服务器。

> 基线版本：Chromium `161.0.8198.0`（可在 `config/version.ps1` 中修改）。
> 产品名、安装包名、窗口标题等品牌信息集中在 `branding/`、`config/` 与 `packaging/`；
> 可执行文件名保持 `chrome.exe`（Chromium 内部子进程与更新逻辑依赖该名称）。

---

## 1. 先说明三件事

1. **这不是“20MB 的浏览器”**。Chromium 的最小可用 Windows 安装包通常在 **90–140MB**（压缩后）区间，
   具体取决于是否保留 PDF、打印、WebRTC、FFmpeg 等。本项目的目标是把不必要的组件拿掉，
   而不是承诺一个违反引擎事实的体积。
2. **AI 面板是浏览器内置的 MV3 组件扩展**，不是独立进程，也不是外部程序。
   - 面板页面：`chrome-extension://<id>/sidepanel.html`，由浏览器随安装包内置加载；
   - 之所以用扩展页而不是 `chrome://` WebUI 直接 `fetch`：主流大模型 API 不返回
     `Access-Control-Allow-Origin`，`chrome://` 页面会被 CORS 拦截；扩展页在声明
     `host_permissions` 后可以合法跨域请求，仍然满足“浏览器内置页面 + 浏览器 fetch + localStorage”。
   - 如果您坚持“零扩展”的纯 WebUI 方案，需要额外写 C++ 网络代理层（`SimpleURLLoader` + Mojo），
     补丁量和维护成本会显著上升，见 `docs/ARCHITECTURE.md` 的对比。
3. **不伪装 Chrome**。User-Agent、品牌字符串、关于页均明确标识 Lume / Chromium，
   不冒充 Google Chrome，不内置 Google API Key，不接入 Chrome 同步、Safe Browsing 等需要授权密钥的服务。

---

## 2. 目录结构

```text
D:\chromium_work\
├─ README.md                     # 本文件
├─ LICENSE                       # MIT（附加 Chromium BSD 说明）
├─ .gitignore
├─ config\
│  ├─ args.gn                    # 适配 i7-10510U / 32G 的 GN 参数
│  └─ version.ps1                # 版本号、Chromium tag、路径常量（可被脚本 dot-source）
├─ scripts\
│  ├─ 00-env.ps1                 # 把所有缓存/临时目录锁定到 D 盘
│  ├─ 00-tools.ps1               # 把 Inno Setup 6 静默安装到 D 盘（打包用）
│  ├─ 01-fetch.ps1               # 拉取 depot_tools + Chromium 源码
│  ├─ 02-apply-patches.ps1       # 应用内核补丁 + 品牌 overlay
│  ├─ 03-build.ps1               # gn gen + autoninja chrome
│  ├─ 04-package.ps1             # 裁剪输出、生成 portable zip / Inno Setup 安装包
│  ├─ 05-verify.ps1              # 静态检查：补丁、密钥、资源完整性
│  └─ build-all.ps1              # 一键串行执行
├─ patches\
│  ├─ series.txt                 # 必选补丁清单（按顺序应用）
│  └─ required\
│     └─ 0001-component-ai-panel.patch
├─ branding\
│  └─ BRANDING                   # 产品名 / 公司名 / 版权串（overlay 到 chrome/app/theme）
├─ resources\
│  └─ ai_panel\                  # ← AI 前端面板（独立于内核，可单独更新）
│     ├─ manifest.json           # MV3 清单
│     ├─ background.js           # service worker：sidePanel / 右键菜单 / 快捷键
│     ├─ sidepanel.html
│     ├─ styles.css
│     └─ js\
│        ├─ app.js               # UI 状态机、页面上下文、流式渲染
│        ├─ providers.js         # 六家模型 API 封装 + 地址/模型注册表
│        ├─ store.js             # localStorage 多密钥存储
│        ├─ sse.js               # SSE / NDJSON 流解析
│        └─ markdown.js          # 轻量、安全 Markdown 渲染
├─ packaging\
│  └─ lume.iss               # Inno Setup 可选安装包脚本
├─ docs\
│  ├─ ARCHITECTURE.md            # 分层、数据流、为什么用组件扩展
│  ├─ BUILD.md                   # 编译步骤与排错
│  ├─ PACKAGING.md               # 打包、分发、签名
│  ├─ SECURITY.md                # 密钥本地存储与威胁模型
│  ├─ RISKS.md                   # 商标 / 商店扩展 / API 合规风险
│  └─ UPSTREAM.md                # 跟随 Chromium 升级与补丁 rebase
├─ src\                          # Chromium 源码（脚本自动拉取，不入 git）
├─ depot_tools\                  # 工具链（D 盘）
├─ out\Release\                  # 编译输出
├─ dist\                         # 安装包/便携包
├─ cache\                        # TEMP / CIPD / pip / vpython 缓存
└─ home\                         # 伪造的 HOME / USERPROFILE，避免 ~ 下写缓存
```

---

## 3. 五分钟开始（Windows 10/11 x64）

前提：D 盘至少 **160GB** 可用空间；能访问 `chromium.googlesource.com` 与 `chrome-infra-packages.appspot.com`
（国内网络通常需要代理，脚本不内置任何镜像）；PowerShell 5.1 或 7；Git。

```powershell
# 1. 只拉源码（首次约 30–50GB，取决于是否浅克隆）
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\01-fetch.ps1

# 2. 打补丁
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\02-apply-patches.ps1

# 3. 编译（4 核 8 线程，首次构建耗时较长，建议开着机器过夜）
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\03-build.ps1

# 4. 打包
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\04-package.ps1
```

产物：

- 可执行文件：`D:\chromium_work\out\Release\chrome.exe`（Chromium 的可执行文件名固定为 `chrome.exe`；
  品牌只影响窗口标题、产品名与关于页，不改二进制名，避免破坏子进程与更新逻辑）
- 便携包：`D:\chromium_work\dist\Lume-<version>-win64-portable.zip`
- 安装包：`D:\chromium_work\dist\LumeSetup-<version>.exe`（需先把 Inno Setup 6 装到
  `D:\chromium_work\toolchain\innosetup`，脚本不会自动下载）

AI 面板入口：侧边栏菜单里的 **Lume AI**，或快捷键 `Alt+Shift+P`，或右键菜单
“用 Lume AI 解释选中内容”。

---

## 4. AI 侧边面板

### 4.1 支持的模型服务

| 服务 | Base URL | 默认模型 | 备注 |
|---|---|---|---|
| OpenCodeGo | `https://opencode.ai/inference/go/openai/v1` | 用户填写 | Go 套餐；请求带 `x-opencode-session` |
| MiniMax 国内 | `https://api.minimax.cn/v1` | `MiniMax-M2` | 国内站密钥 |
| MiniMax 国际 | `https://api.minimax.io/v1` | `MiniMax-M2` | 国际站密钥，不可与国内混用 |
| DeepSeek | `https://api.deepseek.com` | `deepseek-chat` | 另有 `deepseek-reasoner` |
| Qwen / 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | 阿里云百炼兼容模式 |
| 火山引擎方舟 | `https://ark.cn-beijing.volces.com/api/v3` | 用户填 `ep-...` | 模型名填推理接入点 ID |

所有服务都走 **OpenAI Chat Completions 兼容协议**，统一由 `js/providers.js` 适配，
新增服务只需要在注册表里加一条配置。

### 4.2 功能

- 一键总结当前网页（标题 + 正文，正文截断到 16k 字符，避免爆 token）
- 选中文字提问 / 解释 / 翻译 / 改写
- 多轮对话，流式输出，随时停止
- 代码解释（自动识别代码块，等宽字体 + 复制按钮）
- 多组密钥：同一服务可保存多套 Key，标记备注、模型、Base URL，一键切换
- 对话与页面内容只存在当前面板内存；不写日志、不上传

### 4.3 密钥存储

- 存储位置：扩展页 `localStorage`，密钥列表键名 `lume.credentials.v1`，当前选中项 `lume.activeCredential.v1`
- 结构：`items: [{ id, providerId, label, apiKey, baseUrl, model, session }]`（数组）
- **没有预置任何密钥**；首次打开是空状态，必须由用户自己填写
- 没有加密：`localStorage` 是明文（浏览器配置文件本身也没有为扩展提供硬件级密钥库），
  因此 README 明确提示“仅在个人设备使用”；公共电脑请用“清除全部密钥”
- 备份/迁移：设置页支持导出 JSON（含明文 Key，需用户确认）与导入

详见 [docs/SECURITY.md](docs/SECURITY.md)。

---

## 5. 构建配置（GN）

完整文件见 [config/args.gn](config/args.gn)。核心取舍：

- `is_official_build = true` + `use_thin_lto = false` + `chrome_pgo_phase = 0`：
  获得官方构建的优化与裁剪，但跳过最耗时的 LTO / PGO。
- `symbol_level = 0`：不产生产物符号，安装包更小，编译更快。
- `is_component_build = false`：单文件发布，避免几十个 DLL。
- `enable_extensions = true`：扩展系统默认开启，MV3 是 Chromium 默认扩展平台。
- 关闭 Widevine、WebRTC、Cast/Media Router、打印预览、Cloud Print、NaCl、Vulkan 等。
- `proprietary_codecs = true` + `ffmpeg_branding = "Chrome"`：启用 H.264 / AAC / MP3。
  不启用时 B 站、抖音、爱奇艺等站的 HTML5 播放器会直接提示“不支持”。
- `enable_swiftshader = true`：GPU 被拉黑或驱动异常时用软件渲染兜底，避免视频/WebGL 页崩溃。
- 保留 PDF、FFmpeg、常见网页媒体，避免“能装不能用”。

> 不同 Chromium 版本会删除/重命名个别 GN 变量。`03-build.ps1` 会在 `gn gen` 失败时
> 给出明确错误；此时把 `config\args.gn` 中对应的那一行注释掉即可。不要为了通过编译去开启不需要的组件。

---

## 6. 体积与性能预期

- 源码 checkout：约 35–50GB（脚本默认 `--no-history` 浅克隆）
- 编译输出：约 25–40GB（含中间产物）
- 便携包 zip：约 110–160MB
- Inno Setup 安装包：约 90–140MB（lzma2）
- 首次完整编译：i7-10510U / 32GB / NVMe 耗时较长（按天计），建议分次增量构建
- MX330 只参与网页合成/光栅化，不参与编译；编译默认使用 CPU

---

## 7. 打包与分发

1. `04-package.ps1` 只复制运行必需文件到 `dist\Lume\`，剔除 `.pdb`、`.lib`、`.exp`、`obj`、`gen`。
2. 生成 `Lume-<version>-win64-portable.zip`（免安装）。
3. 用 Inno Setup 6 编译 `packaging\lume.iss`，生成单文件安装包 `LumeSetup-<version>.exe`。
   先跑一次工具脚本，把 ISCC 静默装到 D 盘（下载到 `cache`，校验签名后安装）：

   ```powershell
   powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\00-tools.ps1
   powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\04-package.ps1
   ```

   找不到 ISCC 时脚本会直接报错；只想出 zip 用 `-SkipInstaller`。
4. 正式分发前建议：代码签名（EV/OV 证书）、杀毒白名单、隐私说明、关于页版本号核对。

详见 [docs/PACKAGING.md](docs/PACKAGING.md)。

---

## 8. 合规与风险（必读）

- **商标**：不得使用 Google Chrome、Chrome OS、Google 的 Logo/图标/名称；不得声称是官方 Chrome。
  本项目保留 Chromium 的 BSD 许可证与 NOTICE，产品名使用 Lume。
- **扩展商店**：Chrome 应用商店通过 `chromium-web-store` 第三方开源扩展接入；Microsoft Edge 加载项
  商店由内核补丁（`patches/required/0004`、`0005`）原生支持，在 Edge 商店扩展详情页点击“获取”即可安装，
  不再需要手动下载 `.crx` 拖入 `chrome://extensions`。企业策略/签名校验仍可能导致个别扩展失败。
- **API**：所有 Key 由用户自行申请、自行填入；项目不内置、不代管、不代理请求。
  用户需遵守各服务商的地区、内容与计费条款。
- **网络**：源码与工具链下载依赖 Google 域名；国内网络需自备代理。脚本不内置任何镜像或加速服务。
- **安全**：`localStorage` 明文存储 Key；扩展页 CSP 禁止远程脚本；不要在公共电脑长期保存 Key。
- **体积**：Chromium 的引擎体积是硬下限，无法通过“关闭功能”压缩到几十 MB。

完整清单见 [docs/RISKS.md](docs/RISKS.md)。

---

## 10. 原生界面改造（P0 / P1 / P2）

全部位于 C++ / Views 原生层（见 `patches/required/0006-lume-tabs-ui.patch`），不注入网页、
不依赖用户脚本或主题扩展，网页渲染与扩展加载能力保持不变。

| 项 | 实现位置 | 说明 |
|---|---|---|
| 冻结标签页 | `chrome/browser/ui/tabs/tab_strip_model.cc` | 右键菜单“冻结此标签页”，调用 `WebContents::SetPageFrozen()`，仅对后台标签生效，切回前台自动解冻 |
| 关闭左侧标签页 | `chrome/browser/ui/tabs/tab_menu_model.cc` | 竖排标签栏时文案自动变为“关闭上方标签页” |
| 标签组冻结 | `tab_group_editor_bubble_view.cc` | 组编辑器气泡内“冻结组”/“解冻组”，批量冻结后台标签 |
| 标签搜索 / 最近关闭 | 原生 Tab Search + `TabRestoreService` | 直接复用上游能力，未新增页面 |
| 垂直标签栏默认 | `chrome/browser/ui/tabs/tab_strip_prefs.cc` | 默认开启，可在标签栏菜单或设置中切回水平 |
| 紧凑工具栏 | `chrome/browser/ui/layout_constants.cc` | 地址栏与工具栏按钮高度 34 → 30 |
| 覆盖式滚动条 | `ui/native_theme/features/native_theme_features.cc` | 桌面端默认启用 overlay scrollbar，`device` 模式仍跟随系统设置 |
| 深色模式 | 上游默认行为 | 跟随 Windows 系统深浅色，无需额外补丁 |
| 启动诊断 | 原生 `chrome://version` / `chrome://system` | 未新增诊断页 |
| LumeShield 拦截器 | `chrome/renderer/lume/lume_shield_throttle.cc` | 渲染器 `URLLoaderThrottle` 按域名拦截广告/追踪请求，`ERR_BLOCKED_BY_CLIENT`；默认开启，`--disable-features=LumeShield` 可关闭 |
| 整页翻译 | `resources/ai_panel`（内置侧边栏） | 自动识别非中文页面并标记「翻译本页」，用用户自己的 API Key 走所选模型；选中文字时只翻译选中片段 |

---

## 11. 许可证

本项目新增代码（脚本、AI 面板、补丁、品牌资源）采用 **MIT**。
Chromium 源码及其第三方依赖仍遵循各自许可证，详见 checkout 后的 `LICENSE`、`third_party/`。
