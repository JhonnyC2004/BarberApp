#!/usr/bin/env bash
# Restauracion de respaldo PostgreSQL con verificacion de checksum y esquema (INC-16 / P2).
# Uso: ./scripts/restore.sh <archivo.dump> [--target-db nombre] --yes
set -euo pipefail

ENV_FILE="${ENV_FILE:-.env}"
BACKUP_FILE=""
TARGET_DB=""
CONFIRMED="false"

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

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-db)
      TARGET_DB="${2:-}"
      shift 2
      ;;
    --yes)
      CONFIRMED="true"
      shift
      ;;
    -*)
      echo "[restore] opcion desconocida: $1" >&2
      exit 1
      ;;
    *)
      BACKUP_FILE="$1"
      shift
      ;;
  esac
done

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Uso: $0 <archivo.dump> [--target-db nombre] --yes" >&2
  exit 1
fi

if [[ "$CONFIRMED" != "true" ]]; then
  echo "[restore] abortado: pasa --yes para confirmar que deseas sobrescribir la base destino." >&2
  exit 1
fi

COMPOSE_FILE="${COMPOSE_FILE:-$(read_env_var COMPOSE_FILE)}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
POSTGRES_USER="${POSTGRES_USER:-$(read_env_var POSTGRES_USER)}"
POSTGRES_USER="${POSTGRES_USER:-barberia}"
DEFAULT_DB="${POSTGRES_DB:-$(read_env_var POSTGRES_DB)}"
TARGET_DB="${TARGET_DB:-${DEFAULT_DB:-barberia}}"

if [[ ! "$TARGET_DB" =~ ^[a-zA-Z0-9_]+$ ]]; then
  echo "[restore] nombre de base invalido: $TARGET_DB" >&2
  exit 1
fi

# Verificacion portable de checksum SHA-256 (independiente del directorio o SO, C-02).
if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  EXPECTED_HASH="$(awk 'NR==1 { print tolower($1) }' "${BACKUP_FILE}.sha256")"
  ACTUAL_HASH="$(sha256sum "$BACKUP_FILE" | awk '{ print tolower($1) }')"
  if [[ -z "$EXPECTED_HASH" || "$EXPECTED_HASH" != "$ACTUAL_HASH" ]]; then
    echo "[restore] ERROR: checksum SHA-256 invalido para ${BACKUP_FILE}" >&2
    exit 1
  fi
  echo "[restore] checksum SHA-256 OK"
fi

echo "[restore] recreando base '${TARGET_DB}'..."
docker compose -f "$COMPOSE_FILE" exec -T db psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TARGET_DB}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "${TARGET_DB}";
CREATE DATABASE "${TARGET_DB}";
SQL

echo "[restore] restaurando desde ${BACKUP_FILE}..."
docker compose -f "$COMPOSE_FILE" exec -T db \
  pg_restore -U "$POSTGRES_USER" -d "$TARGET_DB" --no-owner --no-privileges --exit-on-error --single-transaction \
  < "$BACKUP_FILE"

echo "[restore] verificando tablas y restriccion de exclusion..."
docker compose -f "$COMPOSE_FILE" exec -T db psql -U "$POSTGRES_USER" -d "$TARGET_DB" -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT count(*) FROM users) AS users,
  (SELECT count(*) FROM services) AS services,
  (SELECT count(*) FROM appointments) AS appointments,
  (SELECT count(*) FROM calendar_exceptions) AS exceptions,
  (SELECT count(*) FROM barber_blocks) AS blocks,
  EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlap') AS has_overlap_constraint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlap') THEN
    RAISE EXCEPTION 'Falta la restriccion de exclusion appointments_no_overlap tras restaurar';
  END IF;
END $$;
SQL
echo "[restore] completado correctamente en '${TARGET_DB}'."
