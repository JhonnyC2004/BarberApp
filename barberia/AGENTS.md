# AGENTS.md — Guardarraíles y guía de continuidad

> Esta guía está pensada para que **cualquier agente de IA o persona** retome el
> proyecto en una sesión futura sin perder contexto ni romper decisiones previas.
> Léela completa antes de tocar nada.

## 1. Propósito del proyecto

Sistema web de reservas para una barbería pequeña (3 barberos, 1 administrador,
~30 clientes/día). Es un ejercicio de aprendizaje. Prioridades, en orden:
**simplicidad, seguridad, mantenibilidad**. Evitar sobreingeniería. Un único
desarrollador responsable del mantenimiento.

## 2. Estado actual

- Fase: **implementación incremental**. INC-01 (bootstrap, Docker y CI), INC-02
  (esquema Prisma, migraciones y no-solapamiento), INC-03 (Better Auth + roles) e
  INC-04 (middleware transversal: validación, errores, Origin, rate limit y
  logging) completados. La API tiene auth y hardening; la lógica de negocio de
  citas empieza en INC-05 (catálogo de servicios).
- Fuente de verdad del **qué** y en qué orden: [`docs/BACKLOG.md`](docs/BACKLOG.md).
- Fuente de verdad del **por qué**: [`docs/adr/`](docs/adr/).
- Bitácora de avance entre sesiones: [`docs/PROGRESS.md`](docs/PROGRESS.md).

## 3. Cómo continuar en una nueva sesión

1. Leer este `AGENTS.md`, luego `docs/BACKLOG.md` y los ADR relevantes.
2. Elegir el **primer incremento con estado `Pendiente`** cuyas dependencias
   estén `Hecho`. No saltear el orden.
3. Cambiar su estado a `En curso` en el backlog y anotar en `PROGRESS.md`.
4. Implementar **solo ese incremento** (no adelantar el siguiente).
5. Ejecutar la Definición de Terminado (§8), actualizar tests y estado.
6. Si se tomó/alteró una decisión de arquitectura, crear o actualizar un ADR.
7. Anotar el cierre en `PROGRESS.md` (fecha, qué se hizo, qué quedó pendiente).

Si algo es ambiguo: **preguntar antes de inventar**. No presentar supuestos como
hechos confirmados.

## 4. Stack y decisiones clave (resumen; detalle en `docs/adr/`)

- TypeScript estricto, Node.js, React (SPA), PostgreSQL, Prisma, Docker, Git.
- Un **solo paquete** con carpetas `server/`, `client/`, `shared/`.
- Pruebas unificadas en **Vitest**.
- Roles: `ADMIN`, `BARBER`, `CLIENT`.
- Login por **usuario/teléfono + contraseña**. **Sin email** visible para el
  usuario; Better Auth usa internamente `${username}@barberia.local`.
- Auth con **Better Auth** (ESM-only; el server es ESM). Reset de contraseña
  **asistido por admin** (`setUserPassword` + revocación de sesiones). Fallback
  no activado: `crypto.scrypt` + sesiones en BD.
- Concurrencia de reservas garantizada por **restricción de exclusión** de
  PostgreSQL (`btree_gist`) sobre `[starts_at, blocked_until)`, parcial
  `status <> 'CANCELLED'`.
- Buffer **global** de 5 min (configurable). Horario base 08:00–17:00 en
  `America/Guayaquil`; feriados los gestiona el admin. Cancelación del cliente
  hasta **4 h antes** (configurable).
- Estados de cita: `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW` (sin `PENDING`).
- La cita **congela** `duration_min` y `price_cents` (solo dinámica `active` por día).
- Hosting: **VPS pequeño** + Docker Compose + Caddy + backups nocturnos.
- Nota de seguridad: `npm audit` reporta 4 vulnerabilidades altas en
  dependencias del **CLI de Prisma** (dev/build, no incluidas en runtime). El
  arreglo exige Prisma 7 (cambio incompatible); se acepta hasta esa migración.

## 5. Reglas duras (no negociables)

