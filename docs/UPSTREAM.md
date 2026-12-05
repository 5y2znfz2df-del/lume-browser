# 跟随上游 Chromium

## 1. 固定版本

`config/version.ps1` 中的 `$ChromiumTag` 是唯一版本源。
不要直接跟踪 `main`：Chromium 每天数百个提交，补丁上下文和 GN 变量都会变。

升级节奏建议：

- 每个稳定大版本升级一次（约 4 周）；
- 安全更新优先；
- 升级前先在独立目录验证补丁与 AI 面板，再替换工作目录。

## 2. 补丁分层

```text
patches/required/     必须应用，缺失会导致 AI 面板不加载/品牌错误
patches/optional/     视觉增强，可跳过
branding/BRANDING     纯文本 overlay，不产生 diff
resources/ai_panel/   运行时资源，不打进 C++ 补丁
```

补丁只改“接线”和“品牌”，不修改 Blink、V8、网络栈、沙箱、渲染管线。

## 3. 升级流程

```powershell
# 1. 记录当前状态
git -C D:\chromium_work\src status --short
git -C D:\chromium_work\src diff > D:\chromium_work\cache\local-changes.patch

# 2. 切到新 tag
git -C D:\chromium_work\src fetch --tags
git -C D:\chromium_work\src checkout <new-tag>
gclient sync -D --with_branch_heads --with_tags

# 3. 重新应用补丁
powershell -File D:\chromium_work\scripts\02-apply-patches.ps1

# 4. 失败时逐个 rebase
git -C D:\chromium_work\src apply --3way D:\chromium_work\patches\required\0001-component-ai-panel.patch
# 解决冲突后：
git -C D:\chromium_work\src diff > D:\chromium_work\patches\required\0001-component-ai-panel.patch
```

### rebase 原则

- 以“最小上下文”生成补丁：`git diff -U3`，不要带无关文件；
- 不要用 `git apply --reject` 后盲目删除冲突标记；
- 补丁头部保留 `Subject`、`Base: <tag>`、`Why` 三行说明；
- 每次升级在 `patches/CHANGELOG.md` 记录：日期、旧 tag、新 tag、补丁变更、验证结果。

## 4. 需要重点关注的接口

| 文件/接口 | 风险 | 应对 |
|---|---|---|
| `chrome/browser/extensions/component_loader.cc` | `ComponentLoader::Add` 签名变化 | 只调用公开方法；失败时回退到 `AddWithNameAndManifestVersion` |
| `chrome/browser/themes/theme_properties.cc` | 颜色常量改名 | 可选补丁，失败直接跳过 |
| `chrome/browser/ui/views/toolbar/toolbar_view.cc` | 视图层级变化 | 可选补丁，失败直接跳过 |
| GN 变量 | 变量删除/重命名 | `gn gen` 报错后注释对应行 |
| `chrome/VERSION` | 格式变化 | 默认不改，保持上游版本 |

## 5. AI 面板的独立更新

面板不依赖 C++ 接口，只有 `chrome.sidePanel` / `chrome.scripting` 等稳定扩展 API。
更新模型或 UI 时：

1. 修改 `resources/ai_panel`；
2. 跑 `node --check`（或 `05-verify.ps1`）；
3. 复制到 `out\Release\resources\lume_ai` 做热验证；
4. 重新打包，不需要重编 Chromium。

这也是“内核补丁层 / AI 前端分离”的实际收益。

## 6. 上游安全响应

- 关注 Chromium 的 Stable Channel Update；
- 高危漏洞（沙箱逃逸、V8 RCE）优先升级；
- 不要为了保留某个补丁而长期停留在旧版本；
- 若补丁导致无法升级，先移除可选补丁，保证内核安全更新。
