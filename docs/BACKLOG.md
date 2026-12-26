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
| M8 | 18–20 | Rediseño UI/UX clásico de barbería (blanco, negro, azul, rojo) + wizard móvil de 4 pasos y panel admin mejorado. |
| M9 | 21–24 | Chatbot WhatsApp oficial, enlace directo Magic Link (`#t=...`) y recordatorios automáticos (confirmación + 4 h antes). |
| M10 | 25–28 | Admin avanzado: separación Staff/Clientes, gastos del local (incl. nómina/comisiones), dashboard financiero/operativo y analítica de clientes. |
| Post-MVP | 17 | Métricas básicas (ejecutado tras M9, según Q5). |

## Resumen de incrementos

| ID | Incremento | Hito | Tamaño | Depende de | Estado |
|----|-----------|------|:--:|-----------|:--:|
| INC-01 | Bootstrap, Docker y CI | M0 | M | — | Hecho |
| INC-02 | Esquema Prisma + migraciones + exclusión | M0 | M | 01 | Hecho |
| INC-03 | Autenticación sin email + roles | M1 | M | 02 | Hecho |
| INC-04 | Middleware transversal | M1 | S | 03 | Hecho |
| INC-05 | Catálogo de servicios | M2 | S | 02,03,04 | Hecho |
| INC-06 | Calendario de negocio, feriados y bloqueos | M2 | M | 05 | Hecho |
| INC-07 | Motor de disponibilidad (puro) | M3 | M | 06 | Hecho |
| INC-08 | Endpoint de disponibilidad | M3 | S | 07 | Hecho |
| INC-09 | Reserva de cita (concurrencia + idempotencia) | M4 | L | 02,08 | Hecho |
| INC-10 | Cancelación y transiciones de estado | M4 | M | 09 | Hecho |
| INC-11 | Consultas: mis citas / agenda / listados | M4 | S | 09,10 | Hecho |
| INC-12 | UI cliente | M5 | L | 08,09,10,11 | Hecho |
| INC-13 | UI barbero | M6 | M | 10,11 | Hecho |
| INC-14 | UI admin | M6 | L | 05,06,10,11 | Hecho |
| INC-15 | Endurecimiento de seguridad | M7 | M | todos | Hecho |
| INC-16 | Despliegue, backups y documentación | M7 | M | 15 | Hecho |
| INC-17 | (Post-MVP) Métricas básicas | Post-MVP | M | 14 | Hecho |
| INC-18 | Sistema de diseño UI (Tailwind v4 + Lucide + paleta clásica) | M8 | S | 16 | Hecho |
| INC-19 | Rediseño UI cliente (wizard 4 pasos mobile-first) y acceso | M8 | M | 18 | Hecho |
| INC-20 | Rediseño UI barbero y panel admin (USD + modales + nombres reales) | M8 | L | 18 | Hecho |
| INC-21 | Módulo de mensajería, esquema de notificaciones y proveedor WhatsApp | M9 | M | 16 | Pendiente |
| INC-22 | Webhook de WhatsApp y bot de bienvenida con Magic Link | M9 | M | 21 | Pendiente |
| INC-23 | Flujo de entrada desde Magic Link móvil (`#t=...`) y opt-in | M9 | M | 19,22 | Pendiente |
| INC-24 | Confirmación inmediata y worker de recordatorios (4 h antes) | M9 | M | 21,22 | Pendiente |
| INC-25 | Separar `Staff` y `Clientes` en Admin + ficha de cliente | M10 | M | 14,20 | En curso |
| INC-26 | Módulo de gastos del local (`expenses` + nómina/comisiones) | M10 | M | 14,18 | En curso |
| INC-27 | Dashboard financiero y operativo (Ingresos vs. Gastos + SVG animado) | M10 | L | 17,26 | En curso |
| INC-28 | Analítica de clientes (retención, top y en riesgo) + seed demo | M10 | M | 17,25 | En curso |

**Grafo de dependencias:**
MVP: `01 → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09 → 10 → 11 → 12/13/14 → 15 → 16`.
Fase 2 (orden aprobado en **Q5**): **M8** (`18 → 19 → 20`) → **M9** (`21 → 22/24`, con `23` tras `19,22`) → **`17` (Métricas)**.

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
- **Estado:** Hecho · **Hito:** M2 · **Tamaño:** S
- **Objetivo:** CRUD de servicios (admin) y listado público.
- **Depende de:** INC-02, INC-03, INC-04.
- **Alcance:** `duration_min` validado 15–30, `price_cents` (USD), `active`; baja
  lógica (no borrar si hay citas); endpoints admin CRUD + listado público de
  activos.
- **Criterios de aceptación:**
  - Admin crea/edita/activa/desactiva; cliente ve solo activos.
  - Duración fuera de rango → 400; no-admin → 403.
- **Pruebas:** `U` validación; `I` CRUD; `S` RBAC; `C` activo/inactivo.
- **Cierre (2026-12-10):** módulo `server/services/` con `GET /api/services`
  (público, solo activos) y `GET/POST/PATCH/DELETE /api/admin/services`
  (`requireRole("ADMIN")`). Validación Zod (`durationMin` entero 15–30,
  `priceCents` entero ≥0, nombre ≤80, `active` opcional; campos desconocidos
  descartados). `DELETE` aplica baja lógica (`active=false`, la fila se
  conserva) y el admin puede reactivar con `PATCH {active:true}`. DTOs en
  `shared/contracts.ts`; router montado en `server/app.ts`. Verificado:
  `typecheck`, `lint`, `format:check`, **27 unitarios** y **31 de integración**
  contra PostgreSQL real (auth, exclusión, hardening y servicios), incluidos
  límites de duración/precio, trim de nombre, DTO exacto, RBAC
  cliente/barbero/anónimo y baja lógica idempotente. `PATCH`/`DELETE` capturan
  `P2025 → 404` sin `findUnique` previo (hallazgos P2-4/P2-6 de la revisión QA).
- **Decisiones no bloqueantes (INC-05):** `Service.name` **no** es único (se
  permiten duplicados; no hay requisito de unicidad en el backlog) y
  `MAX_PRICE_CENTS` solo se valida en la app (la BD mantiene únicamente
  `CHECK price_cents >= 0`). Revisar si se endurece en una migración futura.

### INC-06 — Calendario de negocio, feriados y bloqueos
- **Estado:** Hecho · **Hito:** M2 · **Tamaño:** M
- **Objetivo:** horario base + excepciones y bloqueos por barbero controlados.
- **Depende de:** INC-05.
- **Alcance:** horario base en configuración (sin tabla); CRUD de
  `CalendarException` (cerrado / apertura especial); endpoints admin; CRUD de
  `BarberBlock` (bloqueo one-off por barbero, `[starts_at, ends_at)` en
  `timestamptz`): el `BARBER` gestiona los suyos y el `ADMIN` cualquiera. Alta
  rechazada si el rango pisa citas `CONFIRMED` (409 con la lista), igual que
  feriados/cierres que dejen citas dentro. La validación contra citas corre en
  la misma transacción que toma `pg_advisory_xact_lock` del barbero (o de la
  fecha, para feriados/cierres), serializando con reservas y reasignaciones.
- **Convención de calendario (resuelto 2026-12-10):** `CalendarException.date`
  es fecha de negocio y `open_time`/`close_time` son hora de pared en
  `America/Guayaquil`; se convierten a `timestamptz` en el borde y nunca se
  comparan como strings en la lógica de negocio.
- **Criterios de aceptación:**
  - Fecha feriada → cerrada; apertura especial funciona.
  - Horario base aplicado; solo admin modifica (salvo el barbero con sus
    propios bloqueos).
  - Bloqueo o feriado que pisa una cita `CONFIRMED` → 409 con la lista; nada
    se borra en silencio.
- **Pruebas:** `U` resolución de calendario por fecha; `I` CRUD/alternancia;
  `I` rechazo de bloqueo con cita dentro; `S` RBAC (barbero solo los suyos).
- **A5 (resuelto 2026-12-10):** feriado/cierre/reducción de horario con citas
  dentro → se rechaza el cambio mostrando cuáles; el `ADMIN` resuelve antes.
- **B4 (resuelto 2026-12-10):** en el MVP el `BARBER` gestiona sus bloqueos y el
  `ADMIN` cualquiera, sin restricción extra por pasado/futuro; el motivo es
  **opcional**; el bloqueo no añade buffer (su rango es exacto) pero la
  validación cita-vs-bloqueo respeta el `blocked_until` de la cita.
- **Cierre (2026-12-10):** modelo `BarberBlock` y migración
  `20261211024921_calendar_blocks` (CHECK `ends_at > starts_at`, CHECK de horas
  coherentes en `calendar_exceptions`); endpoints admin
  `GET/POST/PATCH/DELETE /api/admin/calendar-exceptions` y endpoints
  `GET/POST/PATCH/DELETE /api/blocks` (BARBER solo los suyos, ADMIN cualquiera).
  La resolución de horario base + excepción vive en `server/calendar/`
  (conversión fecha/hora de pared de `America/Guayaquil` → `timestamptz`).
  Las validaciones bloqueo-vs-cita y calendario-vs-cita corren en transacción
  bajo `pg_advisory_xact_lock` (`barber:<id>` / `date:<YYYY-MM-DD>`, ADR-0005);
  conflicto → **409** con la lista de citas en `error.details`. Verificado:
  `typecheck`, `lint`, `format:check`, **43 unitarios** y **43 de integración**
  contra PostgreSQL real, y migraciones aplicadas desde una BD vacía.
- **Parche de integridad y cierre (2026-12-11):**
  - `PATCH /api/blocks/:id` y `PATCH /api/admin/calendar-exceptions/:id` releen
    el registro **dentro** de la transacción tras el advisory lock y recalculan
    los campos desde esa lectura fresca (sin *lost update*).
  - Timestamps de bloqueos: ISO 8601 con **offset explícito** obligatorio
    (`Z` o `±HH:MM`); se rechazan fechas sin zona y solo-fecha.
  - Migración `20261211130000_calendar_blocks_hardening` con CHECK de formato
    `HH:MM` (`^([01][0-9]|2[0-3]):[0-5][0-9]$`) en `open_time`/`close_time`.
  - `PATCH` usa schemas estrictos: campos desconocidos/no editables → **400**.
  - Crear bloqueo para un barbero `INACTIVE` → **409** `BARBER_INACTIVE`.
  - ADR-0005 documenta el orden canónico de locks (barbero y luego fecha) y el
    formato exacto de las claves para INC-09/INC-10.
  - Verificado: `typecheck`, `lint`, `format:check`, **47 unitarios** y
    **52 de integración** (incluye PATCH concurrente en bloqueos/excepciones,
    timestamps/horas, barbero inactivo y conflicto con buffer).
  - **Diferido (fuera de este parche):** paginación/filtros de listados (INC-11),
    índices extra por `starts_at` y caché de `Intl.DateTimeFormat`.

