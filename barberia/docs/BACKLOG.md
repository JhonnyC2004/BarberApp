# Backlog incremental — MVP primero

Plan de implementación por **incrementos pequeños e independientes**. Cada
incremento debe poder implementarse, probarse y revisarse por separado.

> Reglas de trabajo y Definición de Terminado: ver [`AGENTS.md`](../AGENTS.md).
> Decisiones de arquitectura: ver [`adr/`](adr/).

## Leyenda de estado

- `Pendiente` — no iniciado.
- `En curso` — en desarrollo.
- `Hecho` — cumple la Definición de Terminado.
- `Bloqueado` — espera una decisión o dependencia.

## Niveles de prueba (Vitest + Playwright)

- `U` unitaria (dominio puro, sin BD).
- `I` integración con PostgreSQL real.
- `C` contrato HTTP.
- `S` seguridad (authz por rol y propietario, mass-assignment, CSRF, rate limit).
- `E2E` Playwright (flujos críticos).

## Hitos y cortes de valor

| Hito | Incrementos | Significado |
|------|-------------|-------------|
| M0 | 01–02 | Fundación: repo, entorno, modelo de datos con garantía de no-solape. |
| M1 | 03–04 | Identidad y reglas transversales de la API. |
| M2 | 05–06 | Datos de negocio: servicios y calendario. |
| M3 | 07–08 | Disponibilidad (dominio + endpoint). |
| M4 | 09–11 | Reservas y consultas → **MVP demostrable (API)**. |
| M5 | 12 | UI cliente → **usable por el cliente**. |
| M6 | 13–14 | UIs de barbero y admin → **MVP completo funcional**. |
| M7 | 15–16 | Seguridad y despliegue → **en producción**. |
| Post-MVP | 17 | Métricas básicas. |

## Resumen de incrementos

| ID | Incremento | Hito | Tamaño | Depende de | Estado |
|----|-----------|------|:--:|-----------|:--:|
| INC-01 | Bootstrap, Docker y CI | M0 | M | — | Hecho |
| INC-02 | Esquema Prisma + migraciones + exclusión | M0 | M | 01 | Hecho |
| INC-03 | Autenticación sin email + roles | M1 | M | 02 | Hecho |
| INC-04 | Middleware transversal | M1 | S | 03 | Hecho |
| INC-05 | Catálogo de servicios | M2 | S | 02,03,04 | Pendiente |
| INC-06 | Calendario de negocio y feriados | M2 | S | 05 | Pendiente |
| INC-07 | Motor de disponibilidad (puro) | M3 | M | 06 | Pendiente |
| INC-08 | Endpoint de disponibilidad | M3 | S | 07 | Pendiente |
| INC-09 | Reserva de cita (concurrencia + idempotencia) | M4 | L | 02,08 | Pendiente |
| INC-10 | Cancelación y transiciones de estado | M4 | M | 09 | Pendiente |
| INC-11 | Consultas: mis citas / agenda / listados | M4 | S | 09,10 | Pendiente |
| INC-12 | UI cliente | M5 | L | 08,09,10,11 | Pendiente |
| INC-13 | UI barbero | M6 | M | 10,11 | Pendiente |
| INC-14 | UI admin | M6 | L | 05,06,10,11 | Pendiente |
| INC-15 | Endurecimiento de seguridad | M7 | M | todos | Pendiente |
| INC-16 | Despliegue, backups y documentación | M7 | M | 15 | Pendiente |
| INC-17 | (Post-MVP) Métricas básicas | — | S | 14 | Pendiente |

**Grafo de dependencias:**
`01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09 → 10 → 11 → 12 → 13/14 → 15 → 16`,
con `17` después de `14`. `12` y `13` pueden paralelizarse; `14` reutiliza `05/06`.

---

## Detalle de incrementos

### INC-01 — Bootstrap, Docker y CI
- **Estado:** Hecho · **Hito:** M0 · **Tamaño:** M
- **Objetivo:** base reproducible del repo, entorno local y pipeline de CI.
- **Depende de:** —
- **Alcance:** un solo paquete con `server/`, `client/`, `shared/`; TypeScript
  estricto; Vitest; lint/format; `docker-compose` (api, db, caddy) para dev;
  endpoint `/health`; CI (install → typecheck → lint → test → build);
  `.env.example` sin secretos; config de TZ/horario/buffer/ventana.
