# AUTONOMOUS-PROJECT-RELAY — Windows Desktop Launcher
# Starts the local dashboard API (loopback only) if it is not already running,
# then opens the dashboard as a native Windows app window (Microsoft Edge app mode).
#
# Usage (from the repository root, after `pnpm run build`):
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File apps/desktop/RelayDesktop.ps1
#
# Optional environment variables:
#   RELAY_API_PORT   TCP port for the local API/dashboard (default 3200)
#   RELAY_API_TOKEN  Fixed Bearer token (default: generated per launch by the server)
#   RELAY_DB_PATH    SQLite database path

param(
  [int]$Port = 0,
  [int]$McpPort = 3100,
  [switch]$NoBrowser,
  [switch]$NoMcp
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$cliPath = Join-Path $repoRoot "apps\dashboard\dist\cli.js"
$mcpCliPath = Join-Path $repoRoot "apps\mcp-server\dist\cli.js"

if ($Port -le 0) {
  if ($env:RELAY_API_PORT) { $Port = [int]$env:RELAY_API_PORT } else { $Port = 3200 }
}

if (-not (Test-Path $cliPath)) {
  Write-Host "Dashboard build not found at $cliPath"
  Write-Host "Run 'pnpm run build' in $repoRoot first."
  exit 1
}

function Test-RelayHealth {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Test-McpListener {
  try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $async = $tcp.BeginConnect("127.0.0.1", $McpPort, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne(500)) { $tcp.Close(); return $false }
    $tcp.EndConnect($async)
    $tcp.Close()
    return $true
  } catch {
    return $false
  }
}

if (-not $NoMcp -and -not (Test-McpListener)) {
  if (-not (Test-Path $mcpCliPath)) {
    Write-Host "MCP server build not found at $mcpCliPath"
    Write-Host "Run 'pnpm run build' in $repoRoot first."
    exit 1
  }
  $env:RELAY_MCP_TRANSPORT = "http"
  $env:RELAY_MCP_HOST = "127.0.0.1"
  $env:RELAY_MCP_PORT = "$McpPort"
  if (-not $env:RELAY_DB_PATH) {
    $env:RELAY_DB_PATH = Join-Path $repoRoot ".relay\relay.db"
  }
  Start-Process -FilePath "node" -ArgumentList "`"$mcpCliPath`"" -WorkingDirectory $repoRoot -WindowStyle Minimized
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-McpListener) { break }
  }
  if (-not (Test-McpListener)) {
    Write-Host "MCP loopback server did not start on http://127.0.0.1:$McpPort/mcp"
    exit 1
  }
}

if (-not (Test-RelayHealth)) {
  $env:RELAY_API_PORT = "$Port"
  Start-Process -FilePath "node" -ArgumentList "`"$cliPath`"" -WorkingDirectory $repoRoot -WindowStyle Minimized
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-RelayHealth) { $ready = $true; break }
  }
  if (-not $ready) {
    Write-Host "Dashboard API did not start on http://127.0.0.1:$Port"
    Write-Host "Check the minimized Node console window for the access token and errors."
    exit 1
  }
}

$url = "http://127.0.0.1:$Port/dashboard"
if ($NoBrowser) {
  Write-Host "Relay dashboard is running at $url"
  Write-Host "Enter the access token printed in the Node console window."
  exit 0
}

$edgeCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$edge = $edgeCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($edge) {
  Start-Process -FilePath $edge -ArgumentList "--app=$url", "--window-size=1280,860"
} else {
  Start-Process $url
}

Write-Host "Relay desktop window opened: $url"
Write-Host "Paste the access token printed by the Node console (or set RELAY_API_TOKEN before launch)."

# Windows toast reminder for pending approvals is emitted by the runtime notification service
# when tasks complete, fail, or require approval (desktop toast + sound + optional Telegram).
