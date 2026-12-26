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
  (esquema Prisma, migraciones y no-solapamiento), INC-03 (Better Auth + roles),
  INC-04 (middleware transversal: validación, errores, Origin, rate limit y
  logging), INC-05 (catálogo de servicios), INC-06 (calendario de negocio,
  feriados y bloqueos), INC-07 (motor de disponibilidad puro), INC-08
  (endpoint de disponibilidad y listado de barberos), INC-09 (reserva de cita
  con concurrencia e idempotencia), INC-10 (cancelación y transiciones de
  estado), INC-11 (consultas por rol), INC-12 (UI cliente), INC-13 (UI
  barbero), INC-14 (UI admin), INC-15 (endurecimiento de seguridad) e INC-16
  (despliegue, backups y documentación) completados. El **MVP está completo**
  (listo para validar en local y desplegar en VPS con `docs/RUNBOOK.md`);
  **INC-17** (métricas básicas, A6 cerrada), **INC-18/19/20** (rediseño UI
  clásico) también están completados, e **INC-25..28** (M10) figuran en curso.
  El **rol cliente** quedó cerrado el 2026-12-25 (Fases 1–5): integridad
  multi-servicio (`appointment_services` + idempotencia canónica),
  `scope`/`order` en `GET /api/appointments`, métricas desglosadas por
  servicio, `GET /api/config` público, política de avatares `DC-4`,
  continuidad entre «Reservar» y «Mis citas», correcciones WCAG/HTML5,
  modularización de `Booking.tsx` en `client/src/views/booking/` y pulido de
  movimiento `DC-6`. La API tiene auth, hardening, catálogo,
  calendario, disponibilidad, reserva multi-servicio, config pública, control
  de estados, consultas y gestión admin de staff; la SPA ya cubre el flujo del
  cliente, la agenda del barbero y el panel de administración.
- Fuente de verdad del **qué** y en qué orden: [`docs/BACKLOG.md`](docs/BACKLOG.md).
- Fuente de verdad del **por qué**: [`docs/adr/`](docs/adr/).
- Bitácora de avance entre sesiones: [`docs/PROGRESS.md`](docs/PROGRESS.md).
- Reporte de revisión/handoff activo: [`docs/REVIEW_CURRENT.md`](docs/REVIEW_CURRENT.md)
  (lo escribe el Tester/Auditor; se limpia al cerrar cada incremento).
- Guía de diseño visual, UX y microinteracciones del frontend:
  [`docs/UI_DESIGN_MOTION_SKILL.md`](docs/UI_DESIGN_MOTION_SKILL.md).
- Roles multiagente de OpenCode: `.opencode/agents/` (ver §10); comandos del flujo
  en `.opencode/commands/` (`/inc-construir`, `/inc-auditar`, `/inc-corregir`, `/inc-cerrar`).

## 3. Cómo continuar en una nueva sesión

1. Leer este `AGENTS.md`, luego `docs/BACKLOG.md` y los ADR relevantes.
2. Elegir el **primer incremento con estado `Pendiente`** cuyas dependencias
   estén `Hecho`. No saltear el orden.
3. Cambiar su estado a `En curso` en el backlog y anotar en `PROGRESS.md`.
4. Implementar **solo ese incremento** (no adelantar el siguiente).
5. Pasar la revisión cruzada (§10): el Tester/Auditor escribe pruebas y audita el
   diff en `docs/REVIEW_CURRENT.md` (sin tocar producción); el Constructor corrige
   los hallazgos `C-*`/`M-*` y re-ejecuta la suite.
6. Ejecutar la Definición de Terminado (§8), actualizar tests y estado.
7. Si se tomó/alteró una decisión de arquitectura, crear o actualizar un ADR.
8. Anotar el cierre en `PROGRESS.md` (fecha, qué se hizo, qué quedó pendiente) y
   limpiar `docs/REVIEW_CURRENT.md` (plantilla sin revisión activa).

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
  hasta **4 h antes inclusive** (configurable; `ahora ≤ inicio − 4 h`).
- Estados de cita: `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW` (sin `PENDING`).
- Cierre de atención (`COMPLETED`/`NO_SHOW`): lo realiza el `BARBER` sobre
  **sus** citas o el `ADMIN`; el `CLIENT` no cierra sus citas. No depende de
  celular/internet del cliente ni de QR; el QR queda **fuera del MVP** (a lo
  sumo un atajo futuro, nunca un requisito de cierre).
- Solo `CANCELLED` libera el cupo (restricción parcial); `COMPLETED`/`NO_SHOW`
  **no** liberan la franja.
- Toda cita ocupa `[starts_at, blocked_until)` íntegro dentro del horario
  hábil (base o excepción). Ventana de reserva (anticipación mínima y
  horizonte máximo) configurable; valores a definir antes de INC-07/09 y
  aplicados también en disponibilidad.
