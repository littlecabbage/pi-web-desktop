# Only for a clean, disposable x64 or arm64 Windows runner. Test both distributions
# with their own node.exe before and after installation.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'process-tree.ps1')
$nativeArch = (& node -p 'process.arch')
if ($nativeArch -notin 'x64', 'arm64') { throw 'Use a native x64 or arm64 Node runtime' }
$setup = Join-Path $PSScriptRoot "out\Pi-Web-Desktop-windows-$nativeArch-Setup.exe"
$dir = Join-Path $env:ProgramFiles 'Pi Web Desktop'
$exe = Join-Path $dir 'Pi Web Desktop.exe'
$package = Join-Path $dir 'payload\app\node_modules\@littlecabbage\pi-web-desktop'
$marker = Join-Path $dir 'payload\payload-id'
$uninstaller = Join-Path $dir 'unins000.exe'
$version = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '..\..\package.json') | ConvertFrom-Json).version
$shortcuts = @('CommonPrograms', 'CommonDesktopDirectory') | ForEach-Object {
  Join-Path ([Environment]::GetFolderPath($_)) 'Pi Web Desktop.lnk'
}
$env:PI_CODING_AGENT_DIR = Join-Path $env:RUNNER_TEMP 'desktop-smoke-agent'
$env:PI_WEB_DESKTOP_HOSTNAME = '0.0.0.0'
$env:PI_WEB_HOSTNAME = '0.0.0.0'
$silent = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'

function Install-App {
  $proc = Start-Process -FilePath $setup -ArgumentList "$silent /TASKS=desktopicon" -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Setup failed: $($proc.ExitCode)" }
  foreach ($file in @($exe, $marker, $uninstaller, "$dir\bootstrap.cjs", "$dir\payload\node\node.exe",
      "$dir\payload\exit-with-app.cjs", "$package\bin\pi-web.js", "$package\apps\cli\dist\main.mjs",
      "$package\apps\server\dist\server.mjs", "$package\apps\web\dist\index.html")) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing installed file: $file" }
  }
  if ((Get-Item -LiteralPath $exe).VersionInfo.ProductName -ne 'Pi Web Desktop') { throw 'Wrong product name' }
  $id = (Get-Content -Raw -LiteralPath $marker).Trim()
  if ($id -notmatch ('^' + [regex]::Escape($version) + '-' + $nativeArch + '-[a-f0-9]{24}$')) { throw 'Invalid payload-id' }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($link in $shortcuts) {
    if ($shell.CreateShortcut($link).TargetPath -ne $exe) { throw "Broken shortcut: $link" }
  }
}

function Assert-AppMutex {
  # Exercise the actual locked single-instance plugin, not just the config string.
  $mutex = [Threading.Mutex]::OpenExisting('io.github.littlecabbage.pi-web-desktop-sim')
  $mutex.Dispose()
}

# A hidden window retains its HWND. Process.MainWindowHandle can stay cached
# or switch to a different top-level window, so follow the original HWND.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DesktopWindow {
  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
}
'@

function Wait-WindowVisibility($app, [IntPtr]$handle, [bool]$visible) {
  $deadline = [datetime]::UtcNow.AddSeconds(15)
  do {
    [uint32]$owner = 0
    $thread = [DesktopWindow]::GetWindowThreadProcessId($handle, [ref]$owner)
    if ($app.HasExited -or !$thread -or $owner -ne $app.Id) {
      throw "Lost the original window $handle on PID $($app.Id)"
    }
    if ([DesktopWindow]::IsWindowVisible($handle) -eq $visible) {
      Write-Host "Window $handle on PID $owner visible=$visible"
      return
    }
    Start-Sleep -Milliseconds 200
  } while ([datetime]::UtcNow -lt $deadline)
  throw "Window $handle on PID $owner did not reach visible=$visible"
}

function Test-SingleInstance($app, $executable, $launcherId) {
  $handle = $app.MainWindowHandle
  Wait-WindowVisibility $app $handle $true
  if (!$app.CloseMainWindow()) { throw 'Could not close the desktop window' }
  Wait-WindowVisibility $app $handle $false
  Assert-AppMutex

  # Reopen from the tray, then launch again while the window is visible.
  foreach ($attempt in 1..2) {
    $second = Start-Process -FilePath $executable -WorkingDirectory $env:RUNNER_TEMP -PassThru
    try {
      if (!$second.WaitForExit(15000)) { throw "Repeat launch $attempt did not exit" }
      Wait-WindowVisibility $app $handle $true
      Assert-AppMutex
      $instances = @(Get-Process -Name 'Pi Web Desktop')
      $running = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe' AND ParentProcessId = $($app.Id)")
      if ($instances.Count -ne 1 -or $instances[0].Id -ne $app.Id -or
          $running.Count -ne 1 -or $running[0].ProcessId -ne $launcherId) { throw 'Duplicate or replaced instance' }
    } finally {
      $second.Dispose()
    }
  }
}