- **Criterios de aceptación:**
  - `docker compose up` levanta PostgreSQL y `/health` responde 200.
  - Scripts `dev/build/lint/typecheck/test` funcionan y CI queda verde.
  - No hay secretos versionados.
- **Pruebas:** `C` smoke de `/health`; verificación de ejecución del pipeline.
- **Cierre (2026-12-09):** `typecheck`, `lint`, 6 tests y `build` en verde;
  `docker compose up` levanta db (healthy) y `/health` responde 200 en `:3000`
  y `:8080`. CI definido en `.github/workflows/barberia-ci.yml` (raíz del repo,
  `working-directory: barberia`).

### INC-02 — Esquema Prisma, migraciones y restricción de exclusión
- **Estado:** Hecho · **Hito:** M0 · **Tamaño:** M
- **Objetivo:** modelo de datos base con no-solapamiento garantizado por la BD.
- **Depende de:** INC-01.
- **Alcance:** modelos `User, Service, Appointment, CalendarException`; enums de
  rol y estado (`CONFIRMED/CANCELLED/COMPLETED/NO_SHOW`); `starts_at`, `ends_at`,
  `blocked_until`; snapshots `duration_min` y `price_cents` en `Appointment`;
  migración SQL cruda con `btree_gist` + restricción de exclusión parcial; seed
  mínimo idempotente. (Ver ADR-0002.)
- **Criterios de aceptación:**
  - `migrate deploy` crea el esquema desde cero.
  - Insertar dos citas solapadas del mismo barbero **falla**; con buffer también.
  - Citas `CANCELLED` no bloquean.
  - Seed re-ejecutable sin duplicar.
- **Pruebas:** `I` migración desde BD vacía; `I` rechazo de solape (con y sin
  buffer); `I` reaplicación estable de migraciones.
- **Cierre (2026-12-09):** Prisma 6.19.3; migración `20261210023117_init` con
  `btree_gist`, restricción de exclusión parcial y CHECKs de negocio; seed
  idempotente (admin, 3 barberos, 1 cliente, 2 servicios); 5 tests de
  integración en verde desde BD vacía (cita contigua, solape exacto, solape por
  buffer, cancelada no bloquea, otro barbero permitido). `typecheck`, `lint`, 6
  unitarios, `build`, imagen Docker y stack completo (`/health` 200 en `:3000` y
  `:8080`) verificados.

### INC-03 — Autenticación sin email + roles
- **Estado:** Hecho · **Hito:** M1 · **Tamaño:** M
- **Objetivo:** registro/login por usuario/teléfono + contraseña, sesiones y roles.
- **Depende de:** INC-02.
- **Alcance:** integrar **Better Auth** (Prisma); identificador usuario/teléfono;
  `role = CLIENT` fijado en servidor al registrar; seed de `ADMIN`; logout,
  expiración/rotación de sesión; **reset asistido por admin** como endpoint;
  helpers `requireRole` y `getCurrentUser`. **Checkpoint:** validar flujo sin
  email; si no es viable, activar fallback (`crypto.scrypt` + sesiones en BD) y
  registrar ADR.
- **Criterios de aceptación:**
  - Registro/login/logout funcionan; sesión inválida → 401.
  - No se puede escalar rol desde el payload.
  - El endpoint de reset del admin permite recuperar acceso.
- **Pruebas:** `U/I` alta y login; `S` mass-assignment, errores genéricos,
  sesión expirada/revocada; `C` 401 sin sesión y 403 por rol.
- **Cierre (2026-12-09):** Better Auth 1.7.30 con adaptador Prisma; server
  migrado a ESM (`"type": "module"`, NodeNext) porque la librería es ESM-only.
  Login por usuario o teléfono; email sintético interno
  `${username}@barberia.local` (nunca expuesto ni usado para comunicaciones);
  `role = CLIENT` fijado en servidor (payload con rol se ignora); sesión 7 días
  con rotación a 1 día; logout vía `/api/auth/sign-out`; reset asistido por admin
  (`POST /api/admin/users/:id/reset-password`) con `setUserPassword` +
  revocación de sesiones; helpers `getCurrentUser`/`requireRole`. Migración
  `20261210030200_auth` con backfill seguro de email; seed idempotente con
  cuentas de credenciales (`admin1234`, `barbero1234`, `cliente1234` en dev).
  Verificado: migraciones `init` + `auth` desde BD vacía, seed idempotente,
  `typecheck`, `lint`, 6 unitarios, 12 integración (7 auth + 5 citas), `build`,
  imagen Docker y stack real (`/health` 200 en `:3000`/`:8080`, login/logout por
  API). Docker/producción exigen `BETTER_AUTH_SECRET`.

