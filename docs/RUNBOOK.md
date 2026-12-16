# Runbook de operación — BarberApp

Guía operativa para probar el MVP en local, desplegar en un VPS con Docker
Compose + Caddy (TLS automático), ejecutar backups nocturnos y restaurar la base
de datos sin perder la garantía de no-solapamiento (`btree_gist`).

## 1. Probar el MVP completo en local (Docker)

```powershell
Copy-Item .env.example .env
# Edita .env y define BETTER_AUTH_SECRET (>= 32 caracteres) y POSTGRES_PASSWORD
docker compose up --build -d
```

El stack local levanta:
1. `db` (PostgreSQL 16 con volumen persistente `db-data`).
2. `migrate` (etapa `migrator` del `Dockerfile`: ejecuta `prisma migrate deploy` y termina).
3. `api` (etapa `runtime` sin `devDependencies`, usuario no-root `node`, con `HEALTHCHECK` contra `/health` y `SERVE_CLIENT=true`).
4. `caddy` en **`http://localhost:8080`** sirviendo la SPA y `/api/*`.

Para cargar cuentas y servicios de prueba **solo en desarrollo** (admin, 3 barberos, 1 cliente, 2 servicios):

```powershell
npm run db:seed
```

> `prisma/seed.ts` rechaza ejecutarse si `NODE_ENV=production`. Nunca uses sus contraseñas en un entorno público.

## 2. Despliegue inicial en VPS (producción)

Requisitos en el servidor Linux: Docker Engine + Docker Compose plugin, puertos
`80` y `443` abiertos en el firewall (y `22` para SSH) y un registro DNS `A`/`AAAA`
apuntando `APP_DOMAIN` a la IP del VPS.

1. Clonar el repositorio y preparar variables de entorno:

```bash
git clone <URL_DEL_REPO> barberia
cd barberia
cp .env.prod.example .env
chmod 600 .env
```

2. Editar `.env` con valores reales:
   - `APP_DOMAIN=reservas.tu-dominio.com`
   - `BETTER_AUTH_URL=https://reservas.tu-dominio.com`
   - `TRUSTED_ORIGINS=https://reservas.tu-dominio.com`
   - `BETTER_AUTH_SECRET` generado con `openssl rand -hex 32`
   - `POSTGRES_PASSWORD` generado con `openssl rand -hex 32` (hexadecimal URL-safe: evita `/`, `@`, `:`, `?`, `#` que romperían la interpolación en `DATABASE_URL`)
   - En producción la aplicación valida estrictamente que `BETTER_AUTH_URL` y `TRUSTED_ORIGINS` usen `https://` y no apunten a hosts locales.

3. Levantar el stack de producción (solo Caddy expone `80/443`; `db` y `api` quedan internos):

```bash
docker compose -f docker-compose.prod.yml up --build -d
```

4. Crear el administrador inicial (una sola vez, sin contraseñas por defecto ni exposición en el historial de shell):

```bash
read -rsp "ADMIN_PASSWORD (min 12 caracteres): " ADMIN_PASSWORD && echo
export ADMIN_PASSWORD
docker compose -f docker-compose.prod.yml run --rm \
  -e ADMIN_USERNAME=admin \
  -e ADMIN_PASSWORD \
  -e ADMIN_NAME="Administrador" \
  -e ADMIN_PHONE="+593900000001" \
  api npm run db:bootstrap-admin
unset ADMIN_PASSWORD
```

- Si ya existe cualquier usuario `ADMIN`, el script termina sin modificar ni reactivar cuentas existentes.
- No dejes `ADMIN_PASSWORD` guardado en `.env` tras el primer arranque.

5. Verificación smoke tras el despliegue:
   - `curl -fsS https://$APP_DOMAIN/health` → `200 {"status":"ok",...}`
   - `curl -sI https://$APP_DOMAIN/` → confirmar cabeceras `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy` y ausencia de `X-Powered-By`.
   - Iniciar sesión en `https://$APP_DOMAIN` con la cuenta `ADMIN`, crear los barberos y servicios reales.

## 3. Actualizaciones y rollback

```bash
# 1. Respaldo previo obligatorio
./scripts/backup.sh

# 2. Actualizar código y reconstruir (migrate corre antes que api)
git pull --ff-only
docker compose -f docker-compose.prod.yml up --build -d

# 3. Verificar estado y logs (sin PII)
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=100 api
```

## 4. Backups nocturnos y retención

- Script Linux: [`scripts/backup.sh`](../scripts/backup.sh) (Windows local: [`scripts/backup.ps1`](../scripts/backup.ps1)).
- Formato: `pg_dump -Fc --no-owner --no-privileges` (comprimido, compatible con `btree_gist`) + archivo `.sha256`.
- Retención local por defecto: `14` días (`BACKUP_RETENTION_DAYS`).
- Subida externa opcional: configurar `rclone` (p. ej. Backblaze B2 o Cloudflare R2) y exportar `RCLONE_REMOTE=b2:barberia-backups`.

Ejemplo de cron en el VPS (03:00 `America/Guayaquil`, que equivale a `08:00 UTC`):

```cron
0 8 * * * cd /opt/barberia && COMPOSE_FILE=docker-compose.prod.yml BACKUP_DIR=/var/backups/barberia ./scripts/backup.sh >> /var/log/barberia-backup.log 2>&1
```

## 5. Restauración y drill periódico

**En producción (detener `api` antes para evitar escrituras durante el restore):**

```bash
docker compose -f docker-compose.prod.yml stop api
./scripts/restore.sh /var/backups/barberia/barberia_YYYYMMDD_HHMMSS.dump --yes
docker compose -f docker-compose.prod.yml start api
```

**Drill sin afectar la base activa (recomendado una vez al mes):**

```bash
# Linux
./scripts/restore.sh ./backups/barberia_YYYYMMDD_HHMMSS.dump --target-db barberia_drill --yes
# Windows PowerShell
.\scripts\restore.ps1 -BackupFile .\backups\barberia_YYYYMMDD_HHMMSS.dump -TargetDb barberia_drill -Force
```

El script verifica el checksum SHA-256, restaura en una única transacción (`--single-transaction --exit-on-error`), cuenta las filas de las tablas de dominio y confirma `has_overlap_constraint = t` (`appointments_no_overlap`).

## 6. Mantenimiento mínimo

- **TLS:** Caddy renueva certificados Let's Encrypt automáticamente usando los volúmenes `caddy-data` y `caddy-config`. Verificar con `docker compose -f docker-compose.prod.yml logs caddy`.
- **Monitoreo:** configurar un monitor externo (ej. UptimeRobot / Healthchecks.io) apuntando a `GET https://$APP_DOMAIN/health` (responde `503` si PostgreSQL no responde).
- **Rotación de `BETTER_AUTH_SECRET`:** actualizar `.env` y reiniciar `api`; todas las sesiones activas se invalidan y los usuarios vuelven a iniciar sesión.
- **Dependencias (`S2`):** `npm audit` reporta 4 vulnerabilidades altas en el CLI de Prisma (instalado como *peer dependency* de `@prisma/client`, usado solo en build y en la etapa `migrator`, nunca invocado por el proceso `api` en runtime). Planificar la migración a Prisma 7 con prueba de regresión de migraciones en post-MVP.
