# Checklist de seguridad — barbería

> Documento permanente de seguridad. Las decisiones S1–S4 fueron aprobadas por
> el humano el 2026-12-13 para **INC-15** (aún `Pendiente`). Los estados
> «Verificado» son evidencia del código actual; «Pendiente» son acciones a
> ejecutar al construir INC-15. Handoff de revisión: `docs/REVIEW_CURRENT.md`.

## 1. Checklist aprobado (incidencias check)

### Autenticación y autorización

- [x] **Rol fijado en servidor**: el registro siempre crea `CLIENT`; un `role`
      en el payload se descarta (`server/auth/routes.ts`, tests `S`).
- [x] **Ownership además del rol**: todas las lecturas/escrituras de citas
      filtran por propietario; el `ADMIN` es la excepción explícita (INC-09/10/11).
- [x] **`User.status` como fuente de verdad**: login y `getCurrentUser`
      rechazan `INACTIVE` (AGENTS §4); al desactivar desde el panel admin se
      revocan las sesiones (INC-14/D1).
- [x] **Sin `ban` para baja de cuenta**: `banned`/`ban*` de Better Auth quedan
      solo como bloqueo de seguridad de auth (D1).
- [x] **Auto-desactivación impedida**: el admin no puede desactivarse a sí
      mismo (403 `FORBIDDEN`, INC-14).
- [x] **CSRF**: `originGuard` rechaza `Origin` cruzado en métodos unsafe; el
      cliente sin `Origin` (API) sigue permitido por diseño (INC-04).
- [x] **Cookies**: `HttpOnly`, `SameSite=Lax`, `Secure` cuando la URL base es
      HTTPS; `trust proxy = 1` solo en producción (INC-04, plan de INC-16).
- [x] **`/api/auth/*` con `User.status`**: guarda `rejectInactiveSession()`
      antes del handler de Better Auth; rechaza 401 si la sesión pertenece a un
      usuario `INACTIVE` aunque el estado cambiara en BD sin revocar (F-1).
- [x] **Plugin admin de Better Auth bloqueado**: `/api/auth/admin/*` responde
      403; la gestión de cuentas y estados pasa solo por `/api/admin/users`
      (F-2).

### Validación, errores y secretos

- [x] **Zod en el borde**: bodies, query y params validados; schemas `.strict()`
      en mutaciones (mass-assignment cubierto por tests `S`).
- [x] **Formato de error uniforme**: `{error:{code,message,details?}}`; stack
      solo fuera de producción; 409 para conflictos de agenda.
- [x] **Sin secretos versionados**: secretos solo en `.env` (no versionado);
      `.env.example` con placeholders.
- [x] **Sin PII en logs**: el logger registra `requestId`, método, ruta y
      estado, nunca body/query/credenciales (INC-04).
- [x] **DTO sin PII innecesaria**: `/api/me` y `/api/admin/users` no exponen
      email sintético ni credenciales; `error.details` se muestra en la UI
      solo para conflictos operativos (INC-14/D6).

### Concurrencia

- [x] **BD como verdad del no-solapamiento**: `appointments_no_overlap`
      (`btree_gist`), parcial sobre `status <> 'CANCELLED'` (ADR-0002).
- [x] **Bloqueo-vs-cita serializado**: `pg_advisory_xact_lock` con orden
      canónico `barber:` → `date:` (ADR-0005), cubierto por tests de carrera.

## 2. Decisiones para INC-15 (S1–S4)

### S1 — Rate limits

- Reutilizar `InMemoryRateLimiter`, configurable por entorno, con enfoque
  **en memoria por instancia** (sin Redis; una sola instancia en el VPS).
- Añadir un bucket de **escrituras por usuario autenticado** (`res.locals.user.id`)
  para los métodos unsafe de endpoints propios: citas, bloqueos, servicios,
  calendario y staff. Clave de IP solo para rutas públicas / anónimas.
- Añadir limitación a rutas públicas que aún no la tienen, en particular
  `GET /api/services` (reutilizando el bucket `read` de `/api/barbers` y
  `/api/availability`). Respuesta 429 con `Retry-After` y formato uniforme.
- `/api/auth/*` mantiene el rate limit nativo de Better Auth (100/min;
  sign-in 10, sign-up 5).

### S2 — Dependencias (`npm audit`)

- **Riesgo aceptado para post-MVP**: 4 vulnerabilidades altas en dependencias
  del **CLI de Prisma** (árbol de desarrollo/build, no incluido en runtime).
- **No** forzar migración mayor a Prisma 7 durante el cierre del MVP (cambio
  incompatible). Revisar en post-MVP/INC-16 con una prueba de regresión de
  migraciones antes de actualizar.

### S3 — Cabeceras y entorno de producción

- Middleware de cabeceras básicas:
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Content-Security-Policy` compatible con la SPA (solo recursos `self`,
  sin scripts ni estilos externos; `frame-ancestors 'none'`),
  y `Strict-Transport-Security` **solo** cuando la conexión es HTTPS.
- Validación de configuración en producción: `BETTER_AUTH_URL` debe usar
  `https://` y `TRUSTED_ORIGINS` no debe contener `localhost`/`127.0.0.1`.