### INC-04 — Middleware transversal
- **Estado:** Hecho · **Hito:** M1 · **Tamaño:** S
- **Objetivo:** comportamiento uniforme y seguro de la API.
- **Depende de:** INC-03.
- **Alcance:** validación con Zod; manejo central de errores (sin stack al
  cliente); chequeo de `Origin`/CSRF y `SameSite`; rate limiting en memoria
  (login; reservas al existir el endpoint); logging estructurado; módulo de
  config (TZ, horario 08–17, buffer 5 min, ventana 4 h).
- **Criterios de aceptación:**
  - Payload inválido → 400 con detalle de campos.
  - Exceso de intentos → 429.
  - Petición cross-origin rechazada; errores con formato estable y sin datos
    sensibles.
- **Pruebas:** `U` validadores; `C` 400/429/CSRF; `S` que el error no filtra
  internals.
- **Cierre (2026-12-09):** `express.json` limitado a 100kb (400 `INVALID_JSON`,
  413 `PAYLOAD_TOO_LARGE`); guard de `Origin` en métodos unsafe (403) sin romper
  clientes API sin `Origin`; Zod por endpoint con detalles `{field,message}`;
  `ApiError` + manejador central con formato `{error:{code,message,details?}}`
  (500 genérico, stack solo fuera de producción); limiter de login en memoria
  5/60s por IP+identificador con `429` + `Retry-After` y reset al autenticar;
  rate limit nativo de Better Auth (100/min; sign-in 10, sign-up 5) y cookies
  `HttpOnly`/`SameSite=Lax`/`Secure` bajo HTTPS; logger JSON con `requestId` y
  `x-request-id` (sin body/query/PII); config de rate limit y `LOG_LEVEL`.
  Verificado: `typecheck`, `lint`, `format`, 16 unitarios, 17 integración,
  `build`; stack Docker real con `/health` 200 en `:3000`/`:8080`, login admin,
  origin cruzado 403, validación 400, JSON inválido 400, 429 con `Retry-After`,
  `/api` 404 y logs estructurados con ruta completa.

### INC-05 — Catálogo de servicios
- **Estado:** Pendiente · **Hito:** M2 · **Tamaño:** S
- **Objetivo:** CRUD de servicios (admin) y listado público.
- **Depende de:** INC-02, INC-03, INC-04.
- **Alcance:** `duration_min` validado 15–30, `price_cents` (USD), `active`; baja
  lógica (no borrar si hay citas); endpoints admin CRUD + listado público de
  activos.
- **Criterios de aceptación:**
  - Admin crea/edita/activa/desactiva; cliente ve solo activos.
  - Duración fuera de rango → 400; no-admin → 403.
- **Pruebas:** `U` validación; `I` CRUD; `S` RBAC; `C` activo/inactivo.

### INC-06 — Calendario de negocio y feriados
- **Estado:** Pendiente · **Hito:** M2 · **Tamaño:** S
- **Objetivo:** horario base + excepciones controladas por el admin.
- **Depende de:** INC-05.
- **Alcance:** horario base en configuración (sin tabla); CRUD de
  `CalendarException` (cerrado / apertura especial); endpoints admin.
- **Criterios de aceptación:**
  - Fecha feriada → cerrada; apertura especial funciona.
  - Horario base aplicado; solo admin modifica.
- **Pruebas:** `U` resolución de calendario por fecha; `I` CRUD/alternancia;
  `S` RBAC.

### INC-07 — Motor de disponibilidad (dominio puro)
- **Estado:** Pendiente · **Hito:** M3 · **Tamaño:** M
- **Objetivo:** cálculo de slots correcto y testeable sin BD.
- **Depende de:** INC-06.
- **Alcance:** función pura `(fecha, barbero, servicio, buffer, citas,
  excepciones) → slots`; reutiliza **la lógica** de `practica-sdd` (no la firma):
  rangos bloqueados `[inicio, fin+buffer)`, intervalos semiabiertos; respeta
  horario, feriados y duración 15/30; el buffer debe caber antes del cierre.
