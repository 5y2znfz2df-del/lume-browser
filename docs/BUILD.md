# 编译指南

## 1. 机器与磁盘

目标机：ThinkPad T14 Gen1，i7-10510U（4C/8T），32GB RAM，MX330（仅网页渲染）。
编译全程使用 CPU，MX330 不参与。

| 项目 | 建议 |
|---|---|
| D 盘可用空间 | ≥ 160GB（源码 35–50GB + 输出 25–40GB + 工具链/缓存 10GB） |
| 内存 | 32GB 足够；`autoninja` 默认并发由 GN 计算，不建议手动调到 8 以上 |
| 页面文件 | 系统管理即可；若关闭页面文件，链接阶段可能 OOM |
| 杀毒软件 | 把 `D:\chromium_work` 加入排除项，否则编译会慢 2–4 倍 |
| 网络 | 需要访问 `chromium.googlesource.com`、`chrome-infra-packages.appspot.com`、GitHub（depot_tools 依赖）；国内网络请自备代理 |

> 本项目不内置镜像、不内置代理、不自动改系统代理。代理配置由用户在 PowerShell 会话中自行设置，
> 例如 `$env:HTTPS_PROXY = "http://127.0.0.1:7890"`。

## 2. 环境隔离：为什么不会写 C 盘

`scripts/00-env.ps1` 在每个构建会话中设置：

| 变量 | 值 | 作用 |
|---|---|---|
| `HOME` / `USERPROFILE` | `D:\chromium_work\home` | gclient、git、vpython 的 `~` 缓存 |
| `TEMP` / `TMP` | `D:\chromium_work\cache\temp` | 编译临时文件 |
| `CIPD_CACHE_DIR` | `D:\chromium_work\cache\cipd` | CIPD 包缓存 |
| `VPYTHON_ROOT` | `D:\chromium_work\cache\vpython` | vpython 虚拟环境 |
| `PIP_CACHE_DIR` | `D:\chromium_work\cache\pip` | Python 包缓存 |
| `PYTHONPYCACHEPREFIX` | `D:\chromium_work\cache\pycache` | .pyc |
| `GIT_CONFIG_GLOBAL` | `D:\chromium_work\home\.gitconfig` | 不污染用户全局 git 配置 |
| `DEPOT_TOOLS_WIN_TOOLCHAIN` | `1`（默认） | 让 depot_tools 把 hermetic 工具链下载到 checkout 内 |
| `PATH` | 前置 `D:\chromium_work\depot_tools` | 使用 D 盘的 gn/ninja/autoninja |

必须诚实说明的边界：

- **Windows SDK / MSVC 运行库**如果由 Visual Studio Installer 安装，仍可能写入
  `C:\Program Files (x86)\Windows Kits` 和 `C:\ProgramData`。要完全避免，请使用
  `DEPOT_TOOLS_WIN_TOOLCHAIN=1` 的 hermetic 工具链（默认），它会把 clang/SDK 下载到
  `D:\chromium_work\src\win_toolchain`。
- Windows 自身的 Defender 日志、Prefetch、事件日志不属于项目可控范围。
- 本项目承诺的是：**源码、依赖、编译缓存、构建产物、安装包全部在 D 盘**；
  不承诺操作系统自身的日志/索引也零写入。

如果希望使用本机已安装的 Visual Studio 2022，把 `00-env.ps1` 中的
`DEPOT_TOOLS_WIN_TOOLCHAIN` 改为 `0`，并确保已安装
“使用 C++ 的桌面开发 + ATL + Windows 10/11 SDK”。

## 3. 首次拉取

```powershell
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\01-fetch.ps1
```

脚本行为：

1. 若 `D:\chromium_work\depot_tools` 不存在，`git clone` 到该目录（不写用户目录）。
2. 在 `D:\chromium_work` 下执行 `fetch --nohooks --no-history chromium`。
   浅克隆用于节省 30GB 左右空间；需要完整历史时把 `--no-history` 去掉。
3. `git checkout <tag>`，然后 `gclient sync -D --with_branch_heads --with_tags`。
4. `gclient runhooks` 下载工具链与依赖（全部落在 `src` 或 `cache`）。