### INC-07 — Motor de disponibilidad (dominio puro)
- **Estado:** Hecho · **Hito:** M3 · **Tamaño:** M
- **Objetivo:** cálculo de slots correcto y testeable sin BD.
- **Depende de:** INC-06.
- **Alcance:** función pura `(fecha, barbero, servicio, horarioBase, buffer,
  citas, excepciones, bloqueos, ventanaReserva, now) → slots`; reutiliza **la
  lógica** de `practica-sdd` (no la firma): rejilla de inicios cada **15 min
  anclada a `openTime`** (o a la apertura de la excepción), rangos bloqueados
  `[inicio, fin+buffer)`, intervalos semiabiertos; respeta horario, feriados y
  duración 15/30; solo las citas con `status <> 'CANCELLED'` ocupan; el buffer
  debe caber antes del cierre (`blocked_until` ≤ cierre del horario base o de la
  excepción). Devuelve `{ startsAt, endsAt, blockedUntil }` por slot. Recibe
  como parámetros la **anticipación mínima** (60 min) y el **horizonte máximo**
  (30 días) desde config (`BOOKING_MIN_LEAD_MINUTES` /
  `BOOKING_HORIZON_DAYS`) y excluye los slots fuera de esa ventana; el instante
  actual (`now`) se inyecta para que el cálculo sea determinista. Recibe además
  los `BarberBlock` del barbero y los resta como rangos ocupados.
- **Criterios de aceptación:**
  - Sin solapes; días cerrados sin slots.
  - Último slot válido solo si cabe con buffer; citas contiguas en el límite
    permitidas; correcto en UTC/zona del negocio.
  - Slot con `blocked_until` posterior al cierre → excluido; slot anterior a
    la anticipación mínima o posterior al horizonte máximo → excluido.
  - Slot dentro de un bloqueo del barbero → excluido.
  - Borde de anticipación **inclusivo**: `startsAt === now + anticipación`
    entra; un minuto/paso antes no.
  - Horizonte por día de negocio: día **+30 incluido**, **+31 excluido**.
  - **A4:** el horizonte se evalúa sobre `startsAt`; `blocked_until` solo se
    compara contra el cierre del horario.
- **Pruebas:** `U` exhaustivas: límites, buffer, día completo, feriado, contiguos,
  bordes de cierre, anticipación, horizonte y bloqueos (sin BD).
- **A4 (resuelto 2026-12-11):** el horizonte máximo se evalúa sobre `startsAt`
  comparando la fecha de negocio del slot con `now + 30 días` (día +30 incluido,
  +31 excluido); `blocked_until` solo se compara contra el cierre del horario.
- **Cierre (2026-12-11):** motor puro en `server/availability/availability.ts`
  con rejilla de 15 min, buffer antes del cierre, anticipación inclusiva,
  horizonte por fecha de negocio, citas/bloqueos como rangos semiabiertos y
  guardas de entrada (`date` real, `durationMin > 0`, `bufferMinutes >= 0`);
  `businessDateInTimeZone` en `server/calendar/`; ventana de reserva en config
  (`BOOKING_MIN_LEAD_MINUTES=60`, `BOOKING_HORIZON_DAYS=30`, variables vacías
  usan el default). Revisión cruzada aprobada tras corregir M-01..M-04; M-05 se
  trasladó a INC-08. Verificado: `typecheck`, `lint`, `format:check`, **76/76**
  unitarios y **52/52** de integración contra PostgreSQL real.

### INC-08 — Endpoint de disponibilidad
- **Estado:** Hecho · **Hito:** M3 · **Tamaño:** S
- **Objetivo:** exponer el motor vía HTTP con datos reales y listar los barberos
  reservables.
- **Depende de:** INC-05, INC-06, INC-07.
- **Alcance (aprobado 2026-12-11):**
  - `GET /api/availability?barberId=&serviceId=&date=` público: carga
    excepción de calendario, citas no canceladas y bloqueos **del barbero
    consultado**, el servicio activo y delega en el motor.
  - `GET /api/barbers` público: `{ id, name }` solo de usuarios `BARBER` con
    `User.status = ACTIVE`.
  - Validación de query con Zod (`validateQuery`): `barberId`/`serviceId`
    obligatorios y `date` fecha de negocio real (`YYYY-MM-DD`).
  - **Semántica:** barbero inexistente, no `BARBER` o `INACTIVE` → **404**;
    servicio inexistente o inactivo → **404**; día cerrado o sin slots → **200**
    `{ slots: [] }`; query inválida → **400** `VALIDATION_ERROR`.
  - Rate limit de lectura `rateLimit.read` (`max: 60`, `windowMs: 60_000`, por
    IP), configurable por `RATE_LIMIT_READ_MAX` / `RATE_LIMIT_READ_WINDOW_MS` e
    inyectable con `readRateLimit?` en `CreateAppOptions` (pruebas de 429).
- **Criterios de aceptación:**
  - Slots coherentes con el motor; parámetros inválidos → 400.
  - Día cerrado → lista vacía; respuesta estable para la UI.
  - La disponibilidad de un barbero **no** se ve afectada por citas/bloqueos de
    otro (filtro por `barberId`, anti-IDOR), cubierto por integración.
  - `GET /api/barbers` no expone barberos `INACTIVE` ni otros roles.
- **Pruebas:** `C` contrato del endpoint (400/404/200 vacío); `I` con datos
  reales (vacío, ocupado, feriado, apertura especial) y **anti-IDOR cruzado**
  entre dos barberos; `S` rate limit de lectura (429).
- **A2 (resuelto 2026-12-10):** la disponibilidad excluye barberos `INACTIVE`
  (y los listados de barberos muestran solo activos); INC-09 revalida el
  estado igualmente al reservar.
- **M-05 (resuelto en INC-08):** el motor asume citas/bloqueos ya filtrados por
  el barbero consultado. El endpoint filtra por `barberId` y lo cubre con una
  prueba de integración cruzada, además de la validación Zod de la query.
- **Cierre (2026-12-11):** verificado con `typecheck`, `lint`, `format:check`,
  **85/85** unitarios (12 archivos) y **64/64** de integración (7 archivos)
  contra PostgreSQL real. `M-01` (bucket de lectura compartido por IP) y `M-02`
  (cast de `res.locals.query`) quedan **aceptados como diferidos no
  bloqueantes**. `docs/REVIEW_CURRENT.md` limpio (sin revisión activa).

### INC-09 — Reserva de cita (núcleo)
- **Estado:** Hecho · **Hito:** M4 · **Tamaño:** L
- **Objetivo:** crear citas sin doble reserva ni duplicados, con idempotencia
  opcional.
- **Depende de:** INC-02, INC-08.
- **Alcance (fijado 2026-12-11):**
  - `POST /api/appointments` autenticado como `CLIENT`: **401** sin sesión y
    **403** si el rol es distinto de `CLIENT`.
  - Body `.strict()` `{ barberId, serviceId, startsAt }`; `startsAt` ISO 8601
    **con offset explícito** (`Z` o `±HH:MM`). `clientId` se toma **siempre de
    la sesión** y el body no admite `clientId` (cierra **A8**: no se reserva a
    nombre de otro cliente).
  - Respuesta: **201** `{ appointment }` al crear y **200** `{ appointment }`
    en replay idéntico.
  - Errores: **400** validación (body o `Idempotency-Key`); **401** sin
    sesión; **403** rol distinto de `CLIENT`; **404** barbero inexistente, no
    `BARBER` o `INACTIVE`, o servicio inexistente/inactivo; **409** cuando el
    slot no está disponible (fuera de la rejilla de 15 min, fuera de horario o
    de la ventana de reserva, dentro de un `BarberBlock` o en solape) o por
    violación de exclusión `23P01`. **Nunca 500** por conflicto de agenda.
  - **Idempotencia opcional** con header `Idempotency-Key`: opcional al
    enviar; si viene, se aplica `trim` y debe ser no vacío y **≤ 128
    caracteres** (inválida → **400**). Alcance `(clientId, idempotencyKey)` +
    **hash SHA-256 canónico** sobre `{ barberId, serviceId, startsAt }` con
    `startsAt` normalizado a UTC (`toISOString()`). Solo se persiste junto con
    la cita creada: `400`/`404`/`409` **no consumen la clave**. Replay idéntico
    (`mismo clientId`, misma clave y mismo hash) devuelve la cita existente con
    su **estado actual** (incluso si luego fue `CANCELLED`) con **200**,
    **antes** de revalidar disponibilidad. Mismo `(clientId, key)` con hash
    distinto → **409**. Sin header no hay garantía de idempotencia.
  - **Transacción única:** `lockBarber` (`barber:<id>`) y luego `lockDate`
    (`date:<YYYY-MM-DD>` en `America/Guayaquil`), todas las lecturas con `tx`,
    reutilización del motor `getAvailableSlots` como oráculo del slot,
    congelación de snapshots (`durationMin`, `priceCents`) desde el servicio y
    cálculo de `endsAt`/`blockedUntil` (buffer global). La exclusión de BD sigue
    siendo la verdad cita-vs-cita; bloqueo-vs-cita se valida en la transacción
    (ADR-0002/ADR-0005).
  - Rate limit de escritura: **diferido a INC-15**.
- **Criterios de aceptación:**
  - Reserva válida persiste (201) con snapshots congelados; solape → 409.
  - Dos solicitudes paralelas → **una sola** persiste.
  - Idempotencia: reintento idéntico no duplica y devuelve la cita con su
    estado actual (200; incluso `CANCELLED`); misma clave con payload distinto
    → 409; clave inválida → 400; `400`/`404`/`409` no consumen la clave.
  - `clientId` siempre de la sesión; un `clientId` en el payload se rechaza
    (`.strict()`, sin mass-assignment) y no se reserva a nombre de otro (A8).
  - Sin sesión → 401; rol distinto de `CLIENT` → 403.
  - Barbero/servicio inexistente o inactivo → 404; conflicto de agenda → 409
    (nunca 500).
- **Pruebas:** `U` construcción de rango, hash canónico y validación de la
  clave; `I` creación/conflicto; `I` **concurrencia** (paralelo con buffer);
  `I` idempotencia y replay tras `CANCELLED`; `I` bloqueo-vs-reserva →
  rechazado; `S` authz por rol y ownership/mass-assignment.