- **Criterios de aceptación:**
  - Sin solapes; días cerrados sin slots.
  - Último slot válido solo si cabe con buffer; citas contiguas en el límite
    permitidas; correcto en UTC/zona del negocio.
- **Pruebas:** `U` exhaustivas: límites, buffer, día completo, feriado, contiguos,
  bordes de cierre (sin BD).

### INC-08 — Endpoint de disponibilidad
- **Estado:** Pendiente · **Hito:** M3 · **Tamaño:** S
- **Objetivo:** exponer el motor vía HTTP con datos reales.
- **Depende de:** INC-05, INC-06, INC-07.
- **Alcance:** `GET /availability?barber=&date=&service=`; carga
  citas/excepciones/servicio y delega en el motor.
- **Criterios de aceptación:**
  - Slots coherentes con el motor; parámetros inválidos → 400.
  - Día cerrado → lista vacía; respuesta estable para la UI.
- **Pruebas:** `C` contrato del endpoint; `I` con datos reales (vacío, ocupado,
  feriado).

### INC-09 — Reserva de cita (núcleo)
- **Estado:** Pendiente · **Hito:** M4 · **Tamaño:** L
- **Objetivo:** crear citas sin doble reserva ni duplicados.
- **Depende de:** INC-02, INC-08.
- **Alcance:** `POST /appointments` autenticado como `CLIENT`; transacción;
  pre-chequeo para UX; `blocked_until` + snapshots; capturar violación de
  exclusión (`23P01`) → **409**; `Idempotency-Key`; validar barbero activo y slot
  válido.
- **Criterios de aceptación:**
  - Reserva válida persiste; solape → 409.
  - Dos solicitudes paralelas → **una sola** persiste.
  - Reintento idempotente no duplica; sin sesión → 401.
- **Pruebas:** `U` construcción de rango/reglas; `I` creación/conflicto; `I`
  **concurrencia** (paralelo con buffer); `I` idempotencia; `S` authz.

### INC-10 — Cancelación y transiciones de estado
- **Estado:** Pendiente · **Hito:** M4 · **Tamaño:** M
- **Objetivo:** cancelación con política y cambios de estado controlados.
- **Depende de:** INC-09.
- **Alcance:** cliente cancela solo si `ahora ≤ inicio − 4 h` y estado
  `CONFIRMED`; admin cancela con override; barbero marca `COMPLETED`/`NO_SHOW`
  en sus citas; updates condicionales + transacción; cancelada libera el slot.
- **Criterios de aceptación:**
  - Dentro de ventana cancela; fuera de ventana → 403/409.
  - Cancelada no bloquea nueva reserva del mismo slot.
  - Transiciones inválidas rechazadas; cada rol solo sobre lo suyo.
- **Pruebas:** `U` política de ventana/máquina de estados; `I` carrera
  cancelar-vs-reservar; `S` ownership y RBAC.

### INC-11 — Consultas: mis citas / agenda / listados
- **Estado:** Pendiente · **Hito:** M4 · **Tamaño:** S
- **Objetivo:** lecturas por rol con aislamiento de datos.
- **Depende de:** INC-09, INC-10.
- **Alcance:** cliente ve solo sus citas; barbero su agenda por fecha; admin
  todas; filtros por fecha/estado; paginación simple.
- **Criterios de aceptación:**
  - Cada rol ve exclusivamente lo permitido; cita ajena → 404/403.
  - Filtros correctos.
- **Pruebas:** `C` contratos; `I` filtros; `S` **IDOR** (cliente contra cita
  ajena, barbero contra otra agenda).

### INC-12 — UI cliente
- **Estado:** Pendiente · **Hito:** M5 · **Tamaño:** L
- **Objetivo:** flujo completo de reserva para el cliente.
- **Depende de:** INC-08, INC-09, INC-10, INC-11.
- **Alcance:** registro/login; ver servicios; ver disponibilidad; reservar; "mis
  citas"; cancelar; manejo de 409/403 y estados de carga/error; `es-EC`, USD,
  fechas en `America/Guayaquil`.
