# Bitácora de avance (PROGRESS)

Registro cronológico para retomar el proyecto en otra sesión o con otro agente.
Añadir una entrada **al cerrar cada sesión/incremento**. No borrar entradas
anteriores; este archivo es la memoria del proyecto.

## Plantilla de entrada

```
### AAAA-MM-DD — [INC-XX: Título corto]
- **Estado:** Hecho
- **Hecho:** [Resumen concreto de módulos, endpoints o vistas implementadas.]
- **Pruebas:** [Comandos ejecutados y conteo de tests en verde.]
- **Pendiente / siguiente:** [Siguiente incremento del backlog, ej. INC-06.]
- **Decisiones nuevas:** [ADR creado/actualizado o "ninguna".]
```

(Las entradas antiguas del registro usan el formato previo —`Incremento`/
`Hecho`/`Pruebas`/`Pendiente`/`Decisiones`— y se conservan tal cual.)

---

## Registro

### 2026-12-09 — Planificación y documentación inicial
- Incremento: planificación (pre-INC-01)
- Hecho: Revisión crítica de la arquitectura; decisiones cerradas (roles,
  sin email, buffer global, ventana de cancelación, exclusión en BD, Better Auth,
  hosting VPS). Se creó la documentación base:
  - `AGENTS.md` (guardarraíles y continuidad)
  - `docs/BACKLOG.md` (17 incrementos ordenados por dependencia)
  - `docs/adr/` (índice, plantilla y ADR-0001..0004)
  - `docs/PROGRESS.md` (este archivo)
- Pruebas: no aplica (sin código todavía).
- Pendiente / siguiente: comenzar **INC-01** (bootstrap, Docker, CI) según el
  backlog.
- Decisiones nuevas: ADR-0001 (monolito modular), ADR-0002 (concurrencia),
  ADR-0003 (auth sin email), ADR-0004 (hosting).

### 2026-12-09 — INC-01 completado (bootstrap, Docker y CI)
- Incremento: INC-01
- Hecho: esqueleto de un solo paquete (`server/`, `client/`, `shared/`);
  TypeScript estricto; Vitest; ESLint + Prettier; endpoint `/health`; módulo de
  config (TZ, horario 08–17, buffer 5 min, ventana 4 h); SPA React mínima que
  consume `/health`; Docker Compose (db/api/caddy) + Dockerfile multi-stage +
  Caddyfile; CI en `.github/workflows/barberia-ci.yml` (raíz del repo,
  `working-directory: barberia`); `.env.example`, `.gitignore` y `.dockerignore`.
- Verificaciones: `npm run typecheck`, `npm run lint`, `npm run test` (6/6) y
  `npm run build` en verde; `npm run dev` (API 3000 + Vite 5173 con proxy)
  funcionando; `docker compose up -d --build` con db healthy y `/health` 200 en
  `localhost:3000/health` y `localhost:8080/health`; `docker compose down -v`
  ejecutado y puertos liberados.
- Versiones: Node 24 local / `node:22-alpine` en imagen; TypeScript 6.0.3;
  Vite 8.4.2; Vitest 5.1.2; Express 5.3.0.
- Pendiente / siguiente: **INC-02** (esquema Prisma + migraciones + restricción
  de exclusión).
- Decisiones nuevas: Express 5 usa fallback de middleware (no wildcard `*`);
  configs ESM como `.mts`; CI en la raíz mientras `barberia` sea subcarpeta. Son
  detalles de implementación, sin ADR nuevo.

### 2026-12-09 — INC-02 completado (esquema Prisma, migraciones y exclusión)
- Incremento: INC-02
- Hecho: Prisma 6.19.3 (`prisma`/`@prisma/client`); `prisma/schema.prisma` con
  enums (`Role`, `UserStatus`, `AppointmentStatus`) y modelos `User`, `Service`,
  `CalendarException`, `Appointment` (snapshots `duration_min`/`price_cents`,
  `starts_at`/`ends_at`/`blocked_until` como `timestamptz`). Migración
  `20261210023117_init` con `btree_gist`, restricción de exclusión parcial
  `appointments_no_overlap` y CHECKs de negocio. Seed idempotente
  (`prisma/seed.ts`) con admin, 3 barberos, 1 cliente y 2 servicios. Prueba de
  integración `server/db/appointment-constraint.int.test.ts` + config
  `vitest.int.config.mts`. Scripts `db:*`, `test:int`, `prebuild`,
  `pretypecheck`; `package.json#prisma.seed`. CI con servicio PostgreSQL y paso
  de integración.
- Pruebas: desde BD vacía `db:deploy` + `db:seed` + `test:int` (5/5); `npm test`
  (6/6); `typecheck`, `lint`, `build`; `docker compose build api` y stack
  completo (`/health` 200 en `:3000` y `:8080`); `down -v` ejecutado.
- Pendiente / siguiente: **INC-03** (autenticación sin email + roles).
- Decisiones nuevas: config de seed en `package.json` (deprecada en Prisma 7; al
  migrar a Prisma 7 pasar a `prisma.config.ts`); nada que requiera ADR nuevo.

### 2026-12-09 — INC-03 completado (Better Auth + ESM)
- Incremento: INC-03
- Hecho: Better Auth 1.7.30 con `prismaAdapter`; server migrado a **ESM**
  (`"type": "module"`, `tsconfig.server.json` NodeNext, imports relativos `.js`)
  porque la librería es ESM-only y no soporta Express CJS. Login por **usuario o
  teléfono**; email sintético interno `${username}@barberia.local` (no expuesto);
  `role = CLIENT` fijado en servidor (mass-assignment ignorado); `admin` plugin
  con access control custom (`ADMIN`/`BARBER`/`CLIENT`) y `defaultRole: CLIENT`;
  sesión 7 días / rotación 1 día; logout `/api/auth/sign-out`; endpoints
  `POST /api/register`, `POST /api/login`, `GET /api/me` y
  `POST /api/admin/users/:id/reset-password` (reset + revocación de sesiones);
  helpers `getCurrentUser`/`requireRole`. Esquema Prisma fusionado (User con
  `username`/`email`/`banned`/`ban*`, modelos `Session`/`Account`/`Verification`)
  y migración `20261210030200_auth` con backfill seguro de email. Seed reescrito
  con `signUpEmail` + cuentas de credenciales. `rateLimit` de Better Auth
  deshabilitado (INC-04 añadirá el propio).
- Pruebas: `typecheck`, `lint`, `npm test` (6/6), `npm run test:int` (12/12: 7
  auth + 5 citas), `build`; migraciones `init` + `auth` aplicadas desde BD vacía
  y seed idempotente; Dockerfile ajustado para copiar el cliente Prisma generado
  a runtime; `docker compose build api` y stack completo con `/health` 200 en
  `:3000`/`:8080`, login/logout/`/api/me` reales (admin → ADMIN).
  `.env`/`.env.example`/compose/CI actualizados con `BETTER_AUTH_SECRET`,
  `BETTER_AUTH_URL`, `TRUSTED_ORIGINS`.
- Pendiente / siguiente: **INC-04** (middleware transversal: validación/errores
  centralizados, CSRF/Origin, rate limiting, logging).
- Decisiones nuevas: ADR-0003 actualizado con el checkpoint resuelto (ESM +
  email sintético interno). No se activó el fallback `crypto.scrypt`.

### 2026-12-09 — INC-04 completado (middleware transversal)
- Incremento: INC-04
- Hecho: capa transversal de la API con `express.json({ limit: "100kb" })`
  (400 `INVALID_JSON`, 413 `PAYLOAD_TOO_LARGE`), guard de `Origin` solo en
  métodos unsafe (403; clientes sin `Origin` permitidos), validación Zod por
  endpoint con detalles `{field,message}`, `ApiError` + manejador central con
  formato `{error:{code,message,details?}}` (500 genérico y stack solo fuera de
  producción), limiter de login en memoria 5/60s por IP+identificador
  (`429` + `Retry-After`, reset al autenticar), rate limit nativo de Better Auth
  (100/min; sign-in 10, sign-up 5), cookies `HttpOnly`/`SameSite=Lax`/`Secure`
  bajo HTTPS y logger JSON con `requestId` + `x-request-id` (sin body/query/PII).
  `server/shared/http.ts` registra la ruta completa con `originalUrl` (el
  `req.path` interno del router la recortaba). Config nueva: `rateLimit.login.*`
  y `LOG_LEVEL`; `.env`/`.env.example`/compose actualizados.
- Pruebas: `typecheck`, `lint`, `format`, `npm test` (16/16), `npm run test:int`
  (17/17: 12 previos + 5 hardening), `build`; imagen Docker y stack real con
  `/health` 200 en `:3000`/`:8080`, login admin/`/api/me`, login vía Caddy con
  `Origin` permitido, origin cruzado 403, registro inválido 400 con campos,
  JSON inválido 400, 429 con `Retry-After`, `/api` 404 y logs estructurados.
- Pendiente / siguiente: **INC-05** (catálogo de servicios).
- Decisiones nuevas: ninguna que requiera ADR; el rate limiting en memoria se
  mantiene para una única instancia y el nativo de Better Auth queda activo.

### 2026-12-10 — Reglas de borde, CI en la raíz y `trust proxy` (planificación)
- Incremento: planificación (post-INC-04, sin abrir incremento nuevo)
- Hecho: revisión crítica de arquitectura y actualización documental aprobada:
  - `AGENTS.md`: cierre `COMPLETED`/`NO_SHOW` por `BARBER` (sus citas) o
    `ADMIN` sin depender del celular del cliente y **sin QR** (fuera del MVP);
    solo `CANCELLED` libera cupo (`COMPLETED`/`NO_SHOW` no liberan);
    `[starts_at, blocked_until)` íntegro en horario hábil; ventana de reserva
    (anticipación mínima + horizonte máximo) configurable, valores a definir
    antes de INC-07/09 y aplicados también en disponibilidad; barbero inactivo
    sin nuevas reservas y con futuras `CONFIRMED` visibles para `ADMIN`;
    `User.status` (`ACTIVE`/`INACTIVE`) como **fuente de verdad** del estado de
    cuenta en el dominio (`banned` de Better Auth solo bloqueo a nivel auth);
    fuera de alcance: walk-ins/reservas por teléfono como flujos dedicados y QR
    de cierre; módulos alineados con ADR-0001 (se añade `users`).
  - `docs/BACKLOG.md`: INC-07 (buffer cabe antes del cierre y ventana de
    reserva), INC-09 (idempotencia ligada a usuario + hash del payload),
    INC-10 (cierre solo desde `CONFIRMED` con `ahora ≥ starts_at`; corrección
    de cierre erróneo solo `ADMIN`, sin tabla de auditoría en el MVP),
    INC-11 (futuras de barbero inactivo visibles para admin), INC-12/13/14
    (SPA responsive), INC-15 (auditoría del admin plugin de Better Auth;
    `trust proxy`/API no expuesta en producción), INC-16 (seed de producción
    sin contraseñas por defecto; compose sin publicar el puerto de la API),
    INC-17 (clientes distintos, cortes y recaudación de `COMPLETED`, filtros
    semanal lun–dom/mensual/anual en `America/Guayaquil` → `timestamptz`;
    tamaño M, sigue post-MVP).
  - CI reubicado a la raíz del repo: `.github/workflows/barberia-ci.yml`
    (se elimina la copia `barberia/.github/`, fuera del alcance de GitHub
    Actions).
  - `server/app.ts`: `trust proxy` condicionado a producción (`1` solo en
    `production`, `false` en dev/test); sin romper dev (en dev cambia la
    semántica de `req.ip`: deja de honrar `X-Forwarded-For`).
- Pruebas: `typecheck`, `lint`, `format:check` y `npm test` (16/16) en verde
  tras el ajuste de `trust proxy`; `test:int` no ejecutado (sin cambios de
  lógica de negocio).
- Pendiente / siguiente: definir valores de la ventana de reserva antes de
  INC-07/09 y cerrar en INC-15/16 los riesgos de exposición del puerto de la
  API y del seed de producción. **INC-05** (catálogo de servicios) queda
  listo para abrir.
- Decisiones nuevas: ninguna que requiera ADR nuevo; ADR-0001..0004 intactos
  (en particular ADR-0002: solo `CANCELLED` libera el cupo).

### 2026-12-10 — Correcciones de consistencia tras revisión del diff
- Incremento: planificación (sin abrir incremento nuevo)
- Hecho:
  - **C1**: idempotencia de INC-09 definida por `(usuario, clave)`: el reuso
    por otro usuario no es conflicto; solo el mismo usuario con payload
    distinto → 409.
  - **C2**: `CANCELLED` es terminal; máquina de estados de INC-10 explícita
    (`CONFIRMED → CANCELLED | COMPLETED | NO_SHOW`, cierres reversibles a
    `CONFIRMED` solo por `ADMIN`); una cita cerrada no se cancela directo.
  - **C3**: INC-16 documenta que el seed de producción no debe reactivar ni
    reescribir usuarios existentes (hoy reaplica `status: ACTIVE` y roles).
  - **A1** (fijada): `User.status` manda en dominio; `INACTIVE` no inicia
    sesión y al desactivar se revocan sus sesiones (INC-14/15).
  - **A3** (fijada): `Idempotency-Key` opcional; reintento idéntico devuelve la
    cita existente con su estado actual (aunque luego se haya cancelado).
  - **A7** (fijada): `COMPLETED` exige `ahora ≥ ends_at`; `NO_SHOW` exige
    `ahora ≥ starts_at`; reversión solo por `ADMIN` sin tabla de auditoría.
  - **M1–M5**: resultados de pruebas reales, precisión sobre `req.ip` en dev,
    regla del puerto 3000 solo en INC-16 (auditoría en INC-15), redacción QR
    unificada y referencia a INC-08/09/11/13/14 para `User.status`.
  - **A2/A4/A5/A6/A8** quedan anotadas como decisiones pendientes en INC-08,
    INC-07, INC-06, INC-17 y `AGENTS.md` §5 respectivamente.