- **A8 (resuelto 2026-12-11):** `clientId` siempre de la sesión; el MVP **no**
  registra citas en nombre de otro cliente.
- **Cierre (2026-12-11):** revisión cruzada aprobada (0 `C-*`, 0 `M-*`
  bloqueantes; notas menores no bloqueantes aceptadas). Verificado con
  `typecheck`, `lint`, `format:check`, **93/93** unitarios (13 archivos),
  **81/81** de integración (8 archivos) contra PostgreSQL real y `build` en
  verde. `docs/REVIEW_CURRENT.md` limpio (sin revisión activa).

### INC-10 — Cancelación y transiciones de estado
- **Estado:** Hecho · **Hito:** M4 · **Tamaño:** M
- **Objetivo:** cancelación con política y cambios de estado controlados.
- **Depende de:** INC-09.
- **Alcance:** máquina de estados explícita:
  `CONFIRMED → CANCELLED` (cliente solo si `ahora ≤ inicio − 4 h`; `ADMIN` con
  override sin ventana), `CONFIRMED → COMPLETED` (barbero en sus citas o
  `ADMIN`, exige `ahora ≥ ends_at`), `CONFIRMED → NO_SHOW` (barbero en sus
  citas o `ADMIN`, exige `ahora ≥ starts_at`), `COMPLETED`/`NO_SHOW →
  CONFIRMED` (solo `ADMIN`, corrección de cierre erróneo, sin tabla de
  auditoría en el MVP). `CANCELLED` es **terminal**: no se reactiva, y una
  cita ya cerrada no se cancela directamente (para corregirla, el `ADMIN` la
  revierte primero a `CONFIRMED`). El `CLIENT` no cierra sus citas. El `ADMIN`
  puede reasignar una cita `CONFIRMED` a otro barbero `ACTIVE`: la transacción
  toma el lock del barbero destino y revalida sus `BarberBlock` antes de mover
  (destino ocupado → `23P01` → 409; bloqueo en el rango → 409). Updates
  condicionales + transacción; cancelada
  libera el slot (solo `CANCELLED` libera; `COMPLETED`/`NO_SHOW` no liberan la
  franja).
- **Criterios de aceptación:**
  - Dentro de ventana cancela; fuera de ventana → 409.
  - Cancelada no bloquea nueva reserva del mismo slot; reactivar una
    `CANCELLED` o cancelar una cita cerrada → rechazado.
  - Transiciones inválidas rechazadas; cada rol solo sobre lo suyo: barbero
    sobre cita ajena → 404 (IDOR); cliente marcando cierre → 403.
  - Cierre antes de tiempo → rechazado (`COMPLETED` con `ahora < ends_at`,
    `NO_SHOW` con `ahora < starts_at`); reversión de cierre solo por `ADMIN`,
    rol `CLIENT`/`BARBER` → 403.
  - Reasignación solo `ADMIN`, solo desde `CONFIRMED`, destino activo; choque
    de horario o de bloqueo → 409.
- **B6 (resuelto 2026-12-12):** la reasignación por `ADMIN` aplica **solo** a
  citas `CONFIRMED` **futuras** (`starts_at > now`) hacia un barbero `ACTIVE`.
  **No** se añade la columna `reassigned_from` ni una migración nueva en el MVP:
  el rastro mínimo se apoya en `updatedAt` y en el nuevo `barberId`. Si la
  transacción toma locks de dos barberos, se ordenan **lexicográficamente por
  ID** antes de `lockDate`, manteniendo el orden canónico de ADR-0005
  (`barber:<id>` → `barber:<id>` → `date:<YYYY-MM-DD>`).
- **B7 (resuelto 2026-12-12):** una cita pasada desatendida se cierra
  manualmente como **`NO_SHOW`** (nunca `CANCELLED`). `CANCELLED` sigue siendo
  **terminal** y es el único estado que libera el cupo; `COMPLETED`/`NO_SHOW`
  siguen ocupando `[starts_at, blocked_until)` (ADR-0002).
- **Alcance de implementación (fijado 2026-12-12):**
  - Dominio puro en `server/appointments/status.ts`: máquina de estados
    (`CONFIRMED → CANCELLED | COMPLETED | NO_SHOW`; `COMPLETED`/`NO_SHOW →
    CONFIRMED`; `CANCELLED` terminal), política de ventana de cancelación
    (`ahora ≤ inicio − 4 h`, inclusive, con override de `ADMIN`), regla de cierre
    (`COMPLETED` desde `ends_at`, `NO_SHOW` desde `starts_at`) y regla de
    reasignación (solo `CONFIRMED` futura).
  - Contratos de request en `shared/contracts.ts` y schemas Zod `.strict()` en
    `server/appointments/schemas.ts` (`cancel`, `close`, `reopen`, `reassign`).
  - Queries condicionales con `updateMany` en `server/appointments/queries.ts`:
    el `where` incluye el estado esperado para que un cambio concurrente no se
    sobrescriba (devuelve `null` si no matcheó ninguna fila).
  - Endpoints: `POST /api/appointments/:id/cancel` (`CLIENT` propio dentro de
    ventana / `ADMIN` con override), `POST /api/appointments/:id/close`
    (`BARBER` sobre las suyas / `ADMIN`, body `{ status: "COMPLETED" |
    "NO_SHOW" }`), `POST /api/appointments/:id/reopen` (solo `ADMIN`, revierte
    un cierre), `POST /api/appointments/:id/reassign` (solo `ADMIN`).
  - Todas las transacciones toman `lockBarber`/`lockDate` en orden canónico
    (ADR-0005); reasignación revalida bloqueos y solapes del barbero destino y
    traduce `23P01` a **409**. Errores: **400** validación, **401** sin sesión,
    **403** rol, **404** cita ajena/inexistente (IDOR), **409** transición
    inválida/ventana/cierre anticipado/destino ocupado.
- **Pruebas:** `U` máquina de estados, ventana y reglas de cierre/reasignación;
  `U` schemas estrictos; `C` contratos (400/401/403/404/409 y DTO exacto);
  `I` carrera cancelar-vs-reservar, cita cancelada libera cupo, cierre y
  reversión, reasignación con choque/bloqueo; `S` ownership (cliente/barbero)
  y RBAC.
- **Cierre (2026-12-12):** revisión cruzada aprobada (0 hallazgos `C-*`). El
  humano aceptó **`M-01..M-05` como diferidos/no bloqueantes** para no frenar el
  avance (detalle en el reporte de revisión que se limpia al cerrar):
  `M-01` POST sin body en `cancel`/`reopen` devuelve 400; `M-02` la relectura de
  `cancel` no revalida propiedad del cliente; `M-03` locks derivados de la fila
  leída antes de la transacción; `M-04` id de ruta validado manualmente;
  `M-05` `occupiesSlot` sin uso productivo. Ninguno afecta la corrección de los
  criterios de aceptación. Verificado: **106/106** unitarios y **107/107** de
  integración (PostgreSQL real, incluye 8 pruebas I/C/S añadidas por el
  auditor), `typecheck`, `lint`, `format:check` y `build` en verde; 5 migraciones
  aplicadas sin cambios ni pendientes. ADR-0005: checklist de locks de
  INC-09/INC-10 marcado. `docs/REVIEW_CURRENT.md` limpio.

### INC-11 — Consultas: mis citas / agenda / listados
- **Estado:** Hecho · **Hito:** M4 · **Tamaño:** S
- **Objetivo:** lecturas por rol con aislamiento de datos.
- **Depende de:** INC-09, INC-10.
- **Alcance:** cliente ve solo sus citas; barbero su agenda por fecha; admin
  todas (incluidas las `CONFIRMED` futuras de barberos inactivos, para su
  gestión/cancelación por `ADMIN` sin borrado silencioso); filtros por
  fecha/estado; filtro de "vencidas sin cerrar" (`CONFIRMED` ya finalizadas;
  definición exacta en B8) para `ADMIN`; paginación simple.
- **Criterios de aceptación:**
  - Cada rol ve exclusivamente lo permitido; cita ajena → 404.
  - Filtros correctos; admin ve las futuras del barbero inactivo y puede
    cancelarlas con override.
- **Pruebas:** `C` contratos; `I` filtros; `S` **IDOR** (cliente contra cita
  ajena, barbero contra otra agenda).
- **B8 (resuelto 2026-12-12):** "vencida / pendiente de cierre" se evalúa con
  **`ends_at <= now`**, sin dejar huecos por el buffer (`blocked_until` no se
  usa para este filtro). Se mantiene `NO_SHOW` habilitado desde `starts_at` y
  `COMPLETED` desde `ends_at` (INC-10) y el cierre sigue siendo **manual**: sin
  automatismos ni cron.
- **Alcance de implementación (fijado 2026-12-12):**
  - `GET /api/appointments`: lista según rol con `requireRole("CLIENT",
    "BARBER", "ADMIN")`; filtros opcionales `date` (fecha de negocio
    `YYYY-MM-DD` convertida con `businessDayRange` a rango UTC en
    `America/Guayaquil`), `status`, `pendingClose` (solo `ADMIN`; `CONFIRMED` con
    `ends_at <= now`), `limit` (default **50**, máximo **100**) y `offset`
    (default **0**). Schemas Zod `.strict()` en la query.
  - `GET /api/appointments/:id`: detalle con filtro por propietario; una cita
    ajena devuelve **404** (IDOR en lectura).
  - Queries con propiedad en `server/appointments/queries.ts`: `findForClient`,
    `findForBarber` (la ruta solo la permite a barberos `ACTIVE`, ya que
    `getCurrentUser` rechaza `INACTIVE`) y `findAllForAdmin` (sin filtro de
    estado del barbero: incluye las citas futuras de barberos `INACTIVE`).
    Roles no autorizados → **403**; el filtro `pendingClose` es exclusivo de
    `ADMIN`.
  - DTOs de lectura reutilizan `AppointmentDto` (sin `cancellationReason`) y
    añaden `pagination` con `limit`/`offset`/`total`. Respuestas `{appointments,
    pagination}` y `{appointment}`.
- **Pruebas:** `U` schemas estrictos y constructor del `where` (propiedad,
  fecha, estado, `ends_at <= now`); `I` listados por rol, barbero inactivo visto
  por admin, filtros y paginación; `S` IDOR en lectura (404), 401/403 y DTO sin
  `cancellationReason`.