function Test-Launch([switch]$CheckSingleton, $executable = $exe) {
  $app = Start-Process -FilePath $executable -WorkingDirectory $env:RUNNER_TEMP -PassThru
  try {
    # A listening server alone would also pass for the former browser launcher.
    # Require the visible top-level window and this GUI's own WebView2 process.
    $webview = $null
    $deadline = [datetime]::UtcNow.AddMinutes(2)
    do {
      Start-Sleep -Milliseconds 500
      $app.Refresh()
      if ($app.HasExited) { throw "Desktop exited during startup: $($app.ExitCode)" }
      if ($app.MainWindowHandle -ne [IntPtr]::Zero -and $app.MainWindowTitle -like '*Pi Web Desktop*') {
        $webview = Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe' AND ParentProcessId = $($app.Id)"
        if ($webview) { break }
      }
    } while ([datetime]::UtcNow -lt $deadline)
    if (!$webview) { throw 'No Pi Web Desktop WebView2 window' }
    Assert-AppMutex

    # The launcher writes <pid>.json before bootstrap lets the GUI open. Do not
    # assume a fixed port, run-directory name or runtime cache location.
    $launchers = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe' AND ParentProcessId = $($app.Id)")
    if ($launchers.Count -ne 1) { throw 'Expected one desktop launcher' }
    $launcher = $launchers[0]
    $node = Join-Path (Split-Path -Parent $executable) 'payload\node\node.exe'
    if ($launcher.ExecutablePath -ne $node) { throw "Expected bundled Node at $node" }
    $files = @(Get-ChildItem -LiteralPath $env:PI_CODING_AGENT_DIR -File -Recurse -Filter "$($launcher.ProcessId).json")
    if ($files.Count -ne 1) { throw 'Missing or ambiguous launcher record' }
    $record = Get-Content -Raw -LiteralPath $files[0].FullName | ConvertFrom-Json
    $port = [int]$record.port
    if ($record.protocol -ne 1 -or $record.owner -ne 'desktop' -or $record.pid -ne $launcher.ProcessId -or $record.hostname -ne '127.0.0.1' -or $record.version -ne $version -or
        $port -lt 1 -or $port -gt 65535) { throw 'Unexpected launch record' }
    $server = Get-CimInstance Win32_Process -Filter "Name = 'node.exe' AND ProcessId = $($record.serverPid) AND ParentProcessId = $($record.pid)"
    if (!$server -or $server.ExecutablePath -ne $launcher.ExecutablePath) { throw 'Unexpected server process' }
    $nodes = @($record.pid, $record.serverPid)
    $listen = @(Get-NetTCPConnection -State Listen | Where-Object { $_.OwningProcess -in $nodes })
    if ($listen.Count -ne 1 -or $listen[0].OwningProcess -ne $record.serverPid -or
        $listen[0].LocalAddress -ne '127.0.0.1' -or $listen[0].LocalPort -ne $port) { throw 'Not on private loopback' }
    $page = Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 20 -Uri "http://127.0.0.1:$port/"
    if ($page.StatusCode -ne 200) { throw 'Desktop home failed' }
    # Wait for the native page-load event from this launch before closing it.
    $log = Join-Path $env:LOCALAPPDATA 'io.github.littlecabbage.pi-web-desktop\logs\server.log'
    $start = "[desktop] Launcher $($record.pid) on 127.0.0.1:$port"
    $deadline = [datetime]::UtcNow.AddSeconds(45)
    do {
      $contents = Get-Content -Raw -LiteralPath $log
      $offset = $contents.LastIndexOf($start)
      if ($offset -ge 0 -and $contents.Substring($offset).Contains('[desktop] Page loaded')) { break }
      if ($app.HasExited -or [datetime]::UtcNow -ge $deadline) { throw 'WebView2 did not finish loading the local app' }
      Start-Sleep -Milliseconds 250
    } while ($true)
    Write-Host "WebView2 window ready on loopback port $port"

    if ($CheckSingleton) { Test-SingleInstance $app $executable $record.pid }
    # Capture descendants before their parents disappear, including WebView2.
    # Kill only the original GUI; the entire tree must go with it.
    $snapshot = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate
    $tree = Get-DesktopProcessTree $snapshot $app.Id
    if ($record.pid -notin $tree.Keys -or $record.serverPid -notin $tree.Keys) { throw 'Lost the original server tree' }
    if ($app.HasExited) { throw 'Desktop exited before the forced shutdown check' }
    Stop-Process -InputObject $app -Force
    if (!$app.WaitForExit(15000)) { throw 'Desktop did not exit' }
    $deadline = [datetime]::UtcNow.AddSeconds(30)
    $filter = 'ProcessId = ' + ($tree.Keys -join ' OR ProcessId = ')
    while ($true) {
      $current = Get-CimInstance Win32_Process -Filter $filter -Property ProcessId, CreationDate, Name
      $left = @(Get-DesktopSurvivors $tree $current)
      if (!$left.Count) { break }
      if ([datetime]::UtcNow -ge $deadline) {
        $details = $left | ForEach-Object { "$($_.Name) (PID $($_.ProcessId))" }
        throw "Desktop left processes running: $($details -join ', ')"
      }
      Start-Sleep -Milliseconds 250
    }
    if (Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq $port }) { throw "Port $port still listening" }
    return $port
  } finally {
    if (!$app.HasExited) { Stop-Process -Id $app.Id -Force }
    $app.Dispose()
  }
}

