; Lume installer script (Inno Setup 6).
; Build with scripts\04-package.ps1, or manually:
;   ISCC.exe /DMyAppVersion=0.1.0 /DStageDir=D:\chromium_work\dist\Lume /DOutputDir=D:\chromium_work\dist packaging\lume.iss

#ifndef MyAppName
  #define MyAppName "Lume"
#endif
#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif
#ifndef StageDir
  #define StageDir "D:\chromium_work\dist\Lume"
#endif
#ifndef OutputDir
  #define OutputDir "D:\chromium_work\dist"
#endif

[Setup]
AppId={{B8F3A4C1-7E2D-4A9B-9C1E-6D5F0A2B3C4D}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
VersionInfoVersion={#MyAppVersion}
AppPublisher=Lume Contributors
AppPublisherURL=https://example.invalid/lume
AppSupportURL=https://example.invalid/lume
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
DisableDirPage=no
OutputDir={#OutputDir}
OutputBaseFilename=LumeSetup-{#MyAppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=D:\chromium_work\packaging\lume.ico
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\chrome.exe
LicenseFile=D:\chromium_work\LICENSE
PrivilegesRequiredOverridesAllowed=dialog
SetupLogging=yes
CloseApplications=yes
RestartApplications=no

[Languages]
; Official Inno Setup does not ship ChineseSimplified.isl. Drop the file into
; D:\chromium_work\packaging\ChineseSimplified.isl to get a Chinese wizard;
; otherwise the wizard falls back to English (task descriptions stay Chinese).
#ifexist "D:\chromium_work\packaging\ChineseSimplified.isl"
Name: "chinesesimplified"; MessagesFile: "D:\chromium_work\packaging\ChineseSimplified.isl"
#endif
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务:"; Flags: unchecked

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\chrome.exe"
Name: "{group}\卸载 {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\chrome.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\chrome.exe"; Description: "启动 {#MyAppName}"; Flags: nowait postinstall skipifsilent
