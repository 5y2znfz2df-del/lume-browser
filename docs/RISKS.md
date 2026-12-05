# 合规与风险说明

## 1. 商标与身份

- 不得使用 **Google Chrome**、Chrome Logo、Google 商标、Chrome Web Store 官方图标
  作为产品名/图标；不得宣称“官方 Chrome”“Google 授权”。
- 本项目产品名为 **Lume**，关于页应显示 “Lume Browser (Chromium-based)”。
- User-Agent 保留 `Chromium/<version>` 标识，不做 UA 伪装；不伪造 `Google Chrome`
  品牌串，不接入需要 Google API Key 的服务。
- Chromium 的 BSD 3-Clause 许可证与 `NOTICE` 必须随二进制/源码分发，不能被 MIT 覆盖。
- “Chromium” 名称的使用需遵循 Chromium 项目品牌指南；不要暗示由 Chromium 项目背书。

## 2. Chrome Web Store 与 chromium-web-store

- `chromium-web-store` 是第三方开源扩展，作用是给 Chromium 增加“从 Chrome 应用商店安装”
  的入口；它不是 Google 官方组件，也不能绕过 Google 的服务条款或地区限制。
- 开启 MV3 是 Chromium 默认行为，不是“破解”；MV3 扩展本身可用，但依赖
  `chrome.webRequest` 阻塞式 API 的旧扩展在 MV3 下会失效。
- 商店安装失败通常来自：地区限制、扩展被下架、OAuth/登录依赖 Google 服务、
  企业策略、签名/更新 URL 校验。不要通过修改内核去伪造商店来源或绕过校验。
- 分发时不要把 `chromium-web-store` 的 CRX 直接塞进安装包并静默安装（除非其许可证允许）；
  推荐在 README 中给出用户自行安装的步骤。

## 3. Edge 商店扩展

- Edge 商店的 `.crx` 可以通过 `chrome://extensions` → 开发者模式 → 拖入加载；
  但 Edge 扩展可能使用 Chrome 不支持的 API，或依赖 Edge 专属服务，安装成功不等于可用。
- 拖入 CRX 会触发“扩展程序来源不可信”提示，这是正常安全机制，不要移除校验。
- 企业环境可能通过策略禁用开发者模式/外部扩展，需用户自行与管理员确认。

## 4. API 与内容合规

- 六家 API 的 Key 由用户自行申请；项目不内置、不代充、不共享、不代理。
- 用户需遵守各服务商的：
  - 服务地区限制（MiniMax 国内/国际账号不通用）；
  - 内容安全政策（生成内容的合法使用）；
  - 计费与速率限制；
  - 数据留存/训练条款（面板会在首次使用时提示“请求直连服务商”）。
- 浏览器不会把网页内容上传到 Lume 服务器；但用户点击“总结本页”后，
  网页正文会发送给所选模型服务商。这是产品功能的一部分，必须在 UI 与 README 中明示。
- 不要用该浏览器自动化绕过网站风控、批量抓取或生成违法内容。

## 5. 安全设计限制

- `localStorage` 明文保存 Key：同机同用户的恶意程序可读取；不提供“绝对安全”承诺。
- 不关闭 Chromium 沙箱；不添加 `--no-sandbox`、`--disable-web-security`。
- 不引入远程代码、CDN 脚本、`eval`；扩展 CSP 限制为 `'self'`。
- 不内置自动更新器，避免后台静默下载；更新由用户手动安装。
- 自定义 Base URL 需要用户显式授权域名，避免任意站点读取 Key。

## 6. 编解码与媒体

- 默认关闭 Widevine、专有编解码（H.264/AAC 的商业实现），因此部分流媒体站点
  （Netflix、部分 Spotify 网页版、受 DRM 保护的视频）不可用。
- FFmpeg 使用 Chromium 品牌构建，保留 WebM/VP8/VP9/Opus 等开放格式；
  这是“轻量”和“可用性”的折中。
- 如果必须支持 DRM，需要自行获得 Widevine 授权并重新开启 `enable_widevine`，
  不能把 Widevine CDM 二进制直接捆绑分发。

## 7. 构建与供应链

- 源码来自官方 Chromium；补丁全部公开在 `patches/`，可审计。
- 不下载来源不明的预编译二进制；不使用第三方“精简版 Chromium”产物。
- 依赖下载走 Google 官方 CIPD/git；国内镜像由用户自行配置，项目不背书。
- 发布包建议签名并提供 SHA-256；无签名时明确提示 SmartScreen 可能拦截。

## 8. 体积预期管理

- Chromium 不是 WebView 套壳，无法做到 20–30MB 安装包；本项目的合理目标是
  90–140MB。任何声称“完整 Chromium + 更小”的方案，通常是删除了关键资源或使用了套壳。
- 关闭组件能减少体积，但也会降低兼容性；README 必须列出被关闭的能力，
  避免用户误以为“浏览器坏了”。

## 9. 许可证清单

| 组件 | 许可证 | 处理 |
|---|---|---|
| Chromium | BSD 3-Clause + 第三方 | 保留 `LICENSE`/`NOTICE`，随包分发 |
| 本项目脚本/面板/补丁 | MIT | 根目录 `LICENSE` |
| chromium-web-store | 按其仓库许可证 | 不直接捆绑，README 给出安装方式 |
| Inno Setup | 自有许可证（允许免费分发安装器） | 仅构建期使用，不打包其二进制 |
| 各模型 API | 服务商条款 | 用户自行同意 |