- Pruebas: no aplica (solo documentación).
- Pendiente / siguiente: **INC-05** (catálogo de servicios).
- Decisiones nuevas: ninguna que requiera ADR; ADR-0001..0004 intactos.

### 2026-12-10 — Flujos operativos MVP: bloqueos, cierre rápido y reasignación
- Incremento: planificación (sin abrir incremento nuevo)
- Hecho: revisión crítica de la propuesta operativa/UX y volcado del paquete
  MVP mínimo aprobado:
  - **Bloqueos one-off por barbero** (`BarberBlock`, sin recurrencia): el
    `BARBER` gestiona los suyos y el `ADMIN` cualquiera. Si el rango pisa citas
    `CONFIRMED`, se rechaza (409 con la lista) para que el `ADMIN` resuelva
    antes; misma regla para feriados/cierres (resuelve A5). Validación
    bloqueo-vs-cita en la transacción de la app con riesgo residual aceptado;
    la exclusión `btree_gist` de `Appointment` no se toca.
  - **Cierre rápido** en la agenda del barbero: aviso de cita vencida con
    botones `COMPLETED`/`NO_SHOW` (sin swipe); "pendientes de cierre" y
    **reasignación manual** de una cita `CONFIRMED` a otro barbero activo por
    `ADMIN` (choque → 409).
  - Backlog: INC-06 (S→M, bloqueos + CRUD), INC-07 (resta bloqueos), INC-08
    (carga bloqueos), INC-09 (revalidación en transacción), INC-10
    (reasignación), INC-11 (vencidas sin cerrar), INC-13 (aviso + botones),
    INC-14 (gestión de bloqueos, pendientes y reasignación); fuera de alcance:
    recurrencias, swipe y automatismos.
  - B1–B3 resueltas: solo bloqueos puntuales; rechazo con lista si pisa citas;
    garantía app-level aceptada. B4–B9 quedan anotadas en sus INC.
- Pruebas: no aplica (solo documentación).
- Pendiente / siguiente: resolver B4–B9 al llegar a sus incrementos.
  **INC-05** (catálogo de servicios) sigue listo para abrir.
- Decisiones nuevas: ninguna que requiera ADR nuevo; ADR-0002 intacto.

### 2026-12-10 — Correcciones de consistencia documental (revisión arquitectónica)
- Incremento: planificación (sin abrir incremento nuevo)
- Hecho:
  - `BACKLOG.md`: grafo de dependencias alineado con la tabla
    (`11 → 12/13/14`; `12`, `13` y `14` paralelizables tras `11`).
  - `BACKLOG.md` (INC-11): el filtro de "vencidas sin cerrar" ya no fija la
    definición de "vencida"; se remite a B8, con la nota de que `NO_SHOW` se
    permite desde `starts_at` y `COMPLETED` desde `ends_at` (INC-10).
  - `ADR-0002`: el nombre real de la restricción es `appointments_no_overlap`
    (coincide con la migración `20261210023117_init`).
  - Corrección de la entrada de INC-03: el rate limit nativo de Better Auth
    **no** quedó deshabilitado; está activo desde INC-04 (100/min; sign-in 10,
    sign-up 5).
- Pruebas: no aplica (solo documentación).
- Pendiente / siguiente: punto 2 del plan aprobado (validar `User.status` en
  login y `getCurrentUser` al introducir la desactivación; el resto se audita
  en INC-15). **INC-05** sigue listo para abrir.
- Decisiones nuevas: ninguna que requiera ADR.

### 2026-12-10 — Hardening de `User.status` y decisiones de reservas/bloqueos
- Incremento: planificación + endurecimiento puntual de auth (sin abrir
  incremento nuevo)
- Hecho:
  - Código: `User.status` se valida en login (usuario o teléfono) y en
    `getCurrentUser`; un usuario `INACTIVE` recibe 401 genérico
    (`INVALID_CREDENTIALS`) y sus sesiones existentes dejan de autenticar.
    Test de integración nuevo en `auth.int.test.ts` (login por usuario y por
    teléfono, sesión existente y reactivación). INC-15 solo audita el resto.
  - `BACKLOG` INC-06: bloqueos/feriados se validan bajo
    `pg_advisory_xact_lock` (barbero o fecha); convención de
    `CalendarException` (fecha de negocio y horas de pared en
    `America/Guayaquil` convertidas a `timestamptz` en el borde).
  - `BACKLOG` INC-08: A2 resuelta (disponibilidad y listados solo con
    barberos activos; INC-09 revalida).
  - `BACKLOG` INC-09/INC-10: lock por barbero y revalidación de calendario,
    ventana y `BarberBlock` dentro de la transacción; reasignación revalida
    los bloqueos del barbero destino.
  - Códigos de error únicos: ventana/estado/bloqueo/choque → 409; IDOR → 404;
    violación de rol → 403.
  - B9 resuelta: en el MVP todo barbero `ACTIVE` atiende todo servicio activo
    (sin relación barbero-servicio).
  - `AGENTS.md`: 4 h inclusive, excepción `ADMIN` a la regla de propiedad,
    redacción de snapshots y de `User.status`.
- Pruebas: `typecheck`, `lint` y 16 unitarios en verde. `test:int` no
  ejecutado: Docker/PostgreSQL no disponible en la sesión (el test nuevo corre
  en CI con la BD).
- Pendiente / siguiente: **INC-05** (catálogo de servicios). A4 (horizonte
  sobre `starts_at` vs `blocked_until`), B4–B8 y A6/A8 siguen pendientes en
  sus incrementos.
- Decisiones nuevas: ninguna que requiera ADR (ADR-0002 intacto; el lock es
  serialización de app y no cambia la garantía de exclusión).

### 2026-12-10 — QA de INC-05 y `test:int` en verde
- Incremento: INC-05 (revisión QA; sin cambios de comportamiento)
- Hecho: tests ampliados en `server/services/` (6 unitarios de schemas y 6 de
  integración: `PATCH` inválido, RBAC barbero/anónimo, límites de precio,
  `trim` del nombre, `DELETE` idempotente y contrato del DTO). Revisión
  completa en `docs/review.md`.
- Pruebas: `typecheck`, `lint`, `format:check` y `npm test` (27/27) en verde;
  `npm run test:int` con PostgreSQL real: **31/31** (incluye el test de auth
  `INACTIVE` y los nuevos de servicios).
- Pendiente / siguiente: decidir unicidad de `Service.name` (P2); opcional
  simplificar el `PATCH` (`P2025` → 404). **INC-06** es el siguiente
  incremento.
- Decisiones nuevas: ninguna que requiera ADR.

### 2026-12-10 — INC-05 completado (catálogo de servicios)
- Incremento: INC-05
- Hecho: nuevo módulo `server/services/` con:
  - `GET /api/services` público que lista **solo activos** (orden por nombre).
  - `GET/POST/PATCH/DELETE /api/admin/services` protegidos con
    `requireRole("ADMIN")`; `GET` admin incluye activos e inactivos.
  - Validación Zod en `server/services/schemas.ts`: nombre 1–80, `durationMin`
    entero 15–30, `priceCents` entero 0–1.000.000, `active` opcional; el update
    exige al menos un campo y descarta campos desconocidos.
  - `DELETE` es **baja lógica** (`active=false`, la fila se conserva para no
    romper citas); reactivación vía `PATCH {active:true}`.
  - DTOs (`ServiceDto`, `ServiceResponse`, `ServiceListResponse`) en
    `shared/contracts.ts`; routers montados en `server/app.ts` sin tocar el
    router de auth.
- Pruebas: `typecheck`, `lint`, `format:check`, `npm test` **27/27** y
  `npm run test:int` **31/31** contra PostgreSQL real (Docker Compose). Se
  ampliaron los tests según `docs/review.md`: trim/longitud/tipos de nombre,
  límites y tipos de `durationMin`/`priceCents`, DTO exacto del listado, PATCH
  inválidos, mutaciones anónimas/`BARBER` y baja lógica idempotente.
- Correcciones de revisión: `PATCH`/`DELETE` ahora usan un único `update` y
  capturan `P2025 → 404` (sin `findUnique` previo, P2-4); contrato exacto del
  listado público cubierto en integración (P2-6).
- Pendiente / siguiente: **INC-06** (calendario de negocio, feriados y
  bloqueos).
- Decisiones nuevas: ninguna que requiera ADR. Se interpreta "baja lógica (no
  borrar si hay citas)" como `active=false` sin borrado físico en ningún caso.
  No bloqueantes: `Service.name` no es único (duplicados permitidos) y
  `MAX_PRICE_CENTS` solo se valida en la app (la BD mantiene `price_cents >= 0`).

### 2026-12-10 — INC-06 completado (calendario, feriados y bloqueos)
- Incremento: INC-06
- Hecho:
  - `BarberBlock` en Prisma + migración `20261211024921_calendar_blocks` con
    `CHECK ends_at > starts_at`; `calendar_exceptions` con CHECK de horas
    coherentes (`closed` sin horas o apertura con `open_time < close_time`).
  - Dominio de calendario en `server/calendar/`: horario base + excepción,
    fechas de negocio reales y conversión hora de pared `America/Guayaquil` →
    UTC (`Intl`), sin comparar strings de fecha en la lógica de negocio.
  - Admin: `GET/POST/PATCH/DELETE /api/admin/calendar-exceptions`. Al crear,
    editar o borrar se valida el horario resultante contra citas `CONFIRMED`;
    si quedan citas fuera/cerradas → **409** con `error.details` (lista). La
    fecha es única (`CALENDAR_EXCEPTION_EXISTS`) y no se puede duplicar.
  - Bloqueos: `GET/POST/PATCH/DELETE /api/blocks` con `requireRole("BARBER",
    "ADMIN")`; el `BARBER` solo gestiona los suyos y el `ADMIN` cualquiera.
    Un `BARBER` no puede crear/editar bloqueos de otro (se fuerza su propio id).
    Bloqueo que pisa una cita `CONFIRMED` → **409** con la lista.
  - Serialización con `pg_advisory_xact_lock` vía `server/shared/locks.ts`
    (`barber:<id>` para bloqueos, `date:<YYYY-MM-DD>` para excepciones), en la
    misma transacción que la validación y la escritura (ADR-0005).
  - DTOs de calendario y bloqueos en `shared/contracts.ts`; routers montados en
    `server/app.ts`.
- Pruebas: `typecheck`, `lint`, `format:check`, `npm test` **43/43** y
  `npm run test:int` **43/43** contra PostgreSQL real. Cobertura nueva:
  resolución de horario/fechas/TZ, CRUD de excepciones y bloqueos, ownership
  barbero/admin, RBAC cliente/anónimo, rechazo 409 con lista de citas,
  contigüidad permitida y bloqueo/actualización idempotente/404. Migraciones
  aplicadas desde una BD vacía (`barberia_migcheck`) y constraints verificados.
- Decisiones: **B4 resuelta** (barbero gestiona sus bloqueos y admin cualquiera,
  sin restricción pasado/futuro; motivo opcional; sin buffer adicional para el
  bloqueo, pero se respeta el `blocked_until` de la cita). Nueva **ADR-0005**
  (serialización app-level con advisory locks) y ADR-0002 intacto.
- Pendiente / siguiente: **INC-07** (motor de disponibilidad puro). INC-09/10
  deberán reutilizar `lockBarber`/`lockDate` al revalidar contra citas.

### 2026-12-11 — INC-06 commiteado con CI en verde + pase documental
- Incremento: INC-06 (cierre) y planificación
- Hecho: commit `d577b1d` con INC-06 (calendario, feriados y bloqueos) y push a
  `main`; CI `barberia-ci` en verde (run `48816099824`, unitarios e integración
  contra PostgreSQL incluidos). Pase documental: INC-16 apunta a ADRs
  0001–0005; ADR-0001/0002 referencian ADR-0005; `blocks` añadido a la lista de
  módulos de `AGENTS.md`; firma de INC-07 alineada con lo que recibe el motor
  (horario base, bloqueos y ventana de reserva); deuda temporal documentada
  (`blocks`→`users`, `calendar`→`appointments` hasta que existan esos módulos).
- Pruebas: local `typecheck`, `lint`, 43 unitarios, `format:check` y `build`;
  integración en CI (Docker no disponible en la sesión local).
- Pendiente / siguiente: definir anticipación mínima, horizonte máximo y A4;
  decidir dónde se expone el listado de barberos activos (A2). INC-07 aún no
  iniciado.
- Decisiones nuevas: ninguna que requiera ADR.

