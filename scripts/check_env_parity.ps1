# Read-only configuration parity check across frontend, backend, and ai-engine.
# Never prints secrets.
$ErrorActionPreference = "SilentlyContinue"

function Read-EnvKey($path, $key) {
  if (-not (Test-Path $path)) { return "<missing-file>" }
  $line = Get-Content $path | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
  if (-not $line) { return "<unset>" }
  return ($line -split "=", 2)[1].Trim()
}

$feUrl   = Read-EnvKey "frontend\.env.local" "NEXT_PUBLIC_APP_URL"
$feMulti = Read-EnvKey "frontend\.env.local" "NEXT_PUBLIC_ENABLE_MULTIFRAME_SELFIE"
$beEng   = Read-EnvKey "backend\.env" "RECOGNITION_ENGINE"
$beUrl   = Read-EnvKey "backend\.env" "FRONTEND_URL"
$beMulti = Read-EnvKey "backend\.env" "ENABLE_MULTIFRAME_SELFIE"
$bePyUrl = Read-EnvKey "backend\.env" "PYTHON_AI_URL"
$beThr   = Read-EnvKey "backend\.env" "PYTHON_MATCH_THRESHOLD"
$beKey   = Read-EnvKey "backend\.env" "PYTHON_AI_API_KEY"
$aiProv  = Read-EnvKey "ai-engine\.env" "AI_MODEL_PROVIDER"
$aiHost  = Read-EnvKey "ai-engine\.env" "AI_HOST"
$aiPort  = Read-EnvKey "ai-engine\.env" "AI_PORT"
$aiTile  = Read-EnvKey "ai-engine\.env" "AI_ADAPTIVE_TILING"
$aiThr   = Read-EnvKey "ai-engine\.env" "AURAFACE_MATCH_THRESHOLD"
$aiKey   = Read-EnvKey "ai-engine\.env" "AI_INTERNAL_API_KEY"

Write-Host "=== SIDANA STUDIOS ENV PARITY CHECK ==="
Write-Host "Frontend URL         : $feUrl"
Write-Host "Backend FRONTEND_URL : $beUrl  (match=$($feUrl -eq $beUrl))"
Write-Host "Multi-frame FE / BE  : $feMulti / $beMulti  (match=$($feMulti -eq $beMulti))"
Write-Host "Recognition Engine   : $beEng  | AI Provider: $aiProv"
Write-Host "Python AI Endpoint   : $bePyUrl vs http://${aiHost}:${aiPort}"
Write-Host "Adaptive Tiling      : $aiTile"
Write-Host "AuraFace Threshold   : BE=$beThr | AI=$aiThr  (match=$($beThr -eq $aiThr))"
Write-Host "Internal AI Key Match: $($beKey -eq $aiKey -and $beKey.Length -ge 32 -and $beKey -ne '<unset>')"