- **Cierre (2026-12-12):** revisión cruzada aprobada (0 hallazgos `C-*`).
  Corregidos **M-01** (`orderBy` con desempate `id` para paginación
  determinista, con prueba de paginación sobre un empate) y **M-04** (regex
  `^[A-Za-z0-9_-]+$` en el id de ruta y mapeo de `URIError` a 400 en
  `resolveError`; ids como `a%00b`/`%FF` responden 400 `VALIDATION_ERROR`, nunca
  500). El humano aceptó **`M-02` y `M-03` como diferidos/no bloqueantes**
  (duplicidad de la regla de propiedad entre helpers y `toReader` con fallback
  a `ADMIN` por defecto). Verificado: **118/118** unitarios y **127/127** de
  integración (PostgreSQL real, incluye 2 U + 10 I/C/S añadidas por el
  auditor), `typecheck`, `lint`, `format:check` y `build` en verde; 5
  migraciones aplicadas sin cambios ni pendientes. `docs/REVIEW_CURRENT.md`
  limpio. Sin ADR nuevo (las lecturas no cambian ADR-0002 ni ADR-0005).

### INC-12 — UI cliente
- **Estado:** Hecho · **Hito:** M5 · **Tamaño:** L
- **Objetivo:** flujo completo de reserva para el cliente.
- **Depende de:** INC-08, INC-09, INC-10, INC-11.
- **Alcance:** registro/login; ver servicios; ver disponibilidad; reservar; "mis
  citas"; cancelar; manejo de 409/403 y estados de carga/error; `es-EC`, USD,
  fechas en `America/Guayaquil`. SPA **responsive** (móvil y escritorio), sin
  app nativa.
- **Criterios de aceptación:**
  - Reserva y cancelación end-to-end contra la API real.
  - Conflicto muestra mensaje claro; no se accede a datos ajenos.
- **B2 (resuelto 2026-12-12 — excepción a la estrategia de pruebas):** **no** se
  instala `react-router` (navegación por estado/vistas en React) y **no** se
  instala `@playwright/test`: el humano acepta **diferir E2E en navegador real**
  y cubrir la UI cliente con **pruebas unitarias/de componentes y de API**.
  No se añaden dependencias nuevas en este incremento.
- **Lineamientos de implementación (fijados 2026-12-12):**
  - Ampliar el proxy `/api` de `vite.config.mts` hacia `http://localhost:3000`.
  - Añadir `CreateAppointmentRequest` en `shared/contracts.ts`.
  - Bootstrap de sesión con `GET /api/me` al cargar (tras `POST /api/register`
    con `201` la respuesta ya trae cookies de sesión activa; no re-login).
  - Guarda de rol `CLIENT` antes de reservar (si la sesión no es `CLIENT`, no
    mostrar el flujo de reserva).
  - `Idempotency-Key` generada con `crypto.randomUUID()` **por intento** de
    reserva (una clave nueva por envío, no reutilizar tras un error).
  - Enviar **explícitamente** body JSON en cancelación (`{}` o `{ reason }`)
    para no depender del M-01 diferido de INC-10 (POST sin body → 400).
  - Cruce de nombres: `GET /api/barbers` y `GET /api/services` para mostrar
    barbero y servicio en listados/availability.
  - Formateo con `Intl`: locale `es-EC`, zona `America/Guayaquil` y USD desde
    `priceCents / 100`.
- **Pruebas:** `U` de formateo (`Intl`) y del cliente API con `fetch` mockeado;
  `C` de contratos de request (body JSON, `Idempotency-Key`, guarda de rol).
  Sin dependencias nuevas (B2); E2E real diferido.
- **Cierre (2026-12-12):** revisión cruzada aprobada (0 hallazgos `C-*`).
  Corregidos **M-01** (mensajes por `error.code`: `SLOT_UNAVAILABLE`,
  `CANCELLATION_WINDOW_CLOSED`, `INVALID_STATE`, `CLOSE_TOO_EARLY`, etc., con
  texto según la operación), **M-03** (manejo central de 401: `onUnauthorized`
  limpia la sesión en la UI y vuelve al login) y **M-06** (`App.tsx` dividido en
  `components/Notice`, `views/AuthForm`, `views/Booking`, `views/MyAppointments`
  y `errors.ts`; `App` solo orquesta). El humano aceptó **`M-02`, `M-04` y
  `M-05` como diferidos/no bloqueantes** (refresco secundario, una sola página
  de 50 y sin pruebas de interacción por B2). Verificado: **137/137** unitarios
  y **127/127** de integración (PostgreSQL real; incluye 7 pruebas añadidas por
  el auditor), `typecheck`, `lint`, `format:check` y `build` en verde. Sin
  dependencias nuevas ni migración. `docs/REVIEW_CURRENT.md` limpio.

### INC-13 — UI barbero
- **Estado:** Hecho · **Hito:** M6 · **Tamaño:** M
- **Objetivo:** agenda propia y gestión de estados.
- **Depende de:** INC-10, INC-11.
- **Alcance:** login barbero; agenda del día/semana; marcar `COMPLETED`/`NO_SHOW`
  en sus citas; aviso de cita vencida con **botones** de cierre (sin gestos
  swipe); sección "pendientes de cierre"; refresco al recuperar foco o polling
  simple. SPA **responsive** (móvil y escritorio), sin app nativa.
- **Criterios de aceptación:**
  - Barbero solo ve su agenda; acciones solo sobre sus citas.
  - No puede administrar catálogo/usuarios.
- **Pruebas:** `U` de `api`/`format` y del filtro puro de pendientes, smoke de
  componentes y **verificación manual** (sin Playwright, B2). `S` la UI no
  expone acciones de admin.
- **B5 (resuelto 2026-12-12):** alineado con INC-10: `NO_SHOW` se habilita desde
  `starts_at` y `COMPLETED` desde `ends_at`. El **servidor es la verdad**: un
  `409 CLOSE_TOO_EARLY` por desfase de reloj se muestra con su mensaje y se
  refresca la agenda; nunca se reintenta automáticamente con otro estado.
- **Pendientes de cierre en cliente (2026-12-12):** se filtra sobre la agenda
  del barbero con `status === "CONFIRMED" && endsAt <= now` (B8, sin hueco por
  buffer), **sin tocar la API del backend** (no se añade `pendingClose` a la
  ruta del barbero). Riesgo residual aceptado: si el reloj del navegador está
  desfasado, el botón puede aparecer antes/dejarse de mostrar; el servidor
  rechaza con `409` y la UI refresca la agenda ante ese caso.
- **Lineamientos de implementación (fijados 2026-12-12):**
  - Agenda navegable por **día**: `date=YYYY-MM-DD` en `America/Guayaquil`
    (reutiliza `toBusinessDate`/`shiftBusinessDate` del cliente), con botones
    día anterior/siguiente y "hoy".
  - Refresco al recuperar foco: `visibilitychange` y `focus`, además del cambio
    de día y tras cada mutación.
  - Botones de cierre deshabilitados mientras hay una mutación en curso; el
    `409` refresca la agenda en vez de dejar un estado equivocado.
  - `BarberBlock` (UI de bloqueos) queda **fuera de INC-13**.
  - Sin dependencias nuevas (B2): mismas librerías que INC-12; E2E real sigue
    diferido y se documenta la verificación manual.
- **R-1 (resuelto 2026-12-13):** se mantiene el identificador truncado
  `Cliente {clientId.slice(0, 8)}` en la agenda del barbero para el MVP. **No**
  se añade `clientName` a `AppointmentDto` ni se modifica el backend: la UI
  solo muestra una referencia corta del cliente (su ID completo sigue en la BD
  y en el DTO). Decisión de presentación, sin ADR nuevo.
- **Cierre (2026-12-13):** revisión cruzada aprobada (0 hallazgos `C-*`, 0
  bloqueantes). El humano aceptó **`M-01`..`M-08` como diferidos/no bloqueantes**
  para no frenar el avance: CSS propio de la agenda, `now` con tick periódico,
  carrera cambio-de-día durante un cierre, recarga fallida tras cierre exitoso,
  texto del estado vacío con el filtro activo, nombre de servicio desactivado,
  `aria-label` del input de fecha y validación de entrada de `shiftBusinessDate`.
  Verificado al cerrar: `typecheck`, `lint`, `format:check` y `npm test`
  (**160/160**, 22 archivos: 153 + 7 añadidas por el auditor); el auditor
  reportó además `npm run test:int` **127/127** (PostgreSQL real) y `build` OK.
  Sin dependencias nuevas ni migraciones. `docs/REVIEW_CURRENT.md` limpio.
  Sin ADR nuevo (ninguna decisión de arquitectura de runtime cambió).

### INC-14 — UI admin
- **Estado:** Hecho · **Hito:** M6 · **Tamaño:** L
- **Objetivo:** operación completa del negocio.
- **Depende de:** INC-05, INC-06, INC-10, INC-11.
- **Alcance:** gestión de staff/barberos (incluye activar/desactivar vía
  `User.status`, fuente de verdad del estado de cuenta; al desactivar se
  revocan las sesiones del usuario, y login/`getCurrentUser` ya rechazan
  `INACTIVE`; detalle en D1); CRUD de servicios;
  feriados/excepciones; gestión de bloqueos de barbero; agenda global;
  cancelación con override y reversión de cierres; lista de pendientes de
  cierre; reasignación manual de barbero. SPA **responsive** (móvil y
  escritorio), sin app nativa. (Reset asistido de contraseña queda como
  endpoint del MVP; su UI es post-MVP.)
- **Criterios de aceptación:**
  - Admin completa todas las tareas vía UI; acciones restringidas a `ADMIN`.
  - Conflictos y validaciones visibles.
- **Pruebas:** `U` de componentes y del cliente API (incluye D6,
  `error.details`), `C` de los endpoints admin de D1 (Zod, RBAC,
  auto-desactivación y revocación de sesiones) y **verificación manual** contra
  la API real; **sin Playwright** (D2 extiende B2). `S` matriz RBAC en UI y API.
- **B9 (resuelto 2026-12-10):** en el MVP todos los barberos `ACTIVE`
  atienden todos los servicios activos; no existe relación barbero-servicio.
  La reasignación y la disponibilidad pueden asumirlo.
- **D1 (resuelto 2026-12-13) — Staff:** INC-14 incluye un **backend mínimo
  propio** para listar usuarios/staff y cambiar `User.status`
  (`ACTIVE`/`INACTIVE`), bajo `requireRole("ADMIN")` con Zod `.strict()` en el
  borde. Al pasar a `INACTIVE` se **revocan las sesiones** del usuario (login y
  `getCurrentUser` ya rechazan `INACTIVE`). **No** se usa el admin plugin `ban`
  de Better Auth: `User.status` es la fuente de verdad del estado de cuenta en
  el dominio y `banned`/`ban*` quedan solo como bloqueo de seguridad de auth.
  El `ADMIN` **no puede desactivarse a sí mismo**.
