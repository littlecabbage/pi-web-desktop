# Isolated hosted runner only. No developer profiles, session data or registry changes.
param([Parameter(Mandatory)][ValidateSet('restore','burst','restart','mapped','early','overlap','locks','records')][string]$Scenario)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:TEST_RUNNER -ne 'github-hosted') { throw 'Requires disposable GitHub-hosted Windows runner' }
$exe = Join-Path $env:LOCALAPPDATA 'Programs\Pi Web Desktop\Pi Web Desktop.exe'
$shortcut = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Pi Web Desktop.lnk'
$log = Join-Path $env:LOCALAPPDATA 'io.github.littlecabbage.pi-web-desktop\logs\server.log'
$env:PATH = "$env:WINDIR\System32;$env:WINDIR"
Remove-Item Env:PI_CODING_AGENT_DIR -ErrorAction SilentlyContinue
if ((Get-Command pi,node -ErrorAction SilentlyContinue)) { throw 'Unexpected global pi or node' }
Write-Host "scenario=$Scenario machine=$env:PROCESSOR_ARCHITECTURE app=$((Get-Item $exe).VersionInfo.ProductVersion) no pi or node on PATH"
$timer = [Diagnostics.Stopwatch]::StartNew()
function Trace-Event($text) { Write-Host "[$($timer.ElapsedMilliseconds)ms] $text" }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AppWindow {
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint owner);
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr menu, int index);
  [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr menu, int index);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
}
'@
function Get-Apps { Get-Process -Name 'Pi Web Desktop' -ErrorAction SilentlyContinue | Where-Object Path -eq $exe }
function Get-LaunchLog {
  if (Test-Path -LiteralPath $log) { return [string](Get-Content -Raw -LiteralPath $log) }
  return ''
}
function Get-Services {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object ExecutablePath -eq (Join-Path (Split-Path $exe) 'payload\node\node.exe')
}
function Wait-Visible($state, [bool]$visible) {
  $until = [datetime]::UtcNow.AddSeconds(15)
  do {
    [uint32]$owner = 0
    $tid = [AppWindow]::GetWindowThreadProcessId($state.Handle,[ref]$owner)
    if (!$tid -or $owner -ne $state.App.Id -or $state.App.HasExited) { throw "Lost original window $($state.Handle), PID $($state.App.Id)" }
    if ([AppWindow]::IsWindowVisible($state.Handle) -eq $visible) { return }
    Start-Sleep -Milliseconds 50
  } until ([datetime]::UtcNow -ge $until)
  throw "Window $($state.Handle) on PID $owner never reached visible=$visible"
}
function Start-Desktop([int]$count = 1, $pending = $null, [int]$since = 0) {
  if ($pending) {
    $started = @($pending)
    $offset = $since
  } else {
  if (@(Get-Apps).Count) { throw 'Existing instance before cold start' }
  $offset = (Get-LaunchLog).Length
  $started = @(1..$count | ForEach-Object { Start-Process -FilePath $exe -PassThru })
  }
  Trace-Event "start PIDs=$($started.Id -join ',')"
  $until = [datetime]::UtcNow.AddSeconds(95)
  do {
    Start-Sleep -Milliseconds 150
    $lines = ([string](Get-LaunchLog)).Substring($offset)
    if ($lines -match 'channel is empty|sending half is closed') { throw 'Startup failed before window creation' }
    $alive = @($started | Where-Object { !$_.HasExited })
    if (!$alive.Count) { throw 'All app processes exited before ready' }
    if ($Scenario -eq 'early' -and $alive.Count -eq 1) {
      $alive[0].Refresh()
      if ($alive[0].MainWindowHandle -ne [IntPtr]::Zero -and [AppWindow]::GetMenu($alive[0].MainWindowHandle) -ne [IntPtr]::Zero) {
        Trace-Event "first visible, Page loaded marker=$($lines -match 'Page loaded')"
        $app = $alive[0]
        break
      }
    }
    if ($lines -match 'Page loaded' -and $alive.Count -eq 1) {
      $app = $alive[0]
      $app.Refresh()
      if ($app.MainWindowHandle -ne [IntPtr]::Zero) { break }
    }
    if ([datetime]::UtcNow -ge $until) { throw "Timed out waiting for one loaded window, remaining PIDs=$($alive.Id -join ',')" }
  } while ($true)
  $matchesLog = [regex]::Matches($lines,'Launcher (\d+) on 127\.0\.0\.1:(\d+)')
  if ($matchesLog.Count -ne 1) { throw "Launched $($matchesLog.Count) services for $count clicks" }
  $state = @{App=$app; Handle=$app.MainWindowHandle; Port=[int]$matchesLog[0].Groups[2].Value; Launcher=[int]$matchesLog[0].Groups[1].Value; Offset=$offset}
  Wait-Visible $state $true
  Trace-Event "ready app=$($app.Id) hwnd=$($state.Handle) launcher=$($state.Launcher) port=$($state.Port)"
  return $state
}
function Assert-One($state) {
  $apps = @(Get-Apps)
  $nodes = @(Get-Services)
  $launcher = @($nodes | Where-Object ParentProcessId -eq $state.App.Id)
  $server = @($nodes | Where-Object ParentProcessId -eq $state.Launcher)
  $lines = ([string](Get-LaunchLog)).Substring($state.Offset)
  if ($apps.Count -ne 1 -or $apps[0].Id -ne $state.App.Id -or $launcher.Count -ne 1 -or $launcher[0].ProcessId -ne $state.Launcher -or $server.Count -ne 1 -or [regex]::Matches($lines,'\[desktop\] Launcher ').Count -ne 1) { throw 'Unexpected main process or service tree' }
  $listeners = @(Get-NetTCPConnection -State Listen | Where-Object { $_.OwningProcess -in $nodes.ProcessId })
  if ($listeners.Count -ne 1 -or $listeners[0].OwningProcess -ne $server[0].ProcessId -or $listeners[0].LocalPort -ne $state.Port) { throw 'Unexpected listener' }
  Trace-Event "single app=$($apps[0].Id) launcher=$($state.Launcher) server=$($server[0].ProcessId) listener=$($state.Port)"
}
function Test-Restore($state, [int]$clicks, [switch]$ViaShortcut) {
  if (![AppWindow]::PostMessage($state.Handle,0x10,0,0)) { throw 'WM_CLOSE failed' }
  Wait-Visible $state $false
  $target = if ($ViaShortcut) { $shortcut } else { $exe }
  $others = @(1..$clicks | ForEach-Object { Start-Process -FilePath $target -PassThru })
  foreach ($second in $others) {
    if ($null -ne $second -and $second.Id -ne $state.App.Id -and !$second.WaitForExit(15000)) { throw "Second process $($second.Id) persisted" }
  }
  Wait-Visible $state $true
  Trace-Event "restored original PID=$($state.App.Id) hwnd=$($state.Handle) clicks=$clicks shortcut=$ViaShortcut"
}
function Stop-Desktop($state, [switch]$Overlap) {
  $menu = [AppWindow]::GetSubMenu([AppWindow]::GetMenu($state.Handle), 0)
  $quit = [AppWindow]::GetMenuItemID($menu, 4)
  if (!$menu -or $quit -eq [uint32]::MaxValue -or ![AppWindow]::PostMessage($state.Handle,0x111,[IntPtr]$quit,0)) { throw 'Cannot dispatch Quit menu command' }
  if ($Overlap) { $reopen = Start-Process $exe -PassThru }
  if (!$state.App.WaitForExit(15000)) { throw 'Normal Quit did not exit' }
  Trace-Event "quit app=$($state.App.Id) code=$($state.App.ExitCode)"
  if ($state.App.ExitCode -ne 0) { throw 'Nonzero exit code' }
  if ($Overlap) {
    Trace-Event "clicked during exit PID=$($reopen.Id)"
    return $reopen
  }
}
$busy = $null
try {
  if ($Scenario -eq 'mapped') {
    $env:PI_CODING_AGENT_DIR = Join-Path $env:RUNNER_TEMP '本地 用户\pi agent'
    $busy = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,30142)
    $busy.Start()
  }
  if ($Scenario -eq 'burst') { $s = Start-Desktop 10 } else { $s = Start-Desktop }
  switch ($Scenario) {
    'early' {
      Test-Restore $s 1 -ViaShortcut
      1..5 | ForEach-Object {
        Stop-Desktop $s
        $s = Start-Desktop
        Test-Restore $s 1
      }
      Start-Sleep -Seconds 3
    }
    'overlap' {
      1..6 | ForEach-Object {
        $from = (Get-LaunchLog).Length
        $other = Stop-Desktop $s -Overlap
        $s = Start-Desktop -pending $other -since $from
      }
    }
    'locks' {
      Test-Restore $s 1
      Stop-Desktop $s
      $props = Join-Path (Split-Path $exe) 'payload\app\node_modules\@littlecabbage\pi-web-desktop\.next\server\preview-props.json'
      $reader = [IO.File]::Open($props, 'Open','Read','Read')
      try {
        $from = (Get-LaunchLog).Length
        $other = Start-Process $exe -PassThru
        Trace-Event "controlled transient reader on preview-props for 700 ms after clicking"
        Start-Sleep -Milliseconds 700
      } finally { $reader.Dispose() }
      $s = Start-Desktop -pending $other -since $from
    }
    'records' {
      Test-Restore $s 1
      Stop-Desktop $s
      # This is a synthetic path collision in the temporary runner only.
      $env:PI_CODING_AGENT_DIR = Join-Path $env:RUNNER_TEMP 'isolated-profile'
      New-Item -Type Directory -Path $env:PI_CODING_AGENT_DIR | Out-Null
      New-Item -Type File -Path "$env:PI_CODING_AGENT_DIR\pi-web-desktop-run" | Out-Null
      Trace-Event "controlled run-record directory collision"
      $s = Start-Desktop
    }
    'restore' { 1..20 | ForEach-Object { Test-Restore $s 1 -ViaShortcut:($_ % 2 -eq 0) } }
    'burst' { 1..3 | ForEach-Object { Test-Restore $s 10 } }
    'restart' { 1..5 | ForEach-Object { Stop-Desktop $s; $s = Start-Desktop; Test-Restore $s 1 } }
    'mapped' { if ($s.Port -eq 30142) { throw 'Used occupied port' }; Test-Restore $s 1; Stop-Desktop $s; $s = Start-Desktop; Test-Restore $s 1 }
  }
  Assert-One $s
  Stop-Desktop $s
  if (@(Get-Services).Count) { throw 'Bundled processes remained after quit' }
  Trace-Event "PASS $Scenario"
} finally {
  Get-Apps | Select-Object Id,MainWindowHandle,Responding | Format-Table | Out-Host
  Get-Services | Select-Object ProcessId,ParentProcessId | Format-Table | Out-Host
  (Get-LaunchLog) -split '\r?\n' | Select-Object -Last 55 | ForEach-Object { Write-Host $_ }
  if ($busy) { $busy.Stop() }
}
