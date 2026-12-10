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