- **D2 (resuelto 2026-12-13) — Pruebas:** se extiende **B2** a INC-14: **sin
  Playwright**; cobertura con pruebas unitarias/de componentes y verificación
  manual contra la API real (documentada en `PROGRESS.md`). Sin dependencias
  nuevas.
- **D3 (resuelto 2026-12-13) — Nombres:** se mantienen los identificadores
  truncados (`slice(0, 8)`) como fallback en el MVP, en línea con R-1. **No** se
  modifica `AppointmentDto` ni las queries ya cerradas para exponer nombres de
  cliente/barbero.
- **D4 (resuelto 2026-12-13) — Bloqueos:** los inputs `datetime-local` de la UI
  se convierten como **hora de pared en `America/Guayaquil`** a ISO 8601 con
  offset explícito (o UTC `Z`) antes de enviarlos a `POST/PATCH /api/blocks`
  (INC-06 rechaza fechas sin zona). El listado se lee de `GET /api/blocks` y se
  **filtra en cliente** (sin añadir filtros al backend).
- **D5 (resuelto 2026-12-13) — Acciones admin:** la UI soporta cancelación con
  **override** de ventana, cierre (`COMPLETED`/`NO_SHOW`), reapertura enviando
  **`{}` explícito** (INC-10 M-01: POST sin body → 400) y reasignación solo de
  citas `CONFIRMED` **futuras** (`starts_at > now`) a un barbero `ACTIVE`
  **distinto** del actual (B6). Choque de horario/bloqueo → 409.
- **D6 (resuelto 2026-12-13) — Conflictos 409:** `ApiClientError` preserva
  `error.details` del formato uniforme de errores y la UI **muestra esos
  detalles** cuando el servidor devuelve un conflicto (p. ej. la lista de citas
  que impide un bloqueo/feriado, INC-06), además del mensaje general.
- **Corrección de revisión (2026-12-13):** el hallazgo **`C-01`** (crash al
  limpiar el input "Fecha" en Bloqueos) quedó resuelto: `businessDayUtcRange`
  devuelve `null` y `blocksForBusinessDate` devuelve `[]` ante fecha
  vacía/inválida, y el `onChange` del panel ignora valores vacíos como en
  `BarberAgenda`. Regresión `[C-01]` en verde. El humano aceptó
  **`M-01`..`M-09` como diferidos/no bloqueantes** para mantener acotado el MVP
  (select de barbero al editar un bloqueo, separar mutación de recarga, offset
  fijo UTC-5, fechas imposibles, años < 100, controles de agenda siempre
  visibles, lista de bloqueos sin paginación, estado de formularios al cambiar
  de pestaña y destino de reasignación *stale*).
- **Cierre (2026-12-13):** revisión cruzada cerrada (0 hallazgos `C-*`
  abiertos: `C-01` corregido; `M-01`..`M-09` aceptados como diferidos).
  Verificado al cerrar: `typecheck`, `lint`, `format:check`, `npm test`
  (**183/183**, 24 archivos; incluye `[C-01]`), `npm run test:int`
  (**135/135**, 11 archivos, PostgreSQL real; 5 migraciones aplicadas desde
  cero) y `build` en verde. Sin dependencias nuevas ni migraciones nuevas.
  `docs/REVIEW_CURRENT.md` limpio (plantilla sin revisión activa). Sin ADR
  nuevo: D1 confirma la fuente de verdad ya documentada (`User.status`) y el
  resto son decisiones de UI.

### INC-15 — Endurecimiento de seguridad
- **Estado:** Hecho · **Hito:** M7 · **Tamaño:** M
- **Objetivo:** cerrar brechas antes de exponer público.
- **Depende de:** todos los anteriores.
- **Alcance:** auditoría de IDOR/ownership en todos los endpoints; revisar
  mass-assignment; cabeceras de seguridad; gestión de secretos; ajuste de rate
  limits y topes por cliente; `Secure`/`SameSite`; auditoría de dependencias;
  auditoría de los endpoints expuestos por el admin plugin de Better Auth
  (`/api/auth/*`) para confirmar que cada uno es deseado; auditoría del
  rechazo de login y de sesión para usuarios `INACTIVE` (ya implementado en
  login y `getCurrentUser`); `trust proxy` solo detrás del reverse proxy
  (Caddy).
- **Criterios de aceptación:**
  - Checklist de seguridad aprobado; ningún endpoint filtra datos ajenos.
  - Sin secretos versionados; cabeceras presentes.
- **Pruebas:** `S` authz/IDOR/CSRF/rate-limit; revisión manual documentada.
- **Decisiones asentadas (2026-12-13, antes de abrir el incremento):**
  - **S1 (Rate limits):** reutilizar `InMemoryRateLimiter` configurable por
    entorno, en memoria por instancia; bucket de escrituras por **usuario
    autenticado** en mutaciones propias (citas, bloqueos, servicios,
    calendario, staff) con clave de IP para anónimas; añadir límite a rutas
    públicas sin él (p. ej. `GET /api/services`) reutilizando el bucket `read`.
    429 con `Retry-After`; `/api/auth/*` conserva el rate limit nativo.
  - **S2 (Dependencias):** riesgo **aceptado para post-MVP**: 4 vulnerabilidades
    altas del CLI de Prisma (árbol dev/build, no runtime). Sin migración mayor
    a Prisma 7 durante el cierre del MVP; revisar en INC-16/post-MVP.
  - **S3 (Cabeceras y producción):** añadir `X-Content-Type-Options: nosniff`,
    `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
    `CSP` compatible con la SPA y `HSTS` solo en HTTPS; validar en config que
    en producción `BETTER_AUTH_URL` use `https://` y `TRUSTED_ORIGINS` no
    contenga `localhost`. Hardening de red/compose (API no publicada, solo
    Caddy; DB sin exponer) se documenta en INC-16.
  - **S4 (Checklist y Better Auth):** checklist permanente en
    `docs/SECURITY.md`; auditoría de `/api/auth/*` frente a `User.status` con
    hallazgos F-1/F-2/F-3 registrados allí; ejecutar pruebas `S` y
    verificaciones completas (`typecheck`, `lint`, `format:check`, `npm test`,
    `npm run test:int`).
- **Decisiones de continuidad (2026-12-15, aprobadas por el humano):**
  - **Q1 (superficie de Better Auth, F-4):** lista blanca HTTP de
    `/api/auth/*`: solo `POST sign-out` y `GET get-session`; el resto responde
    403 (incluye `sign-up/email`, `sign-in/*`, `update-user`,
    `change-password`, `is-username-available` y `admin/*`). `sign-out` queda
    exento del rechazo de sesiones `INACTIVE`. ADR-0003 actualizado.
  - **Q2 ("topes por cliente"):** se interpreta como el rate limit de
    escrituras por usuario de S1; **no** se añade un tope de negocio de citas
    futuras por cliente en el MVP.
  - **Q3 (bucket de escrituras):** un único bucket por usuario para todas las
    mutaciones (`RATE_LIMIT_WRITE_*`, default 30/60 s).
  - **Trazabilidad:** la primera parte del código de INC-15 quedó en el commit
    `3b26dcd` (mezclado con otros cambios); la auditoría revisó
    `git show 3b26dcd -- barberia/` más los cambios posteriores.
- **Cierre (2026-12-15):** revisión cruzada **aprobada** (0 hallazgos `C-*`
  abiertos). Corregidos y re-verificados: **`C-01`** (método + ruta en
  `AUTH_HTTP_ALLOWLIST` y exención solo de `POST /api/auth/sign-out`),
  **`M-01`** (`isHttpsUrl` y `!isLocalOrigin` en producción para
  `BETTER_AUTH_URL` y todos los `TRUSTED_ORIGINS`, cubriendo `*.localhost`,
  `127.*`, `0.0.0.0`, `[::1]`), **`M-02`** (`originGuard` montado antes de
  `/api/auth/*splat`), **`M-03`** (cota `maxEntries = 10 000` y *throttling* de
  `prune` en `InMemoryRateLimiter`), **`M-04`** (regex seguro en IDs de
  `GET /api/availability` y redacción ajustada en `docs/SECURITY.md`) y
  **`M-05`** (aclaración de `docker-compose.yml` en `README.md`). El humano
  aprobó diferir el punto residual no bloqueante de **`M-03`** (limitador
  secundario por IP en `POST /api/login` contra *password spraying*; el MVP
  mantiene `5/60 s` por `IP + identificador`). Verificado: `typecheck`, `lint`,
  `format:check`, `npm test` (**197/197**, 25 archivos), `npm run test:int`
  (**153/153**, 12 archivos contra PostgreSQL real; 5 migraciones desde cero) y
  `build` en verde. Sin dependencias nuevas ni migraciones. `ADR-0003`
  actualizado con la lista blanca HTTP de Better Auth. `docs/REVIEW_CURRENT.md`
  limpio.

### INC-16 — Despliegue, backups y documentación
- **Estado:** Hecho · **Hito:** M7 · **Tamaño:** M
- **Objetivo:** operación real barata y recuperable.
- **Depende de:** INC-15.
- **Alcance:** VPS + Docker Compose (api, db, caddy) con TLS; `migrate deploy` en
  arranque; `pg_dump` nocturno a object storage; script de restore probado; seed
  **sin contraseñas por defecto en producción** (secretos por env, nunca los
  valores de dev) y **sin reactivar ni reescribir usuarios existentes** (hoy
  el seed reaplica `status: ACTIVE` y roles; en producción debe limitarse a
  crear el admin inicial si falta); compose de producción **sin publicar el
  puerto de la API** (solo Caddy); README + ADRs (0001–0005) + runbook.
- **Criterios de aceptación:**
  - App accesible por HTTPS; backup ejecutado y **restore verificado** en entorno
  limpio; documentación suficiente para operar solo.
- **Pruebas:** `E2E` smoke en producción; drill de restore; verificación de
  renovación TLS.