### 2026-12-11 — Parche de integridad de INC-06 (previo a INC-07)
- Incremento: INC-06 (parche de corrección; sin abrir INC-07)
- Hecho:
  - **Lost update corregido** en `PATCH /api/blocks/:id` y
    `PATCH /api/admin/calendar-exceptions/:id`: el registro se relee dentro de
    la transacción después del `pg_advisory_xact_lock` y los campos se
    recalculan desde esa lectura fresca.
  - **Timestamps sin ambigüedad:** los bloqueos exigen ISO 8601 con offset
    explícito (`Z` o `±HH:MM`); se rechazan fechas sin zona y solo-fecha.
  - **Formato `HH:MM` en BD:** migración
    `20261211130000_calendar_blocks_hardening` con CHECK
    `^([01][0-9]|2[0-3]):[0-5][0-9]$` sobre `open_time`/`close_time`.
  - **PATCH estricto:** campos desconocidos o no editables → 400 (`.strict()`),
    en bloqueos y excepciones.
  - **Barbero inactivo:** crear bloqueo para un `User.status = INACTIVE` →
    409 `BARBER_INACTIVE` (sin escribir nada).
  - **ADR-0005:** documentado el orden canónico de locks (`barber:<id>` y luego
    `date:<YYYY-MM-DD>`) y el formato exacto de claves para INC-09/INC-10.
  - **Diferido:** paginación/filtros (INC-11), índices extra por `starts_at` y
    caché de `Intl.DateTimeFormat`.
- Pruebas: `typecheck`, `lint`, `format:check`, `npm test` **47/47** y
  `npm run test:int` **52/52** contra PostgreSQL real (migración nueva aplicada
  con `migrate deploy`). Cobertura nueva: PATCH concurrente en bloqueos y
  excepciones, timestamps con/sin offset, horas ambiguas a nivel API y BD,
  campos no editables, barbero inactivo y conflicto por `blocked_until`
  (buffer).
- Pendiente / siguiente: **INC-07** (motor de disponibilidad puro), aún sin
  abrir. Siguen pendientes A4 y los valores de la ventana de reserva.
- Decisiones nuevas: ADR-0005 ampliada (orden de locks); ninguna otra decisión
  que requiera ADR.

### 2026-12-11 — [Planificación: flujo multiagente (plantilla)]
- **Estado:** Hecho
- **Hecho:** Integración de la plantilla «Multi Agente» (pts. 2, 4, 5, 6) adaptada
  al proyecto, sin reemplazar `AGENTS.md` ni esta bitácora:
  - Agentes OpenCode en `.opencode/agents/`: `arquitecto.md` (solo lectura,
    `edit: deny`), `desarrollador.md` (Backend/Frontend; se llama así porque un
    agente `constructor` rompe el merge de config de OpenCode:
    `Attempted to assign to readonly property`, verificado) y
    `tester-auditor.md` (QA + Revisor Senior + Seguridad; permisos: solo escribe
    `*.test.ts(x)` y `docs/REVIEW_CURRENT.md`, nunca producción).
  - `docs/REVIEW_CURRENT.md`: handoff activo Tester/Auditor ↔ Constructor con la
    plantilla oficial (`C-*` bloqueantes, `M-*` mayores). La antigua
    `docs/review.md` (revisión cerrada de INC-05) se eliminó: su contenido ya
    estaba aplicado en código/tests o documentado en `BACKLOG.md`/`AGENTS.md`
    §7, sin nada pendiente que migrar al handoff activo.
  - Comandos del flujo de 4 pasos en `.opencode/commands/`
    (`/inc-construir`, `/inc-auditar`, `/inc-corregir`, `/inc-cerrar`) y
    `opencode.json` mínimo (`instructions: AGENTS.md + PROGRESS.md`,
    `default_agent: desarrollador`, sin modelo fijado).
  - `AGENTS.md` §10 (roles, tabla de permisos y flujo) y ajustes en §2/§3/§5/§8;
    `docs/BACKLOG.md` registra el flujo en «Decisiones de proceso»; la plantilla
    de entrada de este archivo se alinea al pto. 6 (entradas antiguas intactas).
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check` y
  `npm test` (43/43) en verde; `opencode agent list` carga los tres agentes
  (exit 0). `test:int` no ejecutado (sin cambios de código de producción).
- **Pendiente / siguiente:** **INC-07** (motor de disponibilidad) — antes,
  definir anticipación mínima, horizonte máximo y A4 (`starts_at` vs
  `blocked_until`).
- **Decisiones nuevas:** ninguna que requiera ADR (es proceso de trabajo, no
  arquitectura de runtime); documentada en `AGENTS.md` §10.

### 2026-12-11 — [INC-07: Motor de disponibilidad (dominio puro)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-11)
- **Hecho:**
  - Ventana de reserva en config con defaults aprobados: `bookingWindow`
    (`minLeadMinutes: 60`, `horizonDays: 30`), leída de
    `BOOKING_MIN_LEAD_MINUTES` / `BOOKING_HORIZON_DAYS`; se rechaza
    `minLeadMinutes > horizonDays * 1440`. `.env.example` y `docker-compose.yml`
    actualizados con ambas variables.
  - `businessDateInTimeZone(instant, timeZone)` en `server/calendar/` para
    obtener la fecha de negocio (`YYYY-MM-DD`) de un instante en la zona del
    negocio (Guayaquil).
  - Motor puro en `server/availability/availability.ts`:
    `getAvailableSlots(params)` genera una rejilla de inicios cada 15 min
    anclada a `openTime` (o a la apertura de la excepción), con `now` inyectado,
    citas activas (`status <> 'CANCELLED'`), bloqueos del barbero, buffer que
    debe caber antes del cierre, anticipación inclusiva y horizonte por día de
    negocio (+30 incluido, +31 excluido, evaluado sobre `startsAt`). Devuelve
    `{ startsAt, endsAt, blockedUntil }` por slot.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check` y
  `npm test` (**62/62**) en verde. `test:int` no aplica (INC-07 es dominio puro
  sin BD).
- **Pendiente / siguiente:** revisión cruzada (`/inc-auditar INC-07`); después,
  **INC-08** (endpoint de disponibilidad) para conectar el motor a datos reales.
- **Decisiones nuevas:** **A4 resuelta** (horizonte sobre `startsAt` comparando
  fecha de negocio con `now + 30 días`; `blocked_until` solo contra el cierre).
  Sin ADR nuevo.

### 2026-12-11 — [INC-08: Endpoint de disponibilidad y listado de barberos]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-11)
- **Hecho:**
  - **Cierre de INC-07:** revisión cruzada aprobada; se corrigieron M-01..M-04
    (estado de cita derivado de Prisma, validación de fecha de negocio, variables
    vacías → defaults y guardas de duración/buffer) y M-05 se trasladó a INC-08.
    `docs/REVIEW_CURRENT.md` se limpió a plantilla sin revisión activa.
  - **Rate limit de lectura:** `rateLimit.read` (`max: 60`, `windowMs: 60_000`
    por IP) con `RATE_LIMIT_READ_MAX` / `RATE_LIMIT_READ_WINDOW_MS`;
    middleware de 429 (`RATE_LIMITED` + `Retry-After`) e inyección de
    `readRateLimit?` en `CreateAppOptions` para pruebas.
  - **Contratos/borde:** `BarberDto`/`BarberListResponse` y
    `AvailabilitySlotDto`/`AvailabilityResponse` en `shared/contracts.ts`;
    `validateQuery` (Zod, guarda en `res.locals.query`) y
    `availabilityQuerySchema` (`barberId`, `serviceId`, `date` real).
  - **`GET /api/barbers` público:** devuelve `{ id, name }` solo de `BARBER`
    con `User.status = ACTIVE`, ordenado por nombre.
  - **`GET /api/availability` público:** resuelve barbero activo y servicio
    activo (inexistente/inactivo → 404), carga la excepción del día, las citas
    no canceladas y los bloqueos **del barbero consultado** y delega en
    `getAvailableSlots`; día cerrado o sin cupo → 200 `{ slots: [] }`. Accesos
    a datos encapsulados por módulo (`users`, `services`, `calendar`, `blocks`)
    sin ampliar la deuda temporal documentada.
  - Nuevo módulo `server/users/` (`listActiveBarbers`, `findActiveBarber`,
    `findBarberAccount`); `blocks` migra su lectura de la tabla `users` a esa
    interfaz pública (AGENTS §6).
  - `.env.example` y `docker-compose.yml` documentan las variables de rate
    limit de lectura.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test` (**85/85**, 12 archivos) y `npm run test:int` (**64/64**, 7
  archivos) contra PostgreSQL real; `npm run build` en verde. Cobertura nueva:
  listado de barberos activos, 400/404/200 vacío, día cerrado, apertura
  especial, ocupación por cita/bloqueo, anti-IDOR cruzado entre dos barberos,
  `CANCELLED` no ocupa, fecha pasada/fuera de horizonte → vacío y 429 con
  límite inyectado.
- **Pendiente / siguiente:** **INC-09** (reserva de cita con concurrencia e
  idempotencia), aún sin iniciar. `M-01` y `M-02` de la revisión quedaron
  aceptados como diferidos no bloqueantes.
- **Decisiones nuevas:** ninguna que requiera ADR; se mantiene ADR-0002
  (exclusión) y ADR-0005 (locks). La ventana de lectura (60/min por IP) es
  configuración operativa.

### 2026-12-11 — [INC-09: Reserva de cita (implementación)]
- **Estado:** En curso (implementado; pendiente de revisión cruzada)
- **Hecho:**
  - `POST /api/appointments` con `requireRole("CLIENT")`; `clientId` siempre de
    la sesión y body `.strict()` (un `clientId` en payload → 400).
  - Validación Zod de `startsAt` ISO 8601 con offset y de `Idempotency-Key`
    opcional (trim, 1–128 caracteres). Respuestas 201 (crea) / 200 (replay).
  - Idempotencia persistida en `appointments.idempotency_key` /
    `idempotency_hash` con unique `(client_id, idempotency_key)` y CHECK de
    pareja + formato SHA-256; hash canónico de
    `{barberId, serviceId, startsAt.toISOString()}`. Replay devuelve el estado
    actual (incluido `CANCELLED`) antes de revalidar; misma clave con payload
    distinto → 409 `IDEMPOTENCY_CONFLICT`; 400/404/409 no consumen la clave.
  - Transacción con `lockBarber` → `lockDate` (ADR-0005), lecturas con `tx`,
    reutilización de `getAvailableSlots`, snapshots `durationMin`/`priceCents` y
    cálculo de `endsAt`/`blockedUntil`. Conflicto de disponibilidad y violación
    de exclusión (`23P01`/`appointments_no_overlap`) → 409
    `SLOT_UNAVAILABLE`; `P2002` de idempotencia se resuelve como replay o 409.
  - Nuevo módulo `server/appointments/` (`routes`, `schemas`, `queries`,
    `idempotency`). `calendar` deja de leer la tabla `appointments`: ahora usa
    la interfaz pública de `appointments` (AGENTS §6); `services` y `blocks`
    aceptan el cliente de transacción en sus lecturas.
  - Migración `20261211140000_appointment_idempotency` (columnas, unique y
    CHECK) aplicada desde cero en una BD temporal sin diferencias.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test` (**92/92**, 13 archivos), `npm run test:int` (**76/76**, 8
  archivos) contra PostgreSQL real y `npm run build` en verde. Cobertura nueva:
  hash/validación unitaria; 201 con snapshots; 400 por `clientId`/`startsAt`/
  clave inválida; 401/403; 404 barbero/servicio inactivo; 409 fuera de rejilla,
  solape y bloqueo; idempotencia (replay, conflicto de payload, no consumo tras
  404/409, replay tras `CANCELLED`); concurrencia de slot e idempotente.
- **Pendiente / siguiente:** revisión cruzada (`/inc-auditar INC-09`); después,
  **INC-10** (cancelación y transiciones de estado). Rate limit de escritura
  sigue diferido a INC-15.
- **Decisiones nuevas:** ninguna que requiera ADR; se mantienen ADR-0002 y
  ADR-0005. La forma de persistir idempotencia (columnas + unique) es detalle de
  implementación.

### 2026-12-12 — [INC-10: Cancelación y transiciones de estado (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-12)
- **Hecho:** decisiones pendientes fijadas y volcadas al backlog antes de abrir
  el incremento:
  - **B6:** reasignación solo por `ADMIN` sobre citas `CONFIRMED` futuras
    (`starts_at > now`) hacia barbero `ACTIVE`; sin `reassigned_from` ni
    migración nueva en el MVP (rastro vía `updatedAt` + nuevo `barberId`). Con
    dos barberos, locks ordenados lexicográficamente antes de `lockDate`
    (orden canónico de ADR-0005).
  - **B7:** cita pasada desatendida se cierra manualmente como `NO_SHOW`,
    nunca `CANCELLED`; `CANCELLED` terminal y único estado que libera cupo.
  - `docs/BACKLOG.md`: INC-10 marcado `En curso`, decisiones resueltas y alcance
    de implementación detallado (dominio puro, schemas `.strict()`, queries
    condicionales con `updateMany`, cuatro endpoints y política de errores).
  - Código: `server/appointments/status.ts` (máquina de estados, ventana
    inclusiva, reglas de cierre y de reasignación futura), schemas estrictos de
    `cancel`/`close`/`reopen`/`reassign`, contratos de request en
    `shared/contracts.ts`, queries condicionales con `updateMany` y los cuatro
    endpoints en `server/appointments/routes.ts`. Todas las transacciones toman
    `lockBarber`/`lockDate` en orden canónico; la reasignación ordena los dos
    lock de barbero lexicográficamente, revalida bloqueos/solapes del destino y
    traduce `23P01` a 409. Sin migración nueva (B6).
  - Tests nuevos: `status.test.ts` y `schemas.test.ts` (U) y
    `transitions.int.test.ts` (I/C/S: RBAC, IDOR, CSRF, ventana, cierres,
    reversión, reasignación con choque/bloqueo y carrera cancelar-vs-reservar).
