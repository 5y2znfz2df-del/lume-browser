# 打包与分发

## 1. 产物形态

`04-package.ps1` 生成两种产物：

| 产物 | 路径 | 适用 |
|---|---|---|
| 便携包 | `dist\Lume-<version>-win64-portable.zip` | 免安装、U 盘、内部测试 |
| 安装包 | `dist\LumeSetup-<version>.exe` | 终端用户（需要 Inno Setup） |

安装包使用 Inno Setup 6（免费、可商用）。脚本不会自动下载安装器；用内置助手把它装到
`D:\chromium_work\toolchain\innosetup`，避免依赖落到 C 盘：

```powershell
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\00-tools.ps1
Test-Path D:\chromium_work\toolchain\innosetup\ISCC.exe   # 应为 True
```

`00-tools.ps1` 会把安装器下载到 `D:\chromium_work\cache`，校验 Authenticode 签名后
以 `/CURRENTUSER` 静默安装到 D 盘；GitHub 直连失败时自动回退镜像。已安装后再运行会
直接跳过，`-Force` 可重装。

`04-package.ps1` 在找不到 ISCC 时会直接报错并给出上述提示；只想出 zip 时加
`-SkipInstaller`。

## 2. 裁剪规则

Chromium 的 `out\Release` 包含大量开发期文件。脚本只复制运行必需项：

保留：

- `chrome.exe`、`chrome_proxy.exe`（若存在）
- `*.dll`（如 `chrome_elf.dll`、`libEGL.dll`、`libGLESv2.dll`、`vk_swiftshader.dll` 按实际）
- `locales\`（至少 `zh-CN.pak`、`en-US.pak`）
- `resources.pak`、`chrome_100_percent.pak`、`chrome_200_percent.pak`
- `icudtl.dat`、`v8_context_snapshot.bin`、`snapshot_blob.bin`
- `resources\lume_ai\`（AI 面板，位于 resources 目录下）
- `LICENSE`、`NOTICE`、第三方许可证

剔除：

- `*.pdb`、`*.lib`、`*.exp`、`*.obj`、`*.ilk`
- `gen\`、`obj\`、`build.ninja`、`args.gn`、`.ninja_*`
- `test_*`、`*_unittests.exe`、`chrome_sandbox.exe` 等开发工具（按需保留）
- `swiftshader\`（本项目已关闭 SwiftShader；若你的 args 未关，则保留）

> 不要手工删除 `resources.pak`/`icudtl.dat`/`snapshot_blob.bin`，否则浏览器启动即崩。

## 3. 版本号

统一在 `config\version.ps1`：

```powershell
$LumeVersion = '0.1.0'      # 产品版本，用于安装包文件名
$ChromiumTag     = '140.0.7339.128'
```

安装包文件名：`LumeSetup-0.1.0.exe`。
“关于”页的版本由 Chromium 的 `chrome/VERSION` 决定；如果希望关于页显示
`0.1.0`，需要在品牌补丁中同步修改 `chrome/VERSION` 的 `PATCH` 字段，
并接受与上游版本号不一致的维护成本。默认不改，保持内核版本可追溯。

## 4. Inno Setup

`packaging\lume.iss` 的关键配置：

- `AppName=Lume`
- `DefaultDirName={autopf}\Lume`
- `ArchitecturesAllowed=x64`（Inno Setup 6.0+；6.3+ 也可写 `x64compatible`）
- `PrivilegesRequiredOverridesAllowed=dialog`（默认装到 Program Files，普通用户可改为当前用户目录）
- `Compression=lzma2/max`、`SolidCompression=yes`
- `LicenseFile=D:\chromium_work\LICENSE`
- 不捆绑任何第三方安装器、不做静默下载

安装后创建桌面快捷方式，参数为空。**不要**添加 `--no-sandbox`、
`--disable-web-security`、`--load-extension` 等降低安全性的启动参数。

## 5. 代码签名

正式分发建议签名，否则 SmartScreen 会拦截：

```powershell
signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 `
  /f D:\chromium_work\keys\lume.pfx /p <password> `
  D:\chromium_work\dist\LumeSetup-0.1.0.exe
```

- `.pfx` 不要提交到仓库，放到 `D:\chromium_work\keys\` 并加入 `.gitignore`；
- 没有证书时，README 明确说明“未签名，SmartScreen 可能提示”；
- 不要伪造签名或盗用其他厂商证书。

## 6. 体积核对

打包后检查：

```powershell
Get-ChildItem D:\chromium_work\dist\LumeSetup-0.1.0.exe | Select-Object Length
```

经验值（x64、关闭 Widevine/WebRTC/打印、Chromium 品牌、无 LTO）：
安装包 90–140MB，便携包 110–160MB。低于 60MB 基本意味着缺文件，先验证能否启动。

## 7. 分发清单

- [ ] `LumeSetup-<version>.exe` 或 portable zip
- [ ] `LICENSE`（MIT + Chromium BSD 说明）
- [ ] `NOTICE` / 第三方许可证
- [ ] README（构建来源、版本、已知限制）
- [ ] 隐私说明：AI 请求直连用户所选服务商；项目不收集数据
- [ ] 明确“不内置 API Key，需用户自行申请”
- [ ] 版本号、Chromium tag、构建日期
- [ ] 校验和（SHA-256）

## 8. 更新策略

本项目**不内置自动更新器**（`enable_updater=false`）。更新方式：

1. 发布新的安装包，用户覆盖安装；用户数据在 `%LOCALAPPDATA%\Lume\User Data`；
2. 只更新 AI 面板时，可发布 `lume_ai` 资源包，由维护者重新打包；
3. 不静默下载、不后台安装，避免供应链与合规风险。

如果后续要加更新器，必须单独评估签名、HTTPS、回滚与用户同意，不能直接复用 Google 的更新服务。