- **Un incremento a la vez.** PR/cambio pequeño, revisable y revertible.
- **Rol fijado en el servidor.** El registro siempre crea `CLIENT`; el `role`
  nunca se acepta desde el payload (anti mass-assignment).
- **Toda consulta filtra por propietario además del rol** (anti-IDOR). El rol
  por sí solo no autoriza a leer/modificar datos de otro.
- **La base de datos es la verdad del no-solapamiento.** La validación en la app
  es solo para UX; no reemplaza la restricción de exclusión.
- **No registrar PII ni secretos** en logs. Secretos solo en `.env` (no versionado).
- **Validar toda entrada con Zod** en el borde de la API.
- **No agregar dependencias** sin justificarlas y sin consentimiento del humano.
- **No implementar fuera del backlog** (p. ej. email, recordatorios, pagos,
  citas recurrentes, walk-ins) hasta que se apruebe un incremento que lo cubra.
- **Actualizar `docs/BACKLOG.md` y `docs/PROGRESS.md`** al terminar cada incremento.

## 6. Convenciones

- TypeScript `strict`; evitar `any` injustificado.
- Arquitectura **modular por dominio** (auth, clients, services, calendar,
  availability, appointments, admin, shared). Un módulo no lee tablas de otro
  directamente: usa su interfaz pública.
- Fechas almacenadas en **UTC** (`timestamptz`); se presentan en
  `America/Guayaquil`. No comparar fechas como strings en la lógica de negocio.
- Dinero en **centavos de USD** (`price_cents`).
- Errores de API con formato uniforme. Conflicto de reserva → **409**.

## 7. Comandos del proyecto

> Disponibles desde INC-01. Ejecutar dentro de `barberia/`.

| Necesidad | Comando |
|-----------|---------|
| Instalar | `npm install` |
| Desarrollo (API + Vite) | `npm run dev` |
| Build (server + client) | `npm run build` |
| Ejecutar build | `npm start` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Formato | `npm run format` / `npm run format:check` |
| Tests | `npm test` |
| Infra local (db/api/caddy) | `docker compose up --build` |
| Bajar infra | `docker compose down -v` |
| BD local (solo PostgreSQL) | `docker compose up -d db` |
| Generar cliente Prisma | `npm run db:generate` |
| Migraciones (dev) | `npm run db:migrate` |
| Aplicar migraciones | `npm run db:deploy` |
| Seed de datos base | `npm run db:seed` |
| Prisma Studio | `npm run db:studio` |
| Tests de integración | `npm run test:int` |

> Requiere copiar `.env.example` a `.env` y definir `BETTER_AUTH_SECRET` (>=32
> caracteres). `npm run test` ejecuta solo unitarios; `npm run test:int` necesita
> la BD arriba (`docker compose up -d db`) y aplica migraciones antes de correr.
> `docker compose up` exige `BETTER_AUTH_SECRET` (sin default inseguro).

## 8. Definición de Terminado (DoD)

Un incremento está terminado cuando:

- [ ] Cumple sus criterios de aceptación del backlog.
- [ ] `typecheck`, `lint` y los tests del incremento pasan; CI en verde.
- [ ] Migraciones (si aplica) aplican desde cero sin errores.
- [ ] No rompe incrementos previos.
- [ ] No hay secretos versionados ni PII en logs.
- [ ] Backlog y `PROGRESS.md` actualizados; ADR actualizado si cambió una decisión.

## 9. Estrategia de pruebas (Vitest)

- `U` unitarias de dominio puro (sin BD): disponibilidad, buffer, ventana de
  cancelación, máquina de estados.
- `I` integración con **PostgreSQL real** (BD de test del compose): migraciones,
  restricción de exclusión, concurrencia, repositorios.
- `C` contrato HTTP: parámetros, códigos, formato de errores.
- `S` seguridad: authz por rol y por propietario, mass-assignment, CSRF, rate limit.
- `E2E` Playwright: solo flujos críticos (reservar, cancelar, agenda, admin).
