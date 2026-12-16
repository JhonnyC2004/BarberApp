#!/usr/bin/env bash
# Backup nocturno de PostgreSQL (INC-16 / P2).
# Usa `pg_dump -Fc` dentro del contenedor `db`, verifica integridad, genera
# checksum SHA-256 portable (solo nombre de archivo), aplica retencion local y
# opcionalmente sube con `rclone`.
set -euo pipefail

ENV_FILE="${ENV_FILE:-.env}"

# Lee una variable desde `.env` sin ejecutar el archivo como codigo shell (M-01).
read_env_var() {
  local key="$1"
  [[ -f "$ENV_FILE" ]] || return 0
  local line=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    if [[ "$line" == "${key}="* ]]; then
      local val="${line#*=}"
      if [[ "$val" =~ ^\"(.*)\"$ ]]; then
        val="${BASH_REMATCH[1]}"
      elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
        val="${BASH_REMATCH[1]}"
      fi
      printf '%s' "$val"
      return 0
    fi
  done < "$ENV_FILE"
}

COMPOSE_FILE="${COMPOSE_FILE:-$(read_env_var COMPOSE_FILE)}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-$(read_env_var BACKUP_DIR)}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-$(read_env_var BACKUP_RETENTION_DAYS)}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
RCLONE_REMOTE="${RCLONE_REMOTE:-$(read_env_var RCLONE_REMOTE)}"
POSTGRES_USER="${POSTGRES_USER:-$(read_env_var POSTGRES_USER)}"
POSTGRES_USER="${POSTGRES_USER:-barberia}"
POSTGRES_DB="${POSTGRES_DB:-$(read_env_var POSTGRES_DB)}"
POSTGRES_DB="${POSTGRES_DB:-barberia}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
TARGET="${BACKUP_DIR}/barberia_${STAMP}.dump"
TMP_TARGET="${TARGET}.tmp"

cleanup() {
  rm -f "$TMP_TARGET"
}
trap cleanup EXIT

docker compose -f "$COMPOSE_FILE" exec -T db \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges \
  > "$TMP_TARGET"

if [[ ! -s "$TMP_TARGET" ]]; then
  echo "[backup] ERROR: archivo de respaldo vacio" >&2
  exit 1
fi

mv "$TMP_TARGET" "$TARGET"
(cd "$(dirname "$TARGET")" && sha256sum "$(basename "$TARGET")") > "${TARGET}.sha256"
echo "[backup] creado: $TARGET ($(wc -c < "$TARGET") bytes)"

if [[ -n "$RCLONE_REMOTE" ]]; then
  rclone copy "$TARGET" "$RCLONE_REMOTE"
  rclone copy "${TARGET}.sha256" "$RCLONE_REMOTE"
  echo "[backup] subido a $RCLONE_REMOTE"
fi

if [[ "$BACKUP_RETENTION_DAYS" =~ ^[0-9]+$ ]] && [[ "$BACKUP_RETENTION_DAYS" -gt 0 ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name "barberia_*.dump" -o -name "barberia_*.dump.sha256" \) \
    -mtime "+${BACKUP_RETENTION_DAYS}" -delete
fi