- **Decisiones asentadas (2026-12-15, aprobadas por el humano):**
  - **P1 (entorno objetivo inicial):** aún no se contrata VPS/dominio/object
    storage; primero se valida el MVP en local. INC-16 deja la infraestructura
    parametrizada por `.env` (`docker-compose.prod.yml` + `Caddyfile.prod` +
    `.env.prod.example`), scripts de backup/restore con drill verificado en
    PostgreSQL real limpio y runbook completo listo para cuando se elija
    proveedor. La verificación HTTPS/TLS pública queda documentada como paso de
    puesta en marcha en el VPS.
  - **P2 (política de backups):** volcado nocturno `pg_dump` (formato custom
    comprimido `.dump`, sugerido `03:00 America/Guayaquil`) con retención
    configurable (default 14 días) y subida opcional a object storage (ej.
    `rclone`/S3); scripts locales en Bash y PowerShell (`scripts/backup.*`,
    `scripts/restore.*`) probados contra BD limpia.
  - **P3 (migraciones y admin inicial):** el `Dockerfile` multi-etapa incluye
    la etapa `migrator` (con `prisma/schema.prisma`, `prisma/migrations` y CLI
    de `prisma`) ejecutada como servicio *one-shot* `migrate` antes de `api`
    (`service_completed_successfully`), y la etapa `runtime` corre como usuario
    no-root (`USER node`) con `HEALTHCHECK`. `prisma/seed.ts` queda solo para
    desarrollo (rechaza `NODE_ENV=production`). Se añade un script dedicado de
    bootstrap de admin (`server/db/bootstrap-admin.ts`, compilado en `dist/`)
    que lee `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `ADMIN_PHONE` y
    **solo crea el admin inicial si no existe ningún usuario `ADMIN`** (nunca
    sobrescribe ni reactiva cuentas existentes).
  - **P4 (compose dev vs prod y runtime):** `docker-compose.yml` se mantiene
    para desarrollo local; `docker-compose.prod.yml` + `Caddyfile.prod`
    levantan el stack de producción sin publicar los puertos de `api` ni `db`
    (solo Caddy `80/443`, `NODE_ENV=production`, volúmenes `caddy_data`/
    `caddy_config`). Se corrige el orden de `express.static`/fallback SPA
    antes del manejador de errores (`server/app.ts` / `server/index.ts`), se
    añade cierre ordenado (`SIGTERM`/`SIGINT`) y verificación de BD en
    `/health`.
  - **P5 (repositorio independiente):** `barberia/` separado en su propio
    repositorio Git (preservando todo el historial INC-01..INC-15 vía
    `git subtree split`), con `.github/workflows/ci.yml` propio (incluyendo
    `format:check`).
- **Cierre (2026-12-15):** revisión cruzada **aprobada** (`0` hallazgos `C-*`
  abiertos, `0` hallazgos `M-*` abiertos; corregidos y re-verificados
  `C-01..C-03` y `M-01..M-05`). Entregables: repositorio independiente con CI
  (`.github/workflows/ci.yml`), `Dockerfile` multi-etapa (`migrator` + `runtime`
  no-root con `HEALTHCHECK`), `docker-compose.yml` (MVP local en `:8080` con
  SPA) y `docker-compose.prod.yml` + `Caddyfile.prod` + `.env.prod.example`
  (solo Caddy `80/443`, `api` y `db` internos), `/health` verificando BD,
  `express.static`/SPA antes del manejador de errores, cierre ordenado en
  `server/index.ts`, `prisma/seed.ts` bloqueado en producción,
  `server/db/bootstrap-admin.ts` (`npm run db:bootstrap-admin`), scripts
  `scripts/backup.{sh,ps1}` y `scripts/restore.{sh,ps1}` con checksum SHA-256
  portable y verificación obligatoria de `appointments_no_overlap`,
  `docs/RUNBOOK.md`, `README.md` y ADRs `0001`/`0004` actualizados. Verificado:
  `typecheck`, `lint`, `format:check`, `npm test` (**209/209**, 26 archivos),
  `npm run test:int` (**153/153**, 12 archivos contra PostgreSQL real),
  `build`, stack Docker local (`db`/`migrate`/`api` healthy/`caddy` en `:8080`),
  drill real de backup/restore en BD limpia y prueba real de `bootstrap-admin`
  y bloqueo de `seed.ts` en producción. Pendiente solo al contratar VPS (P1):
  smoke HTTPS público y renovación TLS en el dominio real. `docs/REVIEW_CURRENT.md`
  limpio.

### INC-17 — (Post-MVP) Métricas básicas
- **Estado:** Hecho · **Hito:** Post-MVP · **Tamaño:** M
- **Objetivo:** visibilidad mínima para el admin.
- **Depende de:** INC-14.
- **Alcance:** conteos por rango sobre `starts_at` (citas, cancelaciones,
  no-show, ocupación); **clientes distintos** con cita en el rango; cortes
  realizados (`COMPLETED`) y **dinero recaudado estimado** = suma de
  `price_cents` (snapshot) de citas `COMPLETED`, en USD; filtros semanal
  (lunes–domingo) / mensual / anual en `America/Guayaquil` convertidos a
  `timestamptz`; solo lectura. Permanece **post-MVP**, sin retrasar el MVP.
- **Criterios de aceptación:** cifras correctas vs datos (clientes distintos,
  solo `COMPLETED` suma recaudación); solo `ADMIN`; límites de rango en
  `America/Guayaquil` correctos al convertir a `timestamptz`.
- **Pruebas:** `I` agregados y bordes de rango/semana; `S` RBAC.
- **Decisión A6 (resuelta 2026-12-19):**
  - **Clientes distintos:** `clientId` únicos con cita en el rango excluyendo `CANCELLED`.
  - **Ocupación:** `clamp(0, 100, round1(occupiedMinutes / availableMinutes * 100))`, donde `occupiedMinutes` es la suma de `duration_min` de citas no canceladas (`status <> 'CANCELLED'`) en el rango y `availableMinutes` es la suma de minutos abiertos del negocio en cada día del rango (aplicando `CalendarException`) multiplicada por la cantidad de barberos `ACTIVE` (`0` si `availableMinutes === 0`).
  - **Recaudación estimada:** suma de `price_cents` (snapshot) de citas `COMPLETED` en el rango, formateada en USD (`es-EC`).
- **Cierre (2026-12-19):** auditoría **aprobada** sin hallazgos `C-*` (fronteras
  modulares `AGENTS.md §6` sin acceso directo a tablas ajenas, `requireRole("ADMIN")`,
  solo lectura, sin PII, bordes `America/Guayaquil` → UTC verificados y A6
  exacto). Aplicado parche **`M-01`** (`requestIdRef` en `MetricsPanel.tsx`
  para descartar respuestas obsoletas al alternar filtros). Notas registradas:
  **`N-01`** (agregación en memoria con proyección de 4 columnas, adecuada a ~30
  citas/día), **`N-02`** (ocupación usa `durationMin` neto y barberos `ACTIVE`
  actuales aplicando `CalendarException`) y **`N-03`** (`period=year` cubierto
  en unitarias; `week`/`month` en integración). Verificado: `typecheck`, `lint`,
  `format:check`, `npm test` (31 archivos, **234/234**), `npm run test:int`
  (13 archivos, **157/157** contra PostgreSQL real) y `npm run build` en verde.
  `docs/REVIEW_CURRENT.md` limpio.

---

## Fase 2 (Post-MVP) — Rediseño UI/UX clásico y WhatsApp

### Decisiones de Fase 2 (Q1–Q5, aprobadas 2026-12-19)

- **Q1 (stack UI):** aprobadas las nuevas dependencias `tailwindcss` (`>=4.2.2`),
  `@tailwindcss/vite` (`>=4.2.2`) como `devDependencies` (compatibles
  oficialmente con `vite@8.4.2`) y `lucide-react` (compatible con `react@19.3.1`
  y Vitest SSR en `node`). Cero dependencias npm nuevas en backend para M9.
- **Q2 (nombres reales en agendas):** se aprueba ampliar `AppointmentDto` en
  `shared/contracts.ts` y las queries de `server/appointments/` para devolver
  `clientName`, `barberName` y `serviceName` reales en las vistas de barbero y
  admin (reemplazando `slice(0, 8)`), manteniendo intactos los filtros
  anti-IDOR.
- **Q3 (identidad desde el enlace del bot):** **Opción A** — Magic Link de un
  solo uso entregado en el fragmento `#t=<token>`, canjeado por una sesión
  estándar de Better Auth (`HttpOnly`). Actualiza [`ADR-0003`](adr/0003-autenticacion.md)
  y preserva `A8` (`clientId` siempre de sesión).
- **Q4 (momento de recordatorios):** confirmación inmediata al reservar + **1
  recordatorio 4 h antes** (`REMINDER_LEAD_HOURS=4`, configurable), solo si el
  cliente tiene `phone` y `whatsappOptIn = true`. Documentado en
  [`ADR-0006`](adr/0006-mensajeria-whatsapp-recordatorios.md).
- **Q5 (orden de ejecución):** **M8** (`INC-18 → INC-19 → INC-20`) → **M9**
  (`INC-21 → INC-24`) → **`INC-17`** (Métricas básicas, ya sobre la UI nueva).
- **Identidad visual clásica de barbería (sin naranja):**
  - **Blanco:** `#FFFFFF` (fondos principales/tarjetas) y superficie `#F8FAFC`.
  - **Negro carbón:** `#0B0D12` (tipografía display, tarjetas hero oscuras y
    barras de contraste).
  - **Azul barbería:** `#1D4ED8` / `#1E3A8A` (CTA principal, paso activo, slot
    seleccionado).
  - **Rojo barbería:** `#DC2626` / `#B91C1C` (acento de marca, detalles tipo
    *barber-pole*, estados destructivos, cancelados y alertas).
  - **Bordes:** `#E2E8F0`.
  - **Restricciones técnicas intactas:** sin naranja, sin estilos inline
    (`style-src 'self'`), sin fuentes externas (`font-src 'self'`), sin tocar
    `btree_gist`, locks canónicos (`ADR-0005`) ni `A8`.

### INC-18 — Sistema de diseño UI (Tailwind v4 + Lucide + paleta clásica)
- **Estado:** Hecho · **Hito:** M8 · **Tamaño:** S
- **Objetivo:** base visual moderna, accesible y consistente en blanco, negro,
  azul y rojo sin romper Vitest SSR, CSP ni el build Docker.
- **Depende de:** INC-16.
- **Alcance:** instalar `tailwindcss` (`>=4.2.2`), `@tailwindcss/vite`
  (`>=4.2.2`) como `devDependencies` y `lucide-react`; configurar
  `vite.config.mts` y tokens de la paleta clásica (`#FFFFFF`, `#F8FAFC`,
  `#0B0D12`, `#1D4ED8`/`#1E3A8A`, `#DC2626`/`#B91C1C`, `#E2E8F0`) en CSS
  estático con tipografía del sistema (compatible con `font-src 'self'`); crear
  componentes reutilizables en `client/src/components/ui/`: `Button`, `Card`,
  `Badge`, `Alert`, `ConfirmDialog` (sobre `<dialog>` nativo), `Spinner` y
  `MoneyInput` (conversión exacta por string USD ↔ `priceCents` entero).