function Assert-NotInstalled {
  foreach ($path in @($dir) + $shortcuts) {
    if (Test-Path -LiteralPath $path) { throw "Unexpected installation at $path" }
  }
}

Assert-NotInstalled
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($arch in 'arm64', 'x64') {
  $zip = Join-Path $PSScriptRoot "out\Pi-Web-Desktop-windows-$arch-Portable.zip"
  # Keep the script ASCII for Windows PowerShell 5.1, but exercise a Chinese path.
  $portable = Join-Path $env:RUNNER_TEMP "Pi $([char]0x4E2D)$([char]0x6587) $arch"
  New-Item -ItemType Directory -Path $portable | Out-Null
  try {
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $portable)
    & node "$PSScriptRoot\check-stage.mjs" $portable $arch $version --portable
    if ($LASTEXITCODE) { throw "Invalid $arch portable ZIP" }
    if ($arch -eq $nativeArch) {
      $null = Test-Launch -Executable "$portable\Pi Web Desktop.exe" -CheckSingleton
      Assert-NotInstalled
    }
  } finally {
    Remove-Item -LiteralPath $portable -Recurse -Force
  }
}

Install-App
try {
  $initial = Test-Launch -CheckSingleton
  # A reader can deny replacement without denying reads. Keep both installed
  # entry files open through a complete second launch, including WebView2.
  $serverFile = [IO.File]::Open("$package\apps\server\dist\server.mjs", 'Open', 'Read', 'Read')
  try {
    $homeFile = [IO.File]::Open("$package\apps\web\dist\index.html", 'Open', 'Read', 'Read')
    try {
      if ((Test-Launch -CheckSingleton) -ne $initial) { throw 'Changed port on restart with locked entry files' }
    } finally { $homeFile.Dispose() }
  } finally { $serverFile.Dispose() }

  $busy = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $initial)
  try {
    $busy.Start()
    $fallback = Test-Launch
    if ($fallback -eq $initial) { throw 'Did not skip occupied port' }
  } finally {
    $busy.Stop()
  }

  # An arbitrary directory with a copy of the marker must not be overwritten.
  $other = Join-Path $env:RUNNER_TEMP 'Other application'
  New-Item -ItemType Directory -Path "$other\payload" | Out-Null
  Copy-Item -LiteralPath $exe -Destination $other
  Copy-Item -LiteralPath $marker -Destination "$other\payload"
  $sentinel = "$other\payload\unrelated.txt"
  Set-Content -LiteralPath $sentinel -Value 'keep'
  $refused = Start-Process $setup -ArgumentList "$silent /DIR=`"$other`"" -Wait -PassThru
  if ($refused.ExitCode -eq 0 -or !(Test-Path -LiteralPath $sentinel)) { throw 'Setup accepted an unrelated payload' }

  $obsolete = "$dir\payload\obsolete.txt"
  Set-Content -LiteralPath $obsolete -Value 'old runtime'
  Install-App
  if (Test-Path -LiteralPath $obsolete) { throw 'Stale files survived upgrade' }
  # Keep the last successful origin for WebView2 localStorage, even after the
  # original port becomes free and the installer replaces the payload.
  if ((Test-Launch) -ne $fallback) { throw 'Last successful port changed after upgrade' }
} finally {
  $uninstall = Start-Process $uninstaller -ArgumentList $silent -Wait -PassThru
  if ($uninstall.ExitCode -ne 0) { throw "Uninstall failed: $($uninstall.ExitCode)" }
}
foreach ($path in @($exe, "$dir\bootstrap.cjs", "$dir\payload", $uninstaller) + $shortcuts) {
  if (Test-Path -LiteralPath $path) { throw "Uninstall left $path" }
}
