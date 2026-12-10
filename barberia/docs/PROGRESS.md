# Bitácora de avance (PROGRESS)

Registro cronológico para retomar el proyecto en otra sesión o con otro agente.
Añadir una entrada **al cerrar cada sesión/incremento**. No borrar entradas
anteriores; este archivo es la memoria del proyecto.

## Plantilla de entrada

```
### AAAA-MM-DD — <título corto>
- Incremento: INC-XX (o "planificación")
- Hecho: <qué se completó>
- Pruebas: <qué se ejecutó y resultado>
- Pendiente / siguiente: <próximo paso concreto>
- Decisiones nuevas: <ADR creado/actualizado o "ninguna">
```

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
