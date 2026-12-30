$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Security
$dir = Join-Path $env:RUNNER_TEMP "pi-web-app"
$timer = [System.Diagnostics.Stopwatch]::StartNew()
& 7z x "packaging/windows/out/Pi-Web-windows-x64.zip" "-o$dir" -y -bso0
if ($LASTEXITCODE -ne 0) { throw "Failed to extract the Windows x64 app (7-Zip exit $LASTEXITCODE)" }
"Extracted the Windows x64 app in $($timer.Elapsed.TotalSeconds) s"
$exe = Join-Path $dir "Pi Web\Pi Web.exe"
$log = Join-Path $env:LOCALAPPDATA "Pi Web\Logs\server.log"
$port = 30199
$env:PORT = "$port"
$env:PI_WEB_NO_OPEN = "1"
$env:PI_CODING_AGENT_DIR = Join-Path $env:RUNNER_TEMP "pi-agent"
$ours = { @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.ExecutablePath -like "$dir*" }) }

function Wait-Page($url) {
  for ($i = 0; $i -lt 120; $i++) {
    try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 $url).StatusCode -eq 200) { return $i } } catch { Start-Sleep -Seconds 1 }
  }
  if (Test-Path $log) { Get-Content $log }
  throw "no answer on $url"
}
function Stop-App($app) {
  Stop-Process -Id $app.Id -Force
  Start-Sleep -Seconds 3
  $left = & $ours
  if ($left.Count) { throw "node.exe outlived the app: $($left.ProcessId -join ', ')" }
  $client = New-Object System.Net.Sockets.TcpClient
  try { $client.Connect("127.0.0.1", $port); throw "port $port still answers" } catch [System.Net.Sockets.SocketException] { "port closed" } finally { $client.Dispose() }
}
function Get-Windows($processId) {
  $byProcess = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ProcessIdProperty), $processId
  @([System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $byProcess))
}

# 1. The page, the update notice, and the hard stop.
$feed = Join-Path $env:RUNNER_TEMP "feed"
$feedLog = Join-Path $env:RUNNER_TEMP "feed.log"
New-Item -ItemType Directory $feed | Out-Null
Set-Content (Join-Path $feed "latest.json") '{"tag_name":"v99.0.0","assets":[{"name":"Pi-Web-windows-x64.zip","browser_download_url":"http://127.0.0.1:8765/Pi-Web-windows-x64.zip"}]}'
$server = Start-Process python -ArgumentList "-m", "http.server", "8765", "--bind", "127.0.0.1" -WorkingDirectory $feed -PassThru -WindowStyle Hidden -RedirectStandardError $feedLog
$env:PI_WEB_UPDATE_URL = "http://127.0.0.1:8765/latest.json"
# The app asks once, 5 s after it starts, then a day later: a feed
# that is not up yet on a slow runner would never be noticed.
$null = Wait-Page $env:PI_WEB_UPDATE_URL
$app = Start-Process -FilePath $exe -PassThru
$seconds = Wait-Page "http://127.0.0.1:$port/"
if (Test-Path $log) { Get-Content $log }
"ready after about $seconds s, node.exe from the app: $((& $ours).Count)"
$noticed = $false
for ($i = 0; $i -lt 60 -and -not $noticed; $i++) {
  Start-Sleep -Milliseconds 500
  $noticed = [bool](Select-String -Path $log -Pattern "Pi Web 99.0.0 is available" -SimpleMatch -Quiet)
}
if (-not $noticed) {
  "requests to the feed (the first is this script's):"
  Get-Content $feedLog
  throw "the app did not notice v99.0.0"
}
$windows = Get-Windows $app.Id
"update noticed; windows open: $($windows.Count)"
if ($windows.Count) { throw "the update opened a window: $($windows[0].Current.Name)" }
Stop-App $app
Stop-Process -Id $server.Id -Force
Remove-Item Env:PI_WEB_UPDATE_URL

# 2. Access from other devices.
$password = "ci-remote-password"
$entropy = [System.Text.Encoding]::UTF8.GetBytes("io.github.agegr.pi-web remote access")
$sealed = [System.Security.Cryptography.ProtectedData]::Protect([System.Text.Encoding]::UTF8.GetBytes($password), $entropy, "CurrentUser")
[System.IO.File]::WriteAllBytes((Join-Path $env:LOCALAPPDATA "Pi Web\remote-access-password"), $sealed)
New-Item -Path "HKCU:\Software\Pi Web" -Force | Out-Null
Set-ItemProperty -Path "HKCU:\Software\Pi Web" -Name RemoteAccess -Value 1 -Type DWord
$port = 30198
Set-ItemProperty -Path "HKCU:\Software\Pi Web" -Name Port -Value $port -Type DWord
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (-not (Test-Path $run)) { New-Item -Path $run | Out-Null }
Set-ItemProperty -Path $run -Name "Pi Web" -Value '"C:\moved\Pi Web.exe" --login'
$app = Start-Process -FilePath $exe -ArgumentList "--login" -PassThru
$null = Wait-Page "http://127.0.0.1:$port/login"
$entry = (Get-ItemProperty -Path $run)."Pi Web"
"starts at login: $entry"
if ($entry -ne "`"$exe`" --login") { throw "the login entry did not follow the app" }
$listen = @(Get-NetTCPConnection -LocalPort $port -State Listen | ForEach-Object { $_.LocalAddress })
"listening on: $($listen -join ', ')"
if ($listen -notcontains "0.0.0.0") { throw "not listening on every interface" }
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.AddressState -eq "Preferred" } | Select-Object -First 1).IPAddress
$url = "http://${ip}:$port"
$page = & curl.exe -s -o NUL -w "%{http_code} %{redirect_url}" "$url/"
"GET $url/ -> $page"
if ($page -notlike "307 *login*") { throw "the LAN address did not ask for the password" }
$body = Join-Path $env:RUNNER_TEMP "login.json"
Set-Content $body '{"password":"nope-nope-nope"}' -NoNewline
$wrong = & curl.exe -s -o NUL -w "%{http_code}" -H "Content-Type: application/json" -H "Origin: $url" --data "@$body" "$url/api/web-auth"
Set-Content $body "{`"password`":`"$password`"}" -NoNewline
Start-Sleep -Seconds 2
$right = & curl.exe -s -o NUL -w "%{http_code}" -H "Content-Type: application/json" -H "Origin: $url" --data "@$body" "$url/api/web-auth"
"wrong password -> $wrong, right password -> $right"
if ($wrong -ne "401" -or $right -ne "200") { throw "the password check did not hold" }
Stop-App $app