- **Revisión cruzada:** aprobada por el Tester/Auditor (0 hallazgos `C-*`). El
  humano aceptó **`M-01..M-05` como diferidos/no bloqueantes**: POST sin body en
  `cancel`/`reopen` (400), relectura de `cancel` sin revalidar propiedad, locks
  derivados de la fila previa a la transacción, id de ruta validado sin Zod y
  `occupiesSlot` sin uso productivo. El auditor añadió 8 pruebas I/C/S
  (carreras de cierre y reasignación, CSRF en las cuatro rutas, cliente
  `INACTIVE`, mass-assignment, contrato sin body, `reopen` sin liberar cupo y
  disponibilidad extremo a extremo tras `CANCELLED`).
- **Pruebas:** re-ejecutadas al cerrar: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test` (**106/106**, 15 archivos),
  `npm run test:int` (**107/107**, 9 archivos) contra PostgreSQL real y
  `npm run build`, todas en verde. Sin migraciones nuevas (5 aplicadas, sin
  cambios ni pendientes). Se corrigió una colisión de prefijo de teléfonos entre
  `auth.int.test.ts` y `availability.int.test.ts` (ambos usaban `+5939...`) que
  hacía flaky la suite en paralelo; el de availability pasa a `+59394...`.
  Cambio solo de test, sin impacto en producción.
- **Cierre:** `docs/BACKLOG.md` → INC-10 `Hecho`; ADR-0005 (checklist de locks
  de INC-09/INC-10 y test de concurrencia bloqueo-vs-reserva) y ADR-0002
  (concurrencia/23P01) marcados; `docs/REVIEW_CURRENT.md` limpio (plantilla sin
  revisión activa). Commit del incremento realizado a petición del humano.
- **Pendiente / siguiente:** **INC-11** (consultas: mis citas / agenda /
  listados), con **B8 resuelto** por el humano (`ends_at <= now` para
  "vencida/pendiente de cierre").
- **Decisiones nuevas:** B6 y B7 resueltas (ver `docs/BACKLOG.md` INC-10); sin
  ADR nuevo — se mantienen ADR-0002 (solo `CANCELLED` libera) y ADR-0005
  (orden de locks), cuyos checklists se actualizan.

### 2026-12-11 — [INC-09: Reserva de cita (concurrencia e idempotencia)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-11)
- **Hecho:**
  - Cierre formal de **INC-09** tras revisión cruzada aprobada (0 `C-*`, 0 `M-*`
    bloqueantes).
  - Pruebas ampliadas en `server/appointments/idempotency.test.ts` y
    `server/appointments/appointments.int.test.ts` (RBAC `ADMIN`/CSRF/cliente
    `INACTIVE`, inmutabilidad de snapshots, DTO exacto, bordes de buffer y
    ventana, feriados/aperturas, reutilización de citas `CANCELLED`, aislamiento
    de `Idempotency-Key` por cliente y colisión concurrente `P2002` → `409`).
  - Aislamiento del prefijo de usuarios en `appointments.int.test.ts` (`itbk_`)
    para evitar colisiones en paralelo con `ita_` (`LIKE 'ita_%'`).
  - `docs/REVIEW_CURRENT.md` limpiado a plantilla sin revisión activa y
    `docs/BACKLOG.md` actualizado a `Hecho`.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test` (**93/93**, 13 archivos), `npm run test:int` (**81/81**, 8 archivos)
  contra PostgreSQL real y `npm run build` en verde.
- **Pendiente / siguiente:** **INC-10** (cancelación y transiciones de estado);
  antes de implementar, validar decisiones pendientes **B6** y **B7** y
  consistencia arquitectónica.
- **Decisiones nuevas:** ninguna nueva; ADR-0002 actualizado en seguimiento.

### 2026-12-12 — [INC-11: Consultas: mis citas / agenda / listados (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-12)
- **Hecho:** decisión pendiente fijada por el humano y alcance volcado al backlog
  antes de abrir el incremento:
  - **B8:** "vencida / pendiente de cierre" se evalúa con `ends_at <= now` (sin
    huecos por buffer); `NO_SHOW` sigue desde `starts_at`, `COMPLETED` desde
    `ends_at` y el cierre es manual (sin cron).
  - Lecturas por día de negocio (`businessDayRange` en `America/Guayaquil`),
    estado, `pendingClose` (solo `ADMIN`) y paginación `limit` 50/100 + `offset`.
  - Queries con propiedad (`findForClient`, `findForBarber`, `findAllForAdmin`),
    IDOR en lectura → 404, roles no autorizados → 403 y DTO sin
    `cancellationReason`.
  - Código: DTOs de paginación en `shared/contracts.ts`, schemas estrictos de
    query y de id de ruta, `validateParams` en `server/shared/validation.ts`,
    constructor puro del `where`, queries con propiedad y endpoints
    `GET /api/appointments` y `GET /api/appointments/:id`.
  - Tests nuevos: `list.test.ts` (U del constructor del `where`), ampliación de
    `schemas.test.ts` (U de query/id) y `queries.int.test.ts` (I/C/S de
    listados, filtros, paginación, IDOR, RBAC y DTO sin motivo).
- **Correcciones de revisión:** **M-01** (desempate por `id` en el `orderBy` de
  listados, con prueba de paginación sin duplicados sobre un empate) y **M-04**
  (regex `^[A-Za-z0-9_-]+$` en el id de ruta y `URIError` → 400 en
  `resolveError`; antes `a%00b`/`%FF` daban 500). El humano aceptó **M-02** y
  **M-03** como diferidos/no bloqueantes. El auditor añadió 2 U + 10 I/C/S
  (defaults y máximos de paginación, rango semiabierto, `pendingClose` con
  `blocked_until` en el futuro, inyección de filtros, cliente `INACTIVE`,
  override del `ADMIN`, `offset` no seguro, params malformados).
- **Pruebas:** re-ejecutadas al cerrar: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test` (**118/118**, 16 archivos),
  `npm run test:int` (**127/127**, 10 archivos) contra PostgreSQL real y
  `npm run build`, todas en verde. Sin migraciones nuevas (5 aplicadas).
  Los asertos globales de `ADMIN` se hicieron relativos a las citas propias
  porque los archivos de integración comparten la BD en paralelo.
- **Cierre:** `docs/BACKLOG.md` → INC-11 `Hecho`; `docs/REVIEW_CURRENT.md`
  limpio (plantilla sin revisión activa). Commit del incremento realizado a
  petición del humano.
- **Pendiente / siguiente:** **INC-12** (UI cliente), con **B2 resuelta** por el
  humano: sin `react-router` y sin `@playwright/test` (E2E en navegador real
  diferido; cobertura con tests de componentes y API).
- **Decisiones nuevas:** B8 y B2 resueltas (ver `docs/BACKLOG.md`); sin ADR
  nuevo — las lecturas no cambian ADR-0002 ni ADR-0005.

### 2026-12-12 — [INC-12: UI cliente (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-12)
- **Hecho:** decisión aprobada por el humano y lineamientos volcados al backlog
  antes de abrir el incremento:
  - **B2:** sin `react-router` (navegación por estado/vistas en React) y sin
    `@playwright/test`; E2E en navegador real diferido, cobertura con Vitest.
  - Proxy `/api` en Vite, `CreateAppointmentRequest`, bootstrap con `GET /api/me`,
    guarda de rol `CLIENT`, `Idempotency-Key` por intento (`crypto.randomUUID()`),
    body JSON explícito en cancelación, cruce con `/api/barbers` y
    `/api/services`, e `Intl` (`es-EC`, `America/Guayaquil`, USD).
  - Código: `client/src/api.ts` (cliente tipado con errores uniformes),
    `client/src/format.ts` (`Intl`), `client/src/App.tsx` (vistas por estado:
    autenticación, reserva y mis citas), `client/src/styles.css` responsive,
    proxy `/api` en `vite.config.mts` y contratos compartidos.
  - Tests: `client/src/api.test.ts` (fetch mockeado: bodies, Idempotency-Key,
    errores) y `client/src/format.test.ts` (`Intl` y fecha de negocio).
- **Correcciones de revisión:** **M-01** (mensajes por `error.code` en
  `client/src/errors.ts`, con texto según la operación), **M-03** (`onUnauthorized`
  en el cliente API: cualquier 401 limpia la sesión en la UI y vuelve al login)
  y **M-06** (`App.tsx` dividido en `components/Notice`, `views/AuthForm`,
  `views/Booking`, `views/MyAppointments` y `errors.ts`). El humano aceptó
  **M-02**, **M-04** y **M-05** como diferidos/no bloqueantes. El auditor añadió
  7 pruebas U (api/format/smoke SSR).
- **Pruebas:** re-ejecutadas al cerrar: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test` (**137/137**, 20 archivos — 118 servidor +
  19 cliente), `npm run test:int` (**127/127**, 10 archivos) contra PostgreSQL
  real y `npm run build`, todas en verde. Sin dependencias nuevas ni migración.
- **Cierre:** `docs/BACKLOG.md` → INC-12 `Hecho`; `docs/REVIEW_CURRENT.md`
  limpio (plantilla sin revisión activa). Commit del incremento realizado a
  petición del humano.
- **Pendiente / siguiente:** **INC-13** (UI barbero), con **B5 resuelta**
  (`NO_SHOW` desde `startsAt`, `COMPLETED` desde `endsAt`, servidor como verdad
  ante `409 CLOSE_TOO_EARLY`) y filtro de pendientes de cierre en cliente.
- **Decisiones nuevas:** B2 y B5 resueltas (ver `docs/BACKLOG.md`); sin ADR
  nuevo (decisiones de UI y dependencias de test, no de arquitectura de runtime).

### 2026-12-12 — [INC-13: UI barbero (implementación)]
- **Estado:** En curso (implementado; pendiente de revisión cruzada)
- **Hecho:** decisiones aprobadas por el humano y alcance volcado al backlog:
  - **B5:** `NO_SHOW` desde `startsAt`, `COMPLETED` desde `endsAt`; servidor como
    verdad ante `409 CLOSE_TOO_EARLY`.
  - Pendientes de cierre filtrados en cliente (`CONFIRMED` y `endsAt <= now`)
    sobre la agenda del barbero, sin tocar la API; riesgo de desfase de reloj
    documentado y `409` manejado refrescando.
  - Agenda por día, refresco por foco, botones deshabilitados en mutación,
    `BarberBlock` fuera de alcance y pruebas alineadas con B2.
  - Código: `client/src/api.ts` (agenda + close), `client/src/format.ts`
    (`shiftBusinessDate`), `client/src/agenda.ts` (filtro puro),
    `client/src/views/BarberAgenda.tsx` y `App.tsx` (ruta por rol `BARBER`).
    Los selectores CSS nuevos de la agenda quedan sin estilos propios (M-01
    diferido, aceptado por el humano el 2026-12-13).
- **Pruebas:** ejecutadas y en verde el 2026-12-13 (ver entrada siguiente):
  `typecheck`, `lint`, `format:check` y `npm test` 153/153; verificación manual
  contra la API real documentada en esa entrada.
- **Pendiente / siguiente:** handoff `/inc-auditar INC-13`; después, **INC-14**
  (UI admin).
- **Decisiones nuevas:** B5 y filtro de pendientes en cliente resueltos (ver
  `docs/BACKLOG.md` INC-13); sin ADR nuevo (decisión de UI).

### 2026-12-13 — [INC-13: UI barbero (listo para revisión cruzada)]
- **Estado:** En curso (implementación y verificaciones en verde; pendiente de
  `/inc-auditar INC-13`).