默认 tag 在 `config/version.ps1` 中：

```powershell
$ChromiumTag = '140.0.7339.128'
```

可在命令行覆盖：

```powershell
powershell -File scripts\01-fetch.ps1 -ChromiumTag 141.0.7390.65
```

> tag 必须真实存在。可在 `https://chromiumdash.appspot.com/releases?platform=Windows`
> 查询当前稳定版本，不要凭空填。

## 4. 应用补丁

```powershell
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\02-apply-patches.ps1
```

- 必选补丁：`patches/series.txt`
- 可选视觉补丁：追加 `-IncludeOptional`
- 脚本先 `git apply --check`，失败会停止并打印补丁名，不会留下半应用状态
- 每次同步 Chromium 后，先 `git -C src diff --stat` 确认工作区干净

补丁以 `140.0.7339.128` 为基线。升级 Chromium 后若上下文变化，按
`docs/UPSTREAM.md` 的流程 rebase，不要强行 `--reject` 后手工猜。

## 5. 编译

```powershell
powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\03-build.ps1
```

内部实际执行：

```powershell
gn gen D:\chromium_work\out\Release --args="..."   # args 来自 config\args.gn
autoninja -C D:\chromium_work\out\Release chrome
```

编译完成后脚本会把 `resources\ai_panel` 复制到 `out\Release\resources\lume_ai`，
这是组件扩展运行时读取的目录（`chrome::DIR_RESOURCES` 在 Windows 上即 `<out>\resources`）。

### 常用增量操作

```powershell
# 只重编 chrome（改了 C++ 补丁）
autoninja -C D:\chromium_work\out\Release chrome

# 只更新 AI 面板（不重编内核）
Copy-Item -Recurse -Force D:\chromium_work\resources\ai_panel\* D:\chromium_work\out\Release\resources\lume_ai\
```

### 加速建议

- 首次编译前关闭 Windows Update、OneDrive 同步、IDE 索引；
- 使用 NVMe，避免把 `out` 放到机械盘或网络盘；
- 不要设置 `use_remoteexec = true`（个人机器没有 RBE 凭据）；
- `use_siso` 保持默认；`autoninja` 会自动选择；
- 不建议在 4 核机器上开 `use_thin_lto = true`，会把编译时间拉长数倍。

## 6. 常见错误

| 现象 | 原因 | 处理 |
|---|---|---|
| `Unused build arg` / `Build argument has no effect` | 该 Chromium 版本删除了某个 GN 变量 | 按报错行把 `config\args.gn` 中对应项注释掉；不要开启无关组件 |
| `gclient sync` 卡在 CIPD | 网络无法访问 `chrome-infra-packages.appspot.com` | 配置代理；确认 `HTTPS_PROXY` 在当前会话生效 |
| `LNK1104 cannot open file ...chrome.exe` | 上次构建残留进程占用 | 关闭所有 `chrome.exe`/`lume.exe` 后重试 |
| 编译中 C 盘爆满 | 某个工具仍使用默认 `TEMP`/`HOME` | 确认从 `00-env.ps1` 启动的同一会话执行；检查 VS Installer 缓存 |
| `ninja: error: manifest ...` | `gn gen` 失败但脚本继续 | 重新运行 `03-build.ps1`，先看 `gn gen` 的第一条错误 |
| 启动后 AI 面板空白 | `out\Release\resources\lume_ai` 不存在 | 运行 `03-build.ps1` 的复制步骤，或手动复制资源 |
| 侧边栏没有 Lume AI | 组件扩展补丁未生效/扩展被禁用 | 检查 `chrome://extensions` 是否出现组件扩展；确认补丁已应用并重编 |

## 7. 验证清单

- `chrome://version` 显示 Lume 品牌，命令行包含预期 GN 参数
- `chrome://extensions` 出现“Lume AI”（组件扩展）
- 侧边栏能打开面板，空状态正常
- 填入测试 Key 后能流式返回；断开 Key 后显示友好错误而不是崩溃
- 安装包内 `lume_ai` 目录完整，且没有任何 `sk-`/`oc_sk_` 字面量（`05-verify.ps1`）