- **Criterios de aceptación:**
  - Reserva y cancelación end-to-end contra la API real.
  - Conflicto muestra mensaje claro; no se accede a datos ajenos.
- **Pruebas:** `E2E` happy path + conflicto + cancelación; formato de fecha/moneda.

### INC-13 — UI barbero
- **Estado:** Pendiente · **Hito:** M6 · **Tamaño:** M
- **Objetivo:** agenda propia y gestión de estados.
- **Depende de:** INC-10, INC-11.
- **Alcance:** login barbero; agenda del día/semana; marcar `COMPLETED`/`NO_SHOW`.
- **Criterios de aceptación:**
  - Barbero solo ve su agenda; acciones solo sobre sus citas.
  - No puede administrar catálogo/usuarios.
- **Pruebas:** `E2E` agenda + estado; `S` la UI no expone acciones de admin.

### INC-14 — UI admin
- **Estado:** Pendiente · **Hito:** M6 · **Tamaño:** L
- **Objetivo:** operación completa del negocio.
- **Depende de:** INC-05, INC-06, INC-10, INC-11.
- **Alcance:** gestión de staff/barberos; CRUD de servicios; feriados/excepciones;
  agenda global; cancelación con override. (Reset asistido de contraseña queda
  como endpoint del MVP; su UI es post-MVP.)
- **Criterios de aceptación:**
  - Admin completa todas las tareas vía UI; acciones restringidas a `ADMIN`.
  - Conflictos y validaciones visibles.
- **Pruebas:** `E2E` admin (crear servicio, togglear feriado, cancelar override);
  `S` matriz RBAC en UI y API.

### INC-15 — Endurecimiento de seguridad
- **Estado:** Pendiente · **Hito:** M7 · **Tamaño:** M
- **Objetivo:** cerrar brechas antes de exponer público.
- **Depende de:** todos los anteriores.
- **Alcance:** auditoría de IDOR/ownership en todos los endpoints; revisar
  mass-assignment; cabeceras de seguridad; gestión de secretos; ajuste de rate
  limits y topes por cliente; `Secure`/`SameSite`; auditoría de dependencias.
- **Criterios de aceptación:**
  - Checklist de seguridad aprobado; ningún endpoint filtra datos ajenos.
  - Sin secretos versionados; cabeceras presentes.
- **Pruebas:** `S` authz/IDOR/CSRF/rate-limit; revisión manual documentada.

### INC-16 — Despliegue, backups y documentación
- **Estado:** Pendiente · **Hito:** M7 · **Tamaño:** M
- **Objetivo:** operación real barata y recuperable.
- **Depende de:** INC-15.
- **Alcance:** VPS + Docker Compose (api, db, caddy) con TLS; `migrate deploy` en
  arranque; `pg_dump` nocturno a object storage; script de restore probado; seed;
  README + ADRs (0001–0004) + runbook.
- **Criterios de aceptación:**
  - App accesible por HTTPS; backup ejecutado y **restore verificado** en entorno
  limpio; documentación suficiente para operar solo.
- **Pruebas:** `E2E` smoke en producción; drill de restore; verificación de
  renovación TLS.

### INC-17 — (Post-MVP) Métricas básicas
- **Estado:** Pendiente · **Hito:** Post-MVP · **Tamaño:** S
- **Objetivo:** visibilidad mínima para el admin.
- **Depende de:** INC-14.
- **Alcance:** conteos por rango (citas, cancelaciones, no-show, ocupación);
  solo lectura.
- **Criterios de aceptación:** cifras correctas vs datos; solo `ADMIN`.
- **Pruebas:** `I` agregados; `S` RBAC.

---

## Decisiones de proceso registradas

- Pruebas unificadas en **Vitest**.
- Reset de contraseña como **endpoint** en el MVP (UI post-MVP).
- **Un solo paquete** (`server/`, `client/`, `shared/`).
- Métricas básicas **post-MVP** (INC-17).

## Fuera de alcance del MVP (no implementar sin aprobación)

Email/verificación, recordatorios (WhatsApp/SMS/email), pagos/depósitos, citas
recurrentes, walk-ins/lista de espera, múltiples sedes, recursos compartidos
(sillones).