- **Criterios de aceptación:**
  - `npm run build` genera CSS estático sin estilos inline; la CSP actual
    (`style-src 'self'`, `font-src 'self'`) pasa sin cambios.
  - `typecheck`, `lint`, `format:check`, `npm test` y build Docker en verde.
  - `MoneyInput` convierte `"8"`, `"8.5"`, `"8.50"` → `800`/`850` y rechaza
    negativos o más de 2 decimales.
- **Pruebas:** `U` de `MoneyInput` (bordes de centavos/decimales) y smoke SSR de
  componentes UI.
- **Cierre (2026-12-19):** auditoría **aprobada** sin hallazgos `C-*`.
  Aplicados los parches mínimos **`M-01`** (`ConfirmDialog.tsx`: botón de
  cierre cuadrado con `px-1.5 py-1.5`) y **`M-02`** (`Spinner.tsx` con
  `decorative?: boolean` y uso de `decorative` en `Button.tsx` para evitar
  `role="status"` anidado). Diferidos: **`M-03`** (`onBlur` opcional en
  `MoneyInput`) a **INC-20**, y **`N-02`** (retirar estilos legados de `:root`
  en `styles.css`) a **INC-19/INC-20**. Pendiente de entorno:
  `docker compose build api` queda pendiente de encender Docker Desktop.
  Verificado: `typecheck`, `lint`, `format:check`, `npm test` (28 archivos,
  **221/221**) y `npm run build` en verde (sin `<style>` inline ni fuentes
  externas; `style-src 'self'` y `font-src 'self'` intactos).

### INC-19 — Rediseño UI cliente (wizard 4 pasos mobile-first) y acceso
- **Estado:** Hecho · **Hito:** M8 · **Tamaño:** M
- **Objetivo:** flujo móvil de reserva en 4 pasos (inspirado en las capturas de
  referencia, con estética clásica blanco, negro, azul y rojo) y gestión clara
  de citas.
- **Depende de:** INC-18.
- **Alcance:** rediseñar `App` (topbar limpia y navegación móvil), `AuthForm`
  (acceso claro con formato de teléfono guiado), `MyAppointments` (tarjetas con
  badges de estado y `ConfirmDialog` al cancelar mostrando la regla de las 4 h)
  y `Booking` como **wizard de 4 pasos**:
  1. **Paso 1/4 — Elige tu barbero:** showcase con avatar tipográfico/monograma
     (sin subida de fotos en M8), selector numérico `1..N`, CTA `Agendar cita →`
     y botón opcional `Ayuda por WhatsApp` vía `VITE_WHATSAPP_HELP_URL`.
  2. **Paso 2/4 — Elige tu servicio:** barra `PASO 2/4`, resumen del barbero con
     `Cambiar`, tarjetas con nombre, duración (15–30 min) y precio en USD `es-EC`,
     CTA `Continuar →`.
  3. **Paso 3/4 — ¿Cuándo vienes?:** barra `PASO 3/4`, resumen servicio +
     barbero, selector horizontal de días dentro del horizonte de 30 días, slots
     de `GET /api/availability` agrupados en `MAÑANA` (`< 12:00`) y `TARDE`
     (`>= 12:00`) en `America/Guayaquil`, CTA `Continuar →`.
  4. **Paso 4/4 — Revisa tu cita:** barra `PASO 4/4`, tarjeta hero negra con
     acento azul/rojo mostrando barbero y hora, resumen Día / Servicio / Precio
     USD / `A nombre de` (siempre `user.name` de sesión, `A8`), aviso de
     cancelación 4 h, CTA `Confirmar cita →` con `Idempotency-Key` único por
     intento.
  - **Confirmación:** `¡LISTO, <NOMBRE>!` (check destacado en paleta clásica,
    tarjeta resumen con barra lateral de acento, dirección opcional vía
    `VITE_SHOP_ADDRESS`, botones `Ver mis citas` y `Volver a WhatsApp` opcional).
- **Criterios de aceptación:**
  - Usable en pantalla de 360 px sin desbordamiento horizontal; estados de
    carga, vacío y conflictos `409` visibles y claros.
  - Sin naranja ni estilos inline; mantiene intactos `clientId` en sesión (`A8`),
    guarda `CLIENT`, `Idempotency-Key` por intento y manejo de `401`.
- **Pruebas:** `U` smoke SSR actualizados (`App.test.tsx`) + verificación manual
  en móvil/escritorio contra la API real.
- **Cierre (2026-12-19):** auditoría **aprobada** sin hallazgos `C-*` (cero
  cambios en `server/`, `shared/`, `prisma/`, `BarberAgenda.tsx` y
  `AdminPanel.tsx`; sanitización `https://` y dígitos E.164 en `wa.me`; CSP y
  360 px OK). Aplicados los parches **`M-01`** (refresco secundario de
  `api.availability` aislado en su propio `try/catch` tras `201`) y **`M-02`**
  (ante `409 SLOT_UNAVAILABLE`, refresca disponibilidad, limpia `selected` y
  regresa al Paso 3) en `client/src/views/Booking.tsx`. Diferidos/notas:
  **`M-03`** (`errorMessage` en `.catch` de catálogo/disponibilidad),
  **`M-04`** (colisión `px-3`/`px-2` en botones de semana), **`N-01`**
  (`Notice.tsx` conservado hasta migrar `BarberAgenda`/`AdminPanel`),
  **`N-02`** (`today` memorizado al montar) y **`N-03`** (limpieza de estilos
  legados `:root` en `styles.css` diferida a **INC-20**). Verificado:
  `typecheck`, `lint`, `format:check`, `npm test` (29 archivos, **225/225**) y
  `npm run build` en verde.

### INC-20 — Rediseño UI barbero y panel admin (USD + modales + nombres reales)
- **Estado:** Hecho · **Hito:** M8 · **Tamaño:** L
- **Objetivo:** operación diaria rápida y sin errores para barberos y
  administrador sobre la paleta clásica blanco, negro, azul y rojo.
- **Depende de:** INC-18.
- **Alcance:** rediseñar `BarberAgenda` (cabecera diaria con accesos rápidos,
  bloque destacado de citas pendientes de cierre y botones claros
  `COMPLETED`/`NO_SHOW` sin swipe) y las 5 pestañas de `AdminPanel` (`Staff`,
  `Servicios`, `Calendario`, `Bloqueos`, `Agenda`) con layout responsive
  (tarjetas en móvil, tablas claras en escritorio), `MoneyInput` en USD en
  `ServicesPanel` (persistiendo `price_cents`), `ConfirmDialog` en acciones
  sensibles (desactivar usuario/servicio, cancelar con override, reabrir,
  reasignar) y feedback visual de conflictos `409` con `error.details`.
  **Q2:** ampliar `AppointmentDto` en `shared/contracts.ts` y las queries de
  `server/appointments/` para devolver `clientName`, `barberName` y
  `serviceName` reales en las vistas de barbero y admin (reemplazando
  `slice(0, 8)`), manteniendo filtros anti-IDOR intactos.
- **Criterios de aceptación:**
  - El admin crea y edita precios en dólares (ej. `$8.50`) y el backend persiste
    exactamente `850` centavos.
  - Las agendas de barbero y admin muestran nombres reales de cliente, barbero y
    servicio sin romper el aislamiento por propietario (`404` en cita ajena).
  - Toda acción sensible pide confirmación explícita; matriz RBAC intacta.
- **Pruebas:** `U` smoke SSR (`BarberAgenda.test.tsx`, `AdminPanel.test.tsx`) y
  conversión USD; `I/S` enriquecimiento de `AppointmentDto` sin fugas IDOR;
  verificación manual completa.
- **Cierre (2026-12-19):** auditoría **aprobada** sin hallazgos `C-*` (Q2 sin
  fuga de PII y anti-IDOR intacto; `MoneyInput` con `onBlur` cerrando `M-03` de
  INC-18; `<ConfirmDialog>` en acciones sensibles; `error.details` en `Alert`;
  `Notice.tsx` y estilos legados eliminados; CSP `style-src 'self'` y
  `font-src 'self'` intactas). Diferidos/notas: **`M-01`** (filtro secundario
  por barbero `filterBarberId` en `BlocksPanel.tsx`), **`M-02`** (`reload()`
  silencioso en `catch` de `executeToggleStatus` en `StaffPanel.tsx`),
  **`N-01`** (horario prellenado `09:00`–`15:00` en `CalendarPanel.tsx`),
  **`N-02`** (preferir `appointment.barberName`/`serviceName` en
  `MyAppointments.tsx`) y **`N-03`** (`onBlur` de `MoneyInput` sin test DOM por
  B2). Pendiente de entorno: `docker compose build api` queda pendiente hasta
  encender Docker Desktop. Verificado: `typecheck`, `lint`, `format:check`,
  `npm test` (29 archivos, **227/227**), `npm run test:int` (12 archivos,
  **154/154**) y `npm run build` en verde.

### INC-21 — Módulo de mensajería, esquema de notificaciones y proveedor WhatsApp
- **Estado:** Pendiente · **Hito:** M9 · **Tamaño:** M
- **Objetivo:** base de datos y capa desacoplada de mensajería con garantía
  contra duplicados (ver [`ADR-0006`](adr/0006-mensajeria-whatsapp-recordatorios.md)).
- **Depende de:** INC-16.
- **Alcance:** migración Prisma (`whatsapp_opt_in`/`whatsapp_opt_in_at` en
  `User`, tabla `AppointmentNotification` con `@@unique([appointmentId, type])`
  e índice `(status, scheduled_for)`, tabla `WebhookEvent` con
  `provider_message_id @id` y tabla `MagicLoginToken` con `token_hash @unique`);
  módulo `server/messaging/` con interfaz `MessagingProvider`
  (`MockMessagingProvider` + `WhatsAppCloudProvider` usando `fetch` nativo de
  Node 22, cero dependencias npm nuevas) y validación de entorno en
  `server/shared/config.ts` (`WHATSAPP_PROVIDER=mock|cloud`, credenciales
  obligatorias solo si `cloud`).
- **Criterios de aceptación:**
  - `migrate deploy` aplica desde cero sin errores.
  - Insertar dos notificaciones del mismo `(appointmentId, type)` falla por
    restricción única.
  - `MockMessagingProvider` funciona en local/tests sin red ni credenciales de
    Meta.