- **Hecho:**
  - **R-1 aceptado por el humano** y anotado en `docs/BACKLOG.md` INC-13: se
    conserva `Cliente {clientId.slice(0, 8)}` en la agenda del barbero para el
    MVP, sin añadir `clientName` a `AppointmentDto` ni modificar el backend.
  - `App.tsx`: ruta `BARBER` montada **antes** del flujo de cliente, con
    topbar (nombre + logout) y agenda propia, sin tabs de reserva ni acciones
    de admin. Se extrajo `AppContent` (presentacional) para verificar cada
    ruta de rol por SSR; `App` solo orquesta la sesión y el estado.
  - `BarberAgenda.tsx`: **todos** los botones de cierre se deshabilitan mientras
    hay cualquier mutación en curso (`busyId !== null`); el selector **ignora
    `date` vacío** para no caer en 1970; `reload()` usa un contador de secuencia
    (`useRef`) y descarta respuestas tardías solapadas (foco, cambio de día,
    mutaciones).
  - Tests nuevos: `client/src/agenda.test.ts` (7 U: bordes de `startsAt`/
    `endsAt`, estados y B8), `api.test.ts` (+3: `agenda` con `limit=100`,
    `encodeURIComponent` en `closeAppointment` y 409 `CLOSE_TOO_EARLY`),
    `format.test.ts` (+3: `shiftBusinessDate` mes/año/bisiesto) y
    `App.test.tsx` (+3 smoke: ruta `BARBER` con logout y sin tabs, regresión
    `CLIENT`, admin sin agenda del barbero).
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check` y
  `npm test` (**153/153**, 21 archivos) en verde. `test:int` no ejecutado:
  INC-13 es solo cliente y no tocó BD ni lógica del servidor (la API real se
  verificó manualmente, abajo). Sin dependencias nuevas ni migraciones.
- **Verificación manual contra la API real:** `docker compose up -d db` +
  `db:deploy` (5 migraciones, sin pendientes) + `db:seed`, servidor
  `dev:server` en `:3000`. Con `curl`: `GET /health` 200; login de `barbero1`
  200 y `GET /api/me` → rol `BARBER`; `GET /api/services` 200;
  `GET /api/appointments?date=…&limit=100` 200 (agenda vacía); reserva real
  desde `cliente1` → 201 con snapshots; la agenda de `barbero1` muestra su cita
  y la de `barbero2` queda vacía (IDOR en lectura); cerrar cita futura propia →
  **409 `CLOSE_TOO_EARLY`**; cerrar cita ajena → **404 `NOT_FOUND`**; cita
  pasada insertada como fixture → cierre `COMPLETED` **200** y la agenda
  refleja el estado nuevo. Infra bajada con `docker compose down -v`.
- **Pendiente / siguiente:** handoff `/inc-auditar INC-13`; después, **INC-14**
  (UI admin).
- **Decisiones nuevas:** R-1 (identificador truncado en la agenda del barbero)
  anotada en el backlog; B5 y filtro de pendientes en cliente ya registrados.
  Sin ADR nuevo (decisiones de UI, sin cambios de arquitectura de runtime).

### 2026-12-13 — [INC-13: UI barbero (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-13)
- **Hecho:**
  - Revisión del Tester/Auditor: **0 hallazgos `C-*`**, `M-01`..`M-08`
    recomendados. El humano los aceptó **todos como diferidos/no bloqueantes**
    para no frenar el avance: CSS propio de la agenda, `now` con tick periódico,
    carrera cambio-de-día durante un cierre, recarga fallida tras cierre
    exitoso, texto del estado vacío con el filtro activo, nombre de servicio
    desactivado, `aria-label` del input de fecha y validación de entrada de
    `shiftBusinessDate`.
  - El auditor añadió 7 pruebas: `errors.test.ts` (códigos de conflicto),
    `format.test.ts` y `agenda.test.ts` (bordes y `NaN`), `App.test.tsx`
    (sesión anónima y roles no barbero) y `views/BarberAgenda.test.tsx`
    (smoke SSR con reloj fijo y matriz negativa de acciones de admin).
  - Cierre documental: `docs/BACKLOG.md` → INC-13 `Hecho`;
    `docs/REVIEW_CURRENT.md` limpio (plantilla sin revisión activa);
    `AGENTS.md` §2 actualizado (INC-01..INC-13 completados, siguiente INC-14).
    Sin ADR nuevo (no cambió ninguna decisión de arquitectura de runtime).
- **Pruebas:** re-ejecutadas al cerrar: `npm run typecheck`, `npm run lint`,
  `npm run format:check` y `npm test` (**160/160**, 22 archivos) en verde. El
  auditor reportó además `npm run test:int` **127/127** (PostgreSQL real) y
  `npm run build` OK. Sin dependencias nuevas ni migraciones.
- **Pendiente / siguiente:** **INC-14** (UI admin), aún sin abrir.
- **Decisiones nuevas:** `M-01`..`M-08` aceptados como diferidos (ver arriba);
  R-1, B5 y B8 ya registrados. Sin ADR nuevo.

### 2026-12-13 — [INC-14: decisiones fijadas (incremento sigue Pendiente)]
- **Estado:** Pendiente (INC-14 no se abre hasta completar el cierre de INC-13,
  ya cerrado y commiteado en `84b708c`).
- **Hecho:** decisiones asentadas en `docs/BACKLOG.md` INC-14, sin tocar código:
  - **D1:** backend mínimo admin para listar usuarios/staff y cambiar
    `User.status`, con `requireRole("ADMIN")` y Zod estricto; al desactivar se
    revocan sesiones; sin plugin `ban`; el admin no puede desactivarse a sí
    mismo.
  - **D2:** B2 se extiende a INC-14 (sin Playwright; unitarios/componentes +
    verificación manual contra la API real).
  - **D3:** identificadores truncados (`slice(0, 8)`) como fallback; sin tocar
    `AppointmentDto` ni queries ya cerradas.
  - **D4:** `datetime-local` convertido de hora de pared `America/Guayaquil` a
    ISO con offset explícito; filtro de bloqueos en cliente sobre
    `GET /api/blocks`.
  - **D5:** cancelación con override, cierre, reapertura con `{}` explícito y
    reasignación de `CONFIRMED` futuras a barbero `ACTIVE` distinto.
  - **D6:** preservar y mostrar `error.details` en `ApiClientError`/UI ante 409.
- **Pruebas:** no aplica (solo documentación). INC-13 quedó en verde con
  **160/160** y commit `84b708c`.
- **Pendiente / siguiente:** abrir INC-14 con `/inc-construir INC-14`.
- **Decisiones nuevas:** D1..D6 (ver `docs/BACKLOG.md` INC-14); sin ADR nuevo
  (D1 confirma la fuente de verdad ya documentada, `User.status`).

### 2026-12-13 — [INC-14: UI admin (inicio de implementación)]
- **Estado:** En curso
- **Hecho:** incremento abierto tras el cierre de INC-13 (`84b708c`); se
  implementan las decisiones D1..D6 asentadas en el backlog: backend mínimo de
  staff, panel admin (servicios, calendario, bloqueos, agenda global) y
  preservación de `error.details` en la UI.
- **Pruebas (2026-12-13):** `typecheck`, `lint`, `format:check`, `npm test`
  (**176/176**, 24 archivos) y `npm run build` en verde; `npm run test:int`
  (**133/133**, 11 archivos) contra PostgreSQL real con las 5 migraciones
  aplicadas desde cero. Sin dependencias nuevas ni migraciones nuevas.
- **Verificación manual contra la API real:** `docker compose up -d db` +
  `db:seed`, servidor construido (`node dist/server/index.js`) en `:3000`. Con
  `curl`: login `admin` 200 y `/api/me` → `ADMIN`; `GET /api/admin/users` 200
  (DTO sin email/`banned`); login `barbero1` 200; `PATCH` a `INACTIVE` → 200 y
  su `/api/me` y login pasan a 401; reactivación → 200 y login 200;
  auto-desactivación del admin → 403 `FORBIDDEN`. Reserva real desde
  `cliente1` 201 y bloqueo del admin sobre ese rango → **409
  `APPOINTMENT_CONFLICT` con `error.details`**. Reasignación a otro barbero
  activo → 200 y cancelación con override → 200 `CANCELLED`. Infra bajada con
  `docker compose down -v`.
- **Código añadido:** `server/admin/` (schemas + router), ampliación de la
  interfaz pública de `users` (solo lectura/escritura de cuentas) y su montaje
  en `app.ts`; `shared/contracts.ts` (DTO de staff y bodies admin);
  `client/src/api.ts` (`error.details`, endpoints admin y 204 sin cuerpo);
  `client/src/format.ts` (D4), `errors.ts`/`Notice.tsx` (D6),
  `client/src/views/admin/` (5 vistas + smoke) y ruta `ADMIN` en `App.tsx`.
- **Pendiente / siguiente:** handoff `/inc-auditar INC-14`; después, cierre
  formal del incremento.
- **Decisiones nuevas:** ninguna (se ejecutan D1..D6 ya registradas); sin ADR
  nuevo (D1 usa la fuente de verdad existente).

### 2026-12-13 — [INC-14: corrección de C-01 y cierre de revisión]
- **Estado:** En curso (corrección aplicada; listo para `/inc-cerrar INC-14`).
- **Hecho:**
  - **`C-01` corregido:** `client/src/format.ts` valida la fecha de negocio;
    `businessDayUtcRange` devuelve `null` y `blocksForBusinessDate` devuelve
    `[]` ante `date` vacío o inválido, sin lanzar `RangeError` durante el
    render. `client/src/views/admin/BlocksPanel.tsx` ignora el valor vacío en
    el `onChange` del input de fecha (mismo patrón que `BarberAgenda`), doble
    capa de defensa. El test de regresión `[C-01]` pasa.
  - El humano aceptó **`M-01`..`M-09` como diferidos/no bloqueantes** para no
    frenar el MVP: select de barbero editable al editar bloqueo, fallo de
    recarga tras mutación exitosa, offset fijo `-05:00` vs `Intl`, fechas
    imposibles normalizadas, años < 100 en `shiftBusinessDate`, acciones de
    agenda mostradas siempre, bloqueos sin paginación, formularios perdidos al
    cambiar de pestaña y destino de reasignación *stale*. Detalle en
    `docs/BACKLOG.md` INC-14 y en el reporte del auditor.
  - No se tocó `docs/REVIEW_CURRENT.md`: es el handoff del Tester/Auditor y se
    limpia en el cierre formal del incremento.
- **Pruebas:** `npm test` **183/183** (24 archivos, incluye `[C-01]` verde),
  `npm run test:int` **135/135** (11 archivos, PostgreSQL real con 5
  migraciones aplicadas desde cero), `npm run typecheck`, `npm run lint`,
  `npm run format:check` y `npm run build`, todas en verde. Sin dependencias
  nuevas ni migraciones.
- **Pendiente / siguiente:** `/inc-cerrar INC-14` (marcar `Hecho`, limpiar
  `docs/REVIEW_CURRENT.md` y verificar DoD). No se ha commiteado nada en esta
  corrección.
- **Decisiones nuevas:** `M-01`..`M-09` aceptados como diferidos (ver arriba);
  sin ADR nuevo (la corrección de `C-01` no cambia decisiones de arquitectura).

### 2026-12-13 — [INC-14: UI admin (cierre)]
- **Estado:** Hecho (revisión cruzada cerrada el 2026-12-13)
- **Hecho:**
  - Revisión del Tester/Auditor: 1 hallazgo `C-01` (crash al limpiar la fecha
    en Bloqueos) **corregido** y `M-01`..`M-09` **aceptados por el humano como
    diferidos/no bloqueantes** para mantener acotado el MVP. El auditor añadió
    9 pruebas (7 unitarias + 2 de integración), incluida la regresión `[C-01]`.
  - Backend mínimo de staff (D1) con `requireRole("ADMIN")` y Zod estricto,
    `User.status` como fuente de verdad, revocación de sesiones al desactivar
    y bloqueo de auto-desactivación; panel admin con staff, servicios,
    calendario, bloqueos y agenda global (D3–D5); `error.details` preservado y
    mostrado ante 409 (D6). Sin Playwright (D2).
  - Cierre documental: `docs/BACKLOG.md` → INC-14 `Hecho`;
    `docs/REVIEW_CURRENT.md` limpio (plantilla sin revisión activa);
    `AGENTS.md` §2 actualizado (INC-01..INC-14 completados, siguiente INC-15).
    Sin ADR nuevo: D1 confirma la fuente de verdad ya documentada
    (`User.status`) y el resto son decisiones de UI.
- **Pruebas:** re-ejecutadas al cerrar: `npm run typecheck`, `npm run lint`,
  `npm run format:check`, `npm test` (**183/183**, 24 archivos) y
  `npm run build`, todas en verde; `npm run test:int` **135/135** (11 archivos,
  PostgreSQL real, 5 migraciones aplicadas desde cero). Sin dependencias
  nuevas ni migraciones. Verificación manual contra la API real registrada en
  la entrada de implementación de este incremento.
- **Pendiente / siguiente:** **INC-15** (endurecimiento de seguridad), aún sin
  abrir.
- **Decisiones nuevas:** `M-01`..`M-09` diferidos (ver arriba); sin ADR nuevo.

### 2026-12-13 — [INC-15: decisiones asentadas (incremento sigue Pendiente)]
- **Estado:** Pendiente (INC-15 no se abre; solo se asientan decisiones y se
  audita el estado actual tras el cierre de INC-14 en `136e546`).
- **Hecho:**
  - **S1:** rate limits de escrituras por usuario autenticado con
    `InMemoryRateLimiter` configurable, enfoque en memoria por instancia, y
    cobertura de rutas públicas faltantes (`GET /api/services`).
  - **S2:** vulnerabilidades del CLI de Prisma aceptadas como riesgo post-MVP;
    sin salto a Prisma 7 durante el cierre del MVP.
  - **S3:** cabeceras `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
    `CSP` compatible con la SPA y `HSTS` solo en HTTPS; validación en config
    de `BETTER_AUTH_URL` HTTPS y `TRUSTED_ORIGINS` sin localhost en producción;
    hardening de red/compose diferido a INC-16.
  - **S4:** checklist permanente creado en `docs/SECURITY.md`; auditoría de
    `/api/auth/*` frente a `User.status` con tres hallazgos (F-1: sesiones
    activas si el estado cambia sin revocar; F-2: endpoints `admin/*` del
    plugin más allá del MVP y sin gate de `User.status`; F-3: `get-session`
    expone email sintético y teléfono), con acciones a ejecutar en INC-15.
    F-3 queda **sin decidir** a la espera de aprobación humana.
  - Verificado en la auditoría: login y `/api/me` rechazan `INACTIVE`; la baja
    por API revoca sesiones (`get-session` → `null`); `admin/list-users`
    200 para ADMIN / 403 para BARBER; sin secretos ni PII en logs.
