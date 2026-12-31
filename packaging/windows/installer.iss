; All paths are relative to this script, including when the checkout contains spaces.
; The compiler knows its version even if ISCC.exe has no version resource.
#if Ver < EncodeVer(6, 3, 0, 0)
  #error Inno Setup 6.3 or later is required
#endif

[Setup]
AppId=io.github.littlecabbage.pi-web-desktop
; tauri-plugin-single-instance holds this even when the main window is hidden.
AppMutex=io.github.littlecabbage.pi-web-desktop-sim
AppName=Pi Web Desktop
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}.0
AppPublisher=littlecabbage
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Pi Web Desktop
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Pi Web Desktop.exe
SetupIconFile=..\..\apps\desktop\src-tauri\icons\icon.ico
MinVersion=10.0.17763
; x64compatible also accepts emulated x64 on ARM. Only install the native pair.
#if Arch == "x64"
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
#elif Arch == "arm64"
ArchitecturesAllowed=arm64
ArchitecturesInstallIn64BitMode=arm64
#else
  #error Expected x64 or arm64
#endif
CloseApplications=yes
RestartApplications=no
OutputDir=out
OutputBaseFilename=Pi-Web-Desktop-windows-{#Arch}-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; Replace the private runtime as a unit, including dependencies removed in this build.
Type: filesandordirs; Name: "{app}\payload"; Check: CanCleanPayload

[Files]
; Keep the prerequisite first in the solid stream. Never install it into {app}.
Source: "out\{#Arch}\MicrosoftEdgeWebView2Setup.exe"; Flags: dontcopy
Source: "out\{#Arch}\Pi Web Desktop.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "out\{#Arch}\bootstrap.cjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "out\{#Arch}\payload\*"; DestDir: "{app}\payload"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Pi Web Desktop"; Filename: "{app}\Pi Web Desktop.exe"; WorkingDir: "{app}"; AppUserModelID: "io.github.littlecabbage.pi-web-desktop"
Name: "{userdesktop}\Pi Web Desktop"; Filename: "{app}\Pi Web Desktop.exe"; WorkingDir: "{app}"; Tasks: desktopicon; AppUserModelID: "io.github.littlecabbage.pi-web-desktop"

[Run]
Filename: "{app}\Pi Web Desktop.exe"; Description: "{cm:LaunchProgram,Pi Web Desktop}"; Flags: postinstall nowait skipifsilent

[UninstallDelete]
; Next can create files not listed in the install log. Leave user data and WebView2 alone.
Type: filesandordirs; Name: "{app}\payload"; Check: CanCleanPayload

[Code]
const
  EdgeUpdateClients = 'Software\Microsoft\EdgeUpdate\Clients';

var
  OwnedPayload: Boolean;

function CanCleanPayload: Boolean;
begin
  Result := OwnedPayload;
end;

// Previous data lives in this AppId's per-user uninstall registration. A file
// named payload-id in an arbitrary /DIR is not proof of a previous install.
procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey, 'Directory', ExpandConstant('{app}'));
  SetPreviousData(PreviousDataKey, 'PayloadId', '{#PayloadId}');
end;

function MatchesPayload(const Expected: String): Boolean;
var
  Marker: AnsiString;
begin
  Result := (Expected <> '') and FileExists(ExpandConstant('{app}\Pi Web Desktop.exe')) and
    LoadStringFromFile(ExpandConstant('{app}\payload\payload-id'), Marker) and
    (Trim(String(Marker)) = Expected);
end;

function InitializeUninstall(): Boolean;
begin
  // Check before Inno removes the files in its uninstall log. Never recursively
  // clean a replacement directory or a damaged installation with no marker.
  OwnedPayload := MatchesPayload('{#PayloadId}');
  Result := True;
end;

// Inno Setup 6 uses Integer for registry roots. HKEY was added in 7.
function HasWebView2(Root: Integer; const Base: String): Boolean;
var
  Keys: TArrayOfString;
  I: Integer;
  Version: String;
begin
  Result := False;
  if not RegGetSubkeyNames(Root, EdgeUpdateClients, Keys) then Exit;
  for I := 0 to GetArrayLength(Keys) - 1 do begin
    // Match a registered version to the runtime binary, not a localized display name.
    if RegQueryStringValue(Root, EdgeUpdateClients + '\' + Keys[I], 'pv', Version) and
       (Version <> '') and (Version <> '0.0.0.0') and
       FileExists(Base + '\Microsoft\EdgeWebView\Application\' + Version + '\msedgewebview2.exe') then begin
      Result := True;
      Exit;
    end;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if Length(ExpandConstant('{app}\')) + {#LongestPath} >= 260 then begin
    Result := 'Please choose a shorter installation path.';
    Exit;
  end;
  OwnedPayload := False;
  if DirExists(ExpandConstant('{app}\payload')) then begin
    OwnedPayload := (CompareText(GetPreviousData('Directory', ''), ExpandConstant('{app}')) = 0) and
      MatchesPayload(GetPreviousData('PayloadId', ''));
    if not OwnedPayload then begin
      Result := 'Cannot verify the existing payload. Choose another installation folder.';
      Exit;
    end;
  end;

  // EdgeUpdate registers the machine-wide runtime in the 32-bit registry view.
  if HasWebView2(HKLM32, ExpandConstant('{commonpf32}')) or
     HasWebView2(HKLM32, ExpandConstant('{commonpf64}')) or
     HasWebView2(HKCU, ExpandConstant('{localappdata}')) then Exit;
  ExtractTemporaryFile('MicrosoftEdgeWebView2Setup.exe');
  if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebView2Setup.exe'), '/silent /install', '',
              SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
    Result := 'Install Microsoft Edge WebView2 Runtime and try again (error ' + IntToStr(Code) + ').';
end;
