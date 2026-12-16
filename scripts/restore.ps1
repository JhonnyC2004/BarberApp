<#
.SYNOPSIS
  Restaura un respaldo `.dump` de PostgreSQL en el contenedor `db` y verifica
  tablas y la restriccion de exclusion `appointments_no_overlap` (INC-16 / P2).
.EXAMPLE
  .\scripts\restore.ps1 -BackupFile .\backups\barberia_20261215_030000.dump -TargetDb barberia_drill -Force
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$BackupFile,
  [string]$ComposeFile = "docker-compose.yml",
  [string]$TargetDb = "",
  [string]$PostgresUser = "",
  [switch]$Force
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupFile)) {
  throw "Archivo de respaldo no encontrado: $BackupFile"
}
if (-not $Force) {
  throw "Abortado: pasa -Force para confirmar que deseas sobrescribir la base destino."
}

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
if (-not $TargetDb) {
  $TargetDb = if ($envMap.ContainsKey("POSTGRES_DB")) { $envMap["POSTGRES_DB"] } else { "barberia" }
}
if ($TargetDb -notmatch '^[a-zA-Z0-9_]+$') {
  throw "Nombre de base de datos invalido: $TargetDb"
}

$shaFile = "${BackupFile}.sha256"
if (Test-Path $shaFile) {
  $expected = ((Get-Content $shaFile -TotalCount 1).Trim() -split '\s+')[0].ToLowerInvariant()
  $actual = (Get-FileHash -Algorithm SHA256 $BackupFile).Hash.ToLowerInvariant()
  if ($expected -ne $actual) {
    throw "Checksum SHA-256 invalido para $BackupFile"
  }
  Write-Host "[restore] checksum SHA-256 OK"
}

$recreateSql = @"
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$TargetDb' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "$TargetDb";
CREATE DATABASE "$TargetDb";
"@

Write-Host "[restore] recreando base '$TargetDb'..."
$recreateSql | docker compose -f $ComposeFile exec -T db psql -U $PostgresUser -d postgres -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw "Error al recrear la base $TargetDb" }

Write-Host "[restore] restaurando desde $BackupFile..."
$resolvedBackup = (Resolve-Path $BackupFile).Path
$proc = Start-Process -FilePath "docker" `
  -ArgumentList @("compose", "-f", $ComposeFile, "exec", "-T", "db", "pg_restore", "-U", $PostgresUser, "-d", $TargetDb, "--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction") `
  -NoNewWindow -Wait -PassThru -RedirectStandardInput $resolvedBackup

if ($proc.ExitCode -ne 0) {
  throw "pg_restore fallo con codigo $($proc.ExitCode)"
}

Write-Host "[restore] verificando tablas y restriccion de exclusion..."
$verifySql = @"
SELECT
  (SELECT count(*) FROM users) AS users,
  (SELECT count(*) FROM services) AS services,
  (SELECT count(*) FROM appointments) AS appointments,
  (SELECT count(*) FROM calendar_exceptions) AS exceptions,
  (SELECT count(*) FROM barber_blocks) AS blocks,
  EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlap') AS has_overlap_constraint;

DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlap') THEN
    RAISE EXCEPTION 'Falta la restriccion de exclusion appointments_no_overlap tras restaurar';
  END IF;
END `$`$;
"@
$verifySql | docker compose -f $ComposeFile exec -T db psql -U $PostgresUser -d $TargetDb -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw "Error en la verificacion post-restore" }

Write-Host "[restore] completado correctamente en '$TargetDb'."