- **Pruebas:** sin cambios de código; verificaciones de la línea base en verde:
  `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`
  (**183/183**, 24 archivos) y `npm run test:int` (**135/135**, 11 archivos,
  PostgreSQL real con 5 migraciones desde cero). Sin dependencias nuevas.
- **Pendiente / siguiente:** abrir INC-15 para implementar S1, S3, F-1/F-2 y
  resolver F-3 con el humano; INC-16 documentará S2 y el hardening de red.
- **Decisiones nuevas:** S1..S4 (ver `docs/BACKLOG.md` INC-15 y
  `docs/SECURITY.md`); sin ADR nuevo (aún no hay cambios de arquitectura).

### 2026-12-13 — [INC-15: endurecimiento de seguridad (inicio)]
- **Estado:** En curso
- **Hecho:** incremento abierto con las decisiones aprobadas por el humano:
  **F-1** (rechazar sesiones `INACTIVE` en `/api/auth/*`), **F-2** (bloquear
  endpoints admin no deseados del plugin de Better Auth), **F-3** (aceptar
  documentadamente el payload de `get-session`, sin tocarlo), **S1** (rate
  limit de escrituras por usuario y cobertura de lectura pública) y **S3**
  (cabeceras de seguridad y validación estricta de entorno en producción).
- **Pruebas:** pendientes al cierre del incremento.
- **Pendiente / siguiente:** terminar INC-15; después, revisión cruzada
  (`/inc-auditar INC-15`).
- **Decisiones nuevas:** ninguna (se ejecutan S1/S3 y F-1/F-2/F-3 ya
  registradas).

### 2026-12-15 — [INC-15: lista blanca de `/api/auth/*` y sincronización documental]
- **Estado:** En curso (implementado, pendiente de `test:int` y revisión cruzada)
- **Hecho:**
  - Trazabilidad: la primera parte del código de INC-15 quedó commiteada en
    `3b26dcd` (`docs: add BarberApp README`, junto con archivos ajenos). Para
    la auditoría usar `git show 3b26dcd -- barberia/` más los cambios actuales
    del árbol de trabajo.
  - **Q1 / F-4:** `restrictAuthEndpoints()` reemplaza `blockAuthAdminEndpoints()`
    en `server/auth/session.ts` y `server/app.ts` aplicando una lista blanca
    HTTP (`/api/auth/sign-out` y `/api/auth/get-session`); el resto responde
    403. `sign-out` queda exento de `rejectInactiveSession()` (H-2) para que un
    usuario `INACTIVE` pueda limpiar su cookie. ADR-0003 actualizado.
  - **Q2 / Q3:** asentados en `docs/BACKLOG.md` y `docs/SECURITY.md` (topes por
    cliente = rate limit de escrituras por usuario; un único bucket de
    escrituras configurable).
  - Documentación sincronizada: `AGENTS.md` §2, `docs/BACKLOG.md`,
    `docs/SECURITY.md`, `.opencode/agents/arquitecto.md` y
    `.opencode/commands/inc-auditar.md` (soporte para rango de commits).
- **Pruebas:** unitarias ampliadas en `server/auth/guards.test.ts` e
  integración ampliadas en `server/auth/auth-plugins.int.test.ts`; pendiente
  ejecutar `npm run test:int` con PostgreSQL en Docker.
- **Pendiente / siguiente:** levantar BD (`docker compose up -d db`), correr
  `npm run test:int`, ejecutar auditoría cruzada (`/inc-auditar INC-15`),
  corregir hallazgos si los hay y cerrar INC-15.
- **Decisiones nuevas:** Q1–Q3 aprobadas; ADR-0003 actualizado con la lista
  blanca HTTP de Better Auth.

### 2026-12-15 — [INC-15: endurecimiento de seguridad (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-15)
- **Hecho:**
  - Revisión cruzada independiente del Tester/Auditor sobre `3b26dcd` +
    cambios del árbol de trabajo: veredicto inicial `REQUIERE CORRECCIONES`
    (`C-01`, `M-01..M-05`), corregido y re-verificado con veredicto final
    **APROBADO** (`0` hallazgos `C-*` abiertos).
  - Correcciones cerradas: `C-01` (`AUTH_HTTP_ALLOWLIST` por método + ruta y
    exención solo de `POST /api/auth/sign-out`), `M-01` (`isHttpsUrl` y
    `!isLocalOrigin` en producción para `BETTER_AUTH_URL` y `TRUSTED_ORIGINS`),
    `M-02` (`originGuard` montado antes de `/api/auth/*splat`), `M-03` (cota
    `maxEntries = 10 000` y *throttling* de `prune` en `InMemoryRateLimiter`),
    `M-04` (regex `^[A-Za-z0-9_-]+$` en `availabilityQuerySchema` y redacción
    de `docs/SECURITY.md`) y `M-05` (aclaración de `docker-compose.yml` en
    `README.md`).
  - Residual aceptado explícitamente por el humano: parte secundaria de `M-03`
    (sin limitador secundario solo-IP en `POST /api/login` para el MVP; se
    mantiene `5/60 s` por `IP + identificador`).
  - Cierre documental: `docs/BACKLOG.md` → INC-15 `Hecho`; `docs/SECURITY.md`
    y `README.md` actualizados; `AGENTS.md` §2 actualizado (INC-01..INC-15
    completados, siguiente INC-16); `docs/adr/0003-autenticacion.md`
    actualizado con la lista blanca HTTP de Better Auth; `docs/REVIEW_CURRENT.md`
    limpio (plantilla sin revisión activa).
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test` (**197/197**, 25 archivos), `npm run test:int` (**153/153**, 12
  archivos sobre PostgreSQL real, 5 migraciones aplicadas desde cero) y
  `npm run build`, todas en verde. Sin dependencias nuevas ni migraciones.
- **Pendiente / siguiente:** **INC-16** (despliegue, backups y documentación).
  Resolver decisiones previas con el humano (VPS, dominio, object storage,
  retención de backups, admin inicial en producción y revisión S2).
- **Decisiones nuevas:** residual de `M-03` diferido por el humano; ADR-0003
  actualizado (sin ADR nuevo).

### 2026-12-15 — [INC-16: despliegue, backups y documentación (inicio)]
- **Estado:** En curso
- **Hecho:**
  - `barberia/` separado en su propio repositorio Git (`main` con historial
    completo INC-01..INC-15 extraído vía `git subtree split`) y workflow de CI
    migrado a `.github/workflows/ci.yml` (con `format:check`).
  - Decisiones P1–P5 asentadas en `docs/BACKLOG.md` con aprobación del humano:
    entorno local MVP primero (VPS/dominio parametrizables en `.env`), backups
    nocturnos con retención y scripts de restore probados, `Dockerfile` con
    `migrate deploy` en arranque + `USER node` + bootstrap admin dedicado
    (sin tocar cuentas existentes), `docker-compose.prod.yml` + `Caddyfile.prod`
    y mejoras de runtime (`express.static` antes del error handler, `/health`
    con chequeo de BD, shutdown ordenado).
- **Pruebas:** pendientes al finalizar la implementación.
- **Pendiente / siguiente:** implementar los cambios de INC-16, verificar suite,
  imagen Docker y drill real de backup/restore, y pasar revisión cruzada.
- **Decisiones nuevas:** P1–P5 (ver `docs/BACKLOG.md` INC-16).

### 2026-12-15 — [INC-16: despliegue, backups y documentación (cierre)]
- **Estado:** Hecho (revisión cruzada aprobada el 2026-12-15)
- **Hecho:**
  - Revisión cruzada independiente del Tester/Auditor: veredicto inicial
    `REQUIERE CORRECCIONES` (`C-01..C-03`, `M-01..M-05`), corregido por
    completo y re-verificado con veredicto final **APROBADO** (`0` hallazgos
    `C-*`, `0` hallazgos `M-*` abiertos).
  - Correcciones cerradas: `C-01` (`openssl rand -hex 32` URL-safe para
    `POSTGRES_PASSWORD` en `RUNBOOK.md` y `.env.prod.example`), `C-02`
    (checksum `.sha256` portable con basename en `backup.sh` y verificación por
    hash en `restore.sh`), `C-03` (`bootstrap-admin.ts` reutiliza
    `usernameSchema`), `M-01` (lectura segura de `.env` sin `source`), `M-02`
    (aserción `DO $$ ... RAISE EXCEPTION` si falta `appointments_no_overlap` en
    `restore.{sh,ps1}`), `M-03` (`Dockerfile` sin `chown -R`,
    `./node_modules/.bin/prisma` y docs alineados), `M-04` (`read -rsp` para
    `ADMIN_PASSWORD` en `RUNBOOK.md`) y `M-05` (limpieza de comillas en
    `Read-DotEnv`, tabla de módulos en `ADR-0001` y P3 en `BACKLOG.md`).
  - Cierre documental: `docs/BACKLOG.md` → INC-16 `Hecho`; `AGENTS.md` §2 y
    `README.md` actualizados (MVP completo INC-01..INC-16); `ADR-0001` y
    `ADR-0004` sincronizados; `docs/REVIEW_CURRENT.md` limpio.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm test` (**209/209**, 26 archivos), `npm run test:int` (**153/153**, 12
  archivos contra PostgreSQL real) y `npm run build` en verde; drill real de
  `backup.ps1` + `restore.ps1` sobre BD limpia (`appointments_no_overlap = t`),
  prueba real de `bootstrap-admin` y bloqueo de `seed.ts` en producción,
  validación de `docker-compose.prod.yml` y stack Docker local levantado en
  `http://localhost:8080`.
- **Pendiente / siguiente:** probar el MVP en local (`http://localhost:8080`);
  al contratar VPS/dominio ejecutar la puesta en marcha documentada en
  `docs/RUNBOOK.md` (HTTPS/TLS). Siguiente incremento post-MVP: **INC-17**
  (métricas básicas, tras resolver A6).
- **Decisiones nuevas:** P1–P5 cerradas; `ADR-0001` y `ADR-0004` actualizados.

### 2026-12-19 — [INC-18: sistema de diseño UI (inicio)]
- **Estado:** En curso
- **Hecho:** incremento abierto tras aprobación de Q1–Q5 y de la paleta clásica de barbería (blanco, negro, azul y rojo, sin naranja).
- **Pruebas:** pendientes al finalizar la implementación.
- **Pendiente / siguiente:** instalar `tailwindcss` (`>=4.2.2`), `@tailwindcss/vite` (`>=4.2.2`) y `lucide-react`, configurar tokens estáticos en CSS, crear componentes base en `client/src/components/ui/` y añadir pruebas unitarias/SSR.
- **Decisiones nuevas:** Q1–Q5 registradas en `docs/BACKLOG.md`; `ADR-0003` actualizado y `ADR-0006` creado.

### 2026-12-19 — [INC-18: sistema de diseño UI (cierre)]
- **Estado:** Hecho (aprobado en auditoría de solo lectura el 2026-12-19)
- **Hecho:**
  - Dependencias instaladas: `tailwindcss@^4.3.5`, `@tailwindcss/vite@^4.3.5` (`devDependencies`) y `lucide-react@^1.94.0`.
  - Tokens de paleta clásica de barbería (blanco, negro carbón, azul y rojo; sin naranja) en `client/src/styles.css`, `vite.config.mts` con plugin Tailwind v4 y estilos legados encapsulados en `@layer base`/`@layer components`.
  - Componentes base creados en `client/src/components/ui/`: `Button`, `Card`, `Badge`, `Alert`, `ConfirmDialog` (`<dialog>` nativo), `Spinner`, `MoneyInput` y helpers exactos `money.ts` (`parseUsdToCents`, `formatCentsToUsdInput`).
  - Parches mínimos aplicados: **`M-01`** (`px-1.5 py-1.5` en botón de cierre de `ConfirmDialog.tsx`) y **`M-02`** (`decorative?: boolean` en `Spinner.tsx` usado desde `Button.tsx` para evitar `role="status"` anidado).
  - Diferidos registrados: **`M-03`** (`onBlur` opcional en `MoneyInput`) → **INC-20**; **`N-02`** (limpieza de estilos legados en `:root` de `styles.css`) → **INC-19/INC-20**.
  - Pendiente de entorno: `docker compose build api` queda pendiente de encender Docker Desktop.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (28 archivos, **221/221**) y `npm run build` en verde. Sin `<style>` inline ni fuentes externas (`style-src 'self'`, `font-src 'self'`).
- **Pendiente / siguiente:** **INC-19** (rediseño UI cliente: wizard móvil de 4 pasos y acceso).
- **Decisiones nuevas:** ninguna adicional (Q1–Q5 ya registradas; `ADR-0003` actualizado y `ADR-0006` creado).