- Barbero inactivo (`User.status = INACTIVE`): sin nuevas reservas; sus citas
  `CONFIRMED` futuras quedan visibles/gestionables por `ADMIN`, nunca
  borradas en silencio.
- Bloqueos de barbero (`BarberBlock`, one-off, sin recurrencia): el `BARBER`
  gestiona los suyos y el `ADMIN` cualquiera. Si el rango pisa citas
  `CONFIRMED`, se **rechaza** mostrando cuáles, para que el `ADMIN` las
  resuelva antes (misma regla para feriados/cierres de calendario). La
  exclusión sigue siendo la verdad cita-vs-cita; bloqueo-vs-cita se valida en
  la transacción de la app (riesgo residual acotado por
  `pg_advisory_xact_lock` por barbero o fecha, sin tocar `btree_gist`).
- Cierre rápido en la agenda del barbero: aviso de cita vencida con
  **botones** de `COMPLETED`/`NO_SHOW` (sin gestos/swipe). El `ADMIN` dispone
  de "pendientes de cierre" y de reasignación manual de una cita `CONFIRMED`
  a otro barbero activo.
- `User.status` (`ACTIVE`/`INACTIVE`) es la **fuente de verdad** del estado de
  cuenta en el dominio; `banned`/`ban*` de Better Auth queda solo como
  bloqueo de seguridad a nivel auth. Un usuario `INACTIVE` **no inicia
  sesión** ni usa sesiones existentes (validado en login y en
  `getCurrentUser`) y, al pasar a `INACTIVE`, se **revocan sus sesiones**
  (INC-14). INC-15 solo audita el resto de endpoints.
- La cita **congela** `duration_min` y `price_cents` al reservarse; cambios
  posteriores del servicio no la afectan. La bandera `active` del servicio solo
  controla si se ofrece para nuevas reservas.
- Hosting: **VPS pequeño** + Docker Compose + Caddy + backups nocturnos.
- Reserva **multi-servicio** (`serviceIds` + tabla `appointment_services`,
  `serviceId` incluido en `serviceIds` y hash idempotente único sobre la lista
  ordenada); métricas de servicios desglosadas por `appointment_services` con
  fallback a `service`. Parámetros públicos de reserva/cancelación servidos en
  `GET /api/config` (`bookingHorizonDays`, `minLeadMinutes`,
  `cancellationWindowHours`).
- Iconografía clásica de barbería apoyada en `react-icons` (`^5.7.0`, además de
  `lucide-react`). En `BarberAvatar`, las fotos locales de prueba solo se
  activan en desarrollo con `VITE_ENABLE_DEMO_BARBER_PHOTOS=true` mediante hash
  estable por `barberId`; en producción se usa monograma clásico.
- Nota de seguridad: `npm audit` reporta 4 vulnerabilidades altas en
  dependencias del **CLI de Prisma** (dev/build, no incluidas en runtime). El
  arreglo exige Prisma 7 (cambio incompatible); se acepta hasta esa migración.

## 5. Reglas duras (no negociables)

- **Un incremento a la vez.** PR/cambio pequeño, revisable y revertible.
- **Rol fijado en el servidor.** El registro siempre crea `CLIENT`; el `role`
  nunca se acepta desde el payload (anti mass-assignment).
- **Toda consulta filtra por propietario además del rol** (anti-IDOR). El rol
  por sí solo no autoriza a leer/modificar datos de otro; el `ADMIN` es la
  excepción explícita y opera sobre todo el negocio.
- **La base de datos es la verdad del no-solapamiento entre citas.** La
  validación en la app es solo para UX; no reemplaza la restricción de
  exclusión. Única excepción documentada: bloqueo-vs-cita se valida en la
  transacción de la app (INC-06/09) serializada con `pg_advisory_xact_lock`
  por barbero o fecha.
- **No registrar PII ni secretos** en logs. Secretos solo en `.env` (no versionado).
- **Validar toda entrada con Zod** en el borde de la API.
- **No agregar dependencias** sin justificarlas y sin consentimiento del humano.
- **No implementar fuera del backlog** (p. ej. email, recordatorios, pagos,
  citas recurrentes, **walk-ins y reservas por teléfono como flujos
  dedicados**, QR de cierre) hasta que se apruebe un incremento que lo cubra.
  Pendiente (A8): confirmar la redacción de si el MVP registra citas en nombre
  de otro cliente; interpretación actual: **no**.