- **Pruebas:** `U` validación de config y payloads/plantillas; `I` migración y
  restricción de unicidad en PostgreSQL real.

### INC-22 — Webhook de WhatsApp y bot de bienvenida con Magic Link
- **Estado:** Pendiente · **Hito:** M9 · **Tamaño:** M
- **Objetivo:** responder automáticamente a clientes que escriben por WhatsApp
  con bienvenida y enlace firmado `#t=<token>` hacia el wizard de reserva.
- **Depende de:** INC-21.
- **Alcance:** `GET /api/webhooks/whatsapp` (verificación `hub.verify_token`) y
  `POST /api/webhooks/whatsapp` montado antes de `express.json()` con
  `express.raw`, validación obligatoria HMAC-SHA256 `X-Hub-Signature-256`
  (`crypto.timingSafeEqual`), deduplicación por `wamid` en `WebhookEvent`, rate
  limit por remitente, generación de `MagicLoginToken` (TTL 15–30 min, hash
  SHA-256 en BD) y respuesta automática con enlace
  `https://<dominio>/reservar#t=<token>`. Cero PII (teléfonos o mensajes) en
  logs.
- **Criterios de aceptación:**
  - Firma inválida o ausente → `401`/`403` antes de procesar.
  - Reenvío del mismo `wamid` → `200` sin segunda respuesta (idempotente).
  - Exceso de mensajes del mismo remitente → limitado sin amplificar envíos.
- **Pruebas:** `U` verificador HMAC y parser de payload Meta; `I/S` firma
  válida/inválida, replay de `wamid`, rate limit y ausencia de PII en logs.

### INC-23 — Flujo de entrada desde Magic Link móvil (`#t=...`) y opt-in
- **Estado:** Pendiente · **Hito:** M9 · **Tamaño:** M
- **Objetivo:** aterrizaje sin fricción desde el enlace del bot hasta el Paso 1
  del wizard móvil de 4 pasos (Q3 / Opción A, [`ADR-0003`](adr/0003-autenticacion.md)).
- **Depende de:** INC-19, INC-22.
- **Alcance:** endpoint `POST /api/auth/magic-link` (Zod `.strict()`, rate limit
  por IP, consumo atómico de un solo uso, valida `User.status = ACTIVE`, emite
  sesión Better Auth `HttpOnly` o pide `fullName` en 1 paso para cliente nuevo
  creando `role = CLIENT` con el `phone` verificado por WhatsApp); endpoint
  `PATCH /api/me/preferences` (`phone`/`whatsappOptIn`); detección de `#t=...`
  en `client/` (limpiando el hash de la URL inmediatamente) y aterrizaje directo
  en el wizard `Booking` con consentimiento visible de recordatorios. Preserva
  `A8`.
- **Criterios de aceptación:**
  - Cliente existente entra con sesión real y reserva usando
    `GET /api/availability` y `POST /api/appointments` (`btree_gist` intacto).
  - Token expirado, reutilizado o de usuario `INACTIVE` → `401`.
  - Rol fijado siempre en servidor (`CLIENT`); mass-assignment rechazado.
- **Pruebas:** `U/I/S` canje atómico (único uso, expiración, `INACTIVE`,
  mass-assignment) y preferencias de opt-in.

### INC-24 — Confirmación inmediata y worker de recordatorios (4 h antes)
- **Estado:** Pendiente · **Hito:** M9 · **Tamaño:** M
- **Objetivo:** enviar confirmación al reservar y recordatorio automático **4 h
  antes** de la cita (Q4), sin duplicados ni envíos a citas canceladas.
- **Depende de:** INC-21, INC-22.
- **Alcance:** al crear cita (`INC-09`, dentro de la misma transacción bajo los
  locks canónicos `barber:` → `date:` de `ADR-0005`), encolar
  `BOOKING_CONFIRMATION` (inmediato) y `REMINDER_BEFORE_APPOINTMENT`
  (`starts_at - REMINDER_LEAD_HOURS`, default `4`) si el cliente tiene `phone` y
  `whatsappOptIn = true`; al cancelar (`INC-10`), marcar notificaciones
  `PENDING` como `SKIPPED`; worker periódico en `server/index.ts`
  (`REMINDERS_ENABLED`, `FOR UPDATE SKIP LOCKED`, `MAX_ATTEMPTS = 3`,
  revalidación de `CONFIRMED` + `ACTIVE` + `whatsappOptIn`, apagado limpio en
  `SIGTERM`). Mensajes informativos (citas nacen `CONFIRMED`, sin sub-estado de
  re-confirmación).
- **Criterios de aceptación:**
  - Reserva confirmada con opt-in programa confirmación + recordatorio 4 h
    antes; cita cancelada o de usuario `INACTIVE` nunca envía recordatorio.
  - Dos ticks concurrentes del worker nunca envían la misma notificación dos
    veces (`SKIP LOCKED` + restricción única).
  - Un fallo del proveedor de mensajería nunca impide crear ni cancelar citas.
- **Pruebas:** `U` cálculo de `scheduledFor` y política de reintentos; `I`
  concurrencia del worker, cancelación → `SKIPPED`, `INACTIVE` → `SKIPPED` y
  reintentos ante fallo simulado.

### INC-25 — Separar `Staff` y `Clientes` en Admin + ficha de cliente
- **Estado:** En curso · **Hito:** M10 · **Tamaño:** M
- **Objetivo:** mostrar únicamente `ADMIN` y `BARBER` en `Staff` y mover
  `CLIENT` a su propia pestaña `Clientes` con métricas individuales y ficha.
- **Depende de:** INC-14, INC-20.

### INC-26 — Módulo de gastos del local (`expenses`)
- **Estado:** En curso · **Hito:** M10 · **Tamaño:** M
- **Objetivo:** registrar y auditar gastos del local (alquiler, energía/agua,
  internet, nómina/comisiones, herramientas, insumos, publicidad, otros) en
  centavos de USD, con botón *Duplicar gastos fijos del mes anterior*.
- **Depende de:** INC-14, INC-18.

### INC-27 — Dashboard financiero y operativo (Ingresos vs. Gastos)
- **Estado:** En curso · **Hito:** M10 · **Tamaño:** L
- **Objetivo:** utilidad neta, margen, ticket promedio, proyección, variación vs.
  periodo anterior, desglose de gastos, top servicios, rendimiento por barbero
  y gráficos SVG animados CSP-safe.
- **Depende de:** INC-17, INC-26.

### INC-28 — Analítica de clientes y seed de demostración
- **Estado:** En curso · **Hito:** M10 · **Tamaño:** M
- **Objetivo:** clientes nuevos vs. recurrentes, top clientes, clientes en riesgo
  (> 30 días sin visita), tasas de cancelación/no-show y script idempotente
  `prisma/seed-demo.ts` con datos realistas para pruebas locales.
- **Depende de:** INC-17, INC-25.

---

## Decisiones de proceso registradas

- Pruebas unificadas en **Vitest**.
- Reset de contraseña como **endpoint** en el MVP (UI post-MVP).
- **Un solo paquete** (`server/`, `client/`, `shared/`).
- Métricas básicas **post-MVP** (INC-17).
- Flujo multiagente por incremento (`AGENTS.md` §10): Constructor implementa →
  Tester/Auditor prueba/audita y reporta en `docs/REVIEW_CURRENT.md` →
  Constructor corrige `C-*`/`M-*` → cierre con limpieza del handoff. Agentes y
  comandos en `.opencode/agents/` y `.opencode/commands/`.
- **Reserva multi-servicio y cierre del rol cliente (2026-12-25, Fases 1–5):**
  - **Fase 1 (`d7c2e86`):** contrato canónico `serviceId`/`serviceIds`, hash
    idempotente único sobre lista ordenada, `orderBy` determinista en
    `APPOINTMENT_NAMES_INCLUDE`, métricas desglosadas por `appointment_services`
    y soporte `scope=upcoming|past` + `order=asc|desc` en `GET /api/appointments`.
  - **Fase 2 (`a498519`):** fixes de cascada Tailwind v4 en `AuthForm`, `Card`
    y `ConfirmDialog`; `noticeFromError` y normalización de `phone` en
    `AuthForm`; tildes en `errors.ts`; paginación `scope`/`order` y `reload()`
    aislado post-cancelación en `MyAppointments`; y `resolveMissingResourceTransition`
    + `.ics` diferido en `Booking`.
  - **Fase 3 (`55eacba`):** `<dl>` HTML5 válido y fallback en Paso 4, 6
    contrastes WCAG corregidos, `tablist`/`tabpanel` por teclado con targets
    `min-h-11`, `visibilitychange`, `"MES 1 / MES 2"`, validación de fecha,
    «Reintentar» en `App.tsx`, cierre de `<details>` con `Escape`/clic fuera y
    `width`/`height` + caché de `failedSrc` en `BarberAvatar`.
  - **Fase 4 (`38141ee`):** política `DC-4` en `BarberAvatar` (bandera dev +
    hash FNV-1a estable por `barberId`, monograma en prod), `GET /api/config`
    público (`DC-5`), preservación de borrador/confirmación al alternar vistas,
    tarjetas próximas enriquecidas (`Ref. #`, rango horario, copiar, `.ics`) y
    ventana de cancelación dinámica en «Mis citas».
  - **Fase 5:** `Booking.tsx` dividido en subcomponentes bajo
    `client/src/views/booking/`, alineación de movimiento `DC-6` según
    `UI_DESIGN_MOTION_SKILL.md`, eliminación de duración duplicada en Paso 2,
    sincronización de `document.title` con `VITE_SHOP_NAME`, auto-reset de
    `copyState` y sincronización documental (`AGENTS.md`, `BACKLOG.md`,
    `PROGRESS.md`). Dependencia UI registrada: `react-icons`.

## Alcance diferido a Fase 2 aprobada (M9)

- Recordatorios por **WhatsApp Cloud API oficial** y **worker de notificaciones
  en proceso** (confirmación inmediata + recordatorio 4 h antes, con opt-in).
- Enlace directo con **Magic Link de un solo uso** en `#t=...` desde WhatsApp.

## Fuera de alcance (no implementar sin aprobación)

Email/verificación, SMS, pagos/depósitos, citas recurrentes, walk-ins/lista de
espera y reservas por teléfono como flujos dedicados, QR como medio de cierre
(nunca requisito; a lo sumo atajo futuro), bloqueos recurrentes de barbero,
gestos (swipe) de cierre, subida de fotos de perfil, sub-estado `PENDING` de
re-confirmación, múltiples sedes, recursos compartidos (sillones).