### 2026-12-19 — [INC-19: rediseño UI cliente mobile-first y acceso (inicio)]
- **Estado:** En curso
- **Hecho:** incremento abierto (versión Lite): rediseño de `App.tsx`, `AuthForm.tsx`, `Booking.tsx` (wizard móvil de 4 pasos + confirmación con enlace `wa.me` parametrizable) y `MyAppointments.tsx` (tarjetas con badges y `ConfirmDialog` mostrando regla de 4 h) usando `client/src/components/ui/` y la paleta clásica blanco/negro/azul/rojo.
- **Pruebas:** pendientes al finalizar la implementación.
- **Pendiente / siguiente:** implementar helpers del wizard y las 4 vistas cliente, actualizar `App.test.tsx` y añadir pruebas unitarias/SSR, ejecutar suite completa y build.
- **Decisiones nuevas:** enlace `wa.me` en confirmación (versión Lite sin costo de API) parametrizable por `VITE_WHATSAPP_PHONE` / `VITE_WHATSAPP_HELP_URL` / `VITE_SHOP_NAME` / `VITE_SHOP_ADDRESS`.

### 2026-12-19 — [INC-19: rediseño UI cliente mobile-first y acceso (cierre)]
- **Estado:** Hecho (aprobado en auditoría de solo lectura el 2026-12-19)
- **Hecho:**
  - Helpers puros en `client/src/booking.ts` (iniciales, primer nombre, agrupación MAÑANA/TARDE en `America/Guayaquil`, franja de 7 días dentro de horizonte de 30 días, y enlaces `wa.me` sanitizados por `https://` y dígitos E.164) y tipado `VITE_*` en `client/src/vite-env.d.ts`.
  - Rediseño mobile-first (360 px, paleta clásica blanco/negro/azul/rojo, sin naranja ni `style=` inline) de `App.tsx`, `AuthForm.tsx`, `Booking.tsx` (wizard de 4 pasos + pantalla de confirmación con enlace `wa.me`) y `MyAppointments.tsx` (tarjetas con `Badge` y `ConfirmDialog` mostrando regla de 4 h).
  - Parches aplicados en `client/src/views/Booking.tsx`: **`M-01`** (refresco secundario de `api.availability` aislado en `try/catch` tras `201`) y **`M-02`** (recuperación ante `409 SLOT_UNAVAILABLE`: refresca slots, limpia `selected` y regresa al Paso 3).
  - Diferidos/notas registrados: **`M-03`** (`errorMessage` en `.catch` de catálogo/disponibilidad), **`M-04`** (colisión `px-3`/`px-2` en botones de semana), **`N-01`** (`Notice.tsx` hasta **INC-20**), **`N-02`** (`today` memorizado al montar) y **`N-03`** (estilos legados `:root` en `styles.css` → **INC-20**).
- **Pruebas:** `client/src/booking.test.ts` (4 tests) y `client/src/App.test.tsx` ampliado; `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (29 archivos, **225/225**) y `npm run build` en verde.
- **Pendiente / siguiente:** **INC-20** (rediseño UI barbero y panel admin con `MoneyInput` USD, modales y nombres reales Q2).
- **Decisiones nuevas:** ninguna adicional.

### 2026-12-19 — [INC-20: rediseño UI barbero y panel admin (inicio)]
- **Estado:** En curso
- **Hecho:** incremento abierto: ampliación de `AppointmentDto` con nombres reales (`clientName`, `barberName`, `serviceName`, Q2), `onBlur` en `MoneyInput` (cierre de `M-03` de INC-18), rediseño de `BarberAgenda.tsx` y `AdminPanel.tsx` + 5 pestañas (`Staff`, `Servicios` en USD, `Calendario`, `Bloqueos`, `Agenda`) con `<ConfirmDialog>` y `error.details`, y limpieza de `Notice.tsx` y estilos legados en `styles.css` (`N-01`/`N-02`/`N-03`).
- **Pruebas:** pendientes al finalizar la implementación.
- **Pendiente / siguiente:** implementar backend Q2, componentes y vistas, limpiar legados, actualizar pruebas y ejecutar verificación completa.
- **Decisiones nuevas:** ninguna adicional.

### 2026-12-19 — [INC-20: rediseño UI barbero y panel admin (cierre)]
- **Estado:** Hecho (aprobado en auditoría de solo lectura el 2026-12-19)
- **Hecho:**
  - Nombres reales en citas (**Q2**): `AppointmentDto` en `shared/contracts.ts` ampliado con `clientName?`, `barberName?` y `serviceName?`; `APPOINTMENT_NAMES_INCLUDE` en `server/appointments/queries.ts` selecciona solo `{ name: true }` (sin `email`, `phone` ni credenciales) y `toAppointmentDto` mapea lista cerrada manteniendo anti-IDOR (`404`) y locks canónicos (`ADR-0002`/`ADR-0005`).
  - `MoneyInput.tsx` con `onBlur` opcional (cierra `M-03` de INC-18) y `ServicesPanel.tsx` migrado a USD con normalización a 2 decimales y persistencia exacta en `priceCents`.
  - Rediseño con paleta clásica (blanco, negro carbón, azul y rojo; sin naranja ni `style=` inline) de `BarberAgenda.tsx` y `AdminPanel.tsx` con sus 5 pestañas (`Staff`, `Servicios`, `Calendario`, `Bloqueos`, `Agenda`), `<ConfirmDialog>` en acciones sensibles, `Alert` con `error.details` para conflictos `409`, guarda de fecha vacía (`C-01`) y conversión `wallTimeToIso`/`isoToWallTime` (`D4`).
  - Limpieza de legados (`N-01`/`N-02`/`N-03`): eliminado `client/src/components/Notice.tsx`, limpiado `client/src/styles.css` (solo Tailwind v4, `@theme` clásico, `@layer base` mínimo y `dialog::backdrop`) y migrado `<main className="app">` en `client/src/App.tsx`.
  - Diferidos/notas registrados: **`M-01`** (filtro por barbero en `BlocksPanel.tsx`), **`M-02`** (`reload()` silencioso en `catch` de `StaffPanel.tsx`), **`N-01`** (horario prellenado `09:00`–`15:00` en `CalendarPanel.tsx`), **`N-02`** (preferir `appointment.barberName`/`serviceName` en `MyAppointments.tsx`) y **`N-03`** (`onBlur` de `MoneyInput` sin test DOM por B2).
  - Pendiente de entorno: `docker compose build api` queda pendiente hasta encender Docker Desktop.
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (29 archivos, **227/227**), `npm run test:int` (12 archivos, **154/154** contra PostgreSQL local) y `npm run build` en verde. Sin `<style>` inline, fuentes externas ni `orange`/`amber` (`style-src 'self'`, `font-src 'self'` intactos).
- **Pendiente / siguiente:** **INC-21** (módulo de mensajería, esquema de notificaciones y proveedor WhatsApp — inicio de M9) o encender Docker Desktop para validar `docker compose build api`.
- **Decisiones nuevas:** ninguna adicional.

### 2026-12-19 — [INC-17: métricas básicas admin (inicio)]
- **Estado:** En curso
- **Hecho:** incremento abierto tras fijar A6 (clientes distintos excluyendo `CANCELLED`, ocupación transparente `occupiedMinutes / availableMinutes` acotada a `[0, 100]` y recaudación estimada = suma de `price_cents` de `COMPLETED` en USD `es-EC`).
- **Pruebas:** pendientes al finalizar la implementación.
- **Pendiente / siguiente:** implementar `server/metrics/` (`GET /api/admin/metrics`), contratos en `shared/contracts.ts`, pestaña `Métricas` en `AdminPanel.tsx` y pruebas `U`/`I`/`S`.
- **Decisiones nuevas:** A6 fijada en `docs/BACKLOG.md`.

### 2026-12-19 — [INC-17: métricas básicas admin (cierre)]
- **Estado:** Hecho (aprobado en auditoría de solo lectura el 2026-12-19)
- **Hecho:**
  - Backend modular en `server/metrics/` (`metrics.ts`, `schemas.ts`, `routes.ts`) montado en `GET /api/admin/metrics` bajo `requireRole("ADMIN")` (solo lectura, Zod `.strict()`, sin PII), consumiendo interfaces públicas `findAppointmentsForMetrics` (`appointments`), `findCalendarExceptionsInRange` (`calendar`) y `listActiveBarbers` (`users`).
  - Rangos `week` (lunes–domingo), `month` y `year` en `America/Guayaquil` convertidos a `[startsAt, endsAt)` UTC; cálculo A6 exacto (`distinctClients` sin `CANCELLED`, `estimatedRevenueCents` solo `COMPLETED`, `occupancyPercent` acotado a `[0, 100]` con manejo de división por cero y `CalendarException`).
  - Contratos `AdminMetricsDto`/`AdminMetricsResponse` en `shared/contracts.ts`, método `api.adminMetrics` en `client/src/api.ts` y nueva pestaña `Métricas` en `AdminPanel.tsx` (`MetricsPanel.tsx`) con paleta clásica (sin naranja ni `style=` inline).
  - Parche aplicado **`M-01`**: contador `requestIdRef` en `client/src/views/admin/MetricsPanel.tsx` para descartar respuestas obsoletas al alternar filtros rápidamente.
  - Notas registradas: **`N-01`** (agregación en memoria con proyección estrecha adecuada a ~30 citas/día), **`N-02`** (ocupación usa `durationMin` neto y barberos `ACTIVE` actuales con `CalendarException`) y **`N-03`** (`period=year` cubierto en unitarias; `week`/`month` en integración).
- **Pruebas:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (31 archivos, **234/234**), `npm run test:int` (13 archivos, **157/157** contra PostgreSQL local) y `npm run build` en verde. `docs/REVIEW_CURRENT.md` limpio.
- **Pendiente / siguiente:** **INC-21** (módulo de mensajería, esquema de notificaciones y proveedor WhatsApp — inicio de M9).
- **Decisiones nuevas:** A6 cerrada y aplicada.

### 2026-12-25 — [Rol cliente: multi-servicio, auditoría y Fases 1–5 (cierre)]
- **Estado:** Hecho (commits por fase; `Fase 0 / P-09` de tooling sigue opcional aparte)
- **Hecho:**
  - **Fase 1 (`d7c2e86`):** integridad backend multi-servicio (`resolveRequestedServiceIds`, `serviceId` incluido en `serviceIds`, hash idempotente único ordenado), `orderBy` determinista en `APPOINTMENT_NAMES_INCLUDE`, métricas desglosadas por `appointment_services` (con fallback a `service`), `scope`/`order` en `GET /api/appointments` y pruebas unitarias/integración.
  - **Fase 2 (`a498519`):** fixes de UI y cascada Tailwind v4 en `AuthForm`, `Card` (`radius="3xl"`), `ConfirmDialog` (`size="icon"`), `errors.ts` (tildes en `INVALID_CREDENTIALS`/`USER_EXISTS`), `MyAppointments` (`scope`/`order`/`offset`, sin fetch redundante a catálogos, cancelación optimista + `reload()` aislado) y `Booking` (`resolveMissingResourceTransition`, sin `availability` post-`201`, sin doble `<Alert>`, `URL.revokeObjectURL` diferido).
  - **Fase 3 (`55eacba`):** `<dl>` válido HTML5 y fallback defensivo en Paso 4, corrección de 6 contrastes WCAG (≥ 4.5:1 texto / ≥ 3:1 UI), `tablist`/`tabpanel` con teclado y targets `min-h-11` en `MyAppointments`, ticket 1 col en móvil, `width`/`height` + caché `failedSrc` en `BarberAvatar`, `visibilitychange`, `"MES 1 / MES 2"`, ventana sin chip solitario en `maxDate`, error en fecha inválida, «Cambiar servicio» en Paso 3, «Reintentar» en arranque de `App.tsx` y cierre de `<details>` con `Escape`/clic fuera.
  - **Fase 4 (`38141ee`):** política `DC-4` en `BarberAvatar` (hash FNV-1a estable por `barberId`, fotos locales solo con `DEV && VITE_ENABLE_DEMO_BARBER_PHOTOS=true`, monograma en prod; `.env.example` documentado), endpoint público `GET /api/config` (`DC-5`) con `Cache-Control: public, max-age=300` y rate limit de lectura, continuidad de borrador/confirmación con vistas montadas en `hidden`, tarjetas próximas enriquecidas (`Ref. #`, rango horario, `Copiar`, `.ics`) y deshabilitación/nota visual al vencer la ventana de cancelación.
  - **Fase 5:** `Booking.tsx` dividido en 5 subcomponentes de vista (`client/src/views/booking/{BookingStepBarber,BookingStepServices,BookingStepSchedule,BookingStepSummary,BookingConfirmedTicket,shared}.tsx`), alineación de movimiento `DC-6` según `docs/UI_DESIGN_MOTION_SKILL.md` (sin íconos cayendo ni `.cta-shine`, duraciones `190/220/140 ms`, sin `.stagger-list` en horarios de Paso 3, sin `background-image: none` residual), duración única en Paso 2 (`F30`), sincronización de `document.title` con `VITE_SHOP_NAME`, auto-reset de `copyState` (2.5 s) y actualización de `AGENTS.md`/`docs/BACKLOG.md`/`docs/PROGRESS.md`.