- **Actualizar `docs/BACKLOG.md` y `docs/PROGRESS.md`** al terminar cada incremento.
- **Separación de poderes:** quien escribe código de producción no audita su
  propio trabajo. El Arquitecto y el Tester/Auditor no escriben producción
  (permisos en `.opencode/agents/`); el Tester/Auditor solo escribe tests y
  `docs/REVIEW_CURRENT.md`, y el handoff entre ambos es ese archivo (§10).

## 6. Convenciones

- TypeScript `strict`; evitar `any` injustificado.
- Arquitectura **modular por dominio** (auth, users, clients, services, calendar,
  blocks, availability, appointments, admin, shared). Un módulo no lee tablas de
  otro directamente: usa su interfaz pública.
- **Interfaces públicas:** `users` y `appointments` ya existen; `blocks` y
  `calendar` consumen sus interfaces. Deuda temporal de lecturas cruzadas:
  ninguna conocida; no ampliarla en módulos nuevos.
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
- [ ] Revisión cruzada aprobada: `docs/REVIEW_CURRENT.md` sin hallazgos `C-*`
  abiertos (los `M-*` corregidos o aceptados explícitamente por el humano).
- [ ] `typecheck`, `lint` y los tests del incremento pasan; CI en verde.
- [ ] Migraciones (si aplica) aplican desde cero sin errores.
- [ ] No rompe incrementos previos.
- [ ] No hay secretos versionados ni PII en logs.
- [ ] Backlog y `PROGRESS.md` actualizados; ADR actualizado si cambió una decisión.
- [ ] `docs/REVIEW_CURRENT.md` limpio (plantilla sin revisión activa) y, si el
  humano lo pide, commit del incremento creado.

## 9. Estrategia de pruebas (Vitest)

- `U` unitarias de dominio puro (sin BD): disponibilidad, buffer, ventana de
  cancelación, máquina de estados.
- `I` integración con **PostgreSQL real** (BD de test del compose): migraciones,
  restricción de exclusión, concurrencia, repositorios.
- `C` contrato HTTP: parámetros, códigos, formato de errores.
- `S` seguridad: authz por rol y por propietario, mass-assignment, CSRF, rate limit.
- `E2E` Playwright: solo flujos críticos (reservar, cancelar, agenda, admin).

## 10. Roles multiagente y flujo de trabajo (OpenCode)

La memoria compartida es el disco: `AGENTS.md` (reglas), `docs/BACKLOG.md` (qué y
en qué orden), `docs/PROGRESS.md` (bitácora), `docs/adr/` (por qué) y
`docs/REVIEW_CURRENT.md` (handoff Tester/Auditor ↔ Constructor).

| Rol del playbook | Agente (`.opencode/agents/`) | Puede escribir | Momento |
|---|---|---|---|
| Arquitecto | `arquitecto.md` | Nada (`edit: deny`) | Diseño/contratos antes de un módulo complejo |
| Backend / Frontend | `desarrollador.md` | Código de producción del incremento | Construcción (`/inc-construir`) |
| Testing (QA) | `tester-auditor.md` | Solo `*.test.ts(x)` | Pruebas tras implementar |
| Revisor Senior | `tester-auditor.md` | Nada en producción | Auditoría del `git diff` antes del cierre |
| Seguridad | `tester-auditor.md` | Nada en producción | Endpoints, auth y cierre de hitos |

> El agente Constructor se llama `desarrollador` a propósito: un agente
> `constructor` rompe el merge de configuración de OpenCode
> (`Attempted to assign to readonly property`). No renombrarlo.

QA, Revisor Senior y Seguridad son tres sombreros de un mismo agente revisor
(nunca el Constructor): escribe tests, audita y reporta en
`docs/REVIEW_CURRENT.md` sin tocar producción (restringido por permisos).

Flujo por incremento (4 pasos, comandos en `.opencode/commands/`):

1. **Construir:** `/inc-construir INC-XX` — marca `En curso`, implementa solo ese
   alcance, corre `typecheck`/`lint`/`format:check`/`test`.
2. **Probar y auditar:** `/inc-auditar INC-XX` — el Tester/Auditor añade pruebas,
   audita el diff y escribe `docs/REVIEW_CURRENT.md` (`C-*` bloqueantes, `M-*`
   mayores).
3. **Corregir:** `/inc-corregir INC-XX` — el Constructor corrige `C-*`/`M-*` y
   re-ejecuta la suite.
4. **Cerrar:** `/inc-cerrar INC-XX` — verifica la DoD (§8), actualiza
   `BACKLOG.md`/`PROGRESS.md`, limpia `REVIEW_CURRENT.md` y crea ADR si aplica.
   Commit solo si el humano lo pide.

Reglas de oro: un incremento a la vez; separación de poderes; handoff solo por
`docs/REVIEW_CURRENT.md` (sin copy-paste entre terminales); cierre limpio de los
tres archivos de estado.
