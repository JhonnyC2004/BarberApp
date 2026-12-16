<#
.SYNOPSIS
  Respaldo de PostgreSQL desde el contenedor Docker `db` (INC-16 / P2).
.EXAMPLE
  .\scripts\backup.ps1
  .\scripts\backup.ps1 -ComposeFile docker-compose.prod.yml -RetentionDays 14
#>
param(
  [string]$ComposeFile = "docker-compose.yml",
  [string]$BackupDir = "backups",
  [int]$RetentionDays = 14,
  [string]$PostgresUser = "",
  [string]$PostgresDb = ""
)

$ErrorActionPreference = "Stop"

function Read-DotEnv {
  param([string]$Path)
  $map = @{}
  if (-not (Test-Path $Path)) { return $map }
  foreach ($line in Get-Content $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
    $idx = $trimmed.IndexOf("=")
    if ($idx -gt 0) {
      $k = $trimmed.Substring(0, $idx).Trim()
      $v = $trimmed.Substring($idx + 1).Trim()
      if (($v.Length -ge 2) -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) {
        $v = $v.Substring(1, $v.Length - 2)
      }
      $map[$k] = $v
    }
  }
  return $map
}

$envMap = Read-DotEnv ".env"
if (-not $PostgresUser) {
  $PostgresUser = if ($envMap.ContainsKey("POSTGRES_USER")) { $envMap["POSTGRES_USER"] } else { "barberia" }
}
if (-not $PostgresDb) {
  $PostgresDb = if ($envMap.ContainsKey("POSTGRES_DB")) { $envMap["POSTGRES_DB"] } else { "barberia" }
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
$target = Join-Path $BackupDir "barberia_${stamp}.dump"
$tmpTarget = "${target}.tmp"

try {
  $proc = Start-Process -FilePath "docker" `
    -ArgumentList @("compose", "-f", $ComposeFile, "exec", "-T", "db", "pg_dump", "-U", $PostgresUser, "-d", $PostgresDb, "-Fc", "--no-owner", "--no-privileges") `
    -NoNewWindow -Wait -PassThru -RedirectStandardOutput $tmpTarget

  if ($proc.ExitCode -ne 0) {
    throw "pg_dump fallo con codigo $($proc.ExitCode)"
  }

  $item = Get-Item $tmpTarget
  if ($item.Length -le 0) {
    throw "El archivo de respaldo quedo vacio"
  }

  Move-Item -Force $tmpTarget $target
  $hash = (Get-FileHash -Algorithm SHA256 $target).Hash.ToLowerInvariant()
  "$hash  $(Split-Path -Leaf $target)" | Set-Content -Encoding ASCII "${target}.sha256"
  Write-Host "[backup] creado: $target ($($item.Length) bytes)"

  if ($RetentionDays -gt 0) {
    $cutoff = (Get-Date).AddDays(-$RetentionDays)
    Get-ChildItem -Path $BackupDir -File | Where-Object {
      ($_.Name -like "barberia_*.dump" -or $_.Name -like "barberia_*.dump.sha256") -and $_.LastWriteTime -lt $cutoff
    } | Remove-Item -Force
  }
} finally {
  if (Test-Path $tmpTarget) {
    Remove-Item -Force $tmpTarget
  }
}