- **INC-16** (documentar allí): compose de producción sin publicar el puerto
  de la API (solo Caddy 80/443), TLS gestionado por Caddy, PostgreSQL sin
  exponer, secretos por env, backups nocturnos con restore probado.

### S4 — Checklist y Better Auth

- Este archivo es el checklist permanente; el estado final se verifica en INC-15.
- Auditoría de `/api/auth/*` frente a `User.status` (resultado abajo).
- Pruebas `S` de authz/IDOR/CSRF/rate-limit y verificaciones completas:
  `typecheck`, `lint`, `format:check`, `npm test`, `npm run test:int`.

## 3. Auditoría de `/api/auth/*` (evidencia del 2026-12-13)

El handler de Better Auth se monta en `app.ts` como
`app.all("/api/auth/*splat", toNodeHandler(auth))`, **antes** de
`originGuard`/`express.json`. Gestiona sus propias sesiones, cookies, origin y
rate limit; **no** invoca `getCurrentUser` (que es donde se valida
`User.status`).

Endpoints relevantes expuestos por los plugins activos (`username`, `admin`):
`sign-in/username`, `sign-up/email`, `sign-out`, `get-session`, `list-sessions`,
`revoke-session(s)`, `update-user`, `change-password`, `is-username-available`,
y `admin/*` (`list-users`, `get-user`, `update-user`, `create-user`,
`remove-user`, `set-role`, `set-user-password`, `revoke-user-session(s)`,
`ban-user`, `unban-user`, `impersonate-user`, `stop-impersonating`,
`has-permission`, `list-user-sessions`).

| ID | Hallazgo | Evidencia | Acción en INC-15 |
|---|---|---|---|
| F-1 | `User.status` no se valida en `/api/auth/*`. La baja desde el panel revoca sesiones y mitiga el flujo normal, pero si el estado cambia en BD sin revocar (escritura directa, fallo silencioso de `revokeUserSessions` o seed) la sesión sigue activa. | Con `barbero1` `INACTIVE` en BD **sin** revocar: `/api/me` → 401, `GET /api/auth/get-session` → 200 con sesión y usuario. Con la baja por API (sí revoca): `get-session` → `null`. | **Corregido en INC-15:** `rejectInactiveSession()` antes del handler de Better Auth valida `User.status` con la misma regla que `getCurrentUser` (sin usar `ban`, D1). Cubierto por test `S`. |
| F-2 | Endpoints del plugin admin más allá del MVP (`impersonate-user`, `ban-user`/`unban-user`, `set-role`, `remove-user`). El gate de rol funciona, pero no hay gate de `User.status`. | `GET /api/auth/admin/list-users` → 200 con sesión `ADMIN`, 403 con sesión `BARBER`. | **Corregido en INC-15:** `blockAuthAdminEndpoints()` responde 403 a todo `/api/auth/admin/*`, autenticado o no. Toda gestión pasa por `/api/admin/users` (listado/status) y `/api/admin/users/:id/reset-password`; las llamadas internas `auth.api.revokeUserSessions` siguen funcionando. Cubierto por test `S`. |
| F-3 | `/api/auth/get-session` devuelve `email` sintético y `phone` del usuario. ADR-0003 exige que el email sintético no se exponga. | Respuesta de `get-session` para `barbero1` incluye `email: "barbero1@barberia.local"` y `phone`. | **Riesgo aceptado documentadamente (2026-12-13, aprobado por el humano):** no se modifica el payload nativo de Better Auth para no alterar su contrato. La SPA nunca consume este endpoint: usa `/api/me`, cuyo DTO no expone email ni teléfono. Revisar si se cambia la librería o se expone la API públicamente. |

### Verificado en la auditoría (sin hallazgos)

- `/api/me` y login rechazan usuarios `INACTIVE` (401) — INC-03/INC-14.
- Desactivar vía API revoca sesiones: `get-session` devuelve `null` — INC-14/D1.
- RBAC del plugin admin: `ADMIN` 200 / `BARBER` 403 en `admin/list-users`.
- IDOR, mass-assignment y CSRF cubiertos por tests `S` de INC-09..INC-14.
- Sin secretos ni PII en logs; `trust proxy` condicionado a producción.

## 4. Seguimiento

- INC-15 implementó S1 (`RATE_LIMIT_WRITE_*`, guard por usuario autenticado con
  fallback a IP, `GET /api/services` con el bucket `read`), S3 (cabeceras y
  validación de entorno; HSTS solo con `BETTER_AUTH_URL` HTTPS) y las
  correcciones de F-1/F-2; F-3 queda aceptado documentadamente. S4 se completa
  con las pruebas `S` y las verificaciones del incremento.
- El compose de desarrollo usa `NODE_ENV=development` por defecto para no
  contradecir la validación estricta de producción; el despliegue real debe
  fijar `NODE_ENV=production`, `BETTER_AUTH_URL=https://…` y orígenes públicos.
- INC-16 documenta el hardening de red/compose y la revisión de dependencias S2.
- Si al implementar cambia una decisión de arquitectura, crear/actualizar un ADR.