- **Dependencias registradas:** `react-icons` (`^5.7.0`) usada para iconografía clásica de barbería en Paso 2.
- **Pruebas:** DoD completa ejecutada en cierre de Fase 5 (`eslint client server shared`, `prettier --check client server shared`, `tsc --noEmit`, `npm test`, `vitest.int.config.mts`, `build:server`, `build:client` y verificación de diff/CSS).
- **Pendiente / siguiente:** opcional `Fase 0 / P-09` (ignorar `.gemini/`, `.opencode/` e `.impeccable/` en `eslint.config.mjs` y `.prettierignore`); reconstruir contenedor Docker `api` (`docker compose up -d --build api`) para servir `GET /api/config` en vivo; continuar `INC-25..28` o `INC-21`.
- **Decisiones nuevas:** `DC-1`..`DC-6` cerradas y aplicadas.

### 2026-12-27 — [Admin UX/UI: Ronda 3, navegación adaptativa y Fase 1 móvil]
- **Estado:** Hecho (Fase 2 del plan UX móvil pendiente de aprobación visual)
- **Hecho:**
  - **Limpieza estética Ronda 3:** bordes suavizados (`--color-brand-control-border: #cbd5e1`), títulos internos en *sentence case*, `border-brand-red/70` y `border-brand-blue/70` en `Atención hoy`, `Card` con `padding="none"` para franja superior interior en `ExpensesPanel`, modal `<dialog>` de `ClientsPanel` con cabecera fija (`Cerrar` siempre accesible) y cuerpo con scroll, `Reintentar`/`Actualizar` `min-h-11 sm:min-h-9`, y `RevenueExpensesChart` unificado en un solo `<svg>` sin `preserveAspectRatio="none"` ni scroll horizontal anual en `360 px` (`opacity-70` WCAG 1.4.11).
  - **Navegación adaptativa (`AdminPanel.tsx` + `App.tsx`):** sidebar lateral fija anclada al borde izquierdo en escritorio (`lg+`, `w-[240px]`, `min-h-[calc(100vh-63px)]`, ancho completo en admin) y barra inferior fija de 4 apartados en móvil (`Resumen`, `Agenda`, `Clientes`, `Más` con *bottom sheet* para `Staff`, `Gastos` y `Horarios`). Estado activo unificado en azul sólido (`bg-brand-blue text-brand-white`) en sidebar, barra móvil, subtabs de `Horarios`, selector de periodo, tramo activo del gráfico y filtros.
  - **Agenda con selector de `Booking` y calendario visual (`AppointmentsPanel.tsx` + `DatePickerDialog.tsx`):** tira semanal `56×72 px` reutilizando `buildBookingDays`/`formatLongBusinessDate`, etiqueta única del mes activo (sin `"DICIEMBRE / ENERO"`), botón `Otra fecha` abriendo `<dialog>` mensual estilo Android/iOS (`44 px`, `Ir a hoy`, `Escape`, sin saltos de layout), y estabilidad de layout con `flex-nowrap`, `min-h-[320px]` y `scrollbar-gutter: stable` en `styles.css`.
  - **Fase 1 UX móvil (`MetricsPanelContent.tsx` + `docs/PLAN_UX_MOVIL_ADMIN_2026-12-27.md`):** cabecera minimalista sin saltos de layout (`Resumen` + `Ir a hoy` sutil con espacio reservado), rejilla móvil inteligente de KPIs (`Utilidad neta` full width, `Ingresos`/`Gastos` en 2 cols, `Ticket promedio` full width) y `Atención hoy` compacto (2 clientes en riesgo en móvil, 5 en escritorio).
  - **Eliminación de botones `Actualizar`:** retirados de `Resumen` (header y estado vacío), `Agenda` admin, `BarberAgenda` y `MyAppointments` (actualizando `MyAppointments.test.tsx`).
- **Pruebas:** `prettier`, `tsc --noEmit`, `eslint`, `vitest` y `vite build` en verde; `impeccable detect --json` con `0` hallazgos en los archivos `.tsx` tocados.
- **Pendiente / siguiente:** Revisión visual de Fase 1 móvil y luego iniciar **Fase 2** de `docs/PLAN_UX_MOVIL_ADMIN_2026-12-27.md` (divulgación progresiva con secciones colapsables). Plan evolutivo futuro de negocio guardado en `docs/PLAN_ADMIN_EVOLUCION_2026-12-27.md` (sin alterar `docs/BACKLOG.md` hasta aprobar sprints).
- **Decisiones nuevas:** ninguna ADR nueva.

### 2026-12-30 — [Admin UX/UI móvil: Fases 2–4 completadas y aprobadas]
- **Estado:** Hecho (plan `docs/PLAN_UX_MOVIL_ADMIN_2026-12-27.md` cerrado al 100 %)
- **Hecho:**
  - **Fase 2 (divulgación progresiva):** componente local `CollapsibleCard` en `MetricsPanelContent.tsx` (100 % CSP-safe, sin desajustes de hidratación) que colapsa las 6 secciones secundarias en móvil (`< sm`) con resumen en 1 línea (`En qué se gasta`, `Nuevos vs. Recurrentes`, `Top clientes`, `Top servicios`, `Rendimiento por barbero`, `Desglose de citas`) manteniéndolas siempre abiertas en escritorio (`sm+`). Cobertura SSR añadida en `MetricsPanel.test.tsx` y ajuste en `App.test.tsx`.
  - **Fase 3 (simplificación móvil):**
    - `AppointmentsPanel.tsx`: tarjetas sin prefijos redundantes (`Cliente:`/`Barbero:`), hora directa en vista diaria, precio alineado a la derecha y acciones en `grid-cols-2` (`min-h-11 sm:min-h-9`).
    - `ClientsPanel.tsx`: subtítulo técnico oculto en móvil, 6 chips de segmento en una fila horizontal desplazable (`overflow-x-auto`), badge `Activo` redundante eliminado y acciones en `grid-cols-2`.
    - `ExpensesPanel.tsx`: formulario `Registrar gasto` colapsable en móvil (`< sm`, se expande automáticamente al editar), 9 chips de categoría en fila horizontal desplazable y tarjetas con monto a la derecha y `Editar`/`Eliminar` en `grid-cols-2`.
  - **Fase 4 (pulido táctil `>= 44 px` y consistencia):** auditoría completa en `StaffPanel.tsx`, `ServicesPanel.tsx`, `CalendarPanel.tsx`, `BlocksPanel.tsx` y últimos controles menores en `ClientsPanel`, `ExpensesPanel`, `MetricsPanelContent` y `AppointmentsPanel` (`min-h-11`, `shape="xl"`, encabezados en *sentence case*, bordes unificados `border-brand-control-border` y etiquetas en español).
- **Pruebas:** `prettier`, `tsc --noEmit`, `eslint client server shared prisma`, `npm test` (`36/36` archivos, **`293/293`** pruebas), `npm run build:client` e `impeccable detect --json` (`0` hallazgos en `App.tsx` y los 11 archivos `.tsx` de `client/src/views/admin/`).
- **Pendiente / siguiente:** elegir el siguiente frente de trabajo (p. ej. Fase A de fidelización en `docs/PLAN_ADMIN_EVOLUCION_2026-12-27.md` o siguiente incremento de `docs/BACKLOG.md`).
- **Decisiones nuevas:** ninguna ADR nueva.

### 2026-12-30 — [Evolución Admin — Fase A: fidelización accionable y perfil de consumo]
- **Estado:** Hecho (aprobado; inicio inmediato de Fase B)
- **Hecho:**
  - Contratos ampliados en `shared/contracts.ts` (`AdminClientSummaryDto` con `avgDaysBetweenVisits`, `daysSinceLastVisit`, `isOverdueByCadence`, `avgTicketCents`, `favoriteServiceName`/`SharePercent`, `preferredBarberId`/`Name`, `preferredSlotLabel`, `isSingleServiceCandidate`, `isSecondVisitCandidate`, `reliabilityCancelPercent`/`NoShowPercent`).
  - Motor puro de fidelización en `server/admin/loyalty.ts` + query ampliada `findAllAppointmentsForClientStats` (`barber`, `items`/`service`) en `server/appointments/queries.ts` + paridad `AT_RISK` por cadencia personal (`avgDaysBetweenVisits * 1.3`, mínimo 7 d, fallback 30 d) en `server/metrics/metrics.ts`.
  - Plantillas editables de WhatsApp en `client/src/views/admin/clientPromo.ts` (sanitización de dígitos sin PII en logs) y UI enriquecida en `ClientsPanel.tsx`: chips `Oportunidad combo` y `2.ª visita`, cadencia y servicio/barbero favorito en cada fila, botón rápido `WhatsApp` y ficha `<dialog>` con `Perfil de consumo` + 4 campañas de 1 toque.
- **Pruebas:** `npm test` (`38/38` archivos, **`300/300`** tests, incluyendo `loyalty.test.ts` y `clientPromo.test.ts`), integración contra PostgreSQL (`admin.int.test.ts` 8/8, `metrics.int.test.ts` 4/4), `tsc`, `eslint`, `build:server`, `build:client` e `impeccable detect` (`0` hallazgos).
- **Pendiente / siguiente:** **Fase B** de `docs/PLAN_ADMIN_EVOLUCION_2026-12-27.md` (resumen «Cierre de hoy» + calculadora de comisiones por barbero con prellenado en `Gastos`).
- **Decisiones nuevas:** ninguna ADR nueva.

### 2026-12-30 — [Evolución Admin — Fase B: caja diaria («Cierre de hoy») y comisiones]
- **Estado:** Hecho (aprobado; inicio inmediato de Fase C)
- **Hecho:**
  - Migración Prisma `20261230230000_barber_commission` (`users.commission_percent` nullable con `CHECK 0..100`) aplicada en BD y cliente regenerado.
  - Endpoint `PATCH /api/admin/users/:id/commission` (`ADMIN` exclusivo, `updateUserCommissionSchema`, valida rol `BARBER`), expuesto en `client/src/api.ts` y editable desde `StaffPanel.tsx` (`Guardar %`).
  - `server/metrics/metrics.ts` + `routes.ts`: agrega `todayClosing` (`Cobrado hoy`, `Por cerrar`, `Por atender`, `No-show hoy`) cuando hoy cae en el rango activo, y `commissionPercent` / `estimatedCommissionCents` por barbero en `barberPerformance`.
  - UI en `MetricsPanelContent.tsx`, `AdminPanel.tsx` y `ExpensesPanel.tsx`: tarjeta «Cierre de hoy» (`2×2` móvil / `4` cols escritorio) con acceso rápido a Agenda, y bloque de comisión por barbero con botón «Registrar en nómina» que prellena `Gastos` (`PAYROLL`) para confirmación manual.
- **Pruebas:** `npm test` (`38/38` archivos, **`303/303`** tests), integración contra PostgreSQL (`admin.int.test.ts` 9/9, `metrics.int.test.ts` 4/4), `tsc`, `eslint`, `build:server`, `build:client` e `impeccable detect` (`0` hallazgos).
- **Pendiente / siguiente:** **Fase C** de `docs/PLAN_ADMIN_EVOLUCION_2026-12-27.md` (mapa de horas pico y huecos muertos).
- **Decisiones nuevas:** ninguna ADR nueva.

### 2026-12-31 — [Evolución Admin — Fase C: mapa de horas pico y huecos muertos]
- **Estado:** Hecho (aprobado; inicio inmediato de Fase D)
- **Hecho:**
  - Contratos en `shared/contracts.ts` (`MetricsHeatmapClientDto`, `MetricsHeatmapCellDto`, `MetricsDemandHeatmapDto` y `demandHeatmap` en `AdminMetricsDto`).
  - Motor puro `computeDemandHeatmap` en `server/metrics/metrics.ts`: agrupa citas productivas (`COMPLETED` + `CONFIRMED`, excluyendo `CANCELLED`/`NO_SHOW`) por `(dayOfWeek, hour)` en `America/Guayaquil`, expande automáticamente el rango horario para cubrir horario base, excepciones de calendario (`CalendarException`) y citas fuera del horario estándar, calcula `peakCell`/`quietCell` y adjunta los clientes deduplicados por franja (visitas, último servicio/combo, barbero y fecha/hora).
  - Nuevo componente 100 % CSP-safe `client/src/views/admin/DemandHeatmap.tsx` integrado en `MetricsPanel.tsx` y `MetricsPanelContent.tsx` dentro de `CollapsibleCard`: navegación independiente semana a semana (`<`/`>`, `Esta semana` y cambio entre `Por semana` / `Todo el mes` / `Todo el año` sin alterar los KPIs globales), fechas en cabeceras de columna, franjas horarias explícitas (`08–09`..), accesos rápidos a `Hora pico`/`Hueco para promo`, lista interactiva de clientes por franja con salto directo a su ficha en `Clientes` y `<table className="sr-only">`.
- **Pruebas:** `npm test` (`38/38` archivos, **`307/307`** tests), integración contra PostgreSQL (`metrics.int.test.ts` 4/4), `prettier`, `tsc --noEmit`, `eslint` y `build:server`/`build:client` en verde.
- **Pendiente / siguiente:** **Fase D** de `docs/PLAN_ADMIN_EVOLUCION_2026-12-27.md` (rentabilidad por hora de silla en `Top servicios` y costo económico de cancelaciones/`no-show`).
- **Decisiones nuevas:** ninguna ADR nueva.
