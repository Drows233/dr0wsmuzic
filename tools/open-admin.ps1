# dr0ws admin launcher
# Starts the local static server (tools/serve.mjs) if it is not already running,
# then opens the admin console in the default browser.
# Used by the desktop shortcut and start-admin.cmd. Writes a small log to %TEMP%\dr0ws-open-admin.log.

$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$log  = Join-Path $env:TEMP 'dr0ws-open-admin.log'
$ports = @(8765, 8766, 8767, 8768, 8769, 8770)
$marker = 'id="adminDesktop"'

function Write-Log([string]$msg) {
  try {
    Add-Content -Path $log -Value ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8
  } catch {}
}

function Get-AdminBody([int]$port) {
  # Fetch /admin/ without any system proxy; returns body text or $null.
  try {
    $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$port/admin/")
    $req.Proxy = $null
    $req.Timeout = 1200
    $req.ReadWriteTimeout = 1200
    $req.KeepAlive = $false
    $resp = $req.GetResponse()
    try {
      $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
      $body = $reader.ReadToEnd()
      $reader.Close()
      return $body
    } finally {
      $resp.Close()
    }
  } catch {
    return $null
  }
}

function Test-OurSite([int]$port) {
  $body = Get-AdminBody $port
  if ($body -and $body.Contains($marker)) { return $true }
  return $false
}

function Test-PortOpen([int]$port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(300)) {
      $client.EndConnect($iar)
      return $true
    }
    return $false
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

Write-Log "launcher start; root=$root"

$target = 0
foreach ($p in $ports) {
  # Only speak HTTP to ports that are actually listening; probing closed ports
  # with WebRequest costs a second or two each on Windows.
  if (-not (Test-PortOpen $p)) { continue }
  if (Test-OurSite $p) { $target = $p; Write-Log "already running on port $p"; break }
}

if ($target -eq 0) {
  # Prefer the system-wide Node.js install, then fall back to whatever node is on PATH.
  $node = $null
  $candidate = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (Test-Path $candidate) { $node = $candidate }
  if (-not $node) {
    $found = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($found) { $node = $found.Source }
  }
  if (-not $node) {
    Write-Log 'node.exe not found; please install Node.js'
    exit 1
  }

  foreach ($p in $ports) {
    if (Test-PortOpen $p) { Write-Log "port $p is used by another app, trying next"; continue }
    $argLine = '"{0}" {1} "{2}"' -f (Join-Path $here 'serve.mjs'), $p, $root
    Write-Log "starting: $node $argLine"
    Start-Process -FilePath $node -ArgumentList $argLine -WorkingDirectory $root -WindowStyle Hidden | Out-Null
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 150
      if ((Test-PortOpen $p) -and (Test-OurSite $p)) { $target = $p; break }
    }
    if ($target -ne 0) { Write-Log "server ready on port $p"; break }
    Write-Log "server did not become ready on port $p"
  }
}

if ($target -eq 0) {
  Write-Log 'could not start the local server'
  exit 2
}

$url = "http://127.0.0.1:$target/admin/"
Write-Log "opening $url"
Start-Process $url
exit 0
